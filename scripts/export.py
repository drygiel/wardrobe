# Exports the web models from Szafa4.blend into public/models: `yarn export` runs it headless on the saved file;
# Blender's Text Editor (Text > Open, Run Script) exports the scene as it is open, unsaved edits included.
# Wardrobe.glb: every Wardrobe mesh with the "Baked" UV map except the frame pieces, plus the door pivots their clips rotate.
# Frame.glb: the frame pieces P01-P14 and their laid-out copies on the boards (CutPlan).
# Electric.glb: the Electric collection, cables as meshes, no UVs: the site colours it by name, it never enters the atlas.
# Hardware.glb: frame and interior dowels, hinges, mount blocks and shelf pins, no UVs: the editor colours them by name, they never enter the atlas.
# Room.glb: the room for /pokoj, without the hall (vertex group "Hall"), the radiator as its box (Radiator_Box) and the window;
# no UVs, material names only: the site gives each material its own flat colour.
# app/components/grain.json: grain direction of every wooden part, read from its UVMap.
# app/components/cutlist.json: the frame's order list (sizes, boards, grain, faces in sight, edges, 45° cuts, LED grooves,
# every hole) for /rama;
# `yarn export:list` (--list) rewrites this file alone.
import json
import re
import sys
import bmesh
import bpy

models = bpy.path.abspath('//wardrobe/public/models/')
view_layer = bpy.context.view_layer
if bpy.context.mode != 'OBJECT':
    bpy.ops.object.mode_set(mode='OBJECT')

wardrobe = bpy.data.collections['Wardrobe'].all_objects
pieces = [o for o in bpy.data.collections['1_Frame'].objects if re.match(r'P\d\d_', o.name)]
parts = [o for o in wardrobe
         if (o.type == 'MESH' and 'Baked' in o.data.uv_layers and o not in pieces) or o.name.endswith('_Pivot')]
plan = [o for o in bpy.data.collections['CutPlan'].all_objects if o.type == 'MESH']
electric = list(bpy.data.collections['Electric'].objects)
window = [o for o in bpy.data.collections['Window'].all_objects if o.type == 'MESH']
hardware = [o for name in ('1a_Dowels', '3_Hinges', '4a_ShelfPins', '4b_Dowels') for o in bpy.data.collections[name].all_objects if o.type == 'MESH']

cut = view_layer.layer_collection.children['CutPlan']


def layers(layer):
    return [layer] + [c for child in layer.children for c in layers(child)]


# Every exported collection must be in the view layer to be selected, also one excluded while editing (2_Fronts)
included = [cut] + layers(view_layer.layer_collection.children['Wardrobe']) + layers(view_layer.layer_collection.children['Room'])
excluded = {layer.name: layer.exclude for layer in included}
for layer in included:
    layer.exclude = False
selection = [o.name for o in bpy.context.selected_objects]
active = view_layer.objects.active
radiator = bpy.data.objects['Radiator_Box']
hidden = [o for o in parts + pieces + plan + electric + hardware + window + [radiator] if o.hide_get()]
scene = bpy.context.scene
frame = scene.frame_current
# The site measures a part along its own edges. A bevel left on in the viewport is exported: each edge comes out twice,
# both shorter than the part
bevels = [m for o in parts + pieces + plan for m in o.modifiers if m.type == 'BEVEL' and m.show_viewport]


def export(objs, name, animations, texcoords=True, materials='NONE'):
    for o in view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=models + name, export_format='GLB', use_selection=True, export_apply=True,
                              export_materials=materials, export_image_format='NONE', export_texcoords=texcoords, export_normals=True,
                              # 18 bits: a 0.01 mm grid. On the default 14 (0.16 mm) the sliver triangles a hole's rim makes
                              # with a far corner flip over, and the site draws their edges as sharp ones
                              export_vertex_color='NONE', export_draco_mesh_compression_enable=True, export_draco_position_quantization=18,
                              export_cameras=False, export_lights=False, export_extras=False,
                              export_animations=animations, export_animation_mode='ACTIONS')
    print('Exported', models + name, len(objs), 'objects')


GLTF_AXIS = 'xzy'  # Blender X, Y, Z become glTF x, -z, y; a grain axis has no sign


def dominant(v):
    return max(range(3), key=lambda i: abs(v[i]))


