"""
Kinetra — GeoTrick v2 : notice de montage « façon IKEA » (une image par étape).

Usage (2 temps) :
    # 1. Rendus 3D en traits noirs (Blender 5.x, EEVEE + Freestyle)
    /snap/bin/blender --background --python hardware/cad/blender_ikea_steps.py -- <out_dir>
    # 2. Mise en page : numéros, pièces nécessaires, flèches, notice PDF
    python3 hardware/cad/ikea_layout.py <out_dir> hardware/cad/v2/notice

Reprend la scène de blender_assembly_explainer.py (mêmes pièces, mêmes cotes) et la rend
en vue axonométrique sur fond blanc. Écrit <out_dir>/steps.json : pour chaque étape, les
images et la position à l'écran des points utiles (flèches, étiquettes, orientation).
"""

import json
import math
import os
import sys

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Euler, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blender_assembly_explainer as ex  # noqa: E402

MM = ex.MM
ARGS = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = next((a for a in ARGS if not a.startswith("--")), "/tmp/geotrick_ikea")
ONLY = ARGS[ARGS.index("--only") + 1].split(",") if "--only" in ARGS else None
W, H = 1600, 1100
TW, TH = 360, 260
XIAO_CX, SW_CX, SW_Z0, SCREW_Y = ex.XIAO_CX, ex.SW_CX, ex.SW_Z0, ex.SCREW_Y

# --------------------------------------------------------------------------- couleurs « notice »
GREYS = {
    "grip_rubber": 0.62, "grip_rib": 0.55, "grip_hole": 0.15,
    "mount_pa12": 0.97, "base_pa12": 0.93, "lid_pa12": 0.99, "plate_pa12": 0.86,
    "mount_pogo": 0.35, "pogo_body": 0.35,
    "vhb_ring_foam": 0.97, "vhb_strip_foam": 0.97,
    "lipo_pouch": 0.86, "lipo_label": 0.94,
    "xiao_steel": 0.9, "xiao_mic": 0.7, "xiao_btn": 0.95,
    "switch_body": 0.38, "switch_frame": 0.85, "switch_knob": 1.0, "switch_pin": 0.8,
    "screws_steel": 0.88, "screws_hex": 0.25,
    "wires_shrink": 0.2,
}
COLORS = {
    "xiao_pcb": (0.62, 0.72, 0.88), "lipo_kapton": (0.98, 0.78, 0.45),
    "lipo_red": (0.9, 0.1, 0.1), "lipo_black": (0.08, 0.08, 0.08),
    "wires_red": (0.9, 0.1, 0.1), "wires_black": (0.08, 0.08, 0.08), "wires_orange": (1.0, 0.55, 0.1),
    "lid_arrow": (1.0, 0.55, 0.1), "card_card": (0.86, 0.74, 0.52),
    "tape_wires_red": (0.9, 0.1, 0.1), "tape_wires_black": (0.08, 0.08, 0.08), "tape_wires_orange": (1.0, 0.55, 0.1),
    "lipo_tape_tape": (0.2, 0.2, 0.22), "ring_tape_tape": (0.2, 0.2, 0.22), "gaffer0_gaffer": (0.78, 0.78, 0.8),
    "usb_plug": (0.35, 0.35, 0.37), "usb_cable": (0.35, 0.35, 0.37), "usb_laptop": (0.9, 0.9, 0.92), "band_band": (1.0, 0.55, 0.1), "xiao_led": (1.0, 0.55, 0.1),
    "xiao_gold": (0.95, 0.82, 0.45), "mount_gold": (0.95, 0.82, 0.45), "pogo_gold": (0.95, 0.82, 0.45),
}


