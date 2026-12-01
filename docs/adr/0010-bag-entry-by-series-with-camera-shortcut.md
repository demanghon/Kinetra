# 0010 — Bag Entry by Series (Assisted Typing) with the Camera as an Optional Shortcut

Amends [spec 03](../../specs/03-bag-scanner-ai.md) (`REQ-BAG-001..004`, `REQ-BAG-008`). Keeps [ADR-0006](./0006-incremental-sensor-tiers-accuracy-modes-and-no-tts.md) (zero TTS) and the 100 % on-device rule.

## Decision

1. **The bag is entered by series, not club by club.** One screen per category: irons (the whole set in one go, gap wedge included), wedges, driver, woods & hybrids, putter. Brand and model are one search field with autocomplete on the embedded catalog; heads are toggled as pills (pre-checked range, catalog lofts); one shaft and one flex for the whole series. Free text is always accepted when a model is not in the catalog.
2. **The camera is an optional shortcut, never the main path.** A scan button next to the *model* field (aim at the back of the head) and next to the *shaft* field (aim at the label) fills only that field and closes by itself once it is read.
3. **The club number is never read by the camera.** On-device OCR (ML Kit) does not read a lone engraved digit on the sole: replay bench 2026-12-01, 11 preprocessing variants + tight crops, 0 reads of a clearly visible « 6 ». The series pills replace that need.
4. **The bag starts empty** and a club is stored (phone only) once its series is validated. The bag list keeps the current cards (category image, loft, name, model, average carry and head speed); the club detail screen holds the full specs, the length (catalog until measured) and the averages with their provenance badge.
5. **The iron-set sync proposal (`REQ-BAG-008`) is retired**: entering the set as a series makes it redundant.

## Context & Trade-offs

- Field test on a Mizuno Pro 245 6-iron: the camera read brand, model, shaft model and (after fuzzy matching) the flex, but never the number. Typing « pro 245 » is faster and certain; the camera remains useful where text is long (model script, shaft label).
- Lofts come from the catalog (`verified: false`), editable by long press; length matters most for the grip IMU (`REQ-IMU-012`, ±2.7 % head speed per inch) and is asked to be measured when the sensor is attached, not during entry.
