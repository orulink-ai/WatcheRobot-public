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
  checkStm32OnlyCompatibility,
  classifyDeviceEdition,
  compareSemver,
  crc32,
  createBootSyncTracker,
  decidePortConnectAction,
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
  validateStmotaBytes,
  verifyReleaseAssetIntegrity,
} from '../joby-firmware.mjs';
import { parseJobyProxyRequest } from '../joby-dev-proxy.mjs';

function makeValidStmota(payloadLength = 8192) {
  const bytes = new Uint8Array(4096 + payloadLength);
  bytes.set(new TextEncoder().encode('WSTMSTG1'), 0);
  for (let i = 8; i < bytes.length; i += 1) {
    bytes[i] = i & 0xff;
  }
  return bytes;
}

function makePartitionTableWithStmota(offset = STMOTA_PARTITION_OFFSET, size = 0x20000, includeStmota = true) {
  const buf = new Uint8Array(64);
  buf.fill(0xff);
  if (!includeStmota) return buf;
  buf[0] = 0xaa;
  buf[1] = 0x50;
  buf[2] = 0x01; // data
  buf[3] = 0x42; // stmota subtype
  const view = new DataView(buf.buffer);
  view.setUint32(4, offset, true);
  view.setUint32(8, size, true);
  buf.set(new TextEncoder().encode('stmota'), 12);
  buf[18] = 0;
  return buf;
}

function makeAppSlotHeader({ version = 'v2.3.12-joby', projectName = 'Watcher-AIChat', idfVersion = 'v6.0.2', magic = ESP_APP_DESC_MAGIC } = {}) {
  const buf = new Uint8Array(0x120);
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
  tamperSha = false,
  omitSegmentSha = false,
  overlap = false,
  badPath = false,
  stmotaOffset = STMOTA_PARTITION_OFFSET,
  stmotaSize = 0x20000,
  includeStmotaPartition = true,
} = {}) {
  const bootloader = new Uint8Array([0xe9, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07]);
  const partTable = makePartitionTableWithStmota(stmotaOffset, stmotaSize, includeStmotaPartition);
  const app = new Uint8Array(1024).fill(0x5a);

  const bootSha = await sha256Hex(bootloader);
  const partSha = await sha256Hex(partTable);
  const appSha = tamperSha ? '0'.repeat(64) : await sha256Hex(app);

  const appSegment = { offset: overlap ? 0x8010 : 0x20000, path: 'Watcher-AIChat.bin', size: app.length };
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

test('parseEspAppDesc and classifyDeviceEdition distinguish JOBY, non-JOBY, and unknown flash', () => {
  const jobyDesc = parseEspAppDesc(makeAppSlotHeader({ version: 'v2.3.12-joby', projectName: 'Watcher-AIChat' }));
  assert.equal(jobyDesc.version, 'v2.3.12-joby');
  assert.equal(classifyDeviceEdition(jobyDesc).edition, 'joby');

  const stdDesc = parseEspAppDesc(makeAppSlotHeader({ version: 'v2.3.12', projectName: 'Watcher-AIChat' }));
  assert.equal(classifyDeviceEdition(stdDesc).edition, 'non_joby');

  const joyDesc = parseEspAppDesc(makeAppSlotHeader({ version: 'v2.3.12-joyinside', projectName: 'Watcher-AIChat' }));
  assert.equal(classifyDeviceEdition(joyDesc).edition, 'non_joby');

  const blank = new Uint8Array(0x120).fill(0xff);
  assert.equal(parseEspAppDesc(blank), null);
  assert.equal(classifyDeviceEdition(null).edition, 'unknown');
});

test('selectLatestJobyAndStm32Releases selects highest stable Global JOBY and Global STM32 only', () => {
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
      tag_name: 'joby-v2.3.9',
      draft: false,
      prerelease: false,
      published_at: '2026-12-01T00:00:00Z',
      assets: [{ name: 'watcherobot-xiaozhi-joby-v2.3.9-esp32s3.zip', size: 9_050_000 }],
    },
    {
      tag_name: 'joby-v2.3.12',
      draft: false,
      prerelease: false,
      published_at: '2026-12-20T00:00:00Z',
      assets: [
        { name: 'watcherobot-xiaozhi-joby-v2.3.12-esp32s3.zip', size: 9_133_763 },
        { name: 'SHA256SUMS.txt', size: 120 },
      ],
    },
    {
      tag_name: 'stm32-v0.1.7',
      draft: false,
      prerelease: false,
      assets: [{ name: 'watcherobot-stm32-v0.1.7.stmota.bin', size: 58_000 }],
    },
    {
      tag_name: 'stm32-v0.1.8',
      draft: false,
      prerelease: false,
      published_at: '2026-12-18T00:00:00Z',
      assets: [
        { name: 'watcherobot-stm32-v0.1.8.stmota.bin', size: 58_948 },
        { name: 'release-metadata.json', size: 512 },
        { name: 'SHA256SUMS.txt', size: 200 },
      ],
    },
  ];

  const { joby, stm32 } = selectLatestJobyAndStm32Releases(releases);
  assert.equal(joby.tag, 'joby-v2.3.12');
  assert.equal(joby.displayVersion, 'v2.3.12-joby');
  assert.equal(joby.assetName, 'watcherobot-xiaozhi-joby-v2.3.12-esp32s3.zip');
  assert.equal(joby.proxyDownloadUrl, '/api/joby-firmware/download/joby-v2.3.12/watcherobot-xiaozhi-joby-v2.3.12-esp32s3.zip');
  assert.equal(joby.sha256ProxyUrl, '/api/joby-firmware/download/joby-v2.3.12/SHA256SUMS.txt');

  assert.equal(stm32.tag, 'stm32-v0.1.8');
  assert.equal(stm32.displayVersion, 'v0.1.8');
  assert.equal(stm32.assetName, 'watcherobot-stm32-v0.1.8.stmota.bin');
  assert.equal(stm32.metadataProxyUrl, '/api/joby-firmware/download/stm32-v0.1.8/release-metadata.json');
  assert.ok(compareSemver('2.3.12-joby', '2.3.9-joby') > 0);
});

