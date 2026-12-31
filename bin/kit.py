"""Kerf's kit for 3D models. Run: blender -b --factory-startup -P kit.py -- chest.py
Runs the model script with every name below in reach and exports model.glb next to it.
Metres, z up, the front looks to -Y, which is +Z in the file. Angles in degrees, colours '#rrggbb'."""
import contextlib, os, sys, traceback, warnings
from math import cos, pi, radians, sin
import bmesh, bpy, numpy as np
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

rng = np.random.default_rng(7)

# ---------- colours, textures, materials ----------
def srgb(c): return np.array([int(c.lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)]) / 255 if isinstance(c, str) else np.asarray(c, float)
def linear(c): c = srgb(c); return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def mix(a, b, t): a = srgb(a); return a + (srgb(b) - a) * np.clip(t, 0, 1)[..., None]
def ramp(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def noise(h, w, sy, sx):
    """Tileable noise with unit variance, blurred by sy and sx pixels."""
    f = np.exp(-2 * pi ** 2 * ((np.fft.fftfreq(h)[:, None] * sy) ** 2 + (np.fft.fftfreq(w)[None] * sx) ** 2))
    a = np.fft.ifft2(np.fft.fft2(rng.standard_normal((h, w))) * f).real
    return (a - a.mean()) / a.std()

def image(name, a, data=False):
    h, w = a.shape[:2]
    im = bpy.data.images.new(name, w, h)
    if data: im.colorspace_settings.name = 'Non-Color'
    im.pixels.foreach_set(np.dstack([np.clip(a, 0, 1), np.ones((h, w))]).astype('f4').ravel())
    im.pack()
    return im

def material(name, color, rough=.5, metal=0., height=None, bump=.4, tile=.25, boards=0, glow=0., coat=0.):
    """color, rough and metal are plain values or arrays (h, w[, 3]). tile: metres one repeat covers. boards: strips in a wood sheet."""
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED').inputs
    m['tile'], m['boards'] = tile, boards
    def tex(part, a, data):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = image(f'{name}_{part}', a, data); return t.outputs[0]
    if isinstance(color, str): b['Base Color'].default_value = (*linear(color), 1)
    else: nt.links.new(tex('color', color, False), b['Base Color'])
    if np.ndim(rough) or np.ndim(metal):
        r, k = np.broadcast_arrays(np.asarray(rough, float), np.asarray(metal, float))
        s = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(tex('orm', np.dstack([np.ones_like(r), r, k]), True), s.inputs[0])
        nt.links.new(s.outputs[1], b['Roughness']); nt.links.new(s.outputs[2], b['Metallic'])
    else: b['Roughness'].default_value, b['Metallic'].default_value = rough, metal
    if height is not None:
        gx, gy = ((np.roll(height, -1, i) - np.roll(height, 1, i)) * bump for i in (1, 0))
        n = np.dstack([-gx, -gy, np.ones_like(gx)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
        k = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(tex('normal', n * .5 + .5, True), k.inputs['Color']); nt.links.new(k.outputs[0], b['Normal'])
    if glow: b['Emission Color'].default_value = (*linear(color), 1); b['Emission Strength'].default_value = glow
    b['Coat Weight'].default_value = coat
    return m

def wood(name, light='#86603f', dark='#38241a', wear=.5, boards=6, h=1536, w=2048):
    """Sawn boards, a different one for every part. wear 0 is freshly planed, 1 is grey, cracked and dirty at the edges."""
    s = h // boards; yy, xx = np.mgrid[0:h, 0:w]; v, strip = (yy % s + .5) / s, np.minimum(yy // s, boards - 1)
    phase = v * 3.5 + noise(h, w, 14, 260) * .75; knot = np.zeros((h, w))
    for i in range(boards):
        for kx in rng.uniform(0, w, 2):
            d = np.hypot(((xx - kx + w / 2) % w - w / 2) / 2, yy - (i + rng.uniform(.3, .7)) * s) / rng.uniform(9, 17); own = strip == i
            phase += own * 2.2 * np.exp(-(d / 2.2) ** 2); knot = np.maximum(knot, own * np.clip(1.5 - d, 0, 1))
    rings, fine, pores = .5 + .5 * np.sin(2 * pi * phase), noise(h, w, .7, 45), noise(h, w, 1.8, 170)
    crack = np.clip((noise(h, w, 1.1, 120) - 3.1 + 1.5 * wear) * 2.2, 0, 1) * (wear > 0)
    grey, dirt = np.clip(noise(h, w, 22, 170) * .35 + .36, 0, .7) * wear * 1.6, np.clip(1 - np.minimum(v, 1 - v) / .13 + noise(h, w, 5, 40) * .22, 0, 1) * wear * 1.3
    c = mix(dark, light, .55 + .3 * (rings - .5) + .24 * fine + .16 * pores)
    c = mix(mix(c, srgb(light) * .55 + .22, grey), srgb(dark) * .7, knot * .8) * rng.uniform(.8, 1.12, boards)[strip][..., None]
    c = mix(mix(c, srgb(dark) * .5, dirt), srgb(dark) * .3, crack * .9)
    rough = np.clip(.5 + .24 * wear + .06 * fine + .1 * dirt - .05 * rings, .3, 1)
    return material(name, c, rough, 0, .5 * rings + .28 * fine + .3 * pores - 2.6 * crack - .4 * knot, tile=1.1, boards=boards)

def surface(name, color, rough=.4, metal=0., stain=None, wear=0., brushed=False, tile=.25, coat=0., n=512):
    """Paint, plastic, rubber or metal with fine variation. stain and wear add rust, tarnish or dirt in patches. brushed: streaks along the part."""
    a, b, c = noise(n, n, 26, 26), noise(n, n, 7, 7), noise(n, n, 1, 45) if brushed else noise(n, n, 1.3, 1.3)
    t = np.clip((.62 * a + .5 * b + .16 * c - 1 + 1.9 * wear) * 1.1, 0, 1) * (wear > 0)
    col = srgb(color) * (1 + (.006 + .12 * wear) * b + (.008 + .06 * wear + .03 * brushed) * c)[..., None]
    if stain: col = mix(col, stain, t)
    return material(name, col, np.clip(rough + (.9 - rough) * t + .03 * c + .025 * a, .08, 1), metal * (1 - .8 * t),
                    (1.1 * b + .4 * c) * wear + (.05 + .1 * brushed) * c, bump=.2, tile=tile, coat=coat)

# ---------- made parts: each takes at, rot and parent, gets UVs in real scale and smooth bevels ----------
def curve(points, n=8, closed=False):
    """A smooth line through the points, 2D or 3D."""
    p = np.array(points, float); q = np.vstack([p[-1], p, p[:2]]) if closed else np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    t = np.linspace(0, 1, n, endpoint=False)[:, None]
    s = [.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3) for a, b, c, d in zip(q, q[1:], q[2:], q[3:])]
    return np.vstack(s + ([] if closed else [p[-1:]]))

def place(ob, at=(0, 0, 0), rot=(0, 0, 0), parent=None):
    ob.location, ob.rotation_euler, ob.parent = at, [radians(a) for a in rot], parent
    return ob
def link(name, data, *where):
    ob = bpy.data.objects.new(name, data); bpy.context.collection.objects.link(ob); return place(ob, *where)
def joint(name, at=(0, 0, 0), rot=(0, 0, 0), parent=None):
    """An empty node to turn or group parts around."""
    return link(name, None, at, rot, parent)

def loft(name, rings, mat, loop=False, around=False, at=(0, 0, 0), rot=(0, 0, 0), parent=None):
    """Skin over rings (m, n, 3) with closed ends. loop joins the last ring to the first. The texture runs along, or around the rings."""
    R = np.asarray(rings, float); m, n = R.shape[:2]; tile, boards = mat['tile'], mat['boards']; du, dv = rng.random(2)
    step = np.linalg.norm(np.roll(R, -1, 0) - R, axis=2).mean(1); u = np.r_[0, np.cumsum(step)] / tile + du
    side = np.linalg.norm(np.roll(R, -1, 1) - R, axis=2).max(0); f = np.r_[0, np.cumsum(side)]; v = f / tile + dv
    if boards: v = (rng.integers(boards) + .02 + .96 * np.abs(2 * f / f[-1] - 1)) / boards
    faces, uvs = [], []
    for i in range(m if loop else m - 1):
        k = (i + 1) % m
        for j in range(n):
            q = (j + 1) % n; faces.append((i * n + j, i * n + q, k * n + q, k * n + j))
            uv = [(u[i], v[j]), (u[i], v[j + 1]), (u[i + 1], v[j + 1]), (u[i + 1], v[j])]
            uvs += [(b, a) for a, b in uv] if around else uv
    for i in () if loop else (0, m - 1):
        d = R[i] - R[i].mean(0); q = d @ np.linalg.svd(d)[2][:2].T; faces.append(tuple(range(i * n, i * n + n)))
        if boards: q = np.c_[q[:, 0] / tile, (v.min() + v.max()) / 2 + q[:, 1] / (np.ptp(q) + 1e-9) * np.ptp(v) * .9]; uvs += list(map(tuple, q + [du, 0]))
        else: uvs += list(map(tuple, q / tile + [du, dv]))
    me = bpy.data.meshes.new(name); me.from_pydata(R.reshape(-1, 3).tolist(), [], faces); me.materials.append(mat)
    me.uv_layers.new(name='UVMap').data.foreach_set('uv', np.array(uvs, 'f4').ravel())
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    return _smooth(link(name, me, at, rot, parent))
def _smooth(ob):
    ob.data.shade_smooth(); ob.data.set_sharp_from_angle(angle=radians(50)); w = ob.modifiers.new('Normals', 'WEIGHTED_NORMAL'); w.keep_sharp = True
    return ob

def box(name, size, mat, bevel=.002, wear=0., **where):
    """Centred box, the texture along its longest side. wear: metres by which faces and edges are uneven and chipped, for old wood."""
    size = np.asarray(size, float); L = int(size.argmax()); a, b = [i for i in range(3) if i != L]; l, w, t = size[L], size[a], size[b]
    bevel = min(bevel, w / 3, t / 3, l / 3); x = np.linspace(bevel, l - bevel, max(2, int(l / .05) + 1) if wear else 2); x = np.r_[0, x, l]; rings = []
    for k, s in enumerate(x):
        e = bevel if k in (0, len(x) - 1) else 0
        c = np.clip(bevel + wear * (rng.random(4) + 2.5 * (rng.random(4) < .13)), 0, min(w, t) / 2.5); o = wear * rng.uniform(-.5, .3, 2)
        W, T = w / 2 - e, t / 2 - e; c = np.minimum(c, min(W, T) * .8); p, q = W + o[0], T + o[1]
        ring = np.zeros((8, 3)); ring[:, L] = s - l / 2
        ring[:, a] = [-W + c[0], p - c[1], p, p, p - c[2], -W + c[3], -W, -W]; ring[:, b] = [-T, -T, -T + c[1], q - c[2], q, q, q - c[3], -T + c[0]]
        rings.append(ring)
    return loft(name, rings, mat, **where)

def lathe(name, profile, mat, seg=None, loop=False, **where):
    """Turned around z from (radius, z[, fillet]) corners. loop=True for hollow shapes such as a shade: go out and back along the wall."""
    P = [np.array(p[:2], float) for p in profile]; out = []
    for i, p in enumerate(profile):
        f = p[2] if len(p) > 2 else 0
        if not f or (not loop and i in (0, len(P) - 1)): out.append(P[i]); continue
        a, b = (P[j % len(P)] - P[i] for j in (i - 1, i + 1)); a, b = (d / np.hypot(*d) * min(f, .48 * np.hypot(*d)) for d in (a, b))
        out += [P[i] + a * (1 - k) ** 2 + b * k ** 2 for k in np.linspace(0, 1, 2 if f <= .0015 else 3 if f <= .004 else 5)]
    seg = seg or int(np.clip(2 * pi * max(p[0] for p in profile) / .008, 16, 64)); t = np.arange(seg) * 2 * pi / seg
    return loft(name, [np.c_[max(r, 1e-7) * np.cos(t), max(r, 1e-7) * np.sin(t), np.full(seg, z)] for r, z in out], mat, loop, True, **where)

def tube(name, path, r, mat, seg=None, loop=False, **where):
    """Round bar, wire, cable or ring along a path. r is one radius or one per point."""
    P = np.asarray(path, float); r = np.broadcast_to(r, len(P)); seg = seg or int(np.clip(2 * pi * r.max() / .003, 6, 16)); T = np.roll(P, -1, 0) - np.roll(P, 1, 0) if loop else np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True); u = np.cross(T[0], np.eye(3)[np.abs(T[0]).argmin()]); t = np.arange(seg) * 2 * pi / seg; rings = []
    for p, d, k in zip(P, T, r):
        u = u - d * (u @ d); u /= np.linalg.norm(u); rings.append(p + k * (np.cos(t)[:, None] * u + np.sin(t)[:, None] * np.cross(d, u)))
    return loft(name, rings, mat, loop, **where)

def plate(name, outline, thick, mat, bevel=.001, **where):
    """Flat part from an (x, z) outline as seen from the front. Its back lies at y=0, its face at y=-thick."""
    o = np.asarray(outline, float); e = np.roll(o, -1, 0) - o; e /= np.linalg.norm(e, axis=1, keepdims=True) + 1e-12
    n = np.c_[e[:, 1], -e[:, 0]]; n = n + np.roll(n, 1, 0); n /= np.maximum((n ** 2).sum(1, keepdims=True) / 2, .5)
    if (o[:, 0] * np.roll(o[:, 1], -1) - o[:, 1] * np.roll(o[:, 0], -1)).sum() < 0: n = -n
    return loft(name, [np.c_[q[:, 0], np.full(len(o), y), q[:, 1]] for q, y in ((o, 0), (o, bevel - thick), (o - n * bevel, -thick))], mat, **where)

def copies(ob, places):
    """Puts ob at the first place and copies at the others. A place is (x, y, z) or ((x, y, z), (rx, ry, rz))."""
    out = []
    for i, p in enumerate(places):
        at, rot = p if len(p) == 2 else (p, [np.degrees(a) for a in ob.rotation_euler]); c = ob
        if i: c = ob.copy(); bpy.context.collection.objects.link(c)
        out.append(place(c, at, rot, ob.parent))
    return out
def join(name, parts, at=(0, 0, 0), parent=None):
    """Makes one object of many parts, with its origin at `at`. Lists inside the list are fine."""
    flat = lambda p: [y for x in p for y in flat(x)] if isinstance(p, (list, tuple)) else [p]
    ob = link(name, bpy.data.meshes.new(name), at, (0, 0, 0), parent); bpy.context.view_layer.update(); bpy.ops.object.select_all(action='DESELECT')
    for o in (*flat(parts), ob): o.select_set(True)
    bpy.context.view_layer.objects.active = ob; bpy.ops.object.join(); ob.modifiers.new('Normals', 'WEIGHTED_NORMAL').keep_sharp = True
    return ob

# ---------- grown shapes: distances on a grid, negative inside, blended into one closed mesh ----------
class Grid:
    """x, y, z are the coordinates of all points. Use abs(g.x) for a mirrored shape."""
    def __init__(s, lo, hi, step): s.lo, s.step = np.array(lo, float), step; s.x, s.y, s.z = np.meshgrid(*[np.arange(a, b, step) for a, b in zip(lo, hi)], indexing='ij')
def smin(a, b, k): h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k / 4
def smax(a, b, k): return -smin(-a, -b, k)
def ellipsoid(p, c, r, rot=(0, 0, 0)):
    """p is (x, y, z) arrays, for example (abs(g.x), g.y, g.z)."""
    M = np.array(Euler([radians(a) for a in rot]).to_matrix()); d = [p[i] - c[i] for i in range(3)]; q = [sum(M[j, i] * d[j] for j in range(3)) for i in range(3)]
    k = np.sqrt(sum((a / b) ** 2 for a, b in zip(q, r))); return k * (k - 1) / np.maximum(np.sqrt(sum((a / b ** 2) ** 2 for a, b in zip(q, r))), 1e-9)
def capsule(p, a, b, ra, rb=None):
    a, b = np.array(a, float), np.array(b, float); e = b - a; rb = ra if rb is None else rb
    t = np.clip(sum((p[i] - a[i]) * e[i] for i in range(3)) / (e @ e), 0, 1); return np.sqrt(sum((p[i] - a[i] - t * e[i]) ** 2 for i in range(3))) - (ra + (rb - ra) * t)
def line(points, u, v):
    """Distance to a 2D line, and how far along it the nearest point lies."""
    P = np.asarray(points, float); best, arc, run = np.full(np.shape(u), 1e9), np.zeros(np.shape(u)), 0
    for a, b in zip(P, P[1:]):
        e = b - a; n = np.hypot(*e)
        if n < 1e-9: continue
        t = np.clip(((u - a[0]) * e[0] + (v - a[1]) * e[1]) / n ** 2, 0, 1); d = np.hypot(u - a[0] - t * e[0], v - a[1] - t * e[1])
        arc = np.where(d < best, run + t * n, arc); best = np.minimum(best, d); run += n
    return best, arc
def outline(points, u, v):
    """Signed distance to a closed 2D outline."""
    P = np.vstack([points, points[:1]]); inside = np.zeros(np.shape(u), bool)
    for (a, b), (c, d) in zip(P, P[1:]):
        if b != d: inside ^= ((b > v) != (d > v)) & (u < (c - a) * (v - b) / (d - b) + a)
    return line(P, u, v)[0] * np.where(inside, -1, 1)
def _sample(a, q):
    q = np.clip(q, 0, np.array(a.shape) - 1.001); i = q.astype(int); w = q - i
    return sum(a[tuple((i + c).T)] * np.prod(np.where(c, w, 1 - w), axis=1) for c in np.ndindex(2, 2, 2))

def solid(name, d, g, tris=40000, **where):
    """One closed mesh with UVs from the distances d on grid g, shaded with the exact normals of the shape. Give it a look with bake()."""
    import openvdb
    d = np.ascontiguousarray(d / g.step, 'f4'); v = openvdb.FloatGrid(5.0); v.copyFromArray(d); pts, quads = v.convertToQuads(isovalue=0)
    me = bpy.data.meshes.new(name); me.from_pydata((pts * g.step + g.lo).tolist(), [], quads.tolist()); ob = link(name, me, *(where.get(k, z) for k, z in (('at', (0, 0, 0)), ('rot', (0, 0, 0)), ('parent', None))))
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    s = ob.modifiers.new('s', 'SMOOTH'); s.factor, s.iterations = .4, 2; ob.modifiers.new('d', 'DECIMATE').ratio = min(1, tris / (2 * len(quads)))
    for k in 'sd': bpy.ops.object.modifier_apply(modifier=k)
    me = ob.data; bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.dissolve_degenerate(bm, dist=g.step * .02, edges=bm.edges); bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary])
    bmesh.ops.triangulate(bm, faces=bm.faces); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); me.shade_smooth()
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=radians(66), island_margin=.003); bpy.ops.object.mode_set(mode='OBJECT')
    q = (_points(me) - g.lo) / g.step; n = np.stack([_sample(a, q) for a in np.gradient(d)], 1); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    me.normals_split_custom_set_from_vertices(n.tolist())
    return ob
