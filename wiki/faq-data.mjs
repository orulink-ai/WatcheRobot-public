// Bilingual Q&A dataset for the WatcheRobot Wiki FAQ Center.
// Pure ES module with zero DOM dependencies so it can be imported by Vue components and Node tests.

export const FAQ_CATEGORIES = [
  { id: 'all', zh: '全部问题', en: 'All' },
  { id: 'getting-started', zh: '上手与配网', en: 'Setup & Wi-Fi' },
  { id: 'capabilities', zh: '硬件与交互', en: 'Hardware & Voice' },
  { id: 'development', zh: '开发与 MCP', en: 'Dev & MCP' },
  { id: 'open-source', zh: '开源资料', en: 'Open Source' },
];

export const FAQ_ITEMS = [
  {
    id: 'q-wifi-band',
    category: 'getting-started',
    keywords: ['wifi', 'wi-fi', '2.4g', '5g', '5ghz', '配网', '连不上', '网络'],
    zh: {
      question: '为什么连不上 Wi-Fi？支持 5 GHz Wi-Fi 吗？',
      summary: '仅支持 2.4 GHz 频段，不支持 5 GHz；双频合一建议先拆分频段名重试。',
      paragraphs: [
        'WatcheRobot 目前仅支持 2.4 GHz 频段 Wi-Fi，不支持 5 GHz。若连接失败，请确认路由器已开启 2.4 GHz；使用双频合一网络配网失败时，建议暂时分开 2.4 GHz 与 5 GHz 名称后再试。',
      ],
      links: [
        { label: '设备使用指南 · 连接 Wi-Fi', to: '/products/watcherobot/device-guide#wifi' },
        { label: '故障排查', to: '/troubleshooting/' },
      ],
    },
    en: {
      question: "Why can't my robot connect to Wi-Fi? Does it support 5 GHz Wi-Fi?",
      summary: '2.4 GHz Wi-Fi only (no 5 GHz). Split dual-band SSIDs if setup fails.',
      paragraphs: [
        'WatcheRobot currently supports 2.4 GHz Wi-Fi only and does not support 5 GHz networks. Verify that 2.4 GHz is enabled on your router; on dual-band routers sharing one SSID, temporarily separate the 2.4 GHz and 5 GHz network names and retry.',
      ],
      links: [
        { label: 'Device Guide · Wi-Fi Setup', to: '/en/products/watcherobot/device-guide#wifi' },
        { label: 'Troubleshooting', to: '/en/troubleshooting/' },
      ],
    },
  },
  {
    id: 'q-app-download',
    category: 'getting-started',
    keywords: ['app', 'ios', 'android', 'google play', 'app store', 'desktop', '下载', '客户端', '安装'],
    zh: {
      question: '手机 App 和电脑端在哪里下载？',
      summary: '统一前往软件下载页获取；iOS 在对应地区 App Store 搜索 WatcheRobot，海外 Android 在 Google Play（美/日区）获取。',
      paragraphs: [
        '请前往软件下载页获取对应地区的最新版手机 App 与桌面端（Watcher Desktop）：',
      ],
      bullets: [
        '中国大陆：iOS 在中国大陆区 App Store 搜索「WatcheRobot」；Android 在软件下载页直接下载官方安装包。',
        '海外地区：iOS 在海外地区 App Store 搜索「WatcheRobot」；Android 在 Google Play 搜索「WatcheRobot」（目前支持美国和日本地区，下载前请确认账号地区）。',
      ],
      links: [
        { label: '前往软件下载页', to: '/guide/downloads' },
        { label: '快速开始', to: '/guide/getting-started' },
      ],
    },
    en: {
      question: 'Where do I download the mobile app and desktop client?',
      summary: 'Use the Software Downloads page, App Store, or Google Play (US & Japan for Global Android).',
      paragraphs: [
        'Visit Software Downloads for the latest mobile app and Watcher Desktop packages for your region:',
      ],
      bullets: [
        'Mainland China: Search "WatcheRobot" on the China Mainland App Store for iOS, or download the Android APK from Software Downloads.',
        'Overseas (Global): Search "WatcheRobot" on your regional App Store for iOS, or search "WatcheRobot" on Google Play for Android (currently supported in the United States and Japan—check your store account region first).',
      ],
      links: [
        { label: 'Software Downloads', to: '/en/guide/downloads' },
        { label: 'Getting Started', to: '/en/guide/getting-started' },
      ],
    },
  },
  {
    id: 'q-power-adapter',
    category: 'getting-started',
    keywords: ['充电', '电源', '插头', '适配器', '5v', '2a', '欧标', 'usb-c', 'power', 'adapter', 'plug'],
    zh: {
      question: '包装里带充电头吗？需要什么规格的电源？',
      summary: '标配 USB-C 数据线，不含插头；使用支持 5V / 2A 的常规手机充电器即可。',
      paragraphs: [
        '当前在售版本标配 USB-C 数据线，不随箱附带电源适配器（插头）。日常使用支持 5V / 2A 输出的普通手机充电器或对应地区插头规格的电源适配器即可，具体配件以包装清单为准。',
      ],
      links: [],
    },
    en: {
      question: 'Is a power adapter included in the box? What power supply should I use?',
      summary: 'USB-C cable included, no wall plug. Use any standard 5V / 2A USB power adapter.',
      paragraphs: [
        'Retail packages include a USB-C cable and do not include a wall power adapter (plug). Any standard 5V / 2A USB power adapter or smartphone charger matching your regional outlet works—check your box packing list for exact contents.',
      ],
      links: [],
    },
  },
  {
    id: 'q-standalone-regions',
    category: 'getting-started',
    keywords: ['独立运行', '脱离电脑', '地区', '欧洲', '海外', 'joby', 'standalone', 'europe', 'region'],
    zh: {
      question: '内置 AI 对话联网后能脱离电脑独立运行吗？哪些地区可用？',
      summary: '配网后内置 AI 对话可完全脱离电脑运行；欧洲地区暂不支持官方云端功能。',
      paragraphs: [
        '可以。完成 2.4 GHz Wi-Fi 配网后，机器人内置的 AI 对话模式无需连接电脑即可独立使用。',
      ],
      bullets: [
        '中国大陆版：面向中国大陆网络环境提供官方服务。',
        '海外版：随正式发售地区逐步开放，欧洲地区暂不支持官方云端功能；海外版 JOBY 联名款在线固件更新请前往 JOBY 支持页。',
      ],
      links: [
        { label: 'JOBY 支持（海外版烧录）', to: '/products/watcherobot/joby-support' },
      ],
    },
    en: {
      question: 'Can the built-in AI Chat run standalone without a computer? Which regions are supported?',
      summary: 'Yes, once connected to 2.4 GHz Wi-Fi. Official cloud features are not currently supported in Europe.',
      paragraphs: [
        'Yes. Once configured on 2.4 GHz Wi-Fi, the built-in AI Chat runs completely standalone without a Mac or PC.',
      ],
      bullets: [
        'Mainland China edition: Provides official cloud services for Mainland China network environments.',
        'Overseas (Global) edition: Rolls out with supported launch regions; official cloud features are not currently supported in Europe. For Global JOBY firmware updates, use the JOBY Support page.',
      ],
      links: [
        { label: 'JOBY Support (Web Flasher)', to: '/en/products/watcherobot/joby-support' },
      ],
    },
  },
  {
    id: 'q-audio-lag',
    category: 'getting-started',
    keywords: ['卡顿', '延迟', '声音', '吞音', '网络', 'lag', 'stutter', 'latency', 'audio'],
    zh: {
      question: '语音对话时出现卡顿或延迟怎么办？',
      summary: '优先排查 2.4 GHz Wi-Fi 信号质量及跨地区网络链路。',
      paragraphs: [
        '语音交互卡顿或响应延迟通常与当前 Wi-Fi 信号质量、路由器负载或跨地区访问云端服务有关。建议优先确认 2.4 GHz 网络连接稳定；若排查后仍反复异常，可结合故障排查页整理版本信息并到社区反馈。',
      ],
      links: [
        { label: '故障排查', to: '/troubleshooting/' },
        { label: '加入社区反馈', to: '/products/watcherobot/community#join' },
      ],
    },
    en: {
      question: 'What if voice responses feel laggy or stutter?',
      summary: 'Check 2.4 GHz Wi-Fi signal quality and cross-region network latency first.',
      paragraphs: [
        'Voice latency or stuttering is usually caused by local Wi-Fi signal quality or cross-region routing to cloud services. Confirm your 2.4 GHz connection is stable first; if the issue persists, collect your client and firmware versions via Troubleshooting and report in the community.',
      ],
      links: [
        { label: 'Troubleshooting', to: '/en/troubleshooting/' },
        { label: 'Community Support', to: '/en/products/watcherobot/community#join' },
      ],
    },
  },
  {
    id: 'q-voice-interrupt',
    category: 'capabilities',
    keywords: ['打断', '语音打断', '全双工', '触屏', '触摸', 'interrupt', 'barge-in', 'touch'],
    zh: {
      question: 'AI 对话时支持随时语音打断吗？',
      summary: '暂不支持语音直接打断，轻触机器人屏幕即可随时打断播报。',
      paragraphs: [
        '当前内置 AI 对话模式暂不支持通过语音直接打断（非全双工语音）。如果需要中止机器人正在播报的内容，轻触机器人屏幕即可立即打断。',
      ],
      links: [
        { label: '设备使用指南 · 基本操作', to: '/products/watcherobot/device-guide' },
      ],
    },
    en: {
      question: 'Can I interrupt AI Chat anytime with my voice?',
      summary: 'Voice barge-in is not supported yet; tap the robot screen to interrupt playback.',
      paragraphs: [
        'The built-in AI Chat mode does not currently support voice barge-in. To stop an ongoing response immediately, tap the robot screen.',
      ],
      links: [
        { label: 'Device Guide · Controls', to: '/en/products/watcherobot/device-guide' },
      ],
    },
  },
  {
    id: 'q-camera-video',
    category: 'capabilities',
    keywords: ['摄像头', '拍照', '实时视频', '视频流', '视觉', 'camera', 'video', 'stream', 'photo', 'vision'],
    zh: {
      question: '机器人能实时识别摄像头画面或获取实时视频流吗？',
      summary: '官方固件 + Python SDK 支持实时拍照识别，暂不支持直接拉取实时视频流；如需视频流需自研固件。',
      paragraphs: [
        '使用官方固件配合 Python SDK 时，可以通过摄像头实时拍照并获取图像来进行视觉识别，但暂不支持直接拉取连续实时视频流。如果你的场景必须获取实时视频画面，需要基于 C SDK 自行编写设备端固件实现。',
      ],
      links: [
        { label: 'Python SDK 指南', to: '/docs/sdk' },
        { label: 'C SDK 嵌入式开发', to: '/docs/embedded-sdk' },
      ],
    },
    en: {
      question: 'Can the robot analyze live camera video in real time?',
      summary: 'Official firmware + Python SDK supports real-time photo capture, not live video streaming.',
      paragraphs: [
        'With the official firmware and Python SDK, your app can capture real-time still photos from the camera for vision tasks, but continuous live video streaming is not supported. If you need a live video feed, build custom device firmware using the C SDK.',
      ],
      links: [
        { label: 'Python SDK Guide', to: '/en/docs/sdk' },
        { label: 'C SDK Embedded Dev', to: '/en/docs/embedded-sdk' },
      ],
    },
  },
  {
    id: 'q-concurrency',
    category: 'capabilities',
    keywords: ['同时', '并发', '互斥', '麦克风', '扬声器', '人脸追踪', '舵机', 'concurrent', 'face tracking', 'servo'],
    zh: {
      question: '摄像头、麦克风、扬声器、人脸追踪、表情和头部动作能同时运行吗？',
      summary: '均受支持但存在硬件互斥：普通播放与麦克风采集不可同时开启，人脸追踪与头部动作可同时进行。',
      paragraphs: [
        '这些能力均受支持，但受限于嵌入式设备的算力、内存和硬件资源，存在部分互斥边界：',
      ],
      bullets: [
        '普通音频播放与麦克风采集不可同时开启；',
        '人脸追踪与头部舵机动作可以同时运行。',
      ],
      links: [
        { label: '机器人能力总览', to: '/products/watcherobot/capabilities' },
      ],
    },
    en: {
      question: 'Can the camera, microphone, speaker, face tracking, expressions, and head motion run together?',
      summary: 'Supported with embedded limits: standard playback and mic recording are mutually exclusive; face tracking and head motion can run together.',
      paragraphs: [
        'All of these capabilities are supported within embedded hardware resource constraints:',
      ],
      bullets: [
        'Standard audio playback and microphone recording cannot run simultaneously.',
        'Face tracking and head servo motion can run at the same time.',
      ],
      links: [
        { label: 'Robot Capabilities', to: '/en/products/watcherobot/capabilities' },
      ],
    },
  },
  {
    id: 'q-external-hardware',
    category: 'capabilities',
    keywords: ['外接', '传感器', 'grove', 'pinout', 'io', '扩展', '外置摄像头', '麦克风阵列', 'sensor', 'external'],
    zh: {
      question: '可以直接外接高清摄像头、麦克风阵列或传感器吗？有扩展接口吗？',
      summary: '不支持；机身无外接扩展 I/O 或 Grove 接口，固定使用内置摄像头与麦克风。',
      paragraphs: [
        '目前暂不支持接入任何外置硬件设备，机身也没有预留 pinout、扩展 I/O 或 Grove 传感器接口；机器人端固定使用机身内置摄像头与麦克风。',
      ],
      links: [],
    },
    en: {
      question: 'Can I attach an external HD camera, microphone array, or sensors? Are there expansion ports?',
      summary: 'No external peripherals, pinout, or Grove expansion ports are exposed on the robot.',
      paragraphs: [
        'WatcheRobot does not currently support external hardware attachments and does not expose pinout, expansion I/O, or Grove ports. The robot uses its built-in camera and microphone.',
      ],
      links: [],
    },
  },
  {
    id: 'q-baby-monitor',
    category: 'capabilities',
    keywords: ['婴幼儿', '儿童', '看护', '监控', '宝宝', 'baby', 'infant', 'monitor'],
    zh: {
      question: '适合作为婴幼儿看护设备使用吗？',
      summary: '官方未提供婴幼儿看护服务，请勿作为专业安全监护设备使用。',
      paragraphs: [
        '官方功能中没有提供专门针对婴幼儿看护的服务，不建议将其替代专业安全监护设备使用。如果你具备开发能力，可以基于开放 SDK 自行探索相关的辅助观察应用。',
      ],
      links: [],
    },
    en: {
      question: 'Is WatcheRobot suitable as a baby or infant monitor?',
      summary: 'Official features do not provide infant-monitoring services.',
      paragraphs: [
        'Official firmware does not include dedicated infant-monitoring features and should not be relied upon as a safety monitor. Developers with custom observation needs can build auxiliary tools using the open SDKs.',
      ],
      links: [],
    },
  },
  {
    id: 'q-custom-llm',
    category: 'development',
    keywords: ['大模型', 'llm', 'chatgpt', '自定义模型', '模型', 'openai', 'custom model', 'api'],
    zh: {
      question: '可以在内置 AI 对话中接入自己的大模型吗？',
      summary: '内置 AI 对话不支持直接替换模型；可通过 Python SDK 或 C SDK 自研语音应用接入自有大模型。',
      paragraphs: [
        '内置 AI 对话模式不支持直接替换或接入自定义大模型。如果你希望接入自有大模型或海外模型，可以通过 Python SDK 开发自己的语音对话应用，或使用 C SDK 开发设备端固件（具体模型与语言能力取决于所选模型服务、网络环境、账号及接口权限）。',
      ],
      links: [
        { label: '开发方式总览', to: '/guide/develop' },
        { label: 'Python SDK 指南', to: '/docs/sdk' },
      ],
    },
    en: {
      question: 'Can I connect my own LLM inside the built-in AI Chat mode?',
      summary: 'Not in built-in AI Chat; use the Python SDK or C SDK to build an app backed by your own LLM.',
      paragraphs: [
        'Built-in AI Chat does not support swapping in custom LLMs directly. To integrate your own LLM (including third-party cloud models, subject to your network, credentials, and regional availability), build a voice app with the Python SDK or custom firmware with the C SDK.',
      ],
      links: [
        { label: 'Development Overview', to: '/en/guide/develop' },
        { label: 'Python SDK Guide', to: '/en/docs/sdk' },
      ],
    },
  },
  {
    id: 'q-proactive-control',
    category: 'development',
    keywords: ['主动', '待机', '观察', '表情', '灯光', '动作', 'proactive', 'expression', 'light', 'motion'],
    zh: {
      question: '能否通过编程实现主动观察、主动发起对话，以及自定义控制表情、灯光和动作？',
      summary: '可以；Python SDK 开放底层事件订阅，并支持主动下发指令控制表情、灯光、播报和头部动作。',
      paragraphs: [
        '可以通过编程实现。借助 Python SDK，应用能够获取底层设备事件，并主动下发指令控制机器人表情、灯光、语音播报和头部舵机动作，从而构建长时间待机、主动观察与主动发起对话的交互体验。',
      ],
      links: [
        { label: '机器人能力接口', to: '/products/watcherobot/capabilities' },
        { label: '语音交互开发', to: '/products/watcherobot/voice' },
      ],
    },
    en: {
      question: 'Can I program proactive observation, proactive speech, and custom expressions, lights, or head motion?',
      summary: 'Yes—Python SDK exposes device events and direct control over expressions, lights, audio, and head servos.',
      paragraphs: [
        'Yes. Using the Python SDK, your application can subscribe to low-level device events and proactively send commands for expressions, lights, speech playback, and head movements—enabling long-running standby, observation, and proactive conversation workflows.',
      ],
      links: [
        { label: 'Robot Capabilities', to: '/en/products/watcherobot/capabilities' },
        { label: 'Voice Interaction', to: '/en/products/watcherobot/voice' },
      ],
    },
  },
  {
    id: 'q-mac-pi-wifi-dev',
    category: 'development',
    keywords: ['mac', 'm系列', 'apple silicon', '树莓派', 'raspberry pi', 'usb', '局域网', 'lan', 'wireless'],
    zh: {
      question: '支持苹果 M 系列 Mac 和树莓派吗？开发时需要一直插着 USB 数据线吗？',
      summary: '支持 M 系列 Mac、Windows 与树莓派；开发模式走 Wi-Fi 局域网，无需一直插 USB 线。',
      paragraphs: [
        '支持在 Apple Silicon（M 系列）Mac、Windows 电脑以及树莓派上进行二次开发，且开发控制通过 Wi-Fi 局域网通信，无需一直连接 USB 数据线：',
      ],
      bullets: [
        'Mac / Windows：直接安装桌面端与 Python SDK，在同一局域网内稳定无线控制。',
        '树莓派：配置好兼容的 Python 运行环境即可通过局域网连接机器人。',
        '完全脱离主机跑自研程序：如需让自研程序直接运行在机器人本地，请使用 C SDK 开发设备端固件。',
      ],
      links: [
        { label: 'AI 辅助开发应用', to: '/guide/create-with-agent' },
        { label: 'C SDK 嵌入式开发', to: '/docs/embedded-sdk' },
      ],
    },
    en: {
      question: 'Are Apple Silicon (M-series) Macs and Raspberry Pi supported? Must USB stay plugged in?',
      summary: 'Yes—M-series Mac, Windows, and Raspberry Pi all connect over local Wi-Fi (LAN) without a USB tether.',
      paragraphs: [
        'Apple Silicon (M-series) Macs, Windows PCs, and Raspberry Pi boards are supported over local Wi-Fi (LAN), so you do not need a permanent USB cable during runtime:',
      ],
      bullets: [
        'Mac / Windows: Connect wirelessly over your local network using Watcher Desktop and the Python SDK.',
        'Raspberry Pi: Any Raspberry Pi with a compatible Python environment can connect over LAN.',
        'Standalone custom code on the robot: To run your own program directly on the robot without a host, develop device firmware with the C SDK.',
      ],
      links: [
        { label: 'Create with AI Agent', to: '/en/guide/create-with-agent' },
        { label: 'C SDK Embedded Dev', to: '/en/docs/embedded-sdk' },
      ],
    },
  },
  {
    id: 'q-mcp-computer',
    category: 'development',
    keywords: ['mcp', '电脑', '关机', '桌面端', '工具', 'desktop', 'computer', 'shutdown'],
    zh: {
      question: '自定义 MCP 工具是否必须依赖电脑？电脑关机后还能用吗？',
      summary: '需要同一局域网内运行的电脑（Watcher Desktop）；电脑关机后自定义工具会停止响应。',
      paragraphs: [
        '当前自定义 MCP 服务依赖同一局域网内运行着 Watcher Desktop 的电脑来承载并转发工具调用。一旦电脑关机或退出桌面端，自定义 MCP 工具会停止服务，暂时无法继续使用。',
      ],
      links: [
        { label: '自定义 MCP 指南', to: '/guide/custom-mcp' },
      ],
    },
    en: {
      question: 'Do custom MCP tools require a running computer? Do they work if the computer shuts down?',
      summary: 'Yes—custom MCP tools run through Watcher Desktop on the same LAN and stop when the PC shuts down.',
      paragraphs: [
        'Custom MCP tools currently rely on Watcher Desktop running on a computer on the same local network. If the computer shuts down or Watcher Desktop exits, custom MCP tools stop serving until the desktop client is running again.',
      ],
      links: [
        { label: 'Custom MCP Guide', to: '/en/guide/custom-mcp' },
      ],
    },
  },
  {
    id: 'q-open-source-schematics',
    category: 'open-source',
    keywords: ['开源', '原理图', 'pcb', '3d打印', 'stm32', 'esp32', 'himax', 'seeed', 'schematic', 'open source'],
    zh: {
      question: '开源范围包括哪些？硬件原理图在哪里查看？',
      summary: '本仓库开源 ESP32/STM32 相关固件、3D 打印结构件与底盘 STM32 原理图；头部原理图参考 Seeed SenseCAP 开源仓库。',
      paragraphs: [
        '硬件与固件开源资料分为两部分查阅：',
      ],
      bullets: [
        '本仓库开源：ESP32 与 STM32 相关固件、开源 3D 打印结构模型，以及底盘 STM32 原理图与 PCB 生产文件。',
        '头部核心板原理图：头部 ESP32-S3 与 Himax 侧的原理图请参考 Seeed Studio SenseCAP Watcher 官方开源仓库。',
      ],
      links: [
        { label: '硬件与资料索引', to: '/hardware/' },
        { label: '整机复刻指南', to: '/guide/reproduction' },
      ],
    },
    en: {
      question: 'What is open-sourced, and where can I find the hardware schematics?',
      summary: 'This repo publishes ESP32/STM32 firmware, 3D-printable models, and chassis STM32 schematics; head schematics live in the Seeed SenseCAP repo.',
      paragraphs: [
        'Open-source hardware and firmware assets are organized across two sources:',
      ],
      bullets: [
        'This repository: ESP32 and STM32 firmware, open-source 3D-printable structural models, and chassis STM32 schematics and PCB fabrication files.',
        'Head board schematics: For the head ESP32-S3 and Himax schematics, refer to the official Seeed Studio SenseCAP Watcher open-source repository.',
      ],
      links: [
        { label: 'Hardware & Asset Index', to: '/en/hardware/' },
        { label: 'DIY Reproduction Guide', to: '/en/guide/reproduction' },
      ],
    },
  },
];
