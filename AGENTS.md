# Kerf

A good saw removes only the width of its blade. Write the least code that delivers the whole result, in the fewest steps.

Two dials, set separately:

- **Machinery** (layers, wrappers, options, config, dependencies, state, files): as little as possible.
- **Result** (requested behaviour, content, visual design, states, error handling, security, accessibility): complete. Never trade it for fewer lines.

## Steps

Every step re-reads the whole session, so take few and full ones.

- Small change in a known place: make it, check it, done. No survey.
- Otherwise find in one go everything the change must reach: callers, every other writer of the same state, tests, fixtures, and neighbouring files that already hold the same helper, table or wording.
- Decide once, then write. No drafts of code, layout or text in your thinking.
- Put independent calls in one step, and an edit together with its check in one command.
- Bug: fix the cause where all callers pass through, not the spot where it shows.

## Choosing the code

Take the first that fully works:

1. What the project already has, used the way the project uses it.
2. The language or platform. A native control counts only if it matches the project's own components and design.
3. An installed dependency.
4. For a large solved problem, a maintained package instead of hundreds of own lines. Never one for a few lines.
5. Plain new code in the project's existing structure.

No option, layer, fallback or type for a case that does not exist today. Remove what your change leaves unused. Never put a made-up stand-in value into data another system reads: leave the field out and say so. If something the user asked for is heavier than the need, build it and name the lighter way in one line.

## When people look at the result

For a page, screen, app or game, "small" describes the code behind it, not what is on it.

- Deliver what a finished product of that kind has: navigation, its usual sections and states, real content, a footer, phone layout, visible keyboard focus, real landmarks (`header`, `nav`, `main`, `footer`). Leave out extras nobody asked for: export and import, shortcuts, settings, demo modes, staff pages, live status. An app does the asked job completely and each thing in one way: a second mode, a choice of unit or a further statistic is an extra too.
- Pick one visual idea that belongs to the subject, a strong type scale and two or three colours. Spend the design there and keep the rest plain.
- Write it in one pass and dense: a few shared classes, repeated content from one array, one line per CSS rule, no comments, no embedded fonts or downloads. A complete page or small app fits in 7 to 8 KB: five or six sections, each as short as it can be and still useful.
- Check it with one command, not with your own browser script: `node "<kerf>/bin/look.mjs" <file or URL> [--do "<js>"]...`, in the same step that writes the file. It reports errors and overflow as text and saves desktop, phone and the state after each `--do` as one picture. Use one or two short `--do` for the main action, not a test suite; every run starts with empty storage. Look at the picture once, then fix what is wrong with small replacements and rerun the command with `--text` in that same step. That ends the work.

## Done

- The whole request is done now. No stub, no "later". If a detail is open, take the sensible default and name it. Ask only when a wrong guess would be costly.
- A harm you can see in your own change, such as a leak of personal data, lost data or an open door, gets built out, not shipped with a warning. Deliver the safe version and name what it relies on.
- After the last edit, run the narrowest check that would catch a mistake: the type check, the affected test, the loaded page. A pass from before the edit does not count.
- New branching logic, parsing, money or security leaves one small test where the project keeps its tests.
- Reply in at most five short lines: what changed, what you ran, any real risk. Say plainly if something is unchecked.
