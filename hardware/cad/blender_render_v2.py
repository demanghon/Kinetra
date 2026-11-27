"""
Kinetra — Blender 5.x Studio Cycles Assembly Animation Script
Usage:
    /snap/bin/blender --background --python hardware/cad/blender_render_v2.py
Optional env vars:
    BLENDER_PREVIEW_ONLY=1   (renders only 2 preview PNGs: exploded + assembled)
    BLENDER_SAMPLES=24       (Cycles samples per frame, denoised via OpenImageDenoise)

Imports the exact B-Rep STL files from hardware/cad/v2/, builds studio materials for all
4 printable parts + XIAO nRF52840 Sense + LiPo L301525 + ESP101 + 4x M3x12mm steel screws
+ golf grip top, renders denoised Cycles PNG frames, and encodes H.264 MP4 via ffmpeg.
"""

import math
import os
import subprocess
import sys
import tempfile
import bpy

CAD_DIR = os.path.dirname(os.path.abspath(__file__))
V2_DIR = os.path.join(CAD_DIR, "v2")

PREVIEW_ONLY = ("--preview" in sys.argv) or (os.environ.get("BLENDER_PREVIEW_ONLY", "0") == "1")
SAMPLES = 12 if "--fast" in sys.argv else int(os.environ.get("BLENDER_SAMPLES", "12"))


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_material(
    name: str,
    rgba: tuple[float, float, float, float],
    roughness: float = 0.35,
    metallic: float = 0.0,
    coat: float = 0.0,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    return mat


def import_stl_part(filename: str, name: str, mat, z_base_mm: float = 0.0):
    filepath = os.path.join(V2_DIR, filename)
    bpy.ops.wm.stl_import(filepath=filepath)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (0.001, 0.001, 0.001)  # mm -> meters
    obj.location = (0.0, 0.0, z_base_mm * 0.001)
    obj.data.materials.append(mat)
    # Apply smooth-by-angle / flat sharp look cleanly
    for poly in obj.data.polygons:
        poly.use_smooth = False
    return obj


def add_box(name: str, cx_mm: float, cy_mm: float, z0_mm: float, sx_mm: float, sy_mm: float, sz_mm: float, mat):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(cx_mm * 0.001, cy_mm * 0.001, (z0_mm + sz_mm / 2.0) * 0.001))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (sx_mm * 0.001, sy_mm * 0.001, sz_mm * 0.001)
    obj.data.materials.append(mat)
    return obj


def add_cylinder(name: str, cx_mm: float, cy_mm: float, z0_mm: float, r_mm: float, h_mm: float, mat, verts: int = 32):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=verts,
        radius=r_mm * 0.001,
        depth=h_mm * 0.001,
        location=(cx_mm * 0.001, cy_mm * 0.001, (z0_mm + h_mm / 2.0) * 0.001),
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def set_linear_or_bezier_z_anim(obj, dz_mm: float, f_start: int, f_end: int):
    z_final = obj.location.z
    obj.location.z = z_final + dz_mm * 0.001
    obj.keyframe_insert(data_path="location", index=2, frame=1)
    obj.keyframe_insert(data_path="location", index=2, frame=f_start)
    obj.location.z = z_final
    obj.keyframe_insert(data_path="location", index=2, frame=f_end)


def setup_world_studio(scene):
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    nt = world.node_tree
    bg = nt.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.03, 0.045, 0.075, 1.0)
        bg.inputs["Strength"].default_value = 0.22


