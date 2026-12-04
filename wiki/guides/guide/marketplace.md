---
pageClass: agent-onboarding
---

[English](../en/guide/marketplace.md) | 简体中文

# 应用与固件广场上传指南

想把写好的桌面 Python 应用或 ESP32-S3 固件分享到 **WatcheRobot 应用与固件广场**？把下面的 Skill 提示词交给你的 AI 工具，它会按规范帮你检查、打包并提交上传。

## 01 · 提前准备账号与文件 {#prepare}

::: tip 按所在地区提前注册托管账号
- **中国内地用户**：提前注册 **[Gitee](https://gitee.com/)** 账号，发布时选择 Gitee 渠道。
- **海外用户**：提前注册 **[Hugging Face](https://huggingface.co/)** 账号，发布时选择 Hugging Face 渠道。
- **软件与固件有关联**：如果软件应用依赖某款固件，**两者只需位于同一托管平台**（同在 Gitee 或同在 Hugging Face），**不需要同一个账号**（例如可以引用官方或其他作者在该平台已上架的固件）。
- **确认通知邮箱可用**：提交后会生成公开审核 PR，审核通过、合入或退回修改意见都会通过平台消息和**账号绑定邮箱**通知，请确保邮箱可正常收信。
:::

开始前先准备好待上传内容：
- **软件应用**：包含应用清单（`app.json`）与入口脚本（`app.py`）的项目文件夹（支持 Windows 与 macOS、Python 3.10–3.12）。
- **固件应用**：ESP32-S3 的 ESP-IDF 编译构建目录或构建压缩包（广场固件仅支持电脑 USB 串口线刷，暂不支持 OTA）。

还没有开始开发？先到[开发方式总览](develop.md)选择开发路线（新手推荐[用 AI Agent 创建应用](create-with-agent.md)）。

## 02 · 一句话交给 AI 辅助上传 {#ai-upload}

<MarketplacePrompt />

::: details 下载失败怎么办
[下载 Skill 完整压缩包](/downloads/watche-store-publish.zip)，解压后把本地 `watche-store-publish` 文件夹交给 AI，让它读取其中的 `SKILL.md` 与 `references` 参考目录。

也可以<a href="/downloads/watche-store-publish/SKILL.md" download>查看 SKILL.md</a>，但单个文件不包含完整参考规范，无法替代完整压缩包。
:::

## 03 · 上传要求与关联更新 {#rules}

### 软件应用上传要求 {#software-rules}

- **支持平台与运行环境**：仅支持 **Windows** 和 **macOS** 桌面端（暂不支持 Linux），Python 版本为 3.10–3.12。
- **项目体积与内容**：目录需包含应用清单（`app.json`）和入口脚本（`app.py`），总文件数不超过 1,000 个、体积不超过 100 MB，且不能包含软链接或密钥配置文件。
- **依赖与资料**：运行所需的三方依赖须写在应用清单中，提交审核前请填好应用简介和作者；不要把固件压缩包直接塞进软件目录。
- **基本流程**：本地校验 → 登录账号并上传制品（先在你的托管仓库公开）→ 提交 PR 审核是否收录进应用与固件广场目录。

::: warning 上架提醒：自带界面请由应用启动后自行打开
Watcher Desktop 和 SDK **不会**自动为 Python 应用生成或弹出交互界面。如果你的应用带有本地网页控制台或桌面图形窗口，请在应用启动就绪后**自行自动打开界面**（例如自动用默认浏览器打开本机页面，或直接拉起窗口），让用户从应用广场启动后立刻就能操作，并在退出时干净关闭回收。
:::

### 固件应用上传要求 {#firmware-rules}

- **硬件与烧录方式**：仅支持 **ESP32-S3** 芯片（WatcheRobot 标准版为 32 MB 闪存），需注明适配机型与硬件版本；社区上传的固件仅支持通过电脑 USB 线刷（暂不支持 OTA）。
- **完整安装包**：必须打包成包含引导程序、分区表和主程序的完整固件包（压缩包不超过 100 MB），不能夹带多余文件或自定义脚本。
- **版本号规则**：使用三段纯数字版本号（如 0.1.0，不支持测试后缀）；已发布的版本不能覆盖，修改后需升级版本号再传。
- **基本流程**：打包与离线校验 → 上传固件包（先在你的托管仓库公开）→ 提交 PR 审核是否收录进应用与固件广场目录。

### 软件与固件关联更新规则 {#linked-rules}

- **只改软件，或向后兼容地小改固件**：各自升级版本号并独立提交审核即可。
- **软件需要新版固件，或替换已下架固件**：**必须先上传并提交固件、等待广场审核合入后，再提交关联的软件应用**；两者只需托管在同一个平台（同在 Gitee 或同在 Hugging Face），不要求同一个发布账号。

### 命名、图标、展示素材与审核通知 {#asset-rules}

- **命名规范**：应用或固件的唯一标识仅用小写字母、数字及点、短横线或下划线（1–64 个字符），展示名称直接体现用途；托管仓库会按标准前缀自动创建。
- **图标规范**：软件应用可在根目录提供图标文件（推荐使用 `icon.svg`，未提供时使用官方默认图标）；固件包可在清单中嵌入小型图标（不超过 16 KB）。
- **商品展示素材**：提交审核前填好一句话简介和作者名称，并在项目 `README.md` 中写清功能亮点、使用步骤和效果截图，方便用户与审核人员快速预览。
- **发布可见性与 PR 邮箱通知**：**上传发布**会先在你的个人托管仓库或数据集公开制品，而随后自动发起的公开 PR **审核决定的是是否收录进应用与固件广场目录**；维护者审核通过并合入，或提出修改建议时，平台会通过 **PR 评论与账号绑定邮箱通知审核结果**。

## 04 · 手动 CLI 与字段参考（可选） {#manual-reference}

如果你不通过 AI 工具，而是自己执行命令行或核对字段规范，可展开下方参考（也可在 Watcher Desktop 的广场界面直接操作）：

::: details 软件应用 `app.json` 与上传命令
- **快照限制**：根目录含 `app.json` + `app.py`；最多 **1,000 个文件 / 100 MiB**；禁止符号链接（会触发 `app_content_forbidden`）；运行时仅从 `app.json.dependencies` 安装依赖（忽略 `requirements.txt` / `pyproject.toml`）。
- **字段要求**：`schema_version: 2`（也支持 `3`），`supported_host_platforms` 仅限 `["windows"]`、`["macos"]` 或两者；提交审核前必须填好非空 `description` 与 `author`。

```bash
watcherobot app check .
watcherobot app login --provider gitee   # 或 huggingface
watcherobot app publish . --provider gitee
watcherobot app submit . --provider gitee --commit <40位SHA>
```
:::

::: details 固件 `firmware.json` 与打包上传命令
- **`mode == "full"` 要求**：ZIP **≤ 100 MiB**（解压后 **≤ 128 MiB**，3–128 个条目），根目录仅允许 `firmware.json`、`flash_args.txt`、4096 字节对齐的 `.bin` 分段（含 `0x0` bootloader）及 `partition_table`（`schema_version: 2` 必填）。
- **关键字段**：`chip: "esp32s3"`、`version` 必须为三段整数 `v?X.Y.Z`（不支持预发布后缀）、`flash_size`（WatcheRobot 为 `33554432`）、`skus`、`hardware_revisions`、`segments`；可选 `icon_data_url`（≤ 16 KiB）。

```bash
# 1. 离线打包（输出 package_path：./fw-cache/<sha256>.zip）
watcherobot firmware prepare ./build --cache-root ./fw-cache --mode full \
  --id my_custom_fw --name "My Firmware" --version 0.1.0 --description "固件说明"

# 2. 离线校验
watcherobot firmware check ./fw-cache/<sha256>.zip

# 3. 上传并提交清单 PR（需先执行 watcherobot app login --provider gitee）
watcherobot firmware execute --action publish --provider gitee \
  --cache-root ./fw-cache --store-root ./fw-store \
  --request-json '{"package_path":"./fw-cache/<sha256>.zip"}'

watcherobot firmware execute --action submit --provider gitee \
  --cache-root ./fw-cache --store-root ./fw-store \
  --request-json '{"publication_key":"<64位sha256>"}'

# 如需撤回旧版本（标记 withdrawn: true）
watcherobot firmware execute --action withdraw --provider gitee \
  --cache-root ./fw-cache --store-root ./fw-store \
  --request-json '{"firmware_id":"my_custom_fw","version":"0.1.0"}'
```
:::

::: details 关联字段 `requires_firmware` 与常见排障
- **严禁将固件 ZIP 放进软件应用仓库**。关联固件时需在 `app.json` 填写全部 5 个字段（`version_spec` 仅支持 `==`、`>=`、`<=`、`>`、`<` 与三段版本号）：

```json
"requires_firmware": {
  "mode": "required",
  "firmware_id": "local.watcher_desktop_pet_usb",
  "version_spec": ">=0.3.0,<0.4.0",
  "recommended_version": "0.3.3",
  "tested_versions": ["0.3.3", "0.3.4"]
}
```

| 报错 / 现象 | 原因 | 解决方法 |
| --- | --- | --- |
| `Required firmware must be reviewed in the same provider first` | 关联固件尚未在**同一 Provider** 的 `firmware-list.json` 合入，或已被标为 `withdrawn` | 确认固件与软件使用相同的 `--provider`，等固件 PR 合入后再 `app submit` |
| `catalog_pr_conflict` | 清单仓库已有同应用/固件其他 commit 的待审 PR | 等待或关闭旧 PR，或传入相同的 `--commit` 复用 PR |
| `fork_sync_required` | Gitee 下 fork 的 `watcherobot-app-store` 落后上游 | 在 Gitee 同步 fork 到上游最新提交后重试 |
| `host_compatible` / `supported_host_platforms` 报错 | 声明了 `linux`、重复项或用户系统未在支持列表内 | 仅声明实测通过的 `"windows"` / `"macos"` |
:::
