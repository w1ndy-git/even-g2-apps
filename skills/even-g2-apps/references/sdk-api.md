# SDK reference (`@evenrealities/even_hub_sdk` 0.0.16)

Needs Even App 2.2.10 or later. `dist/index.d.ts` in the installed package is authoritative.

Contents: [Call order](#call-order) · [Methods](#methods) · [Containers](#containers) · [Page limits](#page-limits) · [Events](#events) · [Enums](#enums) · [Return values](#return-values) · [Versions](#versions)

## Call order

1. `const bridge = await waitForEvenAppBridge()`
2. `bridge.onEvenHubEvent(...)` and `bridge.onLaunchSource(...)`, early. Launch source is pushed once.
3. `bridge.createStartUpPageContainer(...)`, once. The glasses mic and IMU fail until it succeeds. Phone mic, location, album and camera do not need it.
4. Everything else.

Importing the SDK replaces `window.setTimeout` and `window.setInterval` with its own versions. Releases before 0.0.16 could run callbacks repeatedly, so do not pin an older one.

## Methods

| Method | Returns |
|---|---|
| `waitForEvenAppBridge()` | `Promise<EvenAppBridge>` |
| `createStartUpPageContainer(CreateStartUpPageContainer)` | `Promise<StartUpPageCreateResult>` |
| `rebuildPageContainer(RebuildPageContainer)` | `Promise<boolean>`. Full redraw, brief flicker |
| `textContainerUpgrade(TextContainerUpgrade)` | `Promise<boolean>`. In place, no flicker |
| `updateImageRawData(ImageRawDataUpdate)` | `Promise<ImageRawDataUpdateResult>` |
| `shutDownPageContainer(exitMode?)` | `Promise<boolean>`. 1 = system dialog, 0 = immediate |
| `audioControl(isOpen, source?)` | `Promise<boolean>`. Source defaults to glasses |
| `imuControl(isOpen, pace?)` | `Promise<boolean>`. `ImuReportPace.P100` to `P1000` |
| `getAppLocation(options?)` | `Promise<AppLocation \| null>` |
| `startAppLocationUpdates(options?)` / `stopAppLocationUpdates()` | `Promise<boolean>` |
| `pickImageFromAlbum()` / `captureImageFromCamera()` | `Promise<AppImageAsset \| null>` |
| `getUserInfo()` | `Promise<UserInfo>`: `uid`, `name`, `avatar`, `country` |
| `getDeviceInfo()` | `Promise<DeviceInfo \| null>`: `model`, `sn`, `status` |
| `setLocalStorage(key, value)` / `getLocalStorage(key)` | `Promise<boolean>` / `Promise<string>`. A missing key gives `""` |
| `callEvenApp(method, params?)` | `Promise<any>`. Untyped escape hatch |
| `onEvenHubEvent`, `onLaunchSource`, `onDeviceStatusChanged`, `onAppLocationChanged` | Each returns an unsubscribe function |

Launch source is `'appMenu'` or `'glassesMenu'`.

## Containers

Construct with `new`; every field is optional in the type, but set all that apply. Use integer coordinates: fractions made the simulator host throw, so round computed values.

Shared by all: `xPosition`, `yPosition`, `width`, `height`, `containerID` (unique), `containerName` (unique, at most 15 bytes), `zOrderIndex` (larger is in front).

| Class | Extra fields |
|---|---|
| `TextContainerProperty` | `content`, `textColor` 0 to 4, `borderWidth` 0 to 5, `borderColor` 0 to 15, `borderRadius` 0 to 10, `paddingLength` 0 to 32, `isEventCapture` 0 or 1 |
| `ListContainerProperty` | Same border, padding and capture fields, plus `itemContainer` |
| `ListItemContainerProperty` | `itemCount`, `itemName: string[]`, `itemWidth` (0 fills), `isItemSelectBorderEn` 0 or 1 |
| `ImageContainerProperty` | None. Cannot capture input and starts empty |
| `MenuContainerProperty` | `menuItems: MenuItemProperty[]`, each with `itemID` (not 0) and `itemName` |

Page wrappers `CreateStartUpPageContainer` and `RebuildPageContainer` take `containerTotalNum`, `textObject`, `listObject`, `imageObject` and `menuObject`.

`TextContainerUpgrade` takes `containerID`, `containerName`, `content`, and optionally `textColor`, `contentOffset`, `contentLength`. Both ID and name must match the live container.

`ImageRawDataUpdate` takes `containerID`, `containerName` and `imageData`: encoded PNG or JPEG bytes (`Uint8Array`, `ArrayBuffer` or `number[]`), or a base64 string without the `data:` prefix. The simulator also accepts raw 8-bit gray of exactly width x height bytes, or packed 4-bit of half that.

## Page limits

All lengths are UTF-8 bytes. Stay within the "Use" column, which is the tightest value from the docs, the simulator and Even's own protocol contract for G2 (`evenhub_commands.json` in the `enterprise_sdk` repository).

| Limit | Use | If exceeded |
|---|---|---|
| Containers | 8 text and list together, 4 images | Rejected in the simulator |
| Lists | 4 | Rejected in the simulator (0.10.0 and later) |
| Capturing containers | exactly 1 | Two are rejected. With none, the page ignores input |
| Text | 999 bytes | Rejected in the simulator, also on upgrades. The contract allows 1,999 on upgrades, so longer updates may work on glasses |
| List items | 20 of 63 bytes | Rejected |
| `containerName` | 15 bytes | Rejected in the simulator (0.10.0 and later), although the docs say 16 characters |
| `containerID` | Non-zero, unique | Not checked in the simulator |
| Image size | 20-288 x 20-144 px | Larger is rejected. The simulator accepts smaller |
| Menu | 10 items of 31 bytes, unique non-zero IDs | SDK rejects above 32 bytes. The contract says 31 |
| `zOrderIndex` | All containers or none, unique | SDK rejects |
| `textColor` | 0 to 4 | SDK rejects |

Bounds and a wrong `containerTotalNum` are accepted silently too. `checkPage()` in the starter checks all of this.

## Events

`onEvenHubEvent` delivers an object with one of these set:

| Field | Contents |
|---|---|
| `sysEvent` | `eventType?`, `eventSource?`, `imuData?`, `systemExitReasonCode?` |
| `textEvent` | `containerID`, `containerName`, `eventType?` |
| `listEvent` | `containerID`, `containerName`, `eventType?`, `currentSelectItemIndex?`, `currentSelectItemName?` |
| `audioEvent` | `audioPcm: Uint8Array`, `source`, `direction: number \| null`, `speakerRole` |
| `menuItemClickEvent` | `itemID` |

Any numeric field equal to 0 is absent. Use the index, not `currentSelectItemName`: the simulator omits the name.

## Enums

| `OsEventTypeList` | | `EventSourceType` | |
|---|---|---|---|
| `CLICK_EVENT` | 0 | `TOUCH_EVENT_FROM_GLASSES_R` | 1 |
| `SCROLL_TOP_EVENT` | 1 | `TOUCH_EVENT_FROM_RING` | 2 |
| `SCROLL_BOTTOM_EVENT` | 2 | `TOUCH_EVENT_FROM_GLASSES_L` | 3 |
| `DOUBLE_CLICK_EVENT` | 3 | | |
| `FOREGROUND_ENTER_EVENT` | 4 | | |
| `FOREGROUND_EXIT_EVENT` | 5 | | |
| `ABNORMAL_EXIT_EVENT` | 6 | | |
| `SYSTEM_EXIT_EVENT` | 7 | | |
| `IMU_DATA_REPORT` | 8 | | |
| `LONG_PRESS_EVENT` | 9 | | |
| `LONG_PRESS_RELEASE_EVENT` | 10 | | |

Others: `AudioInputSource` (`Glasses`, `Phone`), `AudioSpeakerRole` (`Self`, `Other`, `Unknown`), `AppLocationAccuracy` (`Low`, `Medium`, `High`), `DeviceConnectType` (`None`, `Connecting`, `Connected`, `Disconnected`, `ConnectionFailed`), `DeviceModel` (`G1`, `G2`, `Ring1`).

## Return values

- `StartUpPageCreateResult`: 0 success, 1 invalid, 2 oversize, 3 outOfMemory.
- `ImageRawDataUpdateResult`: `success`, `imageException`, `imageSizeInvalid`, `imageToGray4Failed`, `sendFailed`. Success means accepted, not yet visible.
- `EvenHubPageContainerValidationErrorCode` is logged when the SDK rejects a page: `MISSING_Z_ORDER_INDEX`, `INVALID_Z_ORDER_INDEX`, `DUPLICATE_Z_ORDER_INDEX`, `TOO_MANY_MENU_ITEMS`, `INVALID_MENU_ITEM_ID`, `DUPLICATE_MENU_ITEM_ID`, `INVALID_MENU_ITEM_NAME`, `INVALID_TEXT_BRIGHTNESS`. The call then returns `invalid` or `false`. `validateEvenHubPageContainer(page)` runs the same checks on demand.

## Versions

| SDK | Added |
|---|---|
| 0.0.16 | Fix for repeated timer callbacks |
| 0.0.15 | `eventSource` on long press. Even App floor 2.2.10 |
| 0.0.14 | Contextual menu, long press, `textColor`, audio `direction` and `speakerRole`, 100 ms image pacing |
| 0.0.12 | `zOrderIndex`, automatic image compression |
| 0.0.11 | Location, album, camera, mic source |
| 0.0.8 | Launch source, IMU, more than 4 containers |