# {normal axis: grain axis} in the mesh's own glTF axes; '?' when the UVs do not settle it. None for parts without wood.
def grain_of(o):
    me = o.data
    uv = me.uv_layers['UVMap'].data
    areas = {}
    for p in me.polygons:
        material = me.materials[p.material_index]
        if not material or not re.match(r'Desk wood|Wood$', material.name):
            continue
        a, b, c = p.loop_indices[:3]
        p0 = me.vertices[me.loops[a].vertex_index].co
        e1 = me.vertices[me.loops[b].vertex_index].co - p0
        e2 = me.vertices[me.loops[c].vertex_index].co - p0
        du1, dv1 = uv[b].uv - uv[a].uv
        du2, dv2 = uv[c].uv - uv[a].uv
        det = du1 * dv2 - du2 * dv1
        if abs(det) < 1e-12:
            continue
        along_v = (e2 * du1 - e1 * du2) / det  # the desk-wood texture's grain runs along V
        votes = areas.setdefault(dominant(p.normal), {})
        votes[dominant(along_v)] = votes.get(dominant(along_v), 0) + p.area
    if not areas:
        return None

    size = o.dimensions
    longest, middle, thin = sorted(range(3), key=lambda i: -size[i])
    # Long strips and posts have their UVs skewed on some faces, but grain across a strip does not exist
    if size[longest] >= 3 * size[middle]:
        return {GLTF_AXIS[n]: GLTF_AXIS[longest] for n in range(3) if n != longest}

    faces = {}
    for normal, votes in areas.items():
        ranked = sorted(votes.values(), reverse=True)
        settled = len(ranked) == 1 or ranked[1] <= 0.4 * sum(ranked)
        faces[GLTF_AXIS[normal]] = GLTF_AXIS[max(votes, key=votes.get)] if settled else '?'
    if size[thin] < 0.5 * size[middle]:
        faces.setdefault(GLTF_AXIS[thin], '?')  # the board's face has collapsed UVs
    # Every shelf runs along the wardrobe's width. The UVMap of IN_C_Shelf-* is rotated 90 degrees and IN_B_Shelf-07/13
    # are split, so for shelves this rule wins over the UVs.
    if re.match(r'(IN_._|A_)Shelf', o.name):
        faces[GLTF_AXIS[2]] = GLTF_AXIS[1]
    return faces


