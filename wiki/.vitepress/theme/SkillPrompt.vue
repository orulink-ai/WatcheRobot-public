<script setup>
import { computed, onMounted, ref, watch } from 'vue';
const props = defineProps({ english: Boolean });
const origin = ref('');
const requirement = ref('');
const status = ref('');
const customized = ref(false);
const samples = computed(() => props.english ? [
  ['Touch interaction', 'When I touch the robot’s back, turn its light blue for one second. Ignore repeated touches while busy; release my resources on exit.', 'Touch → blue light for one second.'],
  ['Web photo button', 'Create a local web page with a photo button. Each click captures a real photo and shows it on the page. Disable the button during capture and show errors clearly.', 'Click → a real photo appears.'],
  ['Timer', 'After I start the app, wait 60 seconds, flash the light three times, then exit. Allow cancellation while waiting and release my resources.', 'Wait → three flashes → exit.'],
  ['Voice assistant', 'Help me build a voice app using my own ASR, LLM and TTS services. First ask for providers and required configuration; keep secrets out of source code. Do not connect to a robot before confirmation.', 'After configuration and hardware testing → a spoken reply.'],
] : [
  ['触摸互动', '触摸机器人背部后，灯光变蓝一秒。处理期间忽略重复触摸，退出时释放本应用资源。', '触摸 → 蓝灯亮一秒。'],
  ['网页拍照', '创建一个本机网页，点击按钮拍摄真实照片并显示在页面上。拍摄中禁用按钮，失败时显示具体错误。', '点击按钮 → 页面显示真实照片。'],
  ['定时提醒', '启动后等待60秒，灯光闪烁三次，然后退出。等待时可以取消，退出时释放本应用资源。', '等待 → 闪灯三次 → 退出。'],
  ['语音助手', '帮我创建接入自选ASR、LLM、TTS服务的语音应用。先询问服务商及配置要求，凭据不写进源码，确认前不连接机器人。', '完成配置并实机验收后 → 听到语音回复。'],
]);
watch(() => props.english, () => { requirement.value = samples.value[0][1]; }, { immediate: true });
onMounted(() => { origin.value = window.location.origin; });
const prompt = computed(() => !origin.value || !requirement.value.trim() ? '' : props.english
  ? `Download ${origin.value}/downloads/watche-robot-app.zip, extract the complete bundle and read watche-robot-app/SKILL.md. Create a WatcheRobot Python app with this requirement: ${requirement.value.trim()} Preserve existing files, run local checks and report anything not verified on hardware. Ask before controlling a robot or flashing firmware.`
  : `请下载 ${origin.value}/downloads/watche-robot-app.zip，解压完整文件并读取 watche-robot-app/SKILL.md。按 Skill 流程创建 WatcheRobot Python 应用，需求是：${requirement.value.trim()} 保留已有文件，完成本地检查并说明未实机验证的部分；控制机器人或刷固件前先征得我同意。`);
function select(sample) { requirement.value = sample[1]; status.value = ''; customized.value = true; }
function legacyCopy(text) {
  const previous = document.activeElement;
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.style.cssText = 'position:fixed;top:0;left:-9999px;font-size:16px;';
  document.body.appendChild(field);
  try {
    field.select();
    field.setSelectionRange(0, field.value.length);
    return document.execCommand('copy');
  } finally {
    field.remove();
    previous?.focus({ preventScroll: true });
  }
}
async function copy() {
  const text = prompt.value;
  if (!text) return;
  let success = false;
  // HTTP LAN pages lack Clipboard API: copy synchronously within the click gesture.
  try {
    if (!window.isSecureContext || !navigator.clipboard?.writeText) success = legacyCopy(text);
    else {
      try { await navigator.clipboard.writeText(text); success = true; }
      catch { success = legacyCopy(text); }
    }
  } catch { success = false; }
  status.value = success
    ? (props.english ? 'Copied — send it to your AI.' : '已复制，直接粘贴给你的 AI。')
    : (props.english ? 'Copy was blocked by your browser. Allow clipboard access and try again.' : '浏览器阻止了复制，请允许剪贴板访问后重试。');
}
</script>
<template>
  <div class="skill-prompt">
    <p class="default-effect">{{ customized ? (english ? 'Your custom requirement is ready to copy.' : '已使用你修改的需求，可直接复制。') : (english ? 'Your first app: touch the robot’s back → blue light for one second.' : '第一个程序：触摸机器人背部 → 蓝灯亮一秒。') }}</p>
    <div class="action-row">
      <button class="copy" type="button" :disabled="!prompt" @click="copy">
        <svg class="copy-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
          <rect x="5.5" y="5.5" width="8" height="8" rx="1.5" />
          <path d="M10.5 5.5V3.75A1.25 1.25 0 0 0 9.25 2.5H3.75A1.25 1.25 0 0 0 2.5 3.75v5.5A1.25 1.25 0 0 0 3.75 10.5H5.5" />
        </svg>
        <span>{{ english ? 'Copy and send to your AI' : '复制，发给你的 AI' }}</span>
      </button>
      <span v-if="status" class="copy-status" role="status">{{ status }}</span>
    </div>
    <details class="customize">
      <summary>{{ english ? 'Want to build something else?' : '想做别的？' }}</summary>
      <div class="customize-body">
        <div class="examples">
          <button
            v-for="sample in samples"
            :key="sample[0]"
            type="button"
            :class="{ 'is-active': requirement === sample[1] }"
            @click="select(sample)"
          >
            <span class="sample-title">{{ sample[0] }}</span>
            <small>{{ sample[2] }}</small>
          </button>
        </div>
        <label for="skill-requirement">{{ english ? 'Your requirement' : '你的需求' }}</label>
        <textarea id="skill-requirement" v-model="requirement" rows="3" @input="status = ''; customized = true" />
        <small class="hint">{{ english ? 'Edit here, then use the same copy button above.' : '修改后使用上方同一个复制按钮。' }}</small>
      </div>
    </details>
  </div>
