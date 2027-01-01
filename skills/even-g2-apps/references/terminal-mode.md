# Terminal Mode

Even's phone app can drive a coding agent on the user's computer: send prompts, follow the work and answer permission requests from the glasses. It is not part of Even Hub, and nobody has to build an app for it. From the README of `@evenrealities/even-terminal` 0.20.2, the only public documentation found. **Not tested here.**

## Use it or build an app

| The user wants | Do this |
|---|---|
| Claude Code, Codex, OpenCode or another supported agent on the glasses | Set up Terminal Mode |
| The same, with their own server behind it | Write a server with the same HTTP API. The README lists the endpoints and messages. The package has no published license, so do not copy its code |
| Their own screens, or control over where speech is transcribed | Build an Even Hub app. See "Live transcription and voice" in `recipes.md` |

## Set up

1. Node 22.19 or later, then `npm install -g @evenrealities/even-terminal@latest`.
2. `even-terminal --tailscale --provider claude`. Without `--provider`, the default agent is Codex. Without `--tailscale`, it listens on the local network.
3. Scan the QR code in the Even phone app. The first run asks questions, so the user does this part.

It runs in the foreground and has no background mode. An unanswered permission request is denied after 60 seconds and a question is skipped after 120, though some agents use their own limits.

## Keep it safe

- **The pairing token is full control.** Whoever has it can send prompts and approve commands on that computer. The QR code contains it, so never share a screenshot. The README mentions no expiry. Replace it with `even-terminal config token '<value>'` and a restart.
- **Direct connections are plain HTTP.** On shared Wi-Fi, others may be able to read the traffic and the token. Prefer `--tailscale`, which encrypts it.
- `--expose` opens a public tunnel, and `--cloud` connects through Even's cloud. Use neither unless the user asks for it and understands that.
- For Claude, a built-in list of tools runs without asking. To allow only reading and searching that way, run `even-terminal config claude.allowedTools Read,Grep` and restart.

## Privacy

Prompts, replies, commands and file paths pass through Even's phone app on their way to the glasses. See "What passes through Even" in `device-and-network.md`.

The API has no audio. A spoken prompt arrives as text, so it was transcribed before it reached the user's computer, and no official page says where. Someone who needs private speech needs their own app.
