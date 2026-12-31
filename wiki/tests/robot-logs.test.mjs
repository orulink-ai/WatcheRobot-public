import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { strFromU8, unzipSync } from 'fflate';
import { readFile } from 'node:fs/promises';
import { buildSidebar } from '../navigation.mjs';

const load = () => import('../robot-logs.mjs');
const crc = bytes => crc32(bytes).toString(16).padStart(8, '0');
const flight = 'flight/flight_00.jsonl';
const debug = 'debug/debug_00.log';
const old = 'flight/flight_03.jsonl';
const meta = Buffer.from('{"flight_active_slot":0,"flight_slot_count":4}');
const logs = {'meta.json': meta, [flight]: Buffer.from('{"boot":1}\n'), [debug]: Buffer.alloc(3100, 65)};
const ready = 'READY diagnostics_v1 boot_info_v1 sd_logs_v1 coredump_export_v1';

function documentFrames(value) {
  const bytes = Buffer.from(JSON.stringify(value));
  const lines = [];
  for (let i = 0; i < bytes.length; i += 120)
    lines.push('DOC_DATA ' + i / 120 + ' ' + bytes.subarray(i, i + 120).toString('base64'));
  return [...lines, 'DOC_DONE ' + bytes.length + ' ' + crc(bytes)].join('\nWRDIAG/1 ');
}

function respond(cmd) {
  const [op, arg, offset, length] = cmd.split(' ');
  switch (op) {
    case 'HELLO': return ready;
    case 'INFO': return 'INFO 99 2 9007199254740992 9007199254740993 1024 1 1 1 11 0 v2.3.13 abc export_v1';
    case 'BOOT': return documentFrames({ kind:'boot', boot_id:'99' });
    case 'ERROR': return documentFrames({ kind:'error', sequence:arg, message:'电量' });
    case 'CRASH': return documentFrames({ kind:'crash', sequence:arg });
    case 'SD_LIST': return documentFrames({ kind:'sd_list', sd_ready:true,
      files:Object.entries(logs).map(([path,data]) => ({path, size:data.length})) });
    case 'SD_READ': {
      const bytes = logs[arg].subarray(+offset, +offset + +length);
      return ['SD_DATA',arg,offset,bytes.length,crc(bytes),bytes.toString('base64')].join(' ');
    }
    case 'CLOSE': return 'OK CLOSE';
    default: throw Error('Unexpected command ' + cmd);
  }
}

function device(reply = respond) {
  const commands = [];
  let controller;
  return {
    commands,
    async open(options) { assert.equal(options.baudRate, 115200); },
    async close() {
      assert.equal(this.readable.locked || this.writable.locked, false);
      this.closed = true;
    },
    readable: new ReadableStream({start(c) {controller = c;}}),
    writable: new WritableStream({write(data) {
      const line = strFromU8(data);
      assert.match(line, /^WRDIAG\/1 (HELLO|INFO|BOOT|ERROR \d+|CRASH \d+|SD_LIST|SD_READ [\w/.]+ \d+ \d+|CLOSE)\n$/);
      const cmd = line.slice(9, -1);
      commands.push(cmd);
      const response = reply(cmd);
      if (!response) return;
      const bytes = Buffer.from('uart noise\r\nlog: WRDIAG/1 ' + response + '\r\n');
      for (let i = 0; i < bytes.length; i += 37) controller.enqueue(bytes.subarray(i, i + 37));
    }}),
  };
}

test('bilingual support navigation and troubleshooting lead to USB export', async () => {
  for (const lang of ['zh','en']) {
    const prefix = lang === 'zh' ? '' : '/en';
    const route = prefix + '/troubleshooting/robot-logs';
    assert.match(JSON.stringify(buildSidebar([{lang,route,title:'USB'}], lang)), new RegExp(route));
    const read = file => readFile('wiki/guides' + prefix + '/troubleshooting/' + file + '.md','utf8');
    assert.match(await read('index'), /robot-logs\.md/);
    assert.match(await read('robot-logs'), /<RobotLogs/);
  }
});

test('recent ZIP decodes fragmented documents, keeps uint64 IDs and never fetches debug or cores', async () => {
  const { exportLogs } = await load();
  const port = device();
  const {zip, warnings} = await exportLogs(port);
  const files = unzipSync(zip);
  assert.deepEqual(warnings, []);
  assert.equal(JSON.parse(strFromU8(files['boot.json'])).boot_id, '99');
  assert.match(strFromU8(files['errors.jsonl']), /9007199254740993.*电量/);
  assert.ok(files['crashes/1.json']);
  assert.equal(strFromU8(files['sd_logs/' + flight]), logs[flight].toString());
  assert.ok(!port.commands.some(s => s.includes(debug)));
  assert.equal(port.commands.at(-1), 'CLOSE');
  assert.ok(port.closed);
});

test('full reads at most 3072 bytes per chunk and archives debug', async () => {
  const { exportLogs } = await load();
  const port = device();
  const files = unzipSync((await exportLogs(port, {full:true})).zip);
  assert.ok(port.commands.includes('SD_READ ' + debug + ' 3072 28'));
  assert.equal(files['sd_logs/' + debug].length, 3100);
});

test('recent plan walks backward across slot wrap and caps total at 1 MiB', async () => {
  const { planLogs } = await load();
  const cap = 1024 ** 2;
  const files = [old,flight,debug].map(path => ({path,size:path === flight ? 100 : cap}));
  assert.deepEqual(planLogs(files, JSON.parse(meta), false), [
    {path:flight, offset:0, size:100}, {path:old, offset:100, size:cap-100}
  ]);
  for (const path of ['../secret','flight/flight_00.jsonl\nCLEAR','debug/debug_08.log','__proto__'])
    assert.throws(() => planLogs([{path,size:9}], {}, true), /invalid/);
  assert.throws(() => planLogs([{path:flight,size:2 ** 32}], {}, true), /invalid/);
});

