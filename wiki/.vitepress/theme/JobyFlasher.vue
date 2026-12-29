<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import {
  DEFAULT_MIN_ESP_FOR_STM32,
  JOBY_PROXY_BASE,
  JOBY_RELEASES_API_URL,
  JOBY_RELEASES_PAGE_URL,
  WATCHE_SERIAL_FILTERS,
  buildFlashPlan,
  checkStm32OnlyCompatibility,
  formatBytes,
  lookupSha256,
  md5Hex,
  parseJobyFirmwareZip,
  parseSha256Sums,
  parseWrsdReadyLine,
  selectLatestJobyAndStm32Releases,
  sha256Hex,
  validateStmotaBytes,
} from '../../joby-firmware.mjs';

const props = defineProps<{ english?: boolean }>();

type SourceMode = 'online' | 'local';
type FlashMode = 'joby_and_stm32' | 'stm32_only';
type ConnectionPhase = 'idle' | 'probing' | 'connecting' | 'connected' | 'disconnecting';
type FlashPhase = 'idle' | 'downloading' | 'parsing' | 'flashing' | 'syncing' | 'done' | 'warning' | 'error';

interface ReleaseEntry {
  kind: 'joby' | 'stm32';
  tag: string;
  version: string;
  displayVersion: string;
  name: string;
  publishedAt: string;
  htmlUrl: string;
  notes: string;
  assetName: string;
  assetSize: number;
  directDownloadUrl: string;
  proxyDownloadUrl: string;
  sha256AssetName: string | null;
  sha256DirectUrl: string | null;
  sha256ProxyUrl: string | null;
  metadataAssetName: string | null;
  metadataProxyUrl: string | null;
}

interface DeviceInfo {
  firmwareVersion: string | null;
  stm32Version: string | null;
  stm32Commit: string | null;
  stm32Dirty: boolean;
  stm32SyncState: string | null;
  stm32SyncPercent: number;
  supportsStm32Staged: boolean;
  sdState: string | null;
  capabilities: string[];
}

interface LocalJobyPackage {
  fileName: string;
  fileSize: number;
  parsed: any;
}

interface LocalStm32Package {
  fileName: string;
  fileSize: number;
  bytes: Uint8Array;
}

const proxyBase =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_JOBY_FIRMWARE_PROXY) ||
  JOBY_PROXY_BASE;

// Browser support
const mounted = ref(false);
const webSerialSupported = ref(true);
const isSecureContextOk = ref(true);

// Release catalog
const releaseLoading = ref(false);
const releaseError = ref('');
const proxyAvailable = ref(true);
const jobyRelease = ref<ReleaseEntry | null>(null);
const stm32Release = ref<ReleaseEntry | null>(null);
const minEspVersionForStm32 = ref(DEFAULT_MIN_ESP_FOR_STM32);

// Source & options
const sourceMode = ref<SourceMode>('online');
const flashMode = ref<FlashMode>('joby_and_stm32');
const factoryReset = ref(false);
const baudrate = ref<number>(460800);
const showAllPorts = ref(false);

// Local files
const localJoby = ref<LocalJobyPackage | null>(null);
const localJobyError = ref('');
const localStm32 = ref<LocalStm32Package | null>(null);
const localStm32Error = ref('');
const dragOver = ref(false);

// Connection state (kept outside Vue reactivity for raw Web Serial objects)
let serialPort: any = null;
let espTransport: any = null;
let espLoader: any = null;
let connectionEpoch = 0;

const connectionPhase = ref<ConnectionPhase>('idle');
const connectionHint = ref('');
const connectionError = ref('');
const detectedChip = ref('');
const deviceInfo = ref<DeviceInfo | null>(null);

// Flashing state
const flashPhase = ref<FlashPhase>('idle');
const progressPercent = ref(0);
const statusHeadline = ref('');
const statusDetail = ref('');
const logs = ref<string[]>([]);
const copiedLogs = ref(false);

const t = (zh: string, en: string) => (props.english ? en : zh);

function appendLog(message: string) {
  const now = new Date();
  const stamp = [now.getHours(), now.getMinutes(), now.getSeconds()]
    .map(n => String(n).padStart(2, '0'))
    .join(':');
  logs.value = [...logs.value.slice(-300), `[${stamp}] ${message}`];
}

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function formatDate(iso: string) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

const isBusy = computed(
  () =>
    connectionPhase.value === 'probing' ||
    connectionPhase.value === 'connecting' ||
    connectionPhase.value === 'disconnecting' ||
    flashPhase.value === 'downloading' ||
    flashPhase.value === 'parsing' ||
    flashPhase.value === 'flashing' ||
    flashPhase.value === 'syncing',
);

const stm32Compat = computed(() =>
  checkStm32OnlyCompatibility(deviceInfo.value, minEspVersionForStm32.value),
);

const effectivePlanMode = computed<'joby_and_stm32' | 'joby_only' | 'stm32_only'>(() => {
  if (flashMode.value === 'stm32_only') return 'stm32_only';
  if (sourceMode.value === 'local' && localJoby.value && !localStm32.value) {
    return 'joby_only';
  }
  return 'joby_and_stm32';
});

const firmwareReady = computed(() => {
  if (sourceMode.value === 'online') {
    if (!proxyAvailable.value) return false;
    if (flashMode.value === 'stm32_only') return Boolean(stm32Release.value);
    return Boolean(jobyRelease.value && stm32Release.value);
  }
  if (flashMode.value === 'stm32_only') return Boolean(localStm32.value);
  return Boolean(localJoby.value);
});

const canStartFlash = computed(() => {
  if (!webSerialSupported.value || !isSecureContextOk.value) return false;
  if (connectionPhase.value !== 'connected' || !detectedChip.value) return false;
  if (isBusy.value) return false;
  if (!firmwareReady.value) return false;
  if (flashMode.value === 'stm32_only' && !stm32Compat.value.compatible) return false;
  return true;
});

const primaryActionLabel = computed(() => {
  if (flashPhase.value === 'downloading') return t('正在下载并校验固件…', 'Downloading & verifying…');
  if (flashPhase.value === 'parsing') return t('正在解析固件分段…', 'Unpacking segments…');
  if (flashPhase.value === 'flashing') return t('正在写入设备闪存…', 'Flashing ESP32-S3…');
  if (flashPhase.value === 'syncing') return t('正在同步底盘 STM32…', 'Syncing chassis STM32…');
  if (effectivePlanMode.value === 'stm32_only') {
    return t('开始更新底盘 STM32', 'Flash Chassis STM32 Only');
  }
  if (effectivePlanMode.value === 'joby_only') {
    return t('开始烧录本地 JOBY 固件', 'Flash Local JOBY Firmware');
  }
  return t('一键烧录 JOBY 固件 + 底盘 STM32', 'Flash JOBY Firmware + Chassis STM32');
});

const activeStepIndex = computed(() => {
  if (flashPhase.value === 'downloading') return 1;
  if (flashPhase.value === 'parsing') return 2;
  if (flashPhase.value === 'flashing') return 3;
  if (flashPhase.value === 'syncing') return 4;
  if (flashPhase.value === 'done' || flashPhase.value === 'warning') return 5;
  return 0;
});

