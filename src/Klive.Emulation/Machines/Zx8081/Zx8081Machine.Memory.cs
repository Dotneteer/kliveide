// Ported from the current Klive IDE's src/emu/machines/zx8081/wasm/zx8081/zx8081-memory.c, commit
// 9189b86a72 (ZX80 and ZX81 plan, N1), which comes from CLK's Machines/Sinclair/ZX8081/ZX8081.cpp (MIT;
// Copyright (c) 2015 Thomas Harte; the full notice is in Zx8081Machine.cs): the memory map.
//
// Below the RAM's base is the ROM, mirrored to its size (the 8K ZX81 ROM: $0000 and $2000; the 4K ZX80
// ROM: four times). From the base on is the RAM, masked to its size, so 1K and 16K mirror up to $FFFF: the
// ROM's display routine runs the display file through its echo in the upper 32K. Writes below the RAM do
// nothing.

namespace Klive.Emulation.Machines.Zx8081;

public sealed partial class Zx8081Machine
{
    private readonly byte[] _rom = new byte[0x2000];
    private readonly byte[] _ram = new byte[0x10000];
    private int _romMask = 0x1fff;
    private int _ramBase = 0x4000;
    private int _ramMask = 0x3fff;
    private bool _is64K;

    /* The next memory read is the opcode read of an unprefixed M1 */
    private bool _m1Fetch;

    /* The display byte the ULA latched at an M1 above 32K, waiting for the refresh that draws it */
    private byte _latchedVideoByte;
    private bool _hasLatchedVideoByte;

    // For the tests
    internal ReadOnlySpan<byte> Ram => _ram;

    /* The memory map follows CLK: the 64K model's RAM starts at $2000 */
    private void ConfigureMemory(Zx8081Model model)
    {
        _romMask = model.HasZx81Rom ? 0x1fff : 0x0fff;
        _is64K = model.RamKb == 64;
        (_ramBase, _ramMask) = model.RamKb switch
        {
            64 => (0x2000, 0xffff),
            16 => (0x4000, 0x3fff),
            _ => (0x4000, 0x03ff),
        };
    }

    private void LoadRom()
    {
        var name = _romIsZx81 ? "zx81" : "zx80";
        using var stream = typeof(Zx8081Machine).Assembly.GetManifestResourceStream($"Klive.Emulation.Roms.{name}.rom")
            ?? throw new InvalidOperationException($"The {name} ROM is not embedded.");
        Array.Clear(_rom);
        stream.ReadExactly(_rom.AsSpan(0, (int)Math.Min(stream.Length, _rom.Length)));
    }

    private byte PeekMemory(int address) =>
        address < _ramBase ? _rom[address & _romMask] : _ram[address & _ramMask];

    internal void BeforeM1() => _m1Fetch = true;

    /*
     * The opcode read of an unprefixed M1. Above 32K (A15 set), from RAM, a byte with bit 6 clear is
     * latched for the video, and the ULA puts $00 (NOP) on the data bus. HALT ($76, bit 6 set) runs as
     * itself and ends a display line. It is done on the read, not after the fetch: the refresh that
     * follows this read draws the latched byte.
     */
    private byte CpuReadOpcode(int address)
    {
        _m1Fetch = false;
        /*
         * The 64K model: an opcode fetch above 32K reads the lower 32K, as the RAM packs that keep the
         * display working do: the ROM runs the display file (below 32K) through its upper echo, which a
         * full 64K of RAM would otherwise not have. Data reads and writes see all 64K. Running code above
         * 32K needs the "M1NOT" modification, which is not modelled.
         */
        var value = _is64K && (address & 0x8000) != 0 ? _ram[address & 0x7fff] : PeekMemory(address);
        if ((address & 0x8000) != 0 && (value & 0x40) == 0)
        {
            _latchedVideoByte = value;
            _hasLatchedVideoByte = true;
            return 0x00;
        }
        return value;
    }

    internal byte CpuReadMemory(ushort address) => _m1Fetch ? CpuReadOpcode(address) : PeekMemory(address);

    internal void CpuWriteMemory(ushort address, byte value)
    {
        if (address >= _ramBase)
        {
            _ram[address & _ramMask] = value;
        }
    }

    /* The IDE's writes: RAM as the CPU writes it, and the ROM too, which a memory editor may patch */
    internal void PokeMemory(int address, byte value)
    {
        if (address >= _ramBase)
        {
            _ram[address & _ramMask] = value;
        }
        else
        {
            _rom[address & _romMask] = value;
        }
    }

    /// <summary>Reads the memory as data, with no side effect.</summary>
    public byte ReadMemory(int address) => PeekMemory(address & 0xffff);

    /// <summary>Writes the memory as the IDE does: the ROM too.</summary>
    public void WriteMemory(int address, byte value) => PokeMemory(address & 0xffff, value);
}
