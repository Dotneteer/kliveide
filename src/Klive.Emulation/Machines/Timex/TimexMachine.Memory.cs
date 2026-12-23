// Ported from the current Klive IDE's src/emu/machines/zxSpectrum48/wasm/sp48/sp48-memory.c, its
// SP48_SCLD build, commit 9189b86a72 (ZX Spectrum clones plan, N3, N5): the TC2048's memory, which is the
// 48K's with two display files. The 2068s' chunk map is not ported yet.

namespace Klive.Emulation.Machines.Timex;

public sealed partial class TimexMachine
{
    private const int MemorySize = 0x10000;

    /* Writes below this address can change the picture: the second display file ends here */
    private const int DisplayMemoryEnd = 0x7b00;

    private readonly byte[] _memory = new byte[MemorySize];

    /// <summary>The 64K the CPU sees: the ROM, then the RAM.</summary>
    public Span<byte> Memory => _memory;

    private protected override byte ReadScreenMemoryOffset(int offset) => _memory[0x4000 + (offset & 0x3fff)];

    internal byte CpuReadMemory(ushort address) => _memory[address];

    internal void CpuWriteMemory(ushort address, byte value)
    {
        if (address >= 0x4000)
        {
            if (address < DisplayMemoryEnd)
            {
                RenderUlaBeforeWrite();
            }
            _memory[address] = value;
        }
    }

    private protected override byte TapeReadMemory(ushort address) => CpuReadMemory(address);

    private protected override void TapeWriteMemory(ushort address, byte value) => CpuWriteMemory(address, value);

    internal void CpuPokeMemory(ushort address, byte value) => _memory[address] = value;

    private static bool IsContendedMemory(int address) => (address & 0xc000) == 0x4000;

    private void ClearRam() => _memory.AsSpan(0x4000).Clear();

    /// <summary>Puts a ROM image at $0000, up to 16K of it.</summary>
    public void UploadRom(ReadOnlySpan<byte> rom) => rom[..Math.Min(rom.Length, 0x4000)].CopyTo(_memory);

    /// <summary>Reads memory as the IDE sees it, with no timing.</summary>
    public byte ReadMemory(int address) => CpuReadMemory((ushort)address);

    /// <summary>Writes memory as the CPU does: the ROM ignores it; the picture catches up first.</summary>
    public void WriteMemory(int address, byte value) => CpuWriteMemory((ushort)address, value);
}
