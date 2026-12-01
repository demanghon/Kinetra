// Kinetra — GeoTrick bench firmware: plain data types shared between tasks.
// Kept in a header so the Arduino prototype generator sees them before the .ino functions.
#pragma once

#include <stdint.h>

// One flash slot (11 x 4 KB sectors) holding one KSW1 stream + commit / ack trailer words.
struct SlotInfo {
  uint8_t state;
  uint8_t flags;
  uint16_t swing_id;
  uint32_t start_us;
  uint32_t trigger_us;
  uint16_t sample_count;
  uint16_t pdm_count;
};

// Swing stored event, acq task -> loop() (only loop() prints on Serial).
struct SwingEvent { uint16_t id; uint8_t flags; uint8_t ok; };

// Raw CTRL characteristic write, BLE callback -> loop().
struct CtrlCmd { uint8_t len; uint8_t data[15]; uint32_t rxUs; };

// DATA characteristic transfer in progress (REQUEST swing_id, from_chunk).
struct TxState {
  bool active;
  uint16_t swingId;
  int slot;
  uint16_t next;
  uint16_t count;
  uint16_t payloadLen;
  uint32_t total;
};
