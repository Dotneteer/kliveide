// The C# form of the hook macros of the current Klive IDE's src/emu/z80/wasm/z80.c, commit
// f0f84414ca (ZX Spectrum 48K plan, N2, N3).

namespace Klive.Emulation.Z80;

/// <summary>
/// What a machine connects to its Z80: memory, ports, timing and the points where the machine
/// takes part in an instruction. It stands for the C core's hook macros (<c>Z80_READ_MEMORY</c>,
/// <c>Z80_DELAY_MEMORY_READ</c>, <c>Z80_TACT_PLUS_N</c> and the rest), which a machine defined
/// before it included <c>z80.c</c>.
/// </summary>
/// <remarks>
/// A machine implements it as a struct and runs a <see cref="Z80Cpu{TBus}"/> of that struct, so
/// the compiler makes a copy of the CPU for the machine and inlines these calls, as the C macros
/// did. A hook a machine does not need is an empty method. The timing hooks add the tacts
/// themselves: a plain machine adds 3 for a memory cycle and 4 for an I/O cycle, as the C core's
/// defaults do. The C core's hooks that only one machine defines (the opcode-fetch delay of the
/// Videoton TVC, the split I/O cycles, the Next's suppressed write and the history and profile
/// hooks) come with the plans of those machines and features.
/// </remarks>
public interface IZ80Bus
{
    /// <summary>Reads a byte of memory, with no timing (<c>Z80_READ_MEMORY</c>).</summary>
    byte ReadMemory(ushort address);

    /// <summary>Writes a byte of memory, with no timing (<c>Z80_WRITE_MEMORY</c>).</summary>
    void WriteMemory(ushort address, byte value);

    /// <summary>Writes a byte of memory for a debugger, with no side effect (<c>Z80_POKE_MEMORY</c>).</summary>
    void PokeMemory(ushort address, byte value);

    /// <summary>Reads a port, with no timing (<c>Z80_READ_PORT</c>).</summary>
    byte ReadPort(Z80Core cpu, ushort address);

    /// <summary>Writes a port, with no timing (<c>Z80_WRITE_PORT</c>).</summary>
    void WritePort(Z80Core cpu, ushort address, byte value);

    /// <summary>Writes a ZX Spectrum Next register (<c>Z80_WRITE_TBBLUE</c>).</summary>
    void WriteTbBlue(Z80Core cpu, byte nextRegister, byte value);

    /// <summary>Adds tacts to the CPU's count (<c>Z80_TACT_PLUS_N</c>); a plain machine adds them to <see cref="Z80Core.Tacts"/>.</summary>
    void TactPlusN(Z80Core cpu, int value);

    /// <summary>The timing of a memory read cycle, its 3 tacts included (<c>Z80_DELAY_MEMORY_READ</c>).</summary>
    void DelayMemoryRead(Z80Core cpu, ushort address);

    /// <summary>The timing of a memory write cycle, its 3 tacts included (<c>Z80_DELAY_MEMORY_WRITE</c>).</summary>
    void DelayMemoryWrite(Z80Core cpu, ushort address);

    /// <summary>The timing of an I/O read cycle, its 4 tacts included (<c>Z80_DELAY_PORT_READ</c>).</summary>
    void DelayPortRead(Z80Core cpu, ushort address);

    /// <summary>The timing of an I/O write cycle, its 4 tacts included (<c>Z80_DELAY_PORT_WRITE</c>).</summary>
    void DelayPortWrite(Z80Core cpu, ushort address);

    /// <summary>
    /// A delay before an internal tact with the address on the bus, without the tact itself
    /// (<c>Z80_DELAY_ADDRESS_BUS_ACCESS</c>); nothing on a machine without contention.
    /// </summary>
    void DelayAddressBusAccess(Z80Core cpu, ushort address);

    /// <summary>
    /// A delay before the second tact of an M1's refresh, with IR on the bus
    /// (<c>Z80_DELAY_REFRESH_BUS_ACCESS</c>). A machine whose memory controller cannot stop the CPU
    /// there, the ZX Spectrum, does nothing; the C core's default is the address-bus delay.
    /// </summary>
    void DelayRefreshBusAccess(Z80Core cpu, ushort address);

    /// <summary>
    /// The timing of an NMI acknowledge's first machine cycle, its 4 tacts included. The ZX81 holds WAIT in
    /// the middle of it (<c>Z80_NMI_ACK_WAIT</c>).
    /// </summary>
    void DelayNmiAck(Z80Core cpu);

    /// <summary>Whether the CPU records its data accesses and its last port access (<c>Z80_CAPTURE_BUS_EVENTS</c>).</summary>
    bool CaptureBusEvents { get; }

    /// <summary>Runs at the M1 of an unprefixed opcode fetch, before the read (<c>Z80_BEFORE_OPCODE_FETCH</c>).</summary>
    void BeforeOpcodeFetch(Z80Core cpu);

    /// <summary>
    /// Runs after the M1 read and refresh of an unprefixed opcode fetch, before the dispatch
    /// (<c>Z80_AFTER_OPCODE_FETCH</c>). It may change <see cref="Z80Core.OpCode"/>.
    /// </summary>
    void AfterOpcodeFetch(Z80Core cpu);

    /// <summary>Runs when a RETN, one of its aliases or RETI has popped the return address (<c>Z80_AFTER_RETN</c>).</summary>
    void AfterRetn(Z80Core cpu);

    /// <summary>Runs at every refresh cycle with the I:R value on the bus, before R increments (<c>Z80_REFRESH</c>).</summary>
    void Refresh(Z80Core cpu, ushort address);

    /// <summary>Runs after the INT acknowledge's first six tacts (<c>Z80_INT_ACK</c>).</summary>
    void IntAck(Z80Core cpu);
}
