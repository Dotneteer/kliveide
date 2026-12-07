// Ported from the current Klive IDE's src/emu/z80/wasm/z80.c ("Types", "CPU state and register
// aliases", "Exported reset and memory access", "Exported state accessors") and
// z80-cpu-exports.c, commit f0f84414ca (ZX Spectrum 48K plan, N2).

namespace Klive.Emulation.Z80;

/// <summary>
/// The state of a Z80: its registers, signals and the debugging state the CPU keeps. The C core
/// kept it in one global struct; here it is an object, so several machines can run in one process
/// (N4). <see cref="Z80Cpu{TBus}"/> executes on it; a bus reads and changes it through this type.
/// </summary>
public abstract class Z80Core
{
    /// <summary>The size of the shadow stack of return addresses (<c>Z80_STEP_OUT_STACK_SIZE</c>).</summary>
    public const int StepOutStackSize = 256;

    /// <summary>The entries of the per-instruction data-access log (<c>Z80_ACCESS_LOG_CAPACITY</c>).</summary>
    public const int AccessLogCapacity = 8;

    /// <summary>The bit of an access-log entry that marks a write (<c>Z80_ACCESS_LOG_WRITE</c>).</summary>
    public const uint AccessLogWrite = 0x01000000;

    private protected RegisterPair _af;
    private protected RegisterPair _bc;
    private protected RegisterPair _de;
    private protected RegisterPair _hl;
    private protected RegisterPair _afAlt;
    private protected RegisterPair _bcAlt;
    private protected RegisterPair _deAlt;
    private protected RegisterPair _hlAlt;
    private protected RegisterPair _ix;
    private protected RegisterPair _iy;
    private protected RegisterPair _ir;
    private protected RegisterPair _wz;
    private protected ushort _pc;
    private protected ushort _sp;

    /*
     * Shadow stack of return addresses, so a debugger can step out of the routine it is in: a
     * circular buffer written on every CALL, RST and interrupt entry and popped on every RET taken.
     * The C core's comment on `Z80State.stepOutStack` tells its history.
     */
    private protected readonly ushort[] _stepOutStack = new ushort[StepOutStackSize];
    private protected ushort _stepOutStackPointer;
    private protected ushort _stepOutStackCount;

    /* Which shadow-stack entries an interrupt pushed, and how many of those are live: while it is
       non-zero an interrupt handler is running. */
    private protected readonly bool[] _stepOutIsInterrupt = new bool[StepOutStackSize];
    private protected ushort _interruptDepth;

    /*
     * The per-instruction data-access log: every memory read and write the CPU makes as data (not
     * opcode, displacement or operand fetches), in access order. One entry per byte, packed as bits
     * 0-15 address, 16-23 value, bit 24 set for a write. The machine clears it at the start of an
     * instruction (`ClearBusEvents`) and the CPU records only while the bus captures bus events.
     */
    private protected readonly uint[] _accessLog = new uint[AccessLogCapacity];
    private protected int _accessLogCount;
    private protected int _accessLogOverflows;

    private protected ushort _lastPortAddress;
    private protected byte _lastPortValue;
    private protected bool _lastPortIsWrite;
    private protected bool _hasPortEvent;
    private protected byte _lastTbBlueAddress;
    private protected byte _lastTbBlueValue;
    private protected bool _hasTbBlueEvent;

    /// <summary>The tacts (T-states) the CPU has run. 64 bits, so it never wraps in practice (N5).</summary>
    public long Tacts { get; set; }

    /// <summary>Whether the CPU is halted.</summary>
    public bool Halted { get; set; }

    /// <summary>The prefix the CPU is in the middle of.</summary>
    public Z80Prefix Prefix { get; private protected set; }

    /// <summary>The opcode byte the CPU fetched last.</summary>
    public byte OpCode { get; set; }

    /// <summary>The INT signal.</summary>
    public bool SigInt { get; set; }

    /// <summary>The NMI signal.</summary>
    public bool SigNmi { get; set; }

    /// <summary>The RESET signal: the next cycle resets the CPU.</summary>
    public bool SigRst { get; set; }

    /// <summary>The interrupt mode, 0 to 2.</summary>
    public byte InterruptMode
    {
        get;
        set => field = (byte)(value & 0x03);
    }

    /// <summary>The byte a device puts on the bus in an IM 2 acknowledge.</summary>
    public byte InterruptVector { get; set; }

    /// <summary>The first interrupt flip-flop.</summary>
    public bool Iff1 { get; set; }

    /// <summary>The second interrupt flip-flop.</summary>
    public bool Iff2 { get; set; }

    /// <summary>The cycles left before an interrupt can be accepted after EI.</summary>
    public byte EiBacklog { get; set; }

