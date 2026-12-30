# Installing Kerf: steps for an AI agent

You are reading this because someone asked you to install Kerf for them. Kerf has two parts:

- **Plugin:** adds the Kerf rules and checks to every Claude Code session.
- **Launcher:** the command `kerf`, a full-screen menu in the terminal that starts Claude Code with Kerf.

Install both parts globally, for this user and every folder, never only for the current project. If they did not say which part they want, install both. Run only the commands below, and only for the part they want.

## 1. Check what is there

```bash
node --version
claude --version
git --version
claude plugin list
```

- Node must be 22 or newer. If Node, Git or Claude Code is missing or too old, say so and ask before you install or update it.
- If `ponytail` is in the list and enabled, tell the user that two rule sets would apply at once. Ask whether to run `claude plugin disable` with the name from the list. Do not turn it off without a yes.
- If `kerf@kerf` is already in the list with `Scope: user` and enabled, leave the plugin as it is and skip step 2. If `kerf --help` already works, leave the launcher as it is and skip step 3.
- The page check needs a browser built on Chromium: Chrome, Edge, Brave, Vivaldi, Opera, Chromium or a relative. Kerf finds it by itself. With only Firefox or Safari everything else still works. `CHROME=<path>` names a browser that is not found.

## 2. Plugin

```bash
claude plugin marketplace add xpwh/kerf --scope user
claude plugin install kerf@kerf --scope user
```

Check: `claude plugin list` shows `kerf@kerf` as enabled with `Scope: user`. If it says `project` or `local`, uninstall it with that scope and install it again as above.

## 3. Launcher

```bash
npm install -g github:xpwh/kerf
```

Check, from a different folder: `kerf --help` prints a line that starts with `kerf [folder]`. Do not run `kerf` without `--help` in your own shell, because the menu needs a real terminal. Step 4 opens one.

If npm reports missing permissions, do not use `sudo` on your own. Show the error and let the user decide.

## 4. Open the launcher for the user

If you installed the launcher, end by opening it in a new terminal window. Replace `<folder>` with the project folder you are working in, or the home folder.

Windows, from any shell:

```bash
powershell -NoProfile -Command "Start-Process cmd -ArgumentList '/k kerf' -WorkingDirectory '<folder>'"
```

macOS:

```bash
osascript -e 'tell application "Terminal" to do script "cd \"<folder>\" && kerf"' -e 'tell application "Terminal" to activate'
```

Linux with a desktop:

```bash
cd "<folder>" && (setsid x-terminal-emulator -e kerf >/dev/null 2>&1 &)
```

Open it once. If no window can open, for example over SSH, or the command fails, tell the user to type `kerf` in a terminal instead.

## 5. Tell the user

- What you installed, and what you skipped or could not check.
- Both work in every folder. The plugin loads by itself in every new session, so they need to start a new one.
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
