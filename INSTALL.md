# Installing Kerf: steps for an AI agent

You are reading this because someone asked you to install Kerf for them. Kerf has two parts:

- **Plugin:** adds the Kerf rules and checks to every Claude Code session.
- **Launcher:** the command `kerf`, a full-screen menu in the terminal that starts Claude Code with Kerf.

If they did not say which part they want, install both. Run only the commands below, and only for the part they want.

## 1. Check what is there

```bash
node --version
claude --version
git --version
claude plugin list
```

- Node must be 22 or newer. If Node, Git or Claude Code is missing or too old, say so and ask before you install or update it.
- If `ponytail` is in the list and enabled, tell the user that two rule sets would apply at once. Ask whether to run `claude plugin disable` with the name from the list. Do not turn it off without a yes.
- The page check also needs Chrome or Edge. Without them everything else still works.

## 2. Plugin

```bash
claude plugin marketplace add xpwh/kerf
claude plugin install kerf@kerf
```

Check: `claude plugin list` shows `kerf@kerf` as enabled.

## 3. Launcher

```bash
npm install -g github:xpwh/kerf
```

Check: `kerf --help` prints a line that starts with `kerf [folder]`. Do not run `kerf` without `--help` yourself, because the menu needs a real terminal and a person.

If npm reports missing permissions, do not use `sudo` on your own. Show the error and let the user decide.

## 4. Tell the user

- What you installed, and what you skipped or could not check.
- The plugin works from the next session on, so they need to start a new one.
- The launcher starts with `kerf` in a project folder. `kerf --still` runs it without the animation.
- Kerf may be used and changed for oneself and inside a company, but not passed on. See [LICENSE](LICENSE).

## Update

```bash
claude plugin marketplace update kerf
claude plugin update kerf@kerf
npm install -g github:xpwh/kerf
```

## Remove

```bash
claude plugin uninstall kerf@kerf
claude plugin marketplace remove kerf
npm uninstall -g kerf
```
