# Testing

| Stage | Per change | Shows | Does not show |
|---|---|---|---|
| Simulator | Instant | Layout, logic, input routing | Ring, IMU, status events, permissions, timing, Widgets |
| QR sideload | Under 1 s | Real glasses, ring, mic, hot reload | Manifest, whitelist, background, some permission prompts |
| Private build | About 10 s | Real package, permission prompts, install and update | Glasses menu, a locked phone for long, other people |
| Beta build | About 30 s | Everything, as reviewers see it | |

## Simulator

Start the dev server in the background, then:

```bash
python3 scripts/sim.py --project APP_DIR --url http://localhost:5173 \
  expect:APP_READY lit:300 shot:home.png \
  down click wait:1 shot:detail.png \
  context_menu shot:menu.png click \
  double_click
```

Log `APP_READY` after the first page draws, as the starter does, so scripts have something to wait for. **Open the screenshots.** `lit` only rules out a blank screen, and `pixel:X,Y` prints one brightness value.

Cover at least: first launch, every page, the first list item (index 0), back, both answers to the exit dialog, the longest realistic text, and a failed network request.

Headless Linux needs `apt-get install -y libwebkit2gtk-4.1-0 xvfb xauth`. If that cannot be installed, say the app was built but not run, and give the user the command. The user can open the window themselves with `npm run simulate`.

Use 0.10.0 or later. It follows the glasses more closely in text layout, scrolling and lists, shows the exit dialog, and rejects long container names and a fifth list. Screenshots from older versions will not match.

Things that differ from the glasses:

- `context_menu` toggles, so sending it twice closes the menu. A page rebuild does not close it.
- Storage survives a page reload but not a simulator restart.
- `eventSource` is always 1 on taps and absent on long press.
- `audioControl` returns `false` on a machine without an audio input.
- The font is close, not identical.

The API behind the script is on `http://127.0.0.1:PORT/api/`: `ping`, `screenshot/glasses`, `screenshot/webview`, `console` (with `since_id`; `DELETE` clears) and `input`. In raw screenshots brightness is in the alpha channel, so converting to RGB turns everything green.

## On the glasses by QR

1. Once: sign in at hub.evenrealities.com with the same account as the phone app, then force-quit and reopen the phone app. A Scan QR button appears in the Even Hub tab. There is no developer switch.
2. `npm run dev`
3. `npx --no -- evenhub qr --url http://LAN_IP:5173` with the computer's LAN address, not localhost. macOS: `ipconfig getifaddr en0`. Linux: `hostname -I`.
4. Scan from the Even Hub tab.

| Symptom | Likely cause |
|---|---|
| "Couldn't connect" | Firewall blocks Node. Open the URL in the phone's browser to confirm |
| Nothing happens after scanning | Wi-Fi isolates devices. Use a phone hotspot or Tailscale |
| Worked, then blank after an edit | Hot reload lost its socket. Rescan, or pin `server.hmr.host` to the LAN IP |
| Blank from the start | Bridge not awaited, page rejected, or an exception. Read the console |
| Taps ignored | No capturing container, or taps handled on `textEvent` |

Logs from the phone are in the app's developer console.

## Private build

Upload with the CLI or in the portal, then install on the phone from **Even Hub, Me, Apps, Private builds**. Only your own account sees it, and it starts from the phone, not the glasses menu. Permission prompts appear when the feature is first used, not at launch. There is no scripted install.

## Beta build

Needed for the glasses menu, background behavior and the review rehearsal. Commands are in `shipping.md`. The tester accepts the email, then installs from **Me, Beta tester**.

"Test version expired" means the build is not on beta or the tester is not `Active`. Check both.

Before submitting, on the beta build with real hardware:

1. Lock the phone for five minutes. The app is where it was left.
2. Double tap on the root page shows the system dialog. Cancel, and the app still works. Confirm, and the phone page closes.
3. Open Conversate or Navigate afterwards. It starts without restarting the glasses.
4. Deny each permission once. The app explains what to do.
5. Run the core flow with temples only, then with the ring.
6. Launch with no network.
7. The console is clean at startup.
