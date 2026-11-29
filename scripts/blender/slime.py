# A slime with shape keys (morph targets), authored at 24 fps:
#   body - squash / stretch shape keys, animated by the "bounce" clip
#   face - eyes and pupils (two materials, so two glTF primitives) with blink / look shape keys,
#          not animated, so they can be posed by hand in the inspector
# Writes slime.blend + slime.glb into the directory passed after "--".
import bpy, sys, os
from mathutils import Vector

out_dir = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 24

def mat(name, rgb, emit=0.0, rough=0.4):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    if emit:
        b.inputs['Emission Color'].default_value = (*rgb, 1)
        b.inputs['Emission Strength'].default_value = emit
    return m

goo = mat('goo', (0.1, 0.55, 0.2), rough=0.45)
white = mat('eye_white', (0.95, 0.95, 0.95))
pupil = mat('pupil', (0.03, 0.03, 0.05), rough=0.2)

def shape_key(obj, name, fn):
    """Add a shape key whose vertex positions are fn(basis position)."""
    key = obj.shape_key_add(name=name, from_mix=False)
    for i, v in enumerate(obj.data.vertices):
        key.data[i].co = fn(v.co.copy(), i)
    key.value = 0
    return key

# --- body: a squat dome sitting on the ground
bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.5, location=(0, 0, 0))
body = bpy.context.object
body.name = body.data.name = 'body'
for v in body.data.vertices:
    v.co.z = max(v.co.z, -0.35) * 0.8 + 0.28  # flat base on z = 0
body.data.materials.append(goo)
bpy.ops.object.shade_smooth()
body.shape_key_add(name='Basis', from_mix=False)
shape_key(body, 'squash', lambda c, i: Vector((c.x * 1.3, c.y * 1.3, c.z * 0.6)))
shape_key(body, 'stretch', lambda c, i: Vector((c.x * 0.8, c.y * 0.8, c.z * 1.4)))

# Clip: bounce, squash on landing and stretch at take-off
keys = body.data.shape_keys
BOUNCE = ((1, 0, 0), (5, 1, 0), (9, 0, 1), (15, 0, 0.3), (21, 0.6, 0), (24, 0, 0))
for f, sq, st in BOUNCE:
    keys.key_blocks['squash'].value = sq
    keys.key_blocks['stretch'].value = st
    keys.key_blocks['squash'].keyframe_insert('value', frame=f)
    keys.key_blocks['stretch'].keyframe_insert('value', frame=f)
def push_nla(ad, name):
    act = ad.action
    act.name = name
    act.use_fake_user = True
    track = ad.nla_tracks.new()
    track.name = name
    track.strips.new(name, 1, act)
    ad.action = None
push_nla(keys.animation_data, 'bounce')
keys.key_blocks['squash'].value = 0
keys.key_blocks['stretch'].value = 0

# --- face: two eyes (white) with pupils (dark) in one object
parts = []
for x in (-0.15, 0.15):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=0.11, location=(x, -0.37, 0.5))
    e = bpy.context.object; e.data.materials.append(white); parts.append(e)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=6, radius=0.055, location=(x, -0.45, 0.5))
    p = bpy.context.object; p.data.materials.append(white); p.data.materials.append(pupil)
    for poly in p.data.polygons: poly.material_index = 1
    parts.append(p)
bpy.ops.object.select_all(action='DESELECT')
for o in parts: o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
face = bpy.context.object
face.name = face.data.name = 'face'
# Vertex positions in world space, so the shape keys below can use the eye height directly.
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.object.shade_smooth()
pupil_verts = set()
for poly in face.data.polygons:
    if poly.material_index == 1: pupil_verts.update(poly.vertices)
face.shape_key_add(name='Basis', from_mix=False)
# Eye centres are at z = 0.5: flatten vertically towards them.
shape_key(face, 'blink', lambda c, i: Vector((c.x, c.y, 0.5 + (c.z - 0.5) * 0.1)))
shape_key(face, 'look_left', lambda c, i: c + Vector((-0.05, 0, 0)) if i in pupil_verts else c)
shape_key(face, 'look_right', lambda c, i: c + Vector((0.05, 0, 0)) if i in pupil_verts else c)
shape_key(face, 'wide', lambda c, i: Vector((c.x, c.y, 0.5 + (c.z - 0.5) * 1.35)))
face.parent = body

# The face rides the body in the same "bounce" clip (the body scales z by 1 - 0.4 squash + 0.4 stretch).
for f, sq, st in BOUNCE:
    face.location.z = 0.5 * (-0.4 * sq + 0.4 * st)
    face.keyframe_insert('location', index=2, frame=f)
push_nla(face.animation_data, 'bounce')
face.location.z = 0

scene.frame_start, scene.frame_end = 1, 24
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out_dir, 'slime.blend'))
bpy.ops.export_scene.gltf(
    filepath=os.path.join(out_dir, 'slime.glb'),
    export_format='GLB',
    export_animations=True,
    export_animation_mode='NLA_TRACKS',  # merges the body and face 'bounce' tracks
    export_morph=True,
)
print('slime written')
