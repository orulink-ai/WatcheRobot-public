<script setup>
import { computed, onMounted, ref, watch } from 'vue';
const props = defineProps({ english: Boolean });
const origin = ref('');
const note = ref('');
const status = ref('');
const customized = ref(false);
const samples = computed(() => props.english ? [
  ['Mainland China · Software App (Gitee)', 'Publish my desktop software app to the Mainland China Store (provider: gitee). Check app.json and dependencies first, then confirm before publishing or opening a PR.', 'Windows / macOS app · Gitee'],
  ['Overseas · Software App (Hugging Face)', 'Publish my desktop software app to the Overseas Store (provider: huggingface). Check app.json and dependencies first, then confirm before publishing or opening a PR.', 'Windows / macOS app · Hugging Face'],
  ['Firmware Package (ESP32-S3 full)', 'Publish an ESP32-S3 firmware package. Prepare and validate a --mode full ZIP (firmware.json and segments), then confirm my provider before publishing.', 'ESP32-S3 full ZIP · immutable'],
  ['Linked App + Firmware Update', 'This is a linked software + firmware update (requires_firmware). Validate and submit the firmware PR first, then update and submit the software app on the same provider once merged.', 'Firmware first · App second'],
] : [
  ['中国内地 · 软件应用（Gitee）', '上传电脑端软件应用到中国内地广场（provider: gitee），请先帮我检查 app.json 与依赖，再确认发布与提 PR。', 'Windows / macOS 软件 · Gitee'],
  ['海外 · 软件应用（Hugging Face）', '上传电脑端软件应用到海外广场（provider: huggingface），请先帮我检查 app.json 与依赖，再确认发布与提 PR。', 'Windows / macOS 软件 · Hugging Face'],
  ['固件应用（ESP32-S3 完整包）', '上传 ESP32-S3 固件应用，请按 --mode full 打包校验 firmware.json 与分区段，再和我确认托管渠道并提交。', 'ESP32-S3 full ZIP · 不可覆盖'],
  ['软件 + 固件关联更新', '本次涉及软件应用与固件关联更新（requires_firmware），请先检查并提交固件 PR，确认合入同一托管渠道后再更新提交软件应用。', '先固件合入 · 再软件提交'],
]);
watch(() => props.english, () => {
  note.value = '';
  status.value = '';
  customized.value = false;
});
onMounted(() => { origin.value = window.location.origin; });
const prompt = computed(() => {
  if (!origin.value) return '';
  const extra = note.value.trim();
  if (props.english) {
    return extra
      ? `Download ${origin.value}/downloads/watche-store-publish.zip, extract the complete bundle and read watche-store-publish/SKILL.md. Follow the skill to validate and publish my project to the WatcheRobot App & Firmware Store. Context: ${extra} Ask before publishing or opening a PR.`
      : `Download ${origin.value}/downloads/watche-store-publish.zip, extract the complete bundle and read watche-store-publish/SKILL.md. Follow the skill to validate and publish my project to the WatcheRobot App & Firmware Store (confirm my target type and provider first, and ask before publishing or opening a PR).`;
  }
  return extra
    ? `请下载 ${origin.value}/downloads/watche-store-publish.zip，解压完整文件并读取 watche-store-publish/SKILL.md。按 Skill 流程帮我检查并上传当前项目到 WatcheRobot 应用与固件广场，补充说明：${extra} 发布或提 PR 前先征得我同意。`
    : `请下载 ${origin.value}/downloads/watche-store-publish.zip，解压完整文件并读取 watche-store-publish/SKILL.md。按 Skill 流程帮我检查并上传当前项目到 WatcheRobot 应用与固件广场（目标类型与托管渠道先和我确认；发布或提 PR 前先征得我同意）。`;
});
function select(sample) { note.value = sample[1]; status.value = ''; customized.value = true; }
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
    <p class="default-effect">{{ customized && note.trim() ? (english ? 'Your target and provider preferences are included in the prompt.' : '已附加你指定的平台与上传类型说明，可直接复制。') : (english ? 'One prompt to let your AI validate, package, and guide you through publishing to the Store.' : '复制一句话给你的 AI，它会自动读取发布规范、检查工程并引导你完成上传。') }}</p>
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
      <summary>{{ english ? 'Specify region or upload type?' : '想指定平台或上传类型？' }}</summary>
      <div class="customize-body">
        <div class="examples">
          <button
            v-for="sample in samples"
            :key="sample[0]"
            type="button"
            :class="{ 'is-active': note === sample[1] }"
            @click="select(sample)"
          >
            <span class="sample-title">{{ sample[0] }}</span>
            <small>{{ sample[2] }}</small>
          </button>
        </div>
        <label for="marketplace-note">{{ english ? 'Target type, provider, or project notes' : '补充目标类型、托管渠道或路径说明' }}</label>
        <textarea id="marketplace-note" v-model="note" rows="3" @input="status = ''; customized = true" />
        <small class="hint">{{ english ? 'Optional: leave blank for the general prompt, then click the copy button above.' : '选填：留空则使用通用提示词；修改后点击上方同一个复制按钮。' }}</small>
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
