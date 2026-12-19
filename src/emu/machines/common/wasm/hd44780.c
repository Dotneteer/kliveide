/*
 * An HD44780 character LCD controller (`dev/plans/TEC1G_PLAN.md` §3.5, D11), shared by any machine with one: the
 * TEC-1G's 20x4 now, the TEC-1's DAT board later. Klive's own code, written from the HD44780U datasheet's instruction
 * table and the TEC-1G's `Documentation/LCD_Cheat_Sheet.pdf` (RP §7.2).
 *
 * - DDRAM 80 bytes, CGRAM 64 bytes, one address counter (AC) pointing into one of them.
 * - Instructions: clear, home, entry mode (I/D, S), display control (D, C, B), cursor or display shift, function set
 *   (DL, N, F), set CGRAM address, set DDRAM address. 4-bit mode (DL = 0) takes each byte as two nibbles, high first.
 * - **Busy in T-states**: each instruction or data write sets a deadline from the datasheet's execution times at the
 *   nominal 270 kHz oscillator (37 us; clear and home 1.52 ms), converted at the CPU clock (Q8). Reading the status
 *   during that time returns BF = 1 with the AC. Nothing is refused while busy: a write is executed (the safe
 *   reading) and counted in `hdWritesWhileBusy`, which the I/O panel shows. Data reads are not blocked either: DIAGs
 *   reads 84h one NOP after its last init byte and needs the space the clear left (RP §7.2).
 * - In two-line mode DDRAM is 00h-27h and 40h-67h; the AC wraps from 27h to 40h and from 67h to 00h. In one-line mode
 *   it is 00h-4Fh.
 *
 * The including core defines, before including this file:
 *   HD_NOW()        a free-running 32-bit T-state counter (compared wrap-safe)
 *   HD_CLOCK_HZ()   the CPU clock in Hz, times the IDE's clock multiplier
 *
 * Every name here is `hd*`: one core includes one controller.
 */

#ifndef HD_NOW
#error "Define HD_NOW before including hd44780.c"
#endif

/* Execution times in microseconds at fosc = 270 kHz (datasheet table; Q8) */
#define HD_EXEC_US 37u
#define HD_EXEC_LONG_US 1520u

/* DDRAM by line: line 1 at indexes 0-39 (addresses 00h-27h), line 2 at 40-79 (40h-67h) */
static uint8_t hdDdram[80];
static uint8_t hdCgram[64];
/* The address counter, 7 bits, and whether it points into CGRAM */
static uint8_t hdAc;
static uint8_t hdAcCgram;
/* Entry mode: increment (I/D = 1) and display shift on write (S) */
static uint8_t hdIncrement;
static uint8_t hdShiftOnWrite;
/* Display control */
static uint8_t hdDisplayOn;
static uint8_t hdCursorOn;
static uint8_t hdBlinkOn;
/* Function set: 8-bit interface, two lines, 5x10 font */
static uint8_t hdEightBit;
static uint8_t hdTwoLines;
static uint8_t hdFont5x10;
/* The display shift, 0-39: the column the display's left edge shows */
static uint8_t hdShift;
/* 4-bit mode: a high nibble is waiting for its low half (writes), or the low half is next (reads) */
static uint8_t hdNibblePending;
static uint8_t hdNibbleHigh;
static uint8_t hdReadLowNext;
static uint8_t hdReadLatch;
/* The busy deadline in HD_NOW() T-states, and whether one is pending */
static uint32_t hdBusyUntil;
static uint8_t hdBusyArmed;
/* Writes made while the controller was busy since reset (the I/O panel's count) */
static uint32_t hdWritesWhileBusy;

static uint8_t hdIsBusy(void) {
  if (!hdBusyArmed) return 0u;
  if ((int32_t)(hdBusyUntil - HD_NOW()) > 0) return 1u;
  hdBusyArmed = 0u;
  return 0u;
}

static void hdStartBusy(uint32_t us) {
  const uint64_t tacts = ((uint64_t)HD_CLOCK_HZ() * us + 999999u) / 1000000u;
  hdBusyUntil = HD_NOW() + (uint32_t)tacts;
  hdBusyArmed = 1u;
}

