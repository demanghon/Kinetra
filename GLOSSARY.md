# Kinetra

Modular, incremental golf performance platform unifying pro-grade smartphone video swing analysis, a DIY club-mounted BLE IMU (`GeoTrick IMU`), progressive radar integration (1D Doppler → Full Launch Monitor), a root-cause AI progression coach, and automated GPS on-course game tracking — 100% on-device and visually driven (no synthesized voice TTS).

## Incremental Measurement & Data Trust

**Sensor Tier**:
One of Kinetra's five incremental hardware configurations: `TIER_1_SMARTPHONE` (camera + GPS only), `TIER_2_IMU_GRIP` (+ GeoTrick IMU & 4-bit club mounts), `TIER_3A_DOPPLER_1D` (+ entry-level/DIY 1D Doppler radar for radial speed), `TIER_3B_FULL_RADAR` (+ multi-antenna/hybrid launch monitor radar for full 3D launch & spin), and `TIER_4_DUAL_CAMERA` (+ a second synchronized camera for true 3D body kinematics and visual club path). V1 = Tier 1 + Tier 2 (ADR-0008).
_Avoid_: Hardware bundle, sensor level

**Accuracy Mode**:
The normative trust classification attached to every computed golf metric: `PRECISE_MEASURED` (directly observed by a sensor capable of resolving the physical quantity within tight bounds) vs. `TOLERANT_ESTIMATED` (inferred from a lower-tier proxy, indirect mechanical model, or partial fusion, suitable for coaching trends but carrying wider physical uncertainty).
_Avoid_: High/low accuracy flag, fake precision

**Metric Provenance**:
Structured metadata attached to every metric stating its `source` (`SMARTPHONE_VISION`, `IMU_GRIP`, `GPS_COURSE`, `DOPPLER_1D_RADAR`, `FULL_RADAR`, `HYBRID_FUSION`), its `accuracy_mode`, its realistic physical uncertainty envelope (`±` value/unit), and its confidence score (`0..1`).
_Avoid_: Origin tag, source string

## Sensor, Radar & Mechanical CAD

**GeoTrick IMU**:
The club-mounted sensing module built around the Seeed Studio XIAO BLE nRF52840 Sense (`102010469`), integrating a 6-DoF inertial sensor (`LSM6DS3TR-C`: 3-axis $\pm 16\,g$ accelerometer and 3-axis $\pm 2000^\circ/\text{s}$ gyroscope read via hardware FIFO at up to $1660\text{ Hz}$, without magnetometer), an onboard digital PDM microphone (`MP34DT05-A`, used strictly as a silent technical shock detector), an $85\text{ mAh}$ LiPo battery (`L301525`), and a 4-bit GPIO mount reader at the top extremity of the grip ($s = 0$).
_Avoid_: 9-axis sensor, magnetometer IMU, smart club, shaft-collar sensor

**Keyed Butt-Cap Mount**:
A passive mechanical socket fixed to the top of each club's grip and aligned with the clubface leading edge ($+\vec{x}_c$), featuring an asymmetric mechanical keyway (single insertion orientation), magnetic 5-pin pogo contacts, and a 4-bit hardwired binary jumper (`D0..D3` to `GND`) encoding `mount_slot_id` (`1` through `14`, with `0b1111` indicating unmounted).
_Avoid_: Generic clip, unindexed mount, NFC tag mount

**B-Rep Parametric CAD**:
The mechanical CAD workflow using Python OpenCASCADE (`build123d` / `CadQuery`) to generate serviceable two-piece enclosures and mounts exported as exact `.step` and `.stl` deliverables, reserving Blender strictly for optional visual renders.
_Avoid_: Mesh CAD, Blender mechanical model

**Wake-on-Use Power Mode**:
The ultra-low-power state machine on the GeoTrick IMU that keeps the BLE radio disabled during storage (`DEEP_SLEEP_UNMOUNTED`) and while a mounted club rests idle (`STANDBY_MOUNTED_IDLE`), waking only on `GPIOTE` mount insertion, `LSM6DS3TR-C INT1` motion interrupt, or USB-C `VBUSDETECT`.
_Avoid_: Always-on BLE, manual BLE pairing button

**Impact Clipping Signature**:
The composite mechanical and silent-PDM waveform captured at the butt cap during ball strike, combining $\pm 16\,g$ accelerometer saturation, `MP34DT05-A` structure-borne shock peak, post-impact vibrational ring-down energy, and axial gyroscope torsional impulse ($\Delta \omega_z$) used to separate real shots (`ball_strike`) from practice swings (`dry_swing`) and estimate qualitative strike zone (`heel`, `center`, `toe`).
_Avoid_: Raw peak g, simple threshold trigger

**Shaft Deflection**:
The combined elastic deformation of the golf shaft during the swing, decomposed into lead/lag bending, toe-down droop, and torsional twist around the shaft axis.
_Avoid_: Shaft flex error, club bend

**Compensated Clubface Orientation**:
The modeled 3D orientation (dynamic loft and face angle) of the clubhead at impact after applying the shaft deflection compensation to the GeoTrick IMU orientation (`TOLERANT_ESTIMATED` in Tier 2 due to static address alignment and open-loop shaft modeling).
_Avoid_: Raw IMU angle, exact lab face angle

