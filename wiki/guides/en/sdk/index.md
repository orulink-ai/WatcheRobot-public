English | [简体中文](../../sdk/index.md)

# SDK and Applications

The Python SDK runs on your computer and includes the Runtime/Daemon; see the [Development Overview](../guide/develop.md) to compare all development paths.

## Where to start

Recommended: [create an app with an AI agent and Skill](../guide/create-with-agent.md). For manual setup or interface references, go to [SDK steps](../../../../docs/sdk.md), [Robot capabilities](../products/watcherobot/capabilities.md), or [Voice conversations](../products/watcherobot/voice.md).

## Three roles

| Role | Responsibility |
| --- | --- |
| Watcher Desktop | User interface, local runtime supervision, and application entry points |
| SDK Daemon | Device connections, pairing, application lifecycle, and message channels |
| Application | Business logic, model services, and motion orchestration through `app.robot` and `app.desktop` |

Applications receive injected channels through `ApplicationContext.from_environment()` and start with `watcherobot app run`. Do not create a separate connection that bypasses the Daemon.

While an Application runs, Desktop business messages go to it to decide how to respond. Only when no Application runs does the Daemon transparently forward messages. Custom applications must handle or safely ignore unsupported desktop messages.

## Versions and troubleshooting

The Python SDK package, the runtime bundled in Watcher Desktop, and the robot firmware are updated independently. When troubleshooting or filing an issue, include the output of `watcherobot --version` together with your Watcher Desktop and robot firmware versions.

After validating your project with `watcherobot app check` and launching it with `watcherobot app run`, confirm the actual motion, lighting, or audio feedback directly on the robot.