test('proxy allowlist strictly accepts only Global JOBY & Global STM32 release assets', () => {
  assert.equal(isAllowedJobyProxyTarget('joby-v2.3.12', 'watcherobot-xiaozhi-joby-v2.3.12-esp32s3.zip'), true);
  assert.equal(isAllowedJobyProxyTarget('joby-v2.3.12', 'SHA256SUMS.txt'), true);
  assert.equal(isAllowedJobyProxyTarget('stm32-v0.1.8', 'watcherobot-stm32-v0.1.8.stmota.bin'), true);
  assert.equal(isAllowedJobyProxyTarget('stm32-v0.1.8', 'release-metadata.json'), true);

  assert.equal(isAllowedJobyProxyTarget('v2.3.12', 'watcherobot-xiaozhi-v2.3.12-esp32s3.zip'), false);
  assert.equal(isAllowedJobyProxyTarget('joby-v2.3.12', 'watcherobot-stm32-v0.1.8.stmota.bin'), false);
  assert.equal(isAllowedJobyProxyTarget('joby-v2.3.12', '../secret.txt'), false);
  assert.equal(isAllowedJobyProxyTarget('stm32-v0.1.8', 'evil.exe'), false);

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

  const checked = await verifyReleaseAssetIntegrity({
    assetName: 'watcherobot-xiaozhi-joby-v2.3.12-esp32s3.zip',
    sha256SumsText: sumsText,
    bytes,
  });
  assert.equal(checked, validSha);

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
  const hashB = 'b'.repeat(64);
  const sums = parseSha256Sums(`${hashA}  ./watcherobot-xiaozhi-joby-v2.3.12-esp32s3.zip\n${hashB} *watcherobot-stm32-v0.1.8.stmota.bin\n`);
  assert.equal(lookupSha256(sums, 'watcherobot-xiaozhi-joby-v2.3.12-esp32s3.zip'), hashA);
  assert.equal(lookupSha256(sums, 'watcherobot-stm32-v0.1.8.stmota.bin'), hashB);

  assert.deepEqual(parseFlashArgs('--flash_mode dio --flash_freq 80m --flash_size 32MB'), {
    flashMode: 'dio',
    flashFreq: '80m',
    flashSize: '32MB',
  });
});

