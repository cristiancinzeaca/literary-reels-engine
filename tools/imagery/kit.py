"""Small modelling kit on top of Blender's Python module. Everything in the image library is built with it,
so every picture is original work with no licence attached to it but ours.

    pip install bpy        (or run inside an installed Blender: blender -b -P scenes.py -- beach)
"""
import math
import random

import bpy
import bmesh
from mathutils import Euler, Matrix, Vector, noise

D = math.radians


def reset(seed=1):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    random.seed(seed)
    noise.seed_set(seed)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.use_denoising = True
    s.cycles.denoiser = 'OPENIMAGEDENOISE'
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_threshold = 0.03
    s.cycles.max_bounces = 6
    s.cycles.diffuse_bounces = 3
    s.cycles.volume_bounces = 0
    s.cycles.caustics_reflective = False
    s.cycles.caustics_refractive = False
    s.cycles.sample_clamp_indirect = 4
    s.view_settings.view_transform = 'AgX'
    s.world = bpy.data.worlds.new('w')
    world((0, 0, 0), 0)
    return s


# ---------------------------------------------------------------- materials

def _tree(m):
    if not m.node_tree:
        m.use_nodes = True
    return m.node_tree


def mat(name, color=(0.8, 0.8, 0.8), rough=0.55, metal=0.0, color2=None, scale=4.0, detail=8.0, lo=0.35, hi=0.65,
        stretch=(1, 1, 1), bump=0.0, bump_scale=60.0, bump_stretch=(1, 1, 1), coat=0.0, trans=0.0, emit=None, emit_k=0.0, sheen=0.0, sss=0.0, ior=1.45, coords='Object'):
    """Principled surface with optional two-tone noise and bump."""
    m = bpy.data.materials.new(name)
    t = _tree(m)
    n, l = t.nodes, t.links
    p = n.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    p.inputs['Coat Weight'].default_value = coat
    p.inputs['Coat Roughness'].default_value = 0.12
    p.inputs['Transmission Weight'].default_value = trans
    p.inputs['Sheen Weight'].default_value = sheen
    p.inputs['Subsurface Weight'].default_value = sss
    p.inputs['IOR'].default_value = ior
    if emit:
        p.inputs['Emission Color'].default_value = (*emit, 1)
        p.inputs['Emission Strength'].default_value = emit_k
    tc = n.new('ShaderNodeTexCoord')
    if color2:
        mp = n.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = stretch
        nz = n.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = scale
        nz.inputs['Detail'].default_value = detail
        rp = n.new('ShaderNodeValToRGB')
        rp.color_ramp.elements[0].position = lo
        rp.color_ramp.elements[0].color = (*color, 1)
        rp.color_ramp.elements[1].position = hi
        rp.color_ramp.elements[1].color = (*color2, 1)
        l.new(tc.outputs[coords], mp.inputs['Vector'])
        l.new(mp.outputs['Vector'], nz.inputs['Vector'])
        l.new(nz.outputs[0], rp.inputs['Fac'])
        l.new(rp.outputs['Color'], p.inputs['Base Color'])
    if bump:
        mp = n.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = bump_stretch
        nz = n.new('ShaderNodeTexNoise')
        nz.inputs['Scale'].default_value = bump_scale
        nz.inputs['Detail'].default_value = 6
        b = n.new('ShaderNodeBump')
        b.inputs['Strength'].default_value = min(1.0, bump)
        b.inputs['Distance'].default_value = 0.02 * max(1.0, bump)
        l.new(tc.outputs[coords], mp.inputs['Vector'])
        l.new(mp.outputs['Vector'], nz.inputs['Vector'])
        l.new(nz.outputs[0], b.inputs['Height'])
        l.new(b.outputs['Normal'], p.inputs['Normal'])
    return m


