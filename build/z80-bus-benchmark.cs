// The Z80 bus benchmark of the ZX Spectrum 48K plan (N3): the same CPU code run through a struct
// bus, which the JIT inlines into its copy of Z80Cpu<TBus>, and through an interface, which costs a
// call on every hook. The plan records the numbers this prints.
//
//   dotnet run -c Release build/z80-bus-benchmark.cs
//
// The program mixes block copies, indexed loads and stores, ALU work, CALL/RET, PUSH/POP, a
// CB-prefixed read-modify-write and port I/O, on a plain 64K machine with no contention.
#:property PublishAot=false
#:project ../src/Klive.Emulation/Klive.Emulation.csproj

using System.Diagnostics;
using System.Globalization;
using Klive.Emulation.Z80;

const long TactsPerRun = 350_000_000; // 100 seconds of a 3.5 MHz Spectrum
const int Runs = 5;

byte[] program =
[
    0x21, 0x00, 0x90,       // 8000 LD HL,9000H
    0x11, 0x00, 0xa0,       // 8003 LD DE,A000H
    0x01, 0x00, 0x01,       // 8006 LD BC,0100H
    0xed, 0xb0,             // 8009 LDIR
    0xdd, 0x21, 0x00, 0x90, // 800B LD IX,9000H
    0x06, 0x00,             // 800F LD B,0
    0xdd, 0x7e, 0x01,       // 8011 LD A,(IX+1)
    0xdd, 0x86, 0x02,       // 8014 ADD A,(IX+2)
    0xdd, 0x77, 0x03,       // 8017 LD (IX+3),A
    0xdd, 0x23,             // 801A INC IX
    0xcd, 0x2a, 0x80,       // 801C CALL 802AH
    0x10, 0xf0,             // 801F DJNZ 8011H
    0xd3, 0xfe,             // 8021 OUT (FEH),A
    0xdb, 0xfe,             // 8023 IN A,(FEH)
    0xc3, 0x00, 0x80,       // 8025 JP 8000H
    0x00, 0x00,             // 8028
    0xe5,                   // 802A PUSH HL
    0xcb, 0x06,             // 802B RLC (HL)
    0xe1,                   // 802D POP HL
    0xc9,                   // 802E RET
];

Z80Cpu<PlainBus> NewStructCpu() => Prepare(new Z80Cpu<PlainBus>(new PlainBus(NewMemory())));
Z80Cpu<InterfaceBus> NewInterfaceCpu() =>
    Prepare(new Z80Cpu<InterfaceBus>(new InterfaceBus(new PlainBusClass(NewMemory()))));

byte[] NewMemory()
{
    var memory = new byte[0x10000];
    program.CopyTo(memory, 0x8000);
    for (var i = 0; i < 0x1000; i++)
    {
        memory[0x9000 + i] = (byte)(i * 7);
    }
    return memory;
}

static Z80Cpu<TBus> Prepare<TBus>(Z80Cpu<TBus> cpu) where TBus : struct, IZ80Bus
{
    cpu.PC = 0x8000;
    cpu.SP = 0xf000;
    return cpu;
}

static double Measure<TBus>(Z80Cpu<TBus> cpu) where TBus : struct, IZ80Bus
{
    cpu.Tacts = 0;
    var stopwatch = Stopwatch.StartNew();
    while (cpu.Tacts < TactsPerRun)
    {
        cpu.ExecuteCpuCycle();
    }
    return stopwatch.Elapsed.TotalSeconds;
}

// Warm up both, so tiered compilation has finished before the timed runs.
Measure(NewStructCpu());
Measure(NewInterfaceCpu());

var structTimes = new List<double>();
var interfaceTimes = new List<double>();
for (var run = 0; run < Runs; run++)
{
    structTimes.Add(Measure(NewStructCpu()));
    interfaceTimes.Add(Measure(NewInterfaceCpu()));
}

var structBest = structTimes.Min();
var interfaceBest = interfaceTimes.Min();
var mhz = (double seconds) => TactsPerRun / seconds / 1_000_000;
Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
    $"{TactsPerRun:N0} tacts a run, best of {Runs}, {Environment.Version}, {System.Runtime.InteropServices.RuntimeInformation.OSArchitecture}"));
Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
    $"struct bus:    {structBest:F3} s  {mhz(structBest),8:F0} MHz  {mhz(structBest) / 3.5,6:F0}x a 48K"));
Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
    $"interface bus: {interfaceBest:F3} s  {mhz(interfaceBest),8:F0} MHz  {mhz(interfaceBest) / 3.5,6:F0}x a 48K"));
Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
    $"the struct bus is {interfaceBest / structBest:F2} times as fast"));

