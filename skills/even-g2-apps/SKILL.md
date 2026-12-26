---
name: even-g2-apps
description: Build, test, package and ship apps for Even Realities G2 smart glasses and the R1 ring on Even Hub. Use whenever the user mentions Even G2, Even R1, Even Hub, Even Realities, even_hub_sdk, evenhub-cli, .ehpk files, an app.json with package_id and edition, or wants a glasses app, HUD, teleprompter, ring-controlled app, Dashboard Widget or glasses notification for these devices, even if they only say "my glasses" or "my ring" in that context. Also use to debug, review or fix an existing Even Hub app, for example taps that do nothing, a blank display, blocked network calls, "test version expired" or a review rejection. Not for Even G1 apps, other smart glasses, or the Even enterprise native SDK.
---

# Even G2 and R1 apps

An Even Hub app is a web page (TypeScript, any framework or none) running in a WebView inside the Even Realities phone app. It draws on the glasses only through SDK calls. The glasses run none of your code, and the R1 ring is an input device, not a place to run anything.

Facts here were checked on 26 December 2026 against SDK 0.0.16, CLI 0.3.2, simulator 0.9.5 and pretext 0.1.4. This platform changes monthly, so start with:

```bash
npm view @evenrealities/even_hub_sdk version minAppVersion
npm view @evenrealities/evenhub-cli version
npm view @evenrealities/evenhub-simulator version
```

If the SDK is newer, skim its README changelog and `dist/index.d.ts` before relying on limits below. When sources disagree, trust the installed `.d.ts` and observed behavior over prose, including this file. `references/known-conflicts.md` lists places where official docs, the official agent plugin and the shipped code contradict each other.

## Pick the shape of the app

| Need | Build | Notes |
|---|---|---|
| Interactive screens, sensors, mic, ring control | **Plugin** (always present) | SDK calls from the WebView |
| Glanceable info on the glasses Dashboard | Plugin + **Widget** | Declarative JSON, no tap actions, needs a backend. App 2.5.0+ |
| Alerts while the app is closed | Plugin + Widget + **notify** | Phone polls your backend. App 2.5.0+ |

Read `references/widgets-and-notifications.md` before building either optional part. Do not add them unless the user wants them.

Ask the user only what changes the build and is not already clear: what the wearer needs to see at a glance, where the data comes from, and whether it must keep working with the phone locked. If the idea needs something the hardware lacks (camera or speaker on the glasses, haptics, color, custom fonts, per-pixel drawing, ring health data), say so first and offer the nearest thing that works.

## Workflow

1. **Scaffold.** Copy `assets/starter/` from this skill. It is a working timer app with a tested helper layer. Keep `src/glasses.ts` and `src/text.ts`, replace `src/main.ts`, and set the names in `app.json`, `package.json` and `index.html`. For an existing project, keep its structure and bring over only what it lacks.
2. **Design the screens** as a list of pages, each with its containers, its one capturing container, and what tap, double tap and swipe do. See `references/display-and-design.md`.
3. **Build**, using `references/sdk-api.md` for signatures and `references/input-and-lifecycle.md` for events, exit and background behavior.
4. **Check in the simulator.** Run `npm run dev`, then `scripts/sim.py` with steps for each screen, and look at the screenshots. See `references/testing.md`.
5. **Check on hardware** by QR code. The user does this part.
6. **Preflight and pack.** `npm run build`, `node scripts/preflight.mjs APP_DIR`, `npm run pack`.
7. **Ship** through beta, then portal review. See `references/shipping.md`.

Say plainly which of these you ran. A simulator pass does not show that real glasses, the ring, permissions, background behavior or the exit dialog work.

## What goes wrong most

Each of these fails quietly or late.

**Taps look like nothing.** A tap has event type 0, and zero values are dropped in transit, so it arrives as `{ sysEvent: { eventSource: 1 } }` with no `eventType`. Check that the envelope exists, then default the type inside it. Writing `event.sysEvent?.eventType ?? 0` turns every scroll and audio frame into a tap. The same rule makes the first list item's index `undefined`.

**Events arrive in different places.** On a text page, taps and double taps come on `sysEvent` and swipes on `textEvent`. On a list page, a tap comes on `listEvent`, a double tap on `sysEvent`, and swipes move the selection without telling you. `toInput()` in the starter folds these into one shape.