def wood(name, dark, light, scale=3.0, axis='X', rough=0.45, coat=0.0, planks=0.0, gap=0.004):
    """Grain that runs along one axis; `planks` = board width in metres across the grain."""
    m = mat(name, dark, rough, coat=coat)
    t = m.node_tree
    n, l = t.nodes, t.links
    p = n.get('Principled BSDF')
    tc = n.new('ShaderNodeTexCoord')
    st = {'X': (0.6, 9, 9), 'Y': (9, 0.6, 9), 'Z': (9, 9, 0.6)}[axis]
    mp = n.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = st
    nz = n.new('ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = scale
    nz.inputs['Detail'].default_value = 10
    nz.inputs['Distortion'].default_value = 0.6
    rp = n.new('ShaderNodeValToRGB')
    rp.color_ramp.elements[0].position = 0.32
    rp.color_ramp.elements[0].color = (*dark, 1)
    rp.color_ramp.elements[1].position = 0.68
    rp.color_ramp.elements[1].color = (*light, 1)
    l.new(tc.outputs['Object'], mp.inputs['Vector'])
    l.new(nz.outputs[0], rp.inputs['Fac'])
    col = rp.outputs['Color']
    height = nz.outputs[0]
    if planks:
        sep = n.new('ShaderNodeSeparateXYZ')
        l.new(tc.outputs['Object'], sep.inputs[0])
        across = sep.outputs['Y' if axis == 'X' else 'X']
        dv = _math(t, 'DIVIDE', across, planks)
        fl = _math(t, 'FLOOR', dv)
        fr = _math(t, 'SUBTRACT', dv, fl)
        edge = _math(t, 'LESS_THAN', fr, gap / planks)
        wn = n.new('ShaderNodeTexWhiteNoise')
        wn.noise_dimensions = '1D'
        l.new(fl, wn.inputs['W'])
        # each board has its own grain and tone
        off = n.new('ShaderNodeVectorMath')
        off.operation = 'ADD'
        l.new(mp.outputs['Vector'], off.inputs[0])
        sc = n.new('ShaderNodeVectorMath')
        sc.operation = 'SCALE'
        l.new(wn.outputs['Color'], sc.inputs[0])
        sc.inputs['Scale'].default_value = 40
        l.new(sc.outputs[0], off.inputs[1])
        l.new(off.outputs[0], nz.inputs['Vector'])
        hs = n.new('ShaderNodeHueSaturation')
        l.new(col, hs.inputs['Color'])
        l.new(_math(t, 'ADD', _math(t, 'MULTIPLY', wn.outputs['Value'], 0.5), 0.72), hs.inputs['Value'])
        mx = n.new('ShaderNodeMix')
        mx.data_type = 'RGBA'
        l.new(edge, mx.inputs['Factor'])
        l.new(hs.outputs[0], mx.inputs[6])
        mx.inputs[7].default_value = (0.004, 0.003, 0.002, 1)
        col = mx.outputs[2]
        height = _math(t, 'SUBTRACT', _math(t, 'MULTIPLY', nz.outputs[0], 0.25), edge)
    else:
        l.new(mp.outputs['Vector'], nz.inputs['Vector'])
    l.new(col, p.inputs['Base Color'])
    b = n.new('ShaderNodeBump')
    b.inputs['Strength'].default_value = 0.25
    b.inputs['Distance'].default_value = 0.004
    l.new(height, b.inputs['Height'])
    l.new(b.outputs['Normal'], p.inputs['Normal'])
    return m


def _math(t, op, a, b=0.0):
    x = t.nodes.new('ShaderNodeMath')
    x.operation = op
    for i, v in enumerate((a, b)):
        if isinstance(v, (int, float)):
            x.inputs[i].default_value = v
        else:
            t.links.new(v, x.inputs[i])
    return x.outputs[0]


def stripes(name, c1, c2, width, rough=0.85, axis='Y', duty=0.5, motif=None):
    """Old striped wallpaper."""
    m = mat(name, c1, rough)
    t = m.node_tree
    n, l = t.nodes, t.links
    p = n.get('Principled BSDF')
    tc = n.new('ShaderNodeTexCoord')
    sep = n.new('ShaderNodeSeparateXYZ')
    l.new(tc.outputs['Object'], sep.inputs[0])
    dv = _math(t, 'DIVIDE', sep.outputs[axis], width)
    fr = _math(t, 'SUBTRACT', dv, _math(t, 'FLOOR', dv))
    band = _math(t, 'LESS_THAN', fr, duty)
    if motif:
        z = _math(t, 'DIVIDE', sep.outputs['Z'], width * 1.5)
        fz = _math(t, 'SUBTRACT', _math(t, 'SUBTRACT', z, _math(t, 'FLOOR', z)), 0.5)
        fx = _math(t, 'SUBTRACT', fr, duty / 2)
        r = _math(t, 'ADD', _math(t, 'MULTIPLY', _math(t, 'MULTIPLY', fx, fx), 2.2), _math(t, 'MULTIPLY', fz, fz))
        dot = _math(t, 'LESS_THAN', r, motif)
        band = _math(t, 'MAXIMUM', _math(t, 'SUBTRACT', band, dot), 0)
    stain = n.new('ShaderNodeTexNoise')
    stain.inputs['Scale'].default_value = 1.6
    stain.inputs['Detail'].default_value = 8
    l.new(tc.outputs['Object'], stain.inputs['Vector'])
    mx = n.new('ShaderNodeMix')
    mx.data_type = 'RGBA'
    l.new(band, mx.inputs['Factor'])
    mx.inputs[6].default_value = (*c1, 1)
    mx.inputs[7].default_value = (*c2, 1)
    hs = n.new('ShaderNodeHueSaturation')
    l.new(mx.outputs[2], hs.inputs['Color'])
    l.new(_math(t, 'ADD', _math(t, 'MULTIPLY', stain.outputs[0], 0.7), 0.6), hs.inputs['Value'])
    l.new(hs.outputs[0], p.inputs['Base Color'])
    return m


def emission(name, color, k):
    m = bpy.data.materials.new(name)
    t = _tree(m)
    t.nodes.clear()
    e = t.nodes.new('ShaderNodeEmission')
    e.inputs['Color'].default_value = (*color, 1)
    e.inputs['Strength'].default_value = k
    o = t.nodes.new('ShaderNodeOutputMaterial')
    t.links.new(e.outputs[0], o.inputs['Surface'])
    return m


# ---------------------------------------------------------------- geometry

def add(mesh, m=None, loc=(0, 0, 0), rot=(0, 0, 0), smooth=False, name='o', scale=(1, 1, 1)):
    o = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = Euler([D(a) for a in rot])
    o.scale = scale
    if m:
        mesh.materials.append(m)
    if smooth:
        mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
    return o


def bevel(o, w, segs=3):
    b = o.modifiers.new('bevel', 'BEVEL')
    b.width = w
    b.segments = segs
    b.limit_method = 'ANGLE'
    o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons))
    n = o.modifiers.new('wn', 'WEIGHTED_NORMAL')
    n.keep_sharp = True
    return o


