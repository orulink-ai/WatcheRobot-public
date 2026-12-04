# 固件应用上传规范

适用于将 ESP32-S3 设备端固件打包并发布到 WatcheRobot 应用与固件广场（对应 `watcherobot firmware ...` 与 Watcher Desktop 广场界面底层 `watcher-distribution firmware ...`）。

## 1. 目标平台与包格式硬性要求

- **目标芯片与 Flash**：仅支持 `chip: "esp32s3"`；`flash_size` 支持 `4 MiB`、`8 MiB`、`16 MiB` 或 `32 MiB`（WatcheRobot 为 `32 MiB` / `33554432`）。
- **烧录通道**：社区/第三方上传固件在清单中标记 `ota_supported: false`，仅支持通过 Watcher Desktop **USB 串口烧录**。
- **必须为 `mode == "full"` 完整包**：与本地纯应用升级（`application` 模式）不同，上架广场的固件 ZIP 必须包含完整刷机镜像：
  - ZIP 大小 **≤ 100 MiB**、解压后 **≤ 128 MiB**、条目数 **3–128 个**。
  - ZIP 根目录只能包含 `firmware.json`、`flash_args.txt`、声明的 `.bin` 分段以及可选的 `partition_table`（禁止夹带未声明文件或脚本）。
  - 必须包含 `0x0` 偏移 bootloader、分区表分段与主应用 `.bin`（`schema_version: 2` 要求根目录显式附带 `partition_table`）；所有分段偏移须按 **4096 字节对齐**且互不重叠，并与 `flash_args.txt` 及 ESP32-S3 镜像校验和/SHA-256 一致。

## 2. `firmware.json` 字段规范

- **必填字段**：
  - `schema_version`：`1` 或 `2`
  - `id`：`^[a-z0-9][a-z0-9._-]{0,63}$`
  - `name`：≤ 128 字符
  - `version`：`v?X.Y.Z`（三段整数，**不支持预发布后缀**如 `-alpha.1`）
  - `chip`：`"esp32s3"`
  - `skus`：1–64 个型号字符串（如 `["WatcheRobot"]`）
  - `hardware_revisions`：1–64 个硬件版本字符串（如 `["unknown"]` 或具体板卡版本）
  - `flash_size`：整数（字节，如 `33554432`）
  - `segments`：`[{path, offset, size, sha256}]`
- **可选字段**：
  - `partition_table`（`schema_version: 2` 时必填）
  - `description`（≤ 2048 字符）、`author`（≤ 128 字符）、`notes`（≤ 4000 字符）、`inference_model`（≤ 128 字符）
  - `icon_data_url`：内联 `data:image/...;base64,...`，**≤ 16 KiB**

## 3. 远端仓库布局

- **`gitee`**：公开仓库 `<user>/WatcherRobot-Firmware-<firmware_id>`，包含 `versions/<X.Y.Z>/manifest.json`、Tag/Release `v<X.Y.Z>`（正文含 `"WatcherRobot firmware SHA256: <sha256>"`）及 `firmware.zip` 附件。
- **`huggingface`**：公开 Dataset `<user>/WatcherRobot-Firmware-<firmware_id>`，包含 `versions/<X.Y.Z>/firmware.zip` 与 `versions/<X.Y.Z>/release.json`。

## 4. 打包、校验、发布与撤回命令

CLI 调用需先通过 `watcherobot app login --provider <gitee|huggingface>` 登录：

```bash
# 1. 从 ESP-IDF build/ 目录或构建 ZIP 离线生成 full 模式固件包
#    输出 package_path：<cache-root>/<sha256>.zip（注意文件名是 SHA-256，不是 id-version.zip）
watcherobot firmware prepare ./build --cache-root ./fw-cache --mode full \
  --id my_custom_fw --name "My Firmware" --version 0.1.0 --description "固件说明"

# 2. 离线校验固件 ZIP（传入第 1 步返回的 package_path）
watcherobot firmware check ./fw-cache/<sha256>.zip

# 3. 上传发布版本化固件（会先在你的公开仓库/Dataset 发布制品，版本不可覆写；自动匿名回拉校验后再写入 publications/<sha256>.json）
watcherobot firmware execute --action publish --provider gitee \
  --cache-root ./fw-cache --store-root ./fw-store \
  --request-json '{"package_path":"./fw-cache/<sha256>.zip"}'

# 4. 提交固件清单 PR 到 firmware-list.json（决定是否收录进应用与固件广场目录；publication_key 为 publish 返回的 64 位 SHA-256）
watcherobot firmware execute --action submit --provider gitee \
  --cache-root ./fw-cache --store-root ./fw-store \
  --request-json '{"publication_key":"<64位sha256>"}'

# 5. 如需下架已上架版本（提交 PR 标记 withdrawn: true，不删除历史哈希）
watcherobot firmware execute --action withdraw --provider gitee \
  --cache-root ./fw-cache --store-root ./fw-store \
  --request-json '{"firmware_id":"my_custom_fw","version":"0.1.0"}'
```
