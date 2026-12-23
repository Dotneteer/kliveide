// Ported from the current Klive IDE's src/emu/machines/zxSpectrum128/wasm/sp128/sp128.c, commit
// f0f84414ca (ZX Spectrum 128K plan, N1, N3): the RAM banks and ROMs, the slot map and $7FFD's
// paging, the CPU's memory access and the IDE's; and, from 9189b86a72, the TR-DOS ROM and its paging
// (ZX Spectrum clones plan, D2). Not ported: the Scorpion's $1FFD and its RAM at $0000, the
// DivMMC's and the Interface 1's views of slot 0, and the flat 64K copy
// (`sp128Memory`), which the C core keeps for its host's pointer: here the host reads through the
// slots (ReadMemory).

using Klive.Emulation.Spectrum;

namespace Klive.Emulation.Machines.ZxSpectrum128;

public sealed partial class ZxSpectrum128Machine
{
    private const int SlotSize = 0x4000;
    private const int RomCount = 2;
    private const int RamBankCount = 8;

    /* The ULA reads the screen's bitmap and attributes below this offset of the visible bank */
    private const int ScreenMemoryEnd = 0x1b00;

    /* Where the ROMs and the RAM banks are in _storage: ROM 0, ROM 1, then banks 0-7 */
    private const int RamStart = RomCount * SlotSize;

    /* ... and the Beta 128's TR-DOS ROM after them (sp128TrdosRom) */
    private const int TrdosRom = RamStart + (RamBankCount * SlotSize);

    private readonly byte[] _storage = new byte[(RomCount + RamBankCount + 1) * SlotSize];

    /* Where each 16K slot starts in _storage (sp128MemorySlotBase) */
    private readonly int[] _slotOffsets = new int[4];

    /* The ROM paged in at $0000: 0 the 128K editor, 1 48 BASIC */
    private byte _selectedRom;

    /* The RAM bank paged in at $C000 */
    private byte _selectedBank;

    /* $7FFD bit 5 clear: the paging can still change */
    private bool _pagingEnabled = true;

    /* The last byte written to $7FFD while the paging was unlocked */
    private byte _port7ffd;

    /* $7FFD bit 3: the ULA shows bank 7 instead of bank 5 */
    private bool _useShadowScreen;

    /* Bit n set: the 16K slot n is contended, slot 1, and slot 3 with an odd bank; none on the Pentagon */
    private byte _contendedSlots;

    /* The contended slots while snow is on, 0 while it is off: the refresh's one test */
    private byte _snowSlots;

    /* The TR-DOS ROM is there, so the next hard reset of a Pentagon connects the Beta 128 */
    private bool _hasTrdosRom;

    /* TR-DOS is in at $0000, over ROM 1, and the interface's ports answer (beta128Paged) */
    private bool _trdosPaged;

    /* The Beta 128; its drives keep their disks when a hard reset disconnects it */
    internal Beta128 Beta { get; } = new();

    private static int RamBankOffset(int bank) => RamStart + ((bank & 0x07) * SlotSize);

    private static int RomOffset(int rom) => (rom <= 1 ? rom : 0) * SlotSize;

    private int VisibleScreenBankOffset() => RamBankOffset(_useShadowScreen ? 7 : 5);

    private void RebuildMemorySlotMap()
    {
        _slotOffsets[0] = _trdosPaged ? TrdosRom : RomOffset(_selectedRom);
        _slotOffsets[1] = RamBankOffset(5);
        _slotOffsets[2] = RamBankOffset(2);
        _slotOffsets[3] = RamBankOffset(_selectedBank);
        _contendedSlots = _contended ? (byte)(0x02 | ((_selectedBank & 0x01) != 0 ? 0x08 : 0)) : (byte)0;
        _snowSlots = _ulaSnowEnabled ? _contendedSlots : (byte)0;
    }

