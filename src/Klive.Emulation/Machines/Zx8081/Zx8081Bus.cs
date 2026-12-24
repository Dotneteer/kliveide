// The Z80_* hook macros of the current Klive IDE's src/emu/machines/zx8081/wasm/zx8081/zx8081.c,
// commit 9189b86a72 (ZX80 and ZX81 plan, N1).

using Klive.Emulation.Z80;

namespace Klive.Emulation.Machines.Zx8081;

/* The ZX80/ZX81's bus: every hook goes to the machine */
internal readonly struct Zx8081Bus(Zx8081Machine machine) : IZ80Bus
{
    private readonly Zx8081Machine _machine = machine;

    public byte ReadMemory(ushort address) => _machine.CpuReadMemory(address);

    public void WriteMemory(ushort address, byte value) => _machine.CpuWriteMemory(address, value);

    public void PokeMemory(ushort address, byte value) => _machine.PokeMemory(address, value);

    public byte ReadPort(Z80Core cpu, ushort address) => _machine.ReadPort(address);

    public void WritePort(Z80Core cpu, ushort address, byte value) => _machine.WritePort(address);

    public void WriteTbBlue(Z80Core cpu, byte nextRegister, byte value)
    {
    }

    public void TactPlusN(Z80Core cpu, int value) => _machine.AdvanceTacts(value);

    /* The base 3 or 4 tacts, then the ULA's WAIT: the way the Spectrum's contention is added */
    public void DelayMemoryRead(Z80Core cpu, ushort address) => _machine.DelayMemory();

    public void DelayMemoryWrite(Z80Core cpu, ushort address) => _machine.DelayMemory();

    public void DelayPortRead(Z80Core cpu, ushort address) => _machine.DelayPort();

    public void DelayPortWrite(Z80Core cpu, ushort address) => _machine.DelayPort();

    public void DelayAddressBusAccess(Z80Core cpu, ushort address)
    {
    }

    public void DelayRefreshBusAccess(Z80Core cpu, ushort address)
    {
    }

    public void DelayNmiAck(Z80Core cpu) => _machine.DelayNmiAck();

    public bool CaptureBusEvents => _machine.CaptureBusEvents;

    /* Marks the opcode read of an unprefixed M1: the ULA forces NOP on it (Zx8081Machine.Memory.cs) */
    public void BeforeOpcodeFetch(Z80Core cpu) => _machine.BeforeM1();

    public void AfterOpcodeFetch(Z80Core cpu)
    {
    }

    public void AfterRetn(Z80Core cpu)
    {
    }

    public void Refresh(Z80Core cpu, ushort address) => _machine.Refresh(address);

    public void IntAck(Z80Core cpu) => _machine.IntAck();
}
