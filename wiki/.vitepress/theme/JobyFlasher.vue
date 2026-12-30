<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import {
  ESP_APP_DESC_READ_SIZE,
  JOBY_PROXY_BASE,
  JOBY_RELEASES_API_URL,
  JOBY_RELEASES_PAGE_URL,
  OTA_0_OFFSET,
  OTA_1_OFFSET,
  PARTITION_TABLE_OFFSET,
  PARTITION_TABLE_READ_SIZE,
  WATCHE_SERIAL_FILTERS,
  buildFlashPlan,
  classifyDeviceAcrossSlots,
  createBootSyncTracker,
  decidePortConnectAction,
  extractAppSlotOffsets,
  formatBytes,
  handleUsbDisconnectState,
  md5Hex,
  parseEspAppDesc,
  parseJobyFirmwareZip,
  selectLatestJobyAndStm32Releases,
  verifyReleaseAssetIntegrity,
} from '../../joby-firmware.mjs';

const props = defineProps<{ english?: boolean }>();

type ConnectionPhase = 'idle' | 'connecting' | 'connected' | 'disconnecting';
type FlashPhase = 'idle' | 'downloading' | 'parsing' | 'flashing' | 'syncing' | 'done' | 'warning' | 'error';
type DeviceEdition = 'unknown' | 'joby' | 'non_joby';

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
}

interface DetectedDeviceState {
  chip: string;
  edition: DeviceEdition;
  version: string | null;
  projectName: string | null;
  confirmedUnknown: boolean;
}

