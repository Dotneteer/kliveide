#include <stdint.h>

#define SP48_MEMORY_SIZE 0x10000u
#define SP48_DISPLAY_WIDTH 256u
#define SP48_DISPLAY_HEIGHT 192u
/* The Timex core (`timex.c`) builds this machine with two buffer pixels per Spectrum pixel */
#ifndef SP48_SCREEN_BUFFER_WIDTH_MAX
#define SP48_SCREEN_BUFFER_WIDTH_MAX 352u
#endif
#define SP48_SCREEN_BUFFER_LINES_MAX 288u
#define SP48_PIXEL_BUFFER_GUARD_LINES 4u
#define SP48_PIXEL_BUFFER_WORDS_MAX \
  (SP48_SCREEN_BUFFER_WIDTH_MAX * (SP48_SCREEN_BUFFER_LINES_MAX + SP48_PIXEL_BUFFER_GUARD_LINES))
#define SP48_TACTS_PER_FRAME_PAL 69888u
#define SP48_TACTS_PER_FRAME_MAX SP48_TACTS_PER_FRAME_PAL
#ifndef SP48_BASE_CLOCK_FREQUENCY_PAL
#define SP48_BASE_CLOCK_FREQUENCY_PAL 3500000u
#endif
#ifndef SP48_BASE_CLOCK_FREQUENCY_NTSC
#define SP48_BASE_CLOCK_FREQUENCY_NTSC 3527500u
#endif
#define SP48_DEFAULT_SAMPLE_RATE 44100u
#define SP48_AUDIO_SAMPLE_CAPACITY 2048u
#define SP48_AUDIO_TRANSITION_CAPACITY 8192u
#define SP48_AUDIO_SAMPLE_SCALE 32767.0
#define SP48_TAPE_MAX_BLOCKS 512u
#define SP48_TAPE_DATA_CAPACITY 0x400000u
#define SP48_TAPE_FILENAME_CAPACITY 260u
#define SP48_TAPE_SAVE_MAX_BLOCKS 64u
#define SP48_TAPE_SAVE_DATA_CAPACITY 0x100000u
#define SP48_TAPE_HEADER_PILOT_COUNT 8063u
#define SP48_TAPE_DATA_PILOT_COUNT 3223u
#define SP48_TAPE_MIN_SAVE_PILOT_PULSE_COUNT 3000u
#define SP48_TAPE_SAVE_PULSE_TOLERANCE 24u
/*
 * A SAVE has ended once the MIC bit stays still this long. The ROM waits 50 frames between the header
 * and the data, and a faster clock has more T-states in a frame, so the limit is in frames.
 */
#define SP48_TAPE_TOO_LONG_SAVE_PAUSE (75u * sp48TactsInCurrentFrame)
#define SP48_TAPE_PILOT_PULSE_LENGTH 2168u
#define SP48_TAPE_SYNC1_PULSE_LENGTH 667u
#define SP48_TAPE_SYNC2_PULSE_LENGTH 735u
#define SP48_TAPE_BIT0_PULSE_LENGTH 855u
#define SP48_TAPE_BIT1_PULSE_LENGTH 1710u
#define SP48_TAPE_TERM_SYNC_PULSE_LENGTH 947u
/* The ROM's tape routines the tape device traps (the Timex core sets them per ROM) */
#ifndef SP48_TAPE_LOAD_BYTES_ROUTINE
#define SP48_TAPE_LOAD_BYTES_ROUTINE 0x056cu
#define SP48_TAPE_LOAD_BYTES_INVALID_HEADER_ROUTINE 0x05b6u
#define SP48_TAPE_LOAD_BYTES_RESUME_ROUTINE 0x05e2u
#define SP48_TAPE_SAVE_BYTES_ROUTINE 0x04c2u
#endif
#define SP48_DIAGNOSTIC_TAPE_BLOCK_OVERFLOW 0x00000004u
#define SP48_DIAGNOSTIC_TAPE_DATA_OVERFLOW 0x00000008u
#define SP48_DIAGNOSTIC_TAPE_UPLOAD_INCOMPLETE 0x00000010u
#define SP48_DIAGNOSTIC_TAPE_SAVE_DATA_OVERFLOW 0x00000040u
#define SP48_DIAGNOSTIC_TAPE_SAVE_BLOCK_OVERFLOW 0x00000080u
#define SP48_DIAGNOSTIC_TAPE_SAVE_MALFORMED_PULSE 0x00000100u

#define SP48_TAPE_MODE_PASSIVE 0u
#define SP48_TAPE_MODE_LOAD 1u
#define SP48_TAPE_MODE_SAVE 2u

#define SP48_TAPE_PHASE_NONE 0u
#define SP48_TAPE_PHASE_PILOT 1u
#define SP48_TAPE_PHASE_SYNC 2u
#define SP48_TAPE_PHASE_DATA 3u
#define SP48_TAPE_PHASE_TERM_SYNC 4u
#define SP48_TAPE_PHASE_PAUSE 5u
#define SP48_TAPE_PHASE_COMPLETED 6u

#define SP48_TAPE_SAVE_PHASE_NONE 0u
#define SP48_TAPE_SAVE_PHASE_PILOT 1u
#define SP48_TAPE_SAVE_PHASE_SYNC1 2u
#define SP48_TAPE_SAVE_PHASE_SYNC2 3u
#define SP48_TAPE_SAVE_PHASE_DATA 4u
#define SP48_TAPE_SAVE_PHASE_ERROR 5u

#define SP48_TAPE_MIC_PULSE_NONE 0u
#define SP48_TAPE_MIC_PULSE_TOO_SHORT 1u
#define SP48_TAPE_MIC_PULSE_TOO_LONG 2u
#define SP48_TAPE_MIC_PULSE_PILOT 3u
#define SP48_TAPE_MIC_PULSE_SYNC1 4u
#define SP48_TAPE_MIC_PULSE_SYNC2 5u
#define SP48_TAPE_MIC_PULSE_BIT0 6u
#define SP48_TAPE_MIC_PULSE_BIT1 7u
#define SP48_TAPE_MIC_PULSE_TERM_SYNC 8u

#define SP48_RENDER_PHASE_NONE 0u
#define SP48_RENDER_PHASE_BORDER 1u
#define SP48_RENDER_PHASE_BORDER_FETCH_PIXEL 2u
#define SP48_RENDER_PHASE_BORDER_FETCH_ATTR 3u
#define SP48_RENDER_PHASE_DISPLAY_B1 4u
#define SP48_RENDER_PHASE_DISPLAY_B2 5u
#define SP48_RENDER_PHASE_DISPLAY_B1_FETCH_B2 6u
#define SP48_RENDER_PHASE_DISPLAY_B1_FETCH_A2 7u
#define SP48_RENDER_PHASE_DISPLAY_B2_FETCH_B1 8u
#define SP48_RENDER_PHASE_DISPLAY_B2_FETCH_A1 9u

typedef struct Sp48ScreenConfig {
  uint16_t verticalSyncLines;
  uint16_t nonVisibleBorderTopLines;
  uint16_t borderTopLines;
  uint16_t borderBottomLines;
  uint16_t nonVisibleBorderBottomLines;
  uint16_t displayLines;
  uint16_t borderLeftTime;
  uint16_t borderRightTime;
  uint16_t displayLineTime;
  uint16_t horizontalBlankingTime;
  uint16_t nonVisibleBorderRightTime;
  uint16_t pixelDataPrefetchTime;
  uint16_t attributeDataPrefetchTime;
  uint8_t contentionValues[8];
  /*
   * How many T-states the ULA's real memory reads come after the T-states this table fetches at
   * (`dev/plans/SPECTRUM_ULA_ACCURACY_PLAN.md` §1.2): 4 on the 48K, 2 on the 128K/+2 - the offset the
   * floating bus already used (its byte is the table's fetch of `delay + 1` T-states before the
   * port read). A CPU write and an `OUT` to the border take effect against the real reads; 0 keeps
   * the old behaviour on the machines no measurement covers yet (+2A/+3, Timex, Pentagon, Scorpion).
   */
  uint8_t ulaFetchDelay;
} Sp48ScreenConfig;