async function loadReleases() {
  releaseLoading.value = true;
  releaseError.value = '';
  try {
    let payload: any = null;
    let viaProxy = false;

    try {
      const resp = await fetch(`${proxyBase}/releases`, {
        headers: { Accept: 'application/json' },
      });
      if (resp.ok) {
        const text = await resp.text();
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) {
          payload = parsed;
          viaProxy = true;
        }
      }
    } catch {
      viaProxy = false;
    }

    if (!payload) {
      const directResp = await fetch(JOBY_RELEASES_API_URL, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!directResp.ok) {
        throw new Error(`HTTP ${directResp.status}`);
      }
      payload = await directResp.json();
    }

    const selected = selectLatestJobyAndStm32Releases(payload, proxyBase);
    jobyRelease.value = selected.joby as ReleaseEntry | null;
    stm32Release.value = selected.stm32 as ReleaseEntry | null;
    proxyAvailable.value = viaProxy;

    if (viaProxy && selected.stm32?.metadataProxyUrl) {
      try {
        const metaResp = await fetch(selected.stm32.metadataProxyUrl);
        if (metaResp.ok) {
          const meta = await metaResp.json();
          if (typeof meta?.min_esp_version === 'string' && meta.min_esp_version.trim()) {
            minEspVersionForStm32.value = meta.min_esp_version.trim();
          }
        }
      } catch {
        // Non-fatal: keep default min_esp_version.
      }
    }

    if (!selected.joby && !selected.stm32) {
      releaseError.value = t(
        '未在 GitHub 发布页找到可用的海外版 JOBY 或底盘 STM32 固件。',
        'No official Global JOBY or STM32 release assets were found on GitHub.',
      );
    } else {
      appendLog(
        t(
          `已获取最新海外版发布：JOBY ${selected.joby?.displayVersion ?? '未找到'}，底盘 STM32 ${selected.stm32?.displayVersion ?? '未找到'}${viaProxy ? '（在线直下就绪）' : '（当前站点未启用在线直下代理，可使用本地固件包模式）'}`,
          `Loaded latest Global releases: JOBY ${selected.joby?.displayVersion ?? 'N/A'}, STM32 ${selected.stm32?.displayVersion ?? 'N/A'}${viaProxy ? ' (online proxy ready)' : ' (proxy disabled; local package fallback available)'}`,
        ),
      );
    }
  } catch (err: any) {
    proxyAvailable.value = false;
    releaseError.value = t(
      `无法读取 GitHub 最新固件列表（${err?.message || '网络异常'}），可切换「本地固件包」直接烧录。`,
      `Failed to fetch latest GitHub releases (${err?.message || 'network error'}). You can switch to Local Files to flash directly.`,
    );
  } finally {
    releaseLoading.value = false;
  }
}

async function probeWrsdOnce(port: any, timeoutMs = 950): Promise<DeviceInfo | null> {
  if (!port) return null;
  let reader: any = null;
  let writer: any = null;
  let opened = false;
  try {
    await port.open({ baudRate: 115200 });
    opened = true;
    await sleep(60);

    if (port.writable) {
      writer = port.writable.getWriter();
      await writer.write(new TextEncoder().encode('WRSD/2 HELLO\n'));
      writer.releaseLock();
      writer = null;
    }

    if (!port.readable) return null;
    reader = port.readable.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
      const remaining = Math.max(50, deadline - Date.now());
      let timerId: any;
      const timeoutPromise = new Promise<{ timeout: true }>(resolve => {
        timerId = setTimeout(() => resolve({ timeout: true }), remaining);
      });
      const result: any = await Promise.race([reader.read(), timeoutPromise]);
      clearTimeout(timerId);

      if (result?.timeout) {
        await reader.cancel().catch(() => {});
        break;
      }
      if (result?.done) break;
      if (result?.value) {
        buffer += decoder.decode(result.value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        for (const line of lines) {
          const parsed = parseWrsdReadyLine(line);
          if (parsed) {
            await reader.cancel().catch(() => {});
            return parsed as DeviceInfo;
          }
        }
      }
    }
    const finalParsed = parseWrsdReadyLine(buffer);
    return finalParsed ? (finalParsed as DeviceInfo) : null;
  } catch {
    return null;
  } finally {
    if (writer) {
      try {
        writer.releaseLock();
      } catch {
        // ignore
      }
    }
    if (reader) {
      try {
        await reader.cancel();
      } catch {
        // ignore
      }
      try {
        reader.releaseLock();
      } catch {
        // ignore
      }
    }
    if (opened) {
      try {
        await port.close();
      } catch {
        // ignore
      }
      await sleep(160);
    }
  }
}

async function safeCloseTransport(transport: any) {
  if (!transport) return;
  try {
    await transport.disconnect();
  } catch {
    try {
      await transport.device?.close?.();
    } catch {
      // ignore
    }
  }
}

function resetConnectionState() {
  espLoader = null;
  espTransport = null;
  serialPort = null;
  detectedChip.value = '';
  deviceInfo.value = null;
  connectionPhase.value = 'idle';
  connectionHint.value = '';
}

async function selectAndConnectPort() {
  if (!webSerialSupported.value || !isSecureContextOk.value || isBusy.value) return;
  connectionError.value = '';
  flashPhase.value = 'idle';
  statusHeadline.value = '';
  statusDetail.value = '';

  if (espTransport) {
    await disconnectPort(true);
  }

  let port: any;
  try {
    const requestOptions = showAllPorts.value ? {} : { filters: [...WATCHE_SERIAL_FILTERS] };
    port = await (navigator as any).serial.requestPort(requestOptions);
  } catch (err: any) {
    if (err?.name === 'NotFoundError') {
      return; // User cancelled port picker
    }
    connectionError.value = t(
      `无法打开串口选择窗口：${err?.message || err}`,
      `Unable to open the serial port picker: ${err?.message || err}`,
    );
    return;
  }

  const epoch = ++connectionEpoch;
  serialPort = port;
  deviceInfo.value = null;
  detectedChip.value = '';

  // Phase 1: Quick non-fatal WRSD/2 version probe while device is still in runtime mode.
  connectionPhase.value = 'probing';
  connectionHint.value = t('正在尝试读取当前设备固件版本…', 'Probing current firmware version…');
  appendLog(t('已选择串口，尝试读取当前设备版本（WRSD/2）…', 'Port selected. Probing current version (WRSD/2)…'));
  const probed = await probeWrsdOnce(port, 900);
  if (epoch !== connectionEpoch) return;
  if (probed) {
    deviceInfo.value = probed;
    appendLog(
      t(
        `读取成功：头部固件 ${probed.firmwareVersion ?? '未知'}，底盘 STM32 ${probed.stm32Version ?? '未知'}${probed.stm32Dirty ? '（非干净版）' : ''}`,
        `Detected device: ESP32 ${probed.firmwareVersion ?? 'unknown'}, STM32 ${probed.stm32Version ?? 'unknown'}${probed.stm32Dirty ? ' (dirty)' : ''}`,
      ),
    );
    if (flashMode.value === 'stm32_only' && !checkStm32OnlyCompatibility(probed, minEspVersionForStm32.value).compatible) {
      flashMode.value = 'joby_and_stm32';
    }
  } else {
    appendLog(
      t(
        '未收到运行态版本回应（旧固件或已处于下载模式均属正常），继续连接芯片引导程序…',
        'No runtime version reply (normal for older firmware or bootloader mode); connecting to ROM bootloader…',
      ),
    );
  }

  // Phase 2: Enter ESP32-S3 bootloader & verify chip via esptool-js.
  connectionPhase.value = 'connecting';
  connectionHint.value = t('正在握手并识别 ESP32-S3 芯片…', 'Handshaking and verifying ESP32-S3 chip…');

  let transport: any = null;
  try {
    const { ESPLoader, Transport } = await import('esptool-js');
    transport = new Transport(port, false);
    espTransport = transport;

    const loader = new ESPLoader({
      transport,
      baudrate: baudrate.value,
      romBaudrate: 115200,
      terminal: {
        clean() {},
        writeLine(line: string) {
          if (line && line.trim()) appendLog(line.trim());
        },
        write() {},
      },
    });

    await loader.main('default_reset');
    if (epoch !== connectionEpoch) {
      await safeCloseTransport(transport);
      return;
    }

    const chipName = String(loader.chip?.CHIP_NAME || '');
    if (chipName !== 'ESP32-S3') {
      await loader.after('hard_reset').catch(() => {});
      throw new Error(
        t(
          `检测到芯片为 ${chipName || '未知设备'}，不是 ESP32-S3。请重新选择另一个串口（Windows 选 SERIAL-B，macOS 选编号较大的 USB Dual_Serial）。`,
          `Detected chip "${chipName || 'unknown'}" instead of ESP32-S3. Please choose the other serial port (SERIAL-B on Windows, higher-numbered USB Dual_Serial on macOS).`,
        ),
      );
    }

    espLoader = loader;
    detectedChip.value = chipName;
    connectionPhase.value = 'connected';
    connectionHint.value = '';
    appendLog(t(`ESP32-S3 连接就绪（速率 ${baudrate.value} bps）。`, `ESP32-S3 ready (${baudrate.value} bps).`));

    transport.setDeviceLostCallback(() => {
      if (epoch === connectionEpoch) {
        connectionEpoch += 1;
        resetConnectionState();
        connectionError.value = t('USB 串口连接已断开，请重新插拔或选择串口。', 'USB serial connection was lost. Please reconnect.');
      }
    });
  } catch (err: any) {
    await safeCloseTransport(transport);
    if (epoch !== connectionEpoch) return;
    resetConnectionState();
    const rawMsg = String(err?.message || err || '');
    if (/failed to open|busy|already open|access denied|NetworkError/i.test(rawMsg)) {
      connectionError.value = t(
        '串口打开失败或被占用。请先完全关闭 Watcher Desktop 或其他串口调试工具，然后重试。',
        'Serial port could not be opened or is busy. Close Watcher Desktop or other serial monitors and try again.',
      );
    } else if (/timed out|timeout|Failed to connect|No serial data|Invalid head of packet/i.test(rawMsg)) {
      connectionError.value = t(
        '未能连接到 ESP32-S3：大概率选到了摄像头侧的 SERIAL-A 串口。请重新点击「选择设备串口」并改选另一个串口（Windows 选 SERIAL-B）。',
        'Could not sync with ESP32-S3: you likely picked the camera-side SERIAL-A port. Click Select USB Port and choose the other port (SERIAL-B on Windows).',
      );
    } else {
      connectionError.value = rawMsg;
    }
    appendLog(`Connection error: ${rawMsg}`);
  }
}

