# 协议、安全护栏与硬件预算

## 1. 协议版本与方法

- **Streamable HTTP**：支持 `2025-03-26`、`2025-06-18`、`2025-11-25`（不接受 `2024-11-05`）；必选 `initialize`、`notifications/initialized`、`tools/list`、`tools/call`；可选终止 `DELETE`（携带 `Mcp-Session-Id`）；鉴权支持无鉴权或 `Authorization: Bearer <token>`；**禁用 HTTP 重定向**（`301`/`302`/`307`/`308` 直接失败）；建连 3 秒、单次请求 10 秒、单消息上限 **512 KB**。
- **原生受管 `stdio`**：支持 `2024-11-05`、`2025-03-26`、`2025-06-18`、`2025-11-25`；按需懒启动 + 300 秒空闲回收；首次探测 45 秒 / 刷新 30 秒 / 工具调用 12 秒；单帧上限 **512 KB**，保留最近 20 行脱敏 `stderr`。

## 2. `stdio` 安全护栏

- 首次运行必须经用户在安全确认框勾选授权。
- 每次派生前对 `(command, args, sorted_env_keys)` 校验 **SHA-256** 指纹。
- 环境变量写入 OS Keychain / Credential Manager（最多 32 项、单值 ≤ 1,024 字节、总 JSON ≤ 2,048 字节）。
- **危险环境变量黑名单**：拒绝 `LD_*`、`DYLD_*`、`BASH_FUNC_*`、`PATH`、`PATHEXT`、`COMSPEC`、`SYSTEMROOT`、`WINDIR`、`NODE_OPTIONS`、`PYTHONPATH`、`PYTHONSTARTUP`、`PYTHONHOME`、`GIT_SSH_COMMAND` 等注入键。

## 3. ESP32 预算、别名与 Schema 规范化

- **硬件预算**：单次局域网 RPC 上限 **64 KiB**；单条工具规范化体积 **≤ 5,984 字节**；硬件上限 128 个工具，推荐日常直出 **≤ 25 个**。
- **别名映射**：所有桌面工具映射为 `desktop_mcp_<provider>_<tool>_<6hex>`（桌面端截断 64 字符、ESP32 校验 **≤ 63 字符**，故 `<provider>` + `<tool>` 合计应 **≤ 43 字符**）。
- **Schema 规范化**：桌面端自动为 `description` 添加 `[<服务名> / <原工具名>] ` 前缀，并剥离 `$schema`、`$id`、`$comment`、`default`、`minLength`、`additionalProperties`、`propertyNames`、`unevaluatedProperties`、`patternProperties`、空 `required: []`、`±9007199254740991`，且不透传 `outputSchema`、`annotations` 与 `execution`。

## 4. 大规模工具集与混合 Tool Search 路由

- **直出模式（Direct）**：已启用工具 **≤ 20 个** 且目录 **≤ 48 KiB** → 全部直出，1 步直调。
- **混合模式（Hybrid）**：已启用工具 **> 20 个** 或目录 **> 48 KiB** → 最多 **12 个**高频置顶直出工具 + 2 个元网关工具（`desktop_mcp_search_tools`、`desktop_mcp_invoke_tool`），将总目录控制在 **≤ 48 KiB** 内（长尾工具通过本地 BM25 检索后调用，拼写误差可返回最多 3 个模糊候选自愈）。
