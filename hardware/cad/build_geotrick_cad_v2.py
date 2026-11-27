"""
Kinetra — GeoTrick IMU Prototype v2 ROUND PUCK Parametric B-Rep CAD (build123d / OpenCASCADE)
Specification: specs/01-hardware-imu-shaft.md §2 & ADR-0007

Design Philosophy (Prototype v2 Round — "Everything Fits First" & 100% Leroy Merlin M3):
- Sleek symmetric ROUND puck (Ø45.0 mm x 16.0 mm) matching the circular geometry of the golf grip
- Serviceable 2-piece enclosure (Base Chassis + Top Lid) fastened by 2x M3x12mm screws (direct plastic tap Ø2.7mm, zero brass inserts!)
- Generous internal clearances for hand-soldered 0.20mm² wires, XIAO castellated pads, LiPo L301525 + PCM/wires, ESP101 slide switch, and 5-pin magnetic pogo connector
- Drop-in 0.8mm protective shield plate isolating the LiPo pouch from XIAO bottom solder pads (BAT+/BAT-)
- Top-side Ø2.0mm acoustic port directly above XIAO upper-face MP34DT05-A PDM mic (zero LiPo conflict)
- Unified coordinate convention: +X = Clubface Leading Edge Normal (+X_c, '▲ FACE'), +Z = Up (away from shaft)
- Prototype safety backup: dual lateral lugs (-Y / +Y) for O-ring / elastic safety strap during first high-speed range tests
- Automated OpenCASCADE exact Boolean interference check proving 0.0000 mm³ collision for all components

Outputs (in hardware/cad/v2/):
- geotrick_pod_base_v2.step / .stl
- geotrick_pod_lid_v2.step / .stl
- geotrick_butt_cap_mount_v2.step / .stl
- geotrick_lipo_shield_plate_v2.step / .stl
- geotrick_full_assembly_v2.step (Complete assembly with reference component envelopes)
- cad_v2_blueprint.png (Orthographic fit-check cross-sections & dimensions)
"""

from __future__ import annotations

import math
import os
from dataclasses import dataclass
from build123d import (
    Align,
    Box,
    Compound,
    Cylinder,
    Location,
    Plane,
    Polygon,
    Sphere,
    chamfer,
    export_step,
    export_stl,
    extrude,
)


@dataclass(frozen=True)
class GeoTrickProtoV2Params:
    # --- Real Component Envelopes (mm) ---
    # 1. Seeed Studio XIAO BLE nRF52840 Sense (102010469)
    xiao_len_x: float = 21.0
    xiao_wid_y: float = 17.5
    xiao_pcb_t: float = 1.2
    xiao_total_h: float = 4.6       # PCB + USB-C shell + top components (PDM mic, shield)
    xiao_clearance_xy: float = 0.6  # Generous prototype clearance per side

    # 2. Accu LiPo 3.7V 85mAh L301525 (09958) — cell 30x15x2.5mm + PCM/wire exit allowance
    lipo_env_len_x: float = 35.5    # 30mm cell + 5.5mm protection board & wire bend radius
    lipo_env_wid_y: float = 16.5    # 15mm cell + 1.5mm margin
    lipo_env_h_z: float = 3.6       # 2.5mm cell + 0.5mm VHB pad + 0.6mm safety clearance

    # 3. Miniature slide switch ESP101 (07179) mounted along +X perimeter (recessed flush guard)
    # Oriented with its 10.5mm body along Y and 4.6mm depth along X -> totally clear of XIAO & M3 bosses!
    switch_depth_x: float = 4.6
    switch_len_y: float = 10.5
    switch_h_z: float = 4.8

    # 4. 5-Pin Magnetic Pogo Connector (2.0mm or 2.54mm pitch)
    pogo_len_x: float = 16.0
    pogo_wid_y: float = 5.4
    pogo_depth_z: float = 4.2

    # --- ROUND Puck Outer Shell Dimensions (mm) ---
    # Minimum round diameter fitting the 35.5x16.5mm LiPo (diag 39.1mm) with 2.2mm outer wall = Ø45.0mm
    pod_outer_d: float = 45.0
    wall_t: float = 2.2
    bottom_floor_t: float = 2.0     # Thick enough for recessed 0.8mm pogo floor wire channel under LiPo
    shelf_t: float = 1.4            # Clearance between LiPo top and XIAO bottom (houses 0.8mm shield plate)
    top_roof_t: float = 2.2

    # Vertical stackup (Z = 0 at bottom face of Base Chassis resting on Mount top)
    base_wall_h: float = 10.0       # Base height above Z=0
    lid_wall_h: float = 6.0         # Lid height above split line (total pod height = 16.0 mm)
    lip_h: float = 1.0              # Alignment lip height
    lip_clearance: float = 0.25     # FDM-friendly clearance on lip

    # Fasteners: 2x Symmetric M3x12mm screws (Leroy Merlin) at (0, ±15.5) — direct plastic tap Ø2.7mm!
    # Inner edge = 15.5 - 3.8 = 11.7mm > XIAO 9.35mm & LiPo 8.25mm (100% intact bosses!)
    screw_x: float = 0.0
    screw_y: float = 15.5
    screw_boss_r: float = 3.8       # Ø7.6mm robust boss around Ø2.7mm M3 tap bore
    m3_tap_bore_d: float = 2.7      # Direct self-tapping pilot bore for M3x12mm in PETG/PLA/PA12
    m3_clearance_d: float = 3.4     # Lid clearance bore for M3 shaft
    m3_head_cbore_d: float = 6.2    # Fits standard M3 pan / socket / countersunk head
    m3_head_cbore_depth: float = 2.4

    # --- Asymmetric D-Keyway Coupling (+X = flat keyway side = '▲ FACE') ---
    d_socket_d: float = 18.4
    d_socket_flat_x: float = 7.2    # Flat cut at X = +7.2mm (single orientation!)
    d_socket_depth: float = 3.6
    d_plug_clearance: float = 0.25  # 0.25mm radial clearance -> easy FDM snap-in
    d_plug_h: float = 3.4

    # --- Butt-Cap Mount (Non-Destructive Prototype v2) ---
    mount_outer_d: float = 28.0
    mount_h: float = 7.4            # Above grip top surface (Z = 0 of mount = grip top)
    vhb_recess_d: float = 25.2      # Shallow 0.4mm pocket seating Ø25mm 3M VHB pad
    vhb_recess_depth: float = 0.4
    vent_pin_d: float = 3.0         # Parametric! Measure your grip vent hole (typically 2.8-3.8mm)
    vent_pin_len: float = 10.0      # Rounded smooth pin (zero threads, zero spikes)
    potting_pocket_h: float = 2.4   # Rear epoxy pocket for D0..D3 -> GND wire jumpers


