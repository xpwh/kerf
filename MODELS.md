# Kerf: 3D models

For work that delivers a 3D model.

- Build it with a script and deliver the script next to the model, so the shape can be changed later.
- Order: the silhouette from the front, the side and above, then the parts it is made of, then small detail. Nothing stays a bare box, cylinder or sphere. Grown shapes are one closed mesh blended from volumes. Made things are separate parts that touch or sink into each other, with bevelled edges and visible joints.
- Real size in metres, standing on the ground, facing glTF +Z. Triangles: the limit of the target if there is one, otherwise under 50,000 for one object, spent where the outline curves.
- Every part gets UVs and a material with its own roughness and metallic. A surface with grain, wear or a pattern in reality gets small colour and roughness textures, made in the same script with numpy and embedded in the file.
- glTF and Blender store plain colours as linear values. Convert a hex colour first: `((c + 0.055) / 1.055) ** 2.4`. Colour textures stay sRGB, roughness textures are non-colour data.
- Check the exported file, not a preview of your own: `node "<kerf>/bin/look.mjs" model.glb`, in the same step that builds it. It prints triangles, size, the colours as they appear and open edges, and saves six sides as one picture. For another format export a .glb as well for this check. Look at the picture, fix everything you see in one edit, run both again and look once more. That ends the work.
