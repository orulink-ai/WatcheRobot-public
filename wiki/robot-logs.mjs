import { strToU8, strFromU8, zipSync } from 'fflate';
import { check, withDiagnostics } from './diagnostic-serial.mjs';

const MiB = 1024 ** 2;
const json = value => strToU8(JSON.stringify(value, null, 2) + '\n');

function validate(files) {
  check(Array.isArray(files) && files.length <= 12);
  const seen = new Set();
  for (const {path, size} of files) {
    const limit = path === 'meta.json' ? 16384
      : /^flight\/flight_0[0-3]\.jsonl$/.test(path) ? MiB
      : /^debug\/debug_0[0-6]\.log$/.test(path) ? 4 * MiB : 0;
    check(typeof path === 'string' && limit && !seen.has(path)
      && Number.isInteger(size) && size >= 0 && size <= limit);
    seen.add(path);
  }
}

export function planLogs(files, meta, full) {
  validate(files);
  const logs = files.filter(f => f.path !== 'meta.json' && f.size);
  if (full) return logs.map(({path,size}) => ({path,size,offset:0}));
  const flight = logs.filter(f => f.path.startsWith('flight/'));
  if (!flight.length) return [];
  const active = meta?.flight_active_slot;
  const known = Number.isInteger(active) && active >= 0 && active < 4;
  // Without an active slot, sample each tail equally instead of guessing by filename.
  const age = f => (active - Number(f.path.at(-7)) + 4) % 4;
  if (known) flight.sort((a,b) => age(a) - age(b));
  const plan = [];
  let remaining = MiB;
  for (const file of flight) {
    const size = Math.min(file.size, known ? remaining : Math.floor(MiB / flight.length));
    if (size) plan.push({path:file.path, offset:file.size - size, size});
    remaining -= size;
  }
  return plan;
}

function sequences(info, kind, full) {
  if (!Number(info[kind + '_count'])) return [];
  const first = BigInt(info['first_' + kind + '_sequence']);
  const last = BigInt(info['last_' + kind + '_sequence']);
  const ids = [];
  const limit = full ? Infinity : kind === 'error' ? 100 : 3;
  for (let id = last; id >= first && ids.length < limit; --id) ids.push(String(id));
  return ids.reverse();
}

async function collect(client, caps, info, {full = false, onProgress = () => {}}) {
  const warnings = [];
  const files = {};
  const manifest = {info, caps, mode:full ? 'all' : 'recent', warnings, ranges:[]};
  if (caps.includes('boot_info_v1')) {
    const boot = await client.document('boot');
    check(boot.boot_id === info.boot_id);
    files['boot.json'] = json(boot);
  } else warnings.push('unsupportedBoot');

  let plan = [];
  if (caps.includes('sd_logs_v1')) {
    // The serial hub can answer HELLO before the SD logger is ready.
    // Keep requests sequential and retry only an explicitly unavailable card.
    let sd;
    for (const delay of [0, 750, 1500, 3000]) {
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      sd = await client.document('sd_list');
      validate(sd.files);
      if (sd.sd_ready || sd.files.length) break;
    }
    manifest.sd = sd;
    const metadata = sd.files.find(f => f.path === 'meta.json');
    let meta;
    if (metadata?.size) {
      const raw = await client.file({...metadata, offset:0});
      files['sd_logs/meta.json'] = raw;
      try { meta = JSON.parse(strFromU8(raw)); } catch { /* sample all tails */ }
    }
    plan = planLogs(sd.files, meta, full);
    if (!sd.sd_ready && !plan.length) warnings.push('noSD');
    else if (!plan.some(f => f.path.startsWith('flight/'))) warnings.push('noFlight');
    else if (!full && ![0,1,2,3].includes(meta?.flight_active_slot)) warnings.push('unknownOrder');
  } else warnings.push('unsupportedSD');

  const errors = sequences(info,'error',full);
  const crashes = sequences(info,'crash',full);
  const total = plan.reduce((sum,f) => sum + f.size, 0) + (errors.length + crashes.length) * 512;
  let done = 0;
  function advance(amount) {
    done += amount;
    onProgress({done,total});
  }
  advance(0);
  const lines = [];
  for (const [kind,ids] of [['error',errors],['crash',crashes]]) {
    for (const id of ids) {
      try {
        const entry = await client.document(kind,id);
        if (kind === 'error') lines.push(JSON.stringify(entry) + '\n');
        else files['crashes/' + id + '.json'] = json(entry);
      } catch (error) {
        if (error.message !== 'record_not_found') throw error;
        if (!warnings.includes('rotated')) warnings.push('rotated');
        (manifest.missing ??= []).push({kind,id});
      }
      advance(512);
    }
  }
  files['errors.jsonl'] = strToU8(lines.join(''));
  for (const range of plan) {
    let data = await client.file(range, advance);
    // A tail may begin in the middle of a UTF-8 character or JSON record.
    let skipped = 0;
    if (range.offset) {
      const newline = data.indexOf(10);
      skipped = newline < 0 ? data.length : newline + 1;
      data = data.subarray(skipped);
    }
    files['sd_logs/' + range.path] = data;
    manifest.ranges.push({path:range.path,offset:range.offset + skipped,size:data.length});
  }
  files['manifest.json'] = json(manifest);
  return {files,warnings};
}

export async function exportLogs(port, options = {}) {
  const {files,warnings} = await withDiagnostics(port, options,
    (client,caps,info) => collect(client,caps,info,options));
  options.signal?.throwIfAborted();
  return {zip:zipSync(files,{level:1}),warnings};
}