    private bool IsVisibleScreenSlotOffset(int slot, int offset) =>
        offset < ScreenMemoryEnd && _slotOffsets[slot] == VisibleScreenBankOffset();

    private bool IsContendedAddress(int address) => ((_contendedSlots >> ((address >> 14) & 0x03)) & 0x01) != 0;

    private byte ReadMappedMemory(int address)
    {
        var masked = address & 0xffff;
        return _storage[_slotOffsets[masked >> 14] + (masked & 0x3fff)];
    }

    private void WriteMappedMemory(int address, byte value)
    {
        var masked = address & 0xffff;
        var slot = masked >> 14;
        if (slot == 0)
        {
            // DivMMC: sp128DivMmcWrite lets its mapped RAM page take the write.
            return;
        }
        var offset = masked & 0x3fff;
        if (IsVisibleScreenSlotOffset(slot, offset))
        {
            /* The ULA's reads from the 4th T-state of the write cycle on see the new byte */
            RenderUlaBeforeWrite();
        }
        _storage[_slotOffsets[slot] + offset] = value;
    }

    internal byte CpuReadMemory(ushort address) => ReadMappedMemory(address);

    internal void CpuWriteMemory(ushort address, byte value) => WriteMappedMemory(address, value);

    private protected override byte TapeReadMemory(ushort address) => ReadMappedMemory(address);

    private protected override void TapeWriteMemory(ushort address, byte value) => WriteMappedMemory(address, value);

    private protected override byte ReadScreenMemoryOffset(int offset) =>
        _storage[VisibleScreenBankOffset() + (offset & 0x3fff)];

    /* $7FFD (sp128WriteNonFePort's paging) */
    private void WritePort7ffd(byte value)
    {
        if (!_pagingEnabled)
        {
            return;
        }
        var nextUseShadowScreen = (value & 0x08) != 0;
        if (nextUseShadowScreen != _useShadowScreen)
        {
            RenderUlaUntilCurrentTact();
        }
        _port7ffd = value;
        _selectedBank = (byte)(value & 0x07);
        _useShadowScreen = nextUseShadowScreen;
        _selectedRom = (value & 0x10) != 0 ? (byte)1 : (byte)0;
        _pagingEnabled = (value & 0x20) == 0;
        RebuildMemorySlotMap();
    }

    /*
     * The Beta 128's paging trap (sp128BetaBeforeFetch): an M1 fetch from $3D00-$3DFF with 48 BASIC in
     * pages TR-DOS in before the fetch reads it, and one from RAM pages it out. It runs before every
     * instruction, so without the interface it is one test.
     */
    internal void CpuBeforeOpcodeFetch(ushort pc)
    {
        if (HasBeta128)
        {
            PageTrdos(pc);
        }
    }

    private void PageTrdos(ushort pc)
    {
        if (!_trdosPaged)
        {
            if ((pc & 0xff00) != 0x3d00 || _selectedRom != 1)
            {
                return;
            }
            _trdosPaged = true;
        }
        else
        {
            if (pc < 0x4000)
            {
                return;
            }
            _trdosPaged = false;
        }
        RebuildMemorySlotMap();
    }

    /// <summary>
    /// Gives the machine the TR-DOS ROM, 16K, or takes it away with an empty one. Klive ships none. The
    /// next hard reset of a Pentagon connects its Beta 128, or leaves it out without a ROM.
    /// </summary>
    /// <exception cref="ArgumentException">The ROM is not 16K.</exception>
    public void SetTrdosRom(ReadOnlySpan<byte> rom)
    {
        if (rom.Length is not (0 or SlotSize))
        {
            throw new ArgumentException($"A TR-DOS ROM is {SlotSize} bytes, not {rom.Length}.", nameof(rom));
        }
        _hasTrdosRom = rom.Length != 0;
        rom.CopyTo(_storage.AsSpan(TrdosRom));
    }

