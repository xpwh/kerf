// Renders a .glb from six sides with the same light and ground, and measures it. For look.mjs and the benchmark.
// three.js comes from a CDN, so this needs a network. The model itself stays on this computer.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openChrome } from './chrome.mjs';

const CDN = 'https://cdn.jsdelivr.net/npm/three@0.170.0';
const SIDES = [[0, 8], [45, 14], [90, 8], [180, 8], [225, 14], [30, 48]]; // degrees around and above

const viewer = (glb) => `<!doctype html><body style="margin:0;background:#d9d9d9">
<script type="importmap">{"imports":{"three":"${CDN}/build/three.module.js","three/addons/":"${CDN}/examples/jsm/"}}</script>
<script type="module" onerror="window.info = { error: 'three.js did not load from cdn.jsdelivr.net, the check needs a network' }">
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
const SIZE = 640;
try {
  const bytes = Uint8Array.from(atob('${glb}'), (c) => c.charCodeAt(0));
  const { scene: model } = await new GLTFLoader().parseAsync(bytes.buffer, '');
  const info = { triangles: 0, meshes: 0, normals: true, noUvs: [], open: [], heavy: [], materials: new Set(), textures: new Set() };
  // Edges that belong to one triangle only. Corners at the same place count as one, because UV seams and hard edges split them.
  const openEdges = ({ index, attributes: { position } }, step) => {
    const places = new Map(), edges = new Map();
    const corner = (i) => {
      const at = index ? index.getX(i) : i;
      const key = [position.getX(at), position.getY(at), position.getZ(at)].map((value) => Math.round(value / step)).join();
      if (!places.has(key)) places.set(key, places.size);
      return places.get(key);
    };
    for (let i = 0; i < (index ?? position).count; i += 3) {
      const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
      if (a === b || b === c || a === c) continue;
      for (const [from, to] of [[a, b], [b, c], [c, a]]) {
        const key = Math.min(from, to) * 2 ** 26 + Math.max(from, to);
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    return [...edges.values()].filter((count) => count === 1).length;
  };
  model.traverse((node) => {
    if (!node.isMesh) return;
    const { index, attributes } = node.geometry;
    info.meshes++;
    info.heavy.push([node.name, (index ?? attributes.position).count / 3]);
    info.triangles += (index ?? attributes.position).count / 3;
    if (!attributes.normal) info.normals = false;
    if (!attributes.uv) info.noUvs.push(node.name);
    node.geometry.computeBoundingSphere();
    const open = openEdges(node.geometry, node.geometry.boundingSphere.radius * 1e-5);
    if (open) info.open.push([node.name, open]);
    node.castShadow = node.receiveShadow = true;
    for (const material of [node.material].flat()) {
      info.materials.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) info.textures.add(value.uuid);
    }
  });
  const box = new THREE.Box3().setFromObject(model, true);
  const size = box.getSize(new THREE.Vector3()), middle = box.getCenter(new THREE.Vector3());
  model.position.sub(middle);
  const holder = new THREE.Group().add(model);
  const radius = size.length() / 2;
  holder.scale.setScalar(1 / radius);

  const scene = new THREE.Scene().add(holder);
  scene.background = new THREE.Color('#d9d9d9');
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  const key = new THREE.DirectionalLight('#fff', 2.4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.01;
  Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 });
  scene.add(key);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.28 }));
  ground.position.y = -size.y / 2 / radius;
  ground.receiveShadow = true;
  scene.add(ground);
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  for (const [around, above] of ${JSON.stringify(SIDES)}) {
    const place = (a, b, far) => new THREE.Vector3().setFromSphericalCoords(far, THREE.MathUtils.degToRad(90 - b), THREE.MathUtils.degToRad(a));
    camera.position.copy(place(around, above, 4.4));
    camera.lookAt(0, 0, 0);
    key.position.copy(place(around - 40, 50, 6)); // the light turns with the camera, so every side is lit
    renderer.render(scene, camera);
    const image = new Image(SIZE, SIZE);
    image.src = renderer.domElement.toDataURL();
    image.style.verticalAlign = 'top';
    await image.decode();
    document.body.append(image);
  }
  window.info = { ...info, textures: info.textures.size, size: size.toArray(), ground: box.min.y, materials: info.materials.size,
    looks: [...info.materials].map((material) => ({ name: material.name, color: material.map ? 'colour texture' : '#' + material.color?.getHexString(), roughness: material.roughnessMap ? 'texture' : material.roughness, metallic: material.metalnessMap ? 'texture' : material.metalness })) };
} catch (error) { window.info = { error: String(error.message ?? error) }; }
</script>`;

/** Without a picture path it only measures. */
export async function renderModel(file, picture) {
  const temp = mkdtempSync(join(tmpdir(), 'kerf-model-'));
  const chrome = await openChrome();
  try {
    const page = join(temp, 'viewer.html');
    writeFileSync(page, viewer(readFileSync(file).toString('base64')));
    await chrome.open(pathToFileURL(page).href, 1920, 1280);
    const info = await chrome.evaluate(`new Promise((done) => {
      const end = Date.now() + 60000;
      (function poll() { window.info || Date.now() > end ? done(window.info ?? { error: 'no result after 60 s' }) : setTimeout(poll, 100); })();
    })`);
    if (!info.error && picture) await chrome.save(picture, true);
    return info;
  } finally {
    await chrome.close();
    rmSync(temp, { recursive: true, force: true });
  }
}

/** The measurements as short lines for look.mjs. */
export function describe({ triangles, meshes, normals, noUvs, open, heavy, textures, looks, size, ground }) {
  const short = (value) => (typeof value === 'number' ? Number(value.toPrecision(3)) : value);
  const some = (list) => list.slice(0, 5).join(', ') + (list.length > 5 ? ` and ${list.length - 5} more` : '');
  return [
    `${triangles.toLocaleString('en')} triangles, ${meshes} meshes, ${textures} textures, ${size.map(short).join(' x ')} m (width x height x depth), lowest point at ${short(ground)} m`,
    `materials as they appear: ${some([...new Set(looks.map(({ name, color, roughness, metallic }) => `${name || 'unnamed'} ${color} roughness ${short(roughness ?? 1)} metallic ${short(metallic ?? 0)}`))])}`,
    triangles > 50000 && `most triangles: ${some(heavy.sort((a, b) => b[1] - a[1]).map(([name, count]) => `${name} ${count.toLocaleString('en')}`))}`,
    !normals && 'no normals on some meshes',
    noUvs.length && `no UVs: ${some(noUvs)}`,
    open.length && `open edges, fine for flat sheets and holes elsewhere: ${some(open.map(([name, count]) => `${name} ${count}`))}`,
  ].filter(Boolean);
}
