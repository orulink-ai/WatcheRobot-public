import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { unzipSync, zipSync } from 'fflate';
import {
  ESP_APP_DESC_IMAGE_OFFSET,
  ESP_APP_DESC_MAGIC,
  FACTORY_RESET_MARKER_DEFAULT_OFFSET,
  FACTORY_RESET_MARKER_SECTOR_SIZE,
  STMOTA_PARTITION_OFFSET,
  buildFactoryResetMarkerSector,
  buildFlashPlan,
  classifyDeviceAcrossSlots,
  classifyDeviceEdition,
  compareSemver,
  crc32,
  createBootSyncTracker,
  decidePortConnectAction,
  extractAppSlotOffsets,
  handleUsbDisconnectState,
  isAllowedJobyProxyTarget,
  lookupSha256,
  md5Hex,
  parseBootLogLine,
  parseEspAppDesc,
  parseFlashArgs,
  parseJobyFirmwareZip,
  parsePartitionTable,
  parseSha256Sums,
  parseWrsdReadyLine,
  resolveStmotaPartition,
  selectLatestJobyAndStm32Releases,
  sha256Hex,
  stripAnsiEscapeCodes,
  validateStmotaBytes,
  verifyReleaseAssetIntegrity,
} from '../joby-firmware.mjs';
import { createJobyProxyHandler, parseJobyProxyRequest } from '../joby-dev-proxy.mjs';

function makeValidStmota(payloadLength = 8192) {
  const bytes = new Uint8Array(4096 + payloadLength);
  bytes.set(new TextEncoder().encode('WSTMSTG1'), 0);
  for (let i = 8; i < bytes.length; i += 1) {
    bytes[i] = i & 0xff;
  }
  return bytes;
}

function encodePartitionEntry({ type, subtype, offset, size, label }) {
  const rec = new Uint8Array(32);
  rec[0] = 0xaa;
  rec[1] = 0x50;
  rec[2] = type;
  rec[3] = subtype;
  const view = new DataView(rec.buffer);
  view.setUint32(4, offset, true);
  view.setUint32(8, size, true);
  rec.set(new TextEncoder().encode(label).subarray(0, 15), 12);
  return rec;
}

function makePartitionTable({
  stmotaOffset = STMOTA_PARTITION_OFFSET,
  stmotaSize = 0x20000,
  includeStmota = true,
  extraPartitions = [],
} = {}) {
  const entries = [
    { type: 1, subtype: 0x02, offset: 0x9000, size: 0x6000, label: 'nvs' },
    { type: 0, subtype: 0x10, offset: 0x20000, size: 0x500000, label: 'ota_0' },
    { type: 0, subtype: 0x11, offset: 0x520000, size: 0x500000, label: 'ota_1' },
    ...extraPartitions,
  ];
  if (includeStmota) {
    entries.push({ type: 1, subtype: 0x42, offset: stmotaOffset, size: stmotaSize, label: 'stmota' });
  }
  const buf = new Uint8Array((entries.length + 1) * 32);
  buf.fill(0xff);
  entries.forEach((entry, index) => {
    buf.set(encodePartitionEntry(entry), index * 32);
  });
  return buf;
}

function makeAppSlotHeader({
  version = 'v2.3.12-joby',
  projectName = 'Watcher-AIChat',
  idfVersion = 'v6.0.2',
  magic = ESP_APP_DESC_MAGIC,
  totalSize = 1024,
} = {}) {
  const buf = new Uint8Array(totalSize);
  const view = new DataView(buf.buffer);
  const enc = new TextEncoder();
  view.setUint32(ESP_APP_DESC_IMAGE_OFFSET, magic, true);
  buf.set(enc.encode(version).subarray(0, 31), ESP_APP_DESC_IMAGE_OFFSET + 16);
  buf.set(enc.encode(projectName).subarray(0, 31), ESP_APP_DESC_IMAGE_OFFSET + 48);
  buf.set(enc.encode(idfVersion).subarray(0, 31), ESP_APP_DESC_IMAGE_OFFSET + 112);
  return buf;
}

