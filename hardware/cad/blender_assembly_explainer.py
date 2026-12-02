"""
Kinetra — GeoTrick v2 : vidéo explicative du montage (Blender 5.x, EEVEE).

Usage (2 temps) :
    # 1. Rendu 3D des images (reprend là où il s'est arrêté si on le relance)
    /snap/bin/blender --background --python hardware/cad/blender_assembly_explainer.py -- <frames_dir>
    # 2. Textes, étiquettes et encodage MP4 (Python système + Pillow + ffmpeg)
    python3 hardware/cad/explainer_overlay.py <frames_dir> hardware/cad/v2/geotrick_montage_explique_v2.mp4

Options après `--` : --preview (quelques images seulement), --samples N.

Les 4 pièces imprimées sont les STL exacts de hardware/cad/v2/. L'électronique est modélisée
à ses dimensions réelles, aux positions de GeoTrickProtoV2Params (build_geotrick_cad_v2.py) :
si la CAO change, mettre à jour les constantes de la section « Géométrie » ci-dessous.

Le script écrit <frames_dir>/timeline.json : pour chaque image de la vidéo, l'étape, la phase,
l'image 3D à utiliser et la position à l'écran des points à étiqueter. explainer_overlay.py
s'en sert pour dessiner les titres et les étiquettes (le texte n'est pas rendu dans Blender).
"""

import json
import math
import os
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Euler, Matrix, Vector

CAD_DIR = os.path.dirname(os.path.abspath(__file__))
V2_DIR = os.path.join(CAD_DIR, "v2")

ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
FRAMES_DIR = next((a for a in ARGS if not a.startswith("--") and not a.isdigit()), "/tmp/geotrick_explainer_frames")
PREVIEW = "--preview" in ARGS
SAMPLES = int(ARGS[ARGS.index("--samples") + 1]) if "--samples" in ARGS else 24

FPS = 24
W, H = 1280, 720
MM = 0.001

# ----------------------------------------------------------------------------- Géométrie (mm)
# Repère « boîtier » : Z = 0 sous la coque inférieure, +X = côté flèche ▲ FACE (vers la cible).
MOUNT_H = 7.4            # hauteur de l'embase au-dessus du grip (le boîtier se pose à Z = 7,4)
Z_LIPO = 2.0             # fond du berceau batterie
Z_XIAO = 7.0             # dessous de la carte XIAO
XIAO_CX = -6.2
SW_CX, SW_Z0 = 17.5, 7.2
POGO_CX = -1.2
SCREW_Y = 15.5


# ----------------------------------------------------------------------------- outils scène
def v_mm(x, y, z):
    return Vector((x * MM, y * MM, z * MM))