def flat_materials():
    """Couleurs unies, légèrement ombrées : l'aspect « dessin au trait » vient de Freestyle."""
    for m in bpy.data.materials:
        rgb = COLORS.get(m.name)
        if rgb is None:
            g = GREYS.get(m.name, 0.9)
            rgb = (g, g, g)
        b = m.node_tree.nodes.get("Principled BSDF")
        if b is None:
            continue
        b.inputs["Base Color"].default_value = (*[c ** 2.2 for c in rgb], 1.0)
        b.inputs["Roughness"].default_value = 1.0
        b.inputs["Metallic"].default_value = 0.0
        if "Coat Weight" in b.inputs:
            b.inputs["Coat Weight"].default_value = 0.0
        if "Specular IOR Level" in b.inputs:
            b.inputs["Specular IOR Level"].default_value = 0.0
        if m.name == "xiao_led":
            b.inputs["Emission Strength"].default_value = 0.0


def setup_render():
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.render.film_transparent = True
    sc.eevee.taa_render_samples = 16
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.exposure = 0.0
    for o in list(bpy.data.objects):
        if o.type == "LIGHT":
            bpy.data.objects.remove(o)
    bg = sc.world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (1, 1, 1, 1)
    bg.inputs["Strength"].default_value = 0.78
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sun.data.energy = 0.9
    sun.data.angle = math.radians(20)
    sun.rotation_euler = (math.radians(35), math.radians(10), math.radians(30))
    sc.collection.objects.link(sun)
    sc.render.use_freestyle = True
    sc.render.line_thickness_mode = "ABSOLUTE"
    sc.render.line_thickness = 1.6
    fs = sc.view_layers[0].freestyle_settings
    fs.crease_angle = math.radians(140)
    ls = fs.linesets[0]
    ls.select_by_visibility = True
    ls.visibility = "VISIBLE"
    ls.select_silhouette = ls.select_border = ls.select_crease = True
    if ls.linestyle is None:
        ls.linestyle = bpy.data.linestyles.new("Trait")
    ls.linestyle.color = (0.04, 0.04, 0.05)
    ls.linestyle.thickness = 1.6


# --------------------------------------------------------------------------- pièces en plus
def extra_parts(G):
    """Pièces du montage au scotch, du branchement USB et du test de l'interrupteur."""
    # carton isolant sous la carte
    c = ex.Group("card", (0, 0, 3.05))
    c.box((0, 0, 3.05), (25.0, 20.0, 0.3), c.mat("card", (0.85, 0.75, 0.55), rough=1.0))
    G["card"] = c
    # tour de ruban isolant autour de la batterie
    t = ex.Group("lipo_tape", (0, 0, 1.6))
    t.box((0, 0, 1.6), (9.0, 15.6, 3.1), t.mat("tape", (0.12, 0.12, 0.13), rough=1.0))
    G["lipo_tape"] = t
    # 2 bandes d'adhésif toilé croisées (repère monde, grip en Z = 0)
    gaffer = None
    for i, ang in enumerate((62, -62)):
        g = ex.Group(f"gaffer{i}", (0, 0, 0))
        gaffer = gaffer or g.mat("gaffer", (0.72, 0.72, 0.74), rough=1.0)
        g.box((0, 0, 6.4 + 0.3 * i), (29.5, 8.0, 0.3), gaffer)
        for s in (-1, 1):
            g.box((s * 14.6, 0, -4.8), (0.3, 8.0, 22.4), gaffer)
        g.empty.rotation_euler = (0, 0, math.radians(ang))
        g.mats["gaffer"] = gaffer
        G[f"gaffer{i}"] = g
    # tour de ruban électricien qui bloque les bouts
    e = ex.Group("ring_tape", (0, 0, -16))
    e.cyl((0, 0, -16), 14.25, 6.0, e.mat("tape", (0.12, 0.12, 0.13), rough=1.0), verts=64)
    G["ring_tape"] = e
    # câble USB-C + ordinateur (étape 1)
    u = ex.Group("usb", (0, 0, 0))
    u.box((-23.5, 0, 9.8), (9.0, 7.6, 4.0), u.mat("plug", (0.3, 0.3, 0.32), rough=1.0))
    u.wire([(-28, 0, 9.8), (-45, 0, 9.8), (-70, 15, 4), (-95, 25, 3)], u.mat("cable", (0.3, 0.3, 0.32)), radius=1.6)
    u.box((-125, 30, 2.0), (60, 42, 4), u.mat("laptop", (0.8, 0.8, 0.82), rough=1.0))
    u.box((-125, 52, 22), (60, 3, 40), u.mats["laptop"])
    G["usb"] = u
    # fils du montage au scotch : batterie -> interrupteur sur le côté du grip
    w = ex.Group("tape_wires", (0, 0, 0))
    w.wire([(16.6, 2.0, 1.6), (19.5, 2.0, -1), (19.0, 1.0, -6), (13.8, 0.0, -8.0)], w.mat("red", (0.85, 0.05, 0.04)), radius=0.45)
    w.wire([(13.8, -2.5, -8.0), (19.0, -2.5, -4), (19.5, -3.0, 2), (8.0, -3.0, 3.6)], w.mat("orange", (0.95, 0.4, 0.04)), radius=0.45)
    w.wire([(16.6, -2.0, 1.6), (18.0, -2.0, 2.6), (8.0, 2.0, 3.6)], w.mat("black", (0.03, 0.03, 0.03)), radius=0.45)
    G["tape_wires"] = w


