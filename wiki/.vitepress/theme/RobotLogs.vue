<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { WATCHE_SERIAL_FILTERS } from '../../joby-firmware.mjs';
import { exportLogs } from '../../robot-logs.mjs';

const props = defineProps({ english:Boolean });
const t = (zh, en) => props.english ? en : zh;
const supported = ref(true);
const full = ref(false);
const busy = ref(false);
const progress = ref(null);
const message = ref('');
const problem = ref(false);
const url = ref('');
const filename = ref('');
let controller;

const notes = {
  noSD: t('SD 卡未就绪，本次仅导出机内记录。', 'SD card unavailable. Only internal records were saved.'),
  noFlight: t('SD 卡中没有可用的黑匣子日志。', 'No flight logs were available on the SD card.'),
  unsupportedSD: t('此固件不支持读取 SD 日志。', 'This firmware cannot export SD logs.'),
  unsupportedBoot: t('此固件不支持读取启动信息。', 'Boot information is unavailable on this firmware.'),
  unknownOrder: t('无法确定时间顺序，已从各文件分别提取末尾记录。', 'Order unknown. The end of each flight log was sampled.'),
  rotated: t('部分历史记录已被新日志覆盖。', 'Some records were overwritten during export.'),
  maintenance_busy: t('设备正在维护，请等待更新结束后再连接。', 'Maintenance is in progress. Retry when it finishes.'),
  invalid: t('数据校验失败，请检查数据线后重试。', 'Data verification failed. Check the cable and try again.'),
  timeout: t('设备未响应。请确认已打开 USB 调试，再选择 SERIAL-B 或另一个同名串口。', 'No response. Enable USB Debug and select SERIAL-B or the other matching port.'),
  disconnected: t('连接已断开，请重新插好数据线后再试。', 'Disconnected. Reconnect the cable and try again.'),
};
const remaining = computed(() => {
  if (!progress.value) return '';
  const {total,done} = progress.value;
  const minutes = Math.ceil((total - done) / 7000 / 60);
  return minutes > 1 ? t('约剩 ' + minutes + ' 分钟', 'About ' + minutes + ' min left') : t('预计不到 1 分钟', 'Under a minute left');
});

function forgetArchive() {
  if (url.value) URL.revokeObjectURL(url.value);
  url.value = '';
}
function cancel() { controller?.abort(); }
onMounted(() => {
  supported.value = window.isSecureContext && !!navigator.serial?.requestPort;
  window.addEventListener('pagehide', cancel);
});
onUnmounted(() => {
  window.removeEventListener('pagehide', cancel);
  cancel();
  forgetArchive();
});

async function start() {
  if (busy.value) return;
  forgetArchive();
  controller = new AbortController();
  const {signal} = controller;
  busy.value = true;
  problem.value = false;
  progress.value = null;
  message.value = t('请在弹窗里选择 SERIAL-B。', 'Select SERIAL-B in the browser dialog.');
  try {
    const port = await navigator.serial.requestPort({filters:[...WATCHE_SERIAL_FILTERS]});
    signal.throwIfAborted();
    message.value = t('正在识别机器人…', 'Identifying robot…');
    const {zip, warnings} = await exportLogs(port, {signal,full:full.value,onProgress(data) {
      progress.value = data;
      message.value = t('正在读取日志，请保持连接。', 'Reading logs. Keep the cable connected.');
    }});
    signal.throwIfAborted();
    filename.value = 'WatcheRobot-' + (full.value ? 'all-' : 'recent-') + Date.now() + '.zip';
    url.value = URL.createObjectURL(new Blob([zip], {type:'application/zip'}));
    const link = document.createElement('a');
    link.href = url.value;
    link.download = filename.value;
    link.click();
    problem.value = warnings.length > 0;
    message.value = [t('ZIP 已生成。','ZIP ready.'), ...warnings.map(key => notes[key]),
      t('如临时开启了 USB 调试，请记得关闭。', 'Turn USB Debug back off if you enabled it for this export.')].join(' ');
  } catch (error) {
    problem.value = !signal.aborted && error.name !== 'NotFoundError';
    message.value = problem.value
      ? Object.hasOwn(notes,error.message) ? notes[error.message]
        : t('无法读取串口。请退出占用串口的程序，检查连接后重试。', 'Cannot read the port. Close other serial tools and check the cable.')
      : t('已取消。', 'Cancelled.');
  } finally {
    busy.value = false;
    progress.value = null;
  }
}
</script>

