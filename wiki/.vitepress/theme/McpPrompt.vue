<script setup>
import { computed, onMounted, ref, watch } from 'vue';
const props = defineProps({ english: Boolean });
const origin = ref('');
const requirement = ref('');
const status = ref('');
const customized = ref(false);
const samples = computed(() => props.english ? [
  ['Local Notes & Files (Python stdio)', 'Build a local Python stdio MCP server that searches notes in a chosen folder and reads a to-do list.', 'Search folder notes · read to-dos'],
  ['Internal API Wrapper (Node.js stdio)', 'Build a Node.js stdio MCP server wrapping internal status query and job trigger APIs, reading secrets from environment variables.', 'Internal APIs · env credentials'],
  ['LAN Remote Service (Streamable HTTP)', 'Build a Python FastMCP Streamable HTTP server exposing status and task tools protected by a Bearer token.', 'FastMCP HTTP · Bearer token'],
  ['Wrap an Existing CLI Script', 'Wrap an existing local Python or shell CLI script as a standard stdio MCP server while keeping all logs on stderr.', 'Wrap CLI script · stderr logs'],
] : [
  ['本地文件与笔记助手（Python stdio）', '创建一个本地 Python stdio MCP 服务，提供查询本机指定目录笔记和读取待办事项的工具。', '查询目录笔记 · 读取待办'],
  ['内部接口封装（Node.js stdio）', '创建一个基于 Node.js stdio 的 MCP 服务，封装团队内部状态查询与任务触发接口，密钥通过环境变量读取。', '内部 API 封装 · 环境变量鉴权'],
  ['局域网远程服务（Streamable HTTP）', '创建一个 Python FastMCP Streamable HTTP 服务，提供受 Bearer Token 保护的本地状态查询与任务接口。', 'FastMCP HTTP · Bearer Token'],
  ['把已有命令行脚本包装成 MCP', '把本机已有的 Python 或 Shell 命令行脚本包装成标准 stdio MCP 服务，确保所有日志只写 stderr。', '包装现有 CLI · stderr 日志'],
]);
watch(() => props.english, () => {
  requirement.value = samples.value[0][1];
  status.value = '';
  customized.value = false;
}, { immediate: true });
onMounted(() => { origin.value = window.location.origin; });
const prompt = computed(() => !origin.value || !requirement.value.trim() ? '' : props.english
  ? `Download ${origin.value}/downloads/watche-custom-mcp.zip, extract the complete bundle and read watche-custom-mcp/SKILL.md. Follow the skill to build and verify a custom MCP server for WatcheRobot with this requirement: ${requirement.value.trim()} Run local protocol checks, output the mcp.json snippet, and explain how to import and sync it in Watcher Desktop; ask before running risky actions or opening network ports.`
  : `请下载 ${origin.value}/downloads/watche-custom-mcp.zip，解压完整文件并读取 watche-custom-mcp/SKILL.md。按 Skill 流程帮我为 WatcheRobot 开发并验证自定义 MCP 服务，需求是：${requirement.value.trim()} 完成本地协议自检、输出 mcp.json 配置，并说明如何在 Watcher Desktop 中导入同步；执行高风险操作或开放端口前先征得我同意。`);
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
    <p class="default-effect">{{ customized ? (english ? 'Your custom MCP scenario is ready to copy.' : '已使用你修改的 MCP 场景，可直接复制。') : (english ? 'Default scenario: a local Python stdio MCP server that searches notes and reads to-dos.' : '默认示例：创建一个本地 Python stdio MCP 服务，查询目录笔记与待办事项。') }}</p>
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
      <summary>{{ english ? 'Want a different MCP scenario?' : '想换成别的 MCP 场景？' }}</summary>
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
        <label for="mcp-requirement">{{ english ? 'Your MCP requirement' : '你的 MCP 需求' }}</label>
        <textarea id="mcp-requirement" v-model="requirement" rows="3" @input="status = ''; customized = true" />
        <small class="hint">{{ english ? 'Edit here, then click the same copy button above.' : '修改后使用上方同一个复制按钮。' }}</small>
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