typedef struct Sp48AudioSample {
  int16_t left;
  int16_t right;
} Sp48AudioSample;

typedef struct Sp48TapeBlock {
  uint32_t offset;
  uint32_t length;
  uint32_t pauseAfter;
  uint32_t pilotPulseLength;
  uint32_t sync1PulseLength;
  uint32_t sync2PulseLength;
  uint32_t zeroBitPulseLength;
  uint32_t oneBitPulseLength;
  uint32_t endSyncPulseLength;
  uint8_t lastByteUsedBits;
  uint32_t pilotPulseCount;
  /* The data is explicit pulses (zx-spectrum-tape.c) */
  uint8_t pulses;
} Sp48TapeBlock;

typedef struct Sp48SavedTapeBlock {
  uint32_t offset;
  uint32_t length;
} Sp48SavedTapeBlock;

// ----------------------------------------------------------------------------
// Static machine state

static uint8_t sp48Memory[SP48_MEMORY_SIZE];
static uint8_t sp48KeyboardLines[8];
static uint8_t sp48KeyboardSelectedLineValue[256];
static uint8_t sp48Contention[SP48_TACTS_PER_FRAME_MAX];
static uint8_t sp48RenderingPhase[SP48_TACTS_PER_FRAME_MAX];
static uint16_t sp48RenderingPixelAddress[SP48_TACTS_PER_FRAME_MAX];
static uint16_t sp48RenderingAttributeAddress[SP48_TACTS_PER_FRAME_MAX];
static uint32_t sp48RenderingPixelIndex[SP48_TACTS_PER_FRAME_MAX];
static uint32_t sp48PixelBuffer[SP48_PIXEL_BUFFER_WORDS_MAX];
static uint32_t sp48AttrColors[2][256][2];
static uint8_t sp48AttrColorsInitialized;
static Sp48AudioSample sp48AudioSamples[SP48_AUDIO_SAMPLE_CAPACITY];
static Sp48TapeBlock sp48TapeBlocks[SP48_TAPE_MAX_BLOCKS];
static Sp48SavedTapeBlock sp48SavedTapeBlocks[SP48_TAPE_SAVE_MAX_BLOCKS];
static uint8_t sp48TapeData[SP48_TAPE_DATA_CAPACITY];
static uint8_t sp48TapeFileName[SP48_TAPE_FILENAME_CAPACITY];
static uint8_t sp48TapeSaveData[SP48_TAPE_SAVE_DATA_CAPACITY];

static uint32_t sp48Frames;
static uint32_t sp48Tacts;
/*
 * The model byte of an execution-history context: 0 the 16K, 1 the 48K; on the Timex core the
 * Timex model (`timexHardReset`). Volatile debug bookkeeping: set by the hard reset that creates the
 * machine, so a restored state keeps the live machine's value.
 */
static uint8_t sp48HistoryModel = 1u;
/*
 * What the host's tact counter is ahead of the internal one (see `sp48ShiftTactOrigin`). Every
 * export that hands out or takes an absolute tact adds or removes it, so the host sees one
 * continuous 32-bit counter, as before.
 */
static uint32_t sp48TactEpoch;
static uint32_t sp48TactsInFrame = SP48_TACTS_PER_FRAME_PAL;
static uint32_t sp48ClockMultiplier = 1u;
static uint32_t sp48TargetClockMultiplier = 1u;
static uint32_t sp48TactsInCurrentFrame = SP48_TACTS_PER_FRAME_PAL;
static uint32_t sp48RasterLines;
static uint32_t sp48ScreenLineTime;
static uint32_t sp48TimingScreenWidth;
static uint32_t sp48TimingScreenLines;
static uint32_t sp48FirstDisplayLine;
static uint32_t sp48FirstVisibleLine;
static uint32_t sp48FirstVisibleBorderTact;
static uint32_t sp48DisplayLeftPixel;
static uint32_t sp48DisplayTopLine;
static uint32_t sp48BaseClockFrequency = SP48_BASE_CLOCK_FREQUENCY_PAL;
static uint32_t sp48AudioSampleRate = SP48_DEFAULT_SAMPLE_RATE;
static uint32_t sp48AudioSampleCount;
static double sp48AudioSampleLength;
static double sp48AudioNextSampleTact;
static uint32_t sp48AudioNextSampleTactFloor;
static uint32_t sp48AudioLastLevelChangeTact;
static double sp48AudioAccumulatedEar;
static double sp48AudioAccumulatedMic;
static double sp48AudioAccumulatedTacts;
static double sp48AudioSampleWindowStartTact;
static uint8_t sp48AudioSampleWindowStartEar;
static uint8_t sp48AudioSampleWindowStartMic;
static uint32_t sp48AudioTransitionCount;
static uint32_t sp48AudioTransitionTacts[SP48_AUDIO_TRANSITION_CAPACITY];
static uint8_t sp48AudioTransitionEar[SP48_AUDIO_TRANSITION_CAPACITY];
static uint8_t sp48AudioTransitionMic[SP48_AUDIO_TRANSITION_CAPACITY];
static double sp48DcFilterPrevInputLeft;
static double sp48DcFilterPrevInputRight;
static double sp48DcFilterPrevOutputLeft;
static double sp48DcFilterPrevOutputRight;
static uint32_t sp48DiagnosticFlags;
static uint32_t sp48TotalContentionDelaySinceStart;
static uint32_t sp48ContentionDelaySincePause;
static uint32_t sp48CpuInstructionsExecuted;
static uint32_t sp48CpuFrameSliceInstructions;
static uint32_t sp48NextFrameStartTact;
static uint32_t sp48FrameCompleted;
/*
 * A frame has begun (`beginMachineFrame`) since the reset. With `sp48FrameCompleted` clear, that
 * frame is still in progress - a history stop target or the debug loop left it mid-way - and the
 * next fast frame continues it instead of beginning another (REVERSE_DEBUGGING_PLAN D4).
 */
