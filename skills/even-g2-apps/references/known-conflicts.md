# Where official sources disagree

Checked 26 December 2026 by reading the docs and running the shipped packages. "Tested" means observed in SDK 0.0.16, CLI 0.3.2 or simulator 0.9.5, not on physical glasses. Recheck a row before relying on it if versions have moved.

| Topic | Claim | Follow |
|---|---|---|
| State across background | The official plugin's `background-state` skill uses `setBackgroundState` and `onBackgroundRestore` | Tested: neither is exported, and imports fail to compile. The docs do not mention them. Use bridge storage |
| Object literals | The SDK README and official `glasses-ui` skill assign plain objects to SDK types | Tested: fails type-checking (`toJson` missing). Use `new` |
| Several capturing containers | The official input skill says the SDK rejects them | Tested: the SDK validator passes them. The simulator host rejects more than one, and accepts none |
| Text length | Docs: 1,000 characters, or 2,000 for upgrades | Tested: over 999 bytes is rejected everywhere, including upgrades |
| List items | Docs: 64 characters | Tested: over 63 bytes is rejected |
| Empty whitelist | The official templates say `pack` rejects it | Tested: accepted, as are bare hosts and wildcards |
| Long press automation | The official plugin says the simulator API cannot send it | Tested: `long_press` and `long_press_release` work since 0.9.1 |
| Notification header | The official plugin says `X-EvenHub-Device-SN` | The docs say `X-EvenHub-Recipient-Id`, with the serial number only in old test builds |
| Widget POST | The official plugin says upload accepts GET only | Tested: CLI 0.3.2 packs POST. Portal acceptance unknown. Prefer GET |
| Widget image size | Docs: up to 100 px | Tested: CLI packs 101 px and rejects 19. Stay within 20 to 100 |
| User's language | FAQ: `getDeviceInfo().locale` | Tested: no such field. Use `navigator.language`, or `getUserInfo().country` as a hint |
| User info permission | FAQ mentions one | Not a valid permission name |
| Emoji | FAQ: unsupported | Pretext 0.1.4 has emoji metrics and the simulator draws them. Unknown on glasses. Avoid |
| Running in the background | FAQ: the WebView suspends. Review: timers must finish while locked | Handle both. See `input-and-lifecycle.md` |
| Browser storage | FAQ: persists. Official plugin: unreliable | Use bridge storage |
| Starter templates | `evenhub-templates` pins SDK 0.0.10 and `min_app_version` 2.0.0 | Outdated. Use this skill's starter |
| Speech template | Puts the provider key in `VITE_STT_API_KEY` | Compiled into the package, which review forbids. Proxy it |
| `npx evenhub-simulator` | Shown throughout official material | Tested: npm 10.9 did not link the command (two Even packages claim the name), npm 12.2 did. Unlinked, npx looks up the unscoped name, owned by a third party. Run it by path or `npm run simulate` |

## Not covered

This skill does not cover the Enterprise section of the docs (native Android and iOS SDK, licenses, firmware updates), which is a separate product.
