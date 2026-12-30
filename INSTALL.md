# Installing Kerf: steps for an AI agent

You are reading this because someone asked you to install Kerf for them. Kerf is a plugin that adds its rules and checks to every Claude Code session. Its installer is a full-screen menu in the terminal: you open it, the user presses enter.

Kerf is a beta and can make results worse. Tell the user so before you start.

Install it globally, for this user and every folder, never only for the current project. Run only the commands below.

## 1. Check what is there

```bash
node --version
claude --version
git --version
claude plugin list
```

- Node must be 22 or newer. If Node, Git or Claude Code is missing or too old, say so and ask before you install or update it.
- If `kerf@kerf` is already in the list with `Scope: user` and enabled, leave it as it is, tell the user, and stop here.
- If `ponytail` is in the list and enabled, tell the user that two rule sets would apply at once. Ask whether to run `claude plugin disable` with the name from the list. Do not turn it off without a yes.
- The page check needs a browser built on Chromium: Chrome, Edge, Brave, Vivaldi, Opera, Chromium or a relative. Kerf finds it by itself. With only Firefox or Safari everything else still works. `CHROME=<path>` names a browser that is not found.

## 2. Open the installer for the user

Do not run it in your own shell, because the menu needs a real terminal. Open it once, in a new window.

Windows, from any shell:

```bash
powershell -NoProfile -Command "Start-Process cmd -ArgumentList '/k npx -y github:xpwh/kerf'"
```

macOS:

```bash
osascript -e 'tell application "Terminal" to do script "npx -y github:xpwh/kerf"' -e 'tell application "Terminal" to activate'
```

Linux with a desktop:

```bash
(setsid x-terminal-emulator -e npx -y github:xpwh/kerf >/dev/null 2>&1 &)
```

Then tell the user: the first start can take a moment, "Install" is already selected, press enter.

If no window can open, for example over SSH, or the command fails, install it yourself:

```bash
claude plugin marketplace add xpwh/kerf --scope user
claude plugin install kerf@kerf --scope user
```

## 3. Check and tell the user

Once the user says it is done, or after you installed it yourself, `claude plugin list` must show `kerf@kerf` as enabled with `Scope: user`. Then tell the user:

- What was installed, and what you skipped or could not check.
- The plugin loads by itself in every new session, so they need to start a new one.
- `npx -y github:xpwh/kerf` opens the same menu again to update or remove Kerf.
- Kerf may be used and changed for oneself and inside a company, but not passed on. See [LICENSE](LICENSE).

## Update

```bash
claude plugin marketplace update kerf
claude plugin update kerf@kerf --scope user
```

## Remove

```bash
claude plugin uninstall kerf@kerf --scope user
claude plugin marketplace remove kerf
```

If an older version of this guide installed the command `kerf`, `npm uninstall -g kerf` removes it.
