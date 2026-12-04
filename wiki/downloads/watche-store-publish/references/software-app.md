# 软件应用上传规范

适用于发布电脑端 Python Application 到 WatcheRobot 应用与固件广场（或通过 Watcher Desktop 广场界面触发 `watcher-distribution app ...`）。

## 1. 托管平台与宿主机支持

- **托管渠道（显式 `--provider`）**：
  - `gitee`（中国内地推荐）：清单仓库 `orulink-sz/watcherobot-app-store`，应用仓库 `<user>/WatcherRobot-<app_id>`，通过 `watcherobot app login --provider gitee`（或 `--token-stdin`）登录。
  - `huggingface`（海外推荐）：清单仓库 `Orulink/watcherobot-app-store`，应用 Space `<user>/WatcherRobot-<app_id>`，通过 `watcherobot app login --provider huggingface`（HF OAuth Device Flow）登录。
- **宿主机限制**：`supported_host_platforms` 仅接受 `["windows"]`、`["macos"]` 或 `["windows", "macos"]`（非空且不重复；**不支持 `linux`**）。Watcher Desktop 会校验 `host_compatible`，在未声明的系统上安装前提示警告。
- **Python 运行时**：`>=3.10,<3.13`（Watcher Desktop 内置运行时锁定 Python `3.12.13` + `uv 0.11.16`）。

## 2. 项目结构与文件限制

- 根目录必须包含 `app.json` 与 `app.py`（可用 `watcherobot app init <dir>` 生成含 `README.md`、`icon.svg`、`.gitignore` 的模板）。
- **快照上限**：最多 **1,000 个文件**、总大小 **≤ 100 MiB**。
- **自动忽略项**：`.git`、`.hg`、`.svn`、`.venv`、`venv`、`env`、`__pycache__`、`.pytest_cache`、`.mypy_cache`、`.ruff_cache`、`build`、`dist`、`*.egg-info`、`.DS_Store`、`Thumbs.db`、`pyvenv.cfg`、`.pyc`/`.pyo`/`.pth`、`.env` / `.env.*`（`.env.example` 除外）以及 `.watcherignore` 匹配文件。
- **禁止符号链接**：目录内若存在 symlink，将直接触发 `app_content_forbidden` 校验失败。
- **依赖安装规则**：运行时**仅从 `app.json.dependencies` 安装**（PEP 508 字符串数组），忽略 `requirements.txt` 与 `pyproject.toml`；禁止通过 URL 或本地路径覆盖 `watcherobot` 包。
- **自定义 UI 自启规则**：Watcher Desktop 与 SDK **不会自动创建或弹出自定义界面**。若 Python 应用包含本地 Web UI（如监听 `127.0.0.1`）或桌面窗口，应在服务/窗口绑定就绪后由应用自行打开（例如使用 `webbrowser.open`，确保不阻塞 `shutdown_requested` 且不影响离线 `watcherobot app check`），并在退出时干净关闭。
- 上传 Hugging Face 时，工具会在远端副本的 `README.md` 注入 `sdk: static`（不改写本地文件）。

## 3. `app.json` 字段规范

广场标准为 **`schema_version: 2`**（也支持 `schema_version: 3`，将 `requires_watcherobot` 替换为 `requires_sdk` 与 `requires_daemon: {"application_protocol": "<specifier>"}`）；任何未知字段都会被拒绝。

```json
{
  "schema_version": 2,
  "id": "my_watcher_app",
  "name": "My Watcher App",
  "version": "0.1.0",
  "description": "一句话说明应用功能",
  "author": "your-name",
  "requires_watcherobot": ">=0.1.12,<0.2.0",
  "dependencies": [],
  "supported_host_platforms": ["windows", "macos"],
  "icon": "icon.svg"
}
```

- **本地 & 上架必填**：`schema_version`、`id`（1–64 字符 `^[a-z0-9][a-z0-9._-]{0,63}$`）、`name`、`version`（3 段语义化版本）、`requires_watcherobot`（PEP 440 范围，需覆盖当前 SDK）、`dependencies`、`supported_host_platforms`。
- **`submit` 必填（本地调试可选）**：非空 `description` 与 `author`。
- **可选字段**：`icon`（应用根目录内的相对常规文件路径，推荐 `icon.svg`，缺省回退默认图标）、`requires_firmware`（详见 [linked-updates.md](linked-updates.md)）。
- **展示素材与审核通知**：提交前在 `README.md` 写明功能亮点、使用步骤与效果截图；`publish` 会先在你的公开仓库发布代码快照，`submit` 则向 Gitee / Hugging Face 清单仓库发起公开 PR（由维护者审核是否收录进广场目录），审核通过合入或退回修改意见会通过 PR 评论和账号绑定邮箱发送通知。

## 4. 四步命令流程

```bash
# 1. 本地离线校验（零网络请求）
watcherobot app check .

# 2. 登录目标托管平台
watcherobot app login --provider gitee

# 3. 上传代码快照（返回 repo_id 与 40 位不可变 commit SHA；不修改广场清单）
watcherobot app publish . --provider gitee

# 4. 提交广场清单 PR（核验 description/author/icon、远端一致性与 requires_firmware）
watcherobot app submit . --provider gitee --commit <40位SHA>
```