interface PostBootDeviceInfo {
  firmwareVersion: string | null;
  stm32Version: string | null;
  stm32Dirty: boolean;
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

// Flash options
const factoryReset = ref(false);
const baudrate = ref<number>(460800);

// Raw Web Serial handles kept outside Vue reactivity
let serialPort: any = null;
let espTransport: any = null;
let espLoader: any = null;
let connectionEpoch = 0;
let activeFlashAbortController: AbortController | null = null;
let activeBootSyncReader: any = null;
// Only track ports explicitly proven to be Himax / non-ESP32 during THIS session;
// never revoke unrelated authorized CH342 devices.
const rejectedHimaxPorts = new Set<any>();

const connectionPhase = ref<ConnectionPhase>('idle');
const connectRequesting = ref(false);
const connectionHint = ref('');
const connectionError = ref('');
const detectedDevice = ref<DetectedDeviceState>({
  chip: '',
  edition: 'unknown',
  version: null,
  projectName: null,
  confirmedUnknown: false,
});
const postBootInfo = ref<PostBootDeviceInfo | null>(null);
const hasRejectedHimax = ref(false);
const authorizedCh342Count = ref(0);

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

// Strictly forget ONLY ports explicitly confirmed as Himax / non-ESP32 during this session.
async function forgetRejectedHimaxPorts(keepPort?: any) {
  for (const wrongPort of rejectedHimaxPorts) {
    if (wrongPort && wrongPort !== keepPort) {
      await forgetPortQuietly(wrongPort);
    }
  }
  rejectedHimaxPorts.clear();
  hasRejectedHimax.value = false;
}

const isBusy = computed(
  () =>
    connectRequesting.value ||
    connectionPhase.value === 'connecting' ||
    connectionPhase.value === 'disconnecting' ||
    flashPhase.value === 'downloading' ||
    flashPhase.value === 'parsing' ||
    flashPhase.value === 'flashing' ||
    flashPhase.value === 'syncing',
);

const releaseHasMandatoryChecksums = computed(() =>
  Boolean(jobyRelease.value?.sha256ProxyUrl && stm32Release.value?.sha256ProxyUrl),
);

const firmwareReady = computed(() => {
  if (!proxyAvailable.value) return false;
  return Boolean(jobyRelease.value && stm32Release.value && releaseHasMandatoryChecksums.value);
});

const editionAllowedToFlash = computed(() => {
  if (detectedDevice.value.edition === 'joby') return true;
  if (detectedDevice.value.edition === 'non_joby') return false;
  return detectedDevice.value.confirmedUnknown;
});

const canStartFlash = computed(() => {
  if (!webSerialSupported.value || !isSecureContextOk.value) return false;
  if (releaseLoading.value) return false;
  if (connectionPhase.value !== 'connected' || !detectedDevice.value.chip) return false;
  if (!editionAllowedToFlash.value) return false;
  if (isBusy.value) return false;
  if (!firmwareReady.value) return false;
  return true;
});

const connectButtonLabel = computed(() => {
  if (connectionPhase.value === 'connecting') {
    return connectionHint.value || t('正在识别 ESP32-S3…', 'Identifying ESP32-S3…');
  }
  if (hasRejectedHimax.value) {
    return t('改选另一个串口', 'Pick the Other Port');
  }
  if (authorizedCh342Count.value === 1) {
    return t('自动连接 ESP32-S3', 'Auto-Connect ESP32-S3');
  }
  return t('选择机器人串口', 'Select Robot USB Port');
});

const primaryActionLabel = computed(() => {
  if (flashPhase.value === 'downloading') return t('正在下载并校验固件…', 'Downloading & verifying…');
  if (flashPhase.value === 'parsing') return t('正在解析固件分段…', 'Unpacking segments…');
  if (flashPhase.value === 'flashing') return t('正在写入设备闪存…', 'Flashing ESP32-S3…');
  if (flashPhase.value === 'syncing') return t('正在确认开机与底盘同步…', 'Verifying boot & STM32 sync…');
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

async function refreshAuthorizedPortCount() {
  if (typeof navigator === 'undefined' || !('serial' in navigator)) return;
  try {
    const ports: any[] = (await (navigator as any).serial.getPorts()) || [];
    authorizedCh342Count.value = ports.filter(p => isWatcheCh342Port(p) && !rejectedHimaxPorts.has(p)).length;
  } catch {
    authorizedCh342Count.value = 0;
  }
}

// Timeout-bounded fetch compatible with all Web Serial browsers (Chrome/Edge 89+).
async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 15_000): Promise<Response> {
  const controller = new AbortController();
  const outerSignal = init.signal;
  const onOuterAbort = () => controller.abort(outerSignal?.reason);
  if (outerSignal) {
    if (outerSignal.aborted) {
      controller.abort(outerSignal.reason);
    } else {
      outerSignal.addEventListener('abort', onOuterAbort, { once: true });
    }
  }
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err: any) {
    if (timedOut) {
      throw new Error(t(`请求超时（超过 ${Math.round(timeoutMs / 1000)} 秒）`, `Request timed out after ${Math.round(timeoutMs / 1000)}s`));
    }
    throw err;
  } finally {
    clearTimeout(timer);
    outerSignal?.removeEventListener('abort', onOuterAbort);
  }
}

async function loadReleases() {
  releaseLoading.value = true;
  releaseError.value = '';
  const hadLoadedReleases = Boolean(jobyRelease.value && stm32Release.value);
  try {
    let payload: any = null;
    let viaProxy = false;

    try {
      const resp = await fetchWithTimeout(
        `${proxyBase}/releases`,
        { headers: { Accept: 'application/json' } },
        15_000,
      );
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
      const directResp = await fetchWithTimeout(
        JOBY_RELEASES_API_URL,
        { headers: { Accept: 'application/vnd.github+json' } },
        15_000,
      );
      if (!directResp.ok) {
        throw new Error(`HTTP ${directResp.status}`);
      }
      payload = await directResp.json();
    }

    const selected = selectLatestJobyAndStm32Releases(payload, proxyBase);
    jobyRelease.value = selected.joby as ReleaseEntry | null;
    stm32Release.value = selected.stm32 as ReleaseEntry | null;
    proxyAvailable.value = viaProxy;

    if (!selected.joby || !selected.stm32) {
      releaseError.value = t(
        '未在 GitHub 发布页找到完整的海外版 JOBY 与底盘 STM32 固件。',
        'Incomplete Global JOBY or STM32 release assets on GitHub.',
      );
    } else if (!selected.joby.sha256ProxyUrl || !selected.stm32.sha256ProxyUrl) {
      releaseError.value = t(
        '最新 GitHub 发布缺少必需的 SHA256SUMS.txt 校验文件，已禁止烧录以确保安全。',
        'Latest GitHub release is missing mandatory SHA256SUMS.txt checksum files; flashing is blocked for safety.',
      );
    } else {
      appendLog(
        t(
          `已获取最新海外版发布：JOBY ${selected.joby.displayVersion}，底盘 STM32 ${selected.stm32.displayVersion}`,
          `Loaded latest Global releases: JOBY ${selected.joby.displayVersion}, STM32 ${selected.stm32.displayVersion}`,
        ),
      );
    }
  } catch (err: any) {
    // Do not clobber working proxy state when a manual refresh hits a transient network error.
    if (!hadLoadedReleases) {
      proxyAvailable.value = false;
    }
    releaseError.value = t(
      `无法从 GitHub 读取最新固件列表（${err?.message || '网络异常'}），请检查网络后点「刷新版本」重试。`,
      `Failed to fetch latest GitHub releases (${err?.message || 'network error'}). Check your connection and click Refresh.`,
    );
  } finally {
    releaseLoading.value = false;
  }
}

// Work around esptool-js@0.7.0 HardReset bug:
// 1) Transport.setSignals(false, false) leaves _DTR_state=true after ClassicReset,
// 2) HardReset.reset() never pulses RTS=true before RTS=false, leaving ESP32-S3 stuck in download mode.
async function hardResetPort(port: any, transport?: any) {
  if (!port || typeof port.setSignals !== 'function') return;
  if (transport) {
    transport._DTR_state = false;
  }
  await port.setSignals({ dataTerminalReady: false, requestToSend: true });
  await sleep(120);
  await port.setSignals({ dataTerminalReady: false, requestToSend: false });
  await sleep(80);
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

async function abortIfStale(epoch: number, port: any, transport: any) {
  if (epoch === connectionEpoch) return false;
  await hardResetPort(port, transport).catch(() => {});
  await safeCloseTransport(transport);
  return true;
}

function resetDetectedDevice() {
  detectedDevice.value = {
    chip: '',
    edition: 'unknown',
    version: null,
    projectName: null,
    confirmedUnknown: false,
  };
}

function resetConnectionState() {
  espLoader = null;
  espTransport = null;
  serialPort = null;
  resetDetectedDevice();
  postBootInfo.value = null;
  connectionPhase.value = 'idle';
  connectionHint.value = '';
}

function handlePortLost(reasonMessage: string) {
  const next = handleUsbDisconnectState({
    connectionPhase: connectionPhase.value,
    flashPhase: flashPhase.value,
  });
  if (next.ignore) return;

  const prevTransport = espTransport;
  connectionEpoch += 1;
  if (activeFlashAbortController) {
    activeFlashAbortController.abort();
    activeFlashAbortController = null;
  }
  resetConnectionState();

  // Promptly close the lost transport so any in-flight writeFlash() fails fast instead of retrying.
  if (prevTransport) {
    void safeCloseTransport(prevTransport);
  }

  if (next.shouldAbortTask) {
    flashPhase.value = 'error';
    statusHeadline.value = t('USB 连接已断开，已中止当前操作', 'USB disconnected; operation aborted');
    statusDetail.value = reasonMessage;
    appendLog(`USB disconnected during flash/download: ${reasonMessage}`);
  } else {
    connectionError.value = reasonMessage;
  }
  void refreshAuthorizedPortCount();
}

// Inspect on-flash partition table and ALL app slots so a stale JOBY slot cannot mask an active non-JOBY slot.
// Bounds each readFlash to 5s (esptool-js defaults to 100s) and downgrades to unknown if any slot read fails.
async function inspectConnectedDeviceEdition(loader: any, transport: any) {
  if (!loader || !loader.IS_STUB || loader.secureDownloadMode) {
    return { edition: 'unknown' as DeviceEdition, version: null, projectName: null };
  }

  const prevReadTimeout = loader.FLASH_READ_TIMEOUT;
  loader.FLASH_READ_TIMEOUT = 5000;
  let hadReadError = false;
  let slotOffsets: number[] = [];
  const foundDescs: any[] = [];

  try {
    try {
      const ptBytes = await loader.readFlash(PARTITION_TABLE_OFFSET, PARTITION_TABLE_READ_SIZE);
      await transport.drainInput(30, 150).catch(() => {});
      slotOffsets = extractAppSlotOffsets(ptBytes).slice(0, 4);
    } catch {
      hadReadError = true;
      await transport.drainInput(30, 150).catch(() => {});
    }
    if (slotOffsets.length === 0) {
      slotOffsets = [OTA_0_OFFSET, OTA_1_OFFSET];
    }

    for (const offset of slotOffsets) {
      try {
        const chunk = await loader.readFlash(offset, ESP_APP_DESC_READ_SIZE);
        await transport.drainInput(30, 150).catch(() => {});
        const desc = parseEspAppDesc(chunk);
        if (desc) foundDescs.push(desc);
      } catch {
        hadReadError = true;
        await transport.drainInput(30, 150).catch(() => {});
      }
    }
  } finally {
    loader.FLASH_READ_TIMEOUT = prevReadTimeout;
  }

  if (hadReadError) {
    appendLog(
      t(
        '部分闪存槽位回读超时，已要求确认实体机型以确保安全。',
        'One or more flash slots could not be read within timeout; explicit edition confirmation will be required.',
      ),
    );
  }

  return classifyDeviceAcrossSlots(foundDescs, { incompleteRead: hadReadError }) as {
    edition: DeviceEdition;
    version: string | null;
    projectName: string | null;
  };
}

async function initializeEsp32OnPort(
  port: any,
  epoch: number,
): Promise<'connected' | 'not_esp32' | 'busy' | 'aborted' | 'error'> {
  serialPort = port;
  postBootInfo.value = null;
  resetDetectedDevice();

  connectionPhase.value = 'connecting';
  connectionHint.value = t('正在校验芯片与机型（ESP32-S3 / JOBY）…', 'Verifying ESP32-S3 & JOBY edition…');

  let transport: any = null;
  let esp32Confirmed = false;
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
          if (epoch === connectionEpoch && line && line.trim()) appendLog(line.trim());
        },
        write() {},
      },
    });

    await loader.detectChip('default_reset', 3);
    if (await abortIfStale(epoch, port, transport)) return 'aborted';

    const chipName = String(loader.chip?.CHIP_NAME || '');
    if (chipName !== 'ESP32-S3') {
      await hardResetPort(port, transport).catch(() => {});
      await safeCloseTransport(transport);
      return 'not_esp32';
    }
    esp32Confirmed = true;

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

    if (await abortIfStale(epoch, port, transport)) return 'aborted';

    connectionHint.value = t('正在识别设备当前固件机型…', 'Reading installed firmware edition…');
    const editionCheck = await inspectConnectedDeviceEdition(loader, transport);
    if (await abortIfStale(epoch, port, transport)) return 'aborted';

    espLoader = loader;
    detectedDevice.value = {
      chip: chipName,
      edition: editionCheck.edition,
      version: editionCheck.version,
      projectName: editionCheck.projectName,
      confirmedUnknown: false,
    };
    connectionPhase.value = 'connected';
    connectionHint.value = '';
    connectionError.value = '';

    if (editionCheck.edition === 'joby') {
      appendLog(
        t(
          `ESP32-S3 已连接并确认海外版 JOBY 机型（当前固件：${editionCheck.version}，速率 ${baudrate.value} bps）。`,
          `ESP32-S3 connected & confirmed Global JOBY edition (installed: ${editionCheck.version}, ${baudrate.value} bps).`,
        ),
      );
    } else if (editionCheck.edition === 'non_joby') {
      appendLog(
        t(
          `警告：检测到非海外版 JOBY 固件（${editionCheck.projectName ?? 'WatcheRobot'} ${editionCheck.version ?? ''}），已禁止烧录。`,
          `Blocked: detected non-Global-JOBY firmware (${editionCheck.projectName ?? 'WatcheRobot'} ${editionCheck.version ?? ''}).`,
        ),
      );
    } else {
      appendLog(
        t(
          'ESP32-S3 已连接，但未从闪存识别到固件版本标识；需用户手动确认机型为海外版 JOBY 后方可烧录。',
          'ESP32-S3 connected, but installed edition could not be identified from flash; explicit user confirmation is required before flashing.',
        ),
      );
    }

    await forgetRejectedHimaxPorts(port);
    await refreshAuthorizedPortCount();

    transport.setDeviceLostCallback(() => {
      if (epoch === connectionEpoch) {
        handlePortLost(
          t('USB 串口连接已断开，请重新插稳数据线并重新连接设备。', 'USB serial connection was lost. Reconnect the cable and try again.'),
        );
      }
    });
    return 'connected';
  } catch (err: any) {
    if (esp32Confirmed) {
      // Chip was already proven to be ESP32-S3: reboot it out of bootloader/stub before closing
      // and NEVER blacklist it as Himax if runStub / changeBaud / readFlashId timed out.
      await hardResetPort(port, transport).catch(() => {});
    }
    await safeCloseTransport(transport);
    if (epoch !== connectionEpoch) return 'aborted';
    const rawMsg = String(err?.message || err || '');
    appendLog(`Port probe result: ${rawMsg}`);
    if (/failed to open|busy|already open|access denied|NetworkError/i.test(rawMsg)) {
      return 'busy';
    }
    if (esp32Confirmed) {
      connectionError.value = t(
        `已识别到 ESP32-S3，但加载烧录程序或切换速率（${baudrate.value} bps）失败（${rawMsg}）。可切换为 115200 兼容模式或重新插稳数据线后再重试。`,
        `ESP32-S3 was detected, but stub/baud initialization (${baudrate.value} bps) failed (${rawMsg}). Switch to 115200 compatibility mode or reseat USB-C and retry.`,
      );
      return 'error';
    }
    if (/timed out|timeout|Failed to connect|No serial data|Invalid head of packet|Unexpected/i.test(rawMsg)) {
      return 'not_esp32';
    }
    connectionError.value = rawMsg;
    return 'error';
  }
}