# Order list of the frame: size, board, grain, 45° cuts, LED groove and holes of every piece P01-P15, from the
# pieces, their CutPlan copies, the LED strips lying in their grooves, the dowels in 1a_Dowels and the cutters of the
# pieces' Boolean modifiers (interior dowels, shelf pins, cables). Directions are seen from the front: x+ to the back,
# y+ to the left, z+ up; positions are millimetres from the piece's own edges.
def cut_list(pieces):
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree

    def box(o):
        ws = [o.matrix_world @ v.co for v in o.data.vertices]
        return [min(w[i] for w in ws) for i in range(3)], [max(w[i] for w in ws) for i in range(3)]

    def mm(v):
        return round(v * 1000, 1)

    # mm drilled past each end of a dowel: room for the glue and the air it pushes, so the joint closes fully.
    # The 8 x 40 dowels (wolfcraft 2908000) sit in 2 x 21 mm holes
    CLEARANCE = 1.0

    sheets = {o.name.split('-')[-1]: box(o) for o in bpy.data.collections['CutPlan'].objects if o.name.startswith('Plan_Sheet')}
    copies = {o.name[5:]: o for o in bpy.data.collections['CutPlan'].objects if re.match(r'Plan_P\d\d$', o.name)}
    strips = [o for o in bpy.data.collections['5_LED'].objects if o.type == 'MESH']
    dowels = list(bpy.data.collections['1a_Dowels'].objects)
    faces = {(0, 0): 'front', (0, 1): 'tył', (1, 0): 'prawy bok', (1, 1): 'lewy bok', (2, 0): 'spód', (2, 1): 'góra'}
    along = {0: 'od frontu', 1: 'od prawej', 2: 'od dołu'}
    end_names = {(0, 0): 'przedni', (0, 1): 'tylny', (1, 0): 'prawy', (1, 1): 'lewy', (2, 0): 'dolny', (2, 1): 'górny'}
    uses ={'Dowel Holes': 'kołek półki', 'Pin Holes': 'podpórka', 'Cable Holes': 'kabel'}  # what a cutter's hole is for, by its collection

    # World boxes of a cutter's loose parts: one object can hold several holes (the four pins of a shelf)
    def islands(o):
        bm = bmesh.new()
        bm.from_mesh(o.data)
        left = set(bm.verts)
        boxes = []
        while left:
            stack = [left.pop()]
            ws = []
            while stack:
                v = stack.pop()
                ws.append(o.matrix_world @ v.co)
                for e in v.link_edges:
                    w = e.other_vert(v)
                    if w in left:
                        left.discard(w)
                        stack.append(w)
            boxes.append(([min(w[i] for w in ws) for i in range(3)], [max(w[i] for w in ws) for i in range(3)]))
        bm.free()
        return boxes

    # What can hide a face of a frame piece: the wardrobe's other boards and the room. LED strips, fronts, hardware and
    # the unused panels hide nothing
    boards = [c for c in list(bpy.data.collections['Wardrobe'].all_objects) + [bpy.data.objects['Room']]
              if c.type == 'MESH' and re.match(r'(P\d\d|IN|A|[ABCD]\d)_|Room$', c.name)]

    def others(o):
        verts, polys = [], []
        for c in boards:
            if c is not o:
                base = len(verts)
                verts += [c.matrix_world @ v.co for v in c.data.vertices]
                polys += [[base + i for i in p.vertices] for p in c.data.polygons]
        return BVHTree.FromPolygons(verts, polys)

    rows = []
    for o in sorted(pieces, key=lambda p: p.name):
        lo, hi = box(o)
        world = [o.matrix_world @ v.co for v in o.data.vertices]
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bm.transform(o.matrix_world)
        bm.normal_update()
        tree = BVHTree.FromBMesh(bm)
        bm.free()
        size = sorted((mm(hi[i] - lo[i]) for i in range(3)), reverse=True)
        copy = copies.get(o.name[:3])
        board = grain = plan = None
        if copy:
            clo, chi = box(copy)
            centre = [(clo[i] + chi[i]) / 2 for i in range(2)]
            board = next((name for name, (slo, shi) in sheets.items() if all(slo[i] <= centre[i] <= shi[i] for i in range(2))), None)
            if board:
                slo, shi = sheets[board]
                run = 0 if shi[0] - slo[0] > shi[1] - slo[1] else 1  # an oak board's grain runs along its length
                grain = mm(chi[run] - clo[run])
                # where the piece lies on its board: along the board from its end, across it from its edge, then its size there
                plan = [mm(clo[run] - slo[run]), mm(clo[1 - run] - slo[1 - run]), mm(chi[run] - clo[run]), mm(chi[1 - run] - clo[1 - run])]
        turn = o.matrix_world.to_3x3()
        by_size = sorted(range(3), key=lambda i: lo[i] - hi[i])  # the piece's length, width and thickness axes

        # Every 45° cut: the end it is on and how far it runs along its edge; P14's stops 200 mm from the front
        mitres = []
        for p in o.data.polygons:
            n = (turn @ p.normal).normalized()
            if max(abs(c) for c in n) >= 0.99:
                continue
            run = min(range(3), key=lambda i: abs(n[i]))
            end = next(i for i in by_size if i != run and i != by_size[2])
            ws = [o.matrix_world @ o.data.vertices[i].co for i in p.vertices]
            side = 0 if sum(w[end] for w in ws) / len(ws) < (lo[end] + hi[end]) / 2 else 1
            mitres.append({'end': end_names[(end, side)], 'from': mm(min(w[run] for w in ws) - lo[run]), 'to': mm(max(w[run] for w in ws) - lo[run]),
                           'along': along[run], 'of': mm(hi[run] - lo[run])})
        mitres.sort(key=lambda m: m['end'])

        # The faces left in sight, sampled every 20 mm: a face counts when at least half of it is neither against
        # another board nor within 15 mm of a wall, the floor or the ceiling. A mitred end is no face.
        hidden = others(o)
        visible = []
        for ax in range(3):
            b, d = [i for i in range(3) if i != ax]
            nb, nd = (max(2, round((hi[i] - lo[i]) / 0.02)) for i in (b, d))
            for side in (0, 1):
                n = Vector((0, 0, 0))
                n[ax] = 1 if side else -1
                there = free = 0
                for i in range(nb):
                    for j in range(nd):
                        q = Vector((0, 0, 0))
                        q[ax] = hi[ax] if side else lo[ax]
                        q[b] = lo[b] + (i + 0.5) * (hi[b] - lo[b]) / nb
                        q[d] = lo[d] + (j + 0.5) * (hi[d] - lo[d]) / nd
                        if tree.ray_cast(q + n * 0.001, -n, 0.0015)[0] is None:
                            continue
                        there += 1
                        free += hidden.ray_cast(q - n * 0.0005, n, 0.0155)[0] is None
                if there >= 0.3 * nb * nd and free >= 0.5 * there:
                    visible.append(faces[(ax, side)])

        grooves = []
        for s in strips:
            slo, shi = box(s)
            if not all(slo[i] >= lo[i] - 1e-4 and shi[i] <= hi[i] + 1e-4 for i in range(3)):
                continue
            thin = min(range(3), key=lambda i: shi[i] - slo[i])  # the strip lies flat on the piece's face over its groove
            side = 0 if slo[thin] - lo[thin] < hi[thin] - shi[thin] else 1
            face_at = lo[thin] if side == 0 else hi[thin]
            levels = sorted({round(w[thin], 5) for w in world if abs(w[thin] - face_at) > 1e-5}, key=lambda v: abs(v - face_at))
            bottom = levels[0]  # the groove's floor is the plane next to the face
            length = max(range(3), key=lambda i: shi[i] - slo[i])
            across = 3 - thin - length
            floor = [w for w in world if abs(w[thin] - bottom) < 1e-5 and slo[across] - 1e-4 <= w[across] <= shi[across] + 1e-4]
            start = min(w[length] for w in floor) if floor else slo[length]
            end = max(w[length] for w in floor) if floor else shi[length]
            box_lo = [0.0] * 3
            box_hi = [0.0] * 3
            box_lo[length], box_hi[length] = start, end
            box_lo[across], box_hi[across] = slo[across], shi[across]
            box_lo[thin], box_hi[thin] = min(bottom, face_at), max(bottom, face_at)
            # An end that stops in the wood has a wall up to the face; one that runs out through an end or a mitre has none
            blind = [end_names[(length, side)] for side, at in ((0, start), (1, end))
                     if lo[length] + 1e-4 < at < hi[length] - 1e-4 and any(
                         abs(w[length] - at) < 1e-5 and abs(w[thin] - face_at) < 1e-5 and slo[across] - 1e-4 <= w[across] <= shi[across] + 1e-4 for w in world)]
            grooves.append({
                'blind': blind,
                'min': [mm(box_lo[i] - lo[i]) for i in range(3)], 'max': [mm(box_hi[i] - lo[i]) for i in range(3)],
                'face': faces[(thin, side)], 'width': mm(shi[across] - slo[across]), 'depth': mm(abs(bottom - face_at)),
                'from': mm(start - lo[length]), 'to': mm(end - lo[length]), 'along': along[length],
                'offset': mm(slo[across] - lo[across]), 'offsetAlong': along[across],
            })

        # The hole a cylinder (a dowel or a cutter, world box dlo..dhi) makes in this piece, drilled along the cylinder
        def bore(dlo, dhi, label, clearance):
            if not all(dhi[i] > lo[i] + 1e-4 and dlo[i] < hi[i] - 1e-4 for i in range(3)):
                return None
            ext = [dhi[i] - dlo[i] for i in range(3)]
            ax = max(range(3), key=lambda i: ext[i])
            c = Vector([(dlo[i] + dhi[i]) / 2 for i in range(3)])
            ends = []
            for t in (dlo[ax], dhi[ax]):
                e = c.copy()
                e[ax] = t
                ends.append(e)
            # from the end buried in this piece a ray back along the cylinder meets the face the hole is drilled in;
            # with both ends outside the hole goes right through and is measured on the face it enters from below
            inner = [e for e in ends if all(lo[i] - 1e-4 <= e[i] <= hi[i] + 1e-4 for i in range(3))]
            through = not inner
            hit = None
            for e in [ends[0]] if through else inner:
                other = ends[1] if e is ends[0] else ends[0]
                direction = (other - e).normalized()
                hit, normal, index, dist = tree.ray_cast(e + direction * 1e-6, direction)
                # The buried end leaves the wood through the face. In a mitre both ends lie in the piece's box, and the
                # one in the neighbouring piece would enter the wood there: its hole would point the wrong way
                if through or (hit is not None and normal.dot(direction) > 0):
                    break
            if hit is None or dist > ext[ax]:
                return None
            square = max(abs(v) for v in normal) > 0.99
            nax = max(range(3), key=lambda i: abs(normal[i]))
            others = [i for i in range(3) if i != ax]
            hole = {
                'entry': [mm(hit[i] - lo[i]) for i in range(3)], 'axis': ax, 'into': 1 if through == (direction[ax] > 0) else -1,
                'label': label, 'face': faces[(nax, 0 if normal[nax] < 0 else 1)] if square else 'ścięcie 45°',
                'd': mm(min(ext[i] for i in others)), 'depth': mm(hi[ax] - lo[ax]) if through else mm(dist) + clearance,
                'at': [[mm(hit[i] - lo[i]), along[i]] for i in others],
            }
            if through:
                hole['through'] = True
            if not square:  # a mitre's holes run along a side of the piece, not square to the cut
                hole['dir'] = 'wzdłuż ' + ('długości', 'szerokości', 'grubości')[by_size.index(ax)]
            return hole

        holes = [bore(*box(d), d.name[:3], CLEARANCE) for d in dowels]
        for m in o.modifiers:
            if m.type != 'BOOLEAN':
                continue
            for cutter in m.collection.all_objects if m.operand_type == 'COLLECTION' else [m.object]:
                if cutter and cutter.type == 'MESH':
                    label = uses.get(cutter.users_collection[0].name, cutter.name)
                    # a cutter's custom property "later" says when its holes are drilled instead of at the joiner's
                    holes += [dict(h, later=cutter['later']) if h and cutter.get('later') else h for h in (bore(clo, chi, label, 0) for clo, chi in islands(cutter))]
        holes = sorted((h for h in holes if h), key=lambda h: (h['label'], h['face'], h['at']))
        bevel = next((m.width for m in o.modifiers if m.type == 'BEVEL'), None)
        rows.append({'name': o.name, 'box': [mm(hi[i] - lo[i]) for i in range(3)], 'length': size[0], 'width': size[1], 'thickness': size[2], 'board': board,
                     'grain': grain, 'visible': visible, 'bevel': bevel and mm(bevel), 'mitres': len(mitres), 'mitreEnds': mitres, 'grooves': grooves,
                     'holes': [h for h in holes if 'later' not in h], 'later': [h for h in holes if 'later' in h], 'plan': plan,
                     # the piece's own shape, mitres and grooves cut, holes not: corners from its own corner and its faces
                     'mesh': {'v': [[mm(w[i] - lo[i]) for i in range(3)] for w in world], 'f': [list(p.vertices) for p in o.data.polygons]}})
    return rows


