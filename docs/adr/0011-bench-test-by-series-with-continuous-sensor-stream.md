# 0011 — Bench Test by Series: Continuous Sensor Stream, Two Live Detectors, Witness Video and an Analysis Dashboard

Amends [ADR-0009](./0009-dev-only-test-capture-channel-over-tailscale.md) (bundles per swing) and [spec 01](../../specs/01-hardware-imu-shaft.md) `REQ-IMU-014` (bench emptied over USB). Keeps the 100 % on-device product rule, the opt-in test mode and the zero-TTS rule ([ADR-0006](./0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md)).

> **Amended by [ADR-0012](./0012-bench-sensor-capture-by-activity-segments.md):** point 2 (continuous stream) is replaced by Activity Segments stored then forwarded, plus a 1 Hz Rest Summary.

## Decision

1. **A Bench Test is a Test Session made of Series.** A Series is one club and one camera setup (view, front or rear camera, frame rate) and follows a fixed **Series Script** of 10 swings, `C C V C C V C C V C` (7 ball strikes, 3 dry swings), shown before the Series starts. The golfer plays the Series without any feedback (no beep, screen out of sight with the rear camera) and taps **Terminer** to close it. The Script is the expected ground truth; the Witness Video confirms or corrects it.
2. **The sensor streams everything, continuously, at full rate (1660 Hz) to the phone over BLE** for the whole Series, not only triggered windows. Swing windows are still written to the sensor flash as a backup and fetched afterwards to fill stream gaps. Rationale: swings that never triggered, half-counted swings and what happens between swings are the very things a bench must explain.
3. **Two independent detectors run live and are both recorded**: the sensor (gyro + accelerometer shock + PDM, events sent over BLE) and the phone (image motion + impact sound on the Witness Video). Each one dates swing start, impact or no impact, and swing end. Neither result is shown during a rear-camera Series; with the front camera the preview shows the phone detections, as the product would in selfie mode.
4. **One continuous Witness Video per Series** (rear camera 1080p 60 fps by default), with the camera calibration (tripod tilt, lens, camera, requested and obtained frame rate) recorded whenever the view or the camera changes.
5. **Everything goes through the phone**: stream, flash windows, video and detections form one Series bundle, sent to the companion over Tailscale (videos on Wi-Fi at home). USB stays a fallback.
6. **Comparison happens afterwards, in a web dashboard served by the companion**: watch video and sensor signals in sync, correct the ground truth, qualify each detection (right, missed, extra, misclassified), add notes. Corrections are stored as files next to the bundle so detection algorithms can be replayed against them.
7. **Everything is built before the first outing.** Outing 1 covers 8 Series (driver, wood/hybrid, 7-iron, wedge × DTL/Face-On, rear 60 fps); outing 2 covers 8 camera-comparison Series (front camera on driver and 7-iron, rear 120 and 240 fps on 7-iron, each × DTL/Face-On).

## Context & Trade-offs

- Full-rate streaming costs about 22 kB/s (1660 × 12 B + PDM envelope), well inside BLE 2M PHY, but the 2 MB flash only holds about 100 s at that rate, hence streaming to the phone. A BLE drop leaves a gap; flash windows cover the swings themselves. Battery (85 mAh) limits an outing to about 2 h of streaming, hence two outings.
- Live detection on the phone needs native frame and audio analysis during recording (CameraX), more work than computing it afterwards, chosen so the bench measures the detector as the product will run it.
- Strike zone (face spray) is dropped from this bench: it needs per-shot manual reading and is not a first-order question.
