// The Timex build's hook macros of the current Klive IDE's
// src/emu/machines/zxSpectrum48/wasm/sp48/sp48.c (the Z80_* defines before it includes z80.c, with
// SP48_SCLD), commit 9189b86a72 (ZX Spectrum clones plan, N3, N5).

using Klive.Emulation.Z80;

namespace Klive.Emulation.Machines.Timex;

/* The Timex machines' bus: every hook goes to the machine, which the JIT inlines into the CPU's copy */
internal readonly struct TimexBus(TimexMachine machine) : IZ80Bus
{
    private readonly TimexMachine _machine = machine;

    public byte ReadMemory(ushort address) => _machine.CpuReadMemory(address);

    public void WriteMemory(ushort address, byte value) => _machine.CpuWriteMemory(address, value);

    public void PokeMemory(ushort address, byte value) => _machine.CpuPokeMemory(address, value);

    public byte ReadPort(Z80Core cpu, ushort address) => _machine.ReadPort(address);

    public void WritePort(Z80Core cpu, ushort address, byte value) => _machine.WritePort(address, value);

    public void WriteTbBlue(Z80Core cpu, byte nextRegister, byte value)
    {
    }

    public void TactPlusN(Z80Core cpu, int value) => _machine.CpuTactPlusN(value);

    public void DelayMemoryRead(Z80Core cpu, ushort address) => _machine.CpuDelayMemoryRead(address);

    /* A write is timed as a read, as on the 48K */
    public void DelayMemoryWrite(Z80Core cpu, ushort address) => _machine.CpuDelayMemoryRead(address);

    public void DelayPortRead(Z80Core cpu, ushort address) => _machine.CpuDelayPortAccess(address);

    public void DelayPortWrite(Z80Core cpu, ushort address) => _machine.CpuDelayPortAccess(address);

    public void DelayAddressBusAccess(Z80Core cpu, ushort address) => _machine.CpuDelayAddressBusAccess(address);

    /* Unlike the ULA, the SCLD stops the CPU in a refresh too: z80.c's default, an address-bus access */
    public void DelayRefreshBusAccess(Z80Core cpu, ushort address) => _machine.CpuDelayAddressBusAccess(address);

    public void DelayNmiAck(Z80Core cpu) => TactPlusN(cpu, 4);

    public bool CaptureBusEvents => _machine.CaptureBusEvents;

    public void BeforeOpcodeFetch(Z80Core cpu)
    {
    }

    public void AfterOpcodeFetch(Z80Core cpu)
    {
    }

    public void AfterRetn(Z80Core cpu)
    {
    }

    /* The SCLD has no snow */
    public void Refresh(Z80Core cpu, ushort address)
    {
    }

    public void IntAck(Z80Core cpu)
    {
    }
}
