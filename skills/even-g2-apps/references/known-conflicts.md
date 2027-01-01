# Where official sources disagree

Checked by reading the docs and running the shipped packages, at the versions in `verified.json`. "Tested" means observed in the SDK, CLI or simulator, **not on physical glasses**. The "contract" is `evenhub_commands.json` in Even's `enterprise_sdk` repository. Recheck a row before relying on it if versions have moved.

| Topic | Claim | Follow |
|---|---|---|
| State across background | The official plugin's `background-state` skill uses `setBackgroundState` and `onBackgroundRestore` | Tested: neither is exported, and imports fail to compile. The docs do not mention them. Use bridge storage |
| Object literals | The SDK README and official `glasses-ui` skill assign plain objects to SDK types | Tested: fails type-checking (`toJson` missing). Use `new` |
| Several capturing containers | The official input skill says the SDK rejects them | Tested: the SDK validator passes them. The simulator host rejects more than one, and accepts none |
| Text length | Docs: 1,000 characters, or 2,000 for upgrades | Tested: over 999 bytes is rejected everywhere, including upgrades |
| List items | Docs: 64 characters | Tested: over 63 bytes is rejected |
| Longer text on upgrades | Docs: 2,000 characters. Even's protocol contract: 1,999 bytes | The simulator still rejects over 999. Use 999 |
| Container name | Docs: 16 characters | Tested: over 15 bytes is rejected, as the contract says. Simulators before 0.10.0 did not check |
| Menu label | Docs and SDK: 32 bytes | The contract says 31 bytes |
| Number of lists | Docs: 8 text and list containers, mixed freely | Tested: a fifth list is rejected, as the contract says. Simulators before 0.10.0 accepted it |
| Card suit glyphs | Docs list `♠♣♥♦` as reliable | Tested: `♦` is not in the font |
| Asset paths | The first-app page needs `base: './'` in the Vite config. The official templates leave it out | Set it, as the starter does |
| Signing in from CI | Docs: `login` needs a terminal | CLI 0.3.2 has `--password-stdin` |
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
| Apps outside Even Hub | The architecture page suggests a web app at your own address, with no packaging or review | No page says how it would reach the glasses, and the SDK only works inside Even's phone app. Do not plan on it |
| Enterprise SDK version | The docs site's native page: beta.17 | The repository and Maven Central have beta.18. Follow the repository |
| Starter templates | `evenhub-templates` pins SDK 0.0.10 and `min_app_version` 2.0.0 | Outdated. Use this skill's starter |
| Speech template | Puts the provider key in `VITE_STT_API_KEY` | Compiled into the package, which review forbids. Proxy it |
| `npx evenhub-simulator` | Shown throughout official material | Tested: npm 10.9 did not link the command (two Even packages claim the name), npm 12.2 did. Unlinked, npx looks up the unscoped name, owned by a third party. Run it by path or `npm run simulate` |
