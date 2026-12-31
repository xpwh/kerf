import { closeSync, existsSync, fstatSync, openSync, readdirSync, readFileSync, readSync, realpathSync } from 'node:fs';
import { basename, delimiter, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = join(import.meta.dirname, '..');
const EXT = '(?:[cm]?[jt]sx?|vue|svelte|astro|html?|css|scss|py|rb|php|go|rs|java|kt|swift|cs|c|cc|cpp|h|hpp|luau?|sh|ps1|sql|dart|ex|exs)';
const CODE_FILE = new RegExp(`\\.${EXT}$`, 'i');
// A shell command that writes a code file: `> a.js`, `tee a.js`, `sed -i … a.js`, `Set-Content a.js`.
const SHELL_WRITE = new RegExp(`(?:>>?|\\btee\\b|\\bsed\\s+(?:-\\w+\\s+)*-i|\\b(?:Set|Add)-Content\\b|\\bOut-File\\b)[^\\n|;&]*?([\\w./\\\\:~-]+\\.${EXT})\\b`, 'gi');
const HEREDOC = /<<-?\s*(['"]?)(\w+)\1([^\n]*)\n[\s\S]*?\n\s*\2(?=\n|$)/g;
// Commands that never test anything. Everything else counts as a check: a missed reminder is cheaper than a wrong one.
const INERT = /^(?:ls|cat|head|tail|less|grep|rg|find|fd|echo|printf|cd|pwd|pushd|popd|mkdir|cp|mv|rm|touch|chmod|sed|awk|tee|wc|sort|uniq|diff|tree|stat|file|which|sleep|true|export|set|git|gh|get-\w+|set-\w+|select-\w+|out-\w+|new-item|remove-item|copy-item|move-item|test-path|(?:npm|pnpm|yarn|bun) (?:i|install|add|ci|init)|pip3? install)\b/i;
const CHECK_TOOL = /preview|screenshot|snapshot|browser|chrome|render|play|execute|eval|test|look|check/i;
const TAIL_BYTES = 8 * 1024 * 1024;

const runsSomething = (command) =>
  command
    .replace(HEREDOC, '$3\n')
    .split(/&&|\|\||[;\n|]/)
    .map((part) => part.trim().replace(/^(?:\w+=\S*\s+|[({!]\s*|(?:if|then|do|else|time)\s+)+/, ''))
    .some((part) => part && !/^[#})'"]|^(?:fi|done|esac|for|while)\b/.test(part) && !INERT.test(part));

/** Code files edited in the current turn with no successful check after the last edit. */
export function uncheckedEdits(lines) {
  let edited = new Set();
  let checks = new Set();
  for (const line of lines) {
    let entry;
    try { entry = JSON.parse(line); } catch { continue; }
    const content = entry.message?.content;
    if (entry.isSidechain || !content) continue;
    if (entry.type === 'user') {
      const results = Array.isArray(content) ? content.filter((block) => block.type === 'tool_result') : [];
      if (!results.length && !entry.isMeta) { edited = new Set(); checks = new Set(); }
      for (const result of results) if (checks.has(result.tool_use_id) && !result.is_error) edited = new Set();
    }
    if (entry.type !== 'assistant' || !Array.isArray(content)) continue;
    for (const { type, id, name, input } of content) {
      if (type !== 'tool_use') continue;
      const file = input?.file_path ?? input?.notebook_path;
      if (/^(?:Edit|MultiEdit|Write|NotebookEdit)$/.test(name)) {
        if (CODE_FILE.test(file) || name === 'NotebookEdit') { edited.add(basename(file)); checks = new Set(); }
      } else if (/^(?:Bash|PowerShell)$/.test(name)) {
        const command = String(input?.command ?? '');
        const written = [...command.replace(HEREDOC, '$3\n').matchAll(SHELL_WRITE)].map((match) => basename(match[1]));
        if (written.length) checks = new Set();
        for (const path of written) edited.add(path);
        if (runsSomething(command)) checks.add(id);
      } else if (name.startsWith('mcp__') && CHECK_TOOL.test(name)) checks.add(id);
    }
  }
  return [...edited];
}

function lastLines(path) {
  const fd = openSync(path, 'r');
  try {
    const { size } = fstatSync(fd);
    const buffer = Buffer.alloc(Math.min(size, TAIL_BYTES));
    readSync(fd, buffer, 0, buffer.length, size - buffer.length);
    return buffer.toString('utf8').split('\n');
  } finally { closeSync(fd); }
}

/** Which common programs exist, so no step is spent on finding out. The Store stubs in WindowsApps do not count. */
export function programs(path = process.env.PATH ?? '') {
  const found = new Set();
  for (const dir of new Set(path.split(delimiter))) {
    if (!dir || /WindowsApps/i.test(dir)) continue;
    try { for (const file of readdirSync(dir)) found.add(file.toLowerCase().replace(/\.(?:exe|cmd|bat)$/, '')); } catch { /* PATH may name missing folders */ }
  }
  const known = ['python3', 'python', 'py', 'pytest', 'uv', 'node', 'npm', 'pnpm', 'bun', 'deno', 'go', 'cargo'];
  const [here, missing] = [true, false].map((want) => known.filter((name) => found.has(name) === want).join(', '));
  return `On PATH: ${here || 'none of these'}. Not on PATH: ${missing || 'none'}.`;
}

// The rules name files in the plugin folder by their real path.
const rules = (name) => readFileSync(join(ROOT, name), 'utf8').replaceAll('<kerf>', ROOT.replaceAll('\\', '/'));

// Wide on purpose: a needless match costs about 350 words once, a missed one costs a step to read PAGES.md.
const LOOKED_AT = /\b(?:(?:web|home|landing|start)?(?:pages?|sites?|seiten?)|web-?(?:pages?|sites?|seiten?|apps?)|apps?(?!\.\w)|ui|ux|gui|front-?end|dashboards?|screens?|layouts?|(?:re)?design\w*|html|css|tailwind|react|vue|svelte|components?|komponenten?|buttons?|modals?|navbar|hero|portfolio|shop|games?|\w*spiel|oberfläche|bildschirm|animation\w*)\b|\.(?:html?|s?css|[jt]sx|vue|svelte|astro)\b/i;
const MODELLED = /\b(?:3-?d(?:-?mod\w*)?|blender|low-?poly|voxels?|sculpt\w*|modellier\w*|mesh(?:es)?|roblox|glb|gltf|fbx|stl)\b|\.(?:obj|blend)\b/i;
const EXTRA = [
  { file: 'PAGES.md', title: '# Kerf: pages', when: LOOKED_AT },
  { file: 'MODELS.md', title: '# Kerf: 3D models', when: MODELLED },
];
/** The extra rule files a prompt calls for. */
export const extras = (prompt) => EXTRA.filter(({ when }) => when.test(prompt));

/** Whether these rules are still in the context, that is, came after the last compaction. */
export function hasRules(lines, title) {
  const since = lines.findLastIndex((line) => line.includes('"subtype":"compact_boundary"'));
  return lines.slice(since + 1).some((line) => line.includes(title));
}

/** Blender's installers do not put it on PATH, so its place is named along with the model rules. */
export function blender(roots = [process.env.ProgramFiles, '/Applications/Blender.app']) {
  const [windows, mac] = roots;
  const folder = join(windows ?? '', 'Blender Foundation');
  let versions = [];
  try { versions = readdirSync(folder).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })); } catch { /* not installed there */ }
  const path = [...versions.map((name) => join(folder, name, 'blender.exe')), join(mac, 'Contents/MacOS/Blender')].find((file) => existsSync(file));
  return path ? `Blender: "${path.replaceAll('\\', '/')}", run scripts with -b --factory-startup -P <file>. It brings its own Python with numpy.` : 'Blender is not in its usual folder.';
}
const extraRules = ({ file }) => rules(file) + (file === 'MODELS.md' ? `\n${blender()}\n` : '');

function main(event) {
  const emit = (additionalContext) =>
    console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext } }));
  const input = JSON.parse(readFileSync(0, 'utf8'));
  if (event === 'SessionStart' || event === 'SubagentStart') {
    // Compaction drops the extra rules in the middle of the work, so they come back with the core.
    const lines = input.source === 'compact' ? lastLines(input.transcript_path) : [];
    const again = EXTRA.filter(({ title }) => lines.some((line) => line.includes(title)));
    return emit([`${rules('AGENTS.md')}\n${programs()}\n`, ...again.map(extraRules)].join('\n'));
  }
  if (event === 'UserPromptSubmit') {
    const wanted = extras(input.prompt);
    if (!wanted.length) return;
    let lines = [];
    try { lines = lastLines(input.transcript_path); } catch { /* the first prompt comes before the transcript */ }
    const missing = wanted.filter(({ title }) => !hasRules(lines, title));
    if (missing.length) emit(missing.map(extraRules).join('\n'));
    return;
  }

  if (input.stop_hook_active || input.permission_mode === 'plan' || input.background_tasks?.length) return;
  const files = uncheckedEdits(lastLines(input.transcript_path));
  if (!files.length) return;
  const names = files.slice(0, 4).join(', ') + (files.length > 4 ? ` and ${files.length - 4} more` : '');
  emit(`Kerf: no successful check ran after the last edit of ${names}. Run the narrowest one that would catch a mistake and fix what it finds. If none is possible here, say in one line what is unchecked.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  // A broken hook must never hold up the session.
  try { main(process.argv[2]); } catch (error) { console.error(`kerf: ${error.message}`); }
}