</template>
<style scoped>
.skill-prompt {
  margin: 20px 0;
  padding: 20px 24px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 10px;
  background: var(--vp-c-bg-soft);
}
.default-effect {
  margin: 0 0 16px;
  color: var(--vp-c-text-1);
  font-size: 15px;
  line-height: 1.65;
}
.action-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.copy {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 18px;
  border: 1px solid var(--vp-button-brand-border);
  border-radius: 8px;
  background: var(--vp-button-brand-bg);
  color: var(--vp-button-brand-text);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  cursor: pointer;
  transition: background-color var(--wr-motion-fast) var(--wr-motion-ease),
    border-color var(--wr-motion-fast) var(--wr-motion-ease),
    transform var(--wr-motion-fast) var(--wr-motion-ease);
}
.copy:hover:not(:disabled) {
  border-color: var(--vp-button-brand-hover-border);
  background: var(--vp-button-brand-hover-bg);
}
.copy:active:not(:disabled) {
  transform: translateY(1px);
}
.copy:focus-visible {
  outline: 3px solid var(--vp-c-brand-1);
  outline-offset: 3px;
}
.copy:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.copy-icon {
  width: 15px;
  height: 15px;
  flex-shrink: 0;
}
.copy-status {
  color: var(--vp-c-text-2);
  font-size: 13px;
  line-height: 1.4;
}
.customize {
  margin-top: 18px;
  border-top: 1px solid var(--vp-c-divider);
  padding-top: 14px;
}
.customize summary {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--vp-c-text-2);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  user-select: none;
  transition: color var(--wr-motion-fast) var(--wr-motion-ease);
}
.customize summary:hover,
.customize[open] summary {
  color: var(--vp-c-text-1);
}
.customize-body {
  margin-top: 14px;
}
.examples {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-bottom: 18px;
}
.examples button {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding: 12px 14px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg-elv);
  color: var(--vp-c-text-1);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color var(--wr-motion-fast) var(--wr-motion-ease),
    background-color var(--wr-motion-fast) var(--wr-motion-ease);
}
.examples button:hover {
  border-color: var(--vp-c-brand-2);
  background: var(--vp-c-bg);
}
.examples button.is-active {
  border-color: var(--vp-c-brand-1);
  box-shadow: inset 2px 0 0 var(--vp-c-brand-1);
  background: var(--vp-c-bg);
}
.sample-title {
  font-size: 14px;
  font-weight: 550;
  line-height: 1.4;
}
small {
  display: block;
  margin-top: 4px;
  color: var(--vp-c-text-2);
  font-size: 12px;
  line-height: 1.5;
}
label {
  display: block;
  margin-bottom: 8px;
  color: var(--vp-c-text-1);
  font-size: 13px;
  font-weight: 550;
}
textarea {
  display: block;
  width: 100%;
  min-height: 96px;
  resize: vertical;
  padding: 12px 14px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 8px;
  background: var(--vp-c-bg-elv);
  color: var(--vp-c-text-1);
  font: inherit;
  font-size: 14px;
  line-height: 1.7;
  transition: border-color var(--wr-motion-fast) var(--wr-motion-ease);
}
textarea:focus {
  outline: none;
  border-color: var(--vp-c-brand-1);
}
.hint {
  margin-top: 8px;
}
@media (max-width: 640px) {
  .skill-prompt { padding: 18px; }
  .examples { grid-template-columns: 1fr; }
}
</style>