async function makeSyntheticJobyZip({
  brand = 'joby',
  id = 'watcherobot-joby-xiaozhi',
  version = '2.3.12-joby',
  appDescVersion = 'v2.3.12-joby',
  tamperSha = false,
  omitSegmentSha = false,
  overlap = false,
  hitProtectedNvs = false,
  badPath = false,
  stmotaOffset = STMOTA_PARTITION_OFFSET,
  stmotaSize = 0x20000,
  includeStmotaPartition = true,
  extraPartitions = [],
} = {}) {
  const bootloader = new Uint8Array([0xe9, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07]);
  const partTable = makePartitionTable({
    stmotaOffset,
    stmotaSize,
    includeStmota: includeStmotaPartition,
    extraPartitions,
  });
  const app = makeAppSlotHeader({ version: appDescVersion, projectName: 'Watcher-AIChat', totalSize: 1024 });

  const bootSha = await sha256Hex(bootloader);
  const partSha = await sha256Hex(partTable);
  const appSha = tamperSha ? '0'.repeat(64) : await sha256Hex(app);

  const appOffset = overlap ? 0x8010 : hitProtectedNvs ? 0x9000 : 0x20000;
  const appSegment = { offset: appOffset, path: 'Watcher-AIChat.bin', size: app.length };
  if (!omitSegmentSha) appSegment.sha256 = appSha;

  const manifest = {
    schema_version: 2,
    id,
    version,
    chip: 'esp32s3',
    brand,
    flash_size: 33554432,
    segments: [
      { offset: 0x0, path: badPath ? '../bootloader.bin' : 'bootloader/bootloader.bin', size: bootloader.length, sha256: bootSha },
      { offset: 0x8000, path: 'partition_table/partition-table.bin', size: partTable.length, sha256: partSha },
      appSegment,
    ],
  };

  const files = {
    'firmware.json': new TextEncoder().encode(JSON.stringify(manifest)),
    'flash_args.txt': new TextEncoder().encode('--flash_mode dio --flash_freq 80m --flash_size 32MB\n'),
    'bootloader/bootloader.bin': bootloader,
    'partition_table/partition-table.bin': partTable,
    'Watcher-AIChat.bin': app,
  };
  return zipSync(files, { level: 0 });
}

test('md5Hex matches Node crypto MD5 across edge-case lengths', () => {
  const samples = [
    new Uint8Array(0),
    new TextEncoder().encode('abc'),
    new TextEncoder().encode('The quick brown fox jumps over the lazy dog'),
    new Uint8Array(55).fill(0x61),
    new Uint8Array(56).fill(0x62),
    new Uint8Array(64).fill(0x63),
    new Uint8Array(4099).map((_, i) => (i * 31) & 0xff),
  ];
  for (const sample of samples) {
    const expected = crypto.createHash('md5').update(sample).digest('hex');
    assert.equal(md5Hex(sample), expected, `MD5 mismatch for length ${sample.length}`);
  }
});

test('crc32 and buildFactoryResetMarkerSector match ESP32 WFRSTG1 contract', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);

  const sector = buildFactoryResetMarkerSector();
  assert.equal(sector.length, FACTORY_RESET_MARKER_SECTOR_SIZE);
  assert.equal(new TextDecoder().decode(sector.subarray(0, 8)), 'WFRSTG1\0');
  const view = new DataView(sector.buffer);
  assert.equal(view.getUint32(8, true), 1);
  assert.equal(view.getUint32(12, true), 0);
  assert.equal(view.getUint32(16, true), crc32(sector.subarray(0, 16)));
  for (let i = 20; i < sector.length; i += 1) {
    assert.equal(sector[i], 0xff);
  }
});

test('parseEspAppDesc, classifyDeviceEdition, and classifyDeviceAcrossSlots block Standard/CN/JoyInside and multi-slot mixes', () => {
  const jobyDesc = parseEspAppDesc(makeAppSlotHeader({ version: 'v2.3.12-joby', projectName: 'Watcher-AIChat' }));
  assert.equal(jobyDesc.version, 'v2.3.12-joby');
  assert.equal(classifyDeviceEdition(jobyDesc).edition, 'joby');

  const stdDesc = parseEspAppDesc(makeAppSlotHeader({ version: 'v2.3.12', projectName: 'Watcher-AIChat' }));
  assert.equal(classifyDeviceEdition(stdDesc).edition, 'non_joby');

  const joyDesc = parseEspAppDesc(makeAppSlotHeader({ version: 'v2.3.12-joyinside', projectName: 'Watcher-AIChat' }));
  assert.equal(classifyDeviceEdition(joyDesc).edition, 'non_joby');

  // Mainland China JOBY variant must be classified as non_joby (blocked!)
  const cnJobyDesc = parseEspAppDesc(makeAppSlotHeader({ version: 'v2.3.12-joby-cn', projectName: 'Watcher-AIChat' }));
  assert.equal(classifyDeviceEdition(cnJobyDesc).edition, 'non_joby');

  // Multi-slot: a stale JOBY ota_0 behind a non-JOBY ota_1 MUST still hard-block as non_joby
  assert.equal(classifyDeviceAcrossSlots([jobyDesc, stdDesc]).edition, 'non_joby');
  assert.equal(classifyDeviceAcrossSlots([jobyDesc, null]).edition, 'joby');
  // Incomplete read must downgrade joby -> unknown so a readable JOBY slot cannot mask an unreadable slot,
  // while still hard-blocking when a confirmed non-JOBY slot was read.
  assert.equal(classifyDeviceAcrossSlots([jobyDesc], { incompleteRead: true }).edition, 'unknown');
  assert.equal(classifyDeviceAcrossSlots([jobyDesc, stdDesc], { incompleteRead: true }).edition, 'non_joby');

  const blank = new Uint8Array(0x120).fill(0xff);
  assert.equal(parseEspAppDesc(blank), null);
  assert.equal(classifyDeviceAcrossSlots([null]).edition, 'unknown');

  const pt = makePartitionTable();
  assert.deepEqual(extractAppSlotOffsets(pt), [0x20000, 0x520000]);
});

