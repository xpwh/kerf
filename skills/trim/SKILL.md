---
name: trim
description: Find code that can go without changing the result, in a diff, file, folder or whole repo. Use for "trim this", "what can I delete", "is this over-engineered", or a simplicity review.
argument-hint: "[path | git range]"
---

Review the given path or range. With no argument, review the uncommitted diff; if there is none, the whole project.

Look for: code nothing calls, options nobody sets, layers with one implementation that only pass through, own versions of what the project, platform or an installed package already does, repeated blocks, dependencies used for a few lines, and handling for cases that cannot happen.

Prove each finding before you list it. Search the whole project for callers, including dynamic use, config, tests and public exports. Leave out what you cannot prove.

Never list: checks on untrusted input, error handling that prevents data loss, security, accessibility, visible content or design, or tests of real behaviour.

Report one line per finding, largest cut first:

`path:line` what goes, what replaces it, about how many lines, and the proof.

End with the total. If nothing is worth cutting, say so. Change files only when the user asks, then run the project's checks.
