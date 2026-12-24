// The 128K's hook macros of the current Klive IDE's
// src/emu/machines/zxSpectrum128/wasm/sp128/sp128.c (the Z80_* defines before it includes z80.c),
// commit f0f84414ca (ZX Spectrum 128K plan, N1).

using Klive.Emulation.Z80;

namespace Klive.Emulation.Machines.ZxSpectrum128;

/* The 128K's bus: every hook goes to the machine, which the JIT inlines into the CPU's copy */
internal readonly struct ZxSpectrum128Bus(ZxSpectrum128Machine machine) : IZ80Bus
{
    private readonly ZxSpectrum128Machine _machine = machine;

    public byte ReadMemory(ushort address) => _machine.CpuReadMemory(address);

    public void WriteMemory(ushort address, byte value) => _machine.CpuWriteMemory(address, value);

    public void PokeMemory(ushort address, byte value) => _machine.CpuWriteMemory(address, value);

    // RZX: sp128CpuReadPort plays or records the value here.
    public byte ReadPort(Z80Core cpu, ushort address) => _machine.ReadPort(address);

    public void WritePort(Z80Core cpu, ushort address, byte value) => _machine.WritePort(address, value);

    public void WriteTbBlue(Z80Core cpu, byte nextRegister, byte value)
    {
    }

    public void TactPlusN(Z80Core cpu, int value) => _machine.CpuTactPlusN(value);

    public void DelayMemoryRead(Z80Core cpu, ushort address) => _machine.CpuDelayMemoryAccess(address);

    public void DelayMemoryWrite(Z80Core cpu, ushort address) => _machine.CpuDelayMemoryAccess(address);

    // Interface 1: its WAIT stalls the CPU after the port access (sp128If1Stall).
    public void DelayPortRead(Z80Core cpu, ushort address) => _machine.CpuDelayPortAccess(address);

    public void DelayPortWrite(Z80Core cpu, ushort address) => _machine.CpuDelayPortAccess(address);

    public void DelayAddressBusAccess(Z80Core cpu, ushort address) => _machine.CpuDelayAddressBusAccess(address);

    /* The ULA cannot stop the CPU in a refresh */
    public void DelayRefreshBusAccess(Z80Core cpu, ushort address)
    {
    }

    public void DelayNmiAck(Z80Core cpu) => TactPlusN(cpu, 4);

    public bool CaptureBusEvents => _machine.CaptureBusEvents;

    // DivMMC and Interface 1: their entry points page in here too.
    public void BeforeOpcodeFetch(Z80Core cpu) => _machine.CpuBeforeOpcodeFetch(cpu.PC);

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