async function disconnectPort(silent = false) {
  if (!espTransport && !serialPort) {
    resetConnectionState();
    return;
  }
  const epoch = ++connectionEpoch;
  const loader = espLoader;
  const transport = espTransport;
  if (!silent) {
    connectionPhase.value = 'disconnecting';
    connectionHint.value = t('正在重启设备并断开串口…', 'Resetting device and disconnecting…');
  }
  try {
    if (loader) {
      await loader.after('hard_reset').catch(() => {});
    }
  } finally {
    await safeCloseTransport(transport);
    if (epoch === connectionEpoch) {
      resetConnectionState();
    }
  }
  if (!silent) {
    appendLog(t('已安全断开串口并恢复设备运行。', 'Disconnected serial port and rebooted device.'));
  }
}

async function handleLocalFile(file: File) {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.zip')) {
    localJobyError.value = '';
    try {
      const { unzipSync } = await import('fflate');
      const bytes = new Uint8Array(await file.arrayBuffer());
      const parsed = await parseJobyFirmwareZip(bytes, unzipSync);
      localJoby.value = { fileName: file.name, fileSize: file.size, parsed };
      appendLog(
        t(
          `本地 JOBY 固件包校验通过：${file.name}（${parsed.metadata.version}，共 ${parsed.segments.length} 个分段）`,
          `Validated local JOBY package: ${file.name} (${parsed.metadata.version}, ${parsed.segments.length} segments)`,
        ),
      );
    } catch (err: any) {
      localJoby.value = null;
      localJobyError.value =
        err?.code === 'NOT_JOBY_FIRMWARE'
          ? t('这个 ZIP 不是海外版 JOBY 固件包，请确认文件来源。', 'This ZIP is not a JOBY firmware package.')
          : t(`JOBY 固件包校验失败：${err?.message || err}`, `Invalid JOBY ZIP package: ${err?.message || err}`);
    }
    return;
  }

  if (lower.endsWith('.stmota.bin') || lower.endsWith('.bin')) {
    localStm32Error.value = '';
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      validateStmotaBytes(bytes);
      localStm32.value = { fileName: file.name, fileSize: file.size, bytes };
      appendLog(
        t(
          `本地底盘 STM32 签名包校验通过：${file.name}（${formatBytes(bytes.length)}）`,
          `Validated local STM32 package: ${file.name} (${formatBytes(bytes.length)})`,
        ),
      );
    } catch (err: any) {
      localStm32.value = null;
      localStm32Error.value = t(
        '文件不是有效的底盘 STM32 签名包（需以 .stmota.bin 结尾且包含有效文件头）。',
        'Invalid STM32 staged package (expected an official .stmota.bin file).',
      );
    }
    return;
  }

  localJobyError.value = t(
    `不支持的文件类型：${file.name}（仅支持 JOBY .zip 或底盘 .stmota.bin）`,
    `Unsupported file type: ${file.name} (expected JOBY .zip or .stmota.bin)`,
  );
}

async function onJobyInputChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) await handleLocalFile(file);
  input.value = '';
}

async function onStm32InputChange(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (file) await handleLocalFile(file);
  input.value = '';
}

async function onDropFiles(event: DragEvent) {
  dragOver.value = false;
  const files = event.dataTransfer?.files;
  if (!files || files.length === 0) return;
  sourceMode.value = 'local';
  for (const file of Array.from(files)) {
    await handleLocalFile(file);
  }
}

