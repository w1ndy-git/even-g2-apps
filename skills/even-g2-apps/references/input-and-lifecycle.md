# Input and lifecycle

## Where each gesture arrives

| Gesture | Text container captures | List container captures |
|---|---|---|
| Tap | `sysEvent`, no `eventType` | `listEvent`, `currentSelectItemIndex` absent for item 0 |
| Double tap | `sysEvent` type 3 | `sysEvent` type 3 |
| Swipe up / down | `textEvent` type 1 / 2, only at the scroll edge if text overflows | Handled by firmware, no event |
| Tap then long press, release | `sysEvent` types 9 and 10 | Same |
| Contextual menu choice | `menuItemClickEvent` | Same |

Temple touchpads and the R1 ring produce the same events. Only `sysEvent` carries `eventSource`.

Handle double tap no matter which envelope it comes in, so the user can always leave.

Conventions that match other apps: tap selects or toggles, double tap goes back, and double tap on the root page exits.

The starter's `app.ts` applies the rules below. Use it, or copy its `handle` method.

## Exit

- Root page double tap: `shutDownPageContainer(1)`. The system asks the user to confirm.
- Do not clean up before calling it. The user can cancel, and the app must still work.
- Clean up on `SYSTEM_EXIT_EVENT` (7) and `ABNORMAL_EXIT_EVENT` (6): stop the mic, IMU and location, close sockets, clear timers, unsubscribe.
- Do not add an exit item to the contextual menu. The system already provides Close.
- The dialog behaves like the contextual menu: opening it sends type 4. "No", or another double tap, sends type 5 and your page is back. "Yes" sends type 5, then type 7.
- The simulator imitates it from 0.10.0 on, so script both answers: `double_click click` stays, `double_click down click` exits. Older versions only cleared the page. Check it once on glasses too, because review does.

## Contextual menu

The user opens it with tap then long press. The system adds Display off, Brightness and Close around your items.

- Declare up to 10 actions, but aim for five or fewer. Labels are at most 31 UTF-8 bytes, and under 16 letters reads best.
- Use it for actions the current screen cannot reach.
- Label with verbs. Items never update after a choice, so "Sound: on" goes stale. To change a label, rebuild the page with a new menu.
- Resend the menu with every rebuild that should keep it.
- Opening sends type 4. Choosing sends the click, then type 5. Dismissing sends type 5.

## Tap then long press

Your app may receive types 9 and 10, but the system uses the same gesture for its menu. Treat it as a shortcut to something also reachable by tap or menu. The release can go missing, so reset any "pressing" state on type 5 as well.

## Background and locked phone

What the docs promise is inconsistent. The FAQ says the WebView suspends in the background, while review expects timers to keep running with the phone locked. Write code that is right in both cases:

- Store the end time, not a tick count. Compute what to show from the clock.
- Save with `bridge.setLocalStorage` whenever state changes, and await it.
- On launch, load the state and show the right page. The WebView may have been recreated.
- On type 4, refresh the text, check sockets, and restart the mic or location if they stopped. This also runs whenever the menu opens, so keep it cheap and repeatable.
- On type 5, save. Do not stop anything.
- Reconnect sockets with increasing delays.

QR-sideloaded apps can die when the phone locks. Judge background behavior only on a beta build.

## Wear and connection

`onDeviceStatusChanged` reports `connectType`, `batteryLevel`, `isWearing`, `isCharging` and `isInCase`. Use it to pause work when the glasses come off. The simulator never sends it.