async function connectRobot(forcePicker = false) {
  if (!webSerialSupported.value || !isSecureContextOk.value || isBusy.value || connectRequesting.value) return;
  connectRequesting.value = true;
  connectionError.value = '';
  flashPhase.value = 'idle';
  statusHeadline.value = '';
  statusDetail.value = '';

  try {
    if (espTransport) {
      await disconnectPort(true);
    }

    const epoch = ++connectionEpoch;

    if (!hasRejectedHimax.value) {
      try {
        const allAuthorized: any[] = ((await (navigator as any).serial.getPorts()) || []).filter(isWatcheCh342Port);
        const decision = decidePortConnectAction({
          authorizedPorts: allAuthorized,
          rejectedPorts: rejectedHimaxPorts,
          forcePicker,
        });
        if (decision.action === 'auto_connect' && decision.port) {
          appendLog(t('检测到唯一已授权串口，正在自动连接 ESP32-S3…', 'Found single authorized port; auto-connecting ESP32-S3…'));
          const outcome = await initializeEsp32OnPort(decision.port, epoch);
          if (outcome === 'connected' || outcome === 'aborted') return;
          resetConnectionState();
          if (outcome === 'busy') {
            connectionError.value = t(
              '串口被占用。请先完全关闭 Watcher Desktop 或其他串口调试工具后再重试。',
              'Serial port is busy. Close Watcher Desktop or any serial monitor and try again.',
            );
            return;
          }
          if (outcome === 'error') {
            return;
          }
          if (outcome === 'not_esp32') {
            // Immediately forget a stale previously-authorized Himax port before prompting again.
            await forgetPortQuietly(decision.port);
            await refreshAuthorizedPortCount();
          }
        } else if (decision.reason === 'multiple_ports') {
          appendLog(
            t(
              `检测到 ${decision.eligibleCount} 个已授权串口，为避免刷错设备请从弹窗中手动选择目标机器人。`,
              `Found ${decision.eligibleCount} authorized ports; please choose the target robot explicitly in the picker.`,
            ),
          );
        }
      } catch {
        resetConnectionState();
      }
    }

    let port: any;
    try {
      port = await (navigator as any).serial.requestPort({ filters: [...WATCHE_SERIAL_FILTERS] });
    } catch (err: any) {
      if (err?.name === 'NotFoundError') {
        // User cancelled picker: do not leave rejected Himax ports authorized.
        await forgetRejectedHimaxPorts();
        await refreshAuthorizedPortCount();
        return;
      }
      connectionError.value = t(
        `无法打开串口选择窗口：${err?.message || err}`,
        `Unable to open the serial port picker: ${err?.message || err}`,
      );
      return;
    }

    if (rejectedHimaxPorts.has(port)) {
      hasRejectedHimax.value = true;
      connectionError.value = t(
        '刚才点中的仍是 Himax 串口，已拦截。请再点上方按钮，在弹窗里改选另一个串口（优先 SERIAL-B / CH342 B，或未标记「已配对 / Paired」的那一项）。',
        'That is still the Himax port. Click the button above again and choose the other port (SERIAL-B / CH342 B, or the entry not labeled Paired).',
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
        '检测到该端口不是 ESP32-S3（通常为 Himax 串口），已自动拦截。请点击上方「改选另一个串口」并选择另一项；连上 ESP32-S3 或取消选择时会自动清理本次误选的 Himax 授权。',
        'That port is not ESP32-S3 (likely the Himax port) and was rejected automatically. Click "Pick the Other Port" above and select the other entry; the rejected Himax port is forgotten once ESP32-S3 connects or selection is cancelled.',
      );
    }
  } finally {
    connectRequesting.value = false;
  }
}