# --------------------------------------------------------------------------- étapes
# pos : position de l'Empty (mm, repère monde ; PodRoot reste à l'origine sauf indication).
# lift : la pièce flotte au-dessus de sa place, avec une flèche vers sa place.
TAPE_LIPO = (2.75, 0, 1.6)
TAPE_XIAO = (0, 0, 4.0)  # carte centrée sur le grip
TAPE_SWITCH = (16.1, 0, -8.0)

STEPS = [
    {"key": "flash", "section": "Avant tout", "title": "Installer le programme, carte seule",
     "parts": [("xiao", 1), ("usb", 1)], "vis": ["xiao", "usb"],
     "pos": {"xiao": (XIAO_CX, 0, 7.6)}, "cam": (30, 35),
     "labels": [("USB-C", "xiao", (XIAO_CX - 13.0, 0, 9.8), (-60, -110)),
                ("Programme geotrick_bench", "usb", (-125, 52, 30), (0, -130))],
     "note": "Batterie pas encore soudée. Le programme limite la charge à 50 mA."},
    {"key": "solder", "section": "Soudures", "title": "4 soudures",
     "parts": [("lipo", 1), ("switch", 1), ("xiao", 1)], "vis": ["lipo", "switch", "xiao", "wires"],
     "pos": {k: v["at"] for k, v in ex.WIRING.items()}, "rot": {k: v["rot"] for k, v in ex.WIRING.items()},
     "cam": (0, 62),
     "labels": [("BAT−", "xiao", (XIAO_CX - 1.0, 2.2, 6.97), (150, -70)),
                ("BAT+", "xiao", (XIAO_CX - 1.0, -2.2, 6.97), (150, 70)),
                ("COM (milieu)", "switch", (SW_CX - 3.7, 0.0, SW_Z0 + 2.4), (-40, -120)),
                ("ON", "switch", (SW_CX - 3.7, -2.5, SW_Z0 + 2.4), (90, -110)),
                ("OFF : rien", "switch", (SW_CX - 3.7, 2.5, SW_Z0 + 2.4), (-170, -40))],
     "legend": [("wires_red", "rouge : batterie → COM"), ("wires_black", "noir : batterie → BAT−"),
                ("wires_orange", "fil ajouté : ON → BAT+")],
     "note": "Carte retournée. Un fil de batterie à la fois. Ne jamais inverser BAT+ et BAT−."},
    {"key": "check", "section": "Soudures", "title": "Contrôle : OFF éteint, ON allumé",
     "parts": [], "vis": ["lipo", "switch", "xiao", "wires"],
     "pos": {k: v["at"] for k, v in ex.WIRING.items()}, "rot": {k: v["rot"] for k, v in ex.WIRING.items()},
     "cam": (0, 62), "led_on": True,
     "labels": [("curseur sur ON", "switch", (SW_CX + 2.9, -1.4, SW_Z0 + 2.4), (-60, -120)),
                ("voyant allumé", "xiao", (XIAO_CX - 10.5 + 7.4, -6.2, 8.4), (150, 90))],
     "note": "Si la carte ne s'allume pas sur ON, ou reste allumée sur OFF : revérifier les soudures."},

    # ----- Montage A : scotch
    {"key": "a_stack", "section": "Test au scotch", "title": "Batterie, carton, carte",
     "parts": [("lipo", 1), ("lipo_tape", 1), ("card", 1), ("xiao", 1)],
     "vis": ["grip", "lipo", "lipo_tape", "card", "xiao"],
     "pos": {"lipo": TAPE_LIPO, "lipo_tape": (0, 0, 1.6), "card": (0, 0, 3.05), "xiao": TAPE_XIAO},
     "lift": {"card": 14, "xiao": 30}, "cam": (35, 28), "target_arrow": True,
     "labels": [("composants en haut", "xiao", (XIAO_CX + 3, -5, 9.6), (130, -70)),
                ("USB-C côté arrière", "xiao", (XIAO_CX - 13.0, 0, 9.8), (-170, -60)),
                ("carton ou Kapton", "card", (0, -10, 3.05), (-160, 60)),
                ("batterie entourée de ruban isolant", "lipo_tape", (0, -7.8, 1.6), (-120, 130))],
     "note": "Garde la même orientation que le boîtier : USB-C vers l'arrière, l'autre bout vers la cible."},
    {"key": "a_tape", "section": "Test au scotch", "title": "Scotcher, USB-C dégagé",
     "parts": [("gaffer0", 2), ("ring_tape", 1)],
     "vis": ["grip", "lipo", "lipo_tape", "card", "xiao", "switch", "tape_wires", "gaffer0", "gaffer1", "ring_tape"],
     "pos": {"lipo": TAPE_LIPO, "lipo_tape": (0, 0, 1.6), "card": (0, 0, 3.05), "xiao": TAPE_XIAO,
             "switch": TAPE_SWITCH},
     "cam": (35, 50), "target_arrow": True,
     "labels": [("2 bandes croisées", "gaffer0", (0, 0, 6.6), (140, -120)),
                ("1 tour de ruban isolant", "ring_tape", (0, -14.25, -16), (-160, 60)),
                ("interrupteur", "switch", (SW_CX + 2.9, 1.4, SW_Z0 + 2.4), (150, 40)),
                ("USB-C libre", "xiao", (XIAO_CX - 13.0, 0, 9.8), (-150, -70))],
     "note": "Serré et rigide : pas de velcro ni d'élastique. Prends une photo de dessus avec la face du club."},

    # ----- Montage B : boîtier
    {"key": "b_lipo", "section": "Boîtier", "title": "Batterie dans la coque",
     "parts": [("vhb_strip", 1), ("lipo", 1)], "vis": ["base", "pogo", "vhb_strip", "lipo"],
     "lift": {"vhb_strip": 14, "lipo": 34}, "cam": (25, 40), "pod_arrow": True,
     "labels": [("fils vers +X", "lipo", (17.5, 0, 6.0), (140, -60)), ("double-face", "vhb_strip", (-12, -6.5, 2.5), (-150, 50))]},
    {"key": "b_plate", "section": "Boîtier", "title": "Plaque isolante",
     "parts": [("plate", 1)], "vis": ["base", "pogo", "vhb_strip", "lipo", "plate"],
     "lift": {"plate": 28}, "cam": (25, 40), "pod_arrow": True,
     "labels": [("encoche côté fils", "plate", (16.25, 0, 6.75), (150, -60))]},
    {"key": "b_xiao", "section": "Boîtier", "title": "Carte : USB-C vers −X",
     "parts": [("xiao", 1)], "vis": ["base", "pogo", "vhb_strip", "lipo", "plate", "xiao"],
     "lift": {"xiao": 30}, "cam": (330, 38), "pod_arrow": True,
     "labels": [("USB-C face au tunnel", "xiao", (XIAO_CX - 13.0, 0, 9.8), (-150, -40)),
                ("composants en haut", "xiao", (XIAO_CX + 3, -5, 9.6), (90, 120))]},
    {"key": "b_switch", "section": "Boîtier", "title": "Interrupteur côté +X",
     "parts": [("switch", 1)], "vis": ["base", "pogo", "vhb_strip", "lipo", "plate", "xiao", "switch"],
     "lift": {"switch": 26}, "cam": (55, 32), "pod_arrow": True,
     "labels": [("curseur vers l'extérieur", "switch", (SW_CX + 2.9, 1.4, SW_Z0 + 2.4), (150, 60))],
     "note": "Un point de colle chaude ou de double-face fin le maintient."},
    {"key": "b_lid", "section": "Boîtier", "title": "Capot : flèche au-dessus de l'interrupteur",
     "parts": [("lid", 1)], "vis": ["base", "pogo", "vhb_strip", "lipo", "plate", "xiao", "switch", "lid"],
     "lift": {"lid": 30}, "cam": (25, 38), "pod_arrow": True,
     "labels": [("flèche ▲ FACE", "lid", (17.0, 0, 16.6), (150, -50))]},
    {"key": "b_screws", "section": "Boîtier", "title": "2 vis, sans forcer",
     "parts": [("screws", 2)], "vis": ["base", "pogo", "lid", "screws"],
     "lift": {"screws": 24}, "cam": (25, 38), "pod_arrow": True,
     "labels": [], "note": "Arrête de serrer dès que la vis résiste : le plastique peut se fendre."},
    {"key": "b_mount", "section": "Boîtier", "title": "Embase sur le grip",
     "parts": [("vhb_ring", 1), ("mount", 1)], "vis": ["grip", "vhb_ring", "mount"],
     "lift": {"vhb_ring": 16, "mount": 32}, "cam": (30, 30), "target_arrow": True,
     "labels": [("rondelle double-face Ø25", "vhb_ring", (0, -12.5, 0.4), (-170, 60)),
                ("pion Ø3 dans le trou du grip", "mount", (0, 0, -6), (-180, 90))],
     "note": "Grip dégraissé à l'alcool. Flèche de l'embase vers la cible, presser 30 s."},
    {"key": "b_clip", "section": "Boîtier", "title": "Poser le boîtier, élastique",
     "parts": [("band", 2)], "vis": ["grip", "vhb_ring", "mount", "base", "pogo", "lid", "screws", "band"],
     "pod": (0, 0, ex.MOUNT_H), "lift": {"_pod": 26}, "cam": (30, 24), "target_arrow": True,
     "labels": [("élastique sur les ergots", "band", (3.9, -20.4, 7.0), (160, 60))],
     "note": "Le plot en D n'entre que dans un sens."},
]

