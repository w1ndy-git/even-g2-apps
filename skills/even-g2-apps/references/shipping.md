# Shipping

## `app.json`

```json
{
  "package_id": "com.yourname.appname",
  "edition": "202601",
  "name": "App Name",
  "version": "1.0.0",
  "min_sdk_version": "0.0.16",
  "entrypoint": "index.html",
  "permissions": [],
  "supported_languages": ["en"]
}
```

| Field | Rule |
|---|---|
| `package_id` | Two or more dot-separated parts of lowercase letters and digits, each starting with a letter. No hyphens. Permanent |
| `edition` | Exactly `"202601"` |
| `name` | 1 to 20 characters, without "Even". Must match the store name |
| `version` | `x.y.z`. Published numbers can never be reused |
| `min_sdk_version` | The SDK version actually installed |
| `min_app_version` | Leave out. The CLI derives it. Set it only to require something newer |
| `entrypoint` | Path inside the build folder |
| `permissions` | Array of `{ name, desc }`, plus `whitelist` for `network`. `desc` is 1 to 300 characters and tells the user why |
| `supported_languages` | At least one of `en de fr es it zh ja ko` |

## Pack

```bash
npm run build
node scripts/preflight.mjs APP_DIR
npx --no -- evenhub pack app.json dist -o app.ehpk --sdk-ver 0.0.16
```

Always pass `--sdk-ver` with the installed SDK. Otherwise the app floor comes from the newest SDK on npm. `--check` also tests whether the package ID is free, and needs a sign-in.

The FAQ gives about 10 MB as the practical package size.

## Upload and test

Signing in, creating apps, inviting people and promoting builds change the user's account or send email. Confirm before running them, and let the user type their own password.

```bash
npx --no -- evenhub login                                  # the user runs this
npx --no -- evenhub create app.ehpk --name "App Name" --tagline "One line" --icon icon.png
npx --no -- evenhub upload app.ehpk -m "What changed"      # later versions
npx --no -- evenhub testers add person@example.com
npx --no -- evenhub promote 1.0.0 --to beta
npx --no -- evenhub ls com.yourname.appname                # channel should read beta
npx --no -- evenhub testers                                # tester should read Active
```

- Tagline up to 50 characters, description 2,000, changelog 500.
- One beta slot per app. Promoting replaces the build there.
- Invitations expire after seven days, ten per address. `--reinvite` breaks the earlier link.
- Submitting for review and publishing happen only in the portal: Builds tab, click the build's tag, choose Public.

Every command takes `--json`. Exit codes worth handling:

| Code | Meaning |
|---|---|
| 2 | Not signed in |
| 4 | Already exists. For `create`, use `upload`. For `upload`, raise `version` |
| 5 | Build is on a channel. Delist first |
| 7 | Listing is published or in review. Edit in the portal |
| 8 | Rate or invitation limit |
| 9 | Rejected locally, nothing changed. Fix the input |
| 10 | Network or server error. Check state before retrying |
| 11 | The server change happened, and a later local step failed. Do not repeat the command |

In CI, `login --email ADDRESS --password-stdin` (CLI 0.3.2) reads the password from a pipe. Take it from the CI secret store, never from an argument. Give each job its own `XDG_CONFIG_HOME`, because credentials and upload drafts are kept there. On a failure, read `partial` in the JSON before repeating a write.

## Icon

24 x 24 PNG. Each pixel is transparent or opaque `#F4F4F4`, and lit pixels must form 2 x 2 blocks. Draw it as 12 lines of 12 characters:

```bash
python3 scripts/make_icon.py drawing.txt icon.png
```

Look at the result at actual size. Reviewers reject illegible icons. One solid, recognizable shape works best.

## Review checklist

Reviewers install the build and use it with the phone locked.

- [ ] Preflight has no failures, and each warning was considered
- [ ] All beta checks in `testing.md` pass on real glasses
- [ ] Root double tap opens the system exit dialog
- [ ] First launch explains itself on the glasses, and setup is not asked for twice
- [ ] Long tasks finish while locked, and the app still responds after two idle minutes
- [ ] Privacy policy covers every permission and names every backend domain
- [ ] Screenshots come from the simulator and match the glasses
- [ ] Icon foreground and background both supplied, no color
- [ ] No medical diagnosis, financial advice, emergency use or offensive content
- [ ] Release notes for each language, 1 to 3 lines, about what the user gets
- [ ] With a Widget or notifications: tested from the installed package with the dev server off

Published versions cannot be edited or rolled back. Fix forward with a higher version, which is reviewed again.
