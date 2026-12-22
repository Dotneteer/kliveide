// Ported from the current Klive IDE's src/emu/machines/zxSpectrumP3e/wasm/spp3e/spp3e.c, commit
// 9189b86a72 (ZX Spectrum +2A/+3 plan, N1, N3): the RAM banks and ROMs, the slot map, the paging of
// $7FFD and $1FFD, the CPU's memory access and the IDE's. Not ported: the DivMMC's view of slot 0,
// and the flat 64K copy (`spp3eMemory`), which the C core keeps for its host's pointer: here the
// host reads through the slots (ReadMemory).

namespace Klive.Emulation.Machines.ZxSpectrumP3;

public sealed partial class ZxSpectrumP3Machine
{
    private const int SlotSize = 0x4000;
    private const int RomCount = 4;
    private const int RamBankCount = 8;

    /* The gate array reads the screen's bitmap and attributes below this offset of the visible bank */
    private const int ScreenMemoryEnd = 0x1b00;

    /* Where the ROMs and the RAM banks are in _storage: ROMs 0-3, then banks 0-7 */
    private const int RamStart = RomCount * SlotSize;

    /* The banks of the four all-RAM layouts, $1FFD's bits 1-2 (spp3eApplySpecialMemoryConfig) */
    private static readonly byte[] _specialBanks =
    [
        0, 1, 2, 3,
        4, 5, 6, 7,
        4, 5, 6, 3,
        4, 7, 6, 3,
    ];

    private readonly byte[] _storage = new byte[(RomCount + RamBankCount) * SlotSize];

    /* Where each 16K slot starts in _storage (spp3eMemorySlotBase); a RAM slot starts at RamStart or above */
    private readonly int[] _slotOffsets = new int[4];

    /* The ROM paged in at $0000: 0 the editor, 1 the syntax ROM, 2 +3DOS, 3 48 BASIC */
    private byte _selectedRom;

    /* The RAM bank paged in at $C000, outside the all-RAM layouts */
    private byte _selectedBank;

    /* $7FFD bit 5 clear: $7FFD's paging can still change */
    private bool _pagingEnabled = true;

    /* The last byte written to $7FFD while the paging was unlocked */
    private byte _port7ffd;

    /* The last byte written to $1FFD */
    private byte _port1ffd;

    /* $7FFD bit 3: the gate array shows bank 7 instead of bank 5 */
    private bool _useShadowScreen;

    /* $1FFD bit 0: an all-RAM layout is paged in */
    private bool _inSpecialPagingMode;

    /* $1FFD bits 1-2: the all-RAM layout, or in bit 1 the ROM's high bit */
    private byte _specialConfigMode;

    /* $1FFD bit 3: the disk motor */
    private bool _diskMotorOn;

    /* Bit n set: the 16K slot n is contended (spp3eIsContendedMemoryAddress) */
    private byte _contendedSlots;

    /* The floating bus's latches: the last byte through contended memory, and the gate array's last read */
    private byte _lastContendedValue = 0xff;
    private byte _lastUlaReadValue = 0xff;

    private static int RamBankOffset(int bank) => RamStart + ((bank & 0x07) * SlotSize);

    private static int RomOffset(int rom) => (rom & 0x03) * SlotSize;

    private int VisibleScreenBankOffset() => RamBankOffset(_useShadowScreen ? 7 : 5);

    private void ApplySpecialMemoryConfig()
    {
        for (var slot = 0; slot < 4; slot++)
        {
            _slotOffsets[slot] = RamBankOffset(_specialBanks[(_specialConfigMode * 4) + slot]);
        }
        _contendedSlots = _specialConfigMode switch
        {
            0 => 0x00,
            1 => 0x0f,
            _ => 0x07,
        };
    }

