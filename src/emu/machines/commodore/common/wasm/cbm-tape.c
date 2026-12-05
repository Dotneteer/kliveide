/*
 * The Datasette (1530/C2N) on a Commodore machine's cassette port (`dev/plans/commodore/C64.md` §7,
 * IDE_INTEGRATION.md step 7m, D-7.16). Shared by the machines with a cassette port; the machine wires the lines:
 * the motor and the write line come from its port, the sense line goes to its port, and each pulse's end is a
 * falling edge on the read line (the C64's CIA1 /FLAG).
 *
 * Klive's own code from the research pack (`dev/research/commodore/C64_SYSTEM.md` §6.1, §6.4).
 *
 * The deck has three modes: empty, PLAY held on a tape (the host's TAP), and RECORD & PLAY held on a blank tape.
 * The tape moves while the motor runs and a key is held.
 * - Playing: the TAP's pulses (v0: a byte is the length in 8-cycle units, $00 a pulse longer than 255 of them,
 *   taken as 256; v1: $00 and three bytes give the exact length in cycles) end one after the other; the end of each
 *   is the read line's falling edge.
 * - Recording: a full period of the write line (from one rising edge to the next) is one pulse, written as TAP v1.
 *   The time the motor is off does not count. Every time the motor stops after something was recorded the
 *   recording's revision goes up: the host hands the whole recording over as a `.tap` file.
 *
 * The tape's bytes and the recording's are the host's medium, not machine state (like the file behind a disk):
 * they are volatile, so a checkpoint or a Klive state file does not carry megabytes of tape, and a restore keeps
 * what the live core holds. The deck's mode, position and pulse are machine state.
 */

#define CBM_TAPE_CAPACITY (8u << 20)
#define CBM_TAPE_RECORD_CAPACITY (4u << 20)

#define CBM_TAPE_EMPTY 0u
#define CBM_TAPE_PLAY 1u
#define CBM_TAPE_RECORD 2u

/* --- v0's $00: a pulse longer than 255 x 8 cycles, its length unknown */
#define CBM_TAPE_V0_OVERFLOW 2048u

static uint8_t cbmTapeData[CBM_TAPE_CAPACITY];
static uint8_t cbmTapeRecording[CBM_TAPE_RECORD_CAPACITY];

typedef struct {
  uint32_t length;      /* the pulse data's bytes (the TAP without its 20-byte header) */
  uint32_t position;    /* the next pulse's first byte */
  uint32_t left;        /* cycles left in the current pulse; 0: none started */
  uint32_t cycles;      /* the tape's time at the head, in cycles (the counter; saturates) */
  uint32_t recLength;   /* the recording's bytes */
  uint32_t recCycles;   /* cycles since the write line's last rising edge (0: none seen yet) */
  uint32_t recRevision; /* bumped when the motor stops after a recorded pulse */
  uint8_t version;      /* the TAP's version: 0 or 1 */
  uint8_t mode;         /* CBM_TAPE_* */
  uint8_t motor;        /* the motor ran in the last cycle */
  uint8_t writeLevel;   /* the write line's last level */
  uint8_t recPending;   /* a pulse was recorded since the motor started */
  uint8_t ended;        /* the tape ran past its last pulse */
} CbmTape;

/* The next pulse's length in cycles, advancing the position; 0 at the tape's end */
static uint32_t cbmTapeNextPulse(CbmTape *t) {
  if (t->position >= t->length) return 0u;
  const uint8_t value = cbmTapeData[t->position++];
  if (value != 0u) return (uint32_t)value * 8u;
  if (t->version == 0u) return CBM_TAPE_V0_OVERFLOW;
  if (t->position + 3u > t->length) {
    t->position = t->length;
    return 0u;
  }
  const uint32_t cycles = (uint32_t)cbmTapeData[t->position] | ((uint32_t)cbmTapeData[t->position + 1u] << 8) |
                          ((uint32_t)cbmTapeData[t->position + 2u] << 16);
  t->position += 3u;
  return cycles != 0u ? cycles : 1u;
}

static void cbmTapeWriteRecorded(CbmTape *t, uint32_t cycles) {
  if (cycles >= 8u && cycles < 256u * 8u) {
    if (t->recLength < CBM_TAPE_RECORD_CAPACITY) cbmTapeRecording[t->recLength++] = (uint8_t)(cycles / 8u);
  } else if (t->recLength + 4u <= CBM_TAPE_RECORD_CAPACITY) {
    cbmTapeRecording[t->recLength++] = 0u;
    cbmTapeRecording[t->recLength++] = (uint8_t)cycles;
    cbmTapeRecording[t->recLength++] = (uint8_t)(cycles >> 8);
    cbmTapeRecording[t->recLength++] = (uint8_t)(cycles >> 16);
  }
  t->recPending = 1u;
}

/*
 * One machine cycle with a tape or a blank in the deck: `motor` is the motor's line, `write` the write line's level.
 * Returns 1 when a pulse ends on the read line in this cycle (a falling edge).
 */
static inline uint8_t cbmTapeCycle(CbmTape *t, uint8_t motor, uint8_t write) {
  if (!motor) {
    if (t->motor && t->recPending) {
      t->recPending = 0u;
      t->recRevision++;
    }
    t->motor = 0u;
    t->writeLevel = write;
    return 0u;
  }
  t->motor = 1u;
  if (t->cycles != 0xFFFFFFFFu) t->cycles++;
  if (t->mode == CBM_TAPE_RECORD) {
    if (t->recCycles != 0u) t->recCycles++;
    if (write && !t->writeLevel) {
      if (t->recCycles != 0u) cbmTapeWriteRecorded(t, t->recCycles - 1u);
      t->recCycles = 1u;
    }
    t->writeLevel = write;
    return 0u;
  }
  t->writeLevel = write;
  if (t->left == 0u) {
    t->left = cbmTapeNextPulse(t);
    if (t->left == 0u) {
      t->ended = 1u;
      return 0u;
    }
  }
  if (--t->left == 0u) return 1u;
  return 0u;
}

/* PLAY on a tape whose `length` bytes of pulse data the host wrote to `cbmTapeData`, from its start */
static void cbmTapeInsert(CbmTape *t, uint32_t length, uint32_t version) {
  t->length = length < CBM_TAPE_CAPACITY ? length : CBM_TAPE_CAPACITY;
  t->version = (uint8_t)(version != 0u);
  t->mode = CBM_TAPE_PLAY;
  t->position = 0u;
  t->left = 0u;
  t->cycles = 0u;
  t->ended = 0u;
}

static void cbmTapeRewind(CbmTape *t) {
  t->position = 0u;
  t->left = 0u;
  t->cycles = 0u;
  t->ended = 0u;
}

/* RECORD & PLAY on a blank tape: a new recording */
static void cbmTapeRecord(CbmTape *t) {
  t->mode = CBM_TAPE_RECORD;
  t->length = 0u;
  t->position = 0u;
  t->left = 0u;
  t->cycles = 0u;
  t->ended = 0u;
  t->recLength = 0u;
  t->recCycles = 0u;
  t->recPending = 0u;
}

/* The keys released and the tape out; a recording still pending is handed over */
static void cbmTapeEject(CbmTape *t) {
  if (t->recPending) {
    t->recPending = 0u;
    t->recRevision++;
  }
  t->mode = CBM_TAPE_EMPTY;
  t->length = 0u;
  t->position = 0u;
  t->left = 0u;
  t->cycles = 0u;
  t->ended = 0u;
}