def material(name, rgb, rough=0.4, metal=0.0, coat=0.0, emit=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if "Coat Weight" in b.inputs:
        b.inputs["Coat Weight"].default_value = coat
    if emit:
        b.inputs["Emission Color"].default_value = (*rgb, 1.0)
        b.inputs["Emission Strength"].default_value = emit
    return m


class Group:
    """Pièce animable : un Empty (origine = centre de la pièce, en position montée) + ses maillages."""

    def __init__(self, name, home_mm, parent=None):
        self.name = name
        self.home = Vector(home_mm)
        self.empty = bpy.data.objects.new(name, None)
        bpy.context.scene.collection.objects.link(self.empty)
        if parent is not None:
            self.empty.parent = parent
        self.empty.location = self.home * MM
        self.meshes = []
        self.mats = {}

    def mat(self, key, *a, **k):
        if key not in self.mats:
            self.mats[key] = material(f"{self.name}_{key}", *a, **k)
        return self.mats[key]

    def _own(self, obj, mat):
        obj.data.materials.clear()
        obj.data.materials.append(mat)
        obj.parent = self.empty
        self.meshes.append(obj)
        return obj

    def box(self, c, s, mat):
        """c = centre (mm, repère boîtier), s = dimensions (mm)."""
        bpy.ops.mesh.primitive_cube_add(size=1.0)
        o = bpy.context.active_object
        o.scale = Vector(s) * MM
        o.location = (Vector(c) - self.home) * MM
        return self._own(o, mat)

    def cyl(self, c, r, h, mat, axis="Z", verts=32):
        """c = centre (mm), cylindre de rayon r et hauteur h le long de l'axe donné."""
        bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r * MM, depth=h * MM)
        o = bpy.context.active_object
        if axis == "X":
            o.rotation_euler = (0, math.radians(90), 0)
        elif axis == "Y":
            o.rotation_euler = (math.radians(90), 0, 0)
        o.location = (Vector(c) - self.home) * MM
        return self._own(o, mat)

    def prism(self, pts_xy, z0, h, mat):
        """Prisme vertical à base polygonale (mm, repère boîtier)."""
        me = bpy.data.meshes.new(f"{self.name}_prism")
        n = len(pts_xy)
        verts = [((x - self.home.x) * MM, (y - self.home.y) * MM, (z - self.home.z) * MM)
                 for z in (z0, z0 + h) for (x, y) in pts_xy]
        faces = [list(range(n))[::-1], list(range(n, 2 * n))]
        faces += [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
        me.from_pydata(verts, [], faces)
        o = bpy.data.objects.new(f"{self.name}_prism", me)
        bpy.context.scene.collection.objects.link(o)
        return self._own(o, mat)

    def torus(self, c, R, r, mat):
        bpy.ops.mesh.primitive_torus_add(major_radius=R * MM, minor_radius=r * MM, major_segments=48, minor_segments=12)
        o = bpy.context.active_object
        o.location = (Vector(c) - self.home) * MM
        return self._own(o, mat)

    def stl(self, filename, mat):
        bpy.ops.wm.stl_import(filepath=os.path.join(V2_DIR, filename))
        o = bpy.context.active_object
        o.scale = (MM, MM, MM)
        o.location = -self.home * MM
        for poly in o.data.polygons:
            poly.use_smooth = False
        return self._own(o, mat)

    def wire(self, pts_mm, mat, radius=0.45, closed=False, kind="BEZIER"):
        cu = bpy.data.curves.new(f"{self.name}_wire", "CURVE")
        cu.dimensions = "3D"
        cu.bevel_depth = radius * MM
        cu.bevel_resolution = 4
        cu.resolution_u = 16
        if kind == "BEZIER":
            sp = cu.splines.new("BEZIER")
            sp.bezier_points.add(len(pts_mm) - 1)
            for bp, p in zip(sp.bezier_points, pts_mm):
                bp.co = (Vector(p) - self.home) * MM
                bp.handle_left_type = bp.handle_right_type = "AUTO"
        else:
            sp = cu.splines.new("NURBS")
            sp.points.add(len(pts_mm) - 1)
            for pt, p in zip(sp.points, pts_mm):
                q = (Vector(p) - self.home) * MM
                pt.co = (q.x, q.y, q.z, 1.0)
            sp.order_u = 4
            sp.use_endpoint_u = not closed
        sp.use_cyclic_u = closed
        o = bpy.data.objects.new(f"{self.name}_wire", cu)
        bpy.context.scene.collection.objects.link(o)
        return self._own(o, mat)

    def local_point(self, p_mm):
        """Point du repère boîtier (pièce en position montée) -> coordonnées locales de l'Empty."""
        return (Vector(p_mm) - self.home) * MM


# ----------------------------------------------------------------------------- construction
def build_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    # EEVEE : ~8 s par image sur ce PC (iGPU Intel) contre ~15 s en Cycles CPU, rendu équivalent ici.
    sc.render.engine = "BLENDER_EEVEE"
    sc.eevee.taa_render_samples = SAMPLES
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.render.fps = FPS
    sc.render.image_settings.file_format = "PNG"
    try:
        sc.view_settings.view_transform = "AgX"
    except Exception:
        pass
    sc.view_settings.exposure = -0.45

    world = bpy.data.worlds.new("Studio")
    sc.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.035, 0.045, 0.07, 1.0)
    bg.inputs["Strength"].default_value = 0.35

    for name, loc, rot, energy, size in [
        ("Key", (0.20, -0.22, 0.30), (40, 10, 40), 4.2, 0.25),
        ("Fill", (-0.26, 0.16, 0.18), (55, -10, -130), 1.5, 0.30),
        ("Rim", (-0.05, 0.28, 0.22), (-50, 0, 180), 2.2, 0.20),
        ("Under", (0.0, -0.10, -0.25), (200, 0, 0), 0.9, 0.30),
    ]:
        ld = bpy.data.lights.new(name, "AREA")
        ld.energy, ld.size = energy, size
        lo = bpy.data.objects.new(name, ld)
        sc.collection.objects.link(lo)
        lo.location, lo.rotation_euler = loc, tuple(math.radians(a) for a in rot)

    G = {}
    # Racine du boîtier : tout le capteur bouge avec elle à la fin (pose sur l'embase).
    pod_root = bpy.data.objects.new("PodRoot", None)
    sc.collection.objects.link(pod_root)
    G["_pod_root"] = pod_root

    # --- Grip (repère monde : Z = 0 au sommet du grip)
    g = Group("grip", (0, 0, -40))
    rubber = g.mat("rubber", (0.02, 0.022, 0.026), rough=0.85)
    g.cyl((0, 0, -40), 13.8, 80, rubber, verts=64)
    for z in range(-75, -6, 6):
        g.torus((0, 0, z), 13.8, 0.35, g.mat("rib", (0.05, 0.05, 0.06), rough=0.8))
    g.cyl((0, 0, 0.02), 1.6, 0.1, g.mat("hole", (0.0, 0.0, 0.0), rough=1.0), verts=24)
    G["grip"] = g

    # --- Embase (bleu) + contacts magnétiques femelles collés dedans
    m = Group("mount", (0, 0, 0))
    m.stl("geotrick_butt_cap_mount_v2.stl", m.mat("pa12", (0.05, 0.28, 0.85), rough=0.55))
    m.box((POGO_CX, 0, 2.6), (16.0, 5.4, 2.4), m.mat("pogo", (0.03, 0.03, 0.035), rough=0.5))
    gold = m.mat("gold", (1.0, 0.72, 0.25), rough=0.25, metal=1.0)
    for i in range(5):
        m.cyl((POGO_CX - 5.08 + 2.54 * i, 0, 3.82), 0.75, 0.06, gold, verts=20)
    G["mount"] = m

    # --- Rondelle double-face sous l'embase
    r = Group("vhb_ring", (0, 0, 0.2))
    foam = r.mat("foam", (0.86, 0.86, 0.82), rough=0.9)
    r.cyl((0, 0, 0.2), 12.5, 0.4, foam, verts=64)
    G["vhb_ring"] = r

    # --- Boîtier : pièces imprimées
    b = Group("base", (0, 0, 0), pod_root)
    b.stl("geotrick_pod_base_v2.stl", b.mat("pa12", (0.11, 0.12, 0.14), rough=0.6))
    G["base"] = b

    p = Group("plate", (0, 0, 6.25), pod_root)
    p.stl("geotrick_lipo_shield_plate_v2.stl", p.mat("pa12", (0.92, 0.92, 0.95), rough=0.6))
    G["plate"] = p

    lid = Group("lid", (0, 0, 13.0), pod_root)
    lid.stl("geotrick_pod_lid_v2.stl", lid.mat("pa12", (0.02, 0.55, 0.50), rough=0.5))
    # flèche ▲ FACE en relief, peinte en jaune pour la vidéo (rib + triangle de la CAO)
    yellow = lid.mat("arrow", (1.0, 0.75, 0.05), rough=0.4)
    lid.box((7.0, 0, 16.95), (8.5, 1.8, 0.12), yellow)
    lid.prism([(13.7, -3.2), (20.1, 0.0), (13.7, 3.2)], 16.9, 0.12, yellow)
    G["lid"] = lid

    # --- Double-face sous la batterie
    s = Group("vhb_strip", (-2.75, 0, 2.25), pod_root)
    s.box((-2.75, 0, 2.25), (28.0, 13.0, 0.5), s.mat("foam", (0.86, 0.86, 0.82), rough=0.9))
    G["vhb_strip"] = s

    # --- Batterie LiPo 85 mAh (poche argentée + carte de protection + 2 fils)
    li = Group("lipo", (0, 0, 3.75), pod_root)
    li.box((-2.75, 0, 3.75), (30.0, 15.0, 2.5), li.mat("pouch", (0.78, 0.79, 0.82), rough=0.3, metal=0.7))
    li.box((-2.75, 0, 5.02), (24.0, 11.0, 0.04), li.mat("label", (0.95, 0.75, 0.15), rough=0.6))
    li.box((14.0, 0, 3.75), (3.5, 13.0, 1.0), li.mat("kapton", (0.85, 0.5, 0.05), rough=0.4))
    red = li.mat("red", (0.85, 0.05, 0.04), rough=0.45)
    black = li.mat("black", (0.03, 0.03, 0.03), rough=0.45)
    li.wire([(15.7, 2.0, 3.8), (17.3, 2.0, 4.6), (17.6, 2.0, 6.4)], red)
    li.wire([(15.7, -2.0, 3.8), (17.3, -2.0, 4.6), (17.6, -2.0, 6.4)], black)
    G["lipo"] = li

    # --- Carte Seeed XIAO nRF52840 Sense
    x = Group("xiao", (XIAO_CX, 0, 7.6), pod_root)
    x0, x1 = XIAO_CX - 10.5, XIAO_CX + 10.5
    x.box((XIAO_CX, 0, 7.6), (21.0, 17.5, 1.2), x.mat("pcb", (0.03, 0.10, 0.30), rough=0.45, coat=0.3))
    steel = x.mat("steel", (0.8, 0.8, 0.82), rough=0.2, metal=1.0)
    x.box((x0 + 2.5, 0, 9.8), (7.4, 8.9, 3.2), steel)                     # USB-C (côté -X)
    x.box((XIAO_CX + 3.0, 0, 8.9), (10.0, 10.0, 1.4), steel)              # module nRF52840 blindé
    xg = x.mat("gold", (1.0, 0.72, 0.25), rough=0.25, metal=1.0)
    for i in range(7):
        xx = x0 + 1.6 + i * 2.54 + 1.0
        for yy in (-8.2, 8.2):
            x.box((xx, yy, 8.22), (1.4, 1.1, 0.05), xg)
            x.box((xx, yy, 6.98), (1.4, 1.1, 0.05), xg)
    x.box((XIAO_CX - 3.0, 0, 8.6), (3.0, 2.0, 1.0), x.mat("mic", (0.55, 0.57, 0.6), rough=0.4, metal=0.5))
    x.box((x0 + 7.4, -6.2, 8.4), (1.2, 1.0, 0.4), x.mat("led", (1.0, 0.45, 0.05), rough=0.2, emit=3.0))
    x.box((x0 + 7.4, 6.2, 8.5), (2.0, 1.6, 0.7), x.mat("btn", (0.85, 0.85, 0.85), rough=0.4))
    # pastilles batterie au dos (BAT+ / BAT-) + leur marquage rouge / noir
    x.box((XIAO_CX - 1.0, -2.2, 6.97), (2.0, 1.6, 0.06), xg)
    x.box((XIAO_CX - 1.0, 2.2, 6.97), (2.0, 1.6, 0.06), xg)
    G["xiao"] = x

    # --- Interrupteur ESP101 (curseur vers l'extérieur, broches vers l'intérieur)
    w = Group("switch", (SW_CX, 0, SW_Z0 + 2.4), pod_root)
    w.box((SW_CX, 0, SW_Z0 + 2.4), (4.6, 10.5, 4.8), w.mat("body", (0.08, 0.08, 0.09), rough=0.5))
    w.box((SW_CX + 0.2, 0, SW_Z0 + 4.85), (4.4, 10.2, 0.15), w.mat("frame", (0.75, 0.75, 0.78), rough=0.3, metal=1.0))
    w.box((SW_CX + 2.9, 1.4, SW_Z0 + 2.4), (1.6, 2.6, 2.0), w.mat("knob", (0.9, 0.9, 0.92), rough=0.4))
    pin = w.mat("pin", (0.8, 0.8, 0.82), rough=0.25, metal=1.0)
    for yy in (-2.5, 0.0, 2.5):
        w.box((SW_CX - 2.9, yy, SW_Z0 + 2.4), (1.6, 0.6, 0.8), pin)
    G["switch"] = w

    # --- Connecteur magnétique mâle 5 broches (dans le plot en D)
    pg = Group("pogo", (POGO_CX, 0, -1.3), pod_root)
    pg.box((POGO_CX, 0, -1.3), (16.0, 5.4, 4.2), pg.mat("body", (0.03, 0.03, 0.035), rough=0.5))
    pgold = pg.mat("gold", (1.0, 0.72, 0.25), rough=0.25, metal=1.0)
    for i in range(5):
        pg.cyl((POGO_CX - 5.08 + 2.54 * i, 0, -3.55), 0.6, 0.3, pgold, verts=20)
    G["pogo"] = pg

    # --- 2 vis M3 x 12
    sv = Group("screws", (0, 0, 8.0), pod_root)
    ss = sv.mat("steel", (0.78, 0.79, 0.82), rough=0.25, metal=1.0)
    hexm = sv.mat("hex", (0.05, 0.05, 0.06), rough=0.6)
    for yy in (-SCREW_Y, SCREW_Y):
        sv.cyl((0, yy, 7.6), 1.5, 12.0, ss, verts=24)
        sv.cyl((0, yy, 14.7), 2.75, 2.2, ss, verts=32)
        sv.cyl((0, yy, 15.75), 1.25, 0.2, hexm, verts=6)
        for k in range(12):
            sv.torus((0, yy, 2.4 + k * 0.9), 1.5, 0.12, ss)
    G["screws"] = sv

    # --- Élastique de sécurité (ergots du boîtier <-> ergots de l'embase), en repère monde
    el = Group("band", (0, 0, 7.0))
    band = el.mat("band", (0.95, 0.35, 0.05), rough=0.5)
    for side in (-1, 1):
        y_ear, y_lug = side * 24.6, side * 16.3
        el.wire(
            [(-3.9, y_ear, 13.0), (0, y_ear + side * 0.9, 13.4), (3.9, y_ear, 13.0),
             (3.9, y_lug, 1.0), (0, y_lug + side * 0.2, 0.7), (-3.9, y_lug, 1.0)],
            band, radius=0.7, closed=True, kind="NURBS",
        )
    G["band"] = el

    # --- Fils de l'étape soudure (construits plus tard, selon la disposition de l'étape)
    return G


