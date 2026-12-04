# 常见报错与排障

| 报错 / 现象 | 原因 | 排查与解决 |
| --- | --- | --- |
| `Required firmware must be reviewed in the same provider first` | `requires_firmware` 指定的 `firmware_id` / `recommended_version` 尚未在**同一 Provider** 的 `firmware-list.json` 合入，或已被标记 `withdrawn: true` | 核对固件与软件是否使用同一 `--provider`（`gitee` 或 `huggingface`）；等待固件 PR 合入（或先上架未撤回的新固件版本）后再执行 `app submit` |
| `catalog_pr_conflict` | 广场清单仓库已存在同一应用/固件的另一个 commit 的未关闭 PR | 等待旧 PR 合入或关闭；若需复用已打开 PR，请显式传入相同的 `--commit <40位SHA>` |
| `fork_sync_required` | Gitee 账号下 fork 的 `watcherobot-app-store` 落后于上游仓库 | 在 Gitee 页面同步你的 `watcherobot-app-store` fork 分支后重新执行 `submit` |
| `host_compatible` 警告或 `supported_host_platforms` 报错 | `app.json` 填写了 `linux`、存在重复项，或用户当前系统不在声明列表中 | `supported_host_platforms` 仅支持 `"windows"` 与 `"macos"`，按实测通过的系统声明 |
| `app_content_forbidden` | 软件应用目录包含符号链接（symlink） | 删除符号链接或替换为常规文件后再执行 `app check` |
| `firmware execute` 缺少 `--request-json` 报错 | `publish` / `submit` / `withdraw` 均需要通过 `--request-json` 传参 | 按 `firmware-app.md` 传入对应的 `package_path`、`publication_key` 或 `firmware_id`+`version` JSON |
| 固件校验失败（非 full / 版本格式错误） | 本地使用了 `application` 模式打包、根目录含额外文件、或版本号含预发布后缀 | 重新执行 `watcherobot firmware prepare ... --mode full`，移除额外文件，使用三段整数 `X.Y.Z` 版本号 |
