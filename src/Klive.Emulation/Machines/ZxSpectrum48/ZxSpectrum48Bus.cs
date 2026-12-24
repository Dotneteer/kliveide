// The 48K's hook macros of the current Klive IDE's
// src/emu/machines/zxSpectrum48/wasm/sp48/sp48.c (the Z80_* defines before it includes z80.c),
// commit f0f84414ca (ZX Spectrum 48K plan, N3).

using Klive.Emulation.Z80;

namespace Klive.Emulation.Machines.ZxSpectrum48;

/* The 48K's bus: every hook goes to the machine, which the JIT inlines into the CPU's copy */
internal readonly struct ZxSpectrum48Bus(ZxSpectrum48Machine machine) : IZ80Bus
{
    private readonly ZxSpectrum48Machine _machine = machine;

    public byte ReadMemory(ushort address) => _machine.CpuReadMemory(address);

    public void WriteMemory(ushort address, byte value) => _machine.CpuWriteMemory(address, value);

    public void PokeMemory(ushort address, byte value) => _machine.CpuPokeMemory(address, value);

    // RZX: sp48CpuReadPort plays or records the value here.
    public byte ReadPort(Z80Core cpu, ushort address) => _machine.ReadPort(address);

    public void WritePort(Z80Core cpu, ushort address, byte value) => _machine.WritePort(address, value);

    public void WriteTbBlue(Z80Core cpu, byte nextRegister, byte value)
    {
    }

    public void TactPlusN(Z80Core cpu, int value) => _machine.CpuTactPlusN(value);

    public void DelayMemoryRead(Z80Core cpu, ushort address) => _machine.CpuDelayMemoryRead(address);

    /* The 48K times a write as a read (Z80_DELAY_MEMORY_WRITE is sp48CpuDelayMemoryRead) */
    public void DelayMemoryWrite(Z80Core cpu, ushort address) => _machine.CpuDelayMemoryRead(address);

    // Interface 1: its WAIT stalls the CPU after the port access (sp48If1Stall).
    public void DelayPortRead(Z80Core cpu, ushort address) => _machine.CpuDelayPortAccess(address);

    public void DelayPortWrite(Z80Core cpu, ushort address) => _machine.CpuDelayPortAccess(address);

    public void DelayAddressBusAccess(Z80Core cpu, ushort address) => _machine.CpuDelayAddressBusAccess(address);

    /* The ULA cannot stop the CPU in a refresh */
    public void DelayRefreshBusAccess(Z80Core cpu, ushort address)
    {
    }

    public void DelayNmiAck(Z80Core cpu) => TactPlusN(cpu, 4);

    public bool CaptureBusEvents => _machine.CaptureBusEvents;

    // DivMMC and Interface 1: their entry points page in here.
    public void BeforeOpcodeFetch(Z80Core cpu)
    {
    }

    public void AfterOpcodeFetch(Z80Core cpu)
    {
    }

    // DivMMC: RETN unmaps it.
    public void AfterRetn(Z80Core cpu)
    {
    }

    public void Refresh(Z80Core cpu, ushort address) => _machine.CpuRefresh(address);

    // RZX: rzxIntAck() here.
    public void IntAck(Z80Core cpu)
    {
    }
}
