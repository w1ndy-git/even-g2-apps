# Changelog

## 1.2.0

Checked against SDK 0.0.16, CLI 0.3.2, simulator 0.10.0, pretext 0.1.4 and Enterprise SDK 0.1.0-beta.18 on 1 January 2027.

- Simulator 0.10.0: it now shows the system exit dialog, and rejects container names over 15 bytes and a fifth list. The guides said otherwise. Both answers to the dialog can be scripted. The starter asked for 0.9.x and would never have moved on by itself.
- Corrected: any text container that is too short gets a scroll bar, not only the one that captures input.
- Corrected: notification testing left out the "Notification pop-ups" switch. With it off, events are acknowledged but never shown.
- Enterprise SDK: Android scan results are JSON text. Code that casts them to a map finds no glasses.
- New guide: Terminal Mode, for driving a coding agent from the glasses without building an app.
- New section: what passes through Even's phone app and servers, and how to keep speech and addresses private.
- Maintenance: tests for the exit dialog, scroll bars, name length and list count. The starter's tool versions must match the verified ones. The weekly watch also covers `even-terminal`.

## 1.1.0

Checked against SDK 0.0.16, CLI 0.3.2, simulator 0.9.5 and pretext 0.1.4 on 26 December 2026.

- Starter: screen stack (`app.ts`) that handles back, exit, refresh and lifecycle. Relative asset paths for packaged builds.
- Modules for network, microphone and images, including full-screen pictures, and an example backend with a notification queue.
- New guides: recipes, Enterprise SDK, versions and upgrades.
- Tighter limits from Even's own protocol contract: 15-byte container names, 31-byte menu labels, 4 lists per page.
- Corrected: `♦` is not in the glasses font. Mid-gray and brighter all show at full brightness in the simulator.
- `freshness.mjs` reports when the skill is behind.
- Maintenance: weekly watch for upstream changes, claims as tests, end-to-end test, release packaging.

## 1.0.0

- First version.
