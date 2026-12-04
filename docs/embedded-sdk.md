English | [简体中文](embedded-sdk_zh.md)

# Embedded C SDK (Development Preview)

Use the C SDK to build applications on WatcheRobot’s ESP32-S3, working with the screen, audio, camera, lights and body movement.

This path builds standalone ESP32-S3 firmware without the Python SDK or Runtime/Daemon; to compare all development paths, see the [Development Overview](../wiki/guides/en/guide/develop.md).

## Get started

1. Follow [your first C application](https://github.com/orulink-ai/WatcheRobot_c_sdk/blob/main/docs/getting-started.md) to install the required ESP-IDF, download the SDK source and run `hello_display`, which does not start body movement. Build and flash commands run from the **`WatcheRobot_c_sdk` repository root**.
2. Find APIs in the [feature guide](https://github.com/orulink-ai/WatcheRobot_c_sdk/blob/main/docs/features.md) and choose a project from the [examples](https://github.com/orulink-ai/WatcheRobot_c_sdk/blob/main/examples/README.md).
3. For a guided hardware check, use the [hardware-check example](https://github.com/orulink-ai/WatcheRobot_c_sdk/blob/main/examples/hardware_check/README.md).
4. To package and publish custom firmware to the Store, see the [App & Firmware Store Publishing Guide](../wiki/guides/en/guide/marketplace.md).

## Before flashing or moving

- A full first flash replaces the application and partition table and may overwrite configuration. Check [hardware, paired firmware and backup requirements](https://github.com/orulink-ai/WatcheRobot_c_sdk/blob/main/docs/hardware-compatibility.md) and obtain usable recovery images first. Do not flash before confirming compatible versions.
- Restore official functionality using the [complete recovery procedure](flashing.md#full), not by writing only an old application.
- Servos cannot report their actual angle. Command coordinates and ACK/DONE do not prove arrival or a physical stop. Clear the full travel range, follow the [body API safety instructions](https://github.com/orulink-ai/WatcheRobot_c_sdk/blob/main/docs/api/body.md) and observe actual movement.
- The C SDK is a **development preview**. Check hardware and paired firmware requirements before use; a successful software build is not hardware safety acceptance.
