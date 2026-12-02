"""
Kinetra — GeoTrick IMU Prototype v2 ROUND PUCK Parametric B-Rep CAD (build123d / OpenCASCADE)
Specification: specs/01-hardware-imu-shaft.md §2 & ADR-0007

Design Philosophy (Prototype v2 Round — "Everything Fits First" & 100% Leroy Merlin M3):
- Sleek symmetric ROUND puck (Ø45.0 mm x 16.0 mm) matching the circular geometry of the golf grip
- Serviceable 2-piece enclosure (Base Chassis + Top Lid) fastened by 2x M3x12mm screws (direct plastic tap Ø2.7mm, zero brass inserts!)
- Generous internal clearances for hand-soldered 0.20mm² wires, XIAO castellated pads, LiPo L301525 + PCM/wires, ESP101 slide switch, and 5-pin magnetic pogo connector
- Drop-in 1.0mm protective shield plate isolating the LiPo pouch from XIAO bottom solder pads (BAT+/BAT-)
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
    shelf_t: float = 1.4            # Clearance between LiPo top and XIAO bottom (houses the shield plate)
    shield_plate_t: float = 1.0     # SLS/MJF minimum wall is ~0.8-1.0mm -> 1.0mm (0.15 below + 0.25 above in the shelf)
    top_roof_t: float = 2.2

    # Vertical stackup (Z = 0 at bottom face of Base Chassis resting on Mount top)
    base_wall_h: float = 10.0       # Base height above Z=0
    lid_wall_h: float = 6.0         # Lid height above split line (total pod height = 16.0 mm)
    lip_h: float = 1.0              # Alignment lip height
    lip_clearance: float = 0.40     # Radial lip/groove clearance (SLS/MJF assembly guideline ~0.4mm)
    lid_groove_wall_t: float = 0.9  # Lid skirt left outside the groove: the clearance is taken from the lip, not the skirt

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
    d_plug_clearance: float = 0.40  # Radial clearance (SLS/MJF assembly guideline ~0.4mm)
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
        radius=r_out - p.lid_groove_wall_t - p.lip_clearance,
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
        radius=r_out - p.lid_groove_wall_t,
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

    # Pogo male body runs past the D-plug circle at -X (corners at r≈9.6mm > socket r=9.2mm):
    # open a matching notch in the socket wall so the seated pod does not hit the mount.
    pogo_notch = Location((-1.2, 0.0, p.mount_h - p.d_socket_depth - 0.1)) * Box(
        p.pogo_len_x + 2.0 * p.d_plug_clearance,
        p.pogo_wid_y + 2.0 * p.d_plug_clearance,
        p.d_socket_depth + 0.3,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    mount = mount - pogo_notch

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
    Part 4: Drop-In (shield_plate_t, 1.0mm) Protective Insulating Plate sitting on top of the LiPo bay
    below the XIAO PCB so bottom BAT+/BAT- solder pads can never puncture the LiPo pouch.
    """
    z_plate = refs["meta"]["z_lipo_bot"] + p.lipo_env_h_z + 0.15
    plate = Location((0.0, 0.0, z_plate)) * Box(
        p.lipo_env_len_x + 0.2,
        p.lipo_env_wid_y + 0.2,
        p.shield_plate_t,
        align=(Align.CENTER, Align.CENTER, Align.MIN),
    )
    wire_notch = Location((p.lipo_env_len_x / 2.0 - 1.5, 0.0, z_plate - 0.1)) * Box(
        4.0, 8.0, p.shield_plate_t + 0.4, align=(Align.CENTER, Align.CENTER, Align.MIN)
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

    # Plate must stay clear of the XIAO above it (thicker 1.0mm plate) and clearances must hold.
    z_plate_top = refs["meta"]["z_lipo_bot"] + p.lipo_env_h_z + 0.15 + p.shield_plate_t
    gap_xiao = refs["meta"]["z_xiao_bot"] - z_plate_top
    report.append(f"  [FIT]  {'shield_to_xiao_gap':21s}: {gap_xiao:.2f} mm (plate {p.shield_plate_t:.1f} mm)")
    assert gap_xiao >= 0.2, f"Shield plate too close to XIAO: {gap_xiao:.2f} mm"
    skirt = p.lid_groove_wall_t
    lip_w = (p.pod_outer_d / 2.0 - p.lid_groove_wall_t - p.lip_clearance) - (p.pod_outer_d / 2.0 - p.wall_t)
    report.append(f"  [FIT]  {'lip_groove':21s}: clearance={p.lip_clearance:.2f} mm, lip={lip_w:.2f} mm, lid skirt={skirt:.2f} mm")
    assert lip_w >= 0.8 and skirt >= 0.8, "Lip or lid skirt thinner than SLS minimum wall (0.8 mm)"
    pogo_seated = Location((0, 0, p.mount_h)) * refs["pogo_5pin_male"]
    v_pogo_mount = (pogo_seated & mount).volume
    report.append(f"  [FIT]  {'pogo_vs_mount_seated':21s}: overlap={v_pogo_mount:.4f} mm³")
    assert v_pogo_mount < 0.01, f"Pogo male body collides with seated Mount: {v_pogo_mount:.3f} mm³"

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


def render_fit_blueprint_png(out_png: str, p: GeoTrickProtoV2Params, refs: dict, parts: dict) -> None:
    """
    Schéma de contrôle en VRAIES coupes de la CAO (intersection des solides avec un plan) :
    coupe XZ (axe flèche ▲), coupe YZ (axe des vis) et 3 détails à fort grossissement
    (jeu lèvre/rainure, jeu du plot en D, plaque isolante sous la carte).
    """
    from PIL import Image, ImageDraw, ImageFont
    from build123d import Rectangle

    W, H = 1600, 1000
    img = Image.new("RGB", (W, H), (11, 17, 30))
    d = ImageDraw.Draw(img)
    fb = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
    fr = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
    F = lambda path, s: ImageFont.truetype(path, s) if os.path.exists(path) else ImageFont.load_default()
    f_title, f_head, f_txt, f_small = F(fb, 26), F(fb, 17), F(fr, 15), F(fr, 13)

    mh = p.mount_h
    pod = Location((0, 0, mh))
    solids = [  # (nom, solide en repère assemblage, couleur)
        ("Embase", parts["mount"], (37, 99, 235)),
        ("Coque inférieure", pod * parts["base"], (71, 85, 105)),
        ("Plaque isolante", pod * parts["shield"], (241, 245, 249)),
        ("Couvercle", pod * parts["lid"], (13, 148, 136)),
    ]
    comps = [
        ("Batterie LiPo", pod * refs["lipo_L301525"], (234, 88, 12)),
        ("Carte XIAO", pod * refs["xiao_nRF52840_Sense"], (22, 163, 74)),
        ("Interrupteur", pod * refs["switch_ESP101"], (147, 51, 234)),
        ("Connecteur 5 broches", pod * refs["pogo_5pin_male"], (234, 179, 8)),
    ]

    def cut(shape, plane):
        sec = shape & (plane * Rectangle(400, 400))
        return sec.faces() if sec is not None else []

    def draw_section(dr, plane, axis, view, edges=True):
        """Dessine la coupe sur `dr`. view = (x0, z0, échelle px/mm, ox, oy) ; axis = 0 pour X, 1 pour Y."""
        x0, z0, s, ox, oy = view

        def P(v):
            u = v.X if axis == 0 else v.Y
            return (ox + (u - x0) * s, oy - (v.Z - z0) * s)

        for _name, shape, col in solids + comps:
            for face in cut(shape, plane):
                verts, tris = face.tessellate(0.02)
                for t in tris:
                    dr.polygon([P(verts[i]) for i in t], fill=col)
                if edges:
                    for e in face.edges():
                        pts = [P(e.position_at(i / 24)) for i in range(25)]
                        dr.line(pts, fill=(226, 232, 240), width=1)

    def grip(dr, view, half_w):
        x0, z0, s, ox, oy = view
        gx0, gx1 = ox + (-half_w - x0) * s, ox + (half_w - x0) * s
        dr.rectangle([gx0, oy - (0 - z0) * s, gx1, oy - (-14 - z0) * s], fill=(30, 33, 40), outline=(90, 98, 112))

    def clipped(x, y, w, h, fn):
        """Dessine fn(draw) sur une image de la taille du cadre (rien ne déborde), puis la colle."""
        sub = Image.new("RGB", (w - 4, h - 44), (11, 17, 30))
        fn(ImageDraw.Draw(sub))
        img.paste(sub, (x + 2, y + 42))

    def panel(x, y, w, h, title):
        d.rounded_rectangle([x, y, x + w, y + h], radius=10, outline=(51, 65, 85), width=2)
        d.text((x + 16, y + 12), title, font=f_head, fill=(125, 211, 252))

    def dim(a, b, text, color=(250, 204, 21), side=-1, horizontal=True):
        (ax, ay), (bx, by) = a, b
        d.line([a, b], fill=color, width=2)
        for (px_, py_) in (a, b):
            if horizontal:
                d.line([(px_, py_ - 7), (px_, py_ + 7)], fill=color, width=2)
            else:
                d.line([(px_ - 7, py_), (px_ + 7, py_)], fill=color, width=2)
        tx, ty = (ax + bx) / 2, (ay + by) / 2
        if horizontal:
            d.text((tx, ty + side * 16), text, font=f_txt, fill=color, anchor="mm")
        else:
            d.text((tx + 12, ty), text, font=f_txt, fill=color, anchor="lm")

    z_top = mh + p.base_wall_h + p.lid_wall_h
    d.text((30, 20), f"KINETRA — GeoTrick v2 : coupes réelles de la CAO (Ø{p.pod_outer_d:.0f} × {p.base_wall_h + p.lid_wall_h:.0f} mm, sur embase)", font=f_title, fill=(248, 250, 252))
    d.text((30, 56), f"Jeux d'emboîtement {p.d_plug_clearance:.2f} mm (plot en D) et {p.lip_clearance:.2f} mm (lèvre) · plaque isolante {p.shield_plate_t:.1f} mm · parois mini 0,9 mm · collisions 0,0000 mm³ (OpenCASCADE)", font=f_txt, fill=(148, 163, 184))

    # --- Coupe XZ (y = 0) : axe de la flèche ▲ FACE
    panel(25, 90, 760, 520, "COUPE XZ — par l'axe de la flèche ▲ (vers la cible →)")
    vxz = (-26.0, -7.5, 13.0, 40, 435)
    clipped(25, 90, 760, 520, lambda dr: (grip(dr, vxz, 13.8), draw_section(dr, Plane.XZ, 0, vxz)))
    x0, z0, s, ox, oy = vxz
    ox, oy = ox + 27, oy + 132
    PX = lambda x, z: (ox + (x - x0) * s, oy - (z - z0) * s)
    d.text(PX(-26, -6), "grip", font=f_small, fill=(148, 163, 184))
    d.text(PX(9.0, z_top + 2.6), "▲ FACE →", font=f_txt, fill=(250, 204, 21))

    # --- Coupe YZ (x = 0) : axe des 2 vis
    panel(800, 90, 775, 520, "COUPE YZ — par l'axe des 2 vis M3 × 12")
    vyz = (-26.0, -7.5, 13.0, 45, 435)
    clipped(800, 90, 775, 520, lambda dr: (grip(dr, vyz, 13.8), draw_section(dr, Plane.YZ, 1, vyz)))
    x0, z0, s, ox, oy = vyz
    ox, oy = ox + 802, oy + 132
    PY = lambda y, z: (ox + (y - x0) * s, oy - (z - z0) * s)
    for sy in (-p.screw_y, p.screw_y):  # vis (non modélisées dans la CAO) dessinées en gris acier
        head_top = z_top - p.m3_head_cbore_depth + 2.2
        for (ya, za), (yb, zb) in (((sy - 1.5, z_top - p.m3_head_cbore_depth - 12.0), (sy + 1.5, z_top - p.m3_head_cbore_depth)),
                                   ((sy - 2.75, z_top - p.m3_head_cbore_depth), (sy + 2.75, head_top))):
            (x1, y1), (x2, y2) = PY(ya, za), PY(yb, zb)
            d.rectangle([min(x1, x2), min(y1, y2), max(x1, x2), max(y1, y2)], outline=(203, 213, 225), width=2)
    d.text(PY(p.screw_y + 3.5, z_top + 1.4), "vis M3", font=f_small, fill=(203, 213, 225))

    # légende
    lx, ly = 30, 625
    for i, (name, _s, col) in enumerate(solids + comps):
        cx = lx + (i % 4) * 300
        cy = ly + (i // 4) * 26
        d.rectangle([cx, cy, cx + 18, cy + 16], fill=col, outline=(226, 232, 240))
        d.text((cx + 26, cy - 1), name, font=f_txt, fill=(226, 232, 240))

    # --- Détails à fort grossissement
    def detail(x, y, w, h, title, plane, axis, cx, cz, scale, notes):
        panel(x, y, w, h, title)
        view = (cx - (w / 2 - 10) / scale, cz - (h / 2 - 30) / scale, scale, 8, h - 52)
        clipped(x, y, w, h, lambda dr: draw_section(dr, plane, axis, view))
        vx0, vz0, sc, vox, voy = view
        Q = lambda u, z: (x + 2 + vox + (u - vx0) * sc, y + 42 + voy - (z - vz0) * sc)
        for fn in notes:
            fn(Q)

    r_out = p.pod_outer_d / 2.0
    lip_r = r_out - p.lid_groove_wall_t - p.lip_clearance
    groove_r = r_out - p.lid_groove_wall_t
    z_split = mh + p.base_wall_h
    dy0 = 685
    detail(25, dy0, 500, 300, "DÉTAIL A — lèvre / rainure, coupe YZ (× 50)", Plane.YZ, 1, 21.0, z_split + 0.6, 50.0, [
        lambda Q: dim(Q(lip_r, z_split + 0.5), Q(groove_r, z_split + 0.5), f"jeu {p.lip_clearance:.1f}", side=-1),
        lambda Q: dim(Q(groove_r, z_split + 1.7), Q(r_out, z_split + 1.7), f"{p.lid_groove_wall_t:.1f}", color=(148, 163, 184), side=-1),
        lambda Q: dim(Q(r_out - p.wall_t, z_split + 0.25), Q(lip_r, z_split + 0.25), f"lèvre {lip_r - (r_out - p.wall_t):.1f}", color=(148, 163, 184), side=1),
    ])
    plug_flat = p.d_socket_flat_x - p.d_plug_clearance
    plane_b = Plane(origin=(0, 3.5, 0), x_dir=(1, 0, 0), z_dir=(0, 1, 0))  # hors du logement du connecteur
    detail(545, dy0, 500, 300, "DÉTAIL B — méplat du plot en D (× 40)", plane_b, 0, 7.0, mh - 1.8, 40.0, [
        lambda Q: dim(Q(plug_flat, mh - 1.5), Q(p.d_socket_flat_x, mh - 1.5), f"jeu {p.d_plug_clearance:.1f}", side=-1),
    ])
    z_pl = mh + p.bottom_floor_t + p.lipo_env_h_z + 0.15
    detail(1065, dy0, 510, 300, "DÉTAIL C — plaque isolante sous la carte (× 40)", Plane.XZ, 0, 2.0, z_pl + 0.6, 40.0, [
        lambda Q: dim(Q(4.6, z_pl), Q(4.6, z_pl + p.shield_plate_t), f"plaque {p.shield_plate_t:.1f}", horizontal=False),
        lambda Q: dim(Q(-1.0, z_pl + p.shield_plate_t), Q(-1.0, z_pl + p.shield_plate_t + 0.25), "0,25", horizontal=False),
    ])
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
    render_fit_blueprint_png(bp_png, p, refs, {"base": base, "lid": lid, "mount": mount, "shield": shield})
    print(f"  [OUT] {os.path.relpath(bp_png)}")


if __name__ == "__main__":
    main()