async function disconnectPort(silent = false, skipReset = false) {
  if (!espTransport && !serialPort) {
    resetConnectionState();
    return;
  }
  const epoch = ++connectionEpoch;
  const transport = espTransport;
  if (!silent) {
    connectionPhase.value = 'disconnecting';
    connectionHint.value = t('正在重启设备并断开串口…', 'Resetting device and disconnecting…');
  }
  try {
    if (!skipReset && transport?.device) {
      await hardResetPort(transport.device, transport).catch(() => {});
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
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const controller = new AbortController();
  const onOuterAbort = () => controller.abort(signal?.reason);
  if (signal) {
    if (signal.aborted) {
      controller.abort(signal.reason);
    } else {
      signal.addEventListener('abort', onOuterAbort, { once: true });
    }
  }

  let timedOutReason = '';
  const headerTimer = setTimeout(() => {
    timedOutReason = t('连接下载服务器超时（20 秒无响应）', 'Download server timed out (no response in 20s)');
    controller.abort();
  }, 20_000);

  let reader: any = null;
  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  const armIdleTimer = () => {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      timedOutReason = t('固件下载中断或长时间无数据（30 秒无进度）', 'Firmware download stalled (no data received for 30s)');
      controller.abort();
      reader?.cancel?.().catch(() => {});
    }, 30_000);
  };

  try {
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(headerTimer);
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    const contentLength = Number(resp.headers.get('content-length') || expectedSize || 0);
    if (!resp.body || typeof resp.body.getReader !== 'function') {
      armIdleTimer();
      const buf = new Uint8Array(await resp.arrayBuffer());
      onProgress(1);
      return buf;
    }
    reader = resp.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    while (true) {
      armIdleTimer();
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
  } catch (err: any) {
    if (timedOutReason) {
      throw new Error(timedOutReason);
    }
    throw err;
  } finally {
    clearTimeout(headerTimer);
    if (idleTimer) clearTimeout(idleTimer);
    signal?.removeEventListener('abort', onOuterAbort);
  }
}

async function verifyAssetSha256(release: ReleaseEntry, bytes: Uint8Array, signal?: AbortSignal) {
  if (!release.sha256ProxyUrl) {
    throw new Error(
      t(
        `发布包缺少必需的 SHA256SUMS.txt（${release.assetName}），已停止烧录。`,
        `Release is missing mandatory SHA256SUMS.txt for ${release.assetName}; aborting flash.`,
      ),
    );
  }
  const resp = await fetchWithTimeout(release.sha256ProxyUrl, { signal }, 15_000);
  if (!resp.ok) {
    throw new Error(
      t(
        `无法获取 ${release.assetName} 的 SHA256SUMS.txt 校验文件（HTTP ${resp.status}），已停止烧录。`,
        `Failed to fetch SHA256SUMS.txt for ${release.assetName} (HTTP ${resp.status}); aborting flash.`,
      ),
    );
  }
  const sha256SumsText = await resp.text();
  await verifyReleaseAssetIntegrity({ assetName: release.assetName, sha256SumsText, bytes });
  appendLog(t(`SHA-256 整包校验通过：${release.assetName}`, `SHA-256 verified: ${release.assetName}`));
}

// Opens port ONCE at 115200 baud (with bounded settle + retry for Windows CH342 / macOS reopen races)
// while ESP32-S3 is still idle in RAM stub, executes ONE single clean hard reset, and monitors boot +
// STM32 sync continuously with dynamic deadline extension during active STM32 sync.
async function waitForBootAndStm32Sync(
  port: any,
  epoch: number,
  { expectedEspVersion, expectedStm32Version }: { expectedEspVersion: string; expectedStm32Version: string },
) {
  const tracker = createBootSyncTracker({ expectedEspVersion, expectedStm32Version });
  const initialDeadlineMs = 35_000;
  const maxDeadlineMs = 75_000;
  const activeSyncExtensionMs = 25_000;

  statusHeadline.value = t('闪存写入已校验，正在重启并等待底盘 STM32 同步…', 'Flash write verified; rebooting & verifying chassis STM32 sync…');
  statusDetail.value = t('请保持 USB 与底座连接，不要在同步确认前断电。', 'Keep USB and base connected—do not power off before sync is confirmed.');
  progressPercent.value = 86;

  let opened = false;
  let resetSent = false;
  let reader: any = null;

  try {
    // Allow OS USB-serial driver (especially Windows CH342) to settle after closing the 460800 transport.
    await sleep(120);
    if (epoch !== connectionEpoch) {
      return tracker.evaluate({ timedOut: true });
    }

    const retryDelays = [150, 250, 400, 600];
    let lastOpenErr: any = null;
    for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
      if (epoch !== connectionEpoch) {
        return tracker.evaluate({ timedOut: true });
      }
      try {
        if (port?.readable || port?.writable) {
          await port.close().catch(() => {});
        }
        await port.open({ baudRate: 115200 });
        opened = true;
        lastOpenErr = null;
        break;
      } catch (openErr: any) {
        lastOpenErr = openErr;
        const msg = String(openErr?.message || openErr || '');
        appendLog(
          t(
            `切换 115200 串口重连失败（第 ${attempt + 1}/${retryDelays.length + 1} 次）：${msg}`,
            `Reopen at 115200 failed (attempt ${attempt + 1}/${retryDelays.length + 1}): ${msg}`,
          ),
        );
        if (attempt < retryDelays.length) {
          await sleep(retryDelays[attempt]);
        }
      }
    }

    if (!opened) {
      const detail = String(lastOpenErr?.message || lastOpenErr || 'Failed to reopen serial port at 115200');
      return tracker.evaluate({ timedOut: true, reopenFailed: true, failureDetail: detail });
    }

    // Perform the ONLY hard reset after writeFlash so NVS factory-reset or UART2 STM32 sync is never interrupted.
    try {
      await hardResetPort(port);
      resetSent = true;
    } catch (resetErr: any) {
      const detail = String(resetErr?.message || resetErr || 'Failed to toggle DTR/RTS reset lines');
      appendLog(`Hard reset failed after reopen: ${detail}`);
      return tracker.evaluate({ timedOut: true, reopenFailed: true, failureDetail: detail });
    }

    if (epoch !== connectionEpoch || !port.readable) {
      return tracker.evaluate({ timedOut: true });
    }

    reader = port.readable.getReader();
    activeBootSyncReader = reader;
    const decoder = new TextDecoder();
    let buffer = '';
    const startMs = Date.now();
    let deadlineTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleDeadline = (delayMs: number) => {
      if (deadlineTimer) clearTimeout(deadlineTimer);
      const remainingToCap = Math.max(1_000, startMs + maxDeadlineMs - Date.now());
      const bounded = Math.min(delayMs, remainingToCap);
      deadlineTimer = setTimeout(() => {
        reader?.cancel?.().catch(() => {});
      }, bounded);
    };
    scheduleDeadline(initialDeadlineMs);

    try {
      while (epoch === connectionEpoch) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value) continue;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        if (lines.length === 0) continue;

        const { events, snapshot } = tracker.feedBatch(lines);

        for (const event of events) {
          if (event.type === 'esp_version') {
            progressPercent.value = Math.max(progressPercent.value, 89);
            statusHeadline.value = t(
              `ESP32 已启动（${event.version}），正在等待底盘 STM32 同步确认…`,
              `ESP32 booted (${event.version}); waiting for chassis STM32 sync confirmation…`,
            );
            appendLog(t(`重启回读头部版本：${event.version}`, `Boot read-back ESP32 version: ${event.version}`));
          } else if (event.type === 'screen_ready') {
            progressPercent.value = Math.max(progressPercent.value, 90);
          } else if (event.type === 'stm32_sync_started') {
            scheduleDeadline(activeSyncExtensionMs);
            progressPercent.value = Math.max(progressPercent.value, 92);
            statusHeadline.value = t('正在自动同步底盘 STM32 固件，请勿断电…', 'Auto-syncing chassis STM32 firmware—do not power off…');
            appendLog(t('ESP32 已开始通过底座触点同步底盘 STM32…', 'ESP32 started offline UART2 STM32 sync…'));
          } else if (event.type === 'stm32_sync_progress') {
            scheduleDeadline(activeSyncExtensionMs);
            progressPercent.value = Math.min(98, 91 + Math.round((7 * event.percent) / 100));
            statusHeadline.value = t(
              `正在同步底盘 STM32：${event.percent}%（请勿断电）`,
              `Syncing chassis STM32: ${event.percent}% (do not power off)`,
            );
          } else if (event.type === 'wrsd_ready' && event.info?.stm32SyncState === 'running') {
            scheduleDeadline(activeSyncExtensionMs);
          } else if (event.type === 'stm32_already_clean') {
            appendLog(t(`设备确认底盘 STM32 已是目标正式版 ${event.stm32Version}。`, `Device confirmed STM32 is already up to date at ${event.stm32Version}.`));
          } else if (event.type === 'stm32_updated') {
            appendLog(t('设备确认底盘 STM32 更新与校验完成。', 'Device confirmed STM32 update & verification complete.'));
          } else if (event.type === 'stm32_build_info') {
            appendLog(
              t(
                `读取到底盘 STM32 信息：${event.stm32Version}${event.stm32Dirty ? '（非正式构建）' : '（正式构建）'}`,
                `Observed chassis STM32 build info: ${event.stm32Version}${event.stm32Dirty ? ' (unreleased build)' : ' (release build)'}`,
              ),
            );
          } else if (event.type === 'stm32_sync_failed') {
            appendLog(`STM32 sync failure: ${event.detail}`);
          }
        }

        if (snapshot.terminal) {
          return snapshot;
        }
      }

      if (epoch === connectionEpoch && buffer.trim()) {
        const { snapshot } = tracker.feedBatch([buffer]);
        if (snapshot.terminal) return snapshot;
      }
    } finally {
      if (deadlineTimer) clearTimeout(deadlineTimer);
    }

    return tracker.evaluate({ timedOut: true });
  } catch (err: any) {
    const detail = String(err?.message || err || 'Unknown serial read error');
    appendLog(`Boot sync monitor interrupted: ${detail}`);
    return tracker.evaluate({ timedOut: true, reopenFailed: !resetSent, failureDetail: detail });
  } finally {
    if (activeBootSyncReader === reader) {
      activeBootSyncReader = null;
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
        await port.setSignals({ dataTerminalReady: false, requestToSend: false });
      } catch {
        // ignore
      }
      try {
        await port.close();
      } catch {
        // ignore
      }
    }
  }
}