def _points(me): a = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', a); return a.reshape(-1, 3)

_lattice = rng.random((32, 32, 32)).astype('f4')
def noise3(P):
    """Smooth noise 0..1 at points (n, 3), one cell per unit."""
    i = np.floor(P).astype(int); w = P - i; w = w * w * (3 - 2 * w)
    return sum(_lattice[tuple(((i + c) & 31).T)] * np.prod(np.where(c, w, 1 - w), axis=1) for c in np.ndindex(2, 2, 2))
def timber(light='#dcb176', dark='#b0763c', ring=.0015, stain='#4a2812'):
    """Pattern for bake(): polished wood cut from one block, growth rings `ring` metres apart, stain in the hollows."""
    def pattern(P, hollow):
        P = P / ring * 1.5; late = (np.hypot(P[:, 0] + 21, P[:, 1] + 13 + .12 * P[:, 2]) + noise3(P * [.09, .09, .03]) * 5 + noise3(P * [.3, .3, .06] + 9) * .9) / 1.5 % 1
        late = ramp(.35, .93, late) * (1 - ramp(.93, 1, late)); fibre = noise3(P * [5, 5, .35] + 3) * .6 + noise3(P * [11, 11, .8] + 17) * .4; pore = ramp(.7, .85, noise3(P * [7, 7, .5] + 40))
        c = mix(mix(light, dark, late * .45 + (fibre - .5) * .4 + .08), srgb(dark) * .7, pore * .25)
        return mix(c, stain, hollow * .8), np.clip(.3 + .1 * late + .12 * (fibre - .5) + .1 * pore + .3 * hollow, 0, 1)
    return pattern

