import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT_DIR = path.resolve(import.meta.dirname, "../..");
const FIRMWARE_PATH = path.join(
  ROOT_DIR,
  "hardware",
  "firmware",
  "geotrick_xiao_nrf52840",
  "geotrick_xiao_nrf52840.ino"
);

describe("Ticket 04 — XIAO BLE nRF52840 Sense Firmware & Parametric B-Rep 3D CAD Models (REQ-IMU-007..011, ADR-0007)", () => {
  it("implements Wake-on-Use power states, pulsed 4-bit GPIO D0..D3 reading, and 50mA BQ25101 charge pinning in firmware", () => {
    assert.ok(fs.existsSync(FIRMWARE_PATH), "Firmware file must exist");
    const fw = fs.readFileSync(FIRMWARE_PATH, "utf-8");

    // Verify all 6 normative power states
    for (const state of [
      "DEEP_SLEEP_UNMOUNTED",
      "STANDBY_MOUNTED_IDLE",
      "ACTIVE_BLE_READY",
      "ADDRESS_LOCKED_1660HZ",
      "BURST_TX_POST_SWING",
      "USB_CHARGING_TELEMETRY",
    ]) {
      assert.ok(fw.includes(state), `Missing power state ${state} in firmware`);
    }

    // Verify pulsed pull-up reading on D0..D3 and 50mA charge limit (P0.13 HIGH)
    assert.ok(fw.includes("readMountSlotPulsed"), "Must implement pulsed GPIO pull-up reading");
    assert.ok(fw.includes("PIN_CHG_CURRENT_50MA"), "Must pin BQ25101 charge current to 50mA");
    assert.ok(fw.includes("computeCrc8"), "Must compute CRC-8 polynomial 0x07 on 24-byte frame");

    // REQ-IMU-018: wireless firmware update from the phone (Nordic BLE DFU), bounded advertising window
    assert.ok(fw.includes("BLEDfu"), "Must expose the Nordic BLE DFU service");
    assert.ok(fw.includes("DFU_BOOT_WINDOW_MS"), "DFU advertising must be bounded to a boot window");
    assert.ok(fw.includes("VBUSDETECT"), "DFU advertising must stay available while USB-C powered");
    const bench = fs.readFileSync(
      path.join(ROOT_DIR, "hardware", "firmware", "geotrick_bench", "geotrick_bench.ino"),
      "utf-8"
    );
    assert.ok(bench.includes("g_bleDfu.begin()"), "Bench firmware must expose the Nordic BLE DFU service");
  });

  it("provides clean ROUND B-Rep parametric Python CAD (build123d -> STEP + STL, Ø45mm, 2x M3x12mm) and Blender assembly-video scripts without obsolete v1 OpenSCAD files", () => {
    const cadScript = path.join(ROOT_DIR, "hardware", "cad", "build_geotrick_cad_v2.py");
    const blenderScript = path.join(ROOT_DIR, "hardware", "cad", "blender_assembly_explainer.py");
    const overlayScript = path.join(ROOT_DIR, "hardware", "cad", "explainer_overlay.py");

    assert.ok(fs.existsSync(cadScript), "build_geotrick_cad_v2.py must exist");
    assert.ok(fs.existsSync(blenderScript), "blender_assembly_explainer.py must exist");
    assert.ok(fs.existsSync(overlayScript), "explainer_overlay.py must exist");
    for (const script of ["blender_ikea_steps.py", "ikea_layout.py"]) {
      assert.ok(fs.existsSync(path.join(ROOT_DIR, "hardware", "cad", script)), `${script} must exist`);
    }
    assert.ok(
      fs.existsSync(path.join(ROOT_DIR, "hardware", "cad", "v2", "notice", "notice_montage_v2.pdf")),
      "IKEA-style assembly notice PDF must exist"
    );

    // Ensure obsolete v1 OpenSCAD files have been cleaned up
    assert.equal(
      fs.existsSync(path.join(ROOT_DIR, "hardware", "cad", "geotrick_sensor_pod_housing.scad")),
      false,
      "Obsolete v1 housing .scad should be removed"
    );
    assert.equal(
      fs.existsSync(path.join(ROOT_DIR, "hardware", "cad", "geotrick_keyed_butt_cap_mount.scad")),
      false,
      "Obsolete v1 mount .scad should be removed"
    );

    const cadSource = fs.readFileSync(cadScript, "utf-8");
    assert.match(cadSource, /pod_outer_d:\s*float\s*=\s*45\.0/);
    assert.match(cadSource, /m3_tap_bore_d:\s*float\s*=\s*2\.7/);
    assert.match(cadSource, /xiao_len_x:\s*float\s*=\s*21\.0/);
    assert.match(cadSource, /lipo_env_len_x:\s*float\s*=\s*35\.5/);

    const v2Dir = path.join(ROOT_DIR, "hardware", "cad", "v2");
    for (const file of [
      "geotrick_pod_base_v2.step",
      "geotrick_pod_base_v2.stl",
      "geotrick_pod_lid_v2.step",
      "geotrick_pod_lid_v2.stl",
      "geotrick_butt_cap_mount_v2.step",
      "geotrick_butt_cap_mount_v2.stl",
      "geotrick_lipo_shield_plate_v2.step",
      "geotrick_lipo_shield_plate_v2.stl",
      "geotrick_full_assembly_v2.step",
      "cad_v2_blueprint.png",
      "geotrick_montage_explique_v2.mp4",
      "geotrick_montage_explique_v2_etapes.jpg",
    ]) {
      const fullPath = path.join(v2Dir, file);
      assert.ok(fs.existsSync(fullPath), `Missing v2 CAD deliverable: ${file}`);
      assert.ok(fs.statSync(fullPath).size > 1000, `Deliverable ${file} unexpectedly empty`);
    }
  });
});