test('missing SD or old firmware yields an explicit partial archive', async () => {
  const { exportLogs } = await load();
  for (const legacy of [true,false]) {
    const port = device(cmd => {
      if (legacy && cmd === 'HELLO') return 'READY diagnostics_v1';
      if (cmd === 'SD_LIST') return documentFrames({kind:'sd_list',sd_ready:false,files:[]});
      return respond(cmd);
    });
    const {zip, warnings} = await exportLogs(port);
    assert.ok(warnings.includes(legacy ? 'unsupportedSD' : 'noSD'));
    assert.equal(port.commands.includes('BOOT'), !legacy);
    const files = unzipSync(zip);
    assert.deepEqual(JSON.parse(strFromU8(files['manifest.json'])).warnings, warnings);
    assert.ok(files['errors.jsonl']);
  }
});

test('rejects corrupt documents and mismatched or damaged chunks, always releases locks', async () => {
  const { exportLogs } = await load();
  for (const [command, corrupt] of [
    ['BOOT', s => s.replace(/.{8}$/, '00000000')],
    ['BOOT', s => s.replace('DOC_DATA 0','DOC_DATA 2')],
    ['SD_READ', s => s.replace(' 0 ', ' 1 ')],
    ['SD_READ', s => s.replace(/ [0-9a-f]{8} /, ' 00000000 ')],
  ]) {
    const port = device(cmd => cmd.startsWith(command) ? corrupt(respond(cmd)) : respond(cmd));
    await assert.rejects(exportLogs(port), /invalid/);
    assert.ok(port.closed);
  }
});

test('timeout, busy and cancellation release a pending reader without a reset', async () => {
  const { exportLogs } = await load();
  for (const mode of ['timeout','maintenance_busy','abort']) {
    const controller = new AbortController();
    const port = device(() => mode === 'maintenance_busy' ? 'ERROR maintenance_busy finish transfer' : '');
    if (mode === 'abort') setTimeout(() => controller.abort(), 5);
    await assert.rejects(exportLogs(port, {timeout:20,signal:controller.signal}), new RegExp(mode,'i'));
    assert.ok(port.closed);
  }
});

test('retries HELLO after a missed first probe without sending other commands before READY', async () => {
  const { exportLogs } = await load();
  let attempts = 0;
  const port = device(cmd => cmd === 'HELLO' && !attempts++ ? '' : respond(cmd));
  await exportLogs(port,{timeout:100});
  assert.deepEqual(port.commands.slice(0,3),['HELLO','HELLO','INFO']);
});

test('recent exports enforce the error cap and report missing records without hiding data', async () => {
  const { exportLogs } = await load();
  const port = device(cmd => {
    if (cmd === 'INFO') return 'INFO 99 1024 1 1024 1024 0 0 0 11 0 v2.3.13 abc export_v1';
    if (cmd === 'ERROR 999') return 'ERROR record_not_found 999';
    return respond(cmd);
  });
  const {warnings,zip} = await exportLogs(port);
  assert.deepEqual(warnings,['rotated']);
  const files = unzipSync(zip);
  assert.equal(strFromU8(files['errors.jsonl']).trim().split('\n').length,99);
  assert.ok(!port.commands.includes('ERROR 924'));
});

test('USB exporter shows local save, cancellation and serial capability checks without network code', async () => {
  const component = await readFile('wiki/.vitepress/theme/RobotLogs.vue','utf8');
  for (const part of ['requestPort','WATCHE_SERIAL_FILTERS','isSecureContext','AbortController','revokeObjectURL','download','onUnmounted']) {
    assert.ok(component.includes(part), part);
  }
  for (const source of [component, ...await Promise.all(['diagnostic-serial','robot-logs'].map(name => readFile('wiki/' + name + '.mjs','utf8')))]) {
    assert.doesNotMatch(source, /\b(fetch|XMLHttpRequest|sendBeacon|setSignals|SD_CLEAR|CLEAR|esptool)\b/);
  }
});

test('a temporarily unavailable SD card is retried before falling back to internal logs', async () => {
  const { exportLogs } = await load();
  let lists = 0;
  const port = device(cmd => {
    if (cmd === 'SD_LIST' && ++lists === 1) {
      return documentFrames({kind:'sd_list',sd_ready:false,files:[]});
    }
    return respond(cmd);
  });
  const {zip,warnings} = await exportLogs(port);
  assert.equal(lists,2);
  assert.ok(unzipSync(zip)['sd_logs/' + flight]);
  assert.deepEqual(warnings,[]);
});

test('cancel while waiting for SD readiness stops further queries and closes the port', async () => {
  const { exportLogs } = await load();
  const control = new AbortController();
  const port = device(cmd => {
    if (cmd !== 'SD_LIST') return respond(cmd);
    setTimeout(() => control.abort(), 10);
    return documentFrames({kind:'sd_list',sd_ready:false,files:[]});
  });
  await assert.rejects(exportLogs(port,{signal:control.signal}), /abort/i);
  assert.equal(port.commands.filter(cmd => cmd === 'SD_LIST').length,1);
  assert.equal(port.commands.at(-1),'CLOSE');
});

test('both guides explain duplicate macOS ports and the limits of recent logs', async () => {
  for (const locale of ['', 'en/']) {
    const guide = await readFile('wiki/guides/' + locale + 'troubleshooting/robot-logs.md','utf8');
    for (const term of ['macOS','wchusbserial','usbmodem','100','1 MiB','SERIAL-B']) {
      assert.ok(guide.includes(term), 'Missing ' + term + ' in ' + locale);
    }
  }
});
