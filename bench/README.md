# Benchmark

Two rounds: [3D models](#3d-models-kerf-03) with Kerf 0.3, and [code, pages and apps](#code-pages-and-apps-kerf-02) with Kerf 0.2. Kerf 0.3 is not measured on the second group.

## 3D models, Kerf 0.3

18 headless Claude Code sessions on 2026-12-31 with `claude-opus-5-6`: the rules of Kerf 0.3.0-beta.7 against Ponytail 5.4.0, three models, three runs each. Shell access was on and Blender 5.2 was installed. The kit (`bin/kit.py`) came after this, in beta.8, and is not measured.

| | Ponytail | Kerf |
|---|--:|--:|
| Sessions that passed every check | 9/9 | 9/9 |
| Blind judge, 18 votes | 3 | **15** |
| Total cost, list price | **$5.96** | $7.16 |
| Time the model worked | **19.8 min** | 26.4 min |
| Models with UVs on every part | 4/9 | **9/9** |
| Models with textures | 3/9 | **9/9** |

| task | arm | cost $ | model seconds | triangles | judge |
|---|---|--:|--:|--:|--:|
| knight-model | ponytail | 0.546 | 101 | 81,172 | 0 |
| knight-model | kerf | 0.716 | 157 | 48,912 | 6 |
| chest-model | ponytail | 0.903 | 182 | 63,401 | 2 |
| chest-model | kerf | 0.840 | 191 | 36,692 | 4 |
| lamp-model | ponytail | 0.586 | 115 | 56,000 | 1 |
| lamp-model | kerf | 0.838 | 186 | 49,848 | 5 |

Cost, seconds and triangles are medians of three runs.

What to know before trusting these numbers:

- Kerf asks for UVs, textures and a limit of 50,000 triangles, Ponytail does not. So those rows show that the rules are followed, not that a model is better.
- The rules were written after looking at one knight from an earlier run. The chest and the lamp were added before the first run and never used for tuning.
- Kerf costs more because it writes more: textures, UVs and a build script that it leaves next to the model. No Ponytail session left its script.
- Ponytail's second chest was run twice. The first attempt hit the 15 minute limit of the benchmark while it computed large textures and three other sessions used the same computer. The repeat ran alone, passed, and is the one that counts.
- Whole sessions took 53.7 minutes with Ponytail and 44.5 with Kerf. That includes Blender, with up to four sessions on one computer, so it says little.
- After the runs the model check got one fix: it now says "texture" for roughness and metallic values that come from a texture. The rules are the ones that were measured.
- The checks only ask whether the file is usable. The judge is an AI model and sees six sides of each model. Every pair was shown twice with the order swapped.
- Three runs per task are few.

## Code, pages and apps, Kerf 0.2

Kerf 0.2 loaded all rules in every session.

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

## Run it yourself

```bash
node --test
PONYTAIL_DIR=../ponytail node bench/run.mjs --out ../runs
PONYTAIL_DIR=../ponytail node bench/run.mjs --out ../runs --rescore
PONYTAIL_DIR=../ponytail node bench/run.mjs --out ../runs-3d --arms ponytail,kerf --tasks knight-model,chest-model,lamp-model
node bench/judge.mjs ../runs pricing-page
node bench/report.mjs ../runs
```

The benchmark starts real Claude Code sessions and costs tokens. `--rescore` only repeats the checks on finished runs.
