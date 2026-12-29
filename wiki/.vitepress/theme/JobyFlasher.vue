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
} from '../../joby-firmware.mjs';

const props = defineProps<{ english?: boolean }>();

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

const proxyBase =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_JOBY_FIRMWARE_PROXY) ||
  JOBY_PROXY_BASE;

// Browser support
const mounted = ref(false);
const webSerialSupported = ref(true);
const isSecureContextOk = ref(true);

// Release catalog (GitHub Global JOBY + STM32 only)
const releaseLoading = ref(false);
const releaseError = ref('');
const proxyAvailable = ref(true);
const jobyRelease = ref<ReleaseEntry | null>(null);
const stm32Release = ref<ReleaseEntry | null>(null);
const minEspVersionForStm32 = ref(DEFAULT_MIN_ESP_FOR_STM32);

// Flash options
const flashMode = ref<FlashMode>('joby_and_stm32');
const factoryReset = ref(false);
const baudrate = ref<number>(460800);

// Raw Web Serial handles kept outside Vue reactivity
let serialPort: any = null;
let espTransport: any = null;
let espLoader: any = null;
let connectionEpoch = 0;
// Temporarily track wrong (Himax) port references during selection so Chrome's "Paired" tag
// helps distinguish the two identical "USB Dual_Serial" entries, then forget() them once ESP32-S3 connects.
const rejectedHimaxPorts = new Set<any>();

const connectionPhase = ref<ConnectionPhase>('idle');
const connectionHint = ref('');
const connectionError = ref('');
const detectedChip = ref('');
const deviceInfo = ref<DeviceInfo | null>(null);
const hasRejectedHimax = ref(false);
const hasAuthorizedPort = ref(false);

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

function isWatcheCh342Port(port: any) {
  try {
    const info = port?.getInfo?.();
    if (!info) return false;
    return WATCHE_SERIAL_FILTERS.some(
      f => info.usbVendorId === f.usbVendorId && info.usbProductId === f.usbProductId,
    );
  } catch {
    return false;
  }
}

async function forgetPortQuietly(port: any) {
  if (!port || typeof port.forget !== 'function') return;
  try {
    await port.forget();
  } catch {
    // ignore browser versions or closed ports that decline forget()
  }
}

async function forgetNonEsp32AuthorizedPorts(keepPort: any) {
  const toForget = new Set<any>(rejectedHimaxPorts);
  try {
    const existing: any[] = (await (navigator as any).serial?.getPorts?.()) || [];
    for (const p of existing) {
      if (p !== keepPort && isWatcheCh342Port(p)) {
        toForget.add(p);
      }
    }
  } catch {
    // ignore
  }
  for (const p of toForget) {
    if (p && p !== keepPort) {
      await forgetPortQuietly(p);
    }
  }
  rejectedHimaxPorts.clear();
  hasRejectedHimax.value = false;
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

const firmwareReady = computed(() => {
  if (!proxyAvailable.value) return false;
  if (flashMode.value === 'stm32_only') return Boolean(stm32Release.value);
  return Boolean(jobyRelease.value && stm32Release.value);
});

const canStartFlash = computed(() => {
  if (!webSerialSupported.value || !isSecureContextOk.value) return false;
  if (connectionPhase.value !== 'connected' || !detectedChip.value) return false;
  if (isBusy.value) return false;
  if (!firmwareReady.value) return false;
  if (flashMode.value === 'stm32_only' && !stm32Compat.value.compatible) return false;
  return true;
});

const connectButtonLabel = computed(() => {
  if (connectionPhase.value === 'probing' || connectionPhase.value === 'connecting') {
    return connectionHint.value || t('正在识别 ESP32-S3…', 'Identifying ESP32-S3…');
  }
  if (hasRejectedHimax.value) {
    return t('改选另一个 USB Dual_Serial', 'Pick the Other USB Dual_Serial');
  }
  if (hasAuthorizedPort.value) {
    return t('自动连接 ESP32-S3', 'Auto-Connect ESP32-S3');
  }
  return t('连接机器人串口', 'Connect Robot USB');
});

const primaryActionLabel = computed(() => {
  if (flashPhase.value === 'downloading') return t('正在下载并校验固件…', 'Downloading & verifying…');
  if (flashPhase.value === 'parsing') return t('正在解析固件分段…', 'Unpacking segments…');
  if (flashPhase.value === 'flashing') return t('正在写入设备闪存…', 'Flashing ESP32-S3…');
  if (flashPhase.value === 'syncing') return t('正在同步底盘 STM32…', 'Syncing chassis STM32…');
  if (flashMode.value === 'stm32_only') {
    return t('开始更新底盘 STM32', 'Flash Chassis STM32 Only');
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

async function refreshAuthorizedPortFlag() {
  if (typeof navigator === 'undefined' || !('serial' in navigator)) return;
  try {
    const ports: any[] = (await (navigator as any).serial.getPorts()) || [];
    hasAuthorizedPort.value = ports.some(p => isWatcheCh342Port(p) && !rejectedHimaxPorts.has(p));
  } catch {
    hasAuthorizedPort.value = false;
  }
}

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
          `已获取最新海外版发布：JOBY ${selected.joby?.displayVersion ?? '未找到'}，底盘 STM32 ${selected.stm32?.displayVersion ?? '未找到'}`,
          `Loaded latest Global releases: JOBY ${selected.joby?.displayVersion ?? 'N/A'}, STM32 ${selected.stm32?.displayVersion ?? 'N/A'}`,
        ),
      );
    }
  } catch (err: any) {
    proxyAvailable.value = false;
    releaseError.value = t(
      `无法从 GitHub 读取最新固件列表（${err?.message || '网络异常'}），请检查网络后点「刷新版本」重试。`,
      `Failed to fetch latest GitHub releases (${err?.message || 'network error'}). Check your connection and click Refresh.`,
    );
  } finally {
    releaseLoading.value = false;
  }
}

