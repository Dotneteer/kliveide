// Ported from the current Klive IDE's src/emu/machines/zxSpectrum48/wasm/sp48/sp48-memory.c,
// commit f0f84414ca (ZX Spectrum 48K plan, N2, N7): the memory map and the CPU's memory access.
// The Timex 2068's chunk map (SP48_SCLD) and the DivMMC's RAM page are not ported.

namespace Klive.Emulation.Machines.ZxSpectrum48;

public sealed partial class ZxSpectrum48Machine
{
    /* Writes below this address can change the picture, so the renderer catches up first */
    private const int DisplayMemoryEnd = 0x5b00;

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
                /* The ULA's reads from the 4th T-state of the write cycle on see the new byte */
                RenderUlaBeforeWrite();
            }
            _memory[address] = value;
        }
        // DivMMC: zxdcWrite() lets its mapped RAM page take writes below $4000.
    }

    private protected override byte TapeReadMemory(ushort address) => CpuReadMemory(address);

    private protected override void TapeWriteMemory(ushort address, byte value) => CpuWriteMemory(address, value);

    internal void CpuPokeMemory(ushort address, byte value) => _memory[address] = value;

    private static bool IsContendedMemory(int address) => (address & 0xc000) == 0x4000;

    private void ClearRam(bool is16k)
    {
        for (var i = 0x4000; i < MemorySize; i++)
        {
            _memory[i] = is16k && i >= 0x8000 ? (byte)0xff : (byte)0;
        }
    }

    internal void UploadRomByte(int offset, byte value)
    {
        if (offset >= 0x4000)
        {
            return;
        }
        // DivMMC and Interface 1: their views replace the ROM's bytes while mapped (sp48RomShadow).
        _memory[offset] = value;
        if (offset == 0)
        {
            _romUploadCount = 0;
            _romChecksum = 0;
        }
        _romUploadCount++;
        _romChecksum = ((_romChecksum << 5) | (_romChecksum >> 27)) ^ (uint)(value + offset);
    }

    /// <summary>Reads memory as the IDE sees it, with no timing.</summary>
    public byte ReadMemory(int address) => _memory[address & 0xffff];

    /// <summary>Writes memory as the IDE does: the ROM ignores it; the picture catches up first.</summary>
    public void WriteMemory(int address, byte value)
    {
        var maskedAddress = address & 0xffff;
        if (maskedAddress >= 0x4000)
        {
            if (maskedAddress < DisplayMemoryEnd)
            {
                RenderUlaUntilCurrentTact();
            }
            _memory[maskedAddress] = value;
        }
    }

    internal byte ReadScreenMemory(int offset) => ReadScreenMemoryOffset(offset);
}