# ----------------------------------------------------------------------------- scénario
HOME = (0, 0, 0)


def cam(target, az, el, dist, lens=50):
    return {"target": target, "az": az, "el": el, "dist": dist, "lens": lens}


PRINTED = ["mount", "base", "plate", "lid"]
ELEC = ["lipo", "xiao", "switch", "pogo", "screws", "vhb_strip"]
ALL = ["grip", "mount", "vhb_ring", "base", "plate", "lid", "vhb_strip", "lipo", "xiao", "switch", "pogo", "screws", "band", "wires"]

ASSEMBLED = {k: {"off": (0, 0, 0), "rot": (0, 0, 0), "vis": True} for k in ALL}
ASSEMBLED["wires"] = {"vis": False}

# Disposition de l'étape « soudures » (repère boîtier, mm) : batterie à gauche, interrupteur
# au milieu, carte retournée à droite (on voit ses pastilles BAT+ / BAT-).
WIRING = {
    "lipo": {"at": (-38, -4, 3.75), "rot": (0, 0, 0)},
    "switch": {"at": (-4, 20, 4.0), "rot": (0, 0, 180)},
    "xiao": {"at": (30, -2, 4.0), "rot": (180, 0, 0)},
}

STEPS = [
    {
        "key": "intro", "badge": None,
        "title": "Capteur GeoTrick — montage du prototype v2",
        "body": ["Un boîtier rond de 45 mm qui se clipse en bout de grip et mesure ton swing."],
        "motion": 0.1, "hold": 5.5, "orbit": 300,
        "state": {**ASSEMBLED, "pod_root": {"at": (0, 0, MOUNT_H)}},
        "cam": cam((0, 0, 6), 30, 22, 175),
        "callouts": [],
    },
    {
        "key": "printed", "badge": "Les pièces",
        "title": "4 pièces imprimées en 3D (nylon PA12)",
        "body": ["Couleurs choisies pour la vidéo : en vrai, nylon gris ou noir."],
        "motion": 2.0, "hold": 7.5,
        "state": {
            **{k: {"vis": False} for k in ALL},
            "pod_root": {"at": (0, 0, 0)},
            "mount": {"vis": True, "at": (-72, 6, 0), "rot": (0, 0, 0)},
            "base": {"vis": True, "at": (-20, 0, 3.4), "rot": (0, 0, 0)},
            "plate": {"vis": True, "at": (24, 8, 0.5), "rot": (0, 0, 0)},
            "lid": {"vis": True, "at": (72, 2, 3.0), "rot": (0, 0, 0)},
        },
        "cam": cam((0, 3, 4), 0, 42, 275),
        "callouts": [
            ("Embase", "se colle sur le grip", "mount", (0, -14, 7.4), (-40, 150)),
            ("Coque inférieure", "reçoit l'électronique", "base", (0, -22.5, 6), (-30, 150)),
            ("Plaque isolante 1 mm", "protège la batterie", "plate", (0, -8.3, 6.8), (0, 150)),
            ("Couvercle", "ferme le boîtier", "lid", (0, -22.5, 13), (40, 150)),
        ],
    },
    {
        "key": "elec", "badge": "Les pièces",
        "title": "Électronique et petites fournitures",
        "body": ["Tout se trouve en électronique ou en magasin de bricolage (voir ASSEMBLY_GUIDE.md)."],
        "motion": 2.0, "hold": 9.0,
        "state": {
            **{k: {"vis": False} for k in ALL},
            "pod_root": {"at": (0, 0, 0)},
            "xiao": {"vis": True, "at": (-62, 12, 1), "rot": (0, 0, 0)},
            "lipo": {"vis": True, "at": (-18, 14, 1.5), "rot": (0, 0, 0)},
            "switch": {"vis": True, "at": (22, 14, 2.4), "rot": (0, 0, 0)},
            "pogo": {"vis": True, "at": (58, 14, 2.1), "rot": (0, 0, 0)},
            "screws": {"vis": True, "at": (-40, -32, 1.5), "rot": (90, 0, 90)},
            "vhb_strip": {"vis": True, "at": (16, -32, 0.25), "rot": (0, 0, 0)},
        },
        "cam": cam((-2, -6, 2), 0, 52, 245),
        "callouts": [
            ("Carte XIAO nRF52840 Sense", "le cerveau : capteurs + Bluetooth", "xiao", (XIAO_CX, -8.7, 8.2), (0, 110)),
            ("Batterie LiPo 85 mAh", "3,7 V, 30 x 15 mm", "lipo", (-2.75, 7.5, 5.0), (0, -150)),
            ("Interrupteur ESP101", "marche / arrêt", "switch", (SW_CX, -5.2, SW_Z0 + 4.8), (10, 110)),
            ("Connecteur magnétique 5 broches", "reconnaît le club", "pogo", (POGO_CX, 2.7, 0.8), (40, -80)),
            ("2 vis M3 x 12 mm", "Leroy Merlin", "screws", (0, -SCREW_Y, 14.7), (-60, 110)),
            ("Double-face 3M", "cale la batterie", "vhb_strip", (-2.75, -6.5, 2.5), (40, 110)),
        ],
    },
    {
        "key": "solder", "badge": "Étape 1 / 9",
        "title": "Souder la batterie et l'interrupteur",
        "body": ["Carte vue de dessous. D'abord brancher la carte seule en USB et installer le programme (charge 50 mA)."],
        "warn": "Un fil à la fois, et ne jamais inverser + et − : cela détruit la carte.",
        "motion": 2.0, "hold": 11.0,
        "state": {
            **{k: {"vis": False} for k in ALL},
            "pod_root": {"at": (0, 0, 0)},
            "lipo": {"vis": True, **WIRING["lipo"]},
            "switch": {"vis": True, **WIRING["switch"]},
            "xiao": {"vis": True, **WIRING["xiao"]},
            "wires": {"vis": True},
        },
        "cam": cam((-4, 4, 4), 0, 58, 180),
        "callouts": [
            ("Fil noir (−)", "directement sur BAT−", "xiao", (XIAO_CX - 1.0, 2.2, 6.97), (110, 90)),
            ("BAT+", "reçoit le fil venant de ON", "xiao", (XIAO_CX - 1.0, -2.2, 6.97), (120, -90)),
            ("Fil rouge (+)", "sur la broche du milieu (COM)", "switch", (SW_CX - 3.7, 0.0, SW_Z0 + 2.4), (-230, 10)),
            ("Broche OFF", "rien dessus, gaine isolante", "switch", (SW_CX - 3.7, 2.5, SW_Z0 + 2.4), (170, -40)),
            ("Batterie", "", "lipo", (-2.75, -7.5, 5.0), (-40, 110)),
        ],
    },
    {
        "key": "pogo_in", "badge": "Étape 2 / 9",
        "title": "Connecteur magnétique dans le plot en D",
        "body": ["Vue de dessous. Ses 5 fils passent dans le canal, sous la batterie, vers la carte.",
                 "Pour un premier essai sur un seul club, cette étape peut attendre."],
        "motion": 2.6, "hold": 8.0,
        "state": {
            **{k: {"vis": False} for k in ALL},
            "pod_root": {"at": (0, 0, 0)},
            "base": {"vis": True, "off": (0, 0, 0), "rot": (0, 0, 0)},
            "pogo": {"vis": True, "off": (0, 0, 0), "rot": (0, 0, 0), "from": {"off": (0, 0, -30)}},
        },
        "cam": cam((0, 0, -1), 25, -50, 135),
        "callouts": [
            ("Plot en D", "un seul sens possible", "base", (8.6, 0.0, -1.5), (120, -60)),
            ("Connecteur mâle", "contacts vers le bas", "pogo", (POGO_CX - 5.08, 0, -3.6), (-150, 60)),
        ],
    },
    {
        "key": "lipo_in", "badge": "Étape 3 / 9",
        "title": "Batterie au fond du boîtier",
        "body": ["Un morceau de double-face au fond du berceau, puis la batterie à plat.",
                 "Fils côté flèche ▲ (vers l'encoche de la plaque)."],
        "motion": 3.0, "hold": 7.0,
        "state": {
            "base": {"vis": True},
            "pogo": {"vis": True},
            "vhb_strip": {"vis": True, "off": (0, 0, 0), "rot": (0, 0, 0), "from": {"off": (0, 0, 30)}},
            "lipo": {"vis": True, "off": (0, 0, 0), "rot": (0, 0, 0), "from": {"off": (0, 0, 55)}, "delay": 0.35},
        },
        "cam": cam((0, 0, 4), 20, 52, 150),
        "callouts": [
            ("Batterie LiPo", "à plat, collée", "lipo", (-8, -7.5, 5.0), (-150, 90)),
            ("Fils + et −", "côté flèche ▲", "lipo", (17.5, 0, 6.0), (120, -60)),
        ],
    },
    {
        "key": "plate_in", "badge": "Étape 4 / 9",
        "title": "Plaque isolante de 1 mm",
        "body": ["Elle sépare la batterie des soudures sous la carte : une soudure ne peut pas percer la batterie.",
                 "L'encoche laisse remonter les 2 fils."],
        "motion": 2.4, "hold": 7.0,
        "state": {
            "plate": {"vis": True, "off": (0, 0, 0), "rot": (0, 0, 0), "from": {"off": (0, 0, 45)}},
        },
        "cam": cam((0, 0, 5), 20, 52, 150),
        "callouts": [
            ("Plaque isolante", "1 mm", "plate", (-6, -8.3, 6.75), (-140, 90)),
            ("Encoche", "passage des fils", "plate", (16.25, 0, 6.75), (130, -70)),
        ],
    },
    {
        "key": "xiao_in", "badge": "Étape 5 / 9",
        "title": "Carte XIAO sur ses 4 colonnettes",
        "body": ["Composants vers le haut, prise USB-C face au tunnel arrière (côté opposé à la flèche)."],
        "motion": 2.6, "hold": 7.0,
        "state": {
            "xiao": {"vis": True, "off": (0, 0, 0), "rot": (0, 0, 0), "from": {"off": (0, 0, 45)}},
        },
        "cam": cam((-4, 0, 7), 315, 40, 150),
        "callouts": [
            ("Prise USB-C", "face au tunnel : recharge boîtier fermé", "xiao", (XIAO_CX - 13.5, 0, 9.8), (-150, -40)),
            ("Carte XIAO", "composants vers le haut", "xiao", (XIAO_CX + 3, -5, 9.6), (60, 120)),
        ],
    },
    {
        "key": "switch_in", "badge": "Étape 6 / 9",
        "title": "Interrupteur dans son logement",
        "body": ["Côté flèche ▲. Le curseur dépasse par la fenêtre, en retrait : il ne s'actionne pas par accident.",
                 "Une pointe de colle chaude le maintient."],
        "motion": 2.4, "hold": 7.5,
        "state": {
            "switch": {"vis": True, "off": (0, 0, 0), "rot": (0, 0, 0), "from": {"off": (0, 0, 40)}},
        },
        "cam": cam((12, 0, 8), 60, 28, 140),
        "callouts": [
            ("Interrupteur", "marche / arrêt", "switch", (SW_CX, -5.2, SW_Z0 + 4.8), (-60, -130)),
            ("Fenêtre", "accès au curseur", "base", (22.4, 0, 9.0), (110, 70)),
        ],
    },
    {
        "key": "lid_in", "badge": "Étape 7 / 9",
        "title": "Couvercle : flèche ▲ au-dessus de l'interrupteur",
        "body": ["La lèvre de la coque s'emboîte dans la rainure du couvercle (jeu de 0,4 mm).",
                 "3 petits trous : micro, voyant de charge, bouton reset."],
        "motion": 2.6, "hold": 8.0,
        "state": {
            "lid": {"vis": True, "off": (0, 0, 0), "rot": (0, 0, 0), "from": {"off": (0, 0, 40)}},
        },
        "cam": cam((0, 0, 9), 20, 45, 155),
        "callouts": [
            ("Flèche ▲ FACE", "pointe vers la cible", "lid", (17.0, 0, 16.6), (110, -80)),
            ("Trou micro", "", "lid", (XIAO_CX + 3.5, 0, 16.0), (-40, -130)),
            ("Voyant + reset", "", "lid", (XIAO_CX - 6.5, -3.5, 16.0), (-170, 40)),
        ],
    },
    {
        "key": "screws_in", "badge": "Étape 8 / 9",
        "title": "2 vis M3 x 12 mm",
        "body": ["Elles se vissent directement dans le plastique (trous de 2,7 mm).",
                 "Serrer doucement, sans forcer en fin de course."],
        "motion": 2.6, "hold": 6.5,
        "state": {
            "screws": {"vis": True, "off": (0, 0, 0), "rot": (0, 0, 0), "from": {"off": (0, 0, 22), "rot": (0, 0, -720)}},
        },
        "cam": cam((0, 0, 9), 20, 45, 155),
        "callouts": [
            ("Vis M3", "", "screws", (0, SCREW_Y, 15.8), (100, -80)),
            ("Vis M3", "", "screws", (0, -SCREW_Y, 15.8), (-120, 60)),
        ],
    },
    {
        "key": "mount_on", "badge": "Étape 9 / 9",
        "title": "Embase collée en bout de grip",
        "body": ["Dégraisser le grip à l'alcool, rondelle de double-face sous l'embase, pion dans le trou du grip.",
                 "Flèche de l'embase vers la cible, puis presser 30 s."],
        "motion": 3.2, "hold": 8.5,
        "state": {
            "pod_root": {"at": (0, 0, 60)},
            "grip": {"vis": True, "off": (0, 0, 0)},
            "mount": {"vis": True, "off": (0, 0, 0), "rot": (0, 0, 0), "from": {"off": (0, 0, 32)}, "delay": 0.25},
            "vhb_ring": {"vis": True, "off": (0, 0, 0), "from": {"off": (0, 0, 18)}},
        },
        "cam": cam((0, 0, 0), 25, 22, 190),
        "callouts": [
            ("Rondelle double-face", "Ø 25 mm", "vhb_ring", (0, -12.5, 0.4), (-170, 60)),
            ("Pion Ø 3 mm", "dans le trou du grip", "mount", (0, 0, -6), (-150, 120)),
            ("Flèche ▲", "vers la cible", "mount", (17.0, 0, 4.0), (130, -40)),
        ],
    },
    {
        "key": "clip", "badge": "Fin",
        "title": "Le capteur se pose sur l'embase",
        "body": ["Plot en D : un seul sens. Les contacts magnétiques indiquent quel club est utilisé.",
                 "Pour les premiers swings, un élastique relie les ergots du boîtier et de l'embase."],
        "motion": 3.0, "hold": 8.5,
        "state": {
            "pod_root": {"at": (0, 0, MOUNT_H)},
            "band": {"vis": True, "delay": 0.85},
        },
        "cam": cam((0, 0, 6), 30, 20, 200),
        "callouts": [
            ("Élastique de sécurité", "sur les ergots", "band", (3.9, -20.4, 7.0), (140, 70)),
            ("Boîtier", "45 x 16 mm, ~24 g", "lid", (-15, 15, 14), (-140, -90)),
        ],
    },
    {
        "key": "checks", "badge": "Contrôles",
        "title": "Une fois fermé, vérifier",
        "body": ["Recharge USB-C sans ouvrir · voyant visible · reset avec un trombone · interrupteur avec un tee."],
        "motion": 1.6, "hold": 6.0, "orbit": 200,
        "state": {},
        "cam": cam((0, 0, 9), 140, 24, 160),
        "callouts": [],
    },
]