static uint32_t sp48FrameBegun;
static uint32_t sp48InterruptsRaised;
static uint8_t sp48InterruptLineActive;
static uint32_t sp48RomUploadCount;
static uint32_t sp48RomChecksum;
static uint8_t sp48PortFeValue;
static uint8_t sp48BorderColor;
static uint32_t sp48BorderFrameStartTact;
static uint32_t sp48LastRenderedFrameTact;
static uint8_t sp48PixelByte1;
static uint8_t sp48PixelByte2;
static uint8_t sp48AttrByte1;
static uint8_t sp48AttrByte2;
static uint8_t sp48EarBit;
static uint8_t sp48MicBit;
static uint8_t sp48BeeperLevel;
static uint32_t sp48EarBitChangedFrom0Tacts;
static uint32_t sp48EarBitChangedFrom1Tacts;
static uint8_t sp48CaptureBusEvents = 1u;
static uint32_t sp48TapeBlockCount;
static uint32_t sp48TapeDataLength;
static uint32_t sp48TapeCurrentBlockIndex;
static uint32_t sp48TapeUploadBlockCount;
static uint32_t sp48TapeUploadDataLength;
static uint8_t sp48TapeUploadActive;
static uint8_t sp48TapeLoaded;
static uint8_t sp48TapeEof;
static uint8_t sp48TapeMode;
static uint8_t sp48TapePlayPhase;
static uint32_t sp48TapeStartTact;
static uint32_t sp48TapePilotEndPos;
static uint32_t sp48TapeSync1EndPos;
static uint32_t sp48TapeSync2EndPos;
static uint32_t sp48TapeBitStartPos;
static uint32_t sp48TapeBitPulseLength;
static uint32_t sp48TapeDataIndex;
static uint8_t sp48TapeBitMask;
static uint32_t sp48TapeTermEndPos;
static uint32_t sp48TapePauseEndPos;
static uint8_t sp48TapeEarBit;
static uint32_t sp48TapeModeChangeCount;
static uint32_t sp48TapeLastModeChangeTact;
static uint32_t sp48TapeLastModeChangePc;
static uint32_t sp48TapeLoadStartCount;
static uint32_t sp48TapeSaveStartCount;
static uint8_t sp48TapeFastLoad = 1u;
static uint8_t sp48TapeSaveMicBit;
static uint8_t sp48TapeSavePhase;
static uint8_t sp48TapeSavePreviousDataPulse;
static uint8_t sp48TapeSaveLastPulse;
static uint8_t sp48TapeSaveBitOffset;
static uint8_t sp48TapeSaveDataByte;
static uint32_t sp48TapeSaveLastMicBitTact;
static uint32_t sp48TapeSavePilotPulseCount;
static uint32_t sp48TapeSavedBlockCount;
static uint32_t sp48TapeSavedDataLength;
static uint32_t sp48TapeSavedRevision;
static uint32_t sp48TapeSaveCurrentBlockOffset;
static uint32_t sp48TapeSaveCurrentBlockLength;
#ifdef SP48_SCLD
/* The Timex SCLD (`zx-spectrum-scld.c`): port $FF, the 64-column BRIGHT bit, the Kempston port */
static uint8_t sp48ScldPortFf;
static uint8_t sp48ScldHiresBright = 1u;
static uint8_t sp48KempstonState;
/*
 * The model's hardware (`timexHardReset`): the TC2048 has the Kempston port and the flat 48K map;
 * the TC2068/TS2068 have the 8K chunk map (port $F4), the AY on $F5/$F6 with the joysticks, and
 * decode the full low byte of every port, $FE included.
 */
static uint8_t sp48TimexKempston = 1u;
static uint8_t sp48TimexChunked;
static uint8_t sp48TimexHasAy;
static uint8_t sp48TimexFullDecode;
/* Port $F4, the Horizontal Select Register: bit n set maps chunk n from DOCK or EXROM ($FF bit 7) */
static uint8_t sp48TimexPortF4;
/* The two joysticks' pins, Kempston order (right, left, down, up, fire), active high */
static uint8_t sp48TimexJoystick[2];
/* The 8K Extension ROM, and the DOCK (cartridge) bank: 64K of data and a type per chunk */
static uint8_t sp48TimexExrom[0x2000];
static uint8_t sp48TimexExromLoaded;
static uint8_t sp48TimexDock[0x10000];
/* Per DOCK chunk, as a .dck header says: bit 0 RAM (else ROM), bit 1 present */
static uint8_t sp48TimexDockChunkType[8];
/* What a chunk with nothing behind it reads */
static uint8_t sp48TimexOpenBus[0x2000];
/* The CPU's view of the address space: where each 8K chunk reads and writes, and its source */
static uint8_t *sp48TimexChunkBase[8];
static uint8_t sp48TimexChunkWritable[8];
static uint8_t sp48TimexChunkSource[8];
static uint8_t sp48TimexChunkMapValid;
#endif

static void setNextAudioSample(void);
static void renderUlaUntilCurrentTact(void);
static void renderUlaBeforeWrite(void);
static uint32_t normalizeClockMultiplier(uint32_t value);

#include "../../../zxSpectrum/wasm/common/zx-spectrum-audio-channels.c"
#ifdef SP48_SCLD
/* The TC2068/TS2068's AY-3-8912 (`zx-spectrum-psg.c`, as the 128K's), clocked at CPU / 2 */
#define sp128Tacts sp48Tacts
#define SP128_PSG_CHANNEL_TAPS
#include "../../../zxSpectrum/wasm/common/zx-spectrum-psg.c"
#undef sp128Tacts
#endif
#ifndef SP48_SCLD
/*
 * The DivMMC (`zx-spectrum-divmmc-classic.c`; dev/plans/DISK_IMAGES_AND_FILE_SYSTEMS_PLAN.md C4): the 48K's
 * only, not the Timex build's - the host connects it (`sp48DivMmcSetPresent`). The ROM is always the
 * 48K BASIC ROM, so every entry point is live. `sp48Memory` holds the ROM itself at $0000, so while
 * the DivMMC is mapped its view replaces those bytes and `sp48RomShadow` keeps the ROM.
 */
static uint8_t sp48RomShadow[0x4000u];
static void sp48RomSlotRemapped(void);
/*
 * The Interface 1 (`zx-spectrum-if1.c`; dev/plans/MICRODRIVE_PLAN.md): the 48K's only, not the Timex
 * build's - the host connects it (`sp48If1SetPresent`). While its ROM is paged, its view replaces the
 * ROM's bytes in `sp48Memory`, as the DivMMC's does; the host never connects both.
 */
static uint8_t sp48RzxPlaying(void);
#define ZXIF1_PREFIX sp48
#define ZXIF1_NOW() sp48Tacts
#define ZXIF1_TACTS_PER_MS() \
  ((double)sp48BaseClockFrequency * (double)(sp48ClockMultiplier == 0u ? 1u : sp48ClockMultiplier) / 1000.0)
#define ZXIF1_FRAME_END() (sp48NextFrameStartTact + sp48TactsInCurrentFrame)
#define ZXIF1_REMAPPED() sp48RomSlotRemapped()
#define ZXIF1_RZX_PLAYING() (sp48RzxPlaying() != 0u)
#include "../../../zxSpectrum/wasm/common/zx-spectrum-if1.c"
#define ZXDC_PREFIX sp48
#define ZXDC_ROM3_PRESENT() 1
#define ZXDC_TACTS sp48Tacts
#define ZXDC_REMAPPED() sp48RomSlotRemapped()
#include "../../../zxSpectrum/wasm/common/zx-spectrum-divmmc-classic.c"
/* $0000-$3FFF of the flat memory: the DivMMC's view, the Interface 1's, or the ROM */
static void sp48RomSlotRemapped(void) {
  const uint8_t *source = zxdcMapped != 0u ? zxdcView : zxIf1Paged != 0u ? zxIf1View : sp48RomShadow;
  for (uint32_t i = 0u; i < 0x4000u; i++) sp48Memory[i] = source[i];
}
#else
/* The Timex build has no DivMMC */
#define ZXDC_BEFORE_OPCODE_FETCH(pc) ((void)0)
#define ZXDC_AFTER_OPCODE_FETCH() ((void)0)
#define ZXDC_AFTER_RETN(opCode) ((void)0)
#define ZXDC_HOST_WAITING() 0
#define zxdcNmiBeforeCycle() 0u
#define zxdcNmiAfterCycle(raised) ((void)(raised))
#define zxdcReset(hard) ((void)0)
#define zxdcWrite(address, value) 0u
#define zxdcMapped 0u
/* ... and no Interface 1 */
#define ZXIF1_BEFORE_OPCODE_FETCH(pc) ((void)0)
#define ZXIF1_AFTER_OPCODE_FETCH(pc) ((void)0)
#define zxIf1Paged 0u
#define zxIf1Frozen() 0u
#define zxIf1Reset() ((void)0)
#define zxIf1ShiftTactOrigin(by) ((void)(by))
#endif
#include "sp48-memory.c"
#include "../../../zxSpectrum/wasm/common/zx-spectrum-ula.c"

uint32_t sp48ReadPort(uint32_t address);
uint32_t sp48ReadFloatingBus(void);
void sp48WritePort(uint32_t address, uint32_t value);
uint32_t sp48TapeGetEarBit(void);
void sp48TapeProcessMicBit(uint32_t micBit);
uint32_t sp48ExecuteInstruction(void);

#if defined(__clang__) || defined(__GNUC__)
#define SP48_CPU_NOINLINE __attribute__((noinline))
#else
#define SP48_CPU_NOINLINE
#endif