def _bm(fn):
    b = bmesh.new()
    fn(b)
    me = bpy.data.meshes.new('m')
    b.to_mesh(me)
    b.free()
    return me


def box(size, loc=(0, 0, 0), rot=(0, 0, 0), m=None, bev=0.0, taper=(1, 1)):
    """Box standing on z=0 of its own space. `taper` scales the top face."""
    x, y, z = size

    def make(b):
        bmesh.ops.create_cube(b, size=1)
        for v in b.verts:
            top = v.co.z > 0
            v.co = Vector((v.co.x * x * (taper[0] if top else 1), v.co.y * y * (taper[1] if top else 1), (v.co.z + 0.5) * z))
    o = add(_bm(make), m, loc, rot)
    return bevel(o, bev) if bev else o


def cyl(r, h, loc=(0, 0, 0), rot=(0, 0, 0), m=None, r2=None, seg=48, bev=0.0, smooth=True):
    def make(b):
        bmesh.ops.create_cone(b, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=h)
        for v in b.verts:
            v.co.z += h / 2
    o = add(_bm(make), m, loc, rot)
    if bev:
        return bevel(o, bev)
    if smooth:
        for p in o.data.polygons:
            p.use_smooth = len(p.vertices) == 4
    return o


def ball(r, loc=(0, 0, 0), m=None, scale=(1, 1, 1), rot=(0, 0, 0), seg=48, rough=0.0, freq=3.0):
    def make(b):
        bmesh.ops.create_uvsphere(b, u_segments=seg, v_segments=seg // 2, radius=r)
        if rough:
            for v in b.verts:
                v.co += v.co.normalized() * noise.fractal(v.co * freq + Vector(loc), 0.7, 2.0, 4) * rough
    return add(_bm(make), m, loc, rot, True, scale=scale)


def lathe(profile, loc=(0, 0, 0), m=None, rot=(0, 0, 0), seg=64, scale=(1, 1, 1)):
    """Turns a profile [(radius, z), ...] around the vertical axis."""
    vs, fs = [], []
    n = len(profile)
    for i in range(seg):
        a = 2 * math.pi * i / seg
        vs += [(r * math.cos(a), r * math.sin(a), z) for r, z in profile]
    for i in range(seg):
        j = (i + 1) % seg
        for k in range(n - 1):
            fs.append((i * n + k, j * n + k, j * n + k + 1, i * n + k + 1))
    me = bpy.data.meshes.new('lathe')
    me.from_pydata(vs, [], fs)
    me.validate()
    return add(me, m, loc, rot, True, scale=scale)


def tube(points, r, m=None, closed=False, loc=(0, 0, 0), rot=(0, 0, 0), res=6, smooth=True):
    c = bpy.data.curves.new('tube', 'CURVE')
    c.dimensions = '3D'
    c.bevel_depth = r
    c.bevel_resolution = res // 2
    c.use_fill_caps = True
    sp = c.splines.new('NURBS' if smooth else 'POLY')
    sp.points.add(len(points) - 1)
    for p, q in zip(sp.points, points):
        p.co = (*q, 1)
    sp.use_endpoint_u = True
    sp.order_u = 3
    sp.use_cyclic_u = closed
    o = bpy.data.objects.new('tube', c)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = Euler([D(a) for a in rot])
    if m:
        c.materials.append(m)
    return o


def terrain(w, d, fn, m=None, loc=(0, 0, 0), nx=200, ny=300, smooth=True, warp=1.0):
    """Grid of w x d metres whose height is fn(x, y). `warp` > 1 puts more rows near y = 0."""
    vs = []
    for j in range(ny + 1):
        y = d * (j / ny) ** warp
        for i in range(nx + 1):
            x = (i / nx - 0.5) * w
            vs.append((x, y, fn(x, y)))
    fs = [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(ny) for i in range(nx)]
    me = bpy.data.meshes.new('terrain')
    me.from_pydata(vs, [], fs)
    return add(me, m, loc, smooth=smooth)


def group(objs, loc=(0, 0, 0), rot=(0, 0, 0), scale=1.0):
    e = bpy.data.objects.new('group', None)
    bpy.context.scene.collection.objects.link(e)
    for o in objs:
        if o.parent is None:
            o.parent = e
    e.location = loc
    e.rotation_euler = Euler([D(a) for a in rot])
    e.scale = (scale,) * 3
    return e


# ---------------------------------------------------------------- light and camera

def aim(o, target):
    d = Vector(target) - o.location
    o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    return o


def _light(kind, loc, power, color):
    l = bpy.data.lights.new('l', kind)
    l.energy = power
    l.color = color
    o = bpy.data.objects.new('l', l)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    return o


def area(loc, target, size, power, color=(1, 1, 1), size_y=None):
    o = _light('AREA', loc, power, color)
    o.data.shape = 'RECTANGLE'
    o.data.size = size
    o.data.size_y = size_y or size
    return aim(o, target)


def spot(loc, target, power, angle=40, blend=0.4, color=(1, 1, 1), radius=0.03):
    o = _light('SPOT', loc, power, color)
    o.data.spot_size = D(angle)
    o.data.spot_blend = blend
    o.data.shadow_soft_size = radius
    return aim(o, target)


def point(loc, power, color=(1, 1, 1), radius=0.03):
    o = _light('POINT', loc, power, color)
    o.data.shadow_soft_size = radius
    return o


def sun(direction, power, color=(1, 1, 1), angle=0.8):
    """direction = where the light travels to."""
    o = _light('SUN', (0, 0, 10), power, color)
    o.data.angle = D(angle)
    o.rotation_euler = Vector(direction).to_track_quat('-Z', 'Y').to_euler()
    return o


def world(color, k=1.0, top=None):
    """Flat colour, or a gradient from the horizon (color) to the zenith (top)."""
    w = bpy.context.scene.world
    t = w.node_tree
    if not t:
        w.use_nodes = True
        t = w.node_tree
    t.nodes.clear()
    bg = t.nodes.new('ShaderNodeBackground')
    out = t.nodes.new('ShaderNodeOutputWorld')
    t.links.new(bg.outputs[0], out.inputs['Surface'])
    bg.inputs['Strength'].default_value = k
    bg.inputs['Color'].default_value = (*color, 1)
    if top:
        tc = t.nodes.new('ShaderNodeTexCoord')
        sep = t.nodes.new('ShaderNodeSeparateXYZ')
        rp = t.nodes.new('ShaderNodeValToRGB')
        t.links.new(tc.outputs['Generated'], sep.inputs[0])
        t.links.new(sep.outputs['Z'], rp.inputs['Fac'])
        rp.color_ramp.elements[0].color = (*color, 1)
        rp.color_ramp.elements[1].position = 0.55
        rp.color_ramp.elements[1].color = (*top, 1)
        t.links.new(rp.outputs['Color'], bg.inputs['Color'])
    return w


def haze(density, size, loc, color=(1, 1, 1), aniso=0.35):
    m = bpy.data.materials.new('haze')
    t = _tree(m)
    t.nodes.clear()
    v = t.nodes.new('ShaderNodeVolumeScatter')
    v.inputs['Density'].default_value = density
    v.inputs['Anisotropy'].default_value = aniso
    v.inputs['Color'].default_value = (*color, 1)
    o = t.nodes.new('ShaderNodeOutputMaterial')
    t.links.new(v.outputs[0], o.inputs['Volume'])
    b = box(size, loc, m=m)
    b.name = 'haze'
    return b


def camera(loc, target, lens=32, fstop=None, focus=None, shift=(0, 0), roll=0):
    c = bpy.data.cameras.new('c')
    c.lens = lens
    c.sensor_width = 36
    c.shift_x, c.shift_y = shift
    c.clip_start = 0.02
    c.clip_end = 2000
    o = bpy.data.objects.new('c', c)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    aim(o, target)
    if roll:
        o.rotation_euler = (o.rotation_euler.to_matrix() @ Matrix.Rotation(D(roll), 3, 'Z')).to_euler()
    if fstop:
        c.dof.use_dof = True
        c.dof.aperture_fstop = fstop
        c.dof.focus_distance = (Vector(focus or target) - Vector(loc)).length
    bpy.context.scene.camera = o
    return o


# ---------------------------------------------------------------- output

def shoot(path, w, h, samples, exposure=0.0, look='AgX - Medium High Contrast', near=1.0, depth_path=None, depth_scale=0.5):
    """Beauty pass as JPEG and, next to it, a disparity map (white = near) for parallax and focus."""
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y = w, h
    s.render.resolution_percentage = 100
    s.cycles.samples = samples
    s.view_settings.view_transform = 'AgX'
    try:
        s.view_settings.look = look
    except TypeError:
        pass
    s.view_settings.exposure = exposure
    s.render.image_settings.file_format = 'JPEG'
    s.render.image_settings.color_mode = 'RGB'
    s.render.image_settings.quality = 93
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    if not depth_path:
        return
    m = bpy.data.materials.new('depth')
    t = _tree(m)
    t.nodes.clear()
    cd = t.nodes.new('ShaderNodeCameraData')
    v = _math(t, 'MINIMUM', _math(t, 'DIVIDE', near, cd.outputs['View Z Depth']), 1.0)
    e = t.nodes.new('ShaderNodeEmission')
    t.links.new(v, e.inputs['Color'])
    o = t.nodes.new('ShaderNodeOutputMaterial')
    t.links.new(e.outputs[0], o.inputs['Surface'])
    fog = [x for x in bpy.data.objects if x.name.startswith('haze')]
    for x in fog:
        x.hide_render = True
    vl = bpy.context.view_layer
    vl.material_override = m
    old = [(n.inputs['Strength'], n.inputs['Strength'].default_value) for n in s.world.node_tree.nodes if n.type == 'BACKGROUND']
    for i, _ in old:
        i.default_value = 0
    dof = s.camera.data.dof.use_dof
    s.camera.data.dof.use_dof = False
    s.cycles.use_denoising = False
    s.cycles.samples = 4
    s.view_settings.view_transform = 'Raw'
    s.view_settings.look = 'None'
    s.view_settings.exposure = 0
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'BW'
    s.render.image_settings.color_depth = '8'
    s.render.resolution_x, s.render.resolution_y = int(w * depth_scale), int(h * depth_scale)
    s.render.filepath = depth_path
    bpy.ops.render.render(write_still=True)
    vl.material_override = None
    for i, k in old:
        i.default_value = k
    for x in fog:
        x.hide_render = False
    s.camera.data.dof.use_dof = dof
    s.cycles.use_denoising = True