    private void ApplyNormalMemoryConfig()
    {
        _slotOffsets[0] = RomOffset(_selectedRom);
        _slotOffsets[1] = RamBankOffset(5);
        _slotOffsets[2] = RamBankOffset(2);
        _slotOffsets[3] = RamBankOffset(_selectedBank);
        _contendedSlots = (byte)(0x02 | (_selectedBank >= 4 ? 0x08 : 0));
    }

    private void RebuildMemorySlotMap()
    {
        if (_inSpecialPagingMode)
        {
            ApplySpecialMemoryConfig();
        }
        else
        {
            ApplyNormalMemoryConfig();
        }
        // DivMMC: its view replaces slot 0 while it is mapped.
    }

    private bool IsVisibleScreenSlotOffset(int slot, int offset) =>
        offset < ScreenMemoryEnd && _slotOffsets[slot] == VisibleScreenBankOffset();

    private bool IsContendedAddress(int address) => ((_contendedSlots >> ((address >> 14) & 0x03)) & 0x01) != 0;

    private byte ReadMappedMemory(int address)
    {
        var masked = address & 0xffff;
        return _storage[_slotOffsets[masked >> 14] + (masked & 0x3fff)];
    }

    /* A read of the machine's own (spp3eReadMemory): contended memory leaves its byte on the bus */
    internal byte CpuReadMemory(ushort address)
    {
        var value = ReadMappedMemory(address);
        if (IsContendedAddress(address))
        {
            _lastContendedValue = value;
        }
        return value;
    }

    /* spp3eWriteMemory */
    internal void CpuWriteMemory(ushort address, byte value)
    {
        var slot = address >> 14;
        var slotOffset = _slotOffsets[slot];
        if (slotOffset < RamStart)
        {
            // DivMMC: zxdcWrite lets its mapped RAM page take the write.
            return;
        }
        var offset = address & 0x3fff;
        if (IsVisibleScreenSlotOffset(slot, offset))
        {
            /* The gate array's reads from the fetch delay on see the new byte */
            RenderUlaBeforeWrite();
        }
        _storage[slotOffset + offset] = value;
        if (IsContendedAddress(address))
        {
            _lastContendedValue = value;
        }
    }

    private protected override byte TapeReadMemory(ushort address) => CpuReadMemory(address);

    private protected override void TapeWriteMemory(ushort address, byte value) => CpuWriteMemory(address, value);

    /* The gate array's read, which the floating bus keeps (spp3eReadScreenMemoryOffset) */
    private protected override byte ReadScreenMemoryOffset(int offset) =>
        _lastUlaReadValue = ReadScreenMemory(offset);

