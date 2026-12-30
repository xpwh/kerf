// The picture of the installer: a saw blade cuts the word KERF out of steel. Two grey pixels per character cell.
// Everything is a function of time, so a frame looks the same at any frame rate and can be tested without a terminal.

const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const hash = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
const spring = (t, speed = 7, swing = 15) => (t <= 0 ? 0 : 1 - Math.exp(-speed * t) * Math.cos(swing * t));
const sweep = (t) => 1 - (1 - clamp(t)) ** 4;

const LETTERS = [
  [0.98, [[0, 0], [0, 1], [0.32, 1], [0.32, 0.64], [0.56, 1], [0.95, 1], [0.6, 0.52], [0.98, 0], [0.58, 0], [0.38, 0.31], [0.32, 0.23], [0.32, 0]]],
  [0.84, [[0, 0], [0, 1], [0.82, 1], [0.82, 0.74], [0.32, 0.74], [0.32, 0.625], [0.74, 0.625], [0.74, 0.375], [0.32, 0.375], [0.32, 0.26], [0.84, 0.26], [0.84, 0]]],
  [0.96, [[0, 0], [0, 1], [0.54, 1], [0.74, 0.97], [0.87, 0.87], [0.92, 0.7], [0.88, 0.53], [0.74, 0.39], [0.96, 0], [0.6, 0], [0.42, 0.35], [0.32, 0.35], [0.32, 0]],
    [[0.32, 0.6], [0.5, 0.6], [0.58, 0.63], [0.6, 0.685], [0.58, 0.74], [0.5, 0.77], [0.32, 0.77]]],
  [0.82, [[0, 0], [0, 1], [0.82, 1], [0.82, 0.74], [0.32, 0.74], [0.32, 0.59], [0.74, 0.59], [0.74, 0.33], [0.32, 0.33], [0.32, 0]]],
];
const GAP = 0.075;
const WIDE = LETTERS.reduce((sum, [width]) => sum + width + GAP, -GAP);

const inside = (path, x, y) => {
  let hit = false;
  for (let i = 0, j = path.length - 1; i < path.length; j = i++) {
    const [ax, ay] = path[i], [bx, by] = path[j];
    if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) hit = !hit;
  }
  return hit;
};

/** How much of each pixel the word covers. */
function wordMask(width, height) {
  const mask = new Float32Array(width * height);
  let left = 0;
  for (const [wide, ...paths] of LETTERS) {
    for (let py = 0; py < height; py++) for (let px = Math.floor(left / WIDE * width); px < Math.min(width, Math.ceil((left + wide) / WIDE * width)); px++) {
      let hits = 0;
      for (let s = 0; s < 9; s++) {
        const x = (px + (s % 3 + 0.5) / 3) / width * WIDE - left, y = 1 - (py + (Math.floor(s / 3) + 0.5) / 3) / height;
        if (paths.filter((path) => inside(path, x, y)).length === 1) hits++;
      }
      mask[py * width + px] = Math.max(mask[py * width + px], hits / 9);
    }
    left += wide + GAP;
  }
  return mask;
}

export const SLAM = 0.26, CUT = 0.95; // seconds: the steel arrives, the blade passes
export const MENU = SLAM + CUT * 0.8;