async function startFlashing() {
  if (!canStartFlash.value || !espLoader || !espTransport || !serialPort) return;

  const willReset = factoryReset.value;
  const confirmText = willReset
    ? t(
        '确认开始烧录（海外版 JOBY 固件 + 底盘 STM32）并恢复出厂设置？这将清除机器人已保存的 Wi-Fi 与账号绑定信息，烧录期间请勿拔掉 USB 线。',
        'Start flashing (Global JOBY + Chassis STM32) and factory reset? Saved Wi-Fi credentials and account binding will be cleared. Do not unplug USB during flashing.',
      )
    : t(
        '确认开始烧录海外版 JOBY 固件与底盘 STM32？整个过程约需 1~2 分钟，期间请保持 USB 与底座连接且不要关闭本网页。',
        'Start flashing Global JOBY firmware and chassis STM32? This takes about 1–2 minutes. Keep USB and the base connected and do not close this tab.',
      );

  if (typeof window !== 'undefined' && !window.confirm(confirmText)) return;
  if (!canStartFlash.value || !espLoader || !espTransport || !serialPort) return;

  const epoch = connectionEpoch;
  const loader = espLoader;
  const transport = espTransport;
  const port = serialPort;
  const abortController = new AbortController();
  activeFlashAbortController = abortController;
  let writeFlashStarted = false;

  connectionError.value = '';
  progressPercent.value = 1;
  flashPhase.value = 'downloading';
  statusHeadline.value = t('正在从 GitHub 下载固件包…', 'Downloading official firmware from GitHub…');
  statusDetail.value = '';

  try {
    const jobyMeta = jobyRelease.value;
    const stm32Meta = stm32Release.value;
    if (!jobyMeta) throw new Error('Missing JOBY release metadata');
    if (!stm32Meta) throw new Error('Missing STM32 release metadata');

    statusHeadline.value = t(
      `正在下载 JOBY 固件 ${jobyMeta.displayVersion}（${formatBytes(jobyMeta.assetSize)}）…`,
      `Downloading JOBY firmware ${jobyMeta.displayVersion} (${formatBytes(jobyMeta.assetSize)})…`,
    );
    appendLog(t(`开始下载 ${jobyMeta.assetName}…`, `Downloading ${jobyMeta.assetName}…`));
    const jobyZipBytes = await downloadWithProgress(
      jobyMeta.proxyDownloadUrl,
      jobyMeta.assetSize,
      r => {
        if (epoch === connectionEpoch) progressPercent.value = Math.max(1, Math.round(1 + r * 12));
      },
      abortController.signal,
    );
    if (epoch !== connectionEpoch) return;
    await verifyAssetSha256(jobyMeta, jobyZipBytes, abortController.signal);
    if (epoch !== connectionEpoch) return;

    flashPhase.value = 'parsing';
    progressPercent.value = 15;
    statusHeadline.value = t('正在解压并逐段校验 JOBY 固件…', 'Unpacking and verifying JOBY segments…');
    const { unzipSync } = await import('fflate');
    const jobyPkg = await parseJobyFirmwareZip(jobyZipBytes, unzipSync);
    if (epoch !== connectionEpoch) return;
    appendLog(
      t(
        `JOBY 固件校验通过（${jobyPkg.metadata.version}，共 ${jobyPkg.segments.length} 个分段，${formatBytes(jobyPkg.totalBytes)}）`,
        `JOBY firmware verified (${jobyPkg.metadata.version}, ${jobyPkg.segments.length} segments, ${formatBytes(jobyPkg.totalBytes)})`,
      ),
    );

    flashPhase.value = 'downloading';
    statusHeadline.value = t(
      `正在下载底盘 STM32 固件 ${stm32Meta.displayVersion}…`,
      `Downloading chassis STM32 firmware ${stm32Meta.displayVersion}…`,
    );
    appendLog(t(`开始下载 ${stm32Meta.assetName}…`, `Downloading ${stm32Meta.assetName}…`));
    const stmotaBytes = await downloadWithProgress(
      stm32Meta.proxyDownloadUrl,
      stm32Meta.assetSize,
      r => {
        if (epoch === connectionEpoch) progressPercent.value = Math.max(progressPercent.value, Math.round(16 + r * 3));
      },
      abortController.signal,
    );
    if (epoch !== connectionEpoch) return;
    await verifyAssetSha256(stm32Meta, stmotaBytes, abortController.signal);
    if (epoch !== connectionEpoch) return;

    const plan = buildFlashPlan({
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

    writeFlashStarted = true;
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
    appendLog(
      t(
        'ESP32-S3 闪存写入与硬件 MD5 校验全部通过，准备切换至 115200 并执行单次硬复位…',
        'ESP32-S3 flash write & hardware MD5 verification succeeded. Reopening at 115200 for single hard reset…',
      ),
    );

    // Keep ESP32-S3 idle in RAM stub while closing 460800 transport, then perform ONE hard reset at 115200.
    await safeCloseTransport(transport);
    if (epoch !== connectionEpoch) return;

    espLoader = null;
    espTransport = null;
    resetDetectedDevice();
    connectionPhase.value = 'idle';

    flashPhase.value = 'syncing';
    const syncResult = await waitForBootAndStm32Sync(port, epoch, {
      expectedEspVersion: jobyPkg.metadata.version,
      expectedStm32Version: stm32Meta.version,
    });
    if (epoch !== connectionEpoch) return;
    serialPort = null;

    if (syncResult.espVersion || syncResult.stm32Version) {
      postBootInfo.value = {
        firmwareVersion: syncResult.espVersion,
        stm32Version: syncResult.stm32Version,
        stm32Dirty: Boolean(syncResult.stm32Dirty),
      };
    }

    if (syncResult.status === 'synced') {
      progressPercent.value = 100;
      flashPhase.value = 'done';
      statusHeadline.value = t('全部烧录与底盘同步已确认完成！', 'Flashing & chassis STM32 sync confirmed complete!');
      statusDetail.value = syncResult.stm32Version
        ? t(
            `开机回读确认：头部 ${syncResult.espVersion} · 底盘 STM32 ${syncResult.stm32Version}（已校验同步完成）`,
            `Verified read-back: ESP32 ${syncResult.espVersion} · Chassis STM32 ${syncResult.stm32Version} (synced & verified)`,
          )
        : t(
            `开机回读确认：头部 ${syncResult.espVersion} · 底盘 STM32 已完成刷写与芯片端校验`,
            `Verified read-back: ESP32 ${syncResult.espVersion} · Chassis STM32 update & on-device verification complete`,
          );
      appendLog(t('新固件开机版本与底盘 STM32 同步已全部确认。', 'New ESP32 boot version and chassis STM32 sync both confirmed.'));
    } else if (syncResult.status === 'stm32_failed') {
      progressPercent.value = 100;
      flashPhase.value = 'warning';
      statusHeadline.value = t('闪存写入已校验，但底盘 STM32 同步失败', 'Flash write verified, but chassis STM32 sync failed');
      statusDetail.value = t(
        '请检查头部与底盘触点接触及供电状态，稳妥放回底座后重新连接再烧录一次。',
        'Check head-to-base contacts and power state, seat firmly on the base, reconnect USB, and flash again.',
      );
    } else if (syncResult.status === 'esp_version_mismatch') {
      progressPercent.value = 100;
      flashPhase.value = 'warning';
      statusHeadline.value = t('闪存写入已校验，但开机回读的头部版本与目标不符', 'Flash write verified, but booted ESP32 version does not match target');
      statusDetail.value = t(
        `目标版本：${jobyPkg.metadata.version}；设备实际回读：${syncResult.espVersion ?? '未知'}。请勿直接断电，检查日志后重试。`,
        `Expected ${jobyPkg.metadata.version}, device reported ${syncResult.espVersion ?? 'unknown'}. Check logs and retry.`,
      );
    } else if (syncResult.status === 'sync_in_progress_timeout') {
      progressPercent.value = 95;
      flashPhase.value = 'warning';
      statusHeadline.value = t('闪存写入已校验，底盘 STM32 仍在同步中（请勿断电）', 'Flash write verified; chassis STM32 sync is still in progress — do not power off');
      statusDetail.value = t(
        '等待窗口已超时但底盘同步尚未结束，请继续保持机器人放在底座上且不要断电，等待机器人屏幕提示同步完成。',
        'Monitoring timed out while STM32 sync was still running. Keep the robot seated on its base with power connected until the screen finishes.',
      );
    } else if (syncResult.status === 'reopen_failed') {
      progressPercent.value = 88;
      flashPhase.value = 'warning';
      statusHeadline.value = t(
        '闪存写入与 MD5 校验已通过，但未能自动重连串口触发重启',
        'Flash write & MD5 verified, but could not reopen serial port to reboot',
      );
      statusDetail.value = t(
        '设备仍停留在下载模式（屏幕暂未点亮）。请直接拔下并重新插上 USB-C 数据线，保持机器人稳妥放在底座上，开机后约 10 秒内会自动完成底盘 STM32 同步。',
        'The robot is still in bootloader mode (screen off). Unplug and replug the USB-C cable while seated on the base; chassis STM32 sync will run automatically within ~10 seconds after boot.',
      );
    } else if (syncResult.status === 'esp_booted_stm32_unconfirmed') {
      progressPercent.value = 92;
      flashPhase.value = 'warning';
      statusHeadline.value = t('闪存写入已校验且 ESP32 已启动，但底盘同步尚未确认', 'Flash write verified & ESP32 booted, but chassis STM32 sync is not yet confirmed');
      statusDetail.value = t(
        `实际回读头部版本：${syncResult.espVersion}（底盘回读：${syncResult.stm32Version ?? '未确认'}）。请暂时不要断电，保持机器放在底座上观察屏幕约 10 秒等待底盘同步结束。`,
        `Read-back ESP32: ${syncResult.espVersion} (STM32: ${syncResult.stm32Version ?? 'unconfirmed'}). Do not power off yet—keep on the base for ~10s and watch the screen.`,
      );
    } else {
      progressPercent.value = 88;
      flashPhase.value = 'warning';
      statusHeadline.value = t('闪存写入与 MD5 校验已通过，但未回读到开机与底盘同步确认', 'Flash write & MD5 verified, but boot & chassis sync could not be confirmed');
      statusDetail.value = t(
        '请暂时不要立即断电，保持机器放在底座上观察屏幕约 10~15 秒；如屏幕未亮，拔插一次 USB 线即可正常开机。',
        'Do not power off immediately. Keep the robot on its base for 10–15s; if the screen stays off, unplug and replug USB to boot cleanly.',
      );
    }
  } catch (err: any) {
    if (epoch !== connectionEpoch) return;
    if (!writeFlashStarted) {
      // Failed before touching flash (e.g. download/SHA-256/unzip error): reboot robot out of RAM stub cleanly.
      await hardResetPort(port, transport).catch(() => {});
    }
    await safeCloseTransport(transport);
    resetConnectionState();
    flashPhase.value = 'error';
    const msg = String(err?.message || err || 'Unknown error');
    statusHeadline.value = t('烧录未完成', 'Flashing did not complete');
    statusDetail.value = msg;
    appendLog(`Flash error: ${msg}`);
  } finally {
    if (activeFlashAbortController === abortController) {
      activeFlashAbortController = null;
    }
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
    handlePortLost(
      t('USB 连接已断开，已中止当前操作。请重新插稳 USB-C 数据线并重新连接机器人。', 'USB disconnected and operation aborted. Reconnect the USB-C cable and try again.'),
    );
    return;
  }
  void refreshAuthorizedPortCount();
}

function onPageHide() {
  for (const wrongPort of rejectedHimaxPorts) {
    void forgetPortQuietly(wrongPort);
  }
  rejectedHimaxPorts.clear();
}

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (flashPhase.value === 'flashing' || flashPhase.value === 'syncing') {
    event.preventDefault();
    event.returnValue = '';
  }
}

onMounted(() => {
  mounted.value = true;
  if (typeof window !== 'undefined') {
    isSecureContextOk.value = Boolean(window.isSecureContext);
    webSerialSupported.value = typeof navigator !== 'undefined' && 'serial' in navigator;
    (navigator as any).serial?.addEventListener?.('disconnect', onSerialDisconnect);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onBeforeUnload);
    void refreshAuthorizedPortCount();
  }
  void loadReleases();
});