test('selectLatestJobyAndStm32Releases selects highest stable Global JOBY and Global STM32 with deterministic htmlUrl', () => {
  const releases = [
    {
      tag_name: 'v2.4.0',
      draft: false,
      prerelease: false,
      assets: [{ name: 'watcherobot-xiaozhi-v2.4.0-esp32s3.zip', size: 9_000_000 }],
    },
    {
      tag_name: 'joby-v2.3.13',
      draft: false,
      prerelease: true,
      assets: [{ name: 'watcherobot-xiaozhi-joby-v2.3.13-esp32s3.zip', size: 9_100_000 }],
    },
    {
      tag_name: 'joby-v2.3.12',
      draft: false,
      prerelease: false,
      html_url: 'javascript:alert(1)',
      published_at: '2026-12-20T00:00:00Z',
      assets: [
        { name: 'watcherobot-xiaozhi-joby-v2.3.12-esp32s3.zip', size: 9_133_763 },
        { name: 'SHA256SUMS.txt', size: 120 },
      ],
    },
    {
      tag_name: 'stm32-v0.1.8',
      draft: false,
      prerelease: false,
      published_at: '2026-12-18T00:00:00Z',
      assets: [
        { name: 'watcherobot-stm32-v0.1.8.stmota.bin', size: 58_948 },
        { name: 'SHA256SUMS.txt', size: 200 },
      ],
    },
  ];

  const { joby, stm32 } = selectLatestJobyAndStm32Releases(releases);
  assert.equal(joby.tag, 'joby-v2.3.12');
  assert.equal(joby.displayVersion, 'v2.3.12-joby');
  // Untrusted release.html_url is ignored in favor of deterministic GitHub URL
  assert.equal(joby.htmlUrl, 'https://github.com/orulink-ai/WatcheRobot-firmware-releases/releases/tag/joby-v2.3.12');
  assert.equal(joby.proxyDownloadUrl, '/api/joby-firmware/download/joby-v2.3.12/watcherobot-xiaozhi-joby-v2.3.12-esp32s3.zip');
  assert.equal(stm32.tag, 'stm32-v0.1.8');
  assert.equal(stm32.displayVersion, 'v0.1.8');
  assert.ok(compareSemver('2.3.12-joby', '2.3.9-joby') > 0);
});

test('proxy allowlist strictly accepts only Global JOBY & Global STM32 release assets', () => {
  assert.equal(isAllowedJobyProxyTarget('joby-v2.3.12', 'watcherobot-xiaozhi-joby-v2.3.12-esp32s3.zip'), true);
  assert.equal(isAllowedJobyProxyTarget('joby-v2.3.12', 'SHA256SUMS.txt'), true);
  assert.equal(isAllowedJobyProxyTarget('stm32-v0.1.8', 'watcherobot-stm32-v0.1.8.stmota.bin'), true);
  assert.equal(isAllowedJobyProxyTarget('stm32-v0.1.8', 'SHA256SUMS.txt'), true);

  assert.equal(isAllowedJobyProxyTarget('stm32-v0.1.8', 'release-metadata.json'), false);
  assert.equal(isAllowedJobyProxyTarget('v2.3.12', 'watcherobot-xiaozhi-v2.3.12-esp32s3.zip'), false);
  assert.equal(isAllowedJobyProxyTarget('joby-v2.3.12', 'watcherobot-stm32-v0.1.8.stmota.bin'), false);
  assert.equal(isAllowedJobyProxyTarget('joby-v2.3.12', '../secret.txt'), false);

  assert.deepEqual(parseJobyProxyRequest('/api/joby-firmware/releases?ts=1'), { kind: 'releases' });
  assert.deepEqual(
    parseJobyProxyRequest('/api/joby-firmware/download/stm32-v0.1.8/watcherobot-stm32-v0.1.8.stmota.bin'),
    { kind: 'download', tag: 'stm32-v0.1.8', asset: 'watcherobot-stm32-v0.1.8.stmota.bin' },
  );
  assert.deepEqual(parseJobyProxyRequest('/api/joby-firmware/download/v2.3.12/other.zip'), { kind: 'invalid' });
  assert.equal(parseJobyProxyRequest('/products/watcherobot/joby-support'), null);
});