/// <summary>A plain 64K machine with the C core's default timing.</summary>
internal readonly struct PlainBus(byte[] memory) : IZ80Bus
{
    private readonly byte[] _memory = memory;

    public byte ReadMemory(ushort address) => _memory[address];
    public void WriteMemory(ushort address, byte value) => _memory[address] = value;
    public void PokeMemory(ushort address, byte value) => _memory[address] = value;
    public byte ReadPort(Z80Core cpu, ushort address) => 0xff;
    public void WritePort(Z80Core cpu, ushort address, byte value) { }
    public void WriteTbBlue(Z80Core cpu, byte nextRegister, byte value) { }
    public void TactPlusN(Z80Core cpu, int value) => cpu.Tacts += value;
    public void DelayMemoryRead(Z80Core cpu, ushort address) => cpu.Tacts += 3;
    public void DelayMemoryWrite(Z80Core cpu, ushort address) => cpu.Tacts += 3;
    public void DelayPortRead(Z80Core cpu, ushort address) => cpu.Tacts += 4;
    public void DelayPortWrite(Z80Core cpu, ushort address) => cpu.Tacts += 4;
    public void DelayAddressBusAccess(Z80Core cpu, ushort address) { }
    public void DelayRefreshBusAccess(Z80Core cpu, ushort address) { }
    public void DelayNmiAck(Z80Core cpu) => cpu.Tacts += 4;
    public bool CaptureBusEvents => false;
    public void BeforeOpcodeFetch(Z80Core cpu) { }
    public void AfterOpcodeFetch(Z80Core cpu) { }
    public void AfterRetn(Z80Core cpu) { }
    public void Refresh(Z80Core cpu, ushort address) { }
    public void IntAck(Z80Core cpu) { }
}

/// <summary>The same machine as a class, to be called through the interface.</summary>
internal sealed class PlainBusClass(byte[] memory) : IZ80Bus
{
    private readonly byte[] _memory = memory;

    public byte ReadMemory(ushort address) => _memory[address];
    public void WriteMemory(ushort address, byte value) => _memory[address] = value;
    public void PokeMemory(ushort address, byte value) => _memory[address] = value;
    public byte ReadPort(Z80Core cpu, ushort address) => 0xff;
    public void WritePort(Z80Core cpu, ushort address, byte value) { }
    public void WriteTbBlue(Z80Core cpu, byte nextRegister, byte value) { }
    public void TactPlusN(Z80Core cpu, int value) => cpu.Tacts += value;
    public void DelayMemoryRead(Z80Core cpu, ushort address) => cpu.Tacts += 3;
    public void DelayMemoryWrite(Z80Core cpu, ushort address) => cpu.Tacts += 3;
    public void DelayPortRead(Z80Core cpu, ushort address) => cpu.Tacts += 4;
    public void DelayPortWrite(Z80Core cpu, ushort address) => cpu.Tacts += 4;
    public void DelayAddressBusAccess(Z80Core cpu, ushort address) { }
    public void DelayRefreshBusAccess(Z80Core cpu, ushort address) { }
    public void DelayNmiAck(Z80Core cpu) => cpu.Tacts += 4;
    public bool CaptureBusEvents => false;
    public void BeforeOpcodeFetch(Z80Core cpu) { }
    public void AfterOpcodeFetch(Z80Core cpu) { }
    public void AfterRetn(Z80Core cpu) { }
    public void Refresh(Z80Core cpu, ushort address) { }
    public void IntAck(Z80Core cpu) { }
}

/// <summary>Forwards every hook through an <see cref="IZ80Bus"/> reference: the interface design.</summary>
internal readonly struct InterfaceBus(IZ80Bus inner) : IZ80Bus
{
    private readonly IZ80Bus _inner = inner;

    public byte ReadMemory(ushort address) => _inner.ReadMemory(address);
    public void WriteMemory(ushort address, byte value) => _inner.WriteMemory(address, value);
    public void PokeMemory(ushort address, byte value) => _inner.PokeMemory(address, value);
    public byte ReadPort(Z80Core cpu, ushort address) => _inner.ReadPort(cpu, address);
    public void WritePort(Z80Core cpu, ushort address, byte value) => _inner.WritePort(cpu, address, value);
    public void WriteTbBlue(Z80Core cpu, byte nextRegister, byte value) => _inner.WriteTbBlue(cpu, nextRegister, value);
    public void TactPlusN(Z80Core cpu, int value) => _inner.TactPlusN(cpu, value);
    public void DelayMemoryRead(Z80Core cpu, ushort address) => _inner.DelayMemoryRead(cpu, address);
    public void DelayMemoryWrite(Z80Core cpu, ushort address) => _inner.DelayMemoryWrite(cpu, address);
    public void DelayPortRead(Z80Core cpu, ushort address) => _inner.DelayPortRead(cpu, address);
    public void DelayPortWrite(Z80Core cpu, ushort address) => _inner.DelayPortWrite(cpu, address);
    public void DelayAddressBusAccess(Z80Core cpu, ushort address) => _inner.DelayAddressBusAccess(cpu, address);
    public void DelayRefreshBusAccess(Z80Core cpu, ushort address) => _inner.DelayRefreshBusAccess(cpu, address);
    public void DelayNmiAck(Z80Core cpu) => _inner.DelayNmiAck(cpu);
    public bool CaptureBusEvents => _inner.CaptureBusEvents;
    public void BeforeOpcodeFetch(Z80Core cpu) => _inner.BeforeOpcodeFetch(cpu);
    public void AfterOpcodeFetch(Z80Core cpu) => _inner.AfterOpcodeFetch(cpu);
    public void AfterRetn(Z80Core cpu) => _inner.AfterRetn(cpu);
    public void Refresh(Z80Core cpu, ushort address) => _inner.Refresh(cpu, address);
    public void IntAck(Z80Core cpu) => _inner.IntAck(cpu);
}
