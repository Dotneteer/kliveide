/*
 * The Datasette's exports for the host, shared by the Commodore cores (`cbm-tape.c`; IDE_INTEGRATION.md step 7m,
 * VIC20.md step 9i). The machine has `CBM_CORE_PREFIX`'s `<prefix>Tape`, and before this file it defines
 * `<prefix>TapeApplySense`, which puts the deck's sense line on its port, and `<prefix>TapeMotorLine`, the motor as its port drives it.
 *
 * The tape's bytes go to `<prefix>TapeDataPtr()` (the TAP's pulse data, without the header).
 */
uint32_t CBM(TapeDataPtr)(void) { return (uint32_t)(uintptr_t)cbmTapeData; }
uint32_t CBM(TapeGetCapacity)(void) { return CBM_TAPE_CAPACITY; }
void CBM(TapeInsert)(uint32_t length, uint32_t version) {
  cbmTapeInsert(&CBM(Tape), length, version);
  CBM(TapeApplySense)();
}
void CBM(TapeRewind)(void) { cbmTapeRewind(&CBM(Tape)); }
void CBM(TapeRecord)(void) {
  cbmTapeRecord(&CBM(Tape));
  CBM(TapeApplySense)();
}
void CBM(TapeEject)(void) {
  cbmTapeEject(&CBM(Tape));
  CBM(TapeApplySense)();
}
/* 0 empty, 1 PLAY held on a tape, 2 RECORD & PLAY held on a blank */
uint32_t CBM(TapeGetMode)(void) { return CBM(Tape).mode; }
/* The motor's state: the last cycle's with a key held, else the port's line */
uint32_t CBM(TapeGetMotor)(void) { return CBM(Tape).mode != CBM_TAPE_EMPTY ? CBM(Tape).motor : CBM(TapeMotorLine)(); }
/* The tape's time at the head in cycles (the counter), and the next pulse's byte */
uint32_t CBM(TapeGetCycles)(void) { return CBM(Tape).cycles; }
uint32_t CBM(TapeGetPosition)(void) { return CBM(Tape).position; }
uint32_t CBM(TapeGetEnded)(void) { return CBM(Tape).ended; }
/* The recording: its bytes (TAP v1 pulse data), its length and its revision */
uint32_t CBM(TapeRecordingPtr)(void) { return (uint32_t)(uintptr_t)cbmTapeRecording; }
uint32_t CBM(TapeGetRecordingCapacity)(void) { return CBM_TAPE_RECORD_CAPACITY; }
uint32_t CBM(TapeGetRecordingLength)(void) { return CBM(Tape).recLength; }
uint32_t CBM(TapeGetRecordingRevision)(void) { return CBM(Tape).recRevision; }