test('verifyReleaseAssetIntegrity enforces mandatory SHA256SUMS.txt and rejects missing or mismatched hashes', async () => {
  const bytes = new TextEncoder().encode('joby-payload-bytes');
  const validSha = await sha256Hex(bytes);
  const sumsText = `${validSha}  ./watcherobot-xiaozhi-joby-v2.3.12-esp32s3.zip\n`;

  assert.equal(
    await verifyReleaseAssetIntegrity({ assetName: 'watcherobot-xiaozhi-joby-v2.3.12-esp32s3.zip', sha256SumsText: sumsText, bytes }),
    validSha,
  );
  await assert.rejects(
    () => verifyReleaseAssetIntegrity({ assetName: 'watcherobot-xiaozhi-joby-v2.3.12-esp32s3.zip', sha256SumsText: '', bytes }),
    err => err.code === 'MISSING_SHA256SUMS',
  );
  await assert.rejects(
    () => verifyReleaseAssetIntegrity({ assetName: 'other.zip', sha256SumsText: sumsText, bytes }),
    err => err.code === 'MISSING_ASSET_SHA256',
  );
  await assert.rejects(
    () => verifyReleaseAssetIntegrity({
      assetName: 'watcherobot-xiaozhi-joby-v2.3.12-esp32s3.zip',
      sha256SumsText: `${'0'.repeat(64)}  watcherobot-xiaozhi-joby-v2.3.12-esp32s3.zip\n`,
      bytes,
    }),
    err => err.code === 'ASSET_SHA256_MISMATCH',
  );

  const hashA = 'a'.repeat(64);
  const sums = parseSha256Sums(`${hashA}  ./watcherobot-xiaozhi-joby-v2.3.12-esp32s3.zip\n`);
  assert.equal(lookupSha256(sums, 'watcherobot-xiaozhi-joby-v2.3.12-esp32s3.zip'), hashA);
  assert.deepEqual(parseFlashArgs('--flash_mode dio --flash_freq 80m --flash_size 32MB'), {
    flashMode: 'dio',
    flashFreq: '80m',
    flashSize: '32MB',
  });
});