# ----------------------------------------------------------------------------- animation
def ease(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def build_wires(G, state_of):
    """Fils de l'étape soudure, en repère monde, d'après la disposition WIRING."""
    wg = Group("wires", (0, 0, 0), G["_pod_root"])

    def wp(group, p):
        st = state_of(group)
        rot = Euler(tuple(math.radians(a) for a in st["rot"]))
        loc = Vector(st["loc"])
        return tuple(loc + rot.to_matrix() @ (Vector(p) - G[group].home))

    red = wg.mat("red", (0.85, 0.05, 0.04), rough=0.45)
    black = wg.mat("black", (0.03, 0.03, 0.03), rough=0.45)
    orange = wg.mat("orange", (0.95, 0.4, 0.04), rough=0.45)
    shrink = wg.mat("shrink", (0.05, 0.05, 0.05), rough=0.7)

    def route(a, b, lift=9.0):
        a, b = Vector(a), Vector(b)
        m1 = a.lerp(b, 0.3) + Vector((0, 0, lift))
        m2 = a.lerp(b, 0.7) + Vector((0, 0, lift))
        return [tuple(a), tuple(m1), tuple(m2), tuple(b)]

    lipo_red = wp("lipo", (17.6, 2.0, 6.4))
    lipo_black = wp("lipo", (17.6, -2.0, 6.4))
    com = wp("switch", (SW_CX - 3.7, 0.0, SW_Z0 + 2.4))
    on = wp("switch", (SW_CX - 3.7, -2.5, SW_Z0 + 2.4))
    off = wp("switch", (SW_CX - 3.7, 2.5, SW_Z0 + 2.4))
    bat_p = wp("xiao", (XIAO_CX - 1.0, -2.2, 6.97))
    bat_n = wp("xiao", (XIAO_CX - 1.0, 2.2, 6.97))
    wg.wire(route(lipo_red, com, 10), red)
    wg.wire(route(lipo_black, bat_n, 14), black)
    wg.wire(route(on, bat_p, 11), orange)
    wg.cyl(off, 0.9, 2.6, shrink, axis="X")  # gaine sur la broche OFF
    G["wires"] = wg
    return wg


def set_alpha(group, value, frame):
    for m in group.mats.values():
        s = m.node_tree.nodes["Principled BSDF"].inputs["Alpha"]
        s.default_value = value
        s.keyframe_insert("default_value", frame=frame)


def set_vis(group, vis, frame):
    for o in group.meshes:
        o.hide_render = not vis
        o.keyframe_insert("hide_render", frame=frame)


def set_xform(obj, loc_mm, rot_deg, frame):
    obj.location = Vector(loc_mm) * MM
    obj.rotation_euler = tuple(math.radians(a) for a in rot_deg)
    obj.keyframe_insert("location", frame=frame)
    obj.keyframe_insert("rotation_euler", frame=frame)


def cam_pose(c):
    t = Vector(c["target"])
    az, el = math.radians(c["az"]), math.radians(c["el"])
    d = c["dist"]
    pos = t + d * Vector((math.cos(el) * math.sin(az), -math.cos(el) * math.cos(az), math.sin(el)))
    return pos, t


def build_timeline(G):
    sc = bpy.context.scene
    cd = bpy.data.cameras.new("Cam")
    cd.sensor_width = 36
    camo = bpy.data.objects.new("Cam", cd)
    sc.collection.objects.link(camo)
    sc.camera = camo
    target = bpy.data.objects.new("CamTarget", None)
    sc.collection.objects.link(target)
    tc = camo.constraints.new("TRACK_TO")
    tc.target = target
    tc.track_axis, tc.up_axis = "TRACK_NEGATIVE_Z", "UP_Y"

    groups = [k for k in ALL]
    cur = {}
    for k in groups:
        if k == "wires":
            cur[k] = {"loc": (0, 0, 0), "rot": (0, 0, 0), "vis": False}
        else:
            cur[k] = {"loc": tuple(G[k].home), "rot": (0, 0, 0), "vis": True}
    cur["pod_root"] = {"loc": (0, 0, MOUNT_H), "rot": (0, 0, 0), "vis": True}

    def resolve(k, spec, base):
        st = dict(base)
        if "at" in spec:
            st["loc"] = tuple(spec["at"])
        elif "off" in spec:
            home = G[k].home if k in G and k != "pod_root" and k != "wires" else Vector((0, 0, 0))
            st["loc"] = tuple(Vector(home) + Vector(spec["off"]))
        if "rot" in spec:
            st["rot"] = tuple(spec["rot"])
        if "vis" in spec:
            st["vis"] = spec["vis"]
        return st

    def obj_of(k):
        if k == "pod_root":
            return G["_pod_root"]
        return G[k].empty

    # Les fils dépendent de la disposition de l'étape soudure.
    solder = next(s for s in STEPS if s["key"] == "solder")

    def wiring_state(g):
        return resolve(g, solder["state"][g], cur[g])

    build_wires(G, wiring_state)

    timeline = []
    f = 1
    prev_cam = None
    for si, step in enumerate(STEPS):
        m_frames = max(1, round(step["motion"] * FPS))
        h_frames = round(step["hold"] * FPS)
        f0, f1, f2 = f, f + m_frames, f + m_frames + h_frames
        step["_frames"] = (f0, f1, f2)

        new = {}
        for k in list(cur):
            spec = step["state"].get(k)
            new[k] = resolve(k, spec, cur[k]) if spec else dict(cur[k])

        for k in cur:
            spec = step["state"].get(k, {})
            o = obj_of(k)
            delay = round(spec.get("delay", 0.0) * m_frames)
            a, b = cur[k], new[k]
            start = dict(a)
            if "from" in spec:  # la pièce arrive depuis une position décalée
                start = resolve(k, spec["from"], b)
                start["vis"] = True
            moving = a["loc"] != b["loc"] or a["rot"] != b["rot"] or "from" in spec
            if moving:
                if "from" in spec:
                    set_xform(o, start["loc"], start["rot"], f0)
                    set_xform(o, start["loc"], start["rot"], f0 + delay)
                else:
                    set_xform(o, a["loc"], a["rot"], f0 + delay)
                set_xform(o, b["loc"], b["rot"], f1)
            if k == "pod_root":
                continue
            grp = G[k]
            if b["vis"] and not a["vis"]:
                set_vis(grp, True, f0)
                set_alpha(grp, 0.0, f0 + delay)
                set_alpha(grp, 1.0, f0 + delay + max(1, m_frames // 3))
            elif a["vis"] and not b["vis"]:
                set_alpha(grp, 1.0, f0)
                set_alpha(grp, 0.0, f0 + max(1, m_frames // 2))
                set_vis(grp, False, f0 + max(1, m_frames // 2) + 1)
            elif f0 == 1:
                set_vis(grp, b["vis"], 1)
                set_alpha(grp, 1.0 if b["vis"] else 0.0, 1)
        cur = new

        # caméra : transition pendant la phase de mouvement, orbite éventuelle pendant la pause
        c = step["cam"]
        pos, tgt = cam_pose(c)
        if prev_cam is None:
            camo.location, target.location = pos * MM, tgt * MM
            cd.lens = c["lens"]
            for fr in (f0,):
                camo.keyframe_insert("location", frame=fr)
                target.keyframe_insert("location", frame=fr)
                cd.keyframe_insert("lens", frame=fr)
        else:
            camo.location, target.location = prev_cam[0] * MM, prev_cam[1] * MM
            camo.keyframe_insert("location", frame=f0)
            target.keyframe_insert("location", frame=f0)
            camo.location, target.location = pos * MM, tgt * MM
            cd.lens = c["lens"]
            camo.keyframe_insert("location", frame=f1)
            target.keyframe_insert("location", frame=f1)
            cd.keyframe_insert("lens", frame=f1)
        last_pos = pos
        if step.get("orbit"):
            n = 24
            for i in range(n + 1):
                cc = dict(c)
                cc["az"] = c["az"] + step["orbit"] * i / n
                p_i, _ = cam_pose(cc)
                camo.location = p_i * MM
                camo.keyframe_insert("location", frame=round(f1 + (f2 - f1) * i / n))
                last_pos = p_i
        prev_cam = (last_pos, tgt)

        for fr in range(f0, f2):
            phase = "motion" if fr < f1 else "hold"
            timeline.append({"frame": fr, "step": si, "phase": phase,
                             "t": (fr - f0) / max(1, f2 - f0),
                             "hold_t": (fr - f1) / max(1, h_frames) if phase == "hold" else 0.0})
        f = f2

    sc.frame_start, sc.frame_end = 1, f - 1
    # trajectoires de caméra linéaires pendant les orbites, adoucies sinon
    for obj in (camo, target, G["_pod_root"], *[G[k].empty for k in ALL]):
        ad = obj.animation_data
        if not ad or not ad.action:
            continue
        for fc in _fcurves(ad.action):
            for kp in fc.keyframe_points:
                kp.interpolation = "BEZIER"
                kp.easing = "AUTO"
    return timeline, camo


def _fcurves(action):
    if hasattr(action, "fcurves"):
        return list(action.fcurves)
    out = []
    for layer in action.layers:
        for strip in layer.strips:
            for cb in strip.channelbags:
                out.extend(cb.fcurves)
    return out


# ----------------------------------------------------------------------------- rendu
def project(camo, world_pt):
    sc = bpy.context.scene
    co = world_to_camera_view(sc, camo, world_pt)
    return [round(co.x * W, 1), round((1 - co.y) * H, 1), co.z > 0]


def main():
    os.makedirs(FRAMES_DIR, exist_ok=True)
    G = build_scene()
    timeline, camo = build_timeline(G)
    sc = bpy.context.scene

    # images à rendre : tout le mouvement, la 1re image de chaque pause, toutes les images des orbites
    render_src = {}
    last_rendered = None
    for e in timeline:
        step = STEPS[e["step"]]
        static_hold = e["phase"] == "hold" and not step.get("orbit")
        if static_hold and last_rendered is not None and timeline[e["frame"] - 2]["phase"] == "hold" \
                and timeline[e["frame"] - 2]["step"] == e["step"]:
            render_src[e["frame"]] = last_rendered
        else:
            render_src[e["frame"]] = e["frame"]
            last_rendered = e["frame"]

    # positions à l'écran des étiquettes (pendant les pauses)
    for e in timeline:
        step = STEPS[e["step"]]
        e["src"] = render_src[e["frame"]]
        e["anchors"] = []
        if e["phase"] == "hold" and step["callouts"] and (e["src"] == e["frame"] or step.get("orbit")):
            sc.frame_set(e["frame"])
            for (_t, _s, g, p, _o) in step["callouts"]:
                grp = G[g]
                wpt = grp.empty.matrix_world @ grp.local_point(p)
                e["anchors"].append(project(camo, wpt))
        elif e["phase"] == "hold" and step["callouts"]:
            e["anchors"] = None  # = mêmes positions que l'image source

    meta = {
        "fps": FPS, "width": W, "height": H,
        "steps": [{k: s.get(k) for k in ("key", "badge", "title", "body", "warn", "callouts")} | {"frames": s["_frames"]}
                  for s in STEPS],
        "frames": timeline,
    }
    with open(os.path.join(FRAMES_DIR, "timeline.json"), "w", encoding="utf-8") as fh:
        json.dump(meta, fh, ensure_ascii=False)

    todo = sorted(set(render_src.values()))
    if PREVIEW:
        picks = []
        for s in STEPS:
            f0, f1, f2 = s["_frames"]
            picks += [f0 + (f1 - f0) // 2, f1]
        todo = [f for f in todo if f in picks]
    print(f"[explainer] {len(timeline)} images vidéo, {len(todo)} rendus 3D -> {FRAMES_DIR}")
    for fr in todo:
        out = os.path.join(FRAMES_DIR, f"r_{fr:05d}.png")
        if os.path.exists(out):
            continue
        sc.frame_set(fr)
        sc.render.filepath = out
        bpy.ops.render.render(write_still=True)
        print(f"[explainer] rendu {fr}/{sc.frame_end}", flush=True)


if __name__ == "__main__":
    main()
