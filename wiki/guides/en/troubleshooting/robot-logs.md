English | [简体中文](../../troubleshooting/robot-logs.md)

# Export robot logs

Save a ZIP in Chrome or Edge on your computer. No developer tools or SD card removal required.

<RobotLogs english />

## Connection help {#help}

- **Can't find USB Debug?** Open Settings → About on the robot. Tap Firmware Version seven times on the touchscreen, then enable USB Debug. When enabled, a single tap opens the switch again.
- **No ports?** Use a data cable connected to the head. Windows may require the CH342 driver on first use.
- **Multiple identical names?** Choose SERIAL-B or CH342 B when labeled. On macOS you may see two pairs of USB Dual_Serial entries, one with `wchusbserial` and one with `usbmodem`. Try the `wchusbserial` pair first. If one does not respond, try the other in that pair. COM numbers do not identify the right port.
- **Can't open the port?** Close Watcher Desktop, serial monitors and other serial tabs. Wait for firmware or resource updates to finish.
- **Missing records?** Older firmware may lack boot or SD support. Internal logs remain available when the card is unavailable. Debug logs only cover periods when USB Debug was enabled.

## Before sharing {#share}

Recent logs include available boot information, up to 100 recent errors, 3 crash summaries and up to 1 MiB of flight logs. All logs include all retained records plus available debug logs. Both modes exclude raw memory dumps.

Turn USB Debug back off if you enabled it for this export. Unzip the file and check `manifest.json` for coverage and missing records. Logs may contain device identifiers, network information and personal data. Review and redact them before sharing privately with support. Keep the original ZIP out of public issues.