test('parseJobyFirmwareZip and buildFlashPlan follow dynamic stmota partition offset and enforce mandatory segment SHA-256', async () => {
  const validZip = await makeSyntheticJobyZip();
  const parsed = await parseJobyFirmwareZip(validZip, unzipSync);
  assert.equal(parsed.metadata.version, '2.3.12-joby');
  assert.equal(parsed.segments.length, 3);
  assert.equal(parsed.stmotaPartition.offset, STMOTA_PARTITION_OFFSET);
  assert.equal(parsed.factoryResetMarkerOffset, FACTORY_RESET_MARKER_DEFAULT_OFFSET);
  assert.equal(parsePartitionTable(parsed.segments[1].data)[0].label, 'stmota');

  const stmota = makeValidStmota();
  validateStmotaBytes(stmota);

  // Relocated stmota partition at 0x1600000 (0x20000): BOTH stmota payload and reset marker MUST move together!
  const relocatedZip = await makeSyntheticJobyZip({ stmotaOffset: 0x1600000, stmotaSize: 0x20000 });
  const relocatedParsed = await parseJobyFirmwareZip(relocatedZip, unzipSync);
  assert.equal(relocatedParsed.stmotaPartition.offset, 0x1600000);
  assert.equal(relocatedParsed.stmotaPartition.factoryResetMarkerOffset, 0x161f000);

  const relocatedPlan = buildFlashPlan({
    mode: 'joby_and_stm32',
    jobyPackage: relocatedParsed,
    stmotaBytes: stmota,
    factoryReset: true,
  });
  assert.equal(relocatedPlan.fileArray[3].address, 0x1600000);
  assert.equal(relocatedPlan.fileArray[4].address, 0x161f000);

  // Missing stmota partition must be rejected before writing
  const noStmotaZip = await makeSyntheticJobyZip({ includeStmotaPartition: false });
  await assert.rejects(() => parseJobyFirmwareZip(noStmotaZip, unzipSync), err => err.code === 'MISSING_STMOTA_PARTITION');

  // stmota partition too small for payload + factory-reset marker must be rejected before writing
  const tinyStmotaZip = await makeSyntheticJobyZip({ stmotaOffset: 0x1600000, stmotaSize: 0x3000 });
  const tinyParsed = await parseJobyFirmwareZip(tinyStmotaZip, unzipSync);
  assert.throws(
    () => buildFlashPlan({ mode: 'joby_and_stm32', jobyPackage: tinyParsed, stmotaBytes: stmota, factoryReset: true }),
    err => err.code === 'STMOTA_PARTITION_TOO_SMALL',
  );

  // Missing segment sha256 in firmware.json must be rejected
  const missingShaZip = await makeSyntheticJobyZip({ omitSegmentSha: true });
  await assert.rejects(() => parseJobyFirmwareZip(missingShaZip, unzipSync), err => err.code === 'MISSING_SEGMENT_SHA256');

  const nonJobyZip = await makeSyntheticJobyZip({ brand: 'watcher', id: 'watcherobot-xiaozhi', version: '2.3.12' });
  await assert.rejects(() => parseJobyFirmwareZip(nonJobyZip, unzipSync), err => err.code === 'NOT_JOBY_FIRMWARE');
  const tamperedZip = await makeSyntheticJobyZip({ tamperSha: true });
  await assert.rejects(() => parseJobyFirmwareZip(tamperedZip, unzipSync), err => err.code === 'SEGMENT_SHA256_MISMATCH');
  const overlapZip = await makeSyntheticJobyZip({ overlap: true });
  await assert.rejects(() => parseJobyFirmwareZip(overlapZip, unzipSync), err => err.code === 'SEGMENT_OVERLAP');
  const badPathZip = await makeSyntheticJobyZip({ badPath: true });
  await assert.rejects(() => parseJobyFirmwareZip(badPathZip, unzipSync), err => err.code === 'INVALID_SEGMENT');
  assert.throws(() => validateStmotaBytes(new Uint8Array(5000)), err => err.code === 'INVALID_STMOTA_MAGIC');
  assert.throws(() => resolveStmotaPartition([]), err => err.code === 'MISSING_PARTITION_TABLE');
});