def d_keyway_solid(diameter: float, flat_x: float, h_z: float, z0: float = 0.0):
    """Asymmetric D-profile extruded from z0 to z0+h_z with flat on +X ('▲ FACE' side)."""
    cyl = Location((0, 0, z0)) * Cylinder(
        radius=diameter / 2.0,
        height=h_z,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    keep_len = diameter + 4.0
    keep_box = Location((flat_x - keep_len / 2.0, 0, z0)) * Box(
        keep_len,
        diameter + 4.0,
        h_z,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    return cyl & keep_box


def face_arrow_prism(tip_x: float, base_x: float, half_w_y: float, z0: float, h_z: float):
    """3D raised '▲ FACE' arrow pointing strictly along +X (+X_c), extruded upward (+Z)."""
    tri = Plane.XY.offset(z0) * Polygon(
        [(base_x, -half_w_y), (tip_x, 0.0), (base_x, +half_w_y)]
    )
    return extrude(tri, amount=h_z, dir=(0, 0, 1))


def build_reference_components(p: GeoTrickProtoV2Params) -> dict[str, object]:
    """Builds exact physical envelope solids for automated Boolean fit verification."""
    z_lipo_bot = p.bottom_floor_t
    lipo = Location((0.0, 0.0, z_lipo_bot)) * Box(
        p.lipo_env_len_x,
        p.lipo_env_wid_y,
        p.lipo_env_h_z,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )

    # XIAO shifted slightly toward -X (xiao_cx = -6.2) so corners sit cleanly inside Ø40.6mm cavity (r=18.9mm)
    # while USB-C faces -X rear wall with clean recessed access tunnel
    z_xiao_bot = z_lipo_bot + p.lipo_env_h_z + p.shelf_t
    xiao_cx = -6.2
    xiao = Location((xiao_cx, 0.0, z_xiao_bot)) * Box(
        p.xiao_len_x,
        p.xiao_wid_y,
        p.xiao_total_h,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )

    # ESP101 slide switch on +X front perimeter (10.5mm along Y, 4.6mm deep along X)
    # Sits cleanly at X = +16.2..+20.8mm (clear of XIAO x_max=+4.3mm and M3 bosses at y=±15.5mm!)
    sw_cx = 17.5
    sw_cy = 0.0
    sw_z0 = z_xiao_bot + 0.2
    switch = Location((sw_cx, sw_cy, sw_z0)) * Box(
        p.switch_depth_x,
        p.switch_len_y,
        p.switch_h_z,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )

    # 5-Pin Magnetic Pogo Male body inside bottom D-plug
    pogo = Location((-1.2, 0.0, -p.d_plug_h)) * Box(
        p.pogo_len_x,
        p.pogo_wid_y,
        p.pogo_depth_z,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )

    return {
        "lipo_L301525": lipo,
        "xiao_nRF52840_Sense": xiao,
        "switch_ESP101": switch,
        "pogo_5pin_male": pogo,
        "meta": {
            "z_lipo_bot": z_lipo_bot,
            "z_xiao_bot": z_xiao_bot,
            "xiao_cx": xiao_cx,
            "sw_cx": sw_cx,
            "sw_cy": sw_cy,
            "sw_z0": sw_z0,
        },
    }


def build_pod_base(p: GeoTrickProtoV2Params, refs: dict) -> object:
    """
    Part 1: Round GeoTrick Pod Base Chassis (Ø45.0mm, Z from -d_plug_h to base_wall_h + lip_h).
    """
    meta = refs["meta"]
    z_lipo_bot = meta["z_lipo_bot"]
    z_xiao_bot = meta["z_xiao_bot"]
    xiao_cx = meta["xiao_cx"]
    sw_cx = meta["sw_cx"]
    sw_cy = meta["sw_cy"]
    sw_z0 = meta["sw_z0"]
    r_out = p.pod_outer_d / 2.0
    r_in = r_out - p.wall_t

    # 1. Main cylindrical lower shell with ergonomic 1.2mm bottom bevel
    base = Cylinder(
        radius=r_out,
        height=p.base_wall_h,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    bottom_edge = base.edges().sort_by(lambda e: e.center().Z)[0]
    base = chamfer(bottom_edge, length=1.2)

    # 2. Circular alignment lip rising above base_wall_h (notched around 2x M3 bosses at y=±15.5)
    lip_outer = Location((0, 0, p.base_wall_h)) * Cylinder(
        radius=r_out - p.wall_t * 0.52,
        height=p.lip_h,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    lip_inner = Location((0, 0, p.base_wall_h - 0.1)) * Cylinder(
        radius=r_in,
        height=p.lip_h + 0.3,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    lip = lip_outer - lip_inner
    for sy in (-p.screw_y, +p.screw_y):
        boss_clear = Location((p.screw_x, sy, p.base_wall_h - 0.1)) * Cylinder(
            radius=p.screw_boss_r + 0.35,
            height=p.lip_h + 0.4,
            align=(Align.CENTER, Align.CENTER, Align.MIN),
        )
        lip = lip - boss_clear
    base = base + lip

    # 3. Bottom Male Asymmetric D-Plug (Z = -d_plug_h .. 0)
    d_plug = d_keyway_solid(
        diameter=p.d_socket_d - 2.0 * p.d_plug_clearance,
        flat_x=p.d_socket_flat_x - p.d_plug_clearance,
        h_z=p.d_plug_h + 0.5,
        z0=-p.d_plug_h,
    )
    base = base + d_plug

    # 4. Side retention lugs (-Y and +Y) for O-ring / elastic safety band during prototype swings
    for side in (-1, +1):
        ear = Location((0.0, side * (r_out + 0.6), 2.2)) * Box(
            7.0, 2.8, 3.0, align=(Align.CENTER, Align.CENTER, Align.MIN)
        )
        base = base + ear

    # 5. Cut Circular Upper Cavity (from z_xiao_bot upwards)
    upper_cav = Location((0.0, 0.0, z_xiao_bot)) * Cylinder(
        radius=r_in,
        height=p.base_wall_h + p.lip_h - z_xiao_bot + 1.0,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    base = base - upper_cav

    # 6. Cut Top-Loading LiPo Lower Bay (36.0 x 17.0 mm)
    lipo_bay = Location((0.0, 0.0, z_lipo_bot)) * Box(
        p.lipo_env_len_x + 0.5,
        p.lipo_env_wid_y + 0.5,
        z_xiao_bot - z_lipo_bot + 1.0,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    base = base - lipo_bay

    # 7. Add 2x Robust Symmetric M3 Screw Bosses at (0, ±15.5)
    for sy in (-p.screw_y, +p.screw_y):
        boss = Location((p.screw_x, sy, 0.0)) * Cylinder(
            radius=p.screw_boss_r,
            height=p.base_wall_h,
            align=(Align.CENTER, Align.CENTER, Align.MIN),
        )
        base = base + boss

    # 8. Add 4 Rigid XIAO Corner Support Ledges (outside LiPo width, sitting cleanly at z_xiao_bot)
    for dx in (-1, +1):
        for dy in (-1, +1):
            px = xiao_cx + dx * (p.xiao_len_x / 2.0 - 1.2)
            py = dy * (p.xiao_wid_y / 2.0 + 0.5)
            pillar = Location((px, py, z_lipo_bot)) * Box(
                3.2, 2.2, z_xiao_bot - z_lipo_bot, align=(Align.CENTER, Align.CENTER, Align.MIN)
            )
            base = base + pillar

    # 9. Re-ensure zero collision with LiPo & XIAO envelopes
    lipo_clear = Location((0.0, 0.0, z_lipo_bot)) * Box(
        p.lipo_env_len_x + 0.4,
        p.lipo_env_wid_y + 0.4,
        p.lipo_env_h_z + 0.2,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    xiao_clear = Location((xiao_cx, 0.0, z_xiao_bot)) * Box(
        p.xiao_len_x + 2.0 * p.xiao_clearance_xy,
        p.xiao_wid_y + 2.0 * p.xiao_clearance_xy,
        p.xiao_total_h + 1.0,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    base = base - lipo_clear - xiao_clear

    # 10. Cut 2x M3 Self-Tapping Pilot Bores (Ø2.7mm, depth 7.2mm -> fits M3x10mm or M3x12mm!)
    for sy in (-p.screw_y, +p.screw_y):
        bore = Location((p.screw_x, sy, p.base_wall_h - 7.2)) * Cylinder(
            radius=p.m3_tap_bore_d / 2.0,
            height=8.2,
            align=(Align.CENTER, Align.CENTER, Align.MIN),
        )
        base = base - bore

    # 11. Cut 5-Pin Magnetic Pogo Male Pocket + Recessed 0.8mm Floor Wire Channel
    pogo_slot = Location((-1.2, 0.0, -p.d_plug_h - 0.1)) * Box(
        p.pogo_len_x + 0.4,
        p.pogo_wid_y + 0.4,
        p.d_plug_h + p.bottom_floor_t + 0.5,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    pogo_wire_ch = Location((-1.2, 0.0, p.bottom_floor_t - 0.8)) * Box(
        6.0,
        24.0,
        1.0,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    base = base - pogo_slot - pogo_wire_ch

    # 12. Cut Generous USB-C Access Tunnel on -X rear perimeter (fits wide USB-C cable plug boots!)
    usbc_cut = Location((-r_out + 2.0, 0.0, z_xiao_bot - 0.4)) * Box(
        11.0,
        11.6,
        5.8,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    base = base - usbc_cut

    # 13. Cut Recessed ESP101 Switch Pocket + Finger Window on +X Front Edge (Flush Guard!)
    sw_body_cut = Location((sw_cx, sw_cy, sw_z0 - 0.2)) * Box(
        p.switch_depth_x + 0.4,
        p.switch_len_y + 0.4,
        p.switch_h_z + 1.0,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    sw_window = Location((r_out, sw_cy, sw_z0 + 0.4)) * Box(
        6.0,
        p.switch_len_y - 0.6,
        4.2,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    base = base - sw_body_cut - sw_window

    return base


def build_pod_lid(p: GeoTrickProtoV2Params, refs: dict) -> object:
    """
    Part 2: Round GeoTrick Pod Top Lid (Ø45.0mm, Z from base_wall_h to base_wall_h + lid_wall_h).
    Features: beveled aerodynamic top rim, alignment groove, 2x M3 countersunk screw holes,
    top-side PDM mic port (zero LiPo conflict), LED hole, reset pinhole, and '+X_c ▲ FACE' arrow.
    """
    meta = refs["meta"]
    z_split = p.base_wall_h
    z_top = z_split + p.lid_wall_h
    z_xiao_top = meta["z_xiao_bot"] + p.xiao_total_h
    xiao_cx = meta["xiao_cx"]
    sw_cx = meta["sw_cx"]
    sw_cy = meta["sw_cy"]
    sw_z0 = meta["sw_z0"]
    r_out = p.pod_outer_d / 2.0
    r_in = r_out - p.wall_t

    # 1. Main cylindrical upper shell with sleek 1.6mm aerodynamic top chamfer
    lid = Location((0, 0, z_split)) * Cylinder(
        radius=r_out,
        height=p.lid_wall_h,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    top_edge = lid.edges().sort_by(lambda e: e.center().Z)[-1]
    lid = chamfer(top_edge, length=1.6)

    # 2. Hollow interior below roof
    lid_cav = Location((0, 0, z_split - 0.1)) * Cylinder(
        radius=r_in,
        height=p.lid_wall_h - p.top_roof_t + 0.1,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    lid = lid - lid_cav

    # 3. Cut circular alignment groove matching base lip
    groove = Location((0, 0, z_split - 0.1)) * Cylinder(
        radius=r_out - p.wall_t * 0.52 + p.lip_clearance,
        height=p.lip_h + 0.35,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    lid = lid - groove

    # 4. Add 2x Robust M3 Screw Bosses at (0, ±15.5)
    for sy in (-p.screw_y, +p.screw_y):
        boss = Location((p.screw_x, sy, z_split)) * Cylinder(
            radius=p.screw_boss_r,
            height=p.lid_wall_h,
            align=(Align.CENTER, Align.CENTER, Align.MIN),
        )
        lid = lid + boss

    # 5. Add 2 Gentle Hold-Down Ribs clamping XIAO PCB edges from above (rigid IMU coupling)
    rib_z0 = z_xiao_top + 0.25
    rib_h = (z_top - p.top_roof_t) - rib_z0 + 0.2
    if rib_h > 0.2:
        for dy in (-1, +1):
            rib = Location((xiao_cx, dy * (p.xiao_wid_y / 2.0 - 1.2), rib_z0)) * Box(
                10.0, 1.4, rib_h, align=(Align.CENTER, Align.CENTER, Align.MIN)
            )
            lid = lid + rib

    # 6. Guarantee zero collision with XIAO & ESP101 envelopes
    xiao_clear = Location((xiao_cx, 0.0, meta["z_xiao_bot"])) * Box(
        p.xiao_len_x + 2.0 * p.xiao_clearance_xy,
        p.xiao_wid_y + 2.0 * p.xiao_clearance_xy,
        p.xiao_total_h + 0.2,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    sw_clear = Location((sw_cx, sw_cy, sw_z0 - 0.2)) * Box(
        p.switch_depth_x + 0.4,
        p.switch_len_y + 0.4,
        p.switch_h_z + 0.4,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    lid = lid - xiao_clear - sw_clear

    # 7. Cut 2x M3 Clearance Holes (Ø3.4mm) + Flush Counterbores (Ø6.2mm) in Lid
    for sy in (-p.screw_y, +p.screw_y):
        thru = Location((p.screw_x, sy, z_split - 0.2)) * Cylinder(
            radius=p.m3_clearance_d / 2.0,
            height=p.lid_wall_h + 0.5,
            align=(Align.CENTER, Align.CENTER, Align.MIN),
        )
        cbore = Location((p.screw_x, sy, z_top - p.m3_head_cbore_depth)) * Cylinder(
            radius=p.m3_head_cbore_d / 2.0,
            height=p.m3_head_cbore_depth + 0.2,
            align=(Align.CENTER, Align.CENTER, Align.MIN),
        )
        lid = lid - thru - cbore

    # 8. Upper USB-C notch matching base tunnel at -X
    usbc_top = Location((-r_out + 2.0, 0.0, z_split - 0.1)) * Box(
        11.0, 11.6, 2.2, align=(Align.CENTER, Align.CENTER, Align.MIN)
    )
    lid = lid - usbc_top

    # 9. Top-Side PDM Microphone Acoustic Port (Ø2.0mm) directly above XIAO upper-face MP34DT05-A!
    pdm_port = Location((xiao_cx + 3.5, 0.0, z_top - p.top_roof_t - 0.5)) * Cylinder(
        radius=1.0,
        height=p.top_roof_t + 1.0,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    # 10. Charge LED Window (Ø2.4mm) + Reset Pinhole (Ø1.8mm)
    led_port = Location((xiao_cx - 6.5, -3.5, z_top - p.top_roof_t - 0.5)) * Cylinder(
        radius=1.2,
        height=p.top_roof_t + 1.0,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    rst_port = Location((xiao_cx - 6.0, +4.0, z_top - p.top_roof_t - 0.5)) * Cylinder(
        radius=0.9,
        height=p.top_roof_t + 1.0,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    lid = lid - pdm_port - led_port - rst_port

    # 11. Prominent 3D Raised '▲ FACE' Sight Rib & Arrow pointing strictly along +X (+X_c)
    # Embedded 0.3mm into roof to guarantee clean non-coplanar B-Rep union!
    sight_rib = Location((7.0, 0.0, z_top - 0.3)) * Box(
        8.5, 1.8, 1.2, align=(Align.CENTER, Align.CENTER, Align.MIN)
    )
    arrow = face_arrow_prism(
        tip_x=r_out - 2.4,
        base_x=r_out - 8.8,
        half_w_y=3.6,
        z0=z_top - 0.3,
        h_z=1.3,
    )
    lid = lid + sight_rib + arrow

    return lid


def build_butt_cap_mount(p: GeoTrickProtoV2Params) -> object:
    """
    Part 3: Non-Destructive Keyed Magnetic Butt-Cap Mount v2 (Ø28.0mm, Z=0 rests on grip top).
    """
    mount = Cylinder(
        radius=p.mount_outer_d / 2.0,
        height=p.mount_h,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )

    # Smooth rounded centering pin entering factory grip vent hole (Z = -vent_pin_len .. 0)
    pin_cyl_h = p.vent_pin_len - p.vent_pin_d / 2.0
    pin_cyl = Location((0, 0, -pin_cyl_h)) * Cylinder(
        radius=p.vent_pin_d / 2.0,
        height=pin_cyl_h + 0.5,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    pin_tip = Location((0, 0, -pin_cyl_h)) * Sphere(radius=p.vent_pin_d / 2.0)
    mount = mount + pin_cyl + pin_tip

    # Prominent 3D '▲ FACE' alignment arrow protruding at +X (+X_c)
    arrow = face_arrow_prism(
        tip_x=p.mount_outer_d / 2.0 + 3.2,
        base_x=p.mount_outer_d / 2.0 - 2.0,
        half_w_y=3.2,
        z0=0.4,
        h_z=p.mount_h - 0.4,
    )
    mount = mount + arrow

    # Side retention lugs (-Y and +Y) matching pod ears for O-ring / elastic safety band
    for side in (-1, +1):
        lug = Location((0.0, side * (p.mount_outer_d / 2.0 + 0.8), 1.4)) * Box(
            7.0, 2.4, 2.6, align=(Align.CENTER, Align.CENTER, Align.MIN)
        )
        mount = mount + lug

    # Asymmetric Female D-Socket from top
    d_socket = d_keyway_solid(
        diameter=p.d_socket_d,
        flat_x=p.d_socket_flat_x,
        h_z=p.d_socket_depth + 0.2,
        z0=p.mount_h - p.d_socket_depth,
    )
    mount = mount - d_socket

    # 5-Pin Magnetic Pogo Female Pocket + Epoxy Wire-Jumper Chamber
    pogo_and_potting = Location((-1.2, 0.0, p.mount_h - p.d_socket_depth - p.potting_pocket_h)) * Box(
        p.pogo_len_x + 0.4,
        p.pogo_wid_y + 0.4,
        p.potting_pocket_h + 0.4,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    mount = mount - pogo_and_potting

    # Shallow 0.4mm recess on underside for Ø25mm 3M VHB ring
    vhb_outer = Location((0, 0, -0.05)) * Cylinder(
        radius=p.vhb_recess_d / 2.0,
        height=p.vhb_recess_depth + 0.05,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    vhb_inner_keep = Location((0, 0, -0.1)) * Cylinder(
        radius=p.vent_pin_d / 2.0 + 1.8,
        height=p.vhb_recess_depth + 0.2,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    mount = mount - (vhb_outer - vhb_inner_keep)

    return mount


def build_lipo_shield_plate(p: GeoTrickProtoV2Params, refs: dict) -> object:
    """
    Part 4: 0.8mm Drop-In Protective Insulating Plate sitting on top of the LiPo bay
    below the XIAO PCB so bottom BAT+/BAT- solder pads can never puncture the LiPo pouch.
    """
    z_plate = refs["meta"]["z_lipo_bot"] + p.lipo_env_h_z + 0.15
    plate = Location((0.0, 0.0, z_plate)) * Box(
        p.lipo_env_len_x + 0.2,
        p.lipo_env_wid_y + 0.2,
        0.8,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    wire_notch = Location((p.lipo_env_len_x / 2.0 - 1.5, 0.0, z_plate - 0.1)) * Box(
        4.0, 8.0, 1.2, align=(Align.CENTER, Align.CENTER, Align.MIN)
    )
    return plate - wire_notch


def verify_interferences(base, lid, mount, shield, refs: dict, p: GeoTrickProtoV2Params) -> list[str]:
    """Runs exact OpenCASCADE Boolean volume intersection & B-Rep topology checks."""
    report = []

    for label, part in (
        ("pod_base_v2", base),
        ("pod_lid_v2", lid),
        ("butt_cap_mount_v2", mount),
        ("lipo_shield_plate_v2", shield),
    ):
        n_solids = len(part.solids())
        valid = bool(part.is_valid)
        report.append(f"  [BREP] {label:21s}: solids={n_solids}, is_valid={valid}")
        assert n_solids == 1, f"{label} has {n_solids} disconnected solids (expected 1)"
        assert valid, f"{label} failed OpenCASCADE B-Rep validity check"

    for name in ("lipo_L301525", "xiao_nRF52840_Sense", "switch_ESP101", "pogo_5pin_male"):
        comp = refs[name]
        v_base = (base & comp).volume
        v_lid = (lid & comp).volume
        v_shield = (shield & comp).volume
        report.append(
            f"  [FIT]  {name:21s}: base={v_base:.4f}, lid={v_lid:.4f}, shield={v_shield:.4f} mm³"
        )
        assert v_base < 0.01, f"Collision detected between Base and {name}: {v_base:.3f} mm³"
        assert v_lid < 0.01, f"Collision detected between Lid and {name}: {v_lid:.3f} mm³"
        assert v_shield < 0.01, f"Collision detected between Shield and {name}: {v_shield:.3f} mm³"

    v_shells = (base & lid).volume
    report.append(f"  [FIT]  {'base_vs_lid':21s}: overlap={v_shells:.4f} mm³")
    assert v_shells < 0.01, f"Collision detected between Base and Lid: {v_shells:.3f} mm³"

    base_seated = Location((0, 0, p.mount_h)) * base
    v_mount = (base_seated & mount).volume
    report.append(f"  [FIT]  {'pod_vs_mount_seated':21s}: overlap={v_mount:.4f} mm³")
    assert v_mount < 0.01, f"Collision detected between seated Pod Base and Mount: {v_mount:.3f} mm³"

    # Verify both M3 screw bosses are 100% clear of XIAO, LiPo & ESP101 envelopes!
    for sy in (-p.screw_y, +p.screw_y):
        boss = Location((p.screw_x, sy, 0.0)) * Cylinder(
            radius=p.screw_boss_r - 0.1, height=p.base_wall_h, align=(Align.CENTER, Align.CENTER, Align.MIN)
        )
        boss_hit = (
            (boss & refs["xiao_nRF52840_Sense"]).volume
            + (boss & refs["lipo_L301525"]).volume
            + (boss & refs["switch_ESP101"]).volume
        )
        assert boss_hit < 0.001, f"M3 boss at ({p.screw_x},{sy}) encroaches component by {boss_hit:.3f} mm³"
    report.append("  [FIT]  2x_M3_round_bosses   : 100% intact (0.0000 mm³ encroachment)")

    density_g_cm3 = 1.15
    for label, part in (
        ("pod_base_v2", base),
        ("pod_lid_v2", lid),
        ("butt_cap_mount_v2", mount),
        ("lipo_shield_plate_v2", shield),
    ):
        vol_cm3 = part.volume / 1000.0
        mass_g = vol_cm3 * density_g_cm3
        report.append(f"  [MASS] {label:21s}: volume={vol_cm3:.2f} cm³, est_mass={mass_g:.2f} g (PA12/PETG)")
        assert part.volume > 250.0, f"Unexpectedly tiny solid for {label}"

    return report


def render_fit_blueprint_png(out_png: str, p: GeoTrickProtoV2Params, refs: dict) -> None:
    """Generates a clean 2D engineering cutaway blueprint (XZ & XY) for the Round Ø45mm Puck."""
    from PIL import Image, ImageDraw, ImageFont

    W, H = 1400, 780
    img = Image.new("RGB", (W, H), (15, 23, 42))
    draw = ImageDraw.Draw(img)

    font_path_b = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    font_path_r = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    f_title = ImageFont.truetype(font_path_b, 22) if os.path.exists(font_path_b) else ImageFont.load_default()
    f_sub = ImageFont.truetype(font_path_b, 15) if os.path.exists(font_path_b) else ImageFont.load_default()
    f_txt = ImageFont.truetype(font_path_r, 13) if os.path.exists(font_path_r) else ImageFont.load_default()

    r_out = p.pod_outer_d / 2.0
    r_in = r_out - p.wall_t
    meta = refs["meta"]

    draw.text((28, 20), "KINETRA — GeoTrick IMU Prototype v2 ROND (Ø45 × 16 mm • 2x M3 Leroy Merlin)", fill=(248, 250, 252), font=f_title)
    draw.text((28, 52), f"Galet rond 2 demi-coques Ø{p.pod_outer_d:.0f} x {p.base_wall_h + p.lid_wall_h:.0f} mm • 2x Vis M3x12mm (Ø2.7mm) • Port PDM face sup. • 0.00 mm³ collision vérifiée", fill=(148, 163, 184), font=f_txt)

    # --- Panel 1 (Left): Side Cutaway XZ ---
    ox1, oy1, sc1 = 350, 500, 10.5

    def xz(x_mm: float, z_mm: float) -> tuple[float, float]:
        return (ox1 + x_mm * sc1, oy1 - z_mm * sc1)

    draw.rectangle((24, 90, 686, 750), outline=(51, 65, 85), width=2)
    draw.text((40, 102), "VUE EN COUPE XZ (Galet Rond sur Embase & Grip) — +X → ▲ FACE", fill=(56, 189, 248), font=f_sub)

    draw.line([xz(-26, 0), xz(26, 0)], fill=(100, 116, 139), width=2)
    draw.text(xz(-25, -1.8), "Sommet du Grip", fill=(148, 163, 184), font=f_txt)

    draw.rectangle([xz(-p.vent_pin_d / 2, 0), xz(+p.vent_pin_d / 2, -p.vent_pin_len)], fill=(71, 85, 105), outline=(148, 163, 184), width=2)
    draw.text(xz(2.5, -6.5), f"Pion lisse Ø{p.vent_pin_d:.1f} x {p.vent_pin_len:.0f} mm", fill=(203, 213, 225), font=f_txt)

    draw.rectangle([xz(-p.mount_outer_d / 2, p.mount_h), xz(+p.mount_outer_d / 2, 0)], fill=(30, 58, 138), outline=(96, 165, 250), width=2)
    draw.polygon([xz(p.mount_outer_d / 2, p.mount_h), xz(p.mount_outer_d / 2 + 3.2, p.mount_h * 0.5), xz(p.mount_outer_d / 2, 0.4)], fill=(250, 204, 21))

    zm = p.mount_h
    draw.rectangle([xz(-r_out, zm + p.base_wall_h), xz(+r_out, zm)], fill=(30, 41, 59), outline=(148, 163, 184), width=2)
    draw.rectangle([xz(-p.d_socket_d / 2 + 0.25, zm), xz(p.d_socket_flat_x - 0.25, zm - p.d_plug_h)], fill=(51, 65, 85), outline=(226, 232, 240), width=2)
    z_top = zm + p.base_wall_h + p.lid_wall_h
    draw.rectangle([xz(-r_out, z_top), xz(+r_out, zm + p.base_wall_h)], fill=(15, 118, 110), outline=(45, 212, 191), width=2)

    # Pogo 5p
    draw.rectangle([xz(-1.2 - p.pogo_len_x / 2, zm + 0.8), xz(-1.2 + p.pogo_len_x / 2, zm - p.d_plug_h)], fill=(234, 179, 8), outline=(254, 240, 138), width=2)

    # LiPo
    zl0 = zm + meta["z_lipo_bot"]
    draw.rectangle([xz(-p.lipo_env_len_x / 2, zl0 + p.lipo_env_h_z), xz(+p.lipo_env_len_x / 2, zl0)], fill=(180, 83, 9), outline=(251, 191, 36), width=2)
    draw.text(xz(-12, zl0 + 2.8), "LiPo L301525 (35.5 x 16.5)", fill=(254, 243, 199), font=f_txt)

    # XIAO
    zx0 = zm + meta["z_xiao_bot"]
    xc = meta["xiao_cx"]
    draw.rectangle([xz(xc - p.xiao_len_x / 2, zx0 + p.xiao_total_h), xz(xc + p.xiao_len_x / 2, zx0)], fill=(22, 101, 52), outline=(74, 222, 128), width=2)
    draw.text(xz(xc - 9.0, zx0 + 3.4), "XIAO nRF52840", fill=(220, 252, 231), font=f_txt)

    # ESP101 on +X front
    sw_cx, sw_z0 = meta["sw_cx"], zm + meta["sw_z0"]
    draw.rectangle([xz(sw_cx - p.switch_depth_x / 2, sw_z0 + p.switch_h_z), xz(sw_cx + p.switch_depth_x / 2, sw_z0)], fill=(126, 34, 206), outline=(216, 180, 254), width=2)

    # Top PDM port
    draw.rectangle([xz(xc + 2.5, z_top + 0.2), xz(xc + 4.5, z_top - p.top_roof_t)], fill=(244, 63, 94))
    draw.text(xz(xc - 5.0, z_top + 3.8), "Port PDM Ø2mm", fill=(251, 113, 133), font=f_txt)
    draw.polygon([xz(r_out - 9.0, z_top), xz(r_out - 2.6, z_top + 1.0), xz(r_out - 9.0, z_top + 1.0)], fill=(250, 204, 21))
    draw.text(xz(9.0, z_top + 3.8), "▲ FACE (+X_c)", fill=(250, 204, 21), font=f_sub)

    # --- Panel 2 (Right): Top View XY Inside Round Ø45mm Puck ---
    ox2, oy2, sc2 = 1043, 420, 10.5

    def xy(x_mm: float, y_mm: float) -> tuple[float, float]:
        return (ox2 + x_mm * sc2, oy2 - y_mm * sc2)

    draw.rectangle((710, 90, 1376, 750), outline=(51, 65, 85), width=2)
    draw.text((726, 102), "VUE DE DESSUS XY — Galet Rond Ø45 mm (2x Vis M3 Leroy Merlin)", fill=(56, 189, 248), font=f_sub)

    # Outer & inner circles
    draw.ellipse([xy(-r_out, r_out), xy(r_out, -r_out)], fill=(30, 41, 59), outline=(148, 163, 184), width=3)
    draw.ellipse([xy(-r_in, r_in), xy(r_in, -r_in)], outline=(71, 85, 105), width=2)

    # LiPo footprint
    draw.rectangle([xy(-p.lipo_env_len_x / 2, p.lipo_env_wid_y / 2), xy(p.lipo_env_len_x / 2, -p.lipo_env_wid_y / 2)], fill=(120, 53, 15), outline=(251, 191, 36), width=2)
    # XIAO footprint
    draw.rectangle([xy(xc - p.xiao_len_x / 2, p.xiao_wid_y / 2), xy(xc + p.xiao_len_x / 2, -p.xiao_wid_y / 2)], fill=(20, 83, 45), outline=(74, 222, 128), width=2)
    draw.text(xy(xc - 8.5, 1.5), "XIAO 21x17.5", fill=(220, 252, 231), font=f_sub)

    # ESP101 footprint on +X
    draw.rectangle([xy(sw_cx - p.switch_depth_x / 2, p.switch_len_y / 2), xy(sw_cx + p.switch_depth_x / 2, -p.switch_len_y / 2)], fill=(126, 34, 206), outline=(216, 180, 254), width=2)
    draw.text(xy(10.0, -7.2), "ESP101", fill=(216, 180, 254), font=f_txt)

    # 2x Symmetric M3 screws at (0, ±15.5)
    for sy in (-p.screw_y, +p.screw_y):
        cx, cy = xy(p.screw_x, sy)
        r_px = p.screw_boss_r * sc2
        draw.ellipse((cx - r_px, cy - r_px, cx + r_px, cy + r_px), fill=(180, 130, 50), outline=(253, 224, 71), width=2)
        draw.ellipse((cx - 1.5 * sc2, cy - 1.5 * sc2, cx + 1.5 * sc2, cy + 1.5 * sc2), fill=(15, 23, 42))

    # Top arrow +X
    draw.polygon([xy(r_out - 9.0, 3.4), xy(r_out - 2.6, 0.0), xy(r_out - 9.0, -3.4)], fill=(250, 204, 21))
    draw.text(xy(-22.0, -25.5), f"Galet Rond Ø{p.pod_outer_d:.0f} × {p.base_wall_h + p.lid_wall_h:.0f} mm • 2x Vis M3x12mm • 0,00 mm³ conflit!", fill=(253, 224, 71), font=f_txt)

    img.save(out_png)


def main() -> None:
    out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "v2")
    os.makedirs(out_dir, exist_ok=True)

    p = GeoTrickProtoV2Params()
    refs = build_reference_components(p)

    print("[Kinetra CAD v2 ROUND] Building B-Rep solids with build123d / OpenCASCADE...")
    base = build_pod_base(p, refs)
    lid = build_pod_lid(p, refs)
    mount = build_butt_cap_mount(p)
    shield = build_lipo_shield_plate(p, refs)

    print("[Kinetra CAD v2 ROUND] Running exact Boolean interference & B-Rep topology checks...")
    for line in verify_interferences(base, lid, mount, shield, refs, p):
        print(line)

    exports = [
        ("geotrick_pod_base_v2", base),
        ("geotrick_pod_lid_v2", lid),
        ("geotrick_butt_cap_mount_v2", mount),
        ("geotrick_lipo_shield_plate_v2", shield),
    ]
    for name, solid in exports:
        step_path = os.path.join(out_dir, f"{name}.step")
        stl_path = os.path.join(out_dir, f"{name}.stl")
        export_step(solid, step_path)
        export_stl(solid, stl_path, tolerance=0.02, angular_tolerance=0.1)
        print(f"  [OUT] {os.path.relpath(step_path)} & .stl")

    pod_offset = Location((0, 0, p.mount_h))
    assembly = Compound(
        label="GeoTrick_Proto_V2_Round_Assembly",
        children=[
            mount,
            pod_offset * base,
            pod_offset * shield,
            pod_offset * lid,
            pod_offset * refs["lipo_L301525"],
            pod_offset * refs["xiao_nRF52840_Sense"],
            pod_offset * refs["switch_ESP101"],
            pod_offset * refs["pogo_5pin_male"],
        ],
    )
    asm_step = os.path.join(out_dir, "geotrick_full_assembly_v2.step")
    export_step(assembly, asm_step)
    print(f"  [OUT] {os.path.relpath(asm_step)}")

    bp_png = os.path.join(out_dir, "cad_v2_blueprint.png")
    render_fit_blueprint_png(bp_png, p, refs)
    print(f"  [OUT] {os.path.relpath(bp_png)}")


if __name__ == "__main__":
    main()