static void SP48_CPU_NOINLINE sp48CpuTactPlusN(uint32_t value);
static void SP48_CPU_NOINLINE sp48CpuApplyContention(void);
static uint8_t *sp48CpuMemoryPtr(void);
static void sp48CpuPokeMemory(uint32_t address, uint32_t value);
static uint32_t sp48CpuReadPort(uint32_t address);
static void sp48CpuWritePort(uint32_t address, uint32_t value);
static uint8_t sp48CpuCaptureBusEvents(void);
static void SP48_CPU_NOINLINE sp48CpuDelayPortAccess(uint32_t address);
static void SP48_CPU_NOINLINE sp48CpuDelayMemoryRead(uint32_t address);
static void SP48_CPU_NOINLINE sp48CpuDelayAddressBusAccess(uint32_t address);

static void SP48_CPU_NOINLINE sp48CpuDelayPortRead(uint32_t address);
static void SP48_CPU_NOINLINE sp48CpuDelayPortWrite(uint32_t address);

/* The DivMMC's entry points, its delayed mapping and RETN; the Interface 1's paging (none in the Timex build) */
#define Z80_BEFORE_OPCODE_FETCH() \
  do { \
    ZXDC_BEFORE_OPCODE_FETCH(cpu.pc); \
    ZXIF1_BEFORE_OPCODE_FETCH(cpu.pc); \
  } while (0)
#define Z80_AFTER_OPCODE_FETCH() \
  do { \
    ZXDC_AFTER_OPCODE_FETCH(); \
    ZXIF1_AFTER_OPCODE_FETCH(cpu.pc); \
  } while (0)
#define Z80_AFTER_RETN() ZXDC_AFTER_RETN(cpu.opCode)
#define Z80_EXTERNAL_BUS 1
#define Z80_MEMORY_PTR() sp48CpuMemoryPtr()
#define Z80_READ_MEMORY(address) sp48CpuReadMemory((uint32_t)(address))
#define Z80_WRITE_MEMORY(address, value) sp48CpuWriteMemory((uint32_t)(address), (uint32_t)(value))
#define Z80_POKE_MEMORY(address, value) sp48CpuPokeMemory((uint32_t)(address), (uint32_t)(value))
#define Z80_READ_PORT(address) sp48CpuReadPort((uint32_t)(address))
#define Z80_WRITE_PORT(address, value) sp48CpuWritePort((uint32_t)(address), (uint32_t)(value))
#define Z80_CAPTURE_BUS_EVENTS() sp48CpuCaptureBusEvents()
#define Z80_TACT_PLUS_N(value) sp48CpuTactPlusN((uint32_t)(value))
#define Z80_DELAY_MEMORY_READ(address) sp48CpuDelayMemoryRead((uint32_t)(address))
#define Z80_DELAY_MEMORY_WRITE(address) sp48CpuDelayMemoryRead((uint32_t)(address))
#define Z80_DELAY_ADDRESS_BUS_ACCESS(address) sp48CpuDelayAddressBusAccess((uint32_t)(address))
/* The ULA cannot stop the CPU in a refresh (z80.c); the Timex's SCLD keeps the old behaviour */
#ifndef SP48_SCLD
#define Z80_DELAY_REFRESH_BUS_ACCESS(address) ((void)(address))
#endif
#define Z80_DELAY_PORT_READ(address) sp48CpuDelayPortRead((uint32_t)(address))
#define Z80_DELAY_PORT_WRITE(address) sp48CpuDelayPortWrite((uint32_t)(address))
/* RZX (`zx-spectrum-rzx.c`): the fetch counter counts every refresh but the INT acknowledge's */
static inline void rzxCountFetch(void);
static inline void rzxIntAck(void);
/* Not under the benchmark-only strip (`z80.c`): no RZX recording, so no fetch count */
#ifndef Z80_BENCH_STRIP_DEBUG
#define SP48_REFRESH_RZX() rzxCountFetch()
#define Z80_INT_ACK() rzxIntAck()
#else
#define SP48_REFRESH_RZX() ((void)0)
#endif
/*
 * Snow (`zx-spectrum-ula.c`): a refresh with I in $40-$7F disturbs the ULA's read. One compare while
 * I is anywhere else, so the fast frame does not slow down. The Timex's SCLD has no snow.
 */
#ifdef SP48_SCLD
#define Z80_REFRESH(address) SP48_REFRESH_RZX()
#else
#define Z80_REFRESH(address) \
  do { \
    SP48_REFRESH_RZX(); \
    if (__builtin_expect(((address) & 0xc000u) == 0x4000u, 0) && ulaSnowEnabled != 0u) ulaSnowRefresh((uint8_t)(address)); \
  } while (0)
#endif
/* The execution-history recorder's hooks; the recorder and this machine's macros for it are at the
   end of this file (`dev/plans/EXECUTION_HISTORY_ALL_CORES_PLAN.md` Phase 1) */
#include "../../../../z80/wasm/z80-history.h"
/* The access profile's hooks; the module and this machine's mapping for it are at the end of this
   file (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` Phase 0) */
#include "../../../../z80/wasm/z80-profile.h"
#include "../../../../z80/wasm/z80.c"
/* The CPU's registers and debugger state, exported as `sp48GetCpuAf` ... (WASM_CORE_LEAN_AND_DEBUG_PLAN D8) */
#define Z80_EXPORT_PREFIX sp48
#include "../../../../z80/wasm/z80-cpu-exports.c"
#define RZX_CORE_PREFIX sp48
#include "../../../zxSpectrum/wasm/common/zx-spectrum-rzx.c"

static void SP48_CPU_NOINLINE sp48CpuTactPlusN(uint32_t value) {
  cpu.tacts += value;
  sp48Tacts += value;
  setNextAudioSample();
}

static void SP48_CPU_NOINLINE sp48CpuApplyContention(void) {
  const uint32_t delay = sp48Contention[currentFrameTact()];
  cpu.tacts += delay;
  sp48Tacts += delay;
  sp48TotalContentionDelaySinceStart += delay;
  sp48ContentionDelaySincePause += delay;
  setNextAudioSample();
}

static uint8_t *sp48CpuMemoryPtr(void) {
  return sp48Memory;
}

static void sp48CpuPokeMemory(uint32_t address, uint32_t value) {
  sp48Memory[address & 0xffffu] = (uint8_t)value;
}

/* Every port read the CPU makes; the RZX tap sits here, after all port merging (D7) */
static uint32_t sp48CpuReadPort(uint32_t address) {
#ifdef Z80_BENCH_STRIP_DEBUG
  return sp48ReadPort(address);
#endif
  if (rzxMode == RZX_MODE_OFF) return sp48ReadPort(address);
  uint32_t value;
  if (rzxMode == RZX_MODE_PLAY && rzxPlayNextIn(&value) != 0u) return value;
  value = sp48ReadPort(address);
  if (rzxMode == RZX_MODE_RECORD) rzxRecordIn(value);
  return value;
}

static void sp48CpuWritePort(uint32_t address, uint32_t value) {
  sp48WritePort(address, value);
}

static uint8_t sp48CpuCaptureBusEvents(void) {
  return sp48CaptureBusEvents;
}

static void SP48_CPU_NOINLINE sp48CpuDelayPortAccess(uint32_t address) {
  const uint8_t lowBit = (address & 0x0001u) != 0u ? 1u : 0u;
  if (isContendedIoAddress(address) != 0u) {
    if (lowBit != 0u) {
      sp48CpuApplyContention();
      sp48CpuTactPlusN(1u);
      sp48CpuApplyContention();
      sp48CpuTactPlusN(1u);
      sp48CpuApplyContention();
      sp48CpuTactPlusN(1u);
      sp48CpuApplyContention();
      sp48CpuTactPlusN(1u);
    } else {
      sp48CpuApplyContention();
      sp48CpuTactPlusN(1u);
      sp48CpuApplyContention();
      sp48CpuTactPlusN(3u);
    }
  } else if (lowBit != 0u) {
    sp48CpuTactPlusN(4u);
  } else {
    sp48CpuTactPlusN(1u);
    sp48CpuApplyContention();
    sp48CpuTactPlusN(3u);
  }
}

