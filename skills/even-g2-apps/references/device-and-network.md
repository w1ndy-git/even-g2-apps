# Device features, storage and network

Declare the matching permission in `app.json` before calling any of these, and test what happens when the user denies it.

| Feature | Call | Permission | Needs startup page |
|---|---|---|---|
| Glasses mic | `audioControl(true, AudioInputSource.Glasses)` | `g2-microphone` | Yes |
| Phone mic | `audioControl(true, AudioInputSource.Phone)` | `phone-microphone` | No |
| IMU | `imuControl(true, ImuReportPace.P500)` | None | Yes |
| Location | `getAppLocation`, `startAppLocationUpdates` | `location` | No |
| Album | `pickImageFromAlbum()` | `album` | No |
| Phone camera | `captureImageFromCamera()` | `camera` | No |

There is no permission for user info, clipboard, files or Bluetooth.

## Microphone

- 16 kHz, signed 16-bit little-endian, mono PCM in `event.audioEvent.audioPcm`. The simulator sends 3,200 bytes every 100 ms.
- Check the boolean result. It is `false` if the startup page is missing or no input is available.
- `speakerRole` (`self`, `other`, `unknown`) comes from an app algorithm, and `direction` is a raw value. Both fall back to `unknown` and `null`, so never depend on them.
- Speech to text needs an outside service. Send audio to your own server, which holds the key.
- Show on the glasses when the mic is on, and stop it on exit.
- Throttle transcript rendering. The starter's `setText` already keeps only the newest value.

## IMU

Samples arrive as `sysEvent` type 8 with `imuData` x, y, z. The pace codes 100 to 1000 are not Hz, and the units are undocumented. Calibrate on hardware. The simulator sends none.

## Location

- One reading: `getAppLocation({ accuracy, timeoutMs })`. Returns `null` on timeout, denial or bad data.
- Stream: `startAppLocationUpdates({ accuracy, intervalMs, distanceFilter })` with `onAppLocationChanged`, then `stopAppLocationUpdates()`.
- Use the lowest accuracy that works.

## Photos

Both calls return one image as base64 with `mimeType`, or `null` if cancelled or denied. Scale to the container size on a canvas before sending to the glasses.

## Storage

`bridge.setLocalStorage` and `getLocalStorage` hold strings in the phone app. Check the returned boolean, and handle missing or unreadable data. Split very large values over several keys.

Browser `localStorage` and IndexedDB belong to the WebView origin. The docs say they persist, and the official plugin says they do not reliably. Use the bridge for anything that matters.

Never store secrets in the package. Console output is visible in the phone app's developer console, so do not log them either.

## Network

A request must pass two separate checks:

1. The phone app compares the origin with the `network` whitelist.
2. The browser engine enforces CORS.

```json
{
  "name": "network",
  "desc": "Loads the weather forecast.",
  "whitelist": ["https://api.example.com", "wss://live.example.com"]
}
```

- Full origin with scheme. No bare hosts, wildcards or paths. One entry per origin.
- HTTPS and WSS in production.
- Changing the list means packing and uploading a new version.
- If a third-party API sends no CORS headers, call it from your own server and whitelist that. Avoid public CORS proxies.
- JSON bodies and custom headers trigger a preflight, so the server must answer `OPTIONS` with the allowed methods and headers.
- Works in `curl` but not in the app almost always means CORS.
- A Vite dev proxy hides CORS problems until the packaged build. Test the real origin before shipping.

Use `AbortSignal.timeout(...)` on every fetch, show cached data while loading, and show a readable failure on the glasses.

Widget and notification requests are different: the phone app makes them natively, with no CORS.
