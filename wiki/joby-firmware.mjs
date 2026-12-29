// Pure JOBY (Global) firmware release discovery, validation, flashing plan, and WRSD/2 helpers.
// Zero DOM or Node-only dependencies so it runs identically in browsers, VitePress SSR/dev, and Node tests.

export const JOBY_GITHUB_REPO = 'orulink-ai/WatcheRobot-firmware-releases';
export const JOBY_RELEASES_API_URL = `https://api.github.com/repos/${JOBY_GITHUB_REPO}/releases?per_page=100`;
export const JOBY_RELEASES_PAGE_URL = `https://github.com/${JOBY_GITHUB_REPO}/releases`;
export const JOBY_PROXY_BASE = '/api/joby-firmware';

// CH342 dual-UART USB bridge used on WatcheRobot hardware.
export const WATCHE_SERIAL_FILTERS = Object.freeze([
  Object.freeze({ usbVendorId: 0x1a86, usbProductId: 0x55d2 }),
]);

export const FLASH_SIZE_BYTES = 32 * 1024 * 1024;
export const STMOTA_PARTITION_OFFSET = 0x1570000;
export const STMOTA_PARTITION_SIZE = 0x20000;
export const STMOTA_MAGIC = 'WSTMSTG1';
export const STMOTA_MIN_SIZE = 4096 + 8;
export const STMOTA_MAX_SIZE = 4096 + 55 * 1024;
export const STM32_STAGED_CAPABILITY = 'stm32_staged_v1';
export const DEFAULT_MIN_ESP_FOR_STM32 = '2.3.4';

export const FACTORY_RESET_MARKER_MAGIC = 'WFRSTG1\0';
export const FACTORY_RESET_MARKER_VERSION = 1;
export const FACTORY_RESET_MARKER_SECTOR_SIZE = 4096;
export const FACTORY_RESET_MARKER_MIN_PARTITION_SIZE = 8192;
export const FACTORY_RESET_MARKER_DEFAULT_OFFSET =
  STMOTA_PARTITION_OFFSET + STMOTA_PARTITION_SIZE - FACTORY_RESET_MARKER_SECTOR_SIZE; // 0x158F000

export const JOBY_TAG_RE = /^joby-v(\d+\.\d+\.\d+)$/i;
export const STM32_TAG_RE = /^stm32-v(\d+\.\d+\.\d+)$/i;
export const JOBY_ZIP_ASSET_RE = /^watcherobot-xiaozhi-joby-v(\d+\.\d+\.\d+)-esp32s3\.zip$/i;
export const STM32_STMOTA_ASSET_RE = /^watcherobot-stm32-v(\d+\.\d+\.\d+)\.stmota\.bin$/i;
export const ALLOWED_REDIRECT_HOSTS = new Set([
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com',
]);

const ALLOWED_FLASH_MODES = new Set(['dio', 'qio', 'dout', 'qout', 'keep']);
const ALLOWED_FLASH_FREQS = new Set(['80m', '40m', '26m', '20m', 'keep']);
const ALLOWED_FLASH_SIZES = new Set(['32MB', '16MB', '8MB', '4MB', '2MB', 'detect', 'keep']);
const PLAIN_SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)$/;

const textDecoder = new TextDecoder('utf-8');
const textEncoder = new TextEncoder();

export class JobyFirmwareError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'JobyFirmwareError';
    this.code = code;
  }
}

export function isAllowedJobyProxyTarget(tag, asset) {
  if (typeof tag !== 'string' || typeof asset !== 'string') return false;
  if (tag.includes('/') || tag.includes('\\') || asset.includes('/') || asset.includes('\\')) return false;
  if (JOBY_TAG_RE.test(tag)) {
    return JOBY_ZIP_ASSET_RE.test(asset) || asset === 'SHA256SUMS.txt';
  }
  if (STM32_TAG_RE.test(tag)) {
    return STM32_STMOTA_ASSET_RE.test(asset) || asset === 'SHA256SUMS.txt' || asset === 'release-metadata.json';
  }
  return false;
}

export function buildProxyDownloadUrl(tag, asset, proxyBase = JOBY_PROXY_BASE) {
  if (!isAllowedJobyProxyTarget(tag, asset)) {
    throw new JobyFirmwareError('INVALID_PROXY_TARGET', `Disallowed release target: ${tag}/${asset}`);
  }
  const base = String(proxyBase || JOBY_PROXY_BASE).replace(/\/+$/, '');
  return `${base}/download/${encodeURIComponent(tag)}/${encodeURIComponent(asset)}`;
}