#ifndef SP48_SCLD
static uint8_t sp48RzxPlaying(void) {
  return rzxMode == RZX_MODE_PLAY ? 1u : 0u;
}

/* WAIT: the Interface 1 holds the CPU, in steps the beeper's sampling can follow */
static void sp48If1Stall(uint32_t tacts) {
  while (tacts > 0u) {
    const uint32_t step = tacts < 16u ? tacts : 16u;
    sp48CpuTactPlusN(step);
    tacts -= step;
  }
}
#endif

static void SP48_CPU_NOINLINE sp48CpuDelayPortRead(uint32_t address) {
  sp48CpuDelayPortAccess(address);
#ifndef SP48_SCLD
  if (ZXIF1_UNLIKELY(zxIf1Present != 0u)) sp48If1Stall(zxIf1PortWait(address, 0u));
#endif
}

static void SP48_CPU_NOINLINE sp48CpuDelayPortWrite(uint32_t address) {
  sp48CpuDelayPortAccess(address);
#ifndef SP48_SCLD
  if (ZXIF1_UNLIKELY(zxIf1Present != 0u)) sp48If1Stall(zxIf1PortWait(address, 1u));
#endif
}

static void SP48_CPU_NOINLINE sp48CpuDelayMemoryRead(uint32_t address) {
  if (SP48_CONTENDED_MEMORY(address)) {
    sp48CpuApplyContention();
  }
  sp48CpuTactPlusN(3u);
}

static void SP48_CPU_NOINLINE sp48CpuDelayAddressBusAccess(uint32_t address) {
  if (SP48_CONTENDED_MEMORY(address)) {
    sp48CpuApplyContention();
  }
}

#undef Z80_EXTERNAL_BUS
#undef Z80_MEMORY_PTR
#undef Z80_READ_MEMORY
#undef Z80_WRITE_MEMORY
#undef Z80_POKE_MEMORY
#undef Z80_READ_PORT
#undef Z80_WRITE_PORT
#undef Z80_CAPTURE_BUS_EVENTS
#undef Z80_TACT_PLUS_N
#undef Z80_DELAY_MEMORY_READ
#undef Z80_DELAY_MEMORY_WRITE
#undef Z80_DELAY_ADDRESS_BUS_ACCESS
#undef Z80_DELAY_REFRESH_BUS_ACCESS
#undef Z80_DELAY_PORT_READ
#undef Z80_DELAY_PORT_WRITE
#undef Z80_REFRESH
#undef SP48_REFRESH_RZX
#undef Z80_INT_ACK
#undef SP48_CPU_NOINLINE

#include "../../../zxSpectrum/wasm/common/zx-spectrum-keyboard.c"
#ifdef SP48_SCLD
/* The 2068s' AY joins the beeper in every audio sample */
#define SP48_AUDIO_BEFORE_SAMPLE(sampleEndTact) \
  do { if (sp48TimexHasAy != 0u) sp128PsgPrepareAudioSample(sampleEndTact); } while (0)
#define SP48_AUDIO_EXTRA_LEFT() (sp48TimexHasAy != 0u ? sp128PsgAudioLevel() : 0.0)
#define SP48_AUDIO_EXTRA_RIGHT() (sp48TimexHasAy != 0u ? sp128PsgAudioLevel() : 0.0)
#define SP48_AUDIO_AY_CHANNEL_LEVEL(channel) (sp48TimexHasAy != 0u ? sp128PsgChannelAudioLevel(channel) : 0.0)
#define SP48_AUDIO_HEARD_EXTRA_LEFT() (sp48TimexHasAy != 0u ? sp128PsgHeardAudioLevel() : 0.0)
#define SP48_AUDIO_HEARD_EXTRA_RIGHT() (sp48TimexHasAy != 0u ? sp128PsgHeardAudioLevel() : 0.0)
#endif
#include "../../../zxSpectrum/wasm/common/zx-spectrum-beeper.c"
#ifdef SP48_SCLD
#define SP48_PORT_IS_ULA(address) scldIsUlaPort(address)
#define SP48_PORT_READ_NON_FE(address) scldReadNonFePort(address)
#define SP48_PORT_WRITE_NON_FE(address, value) scldWriteNonFePort((address), (value))
#else
/* The DivMMC's ports, the Interface 1's, else the floating bus (the host never connects both) */
#define SP48_PORT_READ_NON_FE(address) \
  (zxdcIsPort(address) != 0u ? zxdcReadPort(address) \
    : zxIf1IsPort(address) != 0u ? zxIf1ReadPort(address) : sp48ReadFloatingBus())
#define SP48_PORT_WRITE_NON_FE(address, value) \
  do { \
    if (zxdcIsPort(address) != 0u) zxdcWritePort((address), (value)); \
    else if (zxIf1IsPort(address) != 0u) zxIf1WritePort((address), (value)); \
  } while (0)
#endif
#include "../../../zxSpectrum/wasm/common/zx-spectrum-ports.c"
#define SP48_EXTERNAL_TACT(tact) ((uint32_t)((tact) + sp48TactEpoch))
/* The fast-load trap writes RAM without an IN, so it is off while RZX plays or records (trap 3) */
#define SP48_TAPE_FAST_LOAD_BLOCKED() (rzxMode != RZX_MODE_OFF)
#ifndef SP48_SCLD
/* LD-BYTES and SA-BYTES are the 48K ROM's only while the Interface 1's ROM is not paged over them */
#define SP48_TAPE_TRAP_ACTIVE() (zxIf1Paged == 0u)
#endif
#include "../../../zxSpectrum/wasm/common/zx-spectrum-tape.c"

// ----------------------------------------------------------------------------
// Lifecycle and execution

static uint32_t normalizeClockMultiplier(uint32_t value) {
  switch (value) {
    case 1u:
    case 2u:
    case 4u:
    case 6u:
    case 8u:
    case 10u:
    case 12u:
    case 16u:
    case 20u:
    case 24u:
    case 32u:
    case 40u:
    case 48u:
    case 56u:
    case 64u:
      return value;
    default:
      return 1u;
  }
}

static void beginMachineFrame(void) {
  sp48FrameCompleted = 0u;
  sp48FrameBegun = 1u;

  if (sp48ClockMultiplier != sp48TargetClockMultiplier) {
    sp48ClockMultiplier = sp48TargetClockMultiplier;
    sp48TactsInCurrentFrame = sp48TactsInFrame * sp48ClockMultiplier;
  }

  beginAudioFrame();
  beginBorderFrame(sp48NextFrameStartTact);
  sp48CpuFrameSliceInstructions = 0u;
}

/*
 * The tact counter's origin.
 *
 * The counter is 32 bits, and the frame loop, the frame position, the beeper's sample schedule and
 * the PSG compare absolute tact points by value (`sp48Tacts < frameEndTact`, doubles against the
 * counter). At the 2^32 wrap - about 20 minutes at 3.5 MHz - `frameEndTact` wrapped to a small
 * number while the counter did not, and the machine stopped for good: no instruction ran, no frame
 * completed (issue #1374).
 *
 * So the counter never gets there. Once a frame starts past SP48_TACT_REBASE_THRESHOLD, every
 * absolute tact point moves back by that frame's start, and the epoch keeps what was taken off.
 * Differences between points (a tape pulse's length, a sample window) are unchanged, and so is
 * everything the host sees: the exports add the epoch back.
 */
#define SP48_TACT_REBASE_THRESHOLD 0x40000000u