# vignettes de la liste des pièces : position et vue de chaque pièce seule
THUMB = {
    "xiao": ((XIAO_CX, 0, 7.6), (0, 0, 0), (30, 40)), "usb": ((0, 0, 0), (0, 0, 0), (30, 35)),
    "lipo": ((0, 0, 3.75), (0, 0, 0), (30, 40)), "switch": ((SW_CX, 0, SW_Z0 + 2.4), (0, 0, 0), (60, 30)),
    "lipo_tape": ((0, 0, 1.6), (0, 0, 0), (30, 40)), "card": ((0, 0, 3.05), (0, 0, 0), (30, 40)),
    "gaffer0": ((0, 0, 0), (0, 0, 62), (30, 30)), "ring_tape": ((0, 0, -16), (0, 0, 0), (30, 30)),
    "vhb_strip": ((-2.75, 0, 2.25), (0, 0, 0), (30, 40)), "plate": ((0, 0, 6.25), (0, 0, 0), (30, 40)),
    "lid": ((0, 0, 13.0), (0, 0, 0), (30, 40)), "screws": ((0, 0, 8.0), (90, 0, 0), (20, 20)),
    "vhb_ring": ((0, 0, 0.2), (0, 0, 0), (30, 40)), "mount": ((0, 0, 0), (0, 0, 0), (30, 40)),
    "band": ((0, 0, 7.0), (0, 0, 0), (30, 30)), "base": ((0, 0, 0), (0, 0, 0), (30, 40)),
}