export function buildGitHubDownloadUrl(tag, asset) {
  if (!isAllowedJobyProxyTarget(tag, asset)) {
    throw new JobyFirmwareError('INVALID_RELEASE_TARGET', `Disallowed GitHub release target: ${tag}/${asset}`);
  }
  return `https://github.com/${JOBY_GITHUB_REPO}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(asset)}`;
}

export function parseSemver(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const match = trimmed.match(/(?:^(?:joby|stm32)-)?v?(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/i);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function compareSemver(a, b) {
  const pa = Array.isArray(a) ? a : parseSemver(a);
  const pb = Array.isArray(b) ? b : parseSemver(b);
  if (!pa && !pb) return 0;
  if (!pa) return -1;
  if (!pb) return 1;
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

function normalizeGitHubReleaseEntry(release, kind, version, mainAsset, proxyBase) {
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const shaAsset = assets.find(a => a?.name === 'SHA256SUMS.txt') ?? null;
  const metaAsset = assets.find(a => a?.name === 'release-metadata.json') ?? null;
  const tag = String(release.tag_name ?? '');
  return {
    kind,
    tag,
    version,
    displayVersion: kind === 'joby' ? `v${version}-joby` : `v${version}`,
    name: String(release.name || tag),
    publishedAt: String(release.published_at || release.created_at || ''),
    htmlUrl: String(release.html_url || `https://github.com/${JOBY_GITHUB_REPO}/releases/tag/${encodeURIComponent(tag)}`),
    notes: String(release.body || ''),
    assetName: mainAsset.name,
    assetSize: Number(mainAsset.size || 0),
    directDownloadUrl: buildGitHubDownloadUrl(tag, mainAsset.name),
    proxyDownloadUrl: buildProxyDownloadUrl(tag, mainAsset.name, proxyBase),
    sha256AssetName: shaAsset ? shaAsset.name : null,
    sha256DirectUrl: shaAsset ? buildGitHubDownloadUrl(tag, shaAsset.name) : null,
    sha256ProxyUrl: shaAsset ? buildProxyDownloadUrl(tag, shaAsset.name, proxyBase) : null,
    metadataAssetName: metaAsset ? metaAsset.name : null,
    metadataProxyUrl: metaAsset ? buildProxyDownloadUrl(tag, metaAsset.name, proxyBase) : null,
  };
}

export function selectLatestJobyAndStm32Releases(releases, proxyBase = JOBY_PROXY_BASE) {
  if (!Array.isArray(releases)) {
    throw new JobyFirmwareError('INVALID_RELEASES_PAYLOAD', 'Expected a list of GitHub releases.');
  }

  let bestJoby = null;
  let bestStm32 = null;

  for (const release of releases) {
    if (!release || release.draft || release.prerelease) continue;
    const tag = typeof release.tag_name === 'string' ? release.tag_name.trim() : '';
    const assets = Array.isArray(release.assets) ? release.assets : [];

    const jobyMatch = tag.match(JOBY_TAG_RE);
    if (jobyMatch) {
      const tagVersion = jobyMatch[1];
      const expectedName = `watcherobot-xiaozhi-joby-v${tagVersion}-esp32s3.zip`;
      const asset =
        assets.find(a => a?.name?.toLowerCase() === expectedName.toLowerCase()) ??
        assets.find(a => typeof a?.name === 'string' && JOBY_ZIP_ASSET_RE.test(a.name));
      if (asset && isAllowedJobyProxyTarget(tag, asset.name)) {
        const assetVersion = asset.name.match(JOBY_ZIP_ASSET_RE)?.[1] ?? tagVersion;
        if (!bestJoby || compareSemver(assetVersion, bestJoby.version) > 0) {
          bestJoby = normalizeGitHubReleaseEntry(release, 'joby', assetVersion, asset, proxyBase);
        }
      }
      continue;
    }

    const stm32Match = tag.match(STM32_TAG_RE);
    if (stm32Match) {
      const tagVersion = stm32Match[1];
      const expectedName = `watcherobot-stm32-v${tagVersion}.stmota.bin`;
      const asset =
        assets.find(a => a?.name?.toLowerCase() === expectedName.toLowerCase()) ??
        assets.find(a => typeof a?.name === 'string' && STM32_STMOTA_ASSET_RE.test(a.name));
      if (asset && isAllowedJobyProxyTarget(tag, asset.name)) {
        const assetVersion = asset.name.match(STM32_STMOTA_ASSET_RE)?.[1] ?? tagVersion;
        if (!bestStm32 || compareSemver(assetVersion, bestStm32.version) > 0) {
          bestStm32 = normalizeGitHubReleaseEntry(release, 'stm32', assetVersion, asset, proxyBase);
        }
      }
    }
  }

  return { joby: bestJoby, stm32: bestStm32 };
}

export function parseSha256Sums(text) {
  const map = new Map();
  if (typeof text !== 'string') return map;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^([0-9a-fA-F]{64})\s+\*?(.+)$/);
    if (!match) continue;
    const hash = match[1].toLowerCase();
    const rawName = match[2].trim().replace(/^\.\//, '');
    const basename = rawName.split(/[\\/]/).pop();
    if (rawName) map.set(rawName, hash);
    if (basename) map.set(basename, hash);
  }
  return map;
}

export function lookupSha256(sumsMap, filename) {
  if (!(sumsMap instanceof Map) || typeof filename !== 'string') return null;
  if (sumsMap.has(filename)) return sumsMap.get(filename);
  const lower = filename.toLowerCase();
  for (const [key, value] of sumsMap.entries()) {
    if (key.toLowerCase() === lower) return value;
  }
  return null;
}

export async function sha256Hex(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new JobyFirmwareError('NO_WEB_CRYPTO', 'Web Crypto SHA-256 is unavailable in this context.');
  }
  const digest = await subtle.digest('SHA-256', view);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

// Standard IEEE 802.3 CRC-32 matching Python zlib.crc32 & ESP-IDF esp_rom_crc32_le.
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let crc = 0xffffffff;
  for (let i = 0; i < view.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ view[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// Pure-JS RFC 1321 MD5 for esptool-js hardware-side flashMd5sum verification.
const MD5_S = new Uint8Array([
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
]);
const MD5_K = (() => {
  const k = new Uint32Array(64);
  for (let i = 0; i < 64; i += 1) {
    k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }
  return k;
})();

export function md5Hex(bytes) {
  const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const len = input.length;
  const totalLen = ((len + 8) >> 6) * 64 + 64;
  const padded = new Uint8Array(totalLen);
  padded.set(input, 0);
  padded[len] = 0x80;
  const view = new DataView(padded.buffer);
  const bitLenLo = (len << 3) >>> 0;
  const bitLenHi = Math.floor(len / 0x20000000) >>> 0;
  view.setUint32(totalLen - 8, bitLenLo, true);
  view.setUint32(totalLen - 4, bitLenHi, true);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;
  const M = new Uint32Array(16);

  for (let offset = 0; offset < totalLen; offset += 64) {
    for (let j = 0; j < 16; j += 1) {
      M[j] = view.getUint32(offset + j * 4, true);
    }
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;
    for (let i = 0; i < 64; i += 1) {
      let F;
      let g;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) & 15;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) & 15;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) & 15;
      }
      const sum = (F + A + MD5_K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      const shift = MD5_S[i];
      B = (B + ((sum << shift) | (sum >>> (32 - shift)))) >>> 0;
    }
    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return Array.from(out, b => b.toString(16).padStart(2, '0')).join('');
}

export function parseFlashArgs(text) {
  const result = { flashMode: 'dio', flashFreq: '80m', flashSize: '32MB' };
  if (typeof text !== 'string' || !text.trim()) return result;
  const tokens = text.trim().split(/\s+/);
  for (let i = 0; i < tokens.length - 1; i += 1) {
    const flag = tokens[i];
    const value = tokens[i + 1];
    if (flag === '--flash_mode' && ALLOWED_FLASH_MODES.has(value)) result.flashMode = value;
    if (flag === '--flash_freq' && ALLOWED_FLASH_FREQS.has(value)) result.flashFreq = value;
    if (flag === '--flash_size' && ALLOWED_FLASH_SIZES.has(value)) result.flashSize = value;
  }
  return result;
}

export function parsePartitionTable(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const partitions = [];
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let pos = 0; pos + 32 <= data.length; pos += 32) {
    const m0 = data[pos];
    const m1 = data[pos + 1];
    if (m0 === 0xff && m1 === 0xff) break;
    if (m0 === 0xeb && m1 === 0xeb) break; // MD5 entry marks end of table
    if (m0 !== 0xaa || m1 !== 0x50) continue;
    const type = data[pos + 2];
    const subtype = data[pos + 3];
    const offset = view.getUint32(pos + 4, true);
    const size = view.getUint32(pos + 8, true);
    let end = pos + 12;
    while (end < pos + 28 && data[end] !== 0) end += 1;
    const label = textDecoder.decode(data.subarray(pos + 12, end));
    const flags = view.getUint32(pos + 28, true);
    partitions.push({ type, subtype, offset, size, label, flags });
  }
  return partitions;
}

export function resolveFactoryResetMarkerOffset(segments) {
  if (Array.isArray(segments)) {
    for (const seg of segments) {
      if (seg?.offset !== 0x8000 || !seg?.data) continue;
      for (const part of parsePartitionTable(seg.data)) {
        if (
          part.type === 1 &&
          part.subtype === 0x42 &&
          part.label === 'stmota' &&
          part.size >= FACTORY_RESET_MARKER_MIN_PARTITION_SIZE &&
          part.size % FACTORY_RESET_MARKER_SECTOR_SIZE === 0 &&
          part.offset + part.size <= FLASH_SIZE_BYTES
        ) {
          return part.offset + part.size - FACTORY_RESET_MARKER_SECTOR_SIZE;
        }
      }
    }
  }
  return FACTORY_RESET_MARKER_DEFAULT_OFFSET;
}

export function buildFactoryResetMarkerSector() {
  const sector = new Uint8Array(FACTORY_RESET_MARKER_SECTOR_SIZE);
  sector.fill(0xff);
  const magic = textEncoder.encode(FACTORY_RESET_MARKER_MAGIC);
  sector.set(magic, 0);
  const view = new DataView(sector.buffer);
  view.setUint32(8, FACTORY_RESET_MARKER_VERSION, true);
  view.setUint32(12, 0, true);
  const checksum = crc32(sector.subarray(0, 16));
  view.setUint32(16, checksum, true);
  return sector;
}

export function validateStmotaBytes(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (data.length < STMOTA_MIN_SIZE || data.length > STMOTA_MAX_SIZE) {
    throw new JobyFirmwareError(
      'INVALID_STMOTA_SIZE',
      `Invalid STM32 staged package size (${data.length} bytes).`,
    );
  }
  const magic = textDecoder.decode(data.subarray(0, 8));
  if (magic !== STMOTA_MAGIC) {
    throw new JobyFirmwareError(
      'INVALID_STMOTA_MAGIC',
      'Invalid STM32 staged package header (expected WSTMSTG1).',
    );
  }
  return { size: data.length, magic };
}

function normalizeZipPath(rawPath) {
  if (typeof rawPath !== 'string') return null;
  const cleaned = rawPath.replace(/^\.\//, '');
  if (!cleaned || cleaned.startsWith('/') || cleaned.includes('\\') || cleaned.split('/').includes('..')) {
    return null;
  }
  return cleaned;
}

function parseOffset(value) {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^0x[0-9a-f]+$/i.test(trimmed)) return Number.parseInt(trimmed, 16);
    if (/^\d+$/.test(trimmed)) return Number.parseInt(trimmed, 10);
  }
  return NaN;
}