async function probeWrsdOnce(port: any, timeoutMs = 800): Promise<DeviceInfo | null> {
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
      await sleep(150);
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

async function initializeEsp32OnPort(port: any, epoch: number): Promise<'connected' | 'not_esp32' | 'busy' | 'aborted' | 'error'> {
  serialPort = port;
  deviceInfo.value = null;
  detectedChip.value = '';

  // Phase 1: Fast WRSD/2 check (only ESP32-S3 speaks WRSD/2; Himax stays silent).
  connectionPhase.value = 'probing';
  connectionHint.value = t('正在识别 ESP32-S3 并读取当前版本…', 'Probing ESP32-S3 and reading version…');
  const probed = await probeWrsdOnce(port, 750);
  if (epoch !== connectionEpoch) return 'aborted';

  if (probed) {
    deviceInfo.value = probed;
    appendLog(
      t(
        `已识别 ESP32-S3：当前头部 ${probed.firmwareVersion ?? '未知'}，底盘 STM32 ${probed.stm32Version ?? '未知'}${probed.stm32Dirty ? '（待修复）' : ''}`,
        `Identified ESP32-S3: head ${probed.firmwareVersion ?? 'unknown'}, STM32 ${probed.stm32Version ?? 'unknown'}${probed.stm32Dirty ? ' (dirty)' : ''}`,
      ),
    );
    if (flashMode.value === 'stm32_only' && !checkStm32OnlyCompatibility(probed, minEspVersionForStm32.value).compatible) {
      flashMode.value = 'joby_and_stm32';
    }
  }

  // Phase 2: Handshake with ROM bootloader. Use fast 3-attempt probe when WRSD/2 didn't answer
  // so picking the Himax port fails in ~3 seconds instead of waiting 15+ seconds.
  connectionPhase.value = 'connecting';
  connectionHint.value = t('正在校验芯片型号（仅允许 ESP32-S3）…', 'Verifying chip (ESP32-S3 only)…');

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

    await loader.detectChip('default_reset', probed ? 7 : 3);
    if (epoch !== connectionEpoch) {
      await safeCloseTransport(transport);
      return 'aborted';
    }

    const chipName = String(loader.chip?.CHIP_NAME || '');
    if (chipName !== 'ESP32-S3') {
      await loader.after('hard_reset').catch(() => {});
      await safeCloseTransport(transport);
      return 'not_esp32';
    }

    // Complete remaining ESPLoader.main() initialization steps cleanly.
    if (!loader.secureDownloadMode) {
      await loader.chip.getChipDescription(loader);
      if (loader.chip.getChipRevision) {
        await loader.chip.getChipRevision(loader);
      }
      await loader.chip.getChipFeatures(loader);
      await loader.chip.getCrystalFreq(loader);
      await loader.chip.readMac(loader);
      if (typeof loader.chip.postConnect !== 'undefined') {
        await loader.chip.postConnect(loader);
      }
    }
    await loader.runStub();
    if (115200 !== baudrate.value) {
      await loader.changeBaud();
    }
    if (!loader.secureDownloadMode) {
      await loader.readFlashId();
    }

    if (epoch !== connectionEpoch) {
      await safeCloseTransport(transport);
      return 'aborted';
    }

    espLoader = loader;
    detectedChip.value = chipName;
    connectionPhase.value = 'connected';
    connectionHint.value = '';
    connectionError.value = '';
    appendLog(t(`ESP32-S3 串口已锁定（速率 ${baudrate.value} bps）。`, `Locked onto ESP32-S3 (${baudrate.value} bps).`));

    // Permanently forget any previously clicked Himax ports so future visits auto-connect directly to ESP32-S3.
    await forgetNonEsp32AuthorizedPorts(port);
    hasAuthorizedPort.value = true;

    transport.setDeviceLostCallback(() => {
      if (epoch === connectionEpoch) {
        connectionEpoch += 1;
        resetConnectionState();
        connectionError.value = t('USB 串口连接已断开，请重新插拔后点击连接。', 'USB serial connection was lost. Reconnect and try again.');
      }
    });
    return 'connected';
  } catch (err: any) {
    await safeCloseTransport(transport);
    if (epoch !== connectionEpoch) return 'aborted';
    const rawMsg = String(err?.message || err || '');
    appendLog(`Port probe result: ${rawMsg}`);
    if (/failed to open|busy|already open|access denied|NetworkError/i.test(rawMsg)) {
      return 'busy';
    }
    if (/timed out|timeout|Failed to connect|No serial data|Invalid head of packet|Unexpected/i.test(rawMsg)) {
      return 'not_esp32';
    }
    connectionError.value = rawMsg;
    return 'error';
  }
}