**Bench Test (Banc d'essai)**:
A Test Session whose purpose is to check what the GeoTrick IMU and the phone detect (swings, ball strikes, dry swings) against Witness Videos, without a reference launch monitor.
_Avoid_: USB test, test bench, banc de test

**Test Session (Séance)**:
One outing of captures made in test mode, made of one or more Series.
_Avoid_: Using "session" for a single club's run

**Series (Série)**:
A run of consecutive swings with a single club and a single camera setup (view, front or rear camera, frame rate) inside a Test Session.
_Avoid_: Set, session

**Series Script (Script de série)**:
The fixed order of ball strikes and dry swings the golfer is asked to play in a Series, shown before it starts and kept as its expected ground truth.
_Avoid_: Plan, scenario

**Witness Video (Vidéo témoin)**:
A continuous smartphone recording of a Series, used afterwards to establish the ground truth of each swing (ball or dry swing, missed, half-counted or false detections).
_Avoid_: Analysis video, reference video, clip

**Doppler 1D Radar (Tier 3A)**:
An affordable single-channel CW/FMCW Doppler radar (e.g., 24 GHz DIY module or basic single-antenna pocket radar) that provides `PRECISE_MEASURED` radial ball speed and clubhead speed (and thus accurate Smash Factor), while leaving 3D launch angles and spin to camera/IMU fusion.
_Avoid_: Full launch monitor, 3D radar

**Full Launch Monitor Radar (Tier 3B)**:
A multi-antenna tracking radar or optical-radar hybrid launch monitor (e.g., Garmin R10, FlightScope Mevo+, Rapsodo MLM2PRO, or MIMO radar) providing `PRECISE_MEASURED` 3D launch angles, ball speed, and measured/high-confidence spin and carry.
_Avoid_: Simple speed radar

## Pro Video Analysis & Synchronization

**Single-Camera Session (v1)**:
The v1 capture topology using one smartphone (Down-The-Line View or Face-On View) at 60–240 FPS with fast shutter ($\le 1/1000\text{ s}$), extensible to synchronized Dual-Camera capture in v2.
_Avoid_: Multi-cam mandatory setup

**Face-On View**:
A camera perspective perpendicular to the target line facing the golfer's chest, capturing weight shift, hip/shoulder sway, shaft lean, lag/casting, and low-point control.
_Avoid_: Front view, side camera

**Down-The-Line View (DTL)**:
A camera perspective behind the golfer along the target line, capturing swing plane, club path geometry, posture/early extension, and initial ball launch window.
_Avoid_: Rear view, back camera

**Swing Phases (P1–P10)**:
The standardized 10-position biomechanical breakdown of a golf swing automatically indexed relative to Impact (`P7`, $t = 0$): `P1` Address, `P2` Shaft Parallel Backswing, `P3` Lead Arm Parallel Backswing, `P4` Top of Backswing, `P5` Lead Arm Parallel Downswing, `P6` Shaft Parallel Downswing, `P7` Impact, `P8` Trail Arm Parallel Follow-Through, `P9` Extended Follow-Through, and `P10` Finish.
_Avoid_: Swing stages, rough timestamps

**Impact Sync Anchor**:
The shared temporal reference instant ($t = 0$) aligning IMU telemetry, radar triggers, and smartphone video frames via silent technical acoustic impact detection (or optical/kinematic fallback for `Dry Swing`), enabling frame-accurate side-by-side and overlay comparison across sessions.
_Avoid_: Timestamp offset, manual frame sync

**Spatial Calibration Frame**:
The pre-session geometric reference established via virtual spirit level (roll/pitch gravity alignment) and ground markers defining target line, ball origin, and pixel-to-meter scale.
_Avoid_: Camera setup, alignment check

## Equipment, Ballistics & Dry Swing

**Club Profile**:
The physical specification of a single club in the golfer's bag (category, brand/model, static loft/lie, shaft material `steel`/`graphite`, flex rating, length, `ClubPhysicsCatalog` constants, and `mount_slot_id`).
_Avoid_: Equipment item, club metadata

**Ball Profile**:
The aerodynamic and restitution characterization of the golf ball (`range_ball` vs. `tour_ball`) governing restitution, spin generation, drag/lift multipliers, and `tour_ball_equivalent_carry_m`.
_Avoid_: Ball type, golf ball

**Dry Swing**:
A golf swing executed without striking a ball. In **Practice Mode**, evaluated for kinematics/tempo (with optional virtual ball preview); in **On-Course Mode**, automatically rejected so practice swings never pollute shot counts, GPS distances, or Strokes Gained.
_Avoid_: Practice swing error, missed hit

## Coach, Practice Analytics & On-Course Tracking

**Coach Diagnosis**:
A structured visual-and-text root-cause biomechanical assessment linking observed ball-flight/strike symptoms to underlying movement causes, ranked by expected performance impact (prioritizing 1–2 active focus areas with targeted drills — strictly visual, no TTS voice).
_Avoid_: Voice feedback, raw metric list

**Practice Session Analytics**:
Aggregated statistical analysis of an entire range session (dispersion and strike quality by club, consistency trends, fatigue drift from early to late bucket, and highest-leverage fault summary) plus longitudinal progression tracking across sessions.
_Avoid_: Single-swing log

**On-Course Round**:
A GPS-tracked golf round in which the GeoTrick IMU automatically detects each played club (`mount_slot_id`), filters out `Dry Swing` practice swings, records shot coordinates and played club distances via smartphone GPS, computes score/FIR/GIR/Putts automatically, and feeds **Strokes Gained** (`SG:OTT`, `SG:APP`, `SG:ARG`, `SG:PUTT`) back into the Coach's practice priorities.
_Avoid_: Manual scorecard

**Simulation Fixture**:
A deterministic, time-synchronized offline dataset bundling IMU telemetry, video/audio sync metadata, optional radar frames, Club Profile, and Ball Profile used to verify software non-regression in the CI Simulation Harness.
_Avoid_: Mock data, test sample