test('parseJobyFirmwareZip and buildFlashPlan validate dynamic stmota partition, protected partitions, embedded JOBY descriptor, and mandatory SHA-256', async () => {
  const validZip = await makeSyntheticJobyZip();
  const parsed = await parseJobyFirmwareZip(validZip, unzipSync);
  assert.equal(parsed.metadata.version, '2.3.12-joby');
  assert.equal(parsed.stmotaPartition.offset, STMOTA_PARTITION_OFFSET);
  assert.equal(parsed.factoryResetMarkerOffset, FACTORY_RESET_MARKER_DEFAULT_OFFSET);
  assert.ok(parsePartitionTable(parsed.segments[1].data).some(p => p.label === 'stmota'));

  const stmota = makeValidStmota();
  validateStmotaBytes(stmota);

  // Relocated stmota partition at 0x1600000 (0x20000): BOTH stmota payload and reset marker follow partition table
  const relocatedZip = await makeSyntheticJobyZip({ stmotaOffset: 0x1600000, stmotaSize: 0x20000 });
  const relocatedParsed = await parseJobyFirmwareZip(relocatedZip, unzipSync);
  const relocatedPlan = buildFlashPlan({
    jobyPackage: relocatedParsed,
    stmotaBytes: stmota,
    factoryReset: true,
  });
  assert.equal(relocatedPlan.fileArray[3].address, 0x1600000);
  assert.equal(relocatedPlan.fileArray[4].address, 0x161f000);

  // stmota overlapping another partition (e.g. ota_1 at 0x520000..0xa20000) MUST be rejected
  const overlappingStmotaZip = await makeSyntheticJobyZip({ stmotaOffset: 0x520000, stmotaSize: 0x20000 });
  await assert.rejects(() => parseJobyFirmwareZip(overlappingStmotaZip, unzipSync), err => err.code === 'STMOTA_PARTITION_OVERLAP');

  // Segment overlapping protected partition (nvs at 0x9000) MUST be rejected
  const hitNvsZip = await makeSyntheticJobyZip({ hitProtectedNvs: true });
  await assert.rejects(() => parseJobyFirmwareZip(hitNvsZip, unzipSync), err => err.code === 'PROTECTED_PARTITION_OVERLAP');

  // Mispackaged non-JOBY app binary inside JOBY ZIP MUST be rejected
  const badAppZip = await makeSyntheticJobyZip({ appDescVersion: 'v2.3.12' });
  await assert.rejects(() => parseJobyFirmwareZip(badAppZip, unzipSync), err => err.code === 'NOT_JOBY_APP_IMAGE');

  // Empty version in firmware.json MUST be rejected
  const emptyVerZip = await makeSyntheticJobyZip({ version: '' });
  await assert.rejects(() => parseJobyFirmwareZip(emptyVerZip, unzipSync), err => err.code === 'MISSING_VERSION');

  // Mainland China JOBY package MUST be rejected
  const cnJobyZip = await makeSyntheticJobyZip({ version: '2.3.12-joby-cn', appDescVersion: 'v2.3.12-joby-cn' });
  await assert.rejects(() => parseJobyFirmwareZip(cnJobyZip, unzipSync), err => err.code === 'NOT_GLOBAL_JOBY_FIRMWARE');

  // Missing stmota partition / tiny stmota / missing sha256 / non-JOBY / tampered / overlap / traversal
  await assert.rejects(async () => parseJobyFirmwareZip(await makeSyntheticJobyZip({ includeStmotaPartition: false }), unzipSync), err => err.code === 'MISSING_STMOTA_PARTITION');
  const tinyParsed = await parseJobyFirmwareZip(await makeSyntheticJobyZip({ stmotaOffset: 0x1600000, stmotaSize: 0x3000 }), unzipSync);
  assert.throws(() => buildFlashPlan({ jobyPackage: tinyParsed, stmotaBytes: stmota, factoryReset: true }), err => err.code === 'STMOTA_PARTITION_TOO_SMALL');
  await assert.rejects(async () => parseJobyFirmwareZip(await makeSyntheticJobyZip({ omitSegmentSha: true }), unzipSync), err => err.code === 'MISSING_SEGMENT_SHA256');
  await assert.rejects(async () => parseJobyFirmwareZip(await makeSyntheticJobyZip({ brand: 'watcher', id: 'watcherobot-xiaozhi', version: '2.3.12' }), unzipSync), err => err.code === 'NOT_JOBY_FIRMWARE');
  await assert.rejects(async () => parseJobyFirmwareZip(await makeSyntheticJobyZip({ tamperSha: true }), unzipSync), err => err.code === 'SEGMENT_SHA256_MISMATCH');
  await assert.rejects(async () => parseJobyFirmwareZip(await makeSyntheticJobyZip({ overlap: true }), unzipSync), err => err.code === 'SEGMENT_OVERLAP');
  await assert.rejects(async () => parseJobyFirmwareZip(await makeSyntheticJobyZip({ badPath: true }), unzipSync), err => err.code === 'INVALID_SEGMENT');
  assert.throws(() => validateStmotaBytes(new Uint8Array(5000)), err => err.code === 'INVALID_STMOTA_MAGIC');
  assert.throws(() => resolveStmotaPartition([]), err => err.code === 'MISSING_PARTITION_TABLE');
});