/* The DDRAM index of an address, or -1 for an address no line has */
static int32_t hdDdramIndex(uint8_t address) {
  if (!hdTwoLines) return address < 80u ? (int32_t)address : -1;
  if (address < 0x28u) return address;
  if (address >= 0x40u && address < 0x68u) return 40 + (address - 0x40u);
  return -1;
}

/* Moves the AC one step in the entry mode's direction, wrapping as the chip does */
static void hdStepAc(void) {
  if (hdAcCgram) {
    hdAc = (uint8_t)((hdAc + (hdIncrement ? 1u : 0x3fu)) & 0x3fu);
    return;
  }
  if (!hdTwoLines) {
    hdAc = hdIncrement ? (uint8_t)(hdAc >= 0x4fu ? 0u : hdAc + 1u) : (uint8_t)(hdAc == 0u ? 0x4fu : hdAc - 1u);
    return;
  }
  if (hdIncrement) {
    if (hdAc == 0x27u) hdAc = 0x40u;
    else if (hdAc >= 0x67u) hdAc = 0x00u;
    else hdAc++;
  } else {
    if (hdAc == 0x40u) hdAc = 0x27u;
    else if (hdAc == 0x00u) hdAc = 0x67u;
    else hdAc--;
  }
}

static void hdShiftDisplay(uint8_t right) {
  hdShift = right ? (uint8_t)(hdShift == 0u ? 39u : hdShift - 1u) : (uint8_t)(hdShift >= 39u ? 0u : hdShift + 1u);
}

static void hdExecuteInstruction(uint8_t value) {
  if (value & 0x80u) {
    hdAc = value & 0x7fu;
    hdAcCgram = 0u;
    hdStartBusy(HD_EXEC_US);
  } else if (value & 0x40u) {
    hdAc = value & 0x3fu;
    hdAcCgram = 1u;
    hdStartBusy(HD_EXEC_US);
  } else if (value & 0x20u) {
    hdEightBit = (value & 0x10u) ? 1u : 0u;
    hdTwoLines = (value & 0x08u) ? 1u : 0u;
    hdFont5x10 = (value & 0x04u) ? 1u : 0u;
    hdNibblePending = 0u;
    hdStartBusy(HD_EXEC_US);
  } else if (value & 0x10u) {
    const uint8_t right = (value & 0x04u) ? 1u : 0u;
    if (value & 0x08u) {
      hdShiftDisplay(right);
    } else {
      const uint8_t saved = hdIncrement;
      hdIncrement = right;
      hdStepAc();
      hdIncrement = saved;
    }
    hdStartBusy(HD_EXEC_US);
  } else if (value & 0x08u) {
    hdDisplayOn = (value & 0x04u) ? 1u : 0u;
    hdCursorOn = (value & 0x02u) ? 1u : 0u;
    hdBlinkOn = (value & 0x01u) ? 1u : 0u;
    hdStartBusy(HD_EXEC_US);
  } else if (value & 0x04u) {
    hdIncrement = (value & 0x02u) ? 1u : 0u;
    hdShiftOnWrite = (value & 0x01u) ? 1u : 0u;
    hdStartBusy(HD_EXEC_US);
  } else if (value & 0x02u) {
    hdAc = 0u;
    hdAcCgram = 0u;
    hdShift = 0u;
    hdStartBusy(HD_EXEC_LONG_US);
  } else if (value & 0x01u) {
    for (uint32_t i = 0u; i < 80u; i++) hdDdram[i] = 0x20u;
    hdAc = 0u;
    hdAcCgram = 0u;
    hdShift = 0u;
    hdIncrement = 1u;
    hdStartBusy(HD_EXEC_LONG_US);
  }
}

static void hdWriteData(uint8_t value) {
  if (hdAcCgram) {
    hdCgram[hdAc & 0x3fu] = value;
  } else {
    const int32_t index = hdDdramIndex(hdAc);
    if (index >= 0) hdDdram[index] = value;
    if (hdShiftOnWrite) hdShiftDisplay(hdIncrement ? 0u : 1u);
  }
  hdStepAc();
  hdStartBusy(HD_EXEC_US);
}

static uint8_t hdReadData(void) {
  uint8_t value;
  if (hdAcCgram) {
    value = hdCgram[hdAc & 0x3fu];
  } else {
    const int32_t index = hdDdramIndex(hdAc);
    value = index >= 0 ? hdDdram[index] : 0x20u;
  }
  hdStepAc();
  hdStartBusy(HD_EXEC_US);
  return value;
}

