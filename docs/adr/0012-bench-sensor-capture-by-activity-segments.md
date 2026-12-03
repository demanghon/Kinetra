# 0012 — Bench Sensor Capture by Activity Segments Instead of a Continuous Stream

Amends [ADR-0011](./0011-bench-test-by-series-with-continuous-sensor-stream.md) point 2 (and the "stream" part of point 5) and [spec 01](../../specs/01-hardware-imu-shaft.md) `REQ-IMU-016` §4.2. Everything else in ADR-0011 stands: Series and Script, two live detectors, Witness Video, Series bundle, dashboard.

## Decision

1. **During a Series, the sensor records raw data only while the club moves, as Activity Segments.** A motion detector, separate from the swing detector and much more sensitive (just above the noise of a club at rest), opens a segment when the club leaves rest and closes it after 1.0 s of rest. The segment holds every raw sample at full rate (1660 Hz, accel + gyro raw counts, 1 ms PDM envelope) and starts with 1.0 s of pre-roll taken from a RAM ring buffer. Long movements are cut into contiguous 20 s segments.
2. **Segments are stored, then forwarded** (store-and-forward), like the product's swing packets (`REQ-IMU-015`): written to flash in KSW1 format (variable length), announced in `INDEX`, fetched by the phone with `REQUEST` / `DATA` and erased only after `ACK`. The phone fetches them between swings, while no segment is open. A BLE drop delays a segment, it does not lose it.
3. **Between segments, a 1 Hz Rest Summary** (`SUMMARY` characteristic) carries the sample count of the second (measured ODR), mean acceleration, gyro and acceleration maxima, PDM maximum and status flags (segment open, FIFO overrun, saturations, flash full, motion without segment).
4. **The swing detector no longer decides what is recorded.** It keeps emitting `EVENTS` live (`REQ-IMU-017`), with the segment id, so every detection error (missed swing, wrong class, wrong impact time) can be explained and replayed on the raw segment.
5. **Every loss is visible**: `SUMMARY` `seq` gaps, segment id gaps, `FIFO_OVERRUN` flags, `FLASH_FULL`, and `MOTION_WITHOUT_SEGMENT` (a second whose maxima exceed the motion threshold while no segment is open). The Witness Video is a second, independent check.

## Context & Trade-offs

- The continuous stream (≈ 22 kB/s) lost whatever was sent during a BLE drop, with the phone on a tripod a few metres away and the body sometimes in between. Flash windows only covered swings that had triggered, which is exactly what the bench must question.
- A Series lasts 5–10 min but only ≈ 40 s of it is club movement (10 swings × ≈ 4 s, more when the golfer handles the club). Flash holds ≈ 90 s of raw data (2 MB / 21.9 kB/s), so one full Series fits even if BLE is down for all of it; segments are never overwritten before `ACK`.
- What is given up: raw data while the club is at rest, replaced by the 1 Hz summary. The only unexplainable failure left is the motion detector itself missing a movement; its threshold (≈ 40 °/s, swings reach 1000–2000 °/s) makes that a firmware bug rather than physics, and `MOTION_WITHOUT_SEGMENT` plus the video expose it.
- Main remaining risk: samples lost while writing flash during acquisition (the IMU FIFO holds ≈ 200 ms at 1660 Hz). Ticket 09 measures it with a 10 min continuous-motion soak before the first outing.
- Closer to the target product: the product already stores swing packets and forwards them (`REQ-IMU-015`). The bench uses the same protocol with wider segments; in the product the motion detector becomes the wake-on-use trigger and the segment narrows to the swing window.
- Less radio time than a continuous stream, so likely more battery life; not measured yet (ticket 09).
