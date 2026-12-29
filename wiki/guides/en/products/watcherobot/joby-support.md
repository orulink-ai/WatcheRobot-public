---
pageClass: agent-onboarding
---

English | [简体中文](../../../products/watcherobot/joby-support.md)

# JOBY Support

This page provides a browser-based USB firmware updater specifically for the **Overseas (Global) JOBY edition WatcheRobot**. It fetches the latest official **Global JOBY head firmware (ESP32-S3)** and **chassis firmware (STM32)** from GitHub and flashes your robot directly over Web Serial—no desktop flasher or CLI setup required.

::: tip Before you start
- Open this page on a desktop computer in **Google Chrome** or **Microsoft Edge (version 89 or newer)**.
- Connect the robot head directly to your computer with a **USB-C data cable** (avoid charge-only cables) and keep the head seated on the chassis base.
- Close **Watcher Desktop** or any serial monitor tool before connecting so the serial port is not busy.
:::

<JobyFlasher english />

## Choosing the right USB serial port {#ports}

The robot head uses a dual-channel USB-UART bridge (CH342), so your computer typically lists two serial ports when plugged in:

- **Windows**: Choose the port labeled **`SERIAL-B`** (connected to ESP32-S3). `SERIAL-A` belongs to the camera coprocessor; if selected by mistake, this page detects the mismatch and asks you to pick the other port.
- **macOS**: Two `USB Dual_Serial` ports appear—select the **higher-numbered** one. Picking the wrong port will not harm your device; simply disconnect and choose the other port if chip detection fails.

## Chassis STM32 sync notes {#stm32}

- **One-click full update (Recommended)**: Flashes both the Global JOBY head firmware and the signed chassis STM32 package in a single USB write. After reboot, ESP32 automatically syncs the chassis STM32 over the base contacts in about **10 seconds**.
- **Chassis STM32 only**: When your head firmware is already **`v2.3.4` or newer**, you can update only the chassis STM32 (~10 seconds) without modifying head firmware, Wi-Fi settings, or account binding.
- **Hard-brick recovery**: If the chassis loses power mid-sync and can no longer boot over USB, recover it with an ST-LINK following the [flashing guide](../../../../../docs/flashing.md).

## FAQ {#faq}

- **Does this page work for Standard or Mainland China editions?**  
  No. This tool exclusively serves **Global JOBY firmware** and its matching Global chassis STM32 package from the public GitHub release repository.
- **What if the browser says the port is busy or failed to open?**  
  Fully quit Watcher Desktop or any serial terminal, unplug and replug the USB-C cable, and click **Select USB Port** again.
- **What if flashing times out or fails verification?**  
  Try a shorter, reliable USB-C data cable plugged directly into your computer (bypassing USB hubs) and switch **Baud rate** in Step 2 to **`115200 (Compatibility)`**.
- **Need more help?**  
  Head back to [Support and contribution](community.md) to join our Discord community, or open an issue on [GitHub Issues](https://github.com/orulink-ai/WatcheRobot-public/issues) with your device model and the flashing log copied from this page.
