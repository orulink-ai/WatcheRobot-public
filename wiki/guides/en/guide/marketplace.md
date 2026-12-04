---
pageClass: agent-onboarding
---

English | [简体中文](../../guide/marketplace.md)

# App & Firmware Store Publishing Guide

Ready to share your desktop Python app or ESP32-S3 firmware on the **WatcheRobot App & Firmware Store**? Copy the Skill prompt below to your AI coding tool so it can validate, package, and submit your release for you.

## 01 · Prepare your account and files {#prepare}

::: tip Register the right hosting account for your region
- **Mainland China:** Register a **[Gitee](https://gitee.com/)** account and select Gitee when publishing.
- **Overseas:** Register a **[Hugging Face](https://huggingface.co/)** account and select Hugging Face when publishing.
- **Linked app + firmware releases:** When a software app depends on firmware, **both only need to be on the same hosting platform** (both on Gitee or both on Hugging Face)—they do **not** need to be under the same account (for example, an app can depend on official or another author's listed firmware on that platform).
- **Check your notification email:** Submitting opens a public review PR, and approvals, merges, or revision requests are sent via platform updates and **your account's registered email**, so make sure that inbox is reachable.
:::

Have your release files ready:
- **Software app:** A project folder containing the app manifest (`app.json`) and entry script (`app.py`), targeting Windows or macOS on Python 3.10–3.12.
- **Firmware package:** An ESP32-S3 ESP-IDF build folder or build archive (Store firmware supports USB serial flashing from a computer only, not OTA).

Haven't built an app yet? Pick a path from the [Development Overview](develop.md) (beginners should start with [Create an app with an AI agent](create-with-agent.md)).

## 02 · Let an AI agent publish for you {#ai-upload}

<MarketplacePrompt english />

::: details What if the download fails?
[Download the complete Skill ZIP](/downloads/watche-store-publish.zip), extract it, and hand the local `watche-store-publish` folder to your AI so it can read `SKILL.md` and `references/`.

You can also <a href="/downloads/watche-store-publish/SKILL.md" download>view SKILL.md</a> directly, though a single file cannot replace the full bundle. (Reference files inside the bundle are written in Chinese; your AI can read or translate them as needed.)
:::

## 03 · Upload Requirements & Linked Updates {#rules}

### Software App Upload Requirements {#software-rules}

- **Supported platforms & runtime:** Supports **Windows** and **macOS** desktop hosts only (Linux is not supported), running Python 3.10–3.12.
- **Package size & contents:** Must include the manifest (`app.json`) and entry script (`app.py`), stay within 1,000 files and 100 MB, and contain no symlinks or secret config files.
- **Dependencies & metadata:** Declare all third-party packages inside the app manifest, fill in a description and author name before submitting, and never bundle firmware archives inside the software folder.
- **Basic flow:** Validate locally → sign in and publish the artifact (made public in your hosting repo first) → submit a PR to review listing in the Store catalog.

::: warning Publishing reminder: auto-open your own UI on startup
Watcher Desktop and the SDK do **not** create or pop open custom UIs automatically. If your Python app includes a local web control page or desktop window, make the app **open it automatically** once startup is ready (for example, opening your local page in the default browser or showing the window directly) so users launching from the Store can interact right away, and shut down cleanly on exit.
:::

### Firmware App Upload Requirements {#firmware-rules}

- **Hardware & flashing:** Supports **ESP32-S3** chips only (standard WatcheRobot uses 32 MB flash), with compatible models and hardware revisions declared; community uploads flash over computer USB only (no OTA).
- **Complete firmware package:** Must be packaged as a full installation archive containing the bootloader, partition table, and main application (within 100 MB, with no extra files or scripts).
- **Versioning rules:** Use a three-number version (such as 0.1.0, without prerelease tags); published versions cannot be overwritten, so always bump the version after edits.
- **Basic flow:** Package and validate offline → publish the versioned archive (made public in your hosting repo/dataset first) → submit a PR to review listing in the Store catalog.

### Linked Software + Firmware Updates {#linked-rules}

- **Software-only updates, or backward-compatible firmware patches:** Bump the version and submit independently.
- **When software requires new firmware, or replaces removed firmware:** **upload and submit the firmware first and wait for Store review to merge it**, then submit the linked software app on the same hosting platform (both on Gitee or both on Hugging Face—not necessarily the same account).

### Naming, Icons, Showcase Assets & Review Notifications {#asset-rules}

- **Naming:** Use lowercase letters, digits, dots, hyphens, or underscores (1–64 characters) for the unique ID, choose a display name that clearly describes what it does, and let the publishing tool create the hosting repository with its standard prefix.
- **Icons:** Software apps can place an icon file in the project root (`icon.svg` is recommended; otherwise the default official icon is used). Firmware packages can embed a small inline icon (up to 16 KB) in their manifest.
- **Showcase assets:** Provide a clear summary and author name before submitting, and document key features, usage steps, and screenshots in `README.md` so users and reviewers can preview your release easily.
- **Artifact visibility vs. PR review & email notifications:** **Publishing** makes the artifact public in your own hosting repository or dataset first, while the subsequent public PR **review decides whether it gets listed in the Store catalog**. When maintainers approve and merge the PR—or leave revision feedback—notifications are sent via **PR comments and your account's registered email**.

## 04 · Manual CLI & schema reference (optional) {#manual-reference}

If you prefer running commands manually or inspecting exact fields (Watcher Desktop's Store UI also automates these steps), expand the sections below:

::: details Software app `app.json` & CLI commands
- **Package limits:** Root must contain `app.json` + `app.py`; max **1,000 files / 100 MiB**; symlinks are forbidden (`app_content_forbidden`); runtime installs **only** from `app.json.dependencies` (ignoring `requirements.txt` and `pyproject.toml`).
- **Schema notes:** `schema_version: 2` (or `3`), `supported_host_platforms` accepts only `["windows"]`, `["macos"]`, or both; `submit` requires non-empty `description` and `author`.

```bash
watcherobot app check .
watcherobot app login --provider huggingface   # or gitee
watcherobot app publish . --provider huggingface
watcherobot app submit . --provider huggingface --commit <40-char-sha>
```
:::

::: details Firmware `firmware.json` & CLI commands
- **`mode == "full"` limits:** ZIP **≤ 100 MiB** (≤ 128 MiB expanded, 3–128 entries); ZIP root allows only `firmware.json`, `flash_args.txt`, 4096-aligned `.bin` segments (including `0x0` bootloader), and `partition_table` (required in `schema_version: 2`).
- **Required fields:** `chip: "esp32s3"`, 3-integer `version` `v?X.Y.Z` (no prerelease suffix), `flash_size` (`33554432` for WatcheRobot), `skus`, `hardware_revisions`, `segments`; optional `icon_data_url` (≤ 16 KiB).

```bash
# 1. Package offline (outputs package_path: ./fw-cache/<sha256>.zip)
watcherobot firmware prepare ./build --cache-root ./fw-cache --mode full \
  --id my_custom_fw --name "My Firmware" --version 0.1.0 --description "Firmware summary"

# 2. Validate offline
watcherobot firmware check ./fw-cache/<sha256>.zip

# 3. Publish and submit PR (sign in first via watcherobot app login --provider huggingface)
watcherobot firmware execute --action publish --provider huggingface \
  --cache-root ./fw-cache --store-root ./fw-store \
  --request-json '{"package_path":"./fw-cache/<sha256>.zip"}'

watcherobot firmware execute --action submit --provider huggingface \
  --cache-root ./fw-cache --store-root ./fw-store \
  --request-json '{"publication_key":"<64-char-sha256>"}'

# Withdraw a release if needed (marks withdrawn: true)
watcherobot firmware execute --action withdraw --provider huggingface \
  --cache-root ./fw-cache --store-root ./fw-store \
  --request-json '{"firmware_id":"my_custom_fw","version":"0.1.0"}'
```
:::

::: details Linked `requires_firmware` schema & troubleshooting
- **Never bundle firmware ZIPs inside a software app repository.** Declare all 5 keys in `app.json` (`version_spec` permits only `==`, `>=`, `<=`, `>`, `<` with 3-part `X.Y.Z` versions):

```json
"requires_firmware": {
  "mode": "required",
  "firmware_id": "local.watcher_desktop_pet_usb",
  "version_spec": ">=0.3.0,<0.4.0",
  "recommended_version": "0.3.3",
  "tested_versions": ["0.3.3", "0.3.4"]
}
```

| Error / symptom | Cause | Fix |
| --- | --- | --- |
| `Required firmware must be reviewed in the same provider first` | Linked firmware is not yet merged in the **same provider's** `firmware-list.json` or is `withdrawn` | Use the same `--provider` for both and wait for the firmware PR to merge before `app submit` |
| `catalog_pr_conflict` | An open catalog PR already exists for a different commit | Wait for or close the old PR, or pass the same `--commit` to reuse it |
| `fork_sync_required` | Your Gitee `watcherobot-app-store` fork is behind upstream | Sync your Gitee fork to upstream `main` and re-run `submit` |
| `host_compatible` / `supported_host_platforms` error | Lists `linux` or duplicates, or user's OS is missing from the list | Declare only tested `"windows"` / `"macos"` platforms |
:::
