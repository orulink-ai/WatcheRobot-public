# 软件与固件关联更新规则

当桌面软件应用需要搭配特定自定义固件使用时，两者通过 `app.json` 中的 `requires_firmware` 建立强关联。

## 1. `requires_firmware` 契约

- 纯软件应用可省略 `requires_firmware` 或设为 `{"mode": "not_required"}`。
- 依赖固件时，必须声明以下全部 5 个字段，且**严禁把固件 ZIP 直接放入软件应用仓库**：

```json
"requires_firmware": {
  "mode": "required",
  "firmware_id": "local.watcher_desktop_pet_usb",
  "version_spec": ">=0.3.0,<0.4.0",
  "recommended_version": "0.3.3",
  "tested_versions": ["0.3.3", "0.3.4"]
}
```

- `version_spec` 仅允许 `==`、`>=`、`<=`、`>`、`<` 与三段 `X.Y.Z` 版本号。
- `recommended_version` 以及 `tested_versions`（最多 100 个、不允许重复）中的每一项都必须满足 `version_spec`。

## 2. 同平台合入门禁（Hard Gate）

执行 `watcherobot app submit` 时，校验器会读取**同一 `--provider`（同一托管平台：`gitee` 或 `huggingface`）**已合入的 `firmware-list.json`：
- 必须存在一条**未撤回（`withdrawn != true`）**的记录同时匹配 `firmware_id`、`version == recommended_version` 且落入 `version_spec` 范围内。
- **不要求同一个账号**：只要托管在同一个平台且固件已收录进该平台的 `firmware-list.json`（无论是你自己发布的、官方固件，还是其他作者发布的固件），即可被软件应用引用；若位于另一个平台、尚未合入或已被标记 `withdrawn: true`，`app submit` 会直接失败拦截。

## 3. 三种更新场景的标准操作顺序

### 场景 A：只修改软件应用（兼容固件不变）
1. 保持 `requires_firmware` 指向**同一 Provider** 中已合入且未撤回的 `recommended_version`（如需补充新验证的已上架固件，可加入 `tested_versions`）。
2. 递增 `app.json` 的 `version`。
3. 依次执行 `watcherobot app check .` → `app publish` → `app submit`。

### 场景 B：只修改固件（向后兼容现有软件应用）
1. 递增固件 `version`（`X.Y.Z`，不可覆写已有版本号）。
2. 使用 `--mode full` 打包并执行 `firmware execute --action publish` → `submit`，等待维护者合入 `firmware-list.json`。
3. 只要现有软件应用的 `version_spec`（如 `>=0.3.0,<0.4.0`）已覆盖新补丁版本，用户即可直接刷入新版固件；如果同时希望把 `recommended_version` 升级到该版本，**等固件 PR 合入后再修改软件 `app.json` 提交**。

### 场景 C：破坏性联动更新，或替换已撤回（`withdrawn`）的固件
1. **第一步（必须先发固件并等合入）**：递增固件版本（如 `0.4.0`），以 `--mode full` 打包后执行 `publish` + `submit`，**等待目标 Provider 的 `firmware-list.json` PR 合入完成**。
2. **第二步（再发软件应用）**：更新软件 `app.json` 中的 `version`、`requires_firmware.version_spec`、`recommended_version` 与 `tested_versions`（确保不再引用 `withdrawn: true` 的版本），在**同一 Provider** 执行 `app check` → `app publish` → `app submit`。
