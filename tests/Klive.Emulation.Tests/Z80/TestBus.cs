// The bus of the current Klive IDE's standalone Z80 test build (test/wasm/z80/, z80.c without
// Z80_EXTERNAL_BUS), commit f0f84414ca: 64K of memory, the default timing and the port value the
// test machine sets before each cycle.

using Klive.Emulation.Z80;

namespace Klive.Emulation.Tests.Z80;

/// <summary>A plain 64K machine: memory cycles take 3 tacts, I/O cycles 4, and nothing waits.</summary>
internal readonly struct TestBus(byte[] memory) : IZ80Bus
{
    public byte[] Memory { get; } = memory;

    public byte ReadMemory(ushort address) => Memory[address];

    public void WriteMemory(ushort address, byte value) => Memory[address] = value;

    public void PokeMemory(ushort address, byte value) => Memory[address] = value;

    public byte ReadPort(Z80Core cpu, ushort address) => cpu.PortReadValue;

    public void WritePort(Z80Core cpu, ushort address, byte value)
    {
    }

    public void WriteTbBlue(Z80Core cpu, byte nextRegister, byte value)
    {
    }

    public void TactPlusN(Z80Core cpu, int value) => cpu.Tacts += value;

    public void DelayMemoryRead(Z80Core cpu, ushort address) => cpu.Tacts += 3;

    public void DelayMemoryWrite(Z80Core cpu, ushort address) => cpu.Tacts += 3;

    public void DelayPortRead(Z80Core cpu, ushort address) => cpu.Tacts += 4;

    public void DelayPortWrite(Z80Core cpu, ushort address) => cpu.Tacts += 4;

    public void DelayAddressBusAccess(Z80Core cpu, ushort address)
    {
    }

    public void DelayRefreshBusAccess(Z80Core cpu, ushort address)
    {
    }

    public void DelayNmiAck(Z80Core cpu) => TactPlusN(cpu, 4);

    public bool CaptureBusEvents => true;

    public void BeforeOpcodeFetch(Z80Core cpu)
    {
    }

    public void AfterOpcodeFetch(Z80Core cpu)
    {
    }

    public void AfterRetn(Z80Core cpu)
    {
    }

    public void Refresh(Z80Core cpu, ushort address)
    {
    }

    public void IntAck(Z80Core cpu)
    {
    }
}
