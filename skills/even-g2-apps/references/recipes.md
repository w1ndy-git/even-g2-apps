# Recipes

How to put the starter and modules together for common apps. Copy modules from `assets/modules/` into `src/`. All of them are exercised in the simulator by this skill's own tests.

| Module | Gives you |
|---|---|
| `app.ts` (in the starter) | Screen stack: back, exit, timed refresh, menu, lifecycle |
| `net.ts` | `getJson` with a timeout and readable failures, `cached` with fallback to old data |
| `mic.ts` | `Mic` start, stop, resume after background, `level` meter |
| `image.ts` | `toPng`, `loadPicture`, `fullScreenPage`, `sendFullScreen` |
| `assets/backend/worker.js` | API proxy, Widget endpoint, notification queue |

## Adding a screen

A screen is an object with `page()`, usually `text()` for values that change, and `onInput()`. Navigate with `app.push(...)`; double tap returns. Use `app.refresh()` when only text changed and `app.redraw()` when the layout or menu did. Fixed-width digits do not exist, so a centered value shifts slightly as it changes. Left-align it if that distracts.

## Live data (weather, prices, status)

1. `cached(glasses, 'key', maxAge, () => getJson(url))`.
2. Show a loading line first, then the data and its age. When `stale` is true, say so.
3. On failure with nothing cached, show the `NetError` message and "Tap: retry".
4. Refresh on `onForeground` if the data is old, not on a fast timer.

Put the origin in the whitelist. If the API needs a key or lacks CORS, go through your own server.

## Reading and teleprompting

`paginate(text, 568, 243)` fits a 576 x 251 box with 4 px padding. Keep pages in memory and move with `setText` on swipe. Save the page number on every turn. For auto-advance, use `everyMs` and work out the page from the start time, so a suspended timer catches up. Let the user import text on the phone page.

## Live transcription and voice

1. Show "Listening" on the glasses before calling `mic.start()`, and say so if it returns `false`.
2. Send PCM to your server over a WebSocket (`wss://` in the whitelist). The server holds the provider key.
3. Render the last few lines with `setText`. It drops intermediate versions by itself.
4. `onForeground`: `mic.resume()` and reconnect the socket if it closed.
5. `onExit`: `mic.dispose()`.

Recording other people is regulated in many places. Make capture obvious and easy to stop.

## Remote control and home automation

A list of actions with the result shown as text. Send, show "Sent", then confirm or report failure. Use the contextual menu for rare actions. Devices on the local network usually speak plain HTTP without CORS, and the docs limit plain HTTP to development, so go through a server with HTTPS.

## Location and navigation

`startAppLocationUpdates` with `distanceFilter`, and big text over maps: next turn, distance, street. Redraw only when the instruction changes. Never require the wearer to look for long or to use the phone.

## Pictures and charts

Draw on a canvas at the container's size and send with `toPng`. For the whole display, `await app.glasses.show(fullScreenPage())` and then `sendFullScreen`. Use `{ dither: true, white: 150 }` for photos. For numbers over time, a row of `▁▂▃▄▅▆▇█` in a text container updates far faster than an image.

## Settings on the phone

Build the form on the phone page and save with `glasses.save`. Call `app.redraw()` afterwards so the glasses follow. On first launch without settings, the glasses should say "Open the phone to finish setup", not stay blank.

## React, Vue and Svelte

Keep `Glasses` and `App` in a plain module, created once, and let components subscribe to your state. Do not create them in a component: React's development mode runs effects twice, and remounting would register input handlers again. Do not tie glasses pages to component rendering.

## Alerts while the app is closed

Needs a Widget and a backend. See `widgets-and-notifications.md`, and start from `assets/backend/worker.js`.