export async function parseJobyFirmwareZip(zipBytes, unzipFn) {
  if (typeof unzipFn !== 'function') {
    throw new JobyFirmwareError('MISSING_UNZIP', 'Missing ZIP extractor.');
  }
  let entries;
  try {
    entries = unzipFn(zipBytes instanceof Uint8Array ? zipBytes : new Uint8Array(zipBytes));
  } catch (err) {
    throw new JobyFirmwareError('INVALID_ZIP', `Failed to unpack ZIP archive: ${err?.message || err}`);
  }

  const manifestBytes = entries['firmware.json'];
  if (!manifestBytes) {
    throw new JobyFirmwareError('MISSING_FIRMWARE_JSON', 'ZIP archive is missing firmware.json.');
  }

  let metadata;
  try {
    metadata = JSON.parse(textDecoder.decode(manifestBytes));
  } catch (err) {
    throw new JobyFirmwareError('INVALID_FIRMWARE_JSON', `Invalid firmware.json: ${err?.message || err}`);
  }

  if (metadata?.schema_version !== 2) {
    throw new JobyFirmwareError('UNSUPPORTED_SCHEMA', `Unsupported firmware.json schema_version: ${metadata?.schema_version}`);
  }
  if (String(metadata?.chip || '').toLowerCase() !== 'esp32s3') {
    throw new JobyFirmwareError('UNSUPPORTED_CHIP', `Unsupported target chip: ${metadata?.chip || 'unknown'}`);
  }

  const brand = String(metadata?.brand || '').toLowerCase();
  const id = String(metadata?.id || '').toLowerCase();
  const version = String(metadata?.version || '');
  const isJoby = brand === 'joby' || id.includes('joby') || /-joby\b/i.test(version);
  if (!isJoby) {
    throw new JobyFirmwareError('NOT_JOBY_FIRMWARE', 'This firmware package is not a JOBY edition firmware.');
  }

  if (!Array.isArray(metadata.segments) || metadata.segments.length === 0) {
    throw new JobyFirmwareError('NO_SEGMENTS', 'firmware.json does not contain any flash segments.');
  }

  const flashSizeLimit = Number(metadata.flash_size || FLASH_SIZE_BYTES);
  if (!Number.isInteger(flashSizeLimit) || flashSizeLimit <= 0 || flashSizeLimit > FLASH_SIZE_BYTES) {
    throw new JobyFirmwareError('INVALID_FLASH_SIZE', `Unsupported flash size: ${metadata.flash_size}`);
  }

  const segments = [];
  for (const item of metadata.segments) {
    const offset = parseOffset(item?.offset);
    const relPath = normalizeZipPath(item?.path);
    if (!Number.isInteger(offset) || offset < 0 || !relPath) {
      throw new JobyFirmwareError('INVALID_SEGMENT', `Invalid segment entry: ${JSON.stringify(item)}`);
    }
    const data = entries[relPath];
    if (!(data instanceof Uint8Array) || data.length === 0) {
      throw new JobyFirmwareError('MISSING_SEGMENT_FILE', `Missing or empty segment file in ZIP: ${relPath}`);
    }
    if (typeof item.size === 'number' && data.length !== item.size) {
      throw new JobyFirmwareError(
        'SEGMENT_SIZE_MISMATCH',
        `Segment ${relPath} size mismatch: expected ${item.size}, got ${data.length}.`,
      );
    }
    if (offset + data.length > flashSizeLimit) {
      throw new JobyFirmwareError('SEGMENT_OUT_OF_RANGE', `Segment ${relPath} exceeds 32 MB flash size.`);
    }
    if (typeof item.sha256 === 'string' && item.sha256.trim()) {
      const actualSha = await sha256Hex(data);
      if (actualSha !== item.sha256.trim().toLowerCase()) {
        throw new JobyFirmwareError('SEGMENT_SHA256_MISMATCH', `Segment ${relPath} SHA-256 verification failed.`);
      }
    }
    segments.push({
      offset,
      path: relPath,
      size: data.length,
      sha256: typeof item.sha256 === 'string' ? item.sha256.trim().toLowerCase() : null,
      data,
    });
  }

  segments.sort((a, b) => a.offset - b.offset);
  for (let i = 1; i < segments.length; i += 1) {
    const prev = segments[i - 1];
    const curr = segments[i];
    if (prev.offset + prev.size > curr.offset) {
      throw new JobyFirmwareError('SEGMENT_OVERLAP', `Segments ${prev.path} and ${curr.path} overlap.`);
    }
  }

  const flashArgsText = entries['flash_args.txt'] ? textDecoder.decode(entries['flash_args.txt']) : '';
  const flashOptions = parseFlashArgs(flashArgsText);
  const factoryResetMarkerOffset = resolveFactoryResetMarkerOffset(segments);

  return {
    metadata: {
      id: String(metadata.id || ''),
      version,
      chip: 'esp32s3',
      brand: brand || 'joby',
      flashSize: flashSizeLimit,
    },
    flashOptions,
    segments,
    factoryResetMarkerOffset,
    totalBytes: segments.reduce((sum, seg) => sum + seg.size, 0),
  };
}

