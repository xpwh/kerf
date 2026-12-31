// Finds Blender and runs a model script in it with kit.py. For look.mjs and the hook.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/** Blender's installers do not put it on PATH, so its usual places come first. BLENDER=<path> goes before them. */
export function findBlender(roots = [process.env.ProgramFiles, '/Applications/Blender.app'], own = process.env.BLENDER) {
  const [windows, mac] = roots;
  const folder = join(windows ?? '', 'Blender Foundation');
  let versions = [];
  try { versions = readdirSync(folder).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })); } catch { /* not installed there */ }
  return [own, ...versions.map((name) => join(folder, name, 'blender.exe')), join(mac, 'Contents/MacOS/Blender')].find((file) => file && existsSync(file));
}

/** Runs the script and returns the path of the new model.glb. The kit goes next to the script, so the model can be built again without Kerf. */
export function build(script) {
  const folder = dirname(resolve(script)), kit = join(folder, 'kit.py');
  if (!existsSync(kit)) copyFileSync(join(import.meta.dirname, 'kit.py'), kit);
  const { status, stderr, error } = spawnSync(findBlender() ?? 'blender', ['-b', '--factory-startup', '-P', kit, '--', resolve(script)], { encoding: 'utf8', timeout: 280000, windowsHide: true, maxBuffer: 1e8 });
  if (error?.code === 'ENOENT') throw new Error('Blender was not found. Install it or set BLENDER to its path');
  const said = (stderr ?? '').trim().split(/\r?\n/).slice(-15).join('\n');
  if (error || status) throw new Error(`${script} failed${error ? `, ${error.message}` : ''}\n${said}`);
  if (said) console.log(said);
  return join(folder, 'model.glb');
}
