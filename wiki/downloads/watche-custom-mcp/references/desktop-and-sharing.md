# Watcher Desktop 接入、分享与排障

## 1. 本地自测与导入 Watcher Desktop

- **本地 `stdio` 自测**：通过 `printf ... | python -u /path/to/server.py` 依次发送 `initialize`、`notifications/initialized`、`tools/list`、`tools/call`，确认 `stdout` 仅输出 3 行紧凑 JSON 且诊断都在 `stderr`。
- **Watcher Desktop 导入并接入 AI 对话模式**：通过手机端 **WatcheRobot App** 给机器人扫码配网时会自动完成账号绑定；随后确保**同区域的 Watcher Desktop 与手机扫码登录同一个 WatcheRobot 账号、电脑与机器人处于同一局域网并保持在线**即可自动建立局域网加密连接，**无需将机器人切到 Desktop Link 模式或输入六位配对码**（Desktop Link 仅用于 Python SDK 或独立桌面应用）。再打开 Watcher Desktop 的 **AI 工具** → **添加 MCP**，粘贴 `mcp.json`（或填 `stdio` 表单 / Streamable HTTP URL + Bearer Token）→ 点击**验证并添加** → 点击**同步工具**直到顶部状态变为**已同步到云端**。机器人内置的 **AI 对话模式**会在空闲时自动刷新工具目录（或退出重进 **AI 对话**立即生效），随后直接在 **AI 对话模式**中开口触发工具即可完成验收。
- **5 个内置精选社区预设**：`Filesystem`（`npx`）、`Fetch`（`uvx`）、`Memory`（`npx`）、`Time`（`uvx`）、`GitHub`（`npx`），全部启用共 **22 个**默认高频工具——已超过 **20 个**直出阈值，会自动切入**混合 Tool Search 路由**（最多 12 个置顶直出工具 + 通过 `desktop_mcp_search_tools` / `desktop_mcp_invoke_tool` 检索调用其余工具）；若希望全部启用工具保持 1 步直出，需将总启用数控制在 **≤ 20 个**（且目录 **≤ 48 KiB**）。

## 2. 如何分享给他人（无专用 MCP 商店 CLI）

WatcheRobot 应用与固件广场目前仅收录桌面 Python 应用与 ESP32-S3 固件，**不收录独立 MCP 条目**。分享自定义 MCP 可选：

1. **发布到 npm / PyPI（推荐社区通用工具）**：让其他用户通过 `npx` 或 `uvx` 一行 `mcp.json` 直接拉起。
2. **部署为带鉴权的远程 Streamable HTTP 服务**：前置 HTTPS 与 Bearer Token 鉴权，把连接 URL 和 Token 发给团队成员导入 Watcher Desktop（如需把服务器或容器内 `stdio` 暴露为 HTTP，可使用 `supergateway` 或 `mcp-proxy` 桥接）。
3. **开源 Git 仓库**：附带安装步骤与脱敏 `mcp.json` 模板。

## 3. 常见报错速查

| 报错 | 处理方式 |
| --- | --- |
| `stdio_handshake_failed` / `stdio_crash_backoff` | 检查脚本是否向 `stdout` 打印了日志，确保日志全部写入 `stderr` |
| `stdio_forbidden_env_key` | 移除 `PATH`、`NODE_OPTIONS`、`PYTHONPATH`、`LD_*` 等受限环境变量 |
| `MCP server returned HTTP 301 / 302 / 307 / 308` | 填写最终精确 URL（如补全末尾 `/mcp/`），关闭服务端重定向 |
| `MCP response is too large` | 缩减返回值至轻量文本/JSON（远低于 64 KiB 上限） |
| 机器人看不到工具 | 核对已用 App 扫码完成配网并登录同一区域同一个 WatcheRobot 账号、电脑与机器人同局域网在线（无需 Desktop Link 配对）；海外版（Xiaozhi）在直出模式下若单工具 > 5,984 字节或别名 > 63 字符会静默忽略桌面目录，混合模式下超限项不置顶但仍可用 `desktop_mcp_search_tools` / `desktop_mcp_invoke_tool` 检索调用（国内版 JoyInside 超 5,984 字节只要 ≤ 64 KiB 仍可**单独成页**下发）；点击**同步工具**确认状态变为**已同步到云端**，空闲等待刷新或重进 **AI 对话模式** |
