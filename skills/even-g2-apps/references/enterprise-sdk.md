# Enterprise SDK: your own phone app instead of Even Hub

For companies that ship their own Android or iOS app and connect to G2 directly. No WebView, no `.ehpk`, no Even Hub review. From the docs and the official repositories at 0.1.0-beta.18, December 2026. **Not tested here**: it needs a signed license and physical glasses. It is a beta, so read the current guide before writing code.

## Which one

| | Even Hub app | Enterprise SDK |
|---|---|---|
| Runs in | Even's phone app | Your phone app |
| Written in | Web, any framework | Kotlin, Swift or Flutter |
| Reaches users through | Even Hub review and store | Your own distribution |
| R1 ring | Yes | Appears only as an input source. No ring connection or firmware API |
| Glasses | Any G2 | Only serial numbers you hold a license for |
| Widgets and notifications | Yes | No |
| Submenus, firmware updates | No | Yes |
| License | None needed | Three free development licenses, then a sales agreement |

Default to Even Hub. Choose Enterprise when the client needs their own app, their own distribution, or firmware control.

## Setup

- Glasses firmware 2.5.0 or later.
- Portal, Enterprise section: accept the terms, add each device by serial number and app ID, download `<app ID>.licenses.json`. One license covers one pair for one app. Licenses do not expire, but **cannot be returned or moved**, so check the serial number before confirming.
- Android: `com.evenrealities.devices:even-devices-native-android:0.1.0-beta.18` from Maven Central. API 21+, Java and Kotlin 17.
- iOS: Swift package `https://github.com/even-realities/enterprise_sdk.git`, exact version, product `EvenDevicesSDK`. iOS 15+, `NSBluetoothAlwaysUsageDescription`.
- Flutter 3.32+: `even_devices_native` from `https://github.com/even-realities/flutter_enterprise_sdk.git`, pinned to a commit. It uses the beta.15 native SDK.

The license file holds signatures, not secrets, and ships in the app. Portal credentials and signing keys never do. Do not log license contents.

## Rules that matter

- Subscribe to events before calling anything. Nothing is replayed.
- Wait for the whole-device ready event, which has no `side`. One temple being ready, or a device being discovered, is not ready.
- On Android, a `SCAN_RESULT` event carries **JSON text** in `event.value`. Parse it. Casting it to a map drops every result, so no glasses ever appear. Even's own example did this until beta.18, and updating the library does not fix code copied from it.
- Connect by the exact serial number after both sides have been seen. Android needs both scanned endpoints. iOS takes both or neither.
- The SDK sends the page heartbeat. Do not add your own.
- One owner per process. Call `reset()` on sign-out, account change and shutdown. Cancelling a listener does not disconnect.
- A method returning means the request was sent. Events say whether it happened.
- `updateImage` needs bytes already in the glasses' format. It does not convert PNG or BMP.
- Time sync is refused while a page is open.
- Reconnecting in the foreground, remembering devices and permissions are your job. There is no background restore.

## Page limits

`native/protocol/evenhub_commands.json` in `enterprise_sdk` is the machine-readable contract and the best public statement of what the glasses accept. All lengths are UTF-8 bytes.

| | |
|---|---|
| Containers | 12 in total: 8 text, 4 list, 4 image. At most one captures input |
| `containerId`, `containerName` | Non-zero, unique. Name 1 to 15 bytes |
| Text | 999 bytes on create and rebuild, 1,999 on `updateText`, 64 for `openEvenHubTextPage` |
| List | 1 to 20 items of up to 63 bytes |
| Image | 20-288 x 20-144, up to 1 MB of data |
| Menu | 1 to 10 items of up to 31 bytes, each with up to 5 sub-items. Answer a sub-item switch within 10 seconds |

## Firmware updates

A failed update can leave a customer's glasses unusable, so treat this as its own project with its own testing.

- Close the page, make sure both sides are ready, and stop other operations.
- `transportCompleted` and 100% progress mean the file was sent, **not installed**.
- Only `succeeded` counts. It arrives after the glasses reconnect and both sides report the target version.
- Match events and cancellation to the operation ID.

Guides: https://hub.evenrealities.com/docs/enterprise/index and `docs/enterprise/` in the `enterprise_sdk` repository.