/* Moves every absolute tact point back by `amount` (forward when negative) */
static void sp48ShiftTactOrigin(int64_t amount) {
  const uint32_t by = (uint32_t)amount;
  const double byDouble = (double)amount;
  sp48Tacts -= by;
  cpu.tacts -= by;
  sp48NextFrameStartTact -= by;
  sp48BorderFrameStartTact -= by;
  sp48AudioNextSampleTact -= byDouble;
  sp48AudioNextSampleTactFloor = sp48AudioNextSampleTact >= 4294967295.0
    ? 0xffffffffu
    : (uint32_t)sp48AudioNextSampleTact;
  sp48AudioLastLevelChangeTact -= by;
  sp48AudioSampleWindowStartTact -= byDouble;
  for (uint32_t i = 0u; i < sp48AudioTransitionCount; i++) sp48AudioTransitionTacts[i] -= by;
  sp48EarBitChangedFrom0Tacts -= by;
  sp48EarBitChangedFrom1Tacts -= by;
  sp48TapeStartTact -= by;
  sp48TapeLastModeChangeTact -= by;
  sp48TapeSaveLastMicBitTact -= by;
  zxIf1ShiftTactOrigin(by);
#ifdef SP48_SCLD
  sp128PsgNextClockTact -= by;
  sp128PsgLastAccumulationTact -= byDouble;
#endif
}

static void completeMachineFrame(void) {
  if (sp48FrameCompleted == 0u) {
    return;
  }

  renderUlaUntilCurrentTact();
  sp48NextFrameStartTact += sp48TactsInCurrentFrame;
  sp48Frames++;
  if (sp48NextFrameStartTact >= SP48_TACT_REBASE_THRESHOLD) {
    const uint32_t rebase = sp48NextFrameStartTact;
    sp48ShiftTactOrigin(rebase);
    sp48TactEpoch += rebase;
  }
}

/*
 * Test hook: as if `amount` tacts passed with nothing happening - every absolute point moves
 * forward. With the threshold at 2^30, a test reaches the rebase (and, over a few, the host
 * counter's 2^31 and 2^32 edges) in a handful of frames instead of 20 minutes.
 */
void sp48TestAdvanceTacts(uint32_t amount) {
  sp48ShiftTactOrigin(-(int64_t)amount);
}

/* Test hook: what the host counter is ahead of the internal one */
uint32_t sp48TestGetTactEpoch(void) {
  return sp48TactEpoch;
}

void sp48Reset(void) {
  if (sp48ScreenLineTime == 0u) {
    initializeTimingTables(&sp48PalConfig);
  }
  z80Reset();
  resetKeyboard();
  resetPortFe();
#ifdef SP48_SCLD
  scldReset();
#endif
  sp48Frames = 0u;
  sp48Tacts = 0u;
  sp48TactEpoch = 0u;
  sp48ClockMultiplier = 1u;
  sp48TactsInCurrentFrame = sp48TactsInFrame;
  sp48DiagnosticFlags = 0u;
  sp48TotalContentionDelaySinceStart = 0u;
  sp48ContentionDelaySincePause = 0u;
  sp48CpuInstructionsExecuted = 0u;
  sp48CpuFrameSliceInstructions = 0u;
  sp48NextFrameStartTact = 0u;
  sp48FrameCompleted = 0u;
  sp48FrameBegun = 0u;
  sp48InterruptsRaised = 0u;
  sp48InterruptLineActive = 0u;
  resetTapePlayback();
  resetAudio();
#ifdef SP48_SCLD
  resetPsg();
#endif
  zxdcReset(0u);
  zxIf1Reset();
  renderUlaDisplay();
}

void sp48HardReset(uint32_t is16k, uint32_t isNtsc) {
  sp48HistoryModel = is16k != 0u ? 0u : 1u;
  sp48RzxSetMode(RZX_MODE_OFF);
  sp48BaseClockFrequency = isNtsc != 0u
    ? SP48_BASE_CLOCK_FREQUENCY_NTSC
    : SP48_BASE_CLOCK_FREQUENCY_PAL;
  initializeTimingTables(isNtsc != 0u ? &sp48NtscConfig : &sp48PalConfig);
  clearRam(is16k);
  zxdcReset(1u);
  sp48Reset();
}

void sp48RenderInstantScreen(void) {
  renderUlaDisplay();
}

/*
 * Late ("alternate") ULA timing (`dev/plans/SPECTRUM_ULA_ACCURACY_PLAN.md` Phase 4): 1 makes every
 * timing one T-state later against the interrupt. A setting of the machine, not of its state: it
 * survives resets and rebuilds the tables at once.
 */
void sp48SetLateTiming(uint32_t late) {
  if ((late != 0u ? 1u : 0u) == ulaLateTiming) return;
  ulaSetLateTiming(late);
  if (ulaTimingConfig != 0) initializeTimingTables(ulaTimingConfig);
}

uint32_t sp48GetLateTiming(void) {
  return ulaLateTiming;
}

/* Snow (Phase 5): 0 switches the effect off; the refresh's IR contention stays (it is timing) */
void sp48SetSnowEffect(uint32_t on) {
  ulaSnowEnabled = on != 0u ? 1u : 0u;
}

uint32_t sp48GetSnowEffect(void) {
  return ulaSnowEnabled;
}

/* How many T-states the ULA's reads come after the timing tables' fetches (zx-spectrum-ula.c) */
uint32_t sp48GetUlaFetchDelay(void) {
  return ulaFetchDelay;
}

/* The frame loop and the RZX playback steps (zx-spectrum-frame.c) */
#define ZXS_FRAME_PREFIX sp48
#define ZXS_BEGIN_FRAME() beginMachineFrame()
#define ZXS_FRAME_LENGTH sp48TactsInCurrentFrame
#define ZXS_RENDER_UNTIL_CURRENT_TACT() renderUlaUntilCurrentTact()
#define ZXS_TACT_REBASE_THRESHOLD SP48_TACT_REBASE_THRESHOLD
/* The DivMMC's SD card waiting for a sector returns to the host */
#define ZXS_STOP() ZXDC_HOST_WAITING()
#include "../../../zxSpectrum/wasm/common/zx-spectrum-frame.c"
/* The debugger's breakpoint flags and in-core loop, `sp48ExecuteUntilStop` (z80-debug-loop.c) */
#define Z80_DEBUG_LOOP_PREFIX sp48
#define Z80_DEBUG_LOOP_STOP() ZXDC_HOST_WAITING()
/* `sp48ExecuteInstruction` runs one CPU cycle, and a prefix byte is one */
#define Z80_DEBUG_LOOP_INSTRUCTION_OPEN() (cpu.prefix != PREFIX_NONE)
#include "../../../../z80/wasm/z80-debug-loop.c"

#ifndef SP48_SCLD
/*
 * The CPU frozen by the Interface 1's WAIT past the frame's end (or for good: the "IN 0 crash"):
 * time passes, the picture and the sound go on, nothing runs.
 */
static void sp48If1RunFrozen(void) {
  const uint32_t frameEnd = sp48NextFrameStartTact + sp48TactsInCurrentFrame;
  const uint32_t target = zxIf1FrozenTarget(frameEnd);
  while ((int32_t)(target - sp48Tacts) > 0) {
    const uint32_t left = target - sp48Tacts;
    sp48Tacts += left < 16u ? left : 16u;
    setNextAudioSample();
  }
  sp48FrameCompleted = sp48Tacts >= frameEnd ? 1u : 0u;
  completeMachineFrame();
}
#endif