export function buildFlashPlan({ mode, jobyPackage = null, stmotaBytes = null, factoryReset = false }) {
  const entries = [];
  let flashMode = 'dio';
  let flashFreq = '80m';
  let flashSize = '32MB';
  let includesStm32 = false;
  let includesFactoryReset = false;

  if (mode === 'stm32_only') {
    if (!stmotaBytes) {
      throw new JobyFirmwareError('MISSING_STMOTA', 'STM32 staged package (.stmota.bin) is required.');
    }
    const stmBytes = stmotaBytes instanceof Uint8Array ? stmotaBytes : new Uint8Array(stmotaBytes);
    validateStmotaBytes(stmBytes);
    entries.push({ address: STMOTA_PARTITION_OFFSET, data: stmBytes, label: 'stm32-staged.stmota.bin' });
    flashMode = 'keep';
    flashFreq = 'keep';
    flashSize = '32MB';
    includesStm32 = true;
  } else if (mode === 'joby_and_stm32' || mode === 'joby_only') {
    if (!jobyPackage || !Array.isArray(jobyPackage.segments) || jobyPackage.segments.length === 0) {
      throw new JobyFirmwareError('MISSING_JOBY_PACKAGE', 'JOBY firmware package (.zip) is required.');
    }
    flashMode = jobyPackage.flashOptions?.flashMode || 'dio';
    flashFreq = jobyPackage.flashOptions?.flashFreq || '80m';
    flashSize = jobyPackage.flashOptions?.flashSize || '32MB';
    for (const seg of jobyPackage.segments) {
      entries.push({ address: seg.offset, data: seg.data, label: seg.path });
    }
    if (mode === 'joby_and_stm32') {
      if (!stmotaBytes) {
        throw new JobyFirmwareError('MISSING_STMOTA', 'STM32 staged package (.stmota.bin) is required.');
      }
      const stmBytes = stmotaBytes instanceof Uint8Array ? stmotaBytes : new Uint8Array(stmotaBytes);
      validateStmotaBytes(stmBytes);
      entries.push({ address: STMOTA_PARTITION_OFFSET, data: stmBytes, label: 'stm32-staged.stmota.bin' });
      includesStm32 = true;
    }
    if (factoryReset) {
      const markerOffset = jobyPackage.factoryResetMarkerOffset ?? FACTORY_RESET_MARKER_DEFAULT_OFFSET;
      entries.push({
        address: markerOffset,
        data: buildFactoryResetMarkerSector(),
        label: 'factory-reset-marker.bin',
      });
      includesFactoryReset = true;
    }
  } else {
    throw new JobyFirmwareError('INVALID_FLASH_MODE', `Unsupported flash mode: ${mode}`);
  }

  entries.sort((a, b) => a.address - b.address);
  for (let i = 0; i < entries.length; i += 1) {
    const curr = entries[i];
    if (curr.address < 0 || curr.address + curr.data.length > FLASH_SIZE_BYTES) {
      throw new JobyFirmwareError('SEGMENT_OUT_OF_RANGE', `Segment ${curr.label} exceeds 32 MB flash size.`);
    }
    if (i > 0) {
      const prev = entries[i - 1];
      if (prev.address + prev.data.length > curr.address) {
        throw new JobyFirmwareError(
          'SEGMENT_OVERLAP',
          `Flash segments overlap: ${prev.label} (0x${prev.address.toString(16)}) and ${curr.label} (0x${curr.address.toString(16)}).`,
        );
      }
    }
  }

  return {
    mode,
    fileArray: entries.map(({ address, data }) => ({ address, data })),
    segmentSummary: entries.map(({ address, data, label }) => ({ address, size: data.length, label })),
    flashMode,
    flashFreq,
    flashSize,
    totalBytes: entries.reduce((sum, item) => sum + item.data.length, 0),
    includesStm32,
    includesFactoryReset,
  };
}

