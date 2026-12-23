// Ported from the current Klive IDE's src/emu/machines/zxSpectrum48/wasm/sp48/sp48-memory.c, its
// SP48_SCLD build, with the EXROM, the DOCK and the tape traps of
// src/emu/machines/timex/wasm/timex/timex.c, commit 9189b86a72 (ZX Spectrum clones plan, N3, N5, R2); and
// from src/emu/machines/timex/TimexWasmV2Machine.ts and timexModels.ts, the cartridge and the known ROMs.
//
// HOME is the 16K HOME ROM, then 48K of RAM, which the display reads whatever the CPU sees. Each 8K chunk
// the CPU addresses comes from HOME, or, with its bit set in port $F4, from the DOCK (port $FF bit 7
// clear) or the EXROM bank (set): TS2068 Technical Manual 2.1.8.1, 2.1.13.5. The 8K EXROM answers in every
// chunk of its bank. A DOCK chunk the cartridge does not have, and the EXROM bank with no EXROM, read
// $FF and ignore writes. The TC2048 always maps HOME.

using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Media;

namespace Klive.Emulation.Machines.Timex;

/* Where an 8K chunk comes from (TIMEX_CHUNK_*) */
internal enum TimexChunkSource : byte
{
    Home,
    Dock,
    Exrom,
    Nothing,
}

public sealed partial class TimexMachine
{
    private const int HomeSize = 0x10000;
    private const int HomeRomSize = 0x4000;
    private const int ChunkCount = 8;
    private const int ChunkSize = 0x2000;

    /// <summary>The size of a 2068's ROM: the 16K HOME ROM, then the 8K EXROM.</summary>
    public const int Rom2068Size = HomeRomSize + ChunkSize;

    /* Where the banks are in _storage: HOME, the DOCK, the EXROM, and a chunk of $FF for what is not there */
    private const int DockStart = HomeSize;
    private const int ExromStart = DockStart + (ChunkCount * ChunkSize);
    private const int OpenBusStart = ExromStart + ChunkSize;

    /* Writes to HOME below this address can change the picture: the second display file ends here */
    private const int DisplayMemoryEnd = 0x7b00;

    /* The TS2068's ROM file, by the CRC-32 the current Klive IDE knows it by (TIMEX_KNOWN_ROMS) */
    private const uint Ts2068RomCrc = 0x48004230;

    /* The 48K ROM's tape routines, SA-BYTES to the end of LD-BYTES */
    private const int TapeRoutinesStart = 0x04c2;
    private const int TapeRoutinesEnd = 0x0605;

    private readonly byte[] _storage = CreateStorage();

    /* What to add to an address in each chunk to get its place in _storage (sp48TimexChunkBase) */
    private readonly int[] _chunkOffsets = new int[ChunkCount];
    private readonly TimexChunkSource[] _chunkSources = new TimexChunkSource[ChunkCount];

    /* Bit n set: the chunk n takes writes; and it is the display RAM, where the SCLD stops the CPU */
    private int _writableChunks;
    private int _contendedChunks;

    private bool _hasExrom;
    private DckBank? _cartridge;

    /* The bank whose chunk 0 has the tape routines; Nothing for a ROM whose routines are not known */
    private TimexChunkSource _tapeRoutinesSource;

    /// <summary>The 64K HOME bank: the ROM, then the RAM. A 2068's CPU can see others in its place.</summary>
    public Span<byte> Memory => _storage.AsSpan(0, HomeSize);

    private static byte[] CreateStorage()
    {
        var storage = new byte[OpenBusStart + ChunkSize];
        storage.AsSpan(OpenBusStart).Fill(0xff);
        return storage;
    }

    /* timexRebuildChunkMap */
    private void RebuildChunkMap()
    {
        var external = _is2068 ? _portF4 : 0;
        var exromBank = (_portFf & 0x80) != 0;
        _writableChunks = 0;
        _contendedChunks = 0;
        for (var chunk = 0; chunk < ChunkCount; chunk++)
        {
            var bit = 1 << chunk;
            var start = chunk * ChunkSize;
            var source = TimexChunkSource.Home;
            var writable = chunk >= 2;
            if ((external & bit) != 0)
            {
                var type = exromBank ? DckChunk.Empty : _cartridge?.ChunkTypes[chunk] ?? DckChunk.Empty;
                source = exromBank ? (_hasExrom ? TimexChunkSource.Exrom : TimexChunkSource.Nothing)
                    : type != DckChunk.Empty ? TimexChunkSource.Dock
                    : TimexChunkSource.Nothing;
                writable = (type & DckChunk.Ram) != 0;
            }
            else if (chunk is 2 or 3)
            {
                _contendedChunks |= bit;
            }
            _chunkSources[chunk] = source;
            _chunkOffsets[chunk] = source switch
            {
                TimexChunkSource.Home => 0,
                TimexChunkSource.Dock => DockStart,
                TimexChunkSource.Exrom => ExromStart - start,
                _ => OpenBusStart - start,
            };
            if (writable)
            {
                _writableChunks |= bit;
            }
        }
    }

    /* Where a chunk comes from now (timexGetChunkSource) */
    internal TimexChunkSource GetChunkSource(int chunk) => _chunkSources[chunk];

    private protected override byte ReadScreenMemoryOffset(int offset) => _storage[0x4000 + (offset & 0x3fff)];

