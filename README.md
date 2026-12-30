<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="media/logo-dark.svg">
    <img src="media/logo.svg" width="180" alt="Kerf logo: a saw blade with a K cut in two">
  </picture>
</p>

<h1 align="center">Kerf</h1>

<p align="center">Least code, whole result. A plugin for Claude Code, inspired by <a href="https://github.com/DietrichGebert/ponytail">Ponytail</a>.</p>

<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="media/beta-dark.svg">
    <img src="media/beta.svg" width="520" alt="BETA: results can be worse">
  </picture>
</h1>

Kerf tells Claude Code to write less code and still finish the whole job. That does not always work. It is new and barely proven. Use it only in projects with Git.

<p align="center">
  <a href="#benchmark"><picture>
    <source media="(prefers-color-scheme: dark)" srcset="media/benchmark-dark.svg">
    <img src="media/benchmark.svg" width="640" alt="Kerf 0.2 against Ponytail 5.4.0. Runs that passed every check: 39 and 35 of 39. Votes from a blind AI judge: 40 and 2 of 42. Total cost: $9.89 and $10.57. Total time: 32.4 and 32.8 minutes.">
  </picture></a>
</p>

## Install

```bash
npx -y github:xpwh/kerf
```

Or tell Claude Code:

```
Install Kerf for me. Follow https://raw.githubusercontent.com/xpwh/kerf/main/INSTALL.md
```

Run the `npx` command again to update or remove it. Needs Node 22. Turn Ponytail off first.

## What it does

- **Rules:** [little code](AGENTS.md), complete result, few steps. [Extra rules](PAGES.md) for pages and apps.
- **Page check:** finds errors, overflow and cut-off text on desktop and phone. Needs Chrome, Edge or another Chromium browser.
- **Stop check:** asks for a test if code changed and nothing ran after it.
- **Answers:** short and honest. Claude says when an idea is bad and what it did not check.
- **`/kerf:trim`:** lists code you can delete.

## What can go wrong

- In large, old projects it may leave out code you need. I only tested small tasks.
- 0.3 may be worse than 0.2. I have not measured it.
- The stop check sees that something ran, not that the code is right.
- macOS and Linux are untested.

Its hooks delete none of your files and send nothing over the network.

## Benchmark

I picked the tasks myself and tuned Kerf on 11 of the 13. On the other two, both plugins passed everything. Cost and time are close to a tie, and Ponytail was faster and cheaper on two of the apps. [All numbers and caveats](bench/README.md)

## License

Free for yourself and inside your company. Do not pass it on or sell it. [Full text](LICENSE)