export function parseWrsdReadyLine(line) {
  if (typeof line !== 'string') return null;
  const trimmed = line.trim();
  const idx = trimmed.indexOf('WRSD/2 READY ');
  if (idx < 0) return null;
  const parts = trimmed.slice(idx).split(/\s+/);
  if (parts.length < 6 || parts[0] !== 'WRSD/2' || parts[1] !== 'READY') return null;

  const kv = {};
  const capSet = new Set();
  for (const token of parts.slice(6)) {
    const eq = token.indexOf('=');
    if (eq <= 0) continue;
    const key = token.slice(0, eq);
    const value = token.slice(eq + 1);
    if (key === 'caps') {
      for (const cap of value.split(',')) {
        if (cap) capSet.add(cap);
      }
    } else {
      kv[key] = value;
    }
  }

  const fwRaw = kv.fw || '';
  const firmwareVersion = fwRaw && fwRaw.toLowerCase() !== 'none' ? fwRaw : null;

  const stm32Raw = kv.stm32 || '';
  let stm32Version = null;
  if (stm32Raw && stm32Raw.toLowerCase() !== 'none') {
    const cleaned = stm32Raw.replace(/^[vV]+/, '');
    if (PLAIN_SEMVER_RE.test(cleaned)) stm32Version = `v${cleaned}`;
  }

  const commitRaw = kv.stm32_commit || '';
  const stm32Commit = commitRaw && commitRaw.toLowerCase() !== 'none' ? commitRaw : null;
  const stm32Dirty = ['1', 'true'].includes((kv.stm32_dirty || '0').toLowerCase());
  const syncRaw = (kv.stm32_sync || '').toLowerCase();
  const stm32SyncState = ['idle', 'running', 'done', 'failed'].includes(syncRaw) ? syncRaw : null;
  const syncPctRaw = kv.stm32_sync_pct || '0';
  const stm32SyncPercent = /^\d+$/.test(syncPctRaw) ? Math.min(100, Number(syncPctRaw)) : 0;
  const capabilities = [...capSet].sort();

  return {
    firmwareVersion,
    stm32Version,
    stm32Commit,
    stm32Dirty,
    stm32SyncState,
    stm32SyncPercent,
    supportsStm32Staged: capSet.has(STM32_STAGED_CAPABILITY),
    sdState: parts[3] || null,
    freeBytes: /^\d+$/.test(parts[4] || '') ? Number(parts[4]) : 0,
    totalBytes: /^\d+$/.test(parts[5] || '') ? Number(parts[5]) : 0,
    capabilities,
  };
}