/* The status byte: BF and the AC, without side effects */
static uint8_t hdPeekStatus(void) { return (uint8_t)((hdIsBusy() ? 0x80u : 0u) | (hdAc & 0x7fu)); }

/* A bus write: rs = 0 instruction, 1 data */
static void hdWrite(uint8_t rs, uint8_t value) {
  if (hdIsBusy()) hdWritesWhileBusy++;
  if (!hdEightBit) {
    if (!hdNibblePending) {
      hdNibbleHigh = value & 0xf0u;
      hdNibblePending = 1u;
      return;
    }
    hdNibblePending = 0u;
    value = (uint8_t)(hdNibbleHigh | (value >> 4));
  }
  if (rs) hdWriteData(value);
  else hdExecuteInstruction(value);
}

/* A bus read: rs = 0 status, 1 data */
static uint8_t hdRead(uint8_t rs) {
  if (!hdEightBit) {
    if (hdReadLowNext) {
      hdReadLowNext = 0u;
      return (uint8_t)(hdReadLatch << 4);
    }
    hdReadLatch = rs ? hdReadData() : hdPeekStatus();
    hdReadLowNext = 1u;
    return hdReadLatch & 0xf0u;
  }
  return rs ? hdReadData() : hdPeekStatus();
}

/*
 * Power-on: the datasheet's internal reset state (display clear, 8-bit, one line, 5x8, display off, increment, no
 * shift). DDRAM keeps whatever it held, so a power-on fills it with spaces once and a RESET of the machine (the LCD is
 * not reset by the board's RESET line) keeps it.
 */
static void hdPowerOn(void) {
  for (uint32_t i = 0u; i < 80u; i++) hdDdram[i] = 0x20u;
  for (uint32_t i = 0u; i < 64u; i++) hdCgram[i] = 0u;
  hdAc = 0u;
  hdAcCgram = 0u;
  hdIncrement = 1u;
  hdShiftOnWrite = 0u;
  hdDisplayOn = 0u;
  hdCursorOn = 0u;
  hdBlinkOn = 0u;
  hdEightBit = 1u;
  hdTwoLines = 0u;
  hdFont5x10 = 0u;
  hdShift = 0u;
  hdNibblePending = 0u;
  hdReadLowNext = 0u;
  hdBusyArmed = 0u;
  hdWritesWhileBusy = 0u;
}

/*
 * The visible window of a `columns` x `rows` display as character codes, row by row: rows 0 and 1 are DDRAM lines 1
 * and 2 from the shift; rows 2 and 3 continue them 20 columns on (a 20x4 is a 40x2 folded: 80h, C0h, 94h, D4h).
 */
static void hdVisibleCells(uint8_t *out, uint32_t columns, uint32_t rows) {
  for (uint32_t r = 0u; r < rows; r++) {
    const uint32_t line = hdTwoLines ? (r & 1u) : 0u;
    const uint32_t start = (r >> 1) * columns + (hdTwoLines ? 0u : (r & 1u) * columns);
    for (uint32_t c = 0u; c < columns; c++) {
      const uint32_t col = (start + c + hdShift) % (hdTwoLines ? 40u : 80u);
      out[r * columns + c] = hdDdram[line * 40u + col];
    }
  }
}

/* Where the cursor shows in the visible window, row * columns + column, or -1 */
static int32_t hdCursorCell(uint32_t columns, uint32_t rows) {
  if (hdAcCgram) return -1;
  const int32_t index = hdDdramIndex(hdAc);
  if (index < 0) return -1;
  const uint32_t line = hdTwoLines ? (uint32_t)index / 40u : 0u;
  const uint32_t col = hdTwoLines ? (uint32_t)index % 40u : (uint32_t)index;
  const uint32_t width = hdTwoLines ? 40u : 80u;
  const uint32_t visible = (col + width - hdShift) % width;
  for (uint32_t r = 0u; r < rows; r++) {
    const uint32_t rowLine = hdTwoLines ? (r & 1u) : 0u;
    const uint32_t start = (r >> 1) * columns + (hdTwoLines ? 0u : (r & 1u) * columns);
    if (rowLine == line && visible >= start && visible < start + columns) return (int32_t)(r * columns + visible - start);
  }
  return -1;
}