export function createScene(cols, rows, menuRows) {
  const W = cols, H = rows * 2;
  // The cut half slides to the right by up to a quarter of the height, so the word leaves room for it.
  const tall = Math.min((rows - menuRows - 3) * 2, Math.floor((Math.min(cols, 170) - 8) / (WIDE + 0.3)));
  const art = tall >= 10; // a small window gets the menu only
  const word = art && { h: tall, w: Math.round(tall * WIDE), y: 4 };
  if (art) word.x = Math.round((W - word.w - tall * 0.12) / 2);
  const mask = art && wordMask(word.w, word.h);
  const covered = (x, y) => (x < 0 || y < 0 || x >= word.w || y >= word.h ? 0 : mask[y * word.w + x]);
  const sample = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    return (covered(ix, iy) * (1 - fx) + covered(ix + 1, iy) * fx) * (1 - fy) + (covered(ix, iy + 1) * (1 - fx) + covered(ix + 1, iy + 1) * fx) * fy;
  };
  const slope = art ? -word.h * 0.42 / word.w : 0, length = Math.hypot(1, slope);
  const lineY = (x) => word.h * 0.56 + slope * (x - word.w / 2);
  const radius = art ? word.h * 0.36 : 0;
  const bladeX = (t) => -word.x - radius * 1.3 + (t - SLAM) / CUT * (W + radius * 2.6);
  const cutAt = (x) => SLAM + (x + word.x + radius * 1.3) / (W + radius * 2.6) * CUT;
  const free = art ? cutAt(word.w) : 0;

  const pixels = new Float32Array(W * H);
  const put = (x, y, light) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < W && y < H) pixels[y * W + x] = Math.max(pixels[y * W + x], light); };

  function blade(cx, cy, r, turn) {
    const reach = r + 2, teeth = r > 6 ? 20 : 8;
    for (let y = Math.max(0, Math.floor(cy - reach)); y <= Math.min(H - 1, cy + reach); y++) for (let x = Math.max(0, Math.floor(cx - reach)); x <= Math.min(W - 1, cx + reach); x++) {
      const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy), angle = Math.atan2(dy, dx), at = (angle + turn) / (2 * Math.PI);
      const tooth = at * teeth - Math.floor(at * teeth), edge = r * (0.86 + 0.14 * tooth);
      if (d > (r > 6 ? r + 1 : edge)) continue;
      const slot = at * 5 - Math.floor(at * 5);
      let light = d > edge ? 0 : 0.42 + 0.58 * Math.abs(Math.cos(angle - 0.8)) ** 5; // the shine stays while the blade turns
      if (r > 6 && slot < 0.07 && d > r * 0.52) light = 0.04;
      if (d < r * 0.3) light = d < r * 0.16 ? 0 : 1;
      pixels[y * W + x] = light;
    }
  }
  function sparks(t, count, birth, from, seed, power) {
    for (let i = 0; i < count; i++) {
      const born = birth(i), age = t - born, life = 0.22 + hash(i * 3 + seed) * 0.55;
      if (age < 0 || age > life) continue;
      const [x, y] = from(born), angle = Math.PI * (0.98 + hash(i * 5 + seed) * 0.42), speed = power * (0.35 + hash(i * 7 + seed));
      for (let tail = 0; tail < 3; tail++) {
        const a = Math.max(0, age - tail * 0.012);
        put(x + Math.cos(angle) * speed * a, y + Math.sin(angle) * speed * a + 95 * a * a, (1 - age / life) * (1 - tail * 0.3));
      }
    }
  }

  function drawWord(t) {
    const slide = spring(t - free) * word.h * 0.17, lift = Math.min(1, slide) * 1.1;
    const pieces = [
      { side: -1, x: slide / length, y: slide * slope / length - lift },
      { side: 1, x: -slide * 0.35 / length, y: -slide * 0.35 * slope / length },
    ];
    const edge = bladeX(t), glint = ((t - free - 0.25) % 3.4) * word.w * 1.1 - word.h;
    const top = Math.max(0, Math.floor(word.y - word.h * 0.2)), bottom = Math.min(H, word.y + word.h + 3);
    for (let y = top; y < bottom; y++) {
      // Steel sheets shoot in from both sides, two pixel rows each.
      const sheet = Math.floor(y / 2), arrive = (1 - sweep(t / (SLAM * (0.6 + 0.4 * hash(sheet))))) * W * 1.1 * (sheet % 2 ? 1 : -1);
      for (let x = 0; x < W; x++) {
        let light = 0;
        for (const piece of pieces) {
          const sx = x - word.x - piece.x - arrive, sy = y - word.y - piece.y;
          if (sx < -1 || sy < -1 || sx > word.w || sy > word.h) continue;
          const from = (sy - lineY(sx)) / length * piece.side, gap = sx < edge ? 0.8 : 0;
          const cover = sample(sx, sy) * clamp(from - gap + 0.5);
          if (cover <= 0) continue;
          let steel = 0.8 - 0.36 * (sy / word.h) + (hash(Math.round(sy) * 1.7) - 0.5) * 0.16 + (hash(Math.round(sy) * 31 + Math.floor(sx / 7)) - 0.5) * 0.07;
          if (sample(sx, sy - 1) < 0.4) steel += 0.22;
          if (gap && from < gap + 1.4) steel = 1; // fresh metal along the cut
          if (t > free) steel += 0.6 * Math.exp(-(((sx + sy * 0.7 - glint) / (word.h * 0.22)) ** 2));
          light = Math.max(light, clamp(steel) * cover);
        }
        pixels[y * W + x] = light;
      }
    }
    if (t > SLAM && t < SLAM + CUT + 0.05) {
      const at = (when) => [word.x + bladeX(when) + radius * 0.2, word.y + lineY(bladeX(when)) + radius * 0.25];
      blade(word.x + edge, word.y + lineY(edge), radius, t * 26);
      const count = 420, first = cutAt(-radius), last = cutAt(word.w);
      sparks(t, count, (i) => first + (last - first) * (i / count), at, 1, word.h * 4.4);
    }
  }

  return {
    W, H, art,
    left: art ? word.x : 3,
    menuTop: art ? Math.ceil((word.y + word.h) / 2) + 2 : 2,
    /** Grey values from 0 to 1. `cursor` is the small blade: its place in pixels, its turn, and when it last moved. */
    draw(t, cursor) {
      pixels.fill(0);
      if (art) drawWord(t);
      if (cursor) {
        blade(cursor.x, cursor.y, 3.1, cursor.turn);
        sparks(t, 16, () => cursor.moved, () => [cursor.x, cursor.y], cursor.moved, 42);
      }
      return pixels;
    },
  };
}

/** The whole screen falls apart along one diagonal. Works on finished cells, `part` runs from 0 to 1. */
export function splitScreen(cells, cols, rows, part) {
  const out = { ch: new Uint32Array(cols * rows).fill(32), fg: new Uint8Array(cols * rows), bg: new Uint8Array(cols * rows) };
  const line = (x) => rows * (0.72 - 0.44 * x / cols), blade = part / 0.3 * cols;
  const away = clamp((part - 0.3) / 0.7) ** 2;
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const to = y * cols + x;
    for (const side of [-1, 1]) {
      const sx = x - Math.round(side * -away * cols * 0.35), sy = y - Math.round(side * away * rows * 1.1);
      if (sx < 0 || sy < 0 || sx >= cols || sy >= rows || (sy < line(sx) ? -1 : 1) !== side) continue;
      const from = sy * cols + sx;
      out.ch[to] = cells.ch[from]; out.fg[to] = cells.fg[from]; out.bg[to] = cells.bg[from];
      if (sx < blade && Math.abs(sy - line(sx)) < 0.6) { out.ch[to] = 32; out.bg[to] = 255; }
    }
  }
  return out;
}
