[English](../en/sdk/index.md) | 简体中文

# SDK 与 Application

Python SDK 是电脑上的机器人接口，包含 Runtime/Daemon；需要对比全部开发方式，请看[开发方式总览](../guide/develop.md)。

## 从哪里开始

推荐先用 [AI Agent + Skill 创建应用](../guide/create-with-agent.md)；想手动开发或查阅接口，可从 [Python SDK 手动步骤](../../../docs/sdk_zh.md)、[原子能力](../products/watcherobot/capabilities.md)或[语音对话](../products/watcherobot/voice.md)进入。

## 三个角色

| 角色 | 负责什么 |
| --- | --- |
| Watcher Desktop | 用户界面，管理本地运行时和应用入口 |
| SDK Daemon | 设备连接、配对、Application 生命周期及消息通道 |
| Application | 业务逻辑、模型服务、动作编排，通过 `app.robot` 和 `app.desktop` 交互 |

Application 通过 `ApplicationContext.from_environment()` 接收注入通道，用 `watcherobot app run` 启动，不另建绕过 Daemon 的设备连接。

Application 运行时，Desktop 业务消息进入当前 Application，由它决定如何响应。不运行 Application 时，Daemon 才提供透明转发。自定义应用应处理或安全忽略不支持的桌面业务消息。

## 版本与排障建议

Python SDK 安装包、Watcher Desktop 桌面端运行时与机器人固件各自独立更新。排查问题或提交反馈时，建议同时记录 `watcherobot --version`、Watcher Desktop 版本以及机器人固件版本，方便快速定位兼容性问题。

使用 `watcherobot app check` 完成本地校验并通过 `watcherobot app run` 启动应用后，建议结合机器人实际的动作、灯光或音频反馈确认最终运行效果。
