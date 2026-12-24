"""Puerta de Aldaba: madera pintada de azul y la aldaba del logo en latón, en 3D (Blender/Cycles).

Uso: python puerta.py <puerta|logo> <ancho> <alto> <muestras> <salida.png>
"""
import math
import sys

import bpy
from mathutils import Matrix, Vector

escena_id, ancho, alto, muestras, salida = sys.argv[-5:]
ancho, alto, muestras = int(ancho), int(alto), int(muestras)

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
S.render.engine = "CYCLES"
S.cycles.samples = muestras
S.cycles.use_denoising = True
S.cycles.max_bounces = 8
S.render.resolution_x, S.render.resolution_y = ancho, alto
S.render.film_transparent = escena_id == "logo"
S.view_settings.view_transform = "AgX"
S.view_settings.look = "AgX - Medium High Contrast"


def hexa(h):
    c = [int(h[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c) + (1,)


def material(nombre, base, metal, rug, rug_var=0.1, escala=6.0, relieve=0.05, estirar=(1, 1, 1), capa=0.0, mancha=None):
    m = bpy.data.materials.new(nombre)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    b = n["Principled BSDF"]
    b.inputs["Metallic"].default_value = metal
    b.inputs["Coat Weight"].default_value = capa
    b.inputs["Coat Roughness"].default_value = 0.18
    co = n.new("ShaderNodeTexCoord")
    mp = n.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = estirar
    l.new(co.outputs["Object"], mp.inputs["Vector"])
    r = n.new("ShaderNodeTexNoise")
    r.inputs["Scale"].default_value = escala
    r.inputs["Detail"].default_value = 9
    r.inputs["Roughness"].default_value = 0.62
    l.new(mp.outputs["Vector"], r.inputs["Vector"])
    rr = n.new("ShaderNodeMapRange")
    rr.inputs["From Min"].default_value, rr.inputs["From Max"].default_value = 0.3, 0.7
    rr.inputs["To Min"].default_value, rr.inputs["To Max"].default_value = rug - rug_var, rug + rug_var
    l.new(r.outputs["Fac"], rr.inputs["Value"])
    l.new(rr.outputs["Result"], b.inputs["Roughness"])
    bu = n.new("ShaderNodeBump")
    bu.inputs["Strength"].default_value = relieve
    bu.inputs["Distance"].default_value = 0.02
    l.new(r.outputs["Fac"], bu.inputs["Height"])
    l.new(bu.outputs["Normal"], b.inputs["Normal"])
    mz = n.new("ShaderNodeMix")
    mz.data_type = "RGBA"
    mz.inputs["A"].default_value = hexa(base)
    mz.inputs["B"].default_value = hexa(mancha or base)
    g = n.new("ShaderNodeTexNoise")
    g.inputs["Scale"].default_value = escala * 0.35
    g.inputs["Detail"].default_value = 6
    l.new(mp.outputs["Vector"], g.inputs["Vector"])
    gr = n.new("ShaderNodeMapRange")
    gr.inputs["From Min"].default_value, gr.inputs["From Max"].default_value = 0.42, 0.68
    l.new(g.outputs["Fac"], gr.inputs["Value"])
    l.new(gr.outputs["Result"], mz.inputs["Factor"])
    l.new(mz.outputs["Result"], b.inputs["Base Color"])
    return m


PINTURA = material("pintura", "#235472", 0, 0.46, 0.07, 3.0, 0.16, (8, 0.4, 8), capa=0.25, mancha="#1f4d6a")
LATON = material("laton", "#e0ad55", 1, 0.23, 0.07, 4.0, 0.03, mancha="#c08a38")
OSCURO = material("clavo", "#8a6026", 1, 0.34, 0.1, 9.0, 0.06, mancha="#5a3c16")


def poner(obj, mat, suave=True):
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    if suave:
        for p in obj.data.polygons:
            p.use_smooth = True
    return obj


def bisel(obj, w, seg=4):
    m = obj.modifiers.new("b", "BEVEL")
    m.width, m.segments, m.limit_method = w, seg, "ANGLE"
    obj.modifiers.new("n", "WEIGHTED_NORMAL")
    return obj


def caja(x0, x1, y0, y1, z0, z1, mat, b=0.02):
    bpy.ops.mesh.primitive_cube_add(size=1, location=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))
    o = bpy.context.object
    o.scale = (x1 - x0, y1 - y0, z1 - z0)
    bpy.ops.object.transform_apply(location=False, scale=True)
    bisel(o, b)
    return poner(o, mat)


def moldura(x0, x1, y0, y1, perfil, mat):
    """Marco cerrado: barre un perfil (desplazamiento hacia adentro, altura) por el rectángulo con ingletes."""
    v, f = [], []
    n = len(perfil)
    for d, z in perfil:
        v += [(x0 + d, y0 + d, z), (x1 - d, y0 + d, z), (x1 - d, y1 - d, z), (x0 + d, y1 - d, z)]
    for i in range(n - 1):
        for k in range(4):
            a, b = i * 4 + k, i * 4 + (k + 1) % 4
            f.append((a, b, b + 4, a + 4))
    f.append(tuple((n - 1) * 4 + k for k in range(4)))
    me = bpy.data.meshes.new("moldura")
    me.from_pydata(v, [], f)
    o = bpy.data.objects.new("moldura", me)
    S.collection.objects.link(o)
    bisel(o, 0.018, 3)
    return poner(o, mat)


def panel(x0, x1, y0, y1):
    moldura(
        x0, x1, y0, y1,
        [(0.0, 0.0), (0.03, 0.07), (0.10, 0.095), (0.16, 0.06), (0.20, -0.10), (0.27, -0.13), (0.52, -0.13), (0.86, 0.02), (0.90, 0.045)],
        PINTURA,
    )


def aldaba(cx, cy, z, k):
    """La aldaba del logo: placa con arco y tres clavos, bisagra y argolla con la punta de globo de diálogo."""
    piezas = []
    # Placa: rectángulo con arco arriba.
    w, h = 0.66, 0.92
    pts = [(-w, -h), (w, -h), (w, h * 0.30)]
    pts += [(w * math.cos(a), h * 0.30 + w * 1.0 * math.sin(a)) for a in [math.pi * i / 28 for i in range(1, 28)]]
    pts += [(-w, h * 0.30)]
    me = bpy.data.meshes.new("placa")
    n = len(pts)
    v = [(x, y, 0) for x, y in pts] + [(x, y, 0.16) for x, y in pts]
    f = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, (i + 1) % n + n, i + n) for i in range(n)]
    me.from_pydata(v, [], f)
    placa = bpy.data.objects.new("placa", me)
    S.collection.objects.link(placa)
    bisel(placa, 0.05, 6)
    piezas.append(poner(placa, LATON))
    # Filete interior de la placa.
    e = 0.80
    cu = bpy.data.curves.new("filete", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth, cu.bevel_resolution = 0.018, 4
    sp = cu.splines.new("POLY")
    interior = [(x * e, y * (e + 0.05)) for x, y in pts]
    sp.points.add(len(interior) - 1)
    for i, (x, y) in enumerate(interior):
        sp.points[i].co = (x, y, 0.162, 1)
    sp.use_cyclic_u = True
    fil = bpy.data.objects.new("filete", cu)
    S.collection.objects.link(fil)
    fil.data.materials.append(LATON)
    piezas.append(fil)
    for x, y in [(0, h * 0.56), (-w * 0.52, -h * 0.60), (w * 0.52, -h * 0.60)]:
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.095, location=(x, y, 0.165), segments=40, ring_count=20)
        o = bpy.context.object
        o.scale = (1, 1, 0.55)
        piezas.append(poner(o, OSCURO))
    # Bisagra.
    bpy.ops.mesh.primitive_cylinder_add(radius=0.20, depth=0.52, location=(0, -h - 0.06, 0.24), rotation=(0, math.pi / 2, 0), vertices=64)
    piezas.append(poner(bisel(bpy.context.object, 0.04, 5), LATON))
    for x in (-0.36, 0.36):
        bpy.ops.mesh.primitive_cylinder_add(radius=0.235, depth=0.16, location=(x, -h - 0.06, 0.24), rotation=(0, math.pi / 2, 0), vertices=64)
        piezas.append(poner(bisel(bpy.context.object, 0.035, 5), LATON))
    # Argolla con la punta, en una sola pieza (remallado para fundir la unión).
    R, r = 1.22, 0.23
    ESC_CONO = (1, 0.30, 1)
    yc = -h - 0.06 - R
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, location=(0, yc, 0.30), major_segments=160, minor_segments=48)
    aro = bpy.context.object
    a = math.radians(223)
    base = Vector((math.cos(a) * R * 0.99, yc + math.sin(a) * R * 0.99, 0.30))
    punta = Vector((-1.62, yc - 1.60, 0.30))
    eje = punta - base
    bpy.ops.mesh.primitive_cone_add(radius1=0.66, radius2=0.03, depth=eje.length, location=(base + punta) / 2, vertices=64)
    cono = bpy.context.object
    cono.rotation_mode = "QUATERNION"
    cono.rotation_quaternion = eje.to_track_quat("Z", "Y")
    cono.scale = ESC_CONO
    cono.rotation_quaternion = eje.to_track_quat("Z", "Y")
    bpy.context.view_layer.update()
    for o in (aro, cono):
        o.select_set(False)
    aro.select_set(True)
    cono.select_set(True)
    bpy.context.view_layer.objects.active = aro
    bpy.ops.object.join()
    rm = aro.modifiers.new("r", "REMESH")
    rm.mode, rm.voxel_size, rm.use_smooth_shade = "VOXEL", 0.022, True
    sm = aro.modifiers.new("s", "SMOOTH")
    sm.iterations, sm.factor = 12, 0.6
    aro.data.materials.clear()
    aro.data.materials.append(LATON)
    piezas.append(aro)
    # Botón donde golpea.
    if escena_id == "puerta":
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.30, location=(0, yc - R, 0.02), segments=48, ring_count=24)
        o = bpy.context.object
        o.scale = (1, 1, 0.42)
        piezas.append(poner(o, LATON))
    vacio = bpy.data.objects.new("aldaba", None)
    S.collection.objects.link(vacio)
    for p in piezas:
        p.parent = vacio
    vacio.location, vacio.scale = (cx, cy, z), (k, k, k)
    return vacio