    /// <summary>Whether the last cycle executed a RET that was taken.</summary>
    public bool RetExecuted { get; set; }

    /// <summary>Whether the last cycle executed a RETN (or RETI).</summary>
    public bool RetnExecuted { get; set; }

    /// <summary>Whether the last instruction was LD A,I or LD A,R (the NMOS interrupt glitch).</summary>
    public bool AfterLdAIR { get; set; }

    /// <summary>The byte a port read returns when the bus has no device (the test bus's input).</summary>
    public byte PortReadValue { get; set; }

    /// <summary>Whether the ZX Spectrum Next's extended instructions run.</summary>
    public bool Z80NMode { get; set; }

    /// <summary>
    /// Whether the CPU is snoozed: the Cambridge Z88's Blink stops the CPU clock. The CPU only
    /// carries the flag; the machine runs <see cref="Z80Cpu{TBus}.SnoozeCycle"/> instead of an
    /// instruction while it is set.
    /// </summary>
    public bool Snoozed { get; set; }

    /// <summary>The AF register pair.</summary>
    public ushort AF { get => _af.Word; set => _af.Word = value; }

    /// <summary>The BC register pair.</summary>
    public ushort BC { get => _bc.Word; set => _bc.Word = value; }

    /// <summary>The DE register pair.</summary>
    public ushort DE { get => _de.Word; set => _de.Word = value; }

    /// <summary>The HL register pair.</summary>
    public ushort HL { get => _hl.Word; set => _hl.Word = value; }

    /// <summary>The alternate AF' register pair.</summary>
    public ushort AFAlt { get => _afAlt.Word; set => _afAlt.Word = value; }

    /// <summary>The alternate BC' register pair.</summary>
    public ushort BCAlt { get => _bcAlt.Word; set => _bcAlt.Word = value; }

    /// <summary>The alternate DE' register pair.</summary>
    public ushort DEAlt { get => _deAlt.Word; set => _deAlt.Word = value; }

    /// <summary>The alternate HL' register pair.</summary>
    public ushort HLAlt { get => _hlAlt.Word; set => _hlAlt.Word = value; }

    /// <summary>The IX register.</summary>
    public ushort IX { get => _ix.Word; set => _ix.Word = value; }

    /// <summary>The IY register.</summary>
    public ushort IY { get => _iy.Word; set => _iy.Word = value; }

    /// <summary>The I and R registers as one pair.</summary>
    public ushort IR { get => _ir.Word; set => _ir.Word = value; }

    /// <summary>The internal WZ (MEMPTR) register.</summary>
    public ushort WZ { get => _wz.Word; set => _wz.Word = value; }

    /// <summary>The program counter.</summary>
    public ushort PC { get => _pc; set => _pc = value; }

    /// <summary>The stack pointer.</summary>
    public ushort SP { get => _sp; set => _sp = value; }

    /// <summary>The A register.</summary>
    public byte A { get => _af.High; set => _af.High = value; }

    /// <summary>The F register.</summary>
    public byte F { get => _af.Low; set => _af.Low = value; }

    /// <summary>The B register.</summary>
    public byte B { get => _bc.High; set => _bc.High = value; }

    /// <summary>The C register.</summary>
    public byte C { get => _bc.Low; set => _bc.Low = value; }

    /// <summary>The D register.</summary>
    public byte D { get => _de.High; set => _de.High = value; }

    /// <summary>The E register.</summary>
    public byte E { get => _de.Low; set => _de.Low = value; }

    /// <summary>The H register.</summary>
    public byte H { get => _hl.High; set => _hl.High = value; }

    /// <summary>The L register.</summary>
    public byte L { get => _hl.Low; set => _hl.Low = value; }

    /// <summary>The high byte of IX.</summary>
    public byte XH { get => _ix.High; set => _ix.High = value; }

    /// <summary>The low byte of IX.</summary>
    public byte XL { get => _ix.Low; set => _ix.Low = value; }

    /// <summary>The high byte of IY.</summary>
    public byte YH { get => _iy.High; set => _iy.High = value; }

    /// <summary>The low byte of IY.</summary>
    public byte YL { get => _iy.Low; set => _iy.Low = value; }

    /// <summary>The I register.</summary>
    public byte I { get => _ir.High; set => _ir.High = value; }

    /// <summary>The R register.</summary>
    public byte R { get => _ir.Low; set => _ir.Low = value; }

    /// <summary>The high byte of WZ.</summary>
    public byte WH { get => _wz.High; set => _wz.High = value; }

    /// <summary>The low byte of WZ.</summary>
    public byte WL { get => _wz.Low; set => _wz.Low = value; }