test('createBootSyncTracker prevents premature success across version mismatch, active sync, missing read-back, and same-batch failure', () => {
  const t1 = createBootSyncTracker({ expectedEspVersion: '2.3.12-joby', expectedStm32Version: '0.1.8' });
  const r1 = t1.feedBatch([
    'WRSD/2 READY v1.0.0 mounted 1024 4096 fw=2.3.11-joby stm32=0.1.8 stm32_dirty=0 stm32_sync=running stm32_sync_pct=65 caps=stm32_staged_v1',
  ]);
  assert.equal(r1.snapshot.status, 'esp_version_mismatch');

  const t2 = createBootSyncTracker({ expectedEspVersion: '2.3.12-joby', expectedStm32Version: '0.1.8' });
  const r2 = t2.feedBatch([
    'WRSD/2 READY v1.0.0 mounted 1024 4096 fw=2.3.12-joby stm32=0.1.8 stm32_dirty=0 stm32_sync=running stm32_sync_pct=65 caps=stm32_staged_v1',
  ]);
  assert.equal(r2.snapshot.terminal, false);
  assert.equal(r2.snapshot.status, 'running');
  assert.equal(t2.evaluate({ timedOut: true }).status, 'sync_in_progress_timeout');

  const t3 = createBootSyncTracker({ expectedEspVersion: '2.3.12-joby', expectedStm32Version: '0.1.8' });
  const r3 = t3.feedBatch([
    'I (1698) MAIN: Boot first frame flushed successfully; backlight enabled at 100%',
    'I (4159) MCU_OBS: evt=stm32_build_info fw=0.1.8 hw=1 branch=main commit=deadbeef0000 dirty=0',
  ]);
  assert.equal(r3.snapshot.terminal, false);
  assert.equal(t3.evaluate({ timedOut: true }).status, 'flash_verified_boot_unconfirmed');

  const t4 = createBootSyncTracker({ expectedEspVersion: '2.3.12-joby', expectedStm32Version: '0.1.8' });
  const r4 = t4.feedBatch([
    'I (1021) MAIN: Firmware version: project=Watcher-AIChat version=v2.3.12-joby idf=v6.0.2',
    'I (4159) MCU_OBS: evt=stm32_build_info fw=0.1.8 hw=1 branch=main commit=deadbeef0000 dirty=0',
    'W (5200) SU: Staged STM32 power gate not satisfied; clearing stmota header',
  ]);
  assert.equal(r4.snapshot.terminal, true);
  assert.equal(r4.snapshot.status, 'stm32_failed');

  const t5 = createBootSyncTracker({ expectedEspVersion: '2.3.12-joby', expectedStm32Version: '0.1.8' });
  const r5 = t5.feedBatch([
    'I (1021) MAIN: Firmware version: project=Watcher-AIChat version=v2.3.12-joby idf=v6.0.2',
    'I (4159) MCU_OBS: evt=stm32_build_info fw=0.1.8 hw=1 branch=main commit=deadbeef0000 dirty=0',
    'I (4210) SU: Staged STM32 v0.1.8 (deadbeef) already active and clean; clearing stmota header',
  ]);
  assert.equal(r5.snapshot.terminal, true);
  assert.equal(r5.snapshot.status, 'synced');
  assert.equal(r5.snapshot.espVersion, 'v2.3.12-joby');
  assert.equal(r5.snapshot.stm32Version, 'v0.1.8');

  const t6 = createBootSyncTracker({ expectedEspVersion: '2.3.12-joby', expectedStm32Version: '0.1.8' });
  const r6a = t6.feedBatch([
    'I (1021) MAIN: Firmware version: project=Watcher-AIChat version=v2.3.12-joby idf=v6.0.2',
    'I (4159) MCU_OBS: evt=stm32_build_info fw=0.1.7 hw=1 branch=main commit=000000000000 dirty=0',
    'I (4165) MAIN: Detected USB-staged STM32 package in stmota; starting offline sync before app open',
    'I (7000) SYSTEM_UPDATE: state=3 progress=50 message=Installing STM32. Keep power connected.',
  ]);
  assert.equal(r6a.snapshot.terminal, false);
  assert.equal(r6a.snapshot.status, 'running');
  const r6b = t6.feedBatch([
    'I (13000) SYSTEM_UPDATE: state=5 progress=100 message=STM32 updated. Restarting...',
  ]);
  assert.equal(r6b.snapshot.terminal, true);
  assert.equal(r6b.snapshot.status, 'synced');
  assert.equal(r6b.snapshot.espVersion, 'v2.3.12-joby');
  assert.equal(r6b.snapshot.stm32Version, null);

  // Empty expected version must never silently pass as synced
  const t7 = createBootSyncTracker({ expectedEspVersion: '', expectedStm32Version: '0.1.8' });
  const r7 = t7.feedBatch([
    'I (1021) MAIN: Firmware version: project=Watcher-AIChat version=v2.3.12-joby idf=v6.0.2',
    'I (4210) SU: Staged STM32 v0.1.8 (deadbeef) already active and clean; clearing stmota header',
  ]);
  assert.equal(r7.snapshot.terminal, false);

  // ANSI-colored ESP-IDF boot logs must not corrupt version or WRSD/2 tokens
  assert.equal(stripAnsiEscapeCodes('\x1b[0;32mI (50) app_init: App version: v2.3.12-joby\x1b[0m'), 'I (50) app_init: App version: v2.3.12-joby');
  assert.deepEqual(
    parseBootLogLine('\x1b[0;32mI (50) app_init: App version: v2.3.12-joby\x1b[0m'),
    { type: 'esp_version', version: 'v2.3.12-joby' },
  );
  const t8 = createBootSyncTracker({ expectedEspVersion: '2.3.12-joby', expectedStm32Version: '0.1.8' });
  const r8 = t8.feedBatch([
    '\x1b[0;32mI (50) app_init: App version: v2.3.12-joby\x1b[0m',
    '\x1b[0;32mWRSD/2 READY v1.0.0 mounted 1024 4096 fw=2.3.12-joby stm32=0.1.8 stm32_dirty=0 stm32_sync=done caps=stm32_staged_v1\x1b[0m',
  ]);
  assert.equal(r8.snapshot.terminal, true);
  assert.equal(r8.snapshot.status, 'synced');
  assert.equal(r8.snapshot.espVersion, '2.3.12-joby');
  assert.equal(r8.snapshot.stm32Version, 'v0.1.8');

  // Stale pre-update stm32Version observed during sync (even if stm32_sync_started was missed)
  // must be cleared on stm32_updated so synced state is still reached.
  const t9 = createBootSyncTracker({ expectedEspVersion: '2.3.12-joby', expectedStm32Version: '0.1.8' });
  const r9 = t9.feedBatch([
    'I (1021) MAIN: Firmware version: project=Watcher-AIChat version=v2.3.12-joby idf=v6.0.2',
    'WRSD/2 READY v1.0.0 mounted 1024 4096 fw=2.3.12-joby stm32=0.1.7 stm32_dirty=0 stm32_sync=running stm32_sync_pct=40 caps=stm32_staged_v1',
    'I (13000) SYSTEM_UPDATE: state=5 progress=100 message=STM32 updated. Restarting...',
  ]);
  assert.equal(r9.snapshot.terminal, true);
  assert.equal(r9.snapshot.status, 'synced');
  assert.equal(r9.snapshot.stm32Version, null);

  // Permanent reopen failure reports distinct reopen_failed status
  const t10 = createBootSyncTracker({ expectedEspVersion: '2.3.12-joby', expectedStm32Version: '0.1.8' });
  const r10 = t10.evaluate({ timedOut: true, reopenFailed: true, failureDetail: 'NetworkError: Failed to open serial port' });
  assert.equal(r10.terminal, true);
  assert.equal(r10.status, 'reopen_failed');
  assert.match(r10.failureDetail, /Failed to open serial port/);
});