# The room as one mesh without the hall: faces whose every corner is in "Hall" go; the room's floor shares corners with it
def room_without_hall():
    source = bpy.data.objects['Room']
    mesh = source.data.copy()
    bm = bmesh.new()
    bm.from_mesh(mesh)
    deform = bm.verts.layers.deform.active
    hall = source.vertex_groups['Hall'].index
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(hall in v[deform] for v in f.verts)], context='FACES_ONLY')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(mesh)
    bm.free()
    copy = bpy.data.objects.new('Room_Shell', mesh)
    copy.matrix_world = source.matrix_world
    scene.collection.objects.link(copy)
    return copy


shell = None
try:
    for m in bevels:
        m.show_viewport = False
    if '--list' not in sys.argv:
        shell = room_without_hall()
        export([shell, radiator] + window, 'Room.glb', False, texcoords=False, materials='EXPORT')
        export(parts, 'Wardrobe.glb', True)
        export(pieces + plan, 'Frame.glb', False)
        scene.frame_set(scene.frame_start)  # the door magnets and hinge cups are exported where the closed doors hold them
        export(electric, 'Electric.glb', False, texcoords=False)
        export(hardware, 'Hardware.glb', False, texcoords=False)
        grain = {o.name: grain_of(o) for o in pieces + parts if o.type == 'MESH' and 'UVMap' in o.data.uv_layers}
        with open(bpy.path.abspath('//wardrobe/app/components/grain.json'), 'w') as file:
            json.dump({name: faces for name, faces in grain.items() if faces}, file, indent=0, sort_keys=True)
    with open(bpy.path.abspath('//wardrobe/app/components/cutlist.json'), 'w', encoding='utf-8') as file:
        json.dump(cut_list(pieces), file, ensure_ascii=False, indent=1)
finally:
    if shell:
        mesh = shell.data
        bpy.data.objects.remove(shell)
        bpy.data.meshes.remove(mesh)
    scene.frame_set(frame)
    for m in bevels:
        m.show_viewport = True
    for o in hidden:
        o.hide_set(True)
    for o in view_layer.objects:
        o.select_set(o.name in selection)
    view_layer.objects.active = active
    for layer in included:
        layer.exclude = excluded[layer.name]