onBeforeUnmount(() => {
  const skipReset = flashPhase.value === 'flashing';
  connectionEpoch += 1;
  if (typeof window !== 'undefined') {
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('beforeunload', onBeforeUnload);
  }
  if (typeof navigator !== 'undefined') {
    (navigator as any).serial?.removeEventListener?.('disconnect', onSerialDisconnect);
  }
  if (activeFlashAbortController) {
    activeFlashAbortController.abort();
    activeFlashAbortController = null;
  }
  if (activeBootSyncReader) {
    void activeBootSyncReader.cancel().catch(() => {});
    activeBootSyncReader = null;
  }
  onPageHide();
  if (espTransport) {
    void disconnectPort(true, skipReset);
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

      <div v-if="!releaseLoading && !proxyAvailable && !releaseError" class="jf-banner jf-banner-warn" role="alert" style="margin-top: 12px">
        <strong>{{ t('在线固件下载服务暂不可用', 'Online firmware download is currently unavailable') }}</strong>
        <p>
          {{
            t(
              '在线固件拉取服务暂不可用，请稍后重试，或点击上方链接前往 GitHub 发布页查看最新固件。',
              'Online firmware download is temporarily unavailable. Please try again later, or open GitHub Releases above to view the latest firmware.',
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
              ? t(`已连接 · ${detectedDevice.chip}`, `Connected · ${detectedDevice.chip}`)
              : connectionPhase === 'connecting'
                ? t('正在识别…', 'Identifying…')
                : t('未连接', 'Not connected')
          }}
        </span>
      </div>

      <p class="jf-desc">
        {{
          t(
            '用 USB-C 数据线直连机器人头部并关闭 Watcher Desktop。弹窗里优先选择带「SERIAL-B / CH342 B」的串口（ESP32-S3）；如果两个都显示「USB Dual_Serial」，不按系统 COM 编号大小判断，先任选一个由网页握手确认，若为 Himax 串口会自动拦截并提醒改选另一个。',
            'Connect the robot head via USB-C and close Watcher Desktop. Pick the port labeled "SERIAL-B / CH342 B" (ESP32-S3) when shown. If both only show "USB Dual_Serial", do not judge by COM port numbering—pick one to let the handshake verify it; if it is Himax, it is rejected automatically so you can choose the other.',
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
          v-if="connectionPhase !== 'connected' && authorizedCh342Count === 1 && !hasRejectedHimax"
          type="button"
          class="jf-btn-ghost"
          :disabled="!webSerialSupported || !isSecureContextOk || isBusy"
          @click="connectRobot(true)"
        >
          {{ t('手动选择串口', 'Choose port manually') }}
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

      <!-- Connected device edition verification feedback -->
      <div v-if="connectionPhase === 'connected'" class="jf-edition-area">
        <div v-if="detectedDevice.edition === 'joby'" class="jf-device-pills">
          <span class="jf-info-chip jf-chip-ok">
            {{ t('已确认机型', 'Verified edition') }}:
            <strong>{{ t('海外版 JOBY', 'Global JOBY') }}</strong>
          </span>
          <span v-if="detectedDevice.version" class="jf-info-chip">
            {{ t('当前头部固件', 'Installed ESP32') }}:
            <strong>{{ detectedDevice.version }}</strong>
          </span>
        </div>

        <div v-else-if="detectedDevice.edition === 'non_joby'" class="jf-banner jf-banner-err" role="alert">
          <strong>{{ t('机型不匹配：已禁止烧录海外版 JOBY 固件', 'Edition mismatch: flashing Global JOBY firmware is blocked') }}</strong>
          <p>
            {{
              t(
                `检测到当前设备运行的是非海外版 JOBY 固件（${detectedDevice.projectName || 'WatcheRobot'} ${detectedDevice.version || ''}）。普通版与国内版机器不可混刷海外版 JOBY 固件，请点击「断开并重启设备」。`,
                `This device contains non-Global-JOBY firmware (${detectedDevice.projectName || 'WatcheRobot'} ${detectedDevice.version || ''}). Standard and Mainland China robots must not be flashed with Global JOBY firmware. Click "Disconnect & Reboot".`,
              )
            }}
          </p>
        </div>

        <div v-else class="jf-banner jf-banner-warn" role="alert">
          <strong>{{ t('未能自动确认设备为海外版 JOBY 机型', 'Could not automatically verify that this robot is a Global JOBY edition') }}</strong>
          <p>
            {{
              t(
                '未从设备闪存读取到海外版 JOBY 固件版本标识（可能是空片、受损或第三方固件）。向普通版或国内版设备混刷海外版 JOBY 固件会导致账号与功能异常，请在确认实体机型后再勾选继续。',
                'No Global JOBY firmware descriptor was detected in flash (blank, corrupted, or third-party firmware). Cross-flashing onto a Standard or Mainland China robot will break features and account services. Confirm your hardware before proceeding.',
              )
            }}
          </p>
          <label class="jf-confirm-edition">
            <input v-model="detectedDevice.confirmedUnknown" type="checkbox" :disabled="isBusy" />
            <span>
              {{
                t(
                  '我已确认当前连接的是海外版 JOBY 联名款 WatcheRobot，并知晓混刷其他机型的风险',
                  'I confirm this physical device is an Overseas (Global) JOBY WatcheRobot and understand cross-flashing risks',
                )
              }}
            </span>
          </label>
        </div>
      </div>

      <div v-if="postBootInfo && connectionPhase !== 'connected'" class="jf-device-pills">
        <span v-if="postBootInfo.firmwareVersion" class="jf-info-chip">
          {{ t('开机回读头部固件', 'Verified ESP32') }}:
          <strong>{{ postBootInfo.firmwareVersion }}</strong>
        </span>
        <span v-if="postBootInfo.stm32Version" class="jf-info-chip">
          {{ t('开机回读底盘 STM32', 'Verified STM32') }}:
          <strong>
            {{ postBootInfo.stm32Version }}
            <template v-if="postBootInfo.stm32Dirty">({{ t('非正式构建', 'unreleased build') }})</template>
          </strong>
        </span>
      </div>

      <p v-if="connectionError" class="jf-inline-err">{{ connectionError }}</p>
    </section>

    <!-- Step 3: Flash Action -->
    <section class="jf-card">
      <div class="jf-card-head">
        <div class="jf-step-title">
          <span class="jf-step-num">3</span>
          <h3>{{ t('开始烧录（同时更新 JOBY 固件与底盘 STM32）', 'Start Flashing (JOBY Firmware + Chassis STM32)') }}</h3>
        </div>
      </div>

      <p class="jf-desc">
        {{
          t(
            '默认一次写入海外版 JOBY 头部固件与配套底盘 STM32 固件；写入完成后设备自动重启，并在约 10 秒内通过底座触点完成底盘同步。默认保留 Wi-Fi 与账号绑定。',
            'Flashes the latest Global JOBY head firmware together with the matching chassis STM32 package in one pass. After reboot, the chassis auto-syncs over the base contacts in ~10 seconds. Wi-Fi and account binding are kept by default.',
          )
        }}
      </p>

      <label class="jf-reset-option">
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
        <span
          v-else-if="connectionPhase === 'connected' && detectedDevice.edition === 'unknown' && !detectedDevice.confirmedUnknown"
          class="jf-meta"
        >
          {{ t('请先在第 2 步勾选确认设备为海外版 JOBY', 'Confirm JOBY hardware in Step 2 first') }}
        </span>
        <span v-else-if="connectionPhase === 'connected' && !firmwareReady && flashPhase === 'idle'" class="jf-meta">
          {{ t('请先在第 1 步确认最新固件信息已就绪', 'Confirm the latest firmware info is ready in Step 1 first') }}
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
          <span :class="['jf-stage', { 'is-active': activeStepIndex === 4, 'is-done': activeStepIndex > 4 && flashPhase === 'done' }]">
            {{ t('4. 开机与底盘确认', '4. Boot & STM32 Verify') }}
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

.jf-release-grid {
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

.jf-edition-area {
  margin-top: 12px;
}

.jf-device-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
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

.jf-chip-ok {
  border-color: rgba(22, 163, 74, 0.4);
  background: rgba(22, 163, 74, 0.08);
}

.jf-confirm-edition {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 10px;
  font-size: 13px;
  font-weight: 550;
  color: var(--vp-c-text-1);
  cursor: pointer;
}

.jf-confirm-edition input {
  margin-top: 3px;
}

.jf-reset-option {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 8px;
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

.jf-banner-err {
  border-color: rgba(220, 38, 38, 0.45);
  background: rgba(220, 38, 38, 0.08);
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

  .jf-release-grid {
    grid-template-columns: 1fr;
  }
}
</style>