test('createJobyProxyHandler serves stale cached releases on upstream failure and avoids Content-Length mismatch on encoded assets', async () => {
  let fakeNow = 1_000_000;
  let releaseCall = 0;
  let redirectBodyCancelled = false;
  let headBodyCancelled = false;
  const seenHeaders = [];

  const mockFetch = async (url, opts = {}) => {
    seenHeaders.push({ url, headers: opts.headers });
    if (url.includes('/releases?per_page=100')) {
      releaseCall += 1;
      if (releaseCall === 1) {
        return new Response(JSON.stringify([{ tag_name: 'joby-v2.3.12' }]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (releaseCall === 2) {
        return new Response('rate limited', { status: 403 });
      }
      throw new Error('network timeout');
    }
    if (url.startsWith('https://github.com/')) {
      return {
        status: 302,
        ok: false,
        headers: new Headers({ location: 'https://objects.githubusercontent.com/joby-test/SHA256SUMS.txt' }),
        body: {
          cancel: async () => {
            redirectBodyCancelled = true;
          },
        },
      };
    }
    return {
      status: 200,
      ok: true,
      headers: new Headers({
        'content-type': 'text/plain; charset=utf-8',
        'content-encoding': 'gzip',
        'content-length': '42',
      }),
      body: {
        cancel: async () => {
          headBodyCancelled = true;
        },
      },
    };
  };

  const handler = createJobyProxyHandler({ fetchImpl: mockFetch, nowImpl: () => fakeNow });
  const runReq = (method, url) =>
    new Promise(resolve => {
      const headers = {};
      let body = '';
      const res = {
        statusCode: 200,
        headersSent: false,
        setHeader(k, v) {
          headers[k.toLowerCase()] = v;
        },
        on() {},
        end(chunk) {
          if (chunk) body += String(chunk);
          resolve({ statusCode: res.statusCode, headers, body });
        },
      };
      handler({ method, url }, res, () => resolve({ nextCalled: true }));
    });

  // 1) Initial MISS caches releases
  const first = await runReq('GET', '/api/joby-firmware/releases');
  assert.equal(first.statusCode, 200);
  assert.equal(first.headers['x-joby-cache'], 'MISS');

  // 2) Expire TTL -> upstream 403 -> serves STALE cached body
  fakeNow += 6 * 60 * 1000;
  const second = await runReq('GET', '/api/joby-firmware/releases');
  assert.equal(second.statusCode, 200);
  assert.equal(second.headers['x-joby-cache'], 'STALE');
  assert.equal(second.headers['cache-control'], 'no-cache');
  assert.match(second.body, /joby-v2\.3\.12/);

  // 3) Upstream throws -> still serves STALE cached body
  const third = await runReq('GET', '/api/joby-firmware/releases');
  assert.equal(third.statusCode, 200);
  assert.equal(third.headers['x-joby-cache'], 'STALE');

  // 4) Download HEAD request cancels redirect & upstream bodies, requests identity encoding,
  //    and omits compressed Content-Length when Content-Encoding is present.
  const dl = await runReq('HEAD', '/api/joby-firmware/download/joby-v2.3.12/SHA256SUMS.txt');
  assert.equal(dl.statusCode, 200);
  assert.equal(redirectBodyCancelled, true);
  assert.equal(headBodyCancelled, true);
  assert.equal(dl.headers['content-length'], undefined);
  const assetReqs = seenHeaders.filter(entry => !entry.url.includes('/releases?per_page=100'));
  assert.equal(assetReqs.length, 2);
  for (const entry of assetReqs) {
    assert.equal(entry.headers['Accept-Encoding'], 'identity');
  }
});

test('decidePortConnectAction avoids auto-picking across multiple authorized robots and handleUsbDisconnectState clears busy state', () => {
  const portA = { id: 'robot-1' };
  const portB = { id: 'robot-2' };

  assert.deepEqual(
    decidePortConnectAction({ authorizedPorts: [portA] }),
    { action: 'auto_connect', port: portA, eligibleCount: 1 },
  );
  assert.deepEqual(
    decidePortConnectAction({ authorizedPorts: [portA, portB] }),
    { action: 'request_port', port: null, eligibleCount: 2, reason: 'multiple_ports' },
  );
  assert.deepEqual(
    decidePortConnectAction({ authorizedPorts: [portA], rejectedPorts: new Set([portA]) }),
    { action: 'request_port', port: null, eligibleCount: 0, reason: 'no_authorized_port' },
  );

  for (const phase of ['downloading', 'parsing', 'flashing']) {
    const next = handleUsbDisconnectState({ connectionPhase: 'connected', flashPhase: phase });
    assert.equal(next.ignore, false);
    assert.equal(next.connectionPhase, 'idle');
    assert.equal(next.flashPhase, 'error');
    assert.equal(next.shouldAbortTask, true);
  }
  assert.equal(handleUsbDisconnectState({ connectionPhase: 'idle', flashPhase: 'syncing' }).ignore, true);
});

test('parseWrsdReadyLine and parseBootLogLine parse device status accurately', () => {
  const line =
    'WRSD/2 READY v1.0.0 mounted 1048576 4194304 fw=2.3.11-joby stm32=0.1.7 stm32_commit=deadbeef stm32_dirty=0 stm32_sync=running stm32_sync_pct=65 caps=deferred_replace,stm32_staged_v1';
  const info = parseWrsdReadyLine(line);
  assert.equal(info.firmwareVersion, '2.3.11-joby');
  assert.equal(info.stm32Version, 'v0.1.7');
  assert.equal(info.stm32Dirty, false);
  assert.equal(info.stm32SyncState, 'running');
  assert.equal(info.stm32SyncPercent, 65);
  assert.equal(info.supportsStm32Staged, true);

  assert.deepEqual(
    parseBootLogLine('I (1021) MAIN: Firmware version: project=Watcher-AIChat version=v2.3.12-joby idf=v6.0.2'),
    { type: 'esp_version', version: 'v2.3.12-joby' },
  );
  assert.deepEqual(
    parseBootLogLine('I (4159) MCU_OBS: evt=stm32_build_info fw=0.1.8 hw=1 branch=main commit=deadbeef0000 dirty=0'),
    { type: 'stm32_build_info', stm32Version: 'v0.1.8', stm32Dirty: false },
  );
});