**The SDK does not validate much.** It checks z-order, menus and text brightness. It does not check for exactly one `isEventCapture: 1`, unique IDs, bounds or text length. `checkPage()` in the starter does.

**Limits are bytes.** Text is rejected above 999 UTF-8 bytes and list items above 63, although the docs say 1,000 (or 2,000) and 64 characters. Japanese text hits this at a third of the character count.

**Updates to the wrong container succeed.** `textContainerUpgrade` with a mismatched ID or name returns `true` and changes nothing.

**Startup works once.** `createStartUpPageContainer` returns 1 (invalid) on a second call, including after a WebView reload. Use `rebuildPageContainer` from then on.

**Rebuilding drops the menu.** `rebuildPageContainer` without `menuObject` clears the contextual menu.

**Opening the menu looks like a lifecycle change.** It fires foreground-enter (4), and closing it fires foreground-exit (5). Never tear down on 5. Save state there and nothing more.

**Bridge calls collide.** Send one at a time, with a timeout. For fast-changing text, send only the newest value. Images take roughly 0.5 to 2 seconds each.

**Plain objects fail type-checking.** The SDK's container types are classes with a `toJson` method. Use `new TextContainerProperty({...})`, although the README shows literals.

**`setBackgroundState` does not exist** in SDK 0.0.16, though the official plugin has a whole skill for it. Persist with `bridge.setLocalStorage` as state changes and rebuild on launch.

**Packing proves little.** `evenhub pack` accepts bare hostnames, wildcards and empty network whitelists, all of which block every request on the device. Run the preflight script.

**The network needs two permissions.** The exact origin must be in the `app.json` whitelist, and the server must send CORS headers. One does not replace the other.

**Unscoped package names are not Even's.** `evenhub` and `evenhub-simulator` on npm belong to a third party (a security placeholder when checked). Install the `@evenrealities/` packages and run `npx --no -- evenhub ...`, so npm never installs the other one. The simulator's command was not linked under npm 10.9 (npm 12.2 was fine), so the starter calls it by path.

## Review will reject

- Double tap on the root page must call `shutDownPageContainer(1)`, the system exit dialog. Mode 0, a custom dialog or no response all fail.
- `name` must not contain "Even", in any case, without written approval.
- Every declared permission must be used, and every one covered by the privacy policy.
- No API keys in the package, including `VITE_*` variables, which are compiled in. Proxy third-party APIs through a server the user controls.
- First launch must show something useful on the glasses, never a blank screen. If setup on the phone is needed, say so on the glasses.
- State must survive five minutes with the phone locked, and the core flow must work from the glasses and ring alone.

## R1 ring

The ring sends the same gestures as the temple touchpads: tap, double tap, swipe up, swipe down, and tap then long press. Supporting it needs no pairing code or permission.

- `sysEvent.eventSource` is 1 for the right temple, 2 for the ring and 3 for the left. Only `sysEvent` has it, so **swipes and list taps cannot be attributed to the ring**. Do not design a feature that depends on that.
- The ring is optional. Never make it the only way to do something.
- The SDK exposes no ring sensors or health data. The types include a `Ring1` device model, but the docs describe no way to query the ring separately, so do not promise ring battery or status.
- The simulator always reports source 1. Ring-specific behavior needs real hardware.

## Bundled files

| Path | Use |
|---|---|
| `assets/starter/` | Project to copy |
| `assets/widget/` | Widget manifest and layout to copy into `public/widget/` |
| `scripts/preflight.mjs` | Checks what `evenhub pack` misses. Node only |
| `scripts/sim.py` | Runs the simulator, sends input, reads the console, saves screenshots |
| `scripts/make_icon.py` | Makes a store icon that passes the pixel rules from a 12x12 text drawing |
| `references/sdk-api.md` | Methods, containers, events, enums |
| `references/display-and-design.md` | Canvas, text measurement, glyphs, images, layouts, phone page |
| `references/input-and-lifecycle.md` | Gestures, menu, long press, exit, background |
| `references/device-and-network.md` | Mic, IMU, location, photos, storage, whitelist and CORS |
| `references/widgets-and-notifications.md` | Dashboard Widgets, notify backend contract |
| `references/testing.md` | Simulator, QR, private and beta builds, troubleshooting |
| `references/shipping.md` | `app.json`, CLI, icon, review checklist |
| `references/known-conflicts.md` | Where official sources disagree, and what to follow |

Official docs: https://hub.evenrealities.com/docs/get-started/overview
