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

## USB serial port detection {#ports}

The robot head shares a single dual-channel USB-UART bridge chip (CH342) between ESP32-S3 and the Himax camera coprocessor, so the browser chooser typically lists two serial ports:

- **When A/B labels are shown**: pick **`SERIAL-B` / `CH342 B`** (ESP32-S3); `SERIAL-A` / `CH342 A` belongs to Himax.
- **When both only say `USB Dual_Serial`**: do not judge by OS COM port numbering—pick one and let the page's ESP32-S3 handshake verify it. If it turns out to be Himax, this page rejects it automatically within ~3 seconds without writing anything so you can select the other entry.
- **Single-device memory & multi-device safety**: once ESP32-S3 connects, only the Himax port rejected in this session is forgotten. If multiple robots are authorized, the chooser always opens so you explicitly pick the target robot without revoking unrelated device permissions.

## Chassis STM32 sync notes {#stm32}

- **Unified update by default**: Standalone chassis-only flashing is not supported on this page. Every flash writes both the Global JOBY head firmware and the matching signed chassis STM32 package in a single USB pass; after reboot, ESP32 automatically syncs the chassis over the base contacts in about **10 seconds**.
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