# --------------------------------------------------------------------------- caméra
def cam_axes(az, el):
    az, el = math.radians(az), math.radians(el)
    back = Vector((math.cos(el) * math.sin(az), -math.cos(el) * math.cos(az), math.sin(el)))  # vers la caméra
    right = Vector((0, 0, 1)).cross(back).normalized()
    up = back.cross(right).normalized()
    return back, right, up


def fit_camera(camo, groups, az, el, region=(0.5, 0.5, 0.9, 0.9), clip_z=None, w=W, h=H):
    """Caméra orthographique : les pièces visibles remplissent la région (cx, cy, largeur, hauteur) de l'image."""
    bpy.context.view_layer.update()
    back, right, up = cam_axes(az, el)
    pts = []
    for g in groups:
        for o in g.meshes:
            if o.hide_render:
                continue
            for c in o.bound_box:
                p = o.matrix_world @ Vector(c)
                if clip_z is not None and p.z < clip_z * MM:
                    p = Vector((p.x, p.y, clip_z * MM))
                pts.append(p)
    xs = [p.dot(right) for p in pts]
    ys = [p.dot(up) for p in pts]
    ow, oh = max(xs) - min(xs), max(ys) - min(ys)
    rcx, rcy, rw, rh = region
    s = max(ow / rw, oh * w / (h * rh)) if w >= h else max(ow * h / (w * rw), oh / rh)
    vw, vh = (s, s * h / w) if w >= h else (s * w / h, s)
    cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    cx -= (rcx - 0.5) * vw
    cy += (rcy - 0.5) * vh
    camo.data.type = "ORTHO"
    camo.data.ortho_scale = s
    camo.location = right * cx + up * cy + back * 1.0
    camo.rotation_euler = back.to_track_quat("Z", "Y").to_euler()
    camo.data.clip_end = 3.0
    bpy.context.view_layer.update()


