---
name: watche-store-publish
description: 根据用户目标与所在地区，协助校验、打包并上传 WatcheRobot 桌面软件应用、ESP32-S3 固件或联动更新到应用与固件广场（Gitee / Hugging Face）。
---

# WatcheRobot 应用与固件广场上传

目标：帮助开发者完成 **WatcheRobot 应用与固件广场**的发布准备、离线校验、版本打包与提交审核（支持软件应用、ESP32-S3 完整固件包，以及软件 + 固件联动更新）。

## 按这五步执行

1. **先确认地区、托管渠道与上传类型。**
   - 询问用户所在地区与对应账号：
     - **中国内地**：使用 **`gitee`**（清单仓库 `orulink-sz/watcherobot-app-store`）；若尚未注册，提醒先注册 [Gitee](https://gitee.com/) 账号。
     - **海外**：使用 **`huggingface`**（清单仓库 `Orulink/watcherobot-app-store`）；若尚未注册，提醒先注册 [Hugging Face](https://huggingface.co/) 账号。
     - **通知邮箱提醒**：提醒用户确认该 Gitee / Hugging Face 账号已绑定可正常接收邮件的邮箱，审核结果会通过 PR 评论和绑定邮箱发送。
   - **重要约束**：必须显式指定 `--provider`（不会自动按地区切换）；若软件应用依赖指定固件，**软件与固件必须在同一个托管平台（同在 `gitee` 或同在 `huggingface`）**，不要求使用同一个账号，只要该平台清单中已合入且未撤回对应固件版本即可。
   - 确认本次上传目标：
     - **(A) 软件应用**：根目录含 `app.json` + `app.py` 的桌面 Python 应用
     - **(B) 固件应用**：ESP32-S3（ESP-IDF `build/` 或构建压缩包），**必须打包为 `--mode full` 完整安装包**
     - **(C) 软件 + 固件关联更新**：软件的 `app.json` 含 `requires_firmware`；**必须先读 [关联更新规则](references/linked-updates.md)**，严格先提交并等待固件 PR 合入 `firmware-list.json`，再提交软件应用。
2. **只读取本次所需的参考文档。**
   - 软件应用：读 [软件应用规范](references/software-app.md)
   - 固件应用：读 [固件应用规范](references/firmware-app.md)
   - 软件 + 固件存在关联：再读 [关联更新规则](references/linked-updates.md)
   - 遇到报错：查 [常见报错排障](references/troubleshooting.md)
3. **先完成本地离线校验与打包（不触发网络发布）。**
   - 核对命名、图标与展示素材：确认 `id` 仅含小写字母/数字/`.`/`-`/`_`（1–64 字符）、`name` 清晰体现用途；软件应用核对图标（推荐 `icon.svg`）及 `README.md` 中的功能亮点、使用步骤与效果截图。
   - 软件应用：核对 `app.json`（`schema_version: 2` 或 `3`、`supported_host_platforms` 仅限 `windows`/`macos`、非空 `description` 与 `author`、`dependencies` 无 URL/本地路径覆盖 `watcherobot`、无符号链接），运行 `watcherobot app check .`。若应用自带本地 Web 页面或桌面 GUI（Watcher Desktop 与 SDK 不会自动弹出自定义 UI），确认应用会在服务就绪后自行打开界面且不阻塞 `shutdown_requested` 与离线 `app check`。
   - 固件应用：核对 `chip: "esp32s3"`、`version` 为三段整数 `v?X.Y.Z`（无预发布后缀），运行 `watcherobot firmware prepare <source> --cache-root <dir> --mode full ...` 与 `watcherobot firmware check <package_path>`。
4. **执行发布或提交 PR 前，必须先征得用户明确同意。**
   - `publish` 会先在用户自己的托管仓库或数据集**公开上传制品**，而 `submit` 会向广场清单仓库提交**公开审核 PR**（由维护者审核是否收录进应用与固件广场目录）；`withdraw` 也会提交清单 PR。在本地校验通过后，向用户汇报检查结果、目标 `--provider`、目标仓库与版本号，**确认后再执行**。
   - 若尚未登录目标平台，先执行 `watcherobot app login --provider <gitee|huggingface>`。
5. **交付结果与后续状态。**
   - 明确给出已生成的仓库地址、不可变版本号 / 40 位 commit SHA / `publication_key` 或清单 PR 链接，并告知用户审核通过/合入或修改建议会通过 Hugging Face / Gitee PR 与账号绑定邮箱通知。
   - 若属于关联更新且固件 PR 尚未合入，提醒用户等待维护者合入 `firmware-list.json` 后再执行 `app submit`。

## 必须守住的规则

- **宿主机与芯片边界**：软件应用仅支持 `windows` / `macos`（不支持 `linux`），Python `>=3.10,<3.13`（由 Watcher Desktop 内置托管 Python 与 `uv` 运行时执行）；固件仅支持 `esp32s3` 与 USB 串口烧录（`ota_supported: false`）。
- **禁止将固件包打入软件仓库**：关联固件必须独立发布到同 Provider 的固件仓库并通过 `requires_firmware` 引用。
- **不覆盖已发布固件版本**：同一固件版本号不可覆写不同内容，修改固件必须递增三段版本号。
- **不把令牌或 `.env` 写入源码或日志**：保持工作区干净，不泄漏 Gitee / Hugging Face 凭据。