export function checkStm32OnlyCompatibility(deviceInfo, minEspVersion = DEFAULT_MIN_ESP_FOR_STM32) {
  if (!deviceInfo) {
    return { compatible: true, verified: false, reason: 'unknown_device_version' };
  }
  if (deviceInfo.supportsStm32Staged) {
    return { compatible: true, verified: true, reason: 'capability_present' };
  }
  if (deviceInfo.firmwareVersion) {
    const parsed = parseSemver(deviceInfo.firmwareVersion);
    if (parsed && compareSemver(parsed, minEspVersion) < 0) {
      return { compatible: false, verified: true, reason: 'esp_version_too_old' };
    }
    return { compatible: false, verified: true, reason: 'missing_staged_capability' };
  }
  return { compatible: false, verified: true, reason: 'missing_staged_capability' };
}

export function parseBootLogLine(line) {
  if (typeof line !== 'string') return null;
  const trimmed = line.trim();
  if (!trimmed) return null;

  const wrsd = parseWrsdReadyLine(trimmed);
  if (wrsd) {
    return { type: 'wrsd_ready', info: wrsd };
  }

  const fwMatch =
    trimmed.match(/Firmware version:[^\n]*\bversion=([^\s]+)/i) ??
    trimmed.match(/App version:\s+([^\s]+)/i);
  if (fwMatch) {
    return { type: 'esp_version', version: fwMatch[1] };
  }

  if (trimmed.includes('Boot first frame flushed successfully')) {
    return { type: 'screen_ready' };
  }

  if (trimmed.includes('Detected USB-staged STM32 package in stmota')) {
    return { type: 'stm32_sync_started' };
  }

  const alreadyCleanMatch = trimmed.match(/Staged STM32\s+(v?\d+\.\d+\.\d+)\b[^\n]*already active and clean/i);
  if (alreadyCleanMatch) {
    const clean = alreadyCleanMatch[1].replace(/^[vV]+/, '');
    return { type: 'stm32_already_clean', stm32Version: `v${clean}` };
  }

  if (
    /Staged STM32 (?:skipped|power gate not satisfied|payload hash or vectors invalid)|Invalid stmota staged header/i.test(
      trimmed,
    )
  ) {
    return { type: 'stm32_sync_failed', detail: trimmed };
  }

  const stm32InfoMatch = trimmed.match(/evt=stm32_build_info\b[^\n]*\bfw=(\d+\.\d+\.\d+)\b(?:[^\n]*\bdirty=([01]))?/i);
  if (stm32InfoMatch) {
    return {
      type: 'stm32_build_info',
      stm32Version: `v${stm32InfoMatch[1]}`,
      stm32Dirty: stm32InfoMatch[2] === '1',
    };
  }

  return null;
}

export function formatBytes(bytes) {
  const value = Number(bytes || 0);
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(2)} MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${value} B`;
}