    /// <summary>
    /// The power-on reset (<c>z80Reset</c>): every register and signal goes to its power-on value.
    /// </summary>
    public void Reset()
    {
        AF = 0xffff;
        BC = 0x0000;
        DE = 0x0000;
        HL = 0x0000;
        AFAlt = 0xffff;
        BCAlt = 0xffff;
        DEAlt = 0xffff;
        HLAlt = 0xffff;
        IX = 0x0000;
        IY = 0x0000;
        IR = 0x0000;
        WZ = 0x0000;
        _pc = 0x0000;
        _sp = 0xffff;
        Tacts = 0;
        Halted = false;
        Prefix = Z80Prefix.None;
        OpCode = 0;
        SigInt = false;
        SigNmi = false;
        SigRst = false;
        InterruptMode = 0;
        Iff1 = false;
        Iff2 = false;
        EiBacklog = 0;
        RetExecuted = false;
        RetnExecuted = false;
        _stepOutStackPointer = 0;
        _stepOutStackCount = 0;
        _accessLogCount = 0;
        _interruptDepth = 0;
        AfterLdAIR = false;
        InterruptVector = 0xff;
        _lastPortAddress = 0;
        _lastPortValue = 0;
        _lastPortIsWrite = false;
        _hasPortEvent = false;
        PortReadValue = 0;
        Snoozed = false;
        Z80NMode = false;
        _lastTbBlueAddress = 0;
        _lastTbBlueValue = 0;
        _hasTbBlueEvent = false;
    }

    /// <summary>
    /// The reset button (<c>z80SoftReset</c>): what <see cref="Reset"/> does, except that BC, DE,
    /// HL, their alternates, IX and IY keep their values, as they do on a real Z80, and so does the
    /// Z80N mode.
    /// </summary>
    public void SoftReset()
    {
        var bc = BC;
        var de = DE;
        var hl = HL;
        var bcAlt = BCAlt;
        var deAlt = DEAlt;
        var hlAlt = HLAlt;
        var ix = IX;
        var iy = IY;
        var z80nMode = Z80NMode;
        Reset();
        BC = bc;
        DE = de;
        HL = hl;
        BCAlt = bcAlt;
        DEAlt = deAlt;
        HLAlt = hlAlt;
        IX = ix;
        IY = iy;
        Z80NMode = z80nMode;
    }

    /// <summary>
    /// The address the most recent CALL, RST or interrupt will return to, or -1 when nothing has
    /// been called (<c>z80GetStepOutAddress</c>).
    /// </summary>
    public int StepOutAddress
    {
        get
        {
            if (_stepOutStackCount == 0)
            {
                return -1;
            }
            var lastIndex = (_stepOutStackPointer + StepOutStackSize - 1) % StepOutStackSize;
            return _stepOutStack[lastIndex];
        }
    }

    /// <summary>How many interrupt handlers are running (<c>z80GetInterruptDepth</c>).</summary>
    public int InterruptDepth => _interruptDepth;

    /// <summary>The entries of the data-access log of the last instruction.</summary>
    public ReadOnlySpan<uint> AccessLog => _accessLog.AsSpan(0, _accessLogCount);

    /// <summary>The accesses the data-access log dropped because it was full.</summary>
    public int AccessLogOverflows => _accessLogOverflows;

    /// <summary>The address of the last port access, or 0 when there was none (<c>z80GetLastPortAddress</c>).</summary>
    public ushort LastPortAddress => _hasPortEvent ? _lastPortAddress : (ushort)0;

    /// <summary>The value of the last port access, or 0 when there was none.</summary>
    public byte LastPortValue => _hasPortEvent ? _lastPortValue : (byte)0;

    /// <summary>Whether the last port access was a write.</summary>
    public bool LastPortIsWrite => _hasPortEvent && _lastPortIsWrite;

    /// <summary>The Next register of the last NEXTREG, or 0 when there was none.</summary>
    public byte LastTbBlueAddress => _hasTbBlueEvent ? _lastTbBlueAddress : (byte)0;

    /// <summary>The value of the last NEXTREG, or 0 when there was none.</summary>
    public byte LastTbBlueValue => _hasTbBlueEvent ? _lastTbBlueValue : (byte)0;

    /// <summary>Whether the last cycle wrote a Next register.</summary>
    public bool LastTbBlueIsWrite => _hasTbBlueEvent;

    /// <summary>Clears the data-access log and the last port and Next register events (<c>z80ClearBusEvents</c>).</summary>
    public void ClearBusEvents()
    {
        _accessLogCount = 0;
        _hasPortEvent = false;
        _hasTbBlueEvent = false;
    }
}