async function downloadWithProgress(
  url: string,
  expectedSize: number,
  onProgress: (ratio: number) => void,
): Promise<Uint8Array> {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} (${url})`);
  }
  const contentLength = Number(resp.headers.get('content-length') || expectedSize || 0);
  if (!resp.body || typeof resp.body.getReader !== 'function') {
    const buf = new Uint8Array(await resp.arrayBuffer());
    onProgress(1);
    return buf;
  }
  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.byteLength;
      if (contentLength > 0) {
        onProgress(Math.min(1, received / contentLength));
      }
    }
  }
  const out = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  onProgress(1);
  return out;
}

async function verifyAssetSha256(release: ReleaseEntry, bytes: Uint8Array) {
  if (!release.sha256ProxyUrl) return;
  const resp = await fetch(release.sha256ProxyUrl);
  if (!resp.ok) {
    throw new Error(
      t(
        `无法获取 ${release.assetName} 的 SHA256SUMS.txt 校验文件（HTTP ${resp.status}）。`,
        `Failed to fetch SHA256SUMS.txt for ${release.assetName} (HTTP ${resp.status}).`,
      ),
    );
  }
  const sums = parseSha256Sums(await resp.text());
  const expected = lookupSha256(sums, release.assetName);
  if (!expected) {
    throw new Error(
      t(
        `SHA256SUMS.txt 中缺少 ${release.assetName} 的校验值。`,
        `SHA256SUMS.txt does not contain an entry for ${release.assetName}.`,
      ),
    );
  }
  const actual = await sha256Hex(bytes);
  if (actual !== expected) {
    throw new Error(
      t(
        `${release.assetName} 完整性校验失败（SHA-256 不匹配），已终止烧录。`,
        `Integrity check failed for ${release.assetName} (SHA-256 mismatch). Aborting flash.`,
      ),
    );
  }
  appendLog(t(`SHA-256 校验通过：${release.assetName}`, `SHA-256 verified: ${release.assetName}`));
}

async function waitForStm32SyncAfterReboot(port: any, expectedStm32Version: string) {
  const normalizedExpected = expectedStm32Version
    ? `v${expectedStm32Version.replace(/^[vV]+/, '')}`
    : '';
  const deadline = Date.now() + 35_000;
  let seenRunning = false;
  let lastInfo: DeviceInfo | null = null;

  statusHeadline.value = t('ESP32 已重启，等待底盘 STM32 自动同步…', 'ESP32 rebooted; waiting for chassis STM32 sync…');
  statusDetail.value = t('约需 10 秒，请保持 USB 与底座连接，不要断电。', 'Takes ~10 seconds. Keep USB and base connected.');
  progressPercent.value = 85;
  await sleep(1800);

  while (Date.now() < deadline) {
    const info = await probeWrsdOnce(port, 900);
    if (!info) {
      await sleep(500);
      continue;
    }
    lastInfo = info;
    const syncState = info.stm32SyncState;
    const syncPct = info.stm32SyncPercent || 0;

    if (syncState === 'running') {
      seenRunning = true;
      progressPercent.value = Math.min(98, 85 + Math.round((13 * syncPct) / 100));
      statusHeadline.value = t(`正在自动同步底盘 STM32：${syncPct}%`, `Syncing chassis STM32: ${syncPct}%`);
      await sleep(450);
      continue;
    }

    if (syncState === 'failed') {
      return { status: 'failed' as const, info };
    }

    if (normalizedExpected && info.stm32Version === normalizedExpected && !info.stm32Dirty) {
      return { status: 'synced' as const, info };
    }

    if (
      syncState === 'done' &&
      (!normalizedExpected || (info.stm32Version === normalizedExpected && !info.stm32Dirty))
    ) {
      return { status: 'synced' as const, info };
    }

    if (!seenRunning && !info.supportsStm32Staged) {
      return { status: 'unsupported' as const, info };
    }

    await sleep(500);
  }

  return { status: 'unconfirmed' as const, info: lastInfo };
}

async function startFlashing() {
  if (!canStartFlash.value || !espLoader || !espTransport || !serialPort) return;

  const planMode = effectivePlanMode.value;
  const willReset = planMode !== 'stm32_only' && factoryReset.value;

  const confirmText = willReset
    ? t(
        '确认开始烧录并恢复出厂设置？这将清除机器人已保存的 Wi-Fi 与账号绑定信息，烧录期间请勿拔掉 USB 线。',
        'Start flashing and factory reset the device? Saved Wi-Fi credentials and account binding will be cleared. Do not unplug USB during flashing.',
      )
    : planMode === 'stm32_only'
      ? t(
          '确认仅更新底盘 STM32 固件？约需 10 秒，不会改动头部固件与 Wi-Fi 设置。请保持底座连接并勿断电。',
          'Update chassis STM32 firmware only? Takes ~10 seconds without changing ESP32 firmware or Wi-Fi settings. Keep the robot seated on its base.',
        )
      : t(
          '确认开始烧录海外版 JOBY 固件？整个过程约需 1~2 分钟，期间请保持 USB 连接且不要关闭本网页。',
          'Start flashing Global JOBY firmware? This takes about 1–2 minutes. Keep USB connected and do not close this tab.',
        );

  if (typeof window !== 'undefined' && !window.confirm(confirmText)) return;

  const epoch = connectionEpoch;
  const loader = espLoader;
  const transport = espTransport;
  const port = serialPort;

  connectionError.value = '';
  progressPercent.value = 1;
  flashPhase.value = 'downloading';
  statusHeadline.value = t('正在准备固件包…', 'Preparing firmware packages…');
  statusDetail.value = '';

  try {
    let jobyPkg: any = null;
    let stmotaBytes: Uint8Array | null = null;
    let expectedStm32Version = '';

    if (sourceMode.value === 'online') {
      const needJoby = planMode !== 'stm32_only';
      const needStm32 = planMode !== 'joby_only';
      const jobyMeta = jobyRelease.value;
      const stm32Meta = stm32Release.value;

      if (needJoby && !jobyMeta) throw new Error('Missing JOBY release metadata');
      if (needStm32 && !stm32Meta) throw new Error('Missing STM32 release metadata');

      let jobyZipBytes: Uint8Array | null = null;
      if (needJoby && jobyMeta) {
        statusHeadline.value = t(
          `正在下载 JOBY 固件 ${jobyMeta.displayVersion}（${formatBytes(jobyMeta.assetSize)}）…`,
          `Downloading JOBY firmware ${jobyMeta.displayVersion} (${formatBytes(jobyMeta.assetSize)})…`,
        );
        appendLog(t(`开始下载 ${jobyMeta.assetName}…`, `Downloading ${jobyMeta.assetName}…`));
        jobyZipBytes = await downloadWithProgress(jobyMeta.proxyDownloadUrl, jobyMeta.assetSize, r => {
          progressPercent.value = Math.max(1, Math.round(1 + r * 12));
        });
        await verifyAssetSha256(jobyMeta, jobyZipBytes);
      }

      if (needStm32 && stm32Meta) {
        expectedStm32Version = stm32Meta.version;
        statusHeadline.value = t(
          `正在下载底盘 STM32 固件 ${stm32Meta.displayVersion}…`,
          `Downloading chassis STM32 firmware ${stm32Meta.displayVersion}…`,
        );
        appendLog(t(`开始下载 ${stm32Meta.assetName}…`, `Downloading ${stm32Meta.assetName}…`));
        stmotaBytes = await downloadWithProgress(stm32Meta.proxyDownloadUrl, stm32Meta.assetSize, r => {
          progressPercent.value = Math.max(progressPercent.value, Math.round(13 + r * 3));
        });
        await verifyAssetSha256(stm32Meta, stmotaBytes);
      }

      if (jobyZipBytes) {
        flashPhase.value = 'parsing';
        progressPercent.value = 18;
        statusHeadline.value = t('正在解压并逐段校验 JOBY 固件…', 'Unpacking and verifying JOBY segments…');
        const { unzipSync } = await import('fflate');
        jobyPkg = await parseJobyFirmwareZip(jobyZipBytes, unzipSync);
        appendLog(
          t(
            `JOBY 固件校验通过（${jobyPkg.metadata.version}，共 ${jobyPkg.segments.length} 个分段，${formatBytes(jobyPkg.totalBytes)}）`,
            `JOBY firmware verified (${jobyPkg.metadata.version}, ${jobyPkg.segments.length} segments, ${formatBytes(jobyPkg.totalBytes)})`,
          ),
        );
      }
    } else {
      flashPhase.value = 'parsing';
      progressPercent.value = 16;
      if (planMode !== 'stm32_only') {
        if (!localJoby.value) throw new Error('Missing local JOBY package');
        jobyPkg = localJoby.value.parsed;
      }
      if (planMode !== 'joby_only') {
        if (!localStm32.value) throw new Error('Missing local STM32 package');
        stmotaBytes = localStm32.value.bytes;
        const m = localStm32.value.fileName.match(/v(\d+\.\d+\.\d+)/i);
        if (m) expectedStm32Version = m[1];
      }
    }

    if (epoch !== connectionEpoch) return;

    const plan = buildFlashPlan({
      mode: planMode,
      jobyPackage: jobyPkg,
      stmotaBytes,
      factoryReset: willReset,
    });

    flashPhase.value = 'flashing';
    progressPercent.value = 20;
    const writeEndPct = plan.includesStm32 ? 84 : 96;
    const completedBytes = plan.fileArray.map(() => 0);

    statusHeadline.value = t(
      `正在写入设备闪存（共 ${plan.fileArray.length} 段，${formatBytes(plan.totalBytes)}）…`,
      `Flashing device (${plan.fileArray.length} segments, ${formatBytes(plan.totalBytes)})…`,
    );
    statusDetail.value = t('写入期间请勿拔掉 USB 线或关闭浏览器标签页。', 'Do not unplug USB or close this browser tab.');
    appendLog(
      t(
        `开始写入 Flash（模式 ${plan.flashMode}/${plan.flashFreq}/${plan.flashSize}，共 ${plan.fileArray.length} 段）…`,
        `Starting flash write (${plan.flashMode}/${plan.flashFreq}/${plan.flashSize}, ${plan.fileArray.length} segments)…`,
      ),
    );

    await loader.writeFlash({
      fileArray: plan.fileArray,
      flashMode: plan.flashMode as any,
      flashFreq: plan.flashFreq as any,
      flashSize: plan.flashSize as any,
      eraseAll: false,
      compress: true,
      calculateMD5Hash(image: Uint8Array) {
        return md5Hex(image);
      },
      reportProgress(index: number, written: number, total: number) {
        if (epoch !== connectionEpoch) return;
        const segSize = plan.fileArray[index]?.data.length ?? 0;
        completedBytes[index] = total > 0 ? segSize * Math.min(written / total, 1) : 0;
        const sum = completedBytes.reduce((a: number, b: number) => a + b, 0);
        const ratio = plan.totalBytes > 0 ? Math.min(1, sum / plan.totalBytes) : 0;
        progressPercent.value = Math.min(writeEndPct, Math.round(20 + ratio * (writeEndPct - 20)));
      },
    });

    if (epoch !== connectionEpoch) return;
    appendLog(t('ESP32-S3 写入与硬件 MD5 校验全部通过，正在重启设备…', 'ESP32-S3 write and hardware MD5 verification succeeded. Rebooting…'));

    await loader.after('hard_reset').catch(() => {});
    await safeCloseTransport(transport);

    // Clear loader/transport references while keeping `port` handle briefly for WRSD/2 polling.
    espLoader = null;
    espTransport = null;
    detectedChip.value = '';
    connectionPhase.value = 'idle';

    if (plan.includesStm32) {
      flashPhase.value = 'syncing';
      const syncResult = await waitForStm32SyncAfterReboot(port, expectedStm32Version);
      serialPort = null;
      if (syncResult.info) {
        deviceInfo.value = syncResult.info;
      }

      if (syncResult.status === 'synced') {
        progressPercent.value = 100;
        flashPhase.value = 'done';
        statusHeadline.value = t('全部烧录与底盘同步已完成！', 'Flashing and chassis STM32 sync complete!');
        statusDetail.value = t(
          `当前头部固件：${syncResult.info?.firmwareVersion ?? jobyPkg?.metadata?.version ?? '最新'} · 底盘 STM32：${syncResult.info?.stm32Version ?? (expectedStm32Version ? `v${expectedStm32Version}` : '已同步')}`,
          `ESP32: ${syncResult.info?.firmwareVersion ?? jobyPkg?.metadata?.version ?? 'Latest'} · Chassis STM32: ${syncResult.info?.stm32Version ?? (expectedStm32Version ? `v${expectedStm32Version}` : 'Synced')}`,
        );
        appendLog(t('底盘 STM32 同步已确认完成。', 'Chassis STM32 sync confirmed complete.'));
      } else if (syncResult.status === 'failed') {
        progressPercent.value = 100;
        flashPhase.value = 'warning';
        statusHeadline.value = t('头部固件已写入，但底盘 STM32 同步未完成', 'ESP32 flashed, but chassis STM32 sync failed');
        statusDetail.value = t(
          '请检查头部与底盘触点连接是否稳固，重新连接后可单独执行一次「仅更新底盘 STM32」。',
          'Check the magnetic/pogo base contact, reconnect USB, and run "Update Chassis STM32 Only" again.',
        );
        appendLog(t('警告：设备回报底盘 STM32 同步失败。', 'Warning: device reported STM32 sync failure.'));
      } else if (syncResult.status === 'unsupported') {
        progressPercent.value = 100;
        flashPhase.value = 'warning';
        statusHeadline.value = t('当前头部固件版本过旧，未触发底盘自动同步', 'Current head firmware is too old for staged STM32 sync');
        statusDetail.value = t(
          '请重新连接串口，选择「一键更新 JOBY 固件 + 底盘 STM32」完成升级。',
          'Reconnect USB and choose "JOBY Firmware + Chassis STM32" to upgrade both together.',
        );
      } else {
        progressPercent.value = 100;
        flashPhase.value = 'done';
        statusHeadline.value = t('固件已写入并通过校验！', 'Firmware written and verified!');
        statusDetail.value = t(
          '浏览器未能自动回读重启后的底盘进度；请保持机器放在底座上并观察屏幕约 10 秒，等待底盘自动完成同步。',
          'Browser could not re-read post-reboot serial status; keep the robot on its base and watch the screen for ~10 seconds as the chassis sync finishes automatically.',
        );
        appendLog(t('写入校验已完成；未读到重启后的 WRSD/2 状态，请以机器人屏幕提示为准。', 'Write verified; post-reboot WRSD/2 status unconfirmed—watch robot screen.'));
      }
    } else {
      serialPort = null;
      progressPercent.value = 100;
      flashPhase.value = 'done';
      statusHeadline.value = t('JOBY 固件烧录完成！', 'JOBY firmware flashed successfully!');
      statusDetail.value = t(
        '设备已自动重启，等待几秒屏幕亮起即可正常使用。',
        'The robot has rebooted automatically and will be ready once the screen comes back on.',
      );
    }
  } catch (err: any) {
    await safeCloseTransport(transport);
    if (epoch === connectionEpoch) {
      resetConnectionState();
    }
    flashPhase.value = 'error';
    const msg = String(err?.message || err || 'Unknown error');
    statusHeadline.value = t('烧录未完成', 'Flashing did not complete');
    statusDetail.value = msg;
    appendLog(`Flash error: ${msg}`);
  }
}

async function copyLogs() {
  const text = logs.value.join('\n');
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    copiedLogs.value = true;
    setTimeout(() => {
      copiedLogs.value = false;
    }, 2000);
  } catch {
    // ignore clipboard error
  }
}

function onSerialDisconnect(event: any) {
  if (serialPort && (event?.port === serialPort || event?.target === serialPort)) {
    if (flashPhase.value === 'syncing') return; // Expected brief USB reset during reboot
    connectionEpoch += 1;
    resetConnectionState();
  }
}

onMounted(() => {
  mounted.value = true;
  if (typeof window !== 'undefined') {
    isSecureContextOk.value = Boolean(window.isSecureContext);
    webSerialSupported.value = typeof navigator !== 'undefined' && 'serial' in navigator;
    (navigator as any).serial?.addEventListener?.('disconnect', onSerialDisconnect);
  }
  void loadReleases();
});

onBeforeUnmount(() => {
  if (typeof navigator !== 'undefined') {
    (navigator as any).serial?.removeEventListener?.('disconnect', onSerialDisconnect);
  }
  if (espTransport) {
    void disconnectPort(true);
  }
});
</script>

<template>
  <div class="joby-flasher">
    <div v-if="mounted && (!webSerialSupported || !isSecureContextOk)" class="jf-banner jf-banner-warn" role="alert">
      <strong>{{ t('当前浏览器不支持网页串口烧录', 'Web Serial is not available in this browser') }}</strong>
      <p>
        {{
          !isSecureContextOk
            ? t('网页串口烧录仅支持 HTTPS 站点或本机 localhost，请使用 HTTPS 地址打开本页。', 'Web Serial requires HTTPS or localhost. Please open this page over HTTPS.')
            : t('请使用电脑端最新版 Google Chrome 或 Microsoft Edge（89 及以上版本）打开此页面进行 USB 烧录。', 'Please open this page in desktop Google Chrome or Microsoft Edge (version 89 or newer) to flash over USB.')
        }}
      </p>
    </div>

    <!-- Step 1: Firmware Source -->
    <section
      class="jf-card"
      :class="{ 'is-dragover': dragOver }"
      @dragover.prevent="dragOver = true"
      @dragleave.prevent="dragOver = false"
      @drop.prevent="onDropFiles"
    >
      <div class="jf-card-head">
        <div class="jf-step-title">
          <span class="jf-step-num">1</span>
          <h3>{{ t('固件来源（海外版 JOBY + 底盘 STM32）', 'Firmware Source (Global JOBY + Chassis STM32)') }}</h3>
        </div>
        <div class="jf-source-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            :aria-selected="sourceMode === 'online'"
            :class="['jf-tab', { 'is-active': sourceMode === 'online' }]"
            :disabled="isBusy"
            @click="sourceMode = 'online'"
          >
            {{ t('在线最新固件', 'Latest from GitHub') }}
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="sourceMode === 'local'"
            :class="['jf-tab', { 'is-active': sourceMode === 'local' }]"
            :disabled="isBusy"
            @click="sourceMode = 'local'"
          >
            {{ t('本地固件包', 'Local Files') }}
          </button>
        </div>
      </div>

      <template v-if="sourceMode === 'online'">
        <div class="jf-release-toolbar">
          <span class="jf-pill" :class="proxyAvailable ? 'jf-pill-ok' : 'jf-pill-muted'">
            {{
              releaseLoading
                ? t('正在查询 GitHub 最新发布…', 'Checking GitHub Releases…')
                : proxyAvailable
                  ? t('在线一键烧录就绪', 'One-click online flash ready')
                  : t('仅展示版本（需下载到本地包烧录）', 'Proxy unavailable — use Local Files')
            }}
          </span>
          <div class="jf-toolbar-actions">
            <a :href="JOBY_RELEASES_PAGE_URL" target="_blank" rel="noopener noreferrer" class="jf-link">
              {{ t('查看 GitHub 发布页', 'View GitHub Releases') }}
            </a>
            <button type="button" class="jf-btn-ghost" :disabled="releaseLoading || isBusy" @click="loadReleases">
              {{ releaseLoading ? t('刷新中…', 'Refreshing…') : t('刷新版本', 'Refresh') }}
            </button>
          </div>
        </div>

        <p v-if="releaseError" class="jf-inline-warn">{{ releaseError }}</p>

        <div class="jf-release-grid">
          <div class="jf-release-box">
            <div class="jf-release-label">{{ t('头部主控 · JOBY 固件 (ESP32-S3)', 'Head · JOBY Firmware (ESP32-S3)') }}</div>
            <div v-if="jobyRelease" class="jf-release-main">
              <strong>{{ jobyRelease.displayVersion }}</strong>
              <span class="jf-meta">
                {{ formatBytes(jobyRelease.assetSize) }}
                <template v-if="jobyRelease.publishedAt"> · {{ formatDate(jobyRelease.publishedAt) }}</template>
              </span>
              <div class="jf-release-links">
                <a :href="jobyRelease.htmlUrl" target="_blank" rel="noopener noreferrer" class="jf-link">
                  {{ jobyRelease.tag }}
                </a>
                <a
                  v-if="!proxyAvailable"
                  :href="jobyRelease.directDownloadUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="jf-link"
                >
                  {{ t('直接下载 ZIP', 'Download ZIP') }}
                </a>
              </div>
            </div>
            <div v-else class="jf-meta">
              {{ releaseLoading ? t('加载中…', 'Loading…') : t('暂未获取到版本信息', 'Version unavailable') }}
            </div>
          </div>

          <div class="jf-release-box">
            <div class="jf-release-label">{{ t('运动底盘 · STM32 固件', 'Chassis · STM32 Firmware') }}</div>
            <div v-if="stm32Release" class="jf-release-main">
              <strong>{{ stm32Release.displayVersion }}</strong>
              <span class="jf-meta">
                {{ formatBytes(stm32Release.assetSize) }}
                <template v-if="stm32Release.publishedAt"> · {{ formatDate(stm32Release.publishedAt) }}</template>
              </span>
              <div class="jf-release-links">
                <a :href="stm32Release.htmlUrl" target="_blank" rel="noopener noreferrer" class="jf-link">
                  {{ stm32Release.tag }}
                </a>
                <a
                  v-if="!proxyAvailable"
                  :href="stm32Release.directDownloadUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="jf-link"
                >
                  {{ t('直接下载 .stmota.bin', 'Download .stmota.bin') }}
                </a>
              </div>
            </div>
            <div v-else class="jf-meta">
              {{ releaseLoading ? t('加载中…', 'Loading…') : t('暂未获取到版本信息', 'Version unavailable') }}
            </div>
          </div>
        </div>

        <div v-if="!releaseLoading && !proxyAvailable" class="jf-banner jf-banner-info">
          <strong>{{ t('提示：当前站点尚未启用 GitHub 同源下载代理', 'Note: Same-origin GitHub download proxy is not active on this host') }}</strong>
          <p>
            {{
              t(
                '你可以先点击上方链接从 GitHub 下载官方固件包，再点右侧按钮切到「本地固件包」拖入本页完成烧录。',
                'Download the official firmware files from the links above, then switch to Local Files and drop them here to flash.',
              )
            }}
          </p>
          <button type="button" class="jf-btn-secondary" @click="sourceMode = 'local'">
            {{ t('切换到本地固件包', 'Switch to Local Files') }}
          </button>
        </div>
      </template>

      <template v-else>
        <p class="jf-desc">
          {{
            t(
              '支持拖入或选择从 GitHub 下载的海外版 JOBY 压缩包（.zip）与底盘签名包（.stmota.bin），网页会在本地完成完整性与型号校验后再烧录。',
              'Select or drag-and-drop official Global JOBY (.zip) and/or chassis STM32 (.stmota.bin) files downloaded from GitHub. Files are validated locally before flashing.',
            )
          }}
        </p>

        <div class="jf-local-grid">
          <label class="jf-file-box">
            <span class="jf-release-label">{{ t('JOBY 固件包 (.zip)', 'JOBY Firmware (.zip)') }}</span>
            <input type="file" accept=".zip" :disabled="isBusy" @change="onJobyInputChange" />
            <span v-if="localJoby" class="jf-file-ok">
              {{ localJoby.fileName }} · {{ localJoby.parsed.metadata.version }} ({{ localJoby.parsed.segments.length }} {{ t('段', 'segments') }})
            </span>
            <span v-else class="jf-meta">{{ t('点击选择或拖拽 .zip 到此区域', 'Click to choose or drag .zip here') }}</span>
            <span v-if="localJobyError" class="jf-inline-err">{{ localJobyError }}</span>
          </label>

          <label class="jf-file-box">
            <span class="jf-release-label">{{ t('底盘 STM32 签名包 (.stmota.bin)', 'Chassis STM32 (.stmota.bin)') }}</span>
            <input type="file" accept=".bin" :disabled="isBusy" @change="onStm32InputChange" />
            <span v-if="localStm32" class="jf-file-ok">
              {{ localStm32.fileName }} · {{ formatBytes(localStm32.fileSize) }}
            </span>
            <span v-else class="jf-meta">{{ t('点击选择或拖拽 .stmota.bin 到此区域', 'Click to choose or drag .stmota.bin here') }}</span>
            <span v-if="localStm32Error" class="jf-inline-err">{{ localStm32Error }}</span>
          </label>
        </div>
      </template>
    </section>

    <!-- Step 2: Connect Device -->
    <section class="jf-card">
      <div class="jf-card-head">
        <div class="jf-step-title">
          <span class="jf-step-num">2</span>
          <h3>{{ t('通过 USB 连接机器人', 'Connect Robot via USB') }}</h3>
        </div>
        <span
          class="jf-pill"
          :class="connectionPhase === 'connected' ? 'jf-pill-ok' : 'jf-pill-muted'"
        >
          {{
            connectionPhase === 'connected'
              ? t(`已连接 · ${detectedChip}`, `Connected · ${detectedChip}`)
              : connectionPhase === 'probing' || connectionPhase === 'connecting'
                ? t('正在连接…', 'Connecting…')
                : t('未连接', 'Not connected')
          }}
        </span>
      </div>

      <p class="jf-desc">
        {{
          t(
            '用支持数据传输的 USB-C 线将机器人头部直连电脑，并先关闭 Watcher Desktop 或其他串口软件。Windows 在弹窗中选择 SERIAL-B；macOS 选择编号较大的 USB Dual_Serial。',
            'Connect the robot head directly to your computer with a USB-C data cable and close Watcher Desktop or other serial tools. Pick SERIAL-B on Windows or the higher-numbered USB Dual_Serial on macOS.',
          )
        }}
      </p>

      <div class="jf-connect-row">
        <button
          v-if="connectionPhase !== 'connected'"
          type="button"
          class="jf-btn-primary"
          :disabled="!webSerialSupported || !isSecureContextOk || isBusy"
          @click="selectAndConnectPort"
        >
          {{
            connectionPhase === 'probing' || connectionPhase === 'connecting'
              ? connectionHint || t('正在连接串口…', 'Connecting…')
              : t('选择设备串口', 'Select USB Port')
          }}
        </button>
        <button
          v-else
          type="button"
          class="jf-btn-secondary"
          :disabled="isBusy"
          @click="disconnectPort(false)"
        >
          {{ t('断开并重启设备', 'Disconnect & Reboot') }}
        </button>

        <label class="jf-baud-field">
          <span>{{ t('烧录速率', 'Baud rate') }}</span>
          <select v-model.number="baudrate" :disabled="connectionPhase === 'connected' || isBusy">
            <option :value="460800">460800 ({{ t('推荐', 'Recommended') }})</option>
            <option :value="921600">921600 ({{ t('高速', 'Fast') }})</option>
            <option :value="115200">115200 ({{ t('兼容模式', 'Compatibility') }})</option>
          </select>
        </label>

        <label class="jf-checkbox-inline">
          <input v-model="showAllPorts" type="checkbox" :disabled="connectionPhase === 'connected' || isBusy" />
          <span>{{ t('显示全部串口', 'Show all serial ports') }}</span>
        </label>
      </div>

      <div v-if="deviceInfo" class="jf-device-pills">
        <span class="jf-info-chip">
          {{ t('当前头部固件', 'Current ESP32') }}:
          <strong>{{ deviceInfo.firmwareVersion || t('未知', 'Unknown') }}</strong>
        </span>
        <span class="jf-info-chip">
          {{ t('当前底盘 STM32', 'Current STM32') }}:
          <strong>
            {{ deviceInfo.stm32Version || t('未读取', 'Unknown') }}
            <template v-if="deviceInfo.stm32Dirty">({{ t('待修复', 'dirty') }})</template>
          </strong>
        </span>
        <span class="jf-info-chip">
          {{ t('仅更底盘支持', 'STM32-only support') }}:
          <strong>{{ deviceInfo.supportsStm32Staged ? t('支持', 'Yes') : t('需先更新头部', 'Requires ESP32 update') }}</strong>
        </span>
      </div>

      <p v-if="connectionError" class="jf-inline-err">{{ connectionError }}</p>
    </section>

    <!-- Step 3: Flash Options & Action -->
    <section class="jf-card">
      <div class="jf-card-head">
        <div class="jf-step-title">
          <span class="jf-step-num">3</span>
          <h3>{{ t('选择更新方式并开始烧录', 'Choose Update Mode & Flash') }}</h3>
        </div>
      </div>

      <div class="jf-mode-grid" role="radiogroup">
        <label :class="['jf-mode-option', { 'is-selected': flashMode === 'joby_and_stm32' }]">
          <input v-model="flashMode" type="radio" value="joby_and_stm32" :disabled="isBusy" />
          <div>
            <div class="jf-mode-title">
              {{ t('更新 JOBY 固件 + 底盘 STM32', 'Update JOBY Firmware + Chassis STM32') }}
              <span class="jf-badge">{{ t('推荐', 'Recommended') }}</span>
            </div>
            <p class="jf-mode-desc">
              {{
                t(
                  '一次写入头部海外版 JOBY 固件并预置底盘 STM32，重启后约 10 秒自动完成底盘同步。默认保留 Wi-Fi 与账号绑定。',
                  'Flashes Global JOBY head firmware and stages chassis STM32 in one pass, then auto-syncs the chassis (~10s) on reboot. Keeps Wi-Fi and account binding by default.',
                )
              }}
            </p>
          </div>
        </label>

        <label
          :class="[
            'jf-mode-option',
            {
              'is-selected': flashMode === 'stm32_only',
              'is-disabled': !stm32Compat.compatible,
            },
          ]"
        >
          <input
            v-model="flashMode"
            type="radio"
            value="stm32_only"
            :disabled="isBusy || !stm32Compat.compatible"
          />
          <div>
            <div class="jf-mode-title">{{ t('仅更新底盘 STM32（约 10 秒）', 'Update Chassis STM32 Only (~10s)') }}</div>
            <p class="jf-mode-desc">
              {{
                !stm32Compat.compatible
                  ? t(
                      `当前头部固件低于 v${minEspVersionForStm32} 或不支持暂存同步，请先选择左侧完整更新。`,
                      `Head firmware is below v${minEspVersionForStm32} or lacks staged sync support. Use the full update option instead.`,
                    )
                  : t(
                      `仅写入 58 KB 底盘签名包，不改动头部固件和用户配置（要求头部固件 ≥ v${minEspVersionForStm32}）。`,
                      `Writes only the 58 KB signed STM32 package without touching head firmware or user settings (requires head firmware ≥ v${minEspVersionForStm32}).`,
                    )
              }}
            </p>
          </div>
        </label>
      </div>

      <label v-if="flashMode === 'joby_and_stm32'" class="jf-reset-option">
        <input v-model="factoryReset" type="checkbox" :disabled="isBusy" />
        <span>
          {{
            t(
              '烧录完成后恢复出厂设置（会清除已保存的 Wi-Fi 与账号绑定，日常升级无需勾选）',
              'Factory reset after flashing (clears saved Wi-Fi and account binding; leave unchecked for normal updates)',
            )
          }}
        </span>
      </label>

      <div class="jf-action-bar">
        <button
          type="button"
          class="jf-btn-primary jf-btn-large"
          :disabled="!canStartFlash"
          @click="startFlashing"
        >
          {{ primaryActionLabel }}
        </button>
        <span v-if="connectionPhase !== 'connected' && flashPhase === 'idle'" class="jf-meta">
          {{ t('请先在第 2 步连接设备串口', 'Connect your robot in Step 2 first') }}
        </span>
      </div>

      <!-- Progress & Result -->
      <div v-if="flashPhase !== 'idle'" class="jf-progress-panel">
        <div class="jf-stage-pills">
          <span :class="['jf-stage', { 'is-active': activeStepIndex === 1, 'is-done': activeStepIndex > 1 }]">
            {{ t('1. 下载校验', '1. Download') }}
          </span>
          <span :class="['jf-stage', { 'is-active': activeStepIndex === 2, 'is-done': activeStepIndex > 2 }]">
            {{ t('2. 解析分段', '2. Unpack') }}
          </span>
          <span :class="['jf-stage', { 'is-active': activeStepIndex === 3, 'is-done': activeStepIndex > 3 }]">
            {{ t('3. 写入闪存', '3. Flash') }}
          </span>
          <span :class="['jf-stage', { 'is-active': activeStepIndex === 4, 'is-done': activeStepIndex > 4 }]">
            {{ t('4. 同步底盘', '4. STM32 Sync') }}
          </span>
        </div>

        <div class="jf-progress-head">
          <strong
            :class="{
              'is-ok': flashPhase === 'done',
              'is-warn': flashPhase === 'warning',
              'is-err': flashPhase === 'error',
            }"
          >
            {{ statusHeadline }}
          </strong>
          <span class="jf-pct">{{ progressPercent }}%</span>
        </div>

        <div class="jf-progress-track" role="progressbar" :aria-valuenow="progressPercent" aria-valuemin="0" aria-valuemax="100">
          <div
            class="jf-progress-fill"
            :class="{
              'is-ok': flashPhase === 'done',
              'is-warn': flashPhase === 'warning',
              'is-err': flashPhase === 'error',
            }"
            :style="{ width: `${progressPercent}%` }"
          />
        </div>

        <p v-if="statusDetail" class="jf-status-detail">{{ statusDetail }}</p>
      </div>

      <details v-if="logs.length" class="jf-logs">
        <summary>
          <span>{{ t('查看烧录日志', 'Flashing log') }} ({{ logs.length }})</span>
          <button type="button" class="jf-btn-ghost" @click.stop="copyLogs">
            {{ copiedLogs ? t('已复制', 'Copied') : t('复制日志', 'Copy log') }}
          </button>
        </summary>
        <pre class="jf-log-body">{{ logs.join('\n') }}</pre>
      </details>
    </section>
  </div>
</template>

<style scoped>
.joby-flasher {
  margin: 20px 0 28px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.jf-card {
  padding: 20px 22px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg-soft);
  transition: border-color 0.16s ease;
}

.jf-card.is-dragover {
  border-color: var(--vp-c-brand-1);
}

.jf-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.jf-step-title {
  display: flex;
  align-items: center;
  gap: 10px;
}

.jf-step-num {
  width: 24px;
  height: 24px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12.5px;
  font-weight: 600;
  background: var(--vp-button-brand-bg);
  color: var(--vp-button-brand-text);
  flex-shrink: 0;
}

.jf-card-head h3 {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
  color: var(--vp-c-text-1);
}

.jf-source-tabs {
  display: inline-flex;
  padding: 3px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 999px;
  background: var(--vp-c-bg-elv);
  gap: 3px;
}

.jf-tab {
  padding: 5px 14px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--vp-c-text-2);
  font: inherit;
  font-size: 13px;
  font-weight: 550;
  cursor: pointer;
}

.jf-tab.is-active {
  background: var(--vp-button-brand-bg);
  color: var(--vp-button-brand-text);
}

.jf-tab:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.jf-release-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.jf-toolbar-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.jf-pill {
  display: inline-flex;
  align-items: center;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 550;
  border: 1px solid var(--vp-c-divider);
}

.jf-pill-ok {
  color: #16a34a;
  border-color: rgba(22, 163, 74, 0.35);
  background: rgba(22, 163, 74, 0.08);
}

:global(.dark) .jf-pill-ok {
  color: #4ade80;
  border-color: rgba(74, 222, 128, 0.32);
  background: rgba(74, 222, 128, 0.1);
}

.jf-pill-muted {
  color: var(--vp-c-text-2);
  background: var(--vp-c-bg-elv);
}

.jf-release-grid,
.jf-local-grid,
.jf-mode-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.jf-release-box,
.jf-file-box {
  padding: 14px 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg-elv);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.jf-file-box {
  cursor: pointer;
}

.jf-file-box input[type='file'] {
  font-size: 12.5px;
  color: var(--vp-c-text-2);
}

.jf-release-label {
  font-size: 12px;
  color: var(--vp-c-text-2);
  font-weight: 550;
}

.jf-release-main {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.jf-release-main strong {
  font-size: 16px;
  color: var(--vp-c-text-1);
}

.jf-release-links {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 2px;
}

.jf-link {
  font-size: 12.5px;
  color: var(--vp-c-brand-1);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.jf-desc {
  margin: 0 0 14px;
  font-size: 13.5px;
  line-height: 1.65;
  color: var(--vp-c-text-2);
}

.jf-meta {
  font-size: 12.5px;
  color: var(--vp-c-text-2);
}

.jf-file-ok {
  font-size: 12.5px;
  font-weight: 550;
  color: #16a34a;
  word-break: break-all;
}

:global(.dark) .jf-file-ok {
  color: #4ade80;
}

.jf-connect-row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.jf-baud-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--vp-c-text-2);
}

.jf-baud-field select {
  padding: 6px 10px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 6px;
  background: var(--vp-c-bg-elv);
  color: var(--vp-c-text-1);
  font: inherit;
  font-size: 13px;
}

.jf-checkbox-inline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: var(--vp-c-text-2);
  cursor: pointer;
}

.jf-device-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.jf-info-chip {
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-elv);
  font-size: 12.5px;
  color: var(--vp-c-text-2);
}

.jf-info-chip strong {
  color: var(--vp-c-text-1);
}

.jf-mode-option {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 14px 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg-elv);
  cursor: pointer;
}

.jf-mode-option.is-selected {
  border-color: var(--vp-c-brand-1);
}

.jf-mode-option.is-disabled {
  opacity: 0.58;
  cursor: not-allowed;
}

.jf-mode-option input[type='radio'] {
  margin-top: 3px;
}

.jf-mode-title {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 14px;
  font-weight: 600;
  color: var(--vp-c-text-1);
}

.jf-badge {
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 550;
  background: var(--vp-button-brand-bg);
  color: var(--vp-button-brand-text);
}

.jf-mode-desc {
  margin: 6px 0 0;
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--vp-c-text-2);
}

.jf-reset-option {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 14px;
  font-size: 13px;
  color: var(--vp-c-text-2);
  cursor: pointer;
}

.jf-reset-option input {
  margin-top: 3px;
}

.jf-action-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 16px;
}

.jf-btn-primary,
.jf-btn-secondary,
.jf-btn-ghost {
  font: inherit;
  cursor: pointer;
  border-radius: 8px;
  font-weight: 550;
  transition: opacity 0.14s ease, border-color 0.14s ease;
}

.jf-btn-primary {
  padding: 9px 18px;
  border: 1px solid transparent;
  background: var(--vp-button-brand-bg);
  color: var(--vp-button-brand-text);
  font-size: 14px;
}

.jf-btn-large {
  padding: 11px 22px;
  font-size: 14.5px;
}

.jf-btn-secondary {
  padding: 8px 16px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-elv);
  color: var(--vp-c-text-1);
  font-size: 13.5px;
}

.jf-btn-ghost {
  padding: 4px 10px;
  border: 1px solid var(--vp-c-divider);
  background: transparent;
  color: var(--vp-c-text-2);
  font-size: 12.5px;
}

.jf-btn-primary:disabled,
.jf-btn-secondary:disabled,
.jf-btn-ghost:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.jf-banner {
  padding: 14px 16px;
  border-radius: 8px;
  border: 1px solid var(--vp-c-divider);
  font-size: 13.5px;
  line-height: 1.6;
}

.jf-banner p {
  margin: 4px 0 8px;
}

.jf-banner p:last-child {
  margin-bottom: 0;
}

.jf-banner-warn {
  border-color: rgba(217, 119, 6, 0.45);
  background: rgba(217, 119, 6, 0.08);
}

.jf-banner-info {
  margin-top: 12px;
  background: var(--vp-c-bg-elv);
}

.jf-inline-warn {
  margin: 8px 0 10px;
  font-size: 13px;
  color: #d97706;
}

:global(.dark) .jf-inline-warn {
  color: #fbbf24;
}

.jf-inline-err {
  margin: 10px 0 0;
  font-size: 13px;
  color: #dc2626;
}

:global(.dark) .jf-inline-err {
  color: #f87171;
}

.jf-progress-panel {
  margin-top: 18px;
  padding: 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg-elv);
}

.jf-stage-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.jf-stage {
  font-size: 12px;
  padding: 3px 9px;
  border-radius: 999px;
  border: 1px solid var(--vp-c-divider);
  color: var(--vp-c-text-2);
}

.jf-stage.is-active {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-text-1);
  font-weight: 600;
}

.jf-stage.is-done {
  border-color: rgba(22, 163, 74, 0.4);
  color: #16a34a;
}

:global(.dark) .jf-stage.is-done {
  color: #4ade80;
}

.jf-progress-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
  font-size: 14px;
}

.jf-progress-head .is-ok {
  color: #16a34a;
}

:global(.dark) .jf-progress-head .is-ok {
  color: #4ade80;
}

.jf-progress-head .is-warn {
  color: #d97706;
}

:global(.dark) .jf-progress-head .is-warn {
  color: #fbbf24;
}

.jf-progress-head .is-err {
  color: #dc2626;
}

:global(.dark) .jf-progress-head .is-err {
  color: #f87171;
}

.jf-pct {
  font-family: var(--vp-font-family-mono);
  font-size: 13px;
  color: var(--vp-c-text-2);
}

.jf-progress-track {
  width: 100%;
  height: 8px;
  border-radius: 999px;
  background: var(--vp-c-divider);
  overflow: hidden;
}

.jf-progress-fill {
  height: 100%;
  background: var(--vp-button-brand-bg);
  transition: width 0.2s ease;
}

.jf-progress-fill.is-ok {
  background: #16a34a;
}

.jf-progress-fill.is-warn {
  background: #d97706;
}

.jf-progress-fill.is-err {
  background: #dc2626;
}

.jf-status-detail {
  margin: 10px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--vp-c-text-2);
}

.jf-logs {
  margin-top: 14px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg-elv);
  padding: 10px 14px;
}

.jf-logs summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  cursor: pointer;
  font-size: 13px;
  color: var(--vp-c-text-2);
}

.jf-log-body {
  margin: 10px 0 0;
  padding: 10px 12px;
  max-height: 240px;
  overflow: auto;
  border-radius: 6px;
  background: var(--vp-c-bg);
  font-family: var(--vp-font-family-mono);
  font-size: 12px;
  line-height: 1.5;
  color: var(--vp-c-text-2);
  white-space: pre-wrap;
  word-break: break-word;
}

@media (max-width: 720px) {
  .jf-card {
    padding: 16px;
  }

  .jf-release-grid,
  .jf-local-grid,
  .jf-mode-grid {
    grid-template-columns: 1fr;
  }
}
</style>
