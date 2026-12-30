# Kerf: pages

For work that people look at: a page, screen, app or game.

- Deliver what a finished product of that kind has: navigation, its usual sections and states, real content, a footer, phone layout, visible keyboard focus, real landmarks (`header`, `nav`, `main`, `footer`). Leave out extras nobody asked for: export and import, shortcuts, settings, demo modes, staff pages, live status. An app does the asked job completely and each thing in one way: a second mode, a choice of unit or a further statistic is an extra too.
- Pick one visual idea that belongs to the subject, a strong type scale and two or three colours. Spend the design there and keep the rest plain.
- Write it in one pass and dense: a few shared classes, repeated content from one array, one line per CSS rule, no comments, no embedded fonts or downloads. A complete page or small app fits in 7 to 8 KB: five or six sections, each as short as it can be and still useful.
- Check it with one command, not with your own browser script: `node "<kerf>/bin/look.mjs" <file or URL> [--do "<js>"]...`, in the same step that writes the file. It reports errors, overflow and cut-off text and saves desktop, phone and the state after each `--do` as one picture. Use one or two short `--do` for the main action, not a test suite; every run starts with empty storage. Look at the picture once, then fix what is wrong with small replacements and rerun the command with `--text` in that same step. That ends the work.
