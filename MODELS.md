# Kerf: 3D models

For work that delivers a 3D model.

- Order: the silhouette from the front, the side and above, then the parts it is made of, then small detail such as joints, fasteners, edges and wear. Nothing stays a bare box, cylinder or sphere. Parts touch or sink into each other, and the joints look as if they work.
- Real size in metres, standing on z = 0, the front towards -Y. Triangles: the limit of the target if there is one, otherwise under 50,000 for one object, spent where the outline curves.
- Settle the measurements and the list of parts, then write the script in one go. No drafts of it in your thinking. It holds only what is special about this object: textures, UVs, bevels, normals and the export come from the kit.
- One command builds, checks and shows it: `node "<kerf>/bin/look.mjs" chair.py`, in the same step that writes the script. It runs the script in Blender with the kit, writes `model.glb` next to it, prints triangles, size, the colours as they appear and open edges, and saves six sides as one picture. Look at the picture, fix everything you see in one edit, run it again in that same step and look once more. Two builds are the whole budget: no crops, no other pose, no renders or checks of your own. Only a visible defect earns a third.
- Script and `kit.py` stay next to the model, so it can be changed later: `blender -b --factory-startup -P kit.py -- chair.py`. If Blender cannot be used, build the .glb another way and check it with the same command.

This is the whole kit, with every parameter that matters. Do not open `kit.py`, start writing. Nothing needs an import: `np`, `bpy`, `rng`, `sin`, `cos`, `pi`, `radians` are there too. Angles are degrees, colours `'#rrggbb'`, z is up. Every part returns its object, has UVs in real scale and smooth bevels, and also takes `at=(x, y, z), rot=(x, y, z), parent=`. Closed ends come by themselves.

```python
# materials
wood(name, light='#86603f', dark='#38241a', wear=.5)     # sawn boards with grain and knots, another one for every part
surface(name, color, rough=.4, metal=0, stain=None, wear=0, brushed=False, coat=0)   # paint, plastic, metal; stain + wear 0..1 = rust, tarnish, dirt
material(name, color, rough=.5, metal=0, height=None, bump=.4, tile=.25, glow=0)     # plain, or own arrays (h, w, 3) and (h, w); tile = metres per repeat
noise(h, w, sy, sx)  mix(a, b, t)  srgb('#rrggbb')  ramp(a, b, x)      # tileable noise around 0; blend colours; smooth 0..1 step
# made parts
box(name, (x, y, z), mat, bevel=.002, wear=0)            # centred, grain along the longest side; wear=.001 makes old boards uneven
lathe(name, [(radius, z, fillet), ...], mat, seg=None, loop=False)     # turned around z, fillet optional; loop=True: a hollow wall, out and back
tube(name, path, r, mat, seg=None, loop=False)           # wire, bar, spring, ring; r is one radius or one per point
plate(name, [(x, z), ...], thick, mat, bevel=.001)       # flat outline seen from the front, back at y=0, face at y=-thick
loft(name, rings, mat, loop=False)                       # any skin over rings (m, n, 3), also for curved boards and bands
curve(points, n=8, closed=False)                         # smooth line, 2D or 3D, n points per piece
copies(part, [(x, y, z) or ((x, y, z), (rx, ry, rz)), ...])            # rivets, screws, legs; the part itself goes to the first place; returns a list
join(name, [parts, lists of parts], at=origin)           # one object per thing that moves or belongs together
joint(name, at, rot, parent)                             # empty pivot, for arms and lids
# grown or carved shapes: distances in metres on a grid, negative inside
g = Grid(lo, hi, step); p = (abs(g.x), g.y, g.z)         # arrays (nx, ny, nz); abs mirrors; 150 to 250 steps along the longest side
ellipsoid(p, centre, radii, rot)  capsule(p, a, b, ra, rb)  smin(a, b, k)  smax(a, -b, k)              # blend with k metres of rounding, carve
outline(points, u, v)  line(points, u, v)                # signed distance to a closed 2D shape; (distance, length along) of a line, for grooves and hair
ob = solid(name, d, g, tris=40000)                       # one closed mesh with UVs, no material yet
bake(ob, timber(light='#dcb176', dark='#b0763c', ring=.0015, stain='#4a2812'), size=2048)            # wood grain through the whole shape, stain in the hollows
bake(ob, lambda P, hollow: (mix(a, b, hollow), .5))      # any pattern from points (n, 3) in metres; noise3(P * f) is 0..1. bake() also works on lathe and other parts
```
