# even-g2-apps

An agent skill for building apps for [Even Realities](https://www.evenrealities.com) G2 smart glasses and the R1 ring. It covers Even Hub apps, Dashboard Widgets, notifications and the Enterprise SDK, from first screen to store review, and when Even's own Terminal Mode is enough.

Unofficial. Not affiliated with or endorsed by Even Realities.

## Install

**Claude Code**

```
/plugin marketplace add w1ndy-git/even-g2-apps
/plugin install even-g2-apps@even-g2-apps
```

Update later with `/plugin marketplace update even-g2-apps`.

**Claude apps**: download `even-g2-apps.skill` from [Releases](https://github.com/w1ndy-git/even-g2-apps/releases) and add it as a skill.

**Other agents**: copy `skills/even-g2-apps/` to wherever your agent reads skills.

This repository uses SHA-256 object names, which needs Git 2.29 or later. Some tools built on other Git libraries cannot clone it. Use the release file there.

## What you get

- Instructions that start from what fails quietly on this platform
- A starter app and modules for networking, microphone, images, and a small backend
- Scripts to drive the simulator without a screen, check an app before packing, and draw a valid store icon
- A list of places where Even's docs, tools and official plugin disagree, with what was observed

## How far to trust it

Claims about the SDK, CLI and simulator are executable tests in `maintenance/contracts.mjs`. The starter and modules run in the simulator on every change.

**Nothing here has been verified on physical glasses or a ring.** The Enterprise guide is from documentation only.

## How it stays current

| | |
|---|---|
| **Every Monday** | The Watch workflow compares Even's docs (by section), packages and repositories with the last baseline, runs the claims against the newest versions, and opens an issue listing what changed and which files to review |
| **On each use** | `scripts/freshness.mjs` tells the agent if the installed skill is behind |
| **To update** | Point an agent at the open issue and this repository. `AGENTS.md` has the steps |

`maintenance/state.json` holds fingerprints of the docs, not copies.