<template>
  <section class="logs" :aria-label="t('USB 日志导出','USB log export')">
    <div class="step"><b>1</b><div><strong>{{ t('打开 USB 调试','Enable USB Debug') }}</strong>
      <div>{{ t('在机器人「设置 → 关于本机」里连点「固件版本」7 次，再打开 USB 调试。','On the robot, go to Settings → About. Tap Firmware Version seven times and turn on USB Debug.') }}</div>
    </div></div>
    <div class="step"><b>2</b><div><strong>{{ t('连接机器人头部','Connect the robot’s head') }}</strong>
      <div>{{ t('用 USB-C 数据线接到电脑，退出 Watcher Desktop。弹窗里选','Use a USB-C data cable and quit Watcher Desktop. In the dialog, choose') }} <strong>SERIAL-B</strong>{{ t('。','.') }}</div>
    </div></div>
    <fieldset :disabled="busy">
      <legend>{{ t('选择导出范围','Choose logs') }}</legend>
      <label v-for="all in [false,true]" :key="String(all)" :class="{ chosen:full === all }">
        <input v-model="full" type="radio" :value="all" name="log-scope">
        <span><strong>{{ all ? t('全部日志','All logs') : t('最近日志','Recent logs') }}</strong>
          <small>{{ all ? t('含已保存的调试日志，数据较多时可能超过 1 小时。','Includes saved debug logs. Large exports may take over an hour.') : t('启动信息、近期错误、崩溃摘要和最近的黑匣子记录。','Boot info, recent errors, crash summaries and recent flight logs.') }}</small>
        </span>
        <em v-if="!all">{{ t('推荐','Recommended') }}</em>
      </label>
    </fieldset>
    <div v-if="!supported" class="notice" role="alert">{{ t('请用电脑上的 Chrome 或 Edge 打开本页的 HTTPS 地址。','Open this HTTPS page in Chrome or Edge on a computer.') }}</div>
    <template v-else>
      <button v-if="busy" type="button" @click="cancel">{{ t('取消导出','Cancel export') }}</button>
      <button v-else type="button" @click="start">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg>
        {{ t('连接并导出 ZIP','Connect and export ZIP') }}
      </button>
      <div v-if="progress" class="meter">
        <progress :max="progress.total || 1" :value="progress.done" :aria-label="t('导出进度','Export progress')"/>
        {{ Math.floor(100 * progress.done / (progress.total || 1)) }}% · {{ remaining }}
      </div>
      <div role="status" :class="{notice:problem}" class="result">{{ message }}
        <a v-if="url" :href="url" :download="filename">{{ t('重新下载','Download again') }}</a>
      </div>
    </template>
    <small>{{ t('只保存到这台电脑，不上传或清除设备日志。分享前请检查敏感信息。','Saved locally. Nothing is uploaded or erased. Review sensitive details before sharing.') }}</small>
  </section>
</template>

<style scoped>
.logs { margin: 24px 0; padding: clamp(16px, 4vw, 26px); border: 1px solid var(--vp-c-divider); border-radius: 14px; color: var(--vp-c-text-2); font-size: 14px; line-height: 1.6; }
.step { display:flex; gap:12px; margin-bottom:18px; }
.step b { flex:none; display:grid; place-items:center; width:24px; height:24px; background:var(--vp-c-bg-soft); border-radius:50%; font-size:13px; }
strong, legend, b { color:var(--vp-c-text-1); font-weight:600; }
fieldset { border:0; padding:0; margin:0 0 20px; min-width:0; }
legend { padding:0; }
label { cursor:pointer; display:flex; align-items:baseline; gap:10px; margin-top:9px; padding:11px 14px; border-radius:9px; border:1px solid var(--vp-c-divider); }
.chosen { border-color:var(--vp-c-text-1); background:var(--vp-c-bg-soft); }
input, progress { accent-color:var(--vp-c-text-1); }
small { display:block; font-size:13px; }
em { margin-left:auto; flex:none; font-size:12px; font-style:normal; font-weight:600; }
button { display:flex; justify-content:center; gap:8px; align-items:center; width:100%; min-height:44px; border-radius:8px; background:var(--vp-button-brand-bg); color:var(--vp-button-brand-text); font-weight:600; }
button:hover { background:var(--vp-button-brand-hover-bg); }
.logs > small { margin-top:12px; text-align:center; }
.result:not(:empty), .meter { margin-top:12px; }
.notice { background:var(--vp-c-warning-soft); color:var(--vp-c-warning-1); border-radius:6px; padding:10px; }
progress { display:block; width:100%; }
@media (max-width:520px) { em { display:none; } }
</style>