def bake(ob, pattern, size=2048, metal=0., name=None):
    """Colours ob from a pattern in space, so it runs through every seam: pattern(P, hollow) gives colour (n, 3) and roughness (n). hollow is 0 on open faces, 1 in grooves.
    Works on every part with its own place in the UVs, which solid() has. Other parts are unwrapped again first."""
    me = ob.data; ob.modifiers.clear()
    if me.materials:
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=radians(66), island_margin=.003); bpy.ops.object.mode_set(mode='OBJECT')
        me.materials.clear(); ob.modifiers.new('Normals', 'WEIGHTED_NORMAL').keep_sharp = True
    co = _points(me); reach = np.linalg.norm(np.ptp(co, 0)) * .05; me.calc_loop_triangles(); tree = BVHTree.FromPolygons(co.tolist(), [t.vertices[:] for t in me.loop_triangles])
    rays = rng.standard_normal((20, 3)); rays /= np.linalg.norm(rays, axis=1, keepdims=True); hollow = np.empty(len(co))
    for i, v in enumerate(me.vertices):
        n = v.normal; o = v.co + n * reach * .02; hollow[i] = sum(tree.ray_cast(o, (Vector(r) + n * 1.05).normalized(), reach)[0] is not None for r in rays) / len(rays)
    data = np.c_[co, ramp(.08, .75, hollow)]; uv = np.empty(len(me.loops) * 2); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2) * size - .5
    at, hit = np.zeros((size, size, 4), 'f4'), np.zeros((size, size), bool)
    for t in me.loop_triangles:
        (a, b, c), D = uv[list(t.loops)], data[list(t.vertices)]; det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(det) < 1e-9: continue
        lo, hi = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)).astype(int), 0), np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)).astype(int), size - 1)
        gx, gy = np.meshgrid(np.arange(lo[0], hi[0] + 1), np.arange(lo[1], hi[1] + 1))
        v = ((gx - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (gy - a[1])) / det; w = ((b[0] - a[0]) * (gy - a[1]) - (gx - a[0]) * (b[1] - a[1])) / det; k = (v >= -.02) & (w >= -.02) & (v + w <= 1.02)
        at[gy[k], gx[k]] = D[0] + v[k][:, None] * (D[1] - D[0]) + w[k][:, None] * (D[2] - D[0]); hit[gy[k], gx[k]] = True
    q = at[hit]; col, rough = pattern(q[:, :3].astype(float), np.clip(q[:, 3], 0, 1)); im = np.zeros((size, size, 4)); im[hit] = np.c_[np.broadcast_to(col, (len(q), 3)), np.broadcast_to(rough, len(q))]; mean = im[hit].mean(0)
    for _ in range(8):
        for ax, sh in ((0, 1), (0, -1), (1, 1), (1, -1)): n = np.roll(hit, sh, ax) & ~hit; im[n] = np.roll(im, sh, ax)[n]; hit |= n
    im[~hit] = mean; me.materials.append(material(name or ob.name, im[..., :3], im[..., 3], metal))
    return ob

if __name__ == '__main__':
    script = os.path.abspath(sys.argv[sys.argv.index('--') + 1]); warnings.filterwarnings('ignore'); bpy.ops.wm.read_factory_settings(use_empty=True)
    try:
        # What the script prints goes to stderr, apart from Blender's own messages.
        with open(script, encoding='utf8') as f, contextlib.redirect_stdout(sys.stderr): exec(compile(f.read(), script, 'exec'), {**globals(), '__file__': script})
        bpy.ops.export_scene.gltf(filepath=os.path.join(os.path.dirname(script), 'model.glb'), export_format='GLB', export_apply=True, export_image_format='JPEG', export_image_quality=90)
    except Exception: traceback.print_exc(); sys.stderr.flush(); os._exit(1)
