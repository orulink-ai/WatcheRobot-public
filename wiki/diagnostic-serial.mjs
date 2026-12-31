// Only the running firmware speaks WRDIAG. Never enter the bootloader or pulse RTS.
import { crc32 } from './joby-firmware.mjs';

const prefix = 'WRDIAG/1 ';
const encoder = new TextEncoder();
const decode = bytes => new TextDecoder('utf-8', { fatal: true }).decode(bytes);

export function check(condition) {
  if (!condition) throw new Error('invalid');
}

function payload(text) {
  check(text && text.length % 4 === 0 && /^[a-zA-Z0-9+/]+={0,2}$/.test(text));
  return Uint8Array.from(atob(text), c => c.charCodeAt(0));
}

function verify(bytes, length, checksum) {
  check(String(bytes.length) === length && /^[0-9a-f]{8}$/i.test(checksum)
    && crc32(bytes) === parseInt(checksum, 16));
}

function parseInfo(fields) {
  const names = ['boot_id','error_count','first_error_sequence','last_error_sequence','error_capacity',
    'crash_count','first_crash_sequence','last_crash_sequence','crash_capacity','dropped_error_count',
    'firmware_version','elf_sha256','capability'];
  check(fields.length === names.length && fields.slice(0,10).every(v => /^\d{1,20}$/.test(v)));
  // Sequences and boot IDs are uint64, so retain their wire representation.
  const info = Object.fromEntries(names.map((key,i) => [key, fields[i]]));
  for (const kind of ['error','crash']) {
    const count = Number(info[kind + '_count']);
    const first = BigInt(info['first_' + kind + '_sequence']);
    const last = BigInt(info['last_' + kind + '_sequence']);
    const capacity = Number(info[kind + '_capacity']);
    check(count <= capacity && capacity <= (kind === 'error' ? 1024 : 11));
    check(!count || (first > 0n && last >= first && last - first < BigInt(capacity)));
  }
  return info;
}

function protocol(reader, writer, signal, timeout) {
  let pending = '';
  const write = cmd => writer.write(encoder.encode(prefix + cmd + '\n'));

  async function line() {
    while (true) {
      signal?.throwIfAborted();
      const end = pending.indexOf('\n');
      if (end === -1) {
        check(pending.length < 8192);
        const {value, done} = await reader.read();
        signal?.throwIfAborted();
        if (done) throw new Error('disconnected');
        pending += new TextDecoder().decode(value);
        continue;
      }
      const raw = pending.slice(0,end).trimEnd();
      pending = pending.slice(end + 1);
      const start = raw.indexOf(prefix);
      if (start < 0) continue;
      const fields = raw.slice(start + prefix.length).split(/\s+/);
      if (fields[0] === 'ERROR') throw new Error(fields[1]);
      return fields;
    }
  }

  // One outstanding request. A timeout ends the session, avoiding stale reads.
  async function request(cmd, receive) {
    signal?.throwIfAborted();
    let timer;
    try {
      const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), timeout);
      });
      return await Promise.race([write(cmd).then(receive), deadline]);
    } finally {
      clearTimeout(timer);
    }
  }

  async function readDocument() {
    const bytes = new Uint8Array(16384);
    let length = 0, index = 0;
    while (true) {
      const [type, a, b, ...extra] = await line();
      check(!extra.length);
      if (type === 'DOC_DONE') {
        const data = bytes.subarray(0,length);
        verify(data,a,b);
        return JSON.parse(decode(data));
      }
      check(type === 'DOC_DATA' && a === String(index++));
      const part = payload(b);
      check(length + part.length <= bytes.length);
      bytes.set(part,length);
      length += part.length;
    }
  }

  return {
    async handshake() {
      // The UART may miss the first probe while the USB bridge settles.
      // Reuse one reader across probes and ignore delayed duplicate READY frames.
      let retry;
      let attempts = 1;
      const [type, ...caps] = await request('HELLO', async () => {
        retry = setInterval(() => {
          if (attempts++ < 3) write('HELLO').catch(() => {});
        }, timeout / 3);
        return line();
      }).finally(() => clearInterval(retry));
      check(type === 'READY' && caps.includes('diagnostics_v1'));
      const [name, ...fields] = await request('INFO', async () => {
        let reply;
        do { reply = await line(); } while (reply[0] === 'READY');
        return reply;
      });
      check(name === 'INFO');
      return {caps, info:parseInfo(fields)};
    },
    async document(kind, sequence) {
      const cmd = kind.toUpperCase() + (sequence ? ' ' + sequence : '');
      const doc = await request(cmd,readDocument);
      check(doc?.kind === kind && (!sequence || doc.sequence === sequence));
      return doc;
    },
    async file({path, offset, size}, progress) {
      const data = new Uint8Array(size);
      for (let i = 0; i < size;) {
        const count = Math.min(3072, size - i);
        const cmd = ['SD_READ',path,offset + i,count].join(' ');
        const [type, name, start, length, crc, encoded, ...rest] = await request(cmd,line);
        check(type === 'SD_DATA' && !rest.length && name === path && start === String(offset + i));
        const chunk = payload(encoded);
        verify(chunk,length,crc);
        check(chunk.length === count);
        data.set(chunk,i);
        i += count;
        progress?.(count);
      }
      return data;
    },
    finish: () => write('CLOSE'),
  };
}

export async function withDiagnostics(port, {signal, timeout = 6000}, collect) {
  signal?.throwIfAborted();
  await port.open({baudRate:115200, bufferSize:65536, flowControl:'none'});
  let reader, writer, client;
  const cancel = () => reader?.cancel().catch(() => {});
  try {
    reader = port.readable.getReader();
    writer = port.writable.getWriter();
    signal?.addEventListener('abort', cancel, {once:true});
    client = protocol(reader,writer,signal,timeout);
    const {caps,info} = await client.handshake();
    return await collect(client,caps,info);
  } finally {
    signal?.removeEventListener('abort', cancel);
    let timer;
    try {
      if (client) await Promise.race([client.finish().catch(() => {}),
        new Promise(resolve => { timer = setTimeout(resolve, 500); })]);
    } finally {
      clearTimeout(timer);
      await cancel();
      reader?.releaseLock();
      writer?.releaseLock();
      await port.close().catch(() => {});
    }
  }
}