uint32_t sp48ExecuteInstruction(void) {
#ifndef Z80_BENCH_STRIP_DEBUG
  if (rzxMode == RZX_MODE_PLAY) {
    return sp48ExecutePlayInstruction();
  }
#endif
  if (sp48FrameCompleted != 0u) {
    beginMachineFrame();
  }
#ifndef SP48_SCLD
  if (zxIf1Frozen()) {
    sp48If1RunFrozen();
    return 0u;
  }
#endif

#ifndef Z80_BENCH_STRIP_DEBUG
  if (sp48CaptureBusEvents != 0u) {
    z80ClearBusEvents();
  }
#endif
  updateTapeMode();
  const uint8_t intActive = shouldRaiseInterrupt();
  if (intActive != 0u && sp48InterruptLineActive == 0u) {
    sp48InterruptsRaised++;
  }
  sp48InterruptLineActive = intActive;
  z80SetSigInt(intActive);
  z80SetTacts(sp48Tacts);
  const uint8_t divMmcNmi = zxdcNmiBeforeCycle();
  z80ExecuteCpuCycle();
  zxdcNmiAfterCycle(divMmcNmi);
  sp48Tacts = z80GetTacts();
#ifndef Z80_BENCH_STRIP_DEBUG
  sp48CpuInstructionsExecuted++;
  sp48CpuFrameSliceInstructions++;
#endif
  updateTapeMode();
  sp48FrameCompleted = sp48Tacts >= sp48NextFrameStartTact + sp48TactsInCurrentFrame ? 1u : 0u;
#ifndef Z80_BENCH_STRIP_DEBUG
  if (rzxMode == RZX_MODE_RECORD) {
    rzxRecAfterStep(sp48FrameCompleted);
  }
#endif
  completeMachineFrame();
  return 0u;
}

void sp48DelayAddressBusAccess(uint32_t address) {
  if (SP48_CONTENDED_MEMORY(address)) {
    applyContentionDelay();
  }
}

void sp48DelayPortAccess(uint32_t address) {
  const uint8_t lowBit = (address & 0x0001u) != 0u ? 1u : 0u;

  if (isContendedIoAddress(address) != 0u) {
    if (lowBit != 0u) {
      applyContentionDelay();
      sp48Tacts += 1u;
      setNextAudioSample();
      applyContentionDelay();
      sp48Tacts += 1u;
      setNextAudioSample();
      applyContentionDelay();
      sp48Tacts += 1u;
      setNextAudioSample();
      applyContentionDelay();
      sp48Tacts += 1u;
      setNextAudioSample();
    } else {
      applyContentionDelay();
      sp48Tacts += 1u;
      setNextAudioSample();
      applyContentionDelay();
      sp48Tacts += 3u;
      setNextAudioSample();
    }
  } else if (lowBit != 0u) {
    sp48Tacts += 4u;
    setNextAudioSample();
  } else {
    sp48Tacts += 1u;
    setNextAudioSample();
    applyContentionDelay();
    sp48Tacts += 3u;
    setNextAudioSample();
  }
}

void sp48DelayPortRead(uint32_t address) {
  sp48DelayPortAccess(address);
}

void sp48DelayPortWrite(uint32_t address) {
  sp48DelayPortAccess(address);
}

void sp48ResetContentionCounters(void) {
  sp48TotalContentionDelaySinceStart = 0u;
  sp48ContentionDelaySincePause = 0u;
}

void sp48SetTacts(uint32_t value) {
  sp48Tacts = value - sp48TactEpoch;
}

// ----------------------------------------------------------------------------
// Pointer exports

uint8_t *sp48MemoryPtr(void) {
  return sp48Memory;
}

uint32_t *sp48PixelBufferPtr(void) {
  return sp48PixelBuffer;
}

/* What the host plays: the audio mixer's heard mix (`zx-spectrum-audio-channels.c`), the core's own
   samples bit for bit while every gain is at unity */
Sp48AudioSample *sp48AudioSamplesPtr(void) {
  return (Sp48AudioSample *)zxAudioHeardSamples;
}

uint8_t *sp48KeyboardLinesPtr(void) {
  return sp48KeyboardLines;
}

// ----------------------------------------------------------------------------
// Shape, counters, and diagnostics

uint32_t sp48GetScreenWidth(void) {
  return currentScreenWidth();
}

uint32_t sp48GetScreenHeight(void) {
  return currentScreenHeight();
}

uint32_t sp48GetPixelBufferStartOffset(void) {
  return pixelBufferStartOffset();
}

uint32_t sp48GetRomSize(void) {
  return 0x4000u;
}

uint32_t sp48GetRomUploadCount(void) {
  return sp48RomUploadCount;
}

uint32_t sp48GetRomChecksum(void) {
  return sp48RomChecksum;
}

uint32_t sp48GetAudioSampleCount(void) {
  return sp48AudioSampleCount;
}

uint32_t sp48GetAudioSampleCapacity(void) {
  return SP48_AUDIO_SAMPLE_CAPACITY;
}

/* The audio mixer (`zx-spectrum-audio-channels.c`): a channel's gain in milli (1000 = unity, 0 =
   mute), the taps' switch, buffer and stride (channels per sample) */
void sp48AudioSetChannelGain(uint32_t channel, uint32_t milli) {
  zxAudioSetChannelGainMilli(channel, milli);
}

uint32_t sp48AudioGetChannelGain(uint32_t channel) {
  return zxAudioGetChannelGainMilli(channel);
}

void sp48AudioSetTapsEnabled(uint32_t enabled) {
  zxAudioSetTapsEnabled(enabled);
}

int16_t *sp48AudioTapsPtr(void) {
  return zxAudioTaps;
}

uint32_t sp48GetAudioChannelCount(void) {
  return ZX_AUDIO_CHANNELS;
}

uint32_t sp48GetTactsInFrame(void) {
  return sp48TactsInFrame;
}

void sp48SetTargetClockMultiplier(uint32_t value) {
  sp48TargetClockMultiplier = normalizeClockMultiplier(value);
}

uint32_t sp48GetClockMultiplier(void) {
  return sp48ClockMultiplier;
}

uint32_t sp48GetTargetClockMultiplier(void) {
  return sp48TargetClockMultiplier;
}

uint32_t sp48GetTactsInCurrentFrame(void) {
  return sp48TactsInCurrentFrame;
}

uint32_t sp48GetBaseClockFrequency(void) {
  return sp48BaseClockFrequency;
}

uint32_t sp48GetFrames(void) {
  return sp48Frames;
}

uint32_t sp48GetTacts(void) {
  return sp48Tacts + sp48TactEpoch;
}

uint32_t sp48GetCurrentFrameTact(void) {
  return currentFrameTact();
}

uint32_t sp48GetRasterLines(void) {
  return sp48RasterLines;
}

uint32_t sp48GetScreenLineTime(void) {
  return sp48ScreenLineTime;
}

uint32_t sp48GetTimingScreenWidth(void) {
  return sp48TimingScreenWidth;
}

uint32_t sp48GetTimingScreenLines(void) {
  return sp48TimingScreenLines;
}

uint32_t sp48GetFirstDisplayLine(void) {
  return sp48FirstDisplayLine;
}

uint32_t sp48GetFirstVisibleLine(void) {
  return sp48FirstVisibleLine;
}

uint32_t sp48GetFirstVisibleBorderTact(void) {
  return sp48FirstVisibleBorderTact;
}

uint32_t sp48GetContentionValue(uint32_t tact) {
  return sp48Contention[tact % sp48TactsInFrame];
}

void sp48SetContentionValue(uint32_t tact, uint32_t value) {
  sp48Contention[tact % sp48TactsInFrame] = (uint8_t)(value & 0xffu);
}

uint32_t sp48GetRenderingPhase(uint32_t tact) {
  return sp48RenderingPhase[tact % sp48TactsInFrame];
}

uint32_t sp48GetRenderingPixelAddress(uint32_t tact) {
  return sp48RenderingPixelAddress[tact % sp48TactsInFrame];
}

uint32_t sp48GetRenderingAttributeAddress(uint32_t tact) {
  return sp48RenderingAttributeAddress[tact % sp48TactsInFrame];
}

uint32_t sp48GetRenderingPixelIndex(uint32_t tact) {
  return sp48RenderingPixelIndex[tact % sp48TactsInFrame];
}

/* The beam position overlay (`dev/plans/BEAM_POSITION_OVERLAY_PLAN.md` §4.3): the beam, one field per call
   (see ulaBeamInfo), and rendering the paused picture up to it, which changes nothing later (T2) */