def luz(loc, mira, energia, tam, color):
    d = bpy.data.lights.new("l", "AREA")
    d.energy, d.size, d.color = energia, tam, color
    o = bpy.data.objects.new("l", d)
    o.location = loc
    o.rotation_euler = (Vector(mira) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    S.collection.objects.link(o)


def camara(loc, mira, lente, foco=None):
    d = bpy.data.cameras.new("c")
    d.lens = lente
    if foco:
        d.dof.use_dof, d.dof.focus_distance, d.dof.aperture_fstop = True, foco, 1.6
    o = bpy.data.objects.new("c", d)
    # Orientación con el "arriba" de la puerta (eje Y), sin giro de lado.
    f = (Vector(mira) - Vector(loc)).normalized()
    der = f.cross(Vector((0, 1, 0))).normalized()
    arr = der.cross(f)
    o.matrix_world = Matrix(((der.x, arr.x, -f.x, loc[0]), (der.y, arr.y, -f.y, loc[1]), (der.z, arr.z, -f.z, loc[2]), (0, 0, 0, 1)))
    S.collection.objects.link(o)
    S.camera = o


mundo = bpy.data.worlds.new("m")
S.world = mundo
mundo.use_nodes = True
nt = mundo.node_tree
fondo = nt.nodes["Background"]
# Cielo en degradado para que el latón tenga qué reflejar.
tc = nt.nodes.new("ShaderNodeTexCoord")
sx = nt.nodes.new("ShaderNodeSeparateXYZ")
rampa = nt.nodes.new("ShaderNodeValToRGB")
nt.links.new(tc.outputs["Generated"], sx.inputs["Vector"])
nt.links.new(sx.outputs["Y"], rampa.inputs["Fac"])
e = rampa.color_ramp.elements
e[0].position, e[0].color = 0.0, (0.02, 0.018, 0.016, 1)
e[1].position, e[1].color = 0.75, (0.75, 0.82, 0.92, 1)
m = rampa.color_ramp.elements.new(0.35)
m.color = (0.10, 0.09, 0.085, 1)
nt.links.new(rampa.outputs["Color"], fondo.inputs["Color"])
# El latón refleja un entorno más claro que el que ilumina la madera.
lp = nt.nodes.new("ShaderNodeLightPath")
fz = nt.nodes.new("ShaderNodeMapRange")
nt.links.new(lp.outputs["Is Glossy Ray"], fz.inputs["Value"])
nt.links.new(fz.outputs["Result"], fondo.inputs["Strength"])

if escena_id == "puerta":
    fz.inputs["To Min"].default_value, fz.inputs["To Max"].default_value = 0.30, 0.95
    caja(-14, 14, -9, 9, -0.6, 0.0, PINTURA, 0.01)
    panel(-9.6, 0.15, 3.05, 8.5)
    panel(-9.6, 0.15, -8.5, 1.8)
    panel(5.35, 13.5, 3.05, 8.5)
    panel(5.35, 13.5, -8.5, 1.8)
    aldaba(2.75, 1.02, 0.0, 0.98)
    luz((-7.5, 8.5, 9), (2.2, 0, 0), 2100, 2.6, (1.0, 0.86, 0.68))
    luz((10, 3, 7), (2.6, 0, 0), 260, 5, (0.62, 0.78, 1.0))
    luz((2.5, -9, 5), (2.6, -1.5, 0), 120, 4, (1.0, 0.75, 0.5))
    camara((-0.2, -0.9, 13.2), (-0.75, -0.15, 0), 42, 13.0)
else:
    fz.inputs["To Min"].default_value, fz.inputs["To Max"].default_value = 1.4, 3.6
    aldaba(0.16, 1.60, 0.0, 1.0)
    luz((-6, 7, 8), (0, 0, 0), 1500, 3, (1.0, 0.9, 0.76))
    luz((7, 2, 6), (0, 0, 0), 500, 4, (0.8, 0.88, 1.0))
    camara((0, 0, 16), (0, 0, 0), 112)

S.render.filepath = salida
S.render.image_settings.file_format = "PNG"
bpy.ops.render.render(write_still=True)
