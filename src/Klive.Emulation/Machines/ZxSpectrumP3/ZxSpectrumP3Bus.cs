// The +2A/+3's hook macros of the current Klive IDE's
// src/emu/machines/zxSpectrumP3e/wasm/spp3e/spp3e.c (the Z80_* defines before it includes z80.c),
// commit 9189b86a72 (ZX Spectrum +2A/+3 plan, N1, N2).

using Klive.Emulation.Z80;

namespace Klive.Emulation.Machines.ZxSpectrumP3;

/* The +2A/+3's bus: every hook goes to the machine, which the JIT inlines into the CPU's copy */
internal readonly struct ZxSpectrumP3Bus(ZxSpectrumP3Machine machine) : IZ80Bus
{
    private readonly ZxSpectrumP3Machine _machine = machine;

    public byte ReadMemory(ushort address) => _machine.CpuReadMemory(address);

    public void WriteMemory(ushort address, byte value) => _machine.CpuWriteMemory(address, value);

    public void PokeMemory(ushort address, byte value) => _machine.CpuWriteMemory(address, value);

    // RZX: spp3eCpuReadPort plays or records the value here.
    public byte ReadPort(Z80Core cpu, ushort address) => _machine.ReadPort(address);

    public void WritePort(Z80Core cpu, ushort address, byte value) => _machine.WritePort(address, value);

    public void WriteTbBlue(Z80Core cpu, byte nextRegister, byte value)
    {
    }

    public void TactPlusN(Z80Core cpu, int value) => _machine.CpuTactPlusN(value);

    public void DelayMemoryRead(Z80Core cpu, ushort address) => _machine.CpuDelayMemoryAccess(address);

    public void DelayMemoryWrite(Z80Core cpu, ushort address) => _machine.CpuDelayMemoryAccess(address);

    /*
     * The gate array contends only cycles with MREQ active (Sinclair Wiki, "Contended memory" and
     * "Contended I/O"): an I/O cycle, and an internal or refresh cycle with a contended address on
     * the bus, run at full speed (spp3eDelayPortAccess, spp3eCpuDelayAddressBusAccess).
     */
    public void DelayPortRead(Z80Core cpu, ushort address) => _machine.CpuTactPlusN(4);

    public void DelayPortWrite(Z80Core cpu, ushort address) => _machine.CpuTactPlusN(4);

    public void DelayAddressBusAccess(Z80Core cpu, ushort address)
    {
    }

    public void DelayRefreshBusAccess(Z80Core cpu, ushort address)
    {
    }

    public void DelayNmiAck(Z80Core cpu) => TactPlusN(cpu, 4);

    public bool CaptureBusEvents => _machine.CaptureBusEvents;

    // DivMMC: its entry points page in here (ZXDC_BEFORE_OPCODE_FETCH).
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

    // RZX: rzxCountFetch() counts the fetch here. The gate array makes no snow.
    public void Refresh(Z80Core cpu, ushort address)
    {
    }

    // RZX: rzxIntAck() here.
    public void IntAck(Z80Core cpu)
    {
    }
}
