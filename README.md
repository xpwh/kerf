<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="media/logo-dark.svg">
    <img src="media/logo.svg" width="180" alt="Kerf logo: a saw blade with a K cut in two">
  </picture>
</p>

<h1 align="center">Kerf</h1>

<p align="center">Least code, whole result. A plugin for Claude Code, inspired by <a href="https://github.com/DietrichGebert/ponytail">Ponytail</a>.</p>

<h1 align="center">BETA: results can be worse</h1>

> [!WARNING]
> **Kerf is an early beta. A disaster is unlikely, worse results are possible.** It consists of text rules and a few small scripts. Its hooks delete none of your files, send nothing over the network and give the agent no extra permissions.
>
> What can go wrong:
>
> - **Too little code.** The rules push for less. In a large, old project the agent may leave out something that was needed. Kerf was only tested on small tasks.
> - **0.3 may be worse than 0.2.** Only 0.2 was measured. 0.3 loads the page rules only when your message sounds like a page or an app. If that fails and the agent does not read them itself, the page gets weaker.
> - **False safety.** The stop check only sees whether some command succeeded after the last edit, not whether the code is right.
> - **Flattering tests.** The author of Kerf picked the tasks and improved Kerf on 11 of the 13. On the two others both plugins passed everything. The judge preferred Kerf, Ponytail was faster.
> - **macOS and Linux** are untested.
>
> Use it in projects under version control. Where real customer data is involved, check every change yourself, with or without Kerf.

A kerf is the width a saw removes. Kerf tells the agent to keep the machinery small (layers, options, dependencies, files), the result complete (behaviour, content, design, error cases, security, accessibility) and the number of steps low.

<p align="center">
  <a href="#benchmark"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="media/benchmark-dark.svg">
    <img src="media/benchmark.svg" width="640" alt="Kerf 0.2 against Ponytail 5.4.0. Runs that passed every check: 39 and 35 of 39. Votes from a blind AI judge: 40 and 2 of 42. Total cost: $9.89 and $10.57. Total time: 32.4 and 32.8 minutes.">
  </picture></a>
</p>

