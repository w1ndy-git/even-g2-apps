# Widgets and notifications

Both need Even Realities App 2.5.0+, `min_sdk_version` 0.0.16+ and a backend the user controls. The phone app does the fetching and drawing. Your page code does not run.

`evenhub pack` stamps an app floor of 2.2.10 for SDK 0.0.16, which is below 2.5.0. If the app is useless without its Widget, set `min_app_version` to `"2.5.0"`. Otherwise leave it out, and older apps get the Plugin only.

## Widget files

Copy `assets/widget/` to `public/widget/`. Vite copies it to `dist/widget/`, next to the entrypoint. One Widget per app.

**`layout.json`** needs both `card` (352 x 288) and `expanded` (576 x 288).

- At most 8 text and 4 image containers per view, each view at least one. `containerTotalNum` must match.
- IDs and names are unique within a view. Use the same name in both views to share a binding.
- Text is size 20 with 28 px lines, wrapped and clipped. Use heights in multiples of 28. Plugin text uses 27 px lines, so do not reuse those sizes.
- 32 UTF-8 bytes per container for first content, 512 after a refresh.
- Images are 20 to 100 px per side.

**`manifest.json`**

- `data.endpoint` (HTTPS) and `data.interval` (integer seconds, at least 60) are required.
- Also set `data.request.url` and `interval.seconds` to the same values. Older portal validators want them.
- `data.request.method` is `GET` with `query`, or `POST` with `body`. The CLI packs both, but the docs say to check that the portal accepts POST. Prefer GET.
- `data.responseMap` maps names to paths such as `"$.items"`. `bindings` connects them to container names: `{ "from": "data.headline" }`, or `{ "template": "{{a}} at {{b}}", "values": { "a": { "from": "data.items[0].name" } } }`.
- No expressions. Format dates, currency and totals on the backend.
- `config` reads settings your page saved: `"source": { "localStorage": "widgetScope" }` reads the key written with `bridge.setLocalStorage('widgetScope', 'today')`. A missing required setting blocks requests and shows "needs setup".
- `defaultData` shows while live data loads and in the store preview. Every text binding must resolve from it. No personal data.
- Optional `icon` (24 x 24) and `fixture.json` sit in the same folder and are named without a path.

**Response**: 2xx, UTF-8 JSON, at most 256 KB, within 15 seconds. Images are base64 in the JSON (PNG, BMP, JPEG, WebP, first GIF frame), not URLs. No `Authorization` header is added. A failed refresh keeps the last content. Nothing refreshes while the phone app is not running.

**Preview**: only on a phone. Even Hub, profile, Developer hub, Widget preview, then scan the QR code. The simulator does not show Widgets.

## Notifications

Add to `manifest.json`:

```json
"notify": { "interval": 60, "endpoint": "https://api.example.com/notifications" }
```

An invalid `notify` rejects the whole manifest, and the app may vanish from the lists with no error.

The phone sends:

```http
POST /notifications
Content-Type: application/json; charset=utf-8
X-EvenHub-Recipient-Id: <opaque id>
X-EvenHub-Plugin-Version: 1.0.0

{"receivedIds":["order-41"]}
```

Reply with at most one event, or `{"notification":{"available":false}}`:

```json
{ "notification": { "available": true, "id": "order-42", "title": "Order ready", "description": "Collect from desk 3." } }
```

Backend rules:

- Keep a queue per recipient ID. Remove the IDs in `receivedIds`, then return the head **without removing it**. Remove it only when its ID comes back. Repeats are normal.
- `id` is stable per event, at most 256 characters. `id` and `description` cannot be blank. An invalid event is never acknowledged and blocks the queue.
- Titles are cut at 100 characters and bodies at 1,000.
- Expire old events and abandoned queues. A reinstall, or a new phone, account or glasses, produces a new recipient ID.
- Send `Cache-Control: no-store` and no redirects.
- The recipient ID routes messages. It does not prove who the user is. To link an account, show a code in the Plugin settings, save it, map it into the **Widget data request**, and match it to the recipient ID there. The notification request carries no business fields.
- Some official material still says `X-EvenHub-Device-SN`. That came from test builds. Prefer the recipient ID if both arrive.
- An acknowledgment means the app accepted the event, not that the user saw it.

Not suitable for anything urgent: polling runs at most once a minute, only while the phone app is running, and nothing is delivered while the glasses are disconnected or a Plugin is open.

**Testing** needs an installed private build. QR preview never sends notifications. An installed beta or store version takes precedence over the private build.

Notifications start off. The phone app asks once, when the user first opens the installed Plugin, and dismissing that prompt leaves them off. Reinstalling the app resets the choice. If nothing shows on the glasses, check all three switches under Settings, General, Notifications, Glasses:

1. Glasses notifications
2. Sources, Plugins, then the app
3. Display, Notification pop-ups. With this one off, the phone app still accepts and acknowledges events, so the backend looks healthy while the wearer sees nothing.