    /// <summary>Whether the machine has the Beta 128 disk interface: a Pentagon powered on with a TR-DOS ROM.</summary>
    public bool HasBeta128 { get; private set; }

    /// <summary>TR-DOS is paged in at $0000.</summary>
    public bool TrdosPaged => _trdosPaged;

    /* Pages TR-DOS in or out with no fetch (sp128BetaSetPaged), for the tests */
    internal void SetTrdosPaged(bool paged)
    {
        _trdosPaged = HasBeta128 && paged;
        RebuildMemorySlotMap();
    }

    private void ClearRam() => Array.Clear(_storage, RamStart, RamBankCount * SlotSize);

    /// <summary>Puts a byte of ROM 0 (the 128K editor) or ROM 1 (48 BASIC) at an offset.</summary>
    internal void UploadRomByte(int rom, int offset, byte value)
    {
        if (rom >= RomCount || offset >= SlotSize)
        {
            // The C core's ROMs 2 and 3 are TR-DOS (SetTrdosRom) and the Scorpion's service ROM.
            return;
        }
        if (rom == 0 && offset == 0)
        {
            _romUploadCount = 0;
            _romChecksum = 0;
        }
        _romUploadCount++;
        _romChecksum = ((_romChecksum << 5) | (_romChecksum >> 27)) ^ (uint)(value + offset + (rom << 14));
        _storage[RomOffset(rom) + offset] = value;
    }

    /// <summary>Reads memory as the IDE sees it, through the paging, with no timing.</summary>
    public byte ReadMemory(int address) => ReadMappedMemory(address);

    /// <summary>Writes memory as the IDE does, through the paging: the ROM ignores it; the picture catches up first.</summary>
    public void WriteMemory(int address, byte value) => WriteMappedMemory(address, value);

    /// <summary>Reads a byte of a RAM bank (0-7); $FF out of range.</summary>
    public byte ReadRamBank(int bank, int offset) =>
        bank is >= 0 and < RamBankCount && offset is >= 0 and < SlotSize ? _storage[RamBankOffset(bank) + offset] : (byte)0xff;

    /// <summary>Writes a byte of a RAM bank (0-7); the picture catches up first if the ULA shows it.</summary>
    public void WriteRamBank(int bank, int offset, byte value)
    {
        if (bank is < 0 or >= RamBankCount || offset is < 0 or >= SlotSize)
        {
            return;
        }
        if (RamBankOffset(bank) == VisibleScreenBankOffset() && offset < ScreenMemoryEnd)
        {
            RenderUlaUntilCurrentTact();
        }
        _storage[RamBankOffset(bank) + offset] = value;
    }

    /// <summary>Reads a byte of ROM 0 or 1; $FF out of range.</summary>
    public byte ReadRomBank(int rom, int offset) =>
        rom is >= 0 and < RomCount && offset is >= 0 and < SlotSize ? _storage[RomOffset(rom) + offset] : (byte)0xff;

    /// <summary>The ROM paged in at $0000: 0 the 128K editor, 1 48 BASIC.</summary>
    public int SelectedRom => _selectedRom;

    /// <summary>The RAM bank paged in at $C000.</summary>
    public int SelectedBank => _selectedBank;

    /// <summary>The paging can still change: $7FFD bit 5 has not locked it since the reset.</summary>
    public bool PagingEnabled => _pagingEnabled;

    /// <summary>The last byte written to $7FFD while the paging was unlocked.</summary>
    public byte Port7ffd => _port7ffd;

    /// <summary>The ULA shows the shadow screen, bank 7, instead of bank 5.</summary>
    public bool UseShadowScreen => _useShadowScreen;

    /// <summary>The RAM bank the ULA shows: 5, or 7 with the shadow screen.</summary>
    public int ScreenBank => _useShadowScreen ? 7 : 5;

    internal byte ReadScreenMemory(int offset) => ReadScreenMemoryOffset(offset);
}
