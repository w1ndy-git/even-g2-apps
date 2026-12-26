# Versions and upgrades

## Pinning

- Pin the SDK exactly in `package.json`. While it is 0.0.x, any patch release can add features or change behavior.
- `min_sdk_version`: the installed SDK. Review expects them to match. Raising it is one-way: people on older versions cannot update.
- `min_app_version`: leave out. The CLI derives it at pack time from `--sdk-ver`. Set it only for a feature that needs a newer phone app, such as Widgets (2.5.0). A user below the floor can install the app but sees an update prompt instead of opening it.
- `edition`: `"202601"`. A new edition is a breaking platform change that you opt into.
- Node 22.13+ or 24+ satisfies the CLI, Vite and the SDK.

Even's policy: a deprecated method works for two more minor releases, first with a warning in the console, then with an error, and then it is removed. Patch releases do not deprecate.

## Moving an app to a newer SDK

1. Read the changelog in the package README for every version in between.
2. Compare the types. This shows more than the changelog does:
   ```bash
   npm pack @evenrealities/even_hub_sdk@OLD @evenrealities/even_hub_sdk@NEW
   ```
   Extract both and diff `dist/index.d.ts`.
3. Update the SDK, `min_sdk_version` and `--sdk-ver` together.
4. Run the simulator script for each screen, then QR, then a beta build with the five-minute lock test.
5. Raise the app's own `version`, and write release notes about what users will notice.

There is no upgrade tool for Even's templates or for this skill's starter. Diff `src/app.ts`, `src/glasses.ts` and `src/text.ts` against the current starter and copy what you need.

## When the skill itself is behind

`node scripts/freshness.mjs` compares the versions this skill was checked against with npm. If something is newer:

- Say so to the user, with the versions.
- Check for an update of the skill (address in `verified.json`).
- Read the changelog for the gap, and prefer the installed types over this skill where they differ.
- Do not refuse to work or silently downgrade the user's project.