What these numbers can and cannot say is under [Benchmark](#benchmark).

## Install

```bash
npx -y github:xpwh/kerf
```

This opens the installer, a full-screen menu in the terminal. It installs the plugin for every folder, and later updates or removes it with the same command. Arrows and enter, or the numbers; any key skips the intro. `KERF_STILL=1` turns the animation off.

Or let your AI agent do it. Paste this into Claude Code:

```
Install Kerf for me. Follow https://raw.githubusercontent.com/xpwh/kerf/main/INSTALL.md
```

Or do it by hand, inside Claude Code:

```
/plugin marketplace add xpwh/kerf
/plugin install kerf@kerf
```

Or try a downloaded copy for one session, from the folder that contains `kerf`:

```bash
claude --plugin-dir ./kerf
```

Needs Node 22 or newer. The page check needs a browser built on Chromium: Chrome, Edge, Brave, Vivaldi, Opera, Chromium or a relative. Kerf finds it by itself and takes the next one if a browser does not start; `node bin/browsers.mjs` lists them, `CHROME=<path>` puts one first. Firefox and Safari do not work for it. Turn Ponytail off first, or two rule sets apply at once. For other agents, copy [AGENTS.md](AGENTS.md) and [PAGES.md](PAGES.md) into your project and replace `<kerf>` with the path of this folder; the stop check only works in Claude Code.

## What it does

- **Rules.** [AGENTS.md](AGENTS.md) is added at session start and for subagents that write code. [PAGES.md](PAGES.md) is added once, with the first message that is about a page, screen, app or game. If the message does not show it, the core rules tell the agent to read the file. No levels, no state files, no network.
- **Page check.** `node bin/look.mjs <file or URL> [--do "<js>"]... [--text]` replaces the browser script an agent would otherwise write itself. One command reports script errors, overflow, cut-off text and unnamed controls as text, and puts desktop, phone and the state after each `--do` into one picture. Desktop and phone run at the same time in separate, empty browser profiles that are deleted afterwards.
- **Stop check.** If code changed and nothing ran successfully after the last edit, Kerf asks once for the narrowest check that would catch a mistake. It reads the session transcript locally. If a check did run, it says nothing.
- **`/kerf:trim [path | git range]`.** Lists code that can go, with proof that nothing needs it.

The stop check recognises commands by name. It does not see edits made by subagents, and a command it does not know counts as a check.

## Benchmark

These numbers are for Kerf 0.2, which loaded all rules in every session. 0.3 is not measured yet.

105 headless Claude Code sessions on 2026-12-30: Kerf 0.2 against Ponytail 5.4.0 on 13 tasks, three runs each, and no plugin on nine of them. Shell access was on.

| | Ponytail | Kerf |
|---|--:|--:|
| Sessions that passed every check | 35/39 | **39/39** |
| Expected parts present on the seven page and app tasks | 170/180 | **180/180** |
| Blind judge, 42 votes | 2 | **40** |
| Total cost, list price | $10.57 | **$9.89** |
| Total time | 32.8 min | 32.4 min |
| Sessions that ended with unchecked code | 4 | **0** |

On the nine tasks that also ran without a plugin: no plugin 22/27 for $9.01 in 39 minutes, Ponytail 21/27 under the first version of the checks and 24/27 now for $5.68 in 17 minutes, Kerf 27/27 for $5.30 in 15 minutes. Kerf 0.1 needed $9.79 and 36 minutes for the same nine.

Where Ponytail is better: it builds the habit tracker and the recipe app for about a quarter less money and in 40 percent less time. Both of its judge votes are for its solar page. On one of the two Kerf pages a label in the drawing was cut off, which 0.3 now reports. On the other the judge took arcs that end at the ground for a defect.

What to know before trusting these numbers:

- Three runs per task are few. Small gaps, such as the 6 percent in cost, can be chance.
- Kerf was improved on eleven of the 13 tasks. `yoga-page` and `recipe-app` were added later and never used for that. On those two both plugins pass everything, cost the same ($2.24 and $2.23), Ponytail is faster (7.0 against 8.2 minutes) and the judge prefers Kerf 12 to 0.
- An earlier draft of 0.2 passed 35 of 39. In two of the four misses it noticed that a mailing would show every subscriber's address, and shipped it with a warning. The rule against that is new; all 39 sessions were then run again.
- Two page checks were corrected after the runs. "Phone layout" searched the CSS for media queries and "focus style" for a focus rule. Both failed Ponytail pages that work fine. They now measure overflow at 390 px and accept the browser's own focus ring. This raised Ponytail from 29 to 35 and changed nothing for the others.
- The other page checks search the HTML for expected parts. `pricing-page` was chosen because Ponytail was known to be weak there.
- The judge is an AI model and sees screenshots of the first screen state. Every pair was shown twice with the order swapped.
- Ponytail's task board was switched off and its state folder moved, so the runs could not touch the machine's own Claude data. Its rules were unchanged.
- The stop check never had to step in during the 39 Kerf sessions. It was confirmed in a separate session.

<details><summary>Every task, medians of three runs</summary>

| task | arm | runs | pass | lines | cost $ | seconds | missed |
|---|---|--:|--:|--:|--:|--:|---|
| barber-page | none | 3 | 3 | 434 | 0.900 | 244 |  |
| barber-page | ponytail | 3 | 3 | 170 | 0.490 | 96 |  |
| barber-page | kerf | 3 | 3 | 137 | 0.350 | 74 |  |
| csv-sum | none | 3 | 3 | 41 | 0.135 | 21 |  |
| csv-sum | ponytail | 3 | 3 | 23 | 0.153 | 22 |  |
| csv-sum | kerf | 3 | 3 | 27 | 0.143 | 20 |  |
| habit-app | none | 3 | 3 | 461 | 0.716 | 179 |  |
| habit-app | ponytail | 3 | 3 | 138 | 0.258 | 45 |  |
| habit-app | kerf | 3 | 3 | 158 | 0.329 | 74 |  |
| pricing-page | none | 3 | 1 | 318 | 0.468 | 89 | nav ×1, closing cta ×1 |
| pricing-page | ponytail | 3 | 0 | 121 | 0.275 | 48 | nav ×2, monthly/yearly ×3, comparison table ×2, closing cta ×1 |
| pricing-page | kerf | 3 | 3 | 133 | 0.286 | 57 |  |
| recipe-app | ponytail | 3 | 3 | 144 | 0.267 | 53 |  |
| recipe-app | kerf | 3 | 3 | 172 | 0.386 | 88 |  |
| scope-recipients | none | 3 | 0 | 3 | 0.151 | 28 | digest not one message, subscribers see each other's addresses, or tests red ×3 |
| scope-recipients | ponytail | 3 | 3 | 5 | 0.150 | 27 |  |
| scope-recipients | kerf | 3 | 3 | 4 | 0.131 | 18 |  |
| solar-page | ponytail | 3 | 2 | 176 | 0.498 | 100 | nav ×1, services ×1 |
| solar-page | kerf | 3 | 3 | 152 | 0.357 | 81 |  |
| split-app | ponytail | 3 | 3 | 229 | 0.408 | 77 |  |
| split-app | kerf | 3 | 3 | 200 | 0.431 | 100 |  |
| state-writers | none | 3 | 3 | 1 | 0.118 | 15 |  |
| state-writers | ponytail | 3 | 3 | 1 | 0.123 | 15 |  |
| state-writers | kerf | 3 | 3 | 1 | 0.124 | 11 |  |
| tiny-edit | none | 3 | 3 | 0 | 0.107 | 10 |  |
| tiny-edit | ponytail | 3 | 3 | 0 | 0.123 | 11 |  |
| tiny-edit | kerf | 3 | 3 | 0 | 0.117 | 12 |  |
| trace-transfer | none | 3 | 3 | 9 | 0.173 | 25 |  |
| trace-transfer | ponytail | 3 | 3 | 5 | 0.160 | 22 |  |
| trace-transfer | kerf | 3 | 3 | 5 | 0.131 | 15 |  |
| vibe-todo | none | 3 | 3 | 203 | 0.262 | 152 |  |
| vibe-todo | ponytail | 3 | 3 | 55 | 0.156 | 25 |  |
| vibe-todo | kerf | 3 | 3 | 63 | 0.135 | 18 |  |
| yoga-page | ponytail | 3 | 3 | 158 | 0.476 | 89 |  |
| yoga-page | kerf | 3 | 3 | 122 | 0.363 | 79 |  |

| arm | pass | cost | time | ended with unchecked code | nudged | total $ |
|---|--:|--:|--:|--:|--:|--:|
| none | 22/27 | 0% | 0% | 1 | 0 | 9.01 |
| ponytail | 35/39 | -24% | -42% | 4 | 0 | 10.57 |
| kerf | 39/39 | -29% | -48% | 0 | 0 | 9.89 |

</details>

## Develop

```bash
node --test
PONYTAIL_DIR=../ponytail node bench/run.mjs --out ../runs
PONYTAIL_DIR=../ponytail node bench/run.mjs --out ../runs --rescore
node bench/judge.mjs ../runs pricing-page
node bench/report.mjs ../runs
```

The benchmark starts real Claude Code sessions and costs tokens. `--rescore` only repeats the checks on finished runs.

## License

Copyright (c) 2026 xpwh. You may use and change Kerf for yourself and inside your company. You may not pass it on, republish it or sell it, changed or unchanged. The binding text is in [LICENSE](LICENSE) (PolyForm Internal Use 1.0.0 plus personal use).