test('createBootSyncTracker prevents premature success across version mismatch, active sync, missing read-back, and same-batch failure', () => {
  // 1) Old ESP32 version + stm32_sync=running must NOT report synced
  const t1 = createBootSyncTracker({ expectedEspVersion: '2.3.12-joby', expectedStm32Version: '0.1.8' });
  const r1 = t1.feedBatch([
    'WRSD/2 READY v1.0.0 mounted 1024 4096 fw=2.3.11-joby stm32=0.1.8 stm32_dirty=0 stm32_sync=running stm32_sync_pct=65 caps=stm32_staged_v1',
  ]);
  assert.equal(r1.snapshot.status, 'esp_version_mismatch');
  assert.notEqual(r1.snapshot.status, 'synced');

  // 2) Matching ESP32 version + stm32_sync=running stays non-terminal until done, and warns on timeout
  const t2 = createBootSyncTracker({ expectedEspVersion: '2.3.12-joby', expectedStm32Version: '0.1.8' });
  const r2 = t2.feedBatch([
    'WRSD/2 READY v1.0.0 mounted 1024 4096 fw=2.3.12-joby stm32=0.1.8 stm32_dirty=0 stm32_sync=running stm32_sync_pct=65 caps=stm32_staged_v1',
  ]);
  assert.equal(r2.snapshot.terminal, false);
  assert.equal(r2.snapshot.status, 'running');
  assert.equal(t2.evaluate({ timedOut: true }).status, 'sync_in_progress_timeout');

  // 3) Screen ready + stm32_build_info without ESP32 version must NEVER report synced
  const t3 = createBootSyncTracker({ expectedEspVersion: '2.3.12-joby', expectedStm32Version: '0.1.8' });
  const r3 = t3.feedBatch([
    'I (1698) MAIN: Boot first frame flushed successfully; backlight enabled at 100%',
    'I (4159) MCU_OBS: evt=stm32_build_info fw=0.1.8 hw=1 branch=dev commit=9d9a84736043 dirty=0',
  ]);
  assert.equal(r3.snapshot.terminal, false);
  assert.equal(t3.evaluate({ timedOut: true }).status, 'flash_verified_boot_unconfirmed');

  // 4) Matching stm32_build_info followed in the SAME batch by power-gate failure must return stm32_failed
  const t4 = createBootSyncTracker({ expectedEspVersion: '2.3.12-joby', expectedStm32Version: '0.1.8' });
  const r4 = t4.feedBatch([
    'I (1021) MAIN: Firmware version: project=Watcher-AIChat version=v2.3.12-joby idf=v6.0.2',
    'I (4159) MCU_OBS: evt=stm32_build_info fw=0.1.8 hw=1 branch=dev commit=9d9a84736043 dirty=0',
    'W (5200) SU: Staged STM32 power gate not satisfied; clearing stmota header',
  ]);
  assert.equal(r4.snapshot.terminal, true);
  assert.equal(r4.snapshot.status, 'stm32_failed');

  // 5) Genuine already-clean path: matching ESP32 + explicit already-clean confirmation -> synced
  const t5 = createBootSyncTracker({ expectedEspVersion: '2.3.12-joby', expectedStm32Version: '0.1.8' });
  const r5 = t5.feedBatch([
    'I (1021) MAIN: Firmware version: project=Watcher-AIChat version=v2.3.12-joby idf=v6.0.2',
    'I (4159) MCU_OBS: evt=stm32_build_info fw=0.1.8 hw=1 branch=dev commit=9d9a84736043 dirty=0',
    'I (4210) SU: Staged STM32 v0.1.8 (9d9a8473) already active and clean; clearing stmota header',
  ]);
  assert.equal(r5.snapshot.terminal, true);
  assert.equal(r5.snapshot.status, 'synced');
  assert.equal(r5.snapshot.espVersion, 'v2.3.12-joby');
  assert.equal(r5.snapshot.stm32Version, 'v0.1.8');

  // 6) Genuine STM32 upgrade path (v0.1.7 -> v0.1.8): old build info -> sync started -> updated -> synced
  const t6 = createBootSyncTracker({ expectedEspVersion: '2.3.12-joby', expectedStm32Version: '0.1.8' });
  const r6a = t6.feedBatch([
    'I (1021) MAIN: Firmware version: project=Watcher-AIChat version=v2.3.12-joby idf=v6.0.2',
    'I (4159) MCU_OBS: evt=stm32_build_info fw=0.1.7 hw=1 branch=dev commit=0000000 dirty=0',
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

  // Disconnecting during download/parsing/flashing must clear busy state and abort task
  for (const phase of ['downloading', 'parsing', 'flashing']) {
    const next = handleUsbDisconnectState({ connectionPhase: 'connected', flashPhase: phase });
    assert.equal(next.ignore, false);
    assert.equal(next.connectionPhase, 'idle');
    assert.equal(next.flashPhase, 'error');
    assert.equal(next.shouldAbortTask, true);
  }
  // Brief USB reset while monitoring post-flash reboot is ignored
  assert.equal(handleUsbDisconnectState({ connectionPhase: 'idle', flashPhase: 'syncing' }).ignore, true);
});

test('parseWrsdReadyLine, checkStm32OnlyCompatibility, and parseBootLogLine parse device status accurately', () => {
  const line =
    'WRSD/2 READY v1.0.0 mounted 1048576 4194304 fw=2.3.11-joby stm32=0.1.7 stm32_commit=abcd123 stm32_dirty=0 stm32_sync=running stm32_sync_pct=65 caps=deferred_replace,stm32_staged_v1';
  const info = parseWrsdReadyLine(line);
  assert.equal(info.firmwareVersion, '2.3.11-joby');
  assert.equal(info.stm32Version, 'v0.1.7');
  assert.equal(info.stm32Dirty, false);
  assert.equal(info.stm32SyncState, 'running');
  assert.equal(info.stm32SyncPercent, 65);
  assert.equal(info.supportsStm32Staged, true);
  assert.equal(checkStm32OnlyCompatibility(info, '2.3.4').compatible, true);

  const oldLine = 'WRSD/2 READY v1.0.0 mounted 1024 4096 fw=2.2.0 stm32=0.1.5 caps=deferred_replace';
  const oldInfo = parseWrsdReadyLine(oldLine);
  assert.equal(oldInfo.supportsStm32Staged, false);
  assert.equal(checkStm32OnlyCompatibility(oldInfo, '2.3.4').compatible, false);

  assert.deepEqual(
    parseBootLogLine('I (1021) MAIN: Firmware version: project=Watcher-AIChat version=v2.3.12-joby idf=v6.0.2'),
    { type: 'esp_version', version: 'v2.3.12-joby' },
  );
  assert.deepEqual(
    parseBootLogLine('I (1698) MAIN: Boot first frame flushed successfully; backlight enabled at 100%'),
    { type: 'screen_ready' },
  );
  assert.deepEqual(
    parseBootLogLine('I (4159) MCU_OBS: evt=stm32_build_info fw=0.1.8 hw=1 branch=dev commit=9d9a84736043 dirty=0'),
    { type: 'stm32_build_info', stm32Version: 'v0.1.8', stm32Dirty: false },
  );
  assert.deepEqual(
    parseBootLogLine('I (5100) SU: Staged STM32 v0.1.8 (9d9a8473) already active and clean; clearing stmota header'),
    { type: 'stm32_already_clean', stm32Version: 'v0.1.8' },
  );
  assert.equal(
    parseBootLogLine('W (5200) SU: Staged STM32 power gate not satisfied; clearing stmota header').type,
    'stm32_sync_failed',
  );
});