    internal byte ReadScreenMemory(int offset) => ReadScreenMemoryOffset(offset);

    internal byte CpuReadMemory(ushort address) => _storage[_chunkOffsets[address >> 13] + address];

    internal void CpuWriteMemory(ushort address, byte value)
    {
        var chunk = address >> 13;
        if (((_writableChunks >> chunk) & 0x01) == 0)
        {
            return;
        }
        var offset = _chunkOffsets[chunk];
        if (offset == 0 && address < DisplayMemoryEnd)
        {
            RenderUlaBeforeWrite();
        }
        _storage[offset + address] = value;
    }

    private protected override byte TapeReadMemory(ushort address) => CpuReadMemory(address);

    private protected override void TapeWriteMemory(ushort address, byte value) => CpuWriteMemory(address, value);

    internal void CpuPokeMemory(ushort address, byte value) => _storage[address] = value;

    private bool IsContendedMemory(int address) => ((_contendedChunks >> ((address >> 13) & 0x07)) & 0x01) != 0;

    private void ClearRam() => _storage.AsSpan(HomeRomSize, HomeSize - HomeRomSize).Clear();

    /// <summary>
    /// Puts a ROM in the machine: the first 16K are the HOME ROM, and a file of
    /// <see cref="Rom2068Size"/> bytes has the 2068s' EXROM after it. The tape traps follow the ROM: they
    /// are off for one whose tape routines Klive does not know.
    /// </summary>
    public void UploadRom(ReadOnlySpan<byte> rom)
    {
        rom[..Math.Min(rom.Length, HomeRomSize)].CopyTo(_storage);
        _hasExrom = rom.Length == Rom2068Size;
        if (_hasExrom)
        {
            rom[HomeRomSize..].CopyTo(_storage.AsSpan(ExromStart));
        }
        if (_hasExrom && Crc32(rom) == Ts2068RomCrc)
        {
            // The 48K's routines, moved into the EXROM.
            SetTapeRoutines(0x0112, 0x015c, 0x0188, 0x0068, TimexChunkSource.Exrom);
        }
        else
        {
            // The TC2048's own ROM has them where the 48K's does, byte for byte.
            var known = TapeRoutines(_storage).SequenceEqual(TapeRoutines(ZxSpectrum48Machine.LoadRom()));
            SetTapeRoutines(
                TapeLoadBytesRoutine, TapeLoadBytesInvalidHeaderRoutine, TapeLoadBytesResumeRoutine, TapeSaveBytesRoutine,
                known ? TimexChunkSource.Home : TimexChunkSource.Nothing);
        }
        RebuildChunkMap();
    }

    /// <summary>Puts the 48K's ROM in the machine, as one made without a ROM has it.</summary>
    public void UploadSinclairRom() => UploadRom(ZxSpectrum48Machine.LoadRom());

    private static ReadOnlySpan<byte> TapeRoutines(ReadOnlySpan<byte> rom) => rom[TapeRoutinesStart..TapeRoutinesEnd];

    /* timexSetTapeTraps */
    internal void SetTapeRoutines(ushort load, ushort invalidHeader, ushort resume, ushort save, TimexChunkSource source)
    {
        _tapeLoadRoutine = load;
        _tapeInvalidHeaderRoutine = invalidHeader;
        _tapeResumeRoutine = resume;
        _tapeSaveRoutine = save;
        _tapeRoutinesSource = source;
    }

    /* romCrc32 (romIdentity.ts) */
    internal static uint Crc32(ReadOnlySpan<byte> bytes)
    {
        var crc = uint.MaxValue;
        foreach (var b in bytes)
        {
            crc ^= b;
            for (var i = 0; i < 8; i++)
            {
                crc = (crc >> 1) ^ ((crc & 1) != 0 ? 0xedb88320 : 0);
            }
        }
        return ~crc;
    }

    /// <summary>
    /// Puts a cartridge in the DOCK, or takes it out with null. A 2068 sees it at once, but its ROM
    /// looks for one only at a reset. The TC2048 has no such port, so it never sees one.
    /// </summary>
    /// <exception cref="ArgumentException">The bank is not a DOCK's.</exception>
    public void InsertCartridge(DckBank? cartridge)
    {
        if (cartridge is not null && cartridge.Bank != DckFile.DockBank)
        {
            throw new ArgumentException($"Bank {cartridge.Bank} of a cartridge is not the DOCK's.", nameof(cartridge));
        }
        _cartridge = cartridge;
        LoadDock();
        RebuildChunkMap();
    }

    /// <summary>The cartridge in the DOCK, or null.</summary>
    public DckBank? Cartridge => _cartridge;

    /* The cartridge's images; its RAM without one starts cleared (uploadDock) */
    private void LoadDock()
    {
        _storage.AsSpan(DockStart, ChunkCount * ChunkSize).Clear();
        for (var chunk = 0; chunk < ChunkCount; chunk++)
        {
            _cartridge?.Chunks[chunk]?.CopyTo(_storage.AsSpan(DockStart + (chunk * ChunkSize)));
        }
    }

    /// <summary>Reads memory as the CPU sees it, with no timing.</summary>
    public byte ReadMemory(int address) => CpuReadMemory((ushort)address);

    /// <summary>Writes memory as the CPU does: a ROM ignores it; the picture catches up first.</summary>
    public void WriteMemory(int address, byte value) => CpuWriteMemory((ushort)address, value);
}