def project(camo, p, w=W, h=H):
    co = world_to_camera_view(bpy.context.scene, camo, p)
    return [round(co.x * w, 1), round((1 - co.y) * h, 1)]


# --------------------------------------------------------------------------- rendu
def main():
    os.makedirs(OUT, exist_ok=True)
    G = ex.build_scene()
    pod = G["_pod_root"]
    extra_parts(G)
    # fils de l'étape soudure, à la disposition WIRING
    def wiring_state(g):
        return {"loc": ex.WIRING[g]["at"], "rot": ex.WIRING[g]["rot"]}
    ex.build_wires(G, wiring_state)
    flat_materials()
    setup_render()
    sc = bpy.context.scene
    camo = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    sc.collection.objects.link(camo)
    sc.camera = camo
    groups = {k: v for k, v in G.items() if not k.startswith("_")}

    def show_only(keys):
        for k, g in groups.items():
            vis = k in keys
            for o in g.meshes:
                o.hide_render = not vis

    def reset():
        pod.location = (0, 0, 0)
        for k, g in groups.items():
            g.empty.location = g.home * MM
            if not k.startswith("gaffer"):
                g.empty.rotation_euler = (0, 0, 0)
        led = bpy.data.materials.get("xiao_led")
        led.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 0.0
        knob = next(o for o in groups["switch"].meshes if o.data.materials[0].name == "switch_knob")
        knob.location.y = 1.4 * MM

    def render(path, w=W, h=H):
        sc.render.resolution_x, sc.render.resolution_y = w, h
        sc.render.filepath = path
        if not os.path.exists(path):
            bpy.ops.render.render(write_still=True)

    meta = {"width": W, "height": H, "steps": [], "thumbs": {}}

    # vignettes des pièces
    sc.render.line_thickness = 1.3
    for k, (loc, rot, (az, el)) in THUMB.items():
        reset()
        show_only([k])
        groups[k].empty.location = Vector(loc) * MM
        groups[k].empty.rotation_euler = tuple(math.radians(a) for a in rot)
        fit_camera(camo, [groups[k]], az, el, region=(0.5, 0.5, 0.86, 0.86), w=TW, h=TH)
        path = os.path.join(OUT, f"thumb_{k}.png")
        render(path, TW, TH)
        meta["thumbs"][k] = os.path.basename(path)

    sc.render.line_thickness = 1.6
    for n, st in enumerate(STEPS, 1):
        if ONLY and st["key"] not in ONLY:
            continue
        reset()
        show_only(st["vis"])
        pod.location = Vector(st.get("pod", (0, 0, 0))) * MM
        for k, p in st.get("pos", {}).items():
            groups[k].empty.location = Vector(p) * MM
        for k, r in st.get("rot", {}).items():
            groups[k].empty.rotation_euler = tuple(math.radians(a) for a in r)
        if st.get("led_on"):
            led = bpy.data.materials.get("xiao_led")
            led.node_tree.nodes["Principled BSDF"].inputs["Emission Strength"].default_value = 6.0
            knob = next(o for o in groups["switch"].meshes if o.data.materials[0].name == "switch_knob")
            knob.location.y = -1.4 * MM
        bpy.context.view_layer.update()
        # positions de départ et d'arrivée des pièces qui descendent
        arrows = []
        lifts = st.get("lift", {})
        for k, dz in lifts.items():
            obj = pod if k == "_pod" else groups[k].empty
            dst = obj.matrix_world.translation.copy()
            obj.location.z += dz * MM
            bpy.context.view_layer.update()
            arrows.append((k, obj.matrix_world.translation.copy(), dst))
        vis_groups = [groups[k] for k in st["vis"]] + ([groups["gaffer1"]] if "gaffer0" in st["vis"] else [])
        has_grip = "grip" in st["vis"]
        region = (0.6, 0.53, 0.68, 0.74) if st["parts"] else (0.5, 0.53, 0.86, 0.74)
        fit_camera(camo, vis_groups, *st["cam"], region=region, clip_z=-22 if has_grip else None)
        path = os.path.join(OUT, f"step_{n:02d}_{st['key']}.png")
        render(path)

        def wpt(k, p):
            g = groups[k]
            return g.empty.matrix_world @ g.local_point(p)

        info = {"n": n, "key": st["key"], "section": st["section"], "title": st["title"],
                "parts": st["parts"], "note": st.get("note"), "image": os.path.basename(path),
                "legend": st.get("legend"), "labels": [], "arrows": [], "dir": None}
        for (text, k, p, off) in st.get("labels", []):
            info["labels"].append({"text": text, "at": project(camo, wpt(k, p)), "off": off})
        for k, a, b in arrows:
            # la flèche part sous la pièce flottante et s'arrête au-dessus de sa place
            src = a + Vector((0, 0, -4 * MM)) if k != "_pod" else a + Vector((0, 0, -6 * MM))
            dst = b + Vector((0, 0, 6 * MM))
            info["arrows"].append([project(camo, src), project(camo, dst)])
        # flèche d'orientation : +X du boîtier (côté ▲ FACE) = vers la cible
        if st.get("pod_arrow") or st.get("target_arrow"):
            z = 2.0 if st.get("target_arrow") else 0.0
            o = Vector((27 * MM, 0, z * MM)) + pod.matrix_world.translation * (0 if st.get("target_arrow") else 1)
            info["dir"] = {"from": project(camo, o), "to": project(camo, o + Vector((30 * MM, 0, 0))),
                           "text": "vers la cible" if st.get("target_arrow") else "▲ FACE : vers la cible"}
        meta["steps"].append(info)
        print(f"[ikea] {path}", flush=True)

    with open(os.path.join(OUT, "steps.json"), "w", encoding="utf-8") as fh:
        json.dump(meta, fh, ensure_ascii=False, indent=1)


main()