async function connectRobot(forcePicker = false) {
  if (!webSerialSupported.value || !isSecureContextOk.value || isBusy.value) return;
  connectionError.value = '';
  flashPhase.value = 'idle';
  statusHeadline.value = '';
  statusDetail.value = '';

  if (espTransport) {
    await disconnectPort(true);
  }

  const epoch = ++connectionEpoch;

  // Step A: Automatically scan previously authorized CH342 ports so returning users (or users
  // who already authorized the ESP32-S3 port) connect directly without any Chrome port popup!
  if (!forcePicker && !hasRejectedHimax.value) {
    try {
      const authorized: any[] = ((await (navigator as any).serial.getPorts()) || []).filter(
        (p: any) => isWatcheCh342Port(p) && !rejectedHimaxPorts.has(p),
      );
      if (authorized.length > 0) {
        appendLog(
          t(
            `检测到 ${authorized.length} 个已授权串口，正在自动识别 ESP32-S3…`,
            `Found ${authorized.length} authorized port(s); auto-detecting ESP32-S3…`,
          ),
        );
        // Prefer any port that responds to non-resetting WRSD/2 HELLO first.
        let ordered = authorized;
        if (authorized.length > 1) {
          connectionPhase.value = 'probing';
          connectionHint.value = t('正在自动筛选 ESP32-S3 串口…', 'Auto-identifying ESP32-S3 port…');
          const wrsdMatched: any[] = [];
          const others: any[] = [];
          for (const candidate of authorized) {
            const info = await probeWrsdOnce(candidate, 550);
            if (epoch !== connectionEpoch) return;
            if (info) wrsdMatched.push(candidate);
            else others.push(candidate);
          }
          ordered = [...wrsdMatched, ...others];
        }

        for (const candidate of ordered) {
          const outcome = await initializeEsp32OnPort(candidate, epoch);
          if (outcome === 'connected' || outcome === 'aborted') return;
          if (outcome === 'busy') {
            resetConnectionState();
            connectionError.value = t(
              '串口被占用。请先完全关闭 Watcher Desktop 或其他串口调试工具后再重试。',
              'Serial port is busy. Close Watcher Desktop or any serial monitor and try again.',
            );
            return;
          }
          if (outcome === 'not_esp32') {
            rejectedHimaxPorts.add(candidate);
          }
        }
        resetConnectionState();
      }
    } catch {
      resetConnectionState();
    }
  }

  // Step B: Open Chrome's Web Serial chooser filtered strictly to WatcheRobot's CH342 chip.
  let port: any;
  try {
    port = await (navigator as any).serial.requestPort({ filters: [...WATCHE_SERIAL_FILTERS] });
  } catch (err: any) {
    if (err?.name === 'NotFoundError') return;
    connectionError.value = t(
      `无法打开串口选择窗口：${err?.message || err}`,
      `Unable to open the serial port picker: ${err?.message || err}`,
    );
    return;
  }

  // Instant reject if the user accidentally clicked the same Himax port a second time!
  if (rejectedHimaxPorts.has(port)) {
    hasRejectedHimax.value = true;
    connectionError.value = t(
      '刚才点中的仍是 Himax 串口，已拦截。请再点上方按钮，在弹窗里改选另一个没有「已配对 / Paired」标记的 USB Dual_Serial。',
      'That is still the Himax port. Click the button above again and choose the other USB Dual_Serial entry (the one NOT labeled Paired).',
    );
    return;
  }

  const outcome = await initializeEsp32OnPort(port, epoch);
  if (outcome === 'connected' || outcome === 'aborted') return;

  resetConnectionState();
  if (outcome === 'busy') {
    connectionError.value = t(
      '串口打开失败或被占用。请先完全关闭 Watcher Desktop 或其他串口调试工具后再重试。',
      'Serial port could not be opened or is busy. Close Watcher Desktop or other serial monitors and try again.',
    );
  } else if (outcome === 'not_esp32') {
    rejectedHimaxPorts.add(port);
    hasRejectedHimax.value = true;
    connectionError.value = t(
      '检测到该端口是 Himax 串口（不是 ESP32-S3），已自动拦截。请点击上方「改选另一个 USB Dual_Serial」，在弹窗里选没有「已配对 / Paired」标记的那一项；连上 ESP32-S3 后网页会自动清除 Himax 记录，以后直连无需再选。',
      'That port is the Himax port (not ESP32-S3) and was rejected automatically. Click "Pick the Other USB Dual_Serial" above and select the entry without the "Paired" label—once ESP32-S3 connects, the Himax port is forgotten automatically.',
    );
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

async function downloadWithProgress(
  url: string,
  expectedSize: number,
  onProgress: (ratio: number) => void,
): Promise<Uint8Array> {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}`);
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
        `无法获取 ${release.assetName} 的校验文件（HTTP ${resp.status}）。`,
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

  const mode = flashMode.value;
  const willReset = mode === 'joby_and_stm32' && factoryReset.value;

  const confirmText = willReset
    ? t(
        '确认开始烧录并恢复出厂设置？这将清除机器人已保存的 Wi-Fi 与账号绑定信息，烧录期间请勿拔掉 USB 线。',
        'Start flashing and factory reset the device? Saved Wi-Fi credentials and account binding will be cleared. Do not unplug USB during flashing.',
      )
    : mode === 'stm32_only'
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
  statusHeadline.value = t('正在从 GitHub 下载固件包…', 'Downloading official firmware from GitHub…');
  statusDetail.value = '';

  try {
    const needJoby = mode === 'joby_and_stm32';
    const jobyMeta = jobyRelease.value;
    const stm32Meta = stm32Release.value;

    if (needJoby && !jobyMeta) throw new Error('Missing JOBY release metadata');
    if (!stm32Meta) throw new Error('Missing STM32 release metadata');

    let jobyPkg: any = null;
    if (needJoby && jobyMeta) {
      statusHeadline.value = t(
        `正在下载 JOBY 固件 ${jobyMeta.displayVersion}（${formatBytes(jobyMeta.assetSize)}）…`,
        `Downloading JOBY firmware ${jobyMeta.displayVersion} (${formatBytes(jobyMeta.assetSize)})…`,
      );
      appendLog(t(`开始下载 ${jobyMeta.assetName}…`, `Downloading ${jobyMeta.assetName}…`));
      const jobyZipBytes = await downloadWithProgress(jobyMeta.proxyDownloadUrl, jobyMeta.assetSize, r => {
        progressPercent.value = Math.max(1, Math.round(1 + r * 12));
      });
      await verifyAssetSha256(jobyMeta, jobyZipBytes);

      flashPhase.value = 'parsing';
      progressPercent.value = 15;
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

    flashPhase.value = 'downloading';
    statusHeadline.value = t(
      `正在下载底盘 STM32 固件 ${stm32Meta.displayVersion}…`,
      `Downloading chassis STM32 firmware ${stm32Meta.displayVersion}…`,
    );
    appendLog(t(`开始下载 ${stm32Meta.assetName}…`, `Downloading ${stm32Meta.assetName}…`));
    const stmotaBytes = await downloadWithProgress(stm32Meta.proxyDownloadUrl, stm32Meta.assetSize, r => {
      progressPercent.value = Math.max(progressPercent.value, Math.round(16 + r * 3));
    });
    await verifyAssetSha256(stm32Meta, stmotaBytes);

    if (epoch !== connectionEpoch) return;

    const plan = buildFlashPlan({
      mode,
      jobyPackage: jobyPkg,
      stmotaBytes,
      factoryReset: willReset,
    });

    flashPhase.value = 'flashing';
    progressPercent.value = 20;
    const writeEndPct = 84;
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

    espLoader = null;
    espTransport = null;
    detectedChip.value = '';
    connectionPhase.value = 'idle';

    flashPhase.value = 'syncing';
    const syncResult = await waitForStm32SyncAfterReboot(port, stm32Meta.version);
    serialPort = null;
    if (syncResult.info) {
      deviceInfo.value = syncResult.info;
    }

    if (syncResult.status === 'synced') {
      progressPercent.value = 100;
      flashPhase.value = 'done';
      statusHeadline.value = t('全部烧录与底盘同步已完成！', 'Flashing and chassis STM32 sync complete!');
      statusDetail.value = t(
        `当前头部固件：${syncResult.info?.firmwareVersion ?? jobyPkg?.metadata?.version ?? '最新'} · 底盘 STM32：${syncResult.info?.stm32Version ?? stm32Meta.displayVersion}`,
        `ESP32: ${syncResult.info?.firmwareVersion ?? jobyPkg?.metadata?.version ?? 'Latest'} · Chassis STM32: ${syncResult.info?.stm32Version ?? stm32Meta.displayVersion}`,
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
        'Reconnect USB and choose "Update JOBY Firmware + Chassis STM32" to upgrade both together.',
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
    if (flashPhase.value === 'syncing') return;
    connectionEpoch += 1;
    resetConnectionState();
  }
  void refreshAuthorizedPortFlag();
}

onMounted(() => {
  mounted.value = true;
  if (typeof window !== 'undefined') {
    isSecureContextOk.value = Boolean(window.isSecureContext);
    webSerialSupported.value = typeof navigator !== 'undefined' && 'serial' in navigator;
    (navigator as any).serial?.addEventListener?.('disconnect', onSerialDisconnect);
    void refreshAuthorizedPortFlag();
  }
  void loadReleases();
});

onBeforeUnmount(() => {
  if (typeof navigator !== 'undefined') {
    (navigator as any).serial?.removeEventListener?.('disconnect', onSerialDisconnect);
  }
  for (const wrongPort of rejectedHimaxPorts) {
    void forgetPortQuietly(wrongPort);
  }
  rejectedHimaxPorts.clear();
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

    <!-- Step 1: Online Official Firmware (GitHub Global) -->
    <section class="jf-card">
      <div class="jf-card-head">
        <div class="jf-step-title">
          <span class="jf-step-num">1</span>
          <h3>{{ t('最新官方固件（GitHub 海外版）', 'Latest Official Firmware (GitHub Global)') }}</h3>
        </div>
        <div class="jf-toolbar-actions">
          <a :href="JOBY_RELEASES_PAGE_URL" target="_blank" rel="noopener noreferrer" class="jf-link">
            {{ t('查看 GitHub 发布页', 'GitHub Releases') }}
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
            <a :href="jobyRelease.htmlUrl" target="_blank" rel="noopener noreferrer" class="jf-link">
              {{ jobyRelease.tag }}
            </a>
          </div>
          <div v-else class="jf-meta">
            {{ releaseLoading ? t('正在获取最新版本…', 'Loading latest version…') : t('暂未获取到版本信息', 'Version unavailable') }}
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
            <a :href="stm32Release.htmlUrl" target="_blank" rel="noopener noreferrer" class="jf-link">
              {{ stm32Release.tag }}
            </a>
          </div>
          <div v-else class="jf-meta">
            {{ releaseLoading ? t('正在获取最新版本…', 'Loading latest version…') : t('暂未获取到版本信息', 'Version unavailable') }}
          </div>
        </div>
      </div>

      <div v-if="!releaseLoading && !proxyAvailable" class="jf-banner jf-banner-warn" style="margin-top: 12px">
        <strong>{{ t('当前站点尚未启用 GitHub 同源下载转发', 'Same-origin GitHub firmware proxy is not enabled on this host yet') }}</strong>
        <p>
          {{
            t(
              '浏览器安全策略禁止网页直接跨域拉取 GitHub 固件文件。请联系站点运维在服务器 Nginx 中启用同源转发规则后再进行一键在线烧录。',
              'Browser CORS policy blocks direct cross-origin downloads of GitHub release binaries. Enable the read-only Nginx proxy rule on the host to activate one-click flashing.',
            )
          }}
        </p>
      </div>
    </section>

    <!-- Step 2: Connect ESP32-S3 USB Serial -->
    <section class="jf-card">
      <div class="jf-card-head">
        <div class="jf-step-title">
          <span class="jf-step-num">2</span>
          <h3>{{ t('连接机器人 ESP32-S3 串口', 'Connect Robot ESP32-S3 Port') }}</h3>
        </div>
        <span
          class="jf-pill"
          :class="connectionPhase === 'connected' ? 'jf-pill-ok' : 'jf-pill-muted'"
        >
          {{
            connectionPhase === 'connected'
              ? t(`已锁定 · ${detectedChip}`, `Locked · ${detectedChip}`)
              : connectionPhase === 'probing' || connectionPhase === 'connecting'
                ? t('正在识别…', 'Identifying…')
                : t('未连接', 'Not connected')
          }}
        </span>
      </div>

      <p class="jf-desc">
        {{
          t(
            '用 USB-C 数据线直连机器人头部并关闭 Watcher Desktop。弹窗里如果显示了多个串口，一般优先选择带「SERIAL-B」或 COM 端口号最小的那个；如果两个都只显示「USB Dual_Serial」，先任选一个即可，选到 Himax 会自动拦截并提醒改选另一个，连上 ESP32-S3 后会自动记住并清除 Himax 记录。',
            'Connect the robot head via USB-C and close Watcher Desktop. When multiple serial ports appear in the browser popup, usually pick the one labeled "SERIAL-B" or with the lowest COM port number. If both only show "USB Dual_Serial", pick either one—Himax is rejected automatically so you can choose the other, and once ESP32-S3 connects it is remembered for future visits.',
          )
        }}
      </p>

      <div class="jf-connect-row">
        <button
          v-if="connectionPhase !== 'connected'"
          type="button"
          class="jf-btn-primary"
          :disabled="!webSerialSupported || !isSecureContextOk || isBusy"
          @click="connectRobot(false)"
        >
          {{ connectButtonLabel }}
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

        <button
          v-if="connectionPhase !== 'connected' && hasAuthorizedPort && !hasRejectedHimax"
          type="button"
          class="jf-btn-ghost"
          :disabled="!webSerialSupported || !isSecureContextOk || isBusy"
          @click="connectRobot(true)"
        >
          {{ t('重新选择串口', 'Choose another port') }}
        </button>

        <label class="jf-baud-field">
          <span>{{ t('烧录速率', 'Baud rate') }}</span>
          <select v-model.number="baudrate" :disabled="connectionPhase === 'connected' || isBusy">
            <option :value="460800">460800 ({{ t('推荐', 'Recommended') }})</option>
            <option :value="921600">921600 ({{ t('高速', 'Fast') }})</option>
            <option :value="115200">115200 ({{ t('兼容模式', 'Compatibility') }})</option>
          </select>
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
          {{ t('请先在第 2 步连接 ESP32-S3 串口', 'Connect the ESP32-S3 port in Step 2 first') }}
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
.jf-mode-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.jf-release-box {
  padding: 14px 16px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg-elv);
  display: flex;
  flex-direction: column;
  gap: 6px;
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
  margin: 4px 0 0;
}

.jf-banner-warn {
  border-color: rgba(217, 119, 6, 0.45);
  background: rgba(217, 119, 6, 0.08);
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
  .jf-mode-grid {
    grid-template-columns: 1fr;
  }
}
</style>
