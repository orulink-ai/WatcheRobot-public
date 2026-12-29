import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { unzipSync, zipSync } from 'fflate';
import {
  FACTORY_RESET_MARKER_DEFAULT_OFFSET,
  FACTORY_RESET_MARKER_SECTOR_SIZE,
  STMOTA_PARTITION_OFFSET,
  buildFactoryResetMarkerSector,
  buildFlashPlan,
  checkStm32OnlyCompatibility,
  compareSemver,
  crc32,
  isAllowedJobyProxyTarget,
  lookupSha256,
  md5Hex,
  parseBootLogLine,
  parseFlashArgs,
  parseJobyFirmwareZip,
  parsePartitionTable,
  parseSha256Sums,
  parseWrsdReadyLine,
  selectLatestJobyAndStm32Releases,
  sha256Hex,
  validateStmotaBytes,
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

function makePartitionTableWithStmota(offset = STMOTA_PARTITION_OFFSET, size = 0x20000) {
  const buf = new Uint8Array(64);
  buf.fill(0xff);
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

async function makeSyntheticJobyZip({
  brand = 'joby',
  id = 'watcherobot-joby-xiaozhi',
  version = '2.3.12-joby',
  tamperSha = false,
  overlap = false,
  badPath = false,
} = {}) {
  const bootloader = new Uint8Array([0xe9, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07]);
  const partTable = makePartitionTableWithStmota();
  const app = new Uint8Array(1024).fill(0x5a);

  const bootSha = await sha256Hex(bootloader);
  const partSha = await sha256Hex(partTable);
  const appSha = tamperSha ? '0'.repeat(64) : await sha256Hex(app);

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
      { offset: overlap ? 0x8010 : 0x20000, path: 'Watcher-AIChat.bin', size: app.length, sha256: appSha },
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

  // Reject standard releases, cross-tag assets, traversal, and arbitrary files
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

test('SHA256SUMS parser and flash_args parser handle standard release formats', () => {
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

test('parseJobyFirmwareZip and buildFlashPlan validate JOBY packages, STM32 staging, and reset markers', async () => {
  const validZip = await makeSyntheticJobyZip();
  const parsed = await parseJobyFirmwareZip(validZip, unzipSync);
  assert.equal(parsed.metadata.version, '2.3.12-joby');
  assert.equal(parsed.segments.length, 3);
  assert.equal(parsed.factoryResetMarkerOffset, FACTORY_RESET_MARKER_DEFAULT_OFFSET);
  assert.equal(parsePartitionTable(parsed.segments[1].data)[0].label, 'stmota');

  const stmota = makeValidStmota();
  validateStmotaBytes(stmota);

  const combinedPlan = buildFlashPlan({
    mode: 'joby_and_stm32',
    jobyPackage: parsed,
    stmotaBytes: stmota,
    factoryReset: true,
  });
  assert.equal(combinedPlan.fileArray.length, 5);
  assert.equal(combinedPlan.includesStm32, true);
  assert.equal(combinedPlan.includesFactoryReset, true);
  assert.equal(combinedPlan.fileArray[3].address, STMOTA_PARTITION_OFFSET);
  assert.equal(combinedPlan.fileArray[4].address, FACTORY_RESET_MARKER_DEFAULT_OFFSET);
  assert.equal(combinedPlan.flashMode, 'dio');
  assert.equal(combinedPlan.flashFreq, '80m');
  assert.equal(combinedPlan.flashSize, '32MB');

  const stmOnlyPlan = buildFlashPlan({ mode: 'stm32_only', stmotaBytes: stmota });
  assert.equal(stmOnlyPlan.fileArray.length, 1);
  assert.equal(stmOnlyPlan.fileArray[0].address, STMOTA_PARTITION_OFFSET);
  assert.equal(stmOnlyPlan.flashMode, 'keep');
  assert.equal(stmOnlyPlan.flashFreq, 'keep');
  assert.equal(stmOnlyPlan.flashSize, '32MB');

  const nonJobyZip = await makeSyntheticJobyZip({ brand: 'watcher', id: 'watcherobot-xiaozhi', version: '2.3.12' });
  await assert.rejects(() => parseJobyFirmwareZip(nonJobyZip, unzipSync), err => err.code === 'NOT_JOBY_FIRMWARE');
  const tamperedZip = await makeSyntheticJobyZip({ tamperSha: true });
  await assert.rejects(() => parseJobyFirmwareZip(tamperedZip, unzipSync), err => err.code === 'SEGMENT_SHA256_MISMATCH');
  const overlapZip = await makeSyntheticJobyZip({ overlap: true });
  await assert.rejects(() => parseJobyFirmwareZip(overlapZip, unzipSync), err => err.code === 'SEGMENT_OVERLAP');
  const badPathZip = await makeSyntheticJobyZip({ badPath: true });
  await assert.rejects(() => parseJobyFirmwareZip(badPathZip, unzipSync), err => err.code === 'INVALID_SEGMENT');
  assert.throws(() => validateStmotaBytes(new Uint8Array(5000)), err => err.code === 'INVALID_STMOTA_MAGIC');
});

test('parseWrsdReadyLine and checkStm32OnlyCompatibility parse device status accurately', () => {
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
});

test('parseBootLogLine recognizes ESP32 boot version, screen ready, and STM32 build/sync events', () => {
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