def main():
    clear_scene()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = SAMPLES
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.04
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2

    scene.render.resolution_x = 960
    scene.render.resolution_y = 540
    scene.render.resolution_percentage = 100
    scene.render.fps = 20
    scene.frame_start = 1
    scene.frame_end = 80  # 4.0 seconds @ 20 FPS (crisp, fast Cycles animation)
    scene.render.image_settings.file_format = "PNG"

    # Nice filmic/AgX tone mapping
    try:
        scene.view_settings.view_transform = "AgX"
    except Exception:
        scene.view_settings.view_transform = "Filmic"
    scene.view_settings.exposure = 0.0

    setup_world_studio(scene)

    # Studio Materials (rich, saturated industrial prototype colors)
    m_grip = make_material("Grip_Rubber", (0.025, 0.028, 0.035, 1.0), roughness=0.82)
    m_mount = make_material("Mount_PETG_Blue", (0.04, 0.22, 0.72, 1.0), roughness=0.35, coat=0.12)
    m_base = make_material("Base_PETG_Carbon", (0.055, 0.068, 0.088, 1.0), roughness=0.40, coat=0.08)
    m_lipo = make_material("LiPo_SilverAmber", (0.82, 0.36, 0.03, 1.0), roughness=0.28, metallic=0.45)
    m_shield = make_material("Shield_MatteWhite", (0.76, 0.80, 0.85, 1.0), roughness=0.42)
    m_pcb = make_material("XIAO_PCB_Green", (0.02, 0.30, 0.10, 1.0), roughness=0.32, coat=0.15)
    m_metal = make_material("Steel_Brushed", (0.75, 0.78, 0.82, 1.0), roughness=0.24, metallic=0.92)
    m_switch = make_material("Switch_ESP101", (0.36, 0.08, 0.68, 1.0), roughness=0.35)
    m_lid = make_material("Lid_PETG_Teal", (0.015, 0.42, 0.38, 1.0), roughness=0.32, coat=0.15)
    m_floor = make_material("Studio_Floor", (0.018, 0.024, 0.040, 1.0), roughness=0.60)

    # Studio Backdrop Floor (below grip)
    bpy.ops.mesh.primitive_plane_add(size=1.2, location=(0.0, 0.0, -0.028))
    floor = bpy.context.active_object
    floor.data.materials.append(m_floor)

    # Golf Grip Top Cylinder (reference)
    add_cylinder("GolfGripTop", 0.0, 0.0, -28.0, 13.8, 28.0, m_grip, verts=48)

    # 1. Exact B-Rep Printable Parts (STL)
    mount_h = 7.4
    mount = import_stl_part("geotrick_butt_cap_mount_v2.stl", "ButtCapMount", m_mount, 0.0)
    base = import_stl_part("geotrick_pod_base_v2.stl", "PodBase", m_base, mount_h)
    shield = import_stl_part("geotrick_lipo_shield_plate_v2.stl", "LiPoShield", m_shield, mount_h)
    lid = import_stl_part("geotrick_pod_lid_v2.stl", "PodLid", m_lid, mount_h)

    # 2. Internal Electronics (matching Round Puck Ø45mm GeoTrickProtoV2Params)
    z_lipo = mount_h + 2.0
    z_xiao = mount_h + 7.0
    xiao_cx = -6.2
    sw_cx, sw_cy, sw_z0 = 17.5, 0.0, z_xiao + 0.2

    lipo = add_box("LiPo_L301525", 0.0, 0.0, z_lipo, 35.0, 16.0, 3.2, m_lipo)
    xiao_pcb = add_box("XIAO_PCB", xiao_cx, 0.0, z_xiao, 21.0, 17.5, 1.6, m_pcb)
    xiao_usbc = add_box("XIAO_USBC", xiao_cx - 7.5, 0.0, z_xiao + 1.6, 7.5, 8.9, 3.0, m_metal)
    xiao_shield = add_box("XIAO_RFShield", xiao_cx + 2.0, 0.0, z_xiao + 1.6, 10.5, 10.5, 2.2, m_metal)
    xiao_usbc.parent = xiao_pcb
    xiao_usbc.matrix_parent_inverse = xiao_pcb.matrix_world.inverted()
    xiao_shield.parent = xiao_pcb
    xiao_shield.matrix_parent_inverse = xiao_pcb.matrix_world.inverted()

    sw = add_box("Switch_ESP101", sw_cx, sw_cy, sw_z0, 4.2, 10.0, 4.4, m_switch)

    # 3. 2x Symmetric M3x12mm Stainless Steel Screws (Leroy Merlin) at (0, ±15.5)
    screws_parent = bpy.data.objects.new("M3ScrewsGroup", None)
    scene.collection.objects.link(screws_parent)
    screws_parent.location = (0.0, 0.0, 0.0)
    for idx, (sx, sy) in enumerate([(0.0, -15.5), (0.0, 15.5)]):
        sh = add_cylinder(f"M3_Shaft_{idx}", sx, sy, mount_h + 4.2, 1.5, 11.4, m_metal, verts=20)
        hd = add_cylinder(f"M3_Head_{idx}", sx, sy, mount_h + 13.8, 2.8, 2.2, m_metal, verts=24)
        sh.parent = screws_parent
        hd.parent = screws_parent

    # 4. Smooth Exploded -> Assembled Keyframes (tight vertical stack so all 7 layers + M3 heads stay in frame!)
    set_linear_or_bezier_z_anim(base, 10.0, 6, 18)
    set_linear_or_bezier_z_anim(lipo, 18.0, 14, 26)
    set_linear_or_bezier_z_anim(shield, 24.0, 20, 32)
    set_linear_or_bezier_z_anim(xiao_pcb, 30.0, 24, 36)
    set_linear_or_bezier_z_anim(sw, 30.0, 24, 36)
    set_linear_or_bezier_z_anim(lid, 39.0, 32, 46)
    set_linear_or_bezier_z_anim(screws_parent, 47.0, 40, 52)

    # 5. Camera Orbit Turntable
    pivot = bpy.data.objects.new("CameraPivot", None)
    scene.collection.objects.link(pivot)
    pivot.location = (0.0, 0.0, 0.030)
    pivot.keyframe_insert(data_path="location", index=2, frame=1)
    pivot.location = (0.0, 0.0, 0.014)
    pivot.keyframe_insert(data_path="location", index=2, frame=54)
    pivot.keyframe_insert(data_path="location", index=2, frame=80)

    cam_data = bpy.data.cameras.new("StudioCam")
    cam_data.lens = 52.0
    cam = bpy.data.objects.new("StudioCam", cam_data)
    scene.collection.objects.link(cam)
    cam.parent = pivot
    cam.location = (0.165, -0.165, 0.095)
    track = cam.constraints.new(type="TRACK_TO")
    track.target = pivot
    track.track_axis = "TRACK_NEGATIVE_Z"
    track.up_axis = "UP_Y"
    scene.camera = cam

    pivot.rotation_euler = (0.0, 0.0, math.radians(-25.0))
    pivot.keyframe_insert(data_path="rotation_euler", index=2, frame=1)
    pivot.rotation_euler = (0.0, 0.0, math.radians(335.0))
    pivot.keyframe_insert(data_path="rotation_euler", index=2, frame=80)

    cam.location = (0.165, -0.165, 0.095)
    cam.keyframe_insert(data_path="location", frame=1)
    cam.location = (0.082, -0.082, 0.052)
    cam.keyframe_insert(data_path="location", frame=56)
    cam.keyframe_insert(data_path="location", frame=80)

    # 6. Studio 3-Point Soft Area Lights (properly calibrated for 10cm macro scale!)
    for lname, loc, rot_deg, energy, size in [
        ("KeyLight", (0.18, -0.16, 0.24), (38, 12, 42), 2.4, 0.16),
        ("FillLight", (-0.20, 0.14, 0.16), (48, -10, -135), 0.9, 0.20),
        ("RimLight", (-0.06, -0.22, 0.14), (62, 0, 15), 1.5, 0.14),
    ]:
        ldata = bpy.data.lights.new(name=lname, type="AREA")
        ldata.energy = energy
        ldata.size = size
        lobj = bpy.data.objects.new(name=lname, object_data=ldata)
        scene.collection.objects.link(lobj)
        lobj.location = loc
        lobj.rotation_euler = tuple(math.radians(a) for a in rot_deg)

    if PREVIEW_ONLY:
        for frame_no, out_name in [(1, "blender_cycles_exploded.png"), (95, "blender_cycles_assembled.png")]:
            scene.frame_set(frame_no)
            scene.render.filepath = os.path.join(V2_DIR, out_name)
            bpy.ops.render.render(write_still=True)
        return

    out_mp4 = os.path.join(V2_DIR, "geotrick_blender_cycles_v2.mp4")
    with tempfile.TemporaryDirectory() as tmpdir:
        for f in range(scene.frame_start, scene.frame_end + 1):
            scene.frame_set(f)
            frame_path = os.path.join(tmpdir, f"frame_{f:04d}.png")
            scene.render.filepath = frame_path
            bpy.ops.render.render(write_still=True)
            if f == 1:
                subprocess.run(["cp", frame_path, os.path.join(V2_DIR, "blender_cycles_exploded.png")], check=True)
            elif f == 66:
                subprocess.run(["cp", frame_path, os.path.join(V2_DIR, "blender_cycles_assembled.png")], check=True)

        subprocess.run(
            [
                "ffmpeg", "-y",
                "-framerate", "20",
                "-i", os.path.join(tmpdir, "frame_%04d.png"),
                "-c:v", "libx264",
                "-pix_fmt", "yuv420p",
                "-crf", "17",
                "-movflags", "+faststart",
                out_mp4,
            ],
            check=True,
        )
    print(f"[Blender Cycles] Exported {out_mp4}")


if __name__ == "__main__":
    main()