uint32_t sp48GetBeamInfo(uint32_t field) {
  return ulaBeamInfo(field);
}

void sp48RenderToBeam(void) {
  renderUlaUntilCurrentTact();
}

uint32_t sp48GetTotalContentionDelaySinceStart(void) {
  return sp48TotalContentionDelaySinceStart;
}

uint32_t sp48GetContentionDelaySincePause(void) {
  return sp48ContentionDelaySincePause;
}

uint32_t sp48GetNextFrameStartTact(void) {
  return sp48NextFrameStartTact + sp48TactEpoch;
}

uint32_t sp48GetFrameCompleted(void) {
  return sp48FrameCompleted;
}

uint32_t sp48GetInterruptsRaised(void) {
  return sp48InterruptsRaised;
}

uint32_t sp48GetInterruptLineActive(void) {
  return sp48InterruptLineActive;
}

uint32_t sp48GetCpuInstructionsExecuted(void) {
  return sp48CpuInstructionsExecuted;
}

uint32_t sp48GetCpuFrameSliceInstructions(void) {
  return sp48CpuFrameSliceInstructions;
}

uint32_t sp48GetCpuTacts(void) {
  return z80GetTacts() + sp48TactEpoch;
}

uint32_t sp48GetPortFeValue(void) {
  return sp48PortFeValue;
}

uint32_t sp48GetBorderColor(void) {
  return sp48BorderColor;
}

uint32_t sp48GetEarBit(void) {
  return sp48EarBit;
}

uint32_t sp48GetMicBit(void) {
  return sp48MicBit;
}

uint32_t sp48GetBeeperLevel(void) {
  return sp48BeeperLevel;
}

uint32_t sp48GetEarBitChangedFrom0Tacts(void) {
  return sp48EarBitChangedFrom0Tacts;
}

uint32_t sp48GetEarBitChangedFrom1Tacts(void) {
  return sp48EarBitChangedFrom1Tacts;
}

uint32_t sp48GetDiagnosticFlags(void) {
  return sp48DiagnosticFlags;
}

// -----------------------------------------------------------------------------
// Breakpoint conditions (`dev/plans/BREAKPOINT_CONDITIONS_IN_C_PLAN.md`): the shared evaluator, with
// this machine's side-effect-free reads. The 48K has no partitions, so the defaults stand for them.
// -----------------------------------------------------------------------------

#ifdef SP48_SCLD
#define COND_PEEK(address) ((uint32_t)sp48CpuReadMemory((uint32_t)(address)))
#else
#define COND_PEEK(address) ((uint32_t)sp48Memory[(address) & 0xffffu])
#endif
#include "../../../../z80/wasm/z80-condition.c"

// -----------------------------------------------------------------------------
// Execution history (`dev/plans/EXECUTION_HISTORY_ALL_CORES_PLAN.md` §3, Phase 1): the shared recorder,
// with this machine's side-effect-free peek (the IDE's view of memory), its frame position in
// T-states (never an absolute tact: the counter is rebased, trap T4) and its context.
//
// The 48K/16K context (`sp48Context.ts` decodes it): 0 the model (0 16K, 1 48K); 1 the Interface 1's
// ROM paged in (0/1); the rest zero. Without the Interface 1 there is no paging.
//
// The Timex context (`timexContext.ts`), from `timexRebuildChunkMap`'s inputs and result, not its
// pointers: 0 port $F4 (which chunks are external), 1 port $FF (bit 7: the EXROM bank, not the
// DOCK), 2-3 the source of each 8K chunk, 2 bits each, chunk 0 in bits 0-1 of byte 2 (0 HOME,
// 1 DOCK, 2 EXROM, 3 nothing behind it), 4 the Timex model.
// -----------------------------------------------------------------------------

static inline void sp48HistoryContext(uint32_t kind, uint8_t *out) {
  (void)kind;
  for (uint32_t i = 0u; i < 16u; i++) out[i] = 0u;
#ifdef SP48_SCLD
  if (sp48TimexChunkMapValid == 0u) timexRebuildChunkMap();
  out[0] = sp48TimexPortF4;
  out[1] = sp48ScldPortFf;
  for (uint32_t chunk = 0u; chunk < 8u; chunk++) {
    out[2u + (chunk >> 2u)] |= (uint8_t)((sp48TimexChunkSource[chunk] & 0x03u) << ((chunk & 0x03u) * 2u));
  }
  out[4] = sp48HistoryModel;
#else
  out[0] = sp48HistoryModel;
  /* 1: the Interface 1's ROM is paged in (dev/plans/MICRODRIVE_PLAN.md) */
  out[1] = zxIf1Paged;
#endif
}

#define Z80_HISTORY_CAPACITY 65536u
#define Z80_HISTORY_PEEK(address) sp48ReadMemory((uint32_t)(address))
#define Z80_HISTORY_CONTEXT(kind, out16) sp48HistoryContext(kind, out16)
#define Z80_HISTORY_FRAME() sp48Frames
#define Z80_HISTORY_FRAME_TACT() currentFrameTact()
#include "../../../../z80/wasm/z80-history.c"

// -----------------------------------------------------------------------------
// The access profile (`dev/plans/CODE_COVERAGE_AND_HEAT_MAP_PLAN.md` §2.2, D4): the shared module, with
// this machine's physical layout. Time is in CPU T-states (D8).
//
// The 48K/16K: the profile offset is the address - `sp48Memory` is the whole machine. A write to the
// ROM does not reach memory, so it maps nowhere.
//
// The Timex: HOME ($00000-$0FFFF), EXROM ($10000-$11FFF), DOCK ($12000-$21FFF), as the chunk map
// (`timexRebuildChunkMap`) sees them; a chunk with nothing behind it, and a write to a read-only one,
// map nowhere (`src/common/profile/layouts/timex.ts` names them).
// -----------------------------------------------------------------------------

#ifdef SP48_SCLD
#define SP48_PROFILE_EXROM_BASE 0x10000u
#define SP48_PROFILE_DOCK_BASE 0x12000u

static inline int32_t sp48ProfilePhys(uint32_t address, uint32_t write) {
  if (sp48TimexChunkMapValid == 0u) timexRebuildChunkMap();
  const uint32_t a = address & 0xffffu;
  const uint32_t chunk = a >> 13u;
  if (write != 0u && sp48TimexChunkWritable[chunk] == 0u) return -1;
  switch (sp48TimexChunkSource[chunk]) {
    case TIMEX_CHUNK_HOME: return (int32_t)a;
    case TIMEX_CHUNK_EXROM: return (int32_t)(SP48_PROFILE_EXROM_BASE + (a & 0x1fffu));
    case TIMEX_CHUNK_DOCK: return (int32_t)(SP48_PROFILE_DOCK_BASE + a);
    default: return -1;
  }
}

#define Z80_PROFILE_FLAG_BYTES 0x22000u
#define Z80_PROFILE_POOL_PAGES 17u
#define Z80_PROFILE_PHYS_READ(address) sp48ProfilePhys((uint32_t)(address), 0u)
#define Z80_PROFILE_PHYS_WRITE(address) sp48ProfilePhys((uint32_t)(address), 1u)
#else
#define Z80_PROFILE_FLAG_BYTES 0x10000u
#define Z80_PROFILE_POOL_PAGES 8u
/* The Interface 1's ROM, while paged, is not the 48K ROM: it maps nowhere rather than to its addresses */
#define Z80_PROFILE_PHYS_READ(address) \
  (zxIf1Paged != 0u && ((address) & 0xffffu) < 0x4000u ? -1 : (int32_t)((address) & 0xffffu))
#define Z80_PROFILE_PHYS_WRITE(address) (((address) & 0xffffu) >= 0x4000u ? (int32_t)((address) & 0xffffu) : -1)
#endif
#define Z80_PROFILE_FRAME_TICKS() cpu.tacts
#include "../../../../z80/wasm/z80-profile.c"