    /* $7FFD (spp3eWritePort's paging) */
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
        _selectedRom = (byte)(((value >> 4) & 0x01) | (_specialConfigMode & 0x02));
        _pagingEnabled = (value & 0x20) == 0;
        RebuildMemorySlotMap();
    }

    /*
     * $1FFD (spp3eWritePort's paging). As in the C core, $7FFD's lock does not lock it; the real
     * machine probably locks both (the plan's Q-C).
     */
    private void WritePort1ffd(byte value)
    {
        _port1ffd = value;
        _inSpecialPagingMode = (value & 0x01) != 0;
        _specialConfigMode = (byte)((value >> 1) & 0x03);
        _selectedRom = (byte)((_selectedRom & 0x01) | (_specialConfigMode & 0x02));
        _diskMotorOn = (value & 0x08) != 0;
        // The floppy controller (step 6): spp3eFdcSetMotor(spp3eDiskMotorOn).
        RebuildMemorySlotMap();
    }

    private void ResetMemory()
    {
        _selectedRom = 0;
        _selectedBank = 0;
        _pagingEnabled = true;
        _port7ffd = 0;
        _port1ffd = 0;
        _useShadowScreen = false;
        _inSpecialPagingMode = false;
        _specialConfigMode = 0;
        _diskMotorOn = false;
        _lastContendedValue = 0xff;
        _lastUlaReadValue = 0xff;
        RebuildMemorySlotMap();
    }

    private void ClearRam() => Array.Clear(_storage, RamStart, RamBankCount * SlotSize);

    /// <summary>Puts a ROM image into ROM 0-3, up to 16K of it.</summary>
    public void UploadRom(int rom, ReadOnlySpan<byte> image)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(rom);
        ArgumentOutOfRangeException.ThrowIfGreaterThanOrEqual(rom, RomCount);
        image[..Math.Min(image.Length, SlotSize)].CopyTo(_storage.AsSpan(RomOffset(rom), SlotSize));
    }

    /// <summary>
    /// Reads memory as the IDE sees it, through the paging, with no timing and without the floating
    /// bus's latch (spp3ePeekMemory).
    /// </summary>
    public byte ReadMemory(int address) => ReadMappedMemory(address);

    /// <summary>Writes memory as the CPU does, through the paging: a ROM ignores it; the picture catches up first.</summary>
    public void WriteMemory(int address, byte value) => CpuWriteMemory((ushort)address, value);

    /// <summary>Reads a byte of a RAM bank (0-7); $FF out of range.</summary>
    public byte ReadRamBank(int bank, int offset) =>
        bank is >= 0 and < RamBankCount && offset is >= 0 and < SlotSize ? _storage[RamBankOffset(bank) + offset] : (byte)0xff;

    /// <summary>Writes a byte of a RAM bank (0-7); the picture catches up first if the gate array shows it.</summary>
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

    /// <summary>Reads a byte of ROM 0-3; $FF out of range.</summary>
    public byte ReadRomBank(int rom, int offset) =>
        rom is >= 0 and < RomCount && offset is >= 0 and < SlotSize ? _storage[RomOffset(rom) + offset] : (byte)0xff;

    /// <summary>
    /// The ROM $7FFD and $1FFD select: 0 the editor, 1 the syntax ROM, 2 +3DOS, 3 48 BASIC. An
    /// all-RAM layout (<see cref="InSpecialPagingMode"/>) hides it.
    /// </summary>
    public int SelectedRom => _selectedRom;

    /// <summary>The RAM bank $7FFD selects for $C000; an all-RAM layout has its own there.</summary>
    public int SelectedBank => _selectedBank;

    /// <summary>$7FFD's paging can still change: its bit 5 has not locked it since the reset.</summary>
    public bool PagingEnabled => _pagingEnabled;

    /// <summary>The last byte written to $7FFD while the paging was unlocked.</summary>
    public byte Port7ffd => _port7ffd;

    /// <summary>The last byte written to $1FFD.</summary>
    public byte Port1ffd => _port1ffd;

    /// <summary>An all-RAM layout is paged in ($1FFD bit 0).</summary>
    public bool InSpecialPagingMode => _inSpecialPagingMode;

    /// <summary>The all-RAM layout $1FFD's bits 1-2 select, 0-3, in use only in the all-RAM mode.</summary>
    public int SpecialConfigMode => _specialConfigMode;

    /// <summary>The disk motor is on ($1FFD bit 3).</summary>
    public bool DiskMotorOn => _diskMotorOn;

    /// <summary>The gate array shows the shadow screen, bank 7, instead of bank 5.</summary>
    public bool UseShadowScreen => _useShadowScreen;

    /// <summary>The RAM bank the gate array shows: 5, or 7 with the shadow screen.</summary>
    public int ScreenBank => _useShadowScreen ? 7 : 5;

    /* The floating bus's latches, for the reference tests (spp3eGetLastContendedValue, spp3eGetLastUlaReadValue) */
    internal byte LastContendedValue => _lastContendedValue;

    internal byte LastUlaReadValue => _lastUlaReadValue;

    /* The visible screen's byte, without the floating bus's latch (spp3ePeekScreenMemoryOffset) */
    internal byte ReadScreenMemory(int offset) => _storage[VisibleScreenBankOffset() + (offset & 0x3fff)];
}
