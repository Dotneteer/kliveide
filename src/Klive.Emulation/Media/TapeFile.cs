// Ported from the current Klive IDE's src/emu/machines/tape/ (TapReader.ts, TzxReader.ts and the
// Tzx*Block.ts files' readFrom and getDataBlock) and src/common/headless/tapeBlocks.ts, commit
// f0f84414ca (ZX Spectrum 48K plan, T1). The TZX blocks that are not played (the information,
// group, loop and jump blocks) are read past, as there; the readers hand the device the blocks it
// plays, as objects.

namespace Klive.Emulation.Media;

/// <summary>The tape formats.</summary>
public enum TapeFormat
{
    /// <summary>A <c>.tap</c> file: the ROM's blocks, each after its length.</summary>
    Tap,

    /// <summary>A <c>.tzx</c> file.</summary>
    Tzx,
}

/// <summary>A tape file read: the blocks the tape device plays.</summary>
public sealed class TapeFile
{
    private static readonly byte[] _tzxSignature = "ZXTape!"u8.ToArray();

    private TapeFile(TapeFormat format, IReadOnlyList<TapeDataBlock> blocks, string? version)
    {
        Format = format;
        Blocks = blocks;
        Version = version;
    }

    /// <summary>The file's format.</summary>
    public TapeFormat Format { get; }

    /// <summary>The blocks the tape device plays, in order.</summary>
    public IReadOnlyList<TapeDataBlock> Blocks { get; }

    /// <summary>The TZX format's version, <c>major.minor</c>; <see langword="null"/> for a TAP file.</summary>
    public string? Version { get; }

    /// <summary>
    /// Reads a <c>.tzx</c> or <c>.tap</c> file's bytes: TZX first, then TAP. A file that is
    /// neither throws <see cref="TapeFormatException"/> with the TAP reader's reason, the more
    /// useful one for a file that is not a TZX.
    /// </summary>
    public static TapeFile Read(ReadOnlySpan<byte> contents)
    {
        if (TryReadTzx(contents, out var blocks, out var version, out _))
        {
            return new TapeFile(TapeFormat.Tzx, blocks, version);
        }
        return new TapeFile(TapeFormat.Tap, ReadTap(contents), null);
    }

    /// <summary>Reads a <c>.tap</c> file: each block is a 16-bit length and the bytes.</summary>
    public static IReadOnlyList<TapeDataBlock> ReadTap(ReadOnlySpan<byte> contents)
    {
        var reader = new TapeReader(contents);
        var blocks = new List<TapeDataBlock>();
        try
        {
            while (!reader.AtEnd)
            {
                var length = reader.ReadUInt16();
                blocks.Add(new TapeDataBlock { Data = reader.ReadBytes(length) });
            }
        }
        catch (TapeFormatException)
        {
            throw new TapeFormatException(
                $"The file is not a TZX file, and as a TAP file its block {blocks.Count + 1} runs past the end of the file");
        }
        return blocks;
    }

    /// <summary>Reads a <c>.tzx</c> file; <paramref name="error"/> says why it is not one.</summary>
    public static bool TryReadTzx(
        ReadOnlySpan<byte> contents,
        out IReadOnlyList<TapeDataBlock> blocks,
        out string? version,
        out string? error)
    {
        var reader = new TapeReader(contents);
        var result = new List<TapeDataBlock>();
        blocks = result;
        version = null;
        try
        {
            // The header: "ZXTape!", $1A, the major and minor version. The current reader checks the
            // signature's length only; this one checks its bytes too.
            var signature = reader.ReadBytes(7);
            var eot = reader.ReadByte();
            var major = reader.ReadByte();
            var minor = reader.ReadByte();
            if (!signature.AsSpan().SequenceEqual(_tzxSignature) || eot != 0x1a || major != 1)
            {
                throw new TapeFormatException("Invalid TZX header");
            }

            while (!reader.AtEnd)
            {
                var blockType = reader.ReadByte();
                try
                {
                    if (ReadTzxBlock(ref reader, blockType) is { } block)
                    {
                        result.Add(block);
                    }
                }
                catch (TapeFormatException ex) when (!ex.Message.StartsWith("Unknown", StringComparison.Ordinal))
                {
                    throw new TapeFormatException($"Cannot read TZX data block {blockType}. ({ex.Message})");
                }
            }
            version = $"{major}.{minor:00}";
            error = null;
            return true;
        }
        catch (TapeFormatException ex)
        {
            error = ex.Message;
            return false;
        }
    }

    /* One TZX block after its id: the block the device plays, or null for one it does not */
    private static TapeDataBlock? ReadTzxBlock(ref TapeReader reader, byte blockType)
    {
        switch (blockType)
        {
            case 0x10:
                {
                    // Standard speed. The current reader's data block keeps the default pause, not the
                    // block's.
                    reader.ReadUInt16();
                    var length = reader.ReadUInt16();
                    return new TapeDataBlock { Data = reader.ReadBytes(length) };
                }
            case 0x11:
                {
                    // Turbo speed: the pilot tone's length is a count of pulses.
                    var pilot = reader.ReadUInt16();
                    var sync1 = reader.ReadUInt16();
                    var sync2 = reader.ReadUInt16();
                    var zero = reader.ReadUInt16();
                    var one = reader.ReadUInt16();
                    var pilotTone = reader.ReadUInt16();
                    var lastByteUsedBits = reader.ReadByte();
                    var pause = reader.ReadUInt16();
                    var length = reader.ReadUInt24();
                    return new TapeDataBlock
                    {
                        Data = reader.ReadBytes(length),
                        PilotPulseLength = pilot,
                        Sync1PulseLength = sync1,
                        Sync2PulseLength = sync2,
                        ZeroBitPulseLength = zero,
                        OneBitPulseLength = one,
                        PilotPulseCount = pilotTone,
                        LastByteUsedBits = lastByteUsedBits,
                        PauseAfter = pause,
                    };
                }
            case 0x12:
                {
                    // Pure tone: pulses only, no pause.
                    var length = reader.ReadUInt16();
                    var count = reader.ReadUInt16();
                    return new TapeDataBlock { Pulses = [new TapePulses(length, count)], PauseAfter = 0 };
                }
            case 0x13:
                {
                    // Pulse sequence.
                    var count = reader.ReadByte();
                    var pulses = new TapePulses[count];
                    for (var i = 0; i < count; i++)
                    {
                        pulses[i] = new TapePulses(reader.ReadUInt16(), 1);
                    }
                    return new TapeDataBlock { Pulses = pulses, PauseAfter = 0 };
                }
            case 0x14:
                {
                    // Pure data: no pilot, no syncs, no terminating pulse.
                    var zero = reader.ReadUInt16();
                    var one = reader.ReadUInt16();
                    var lastByteUsedBits = reader.ReadByte();
                    var pause = reader.ReadUInt16();
                    var length = reader.ReadUInt24();
                    return new TapeDataBlock
                    {
                        Data = reader.ReadBytes(length),
                        PilotPulseLength = 0,
                        PilotPulseCount = 0,
                        Sync1PulseLength = 0,
                        Sync2PulseLength = 0,
                        ZeroBitPulseLength = zero,
                        OneBitPulseLength = one,
                        EndSyncPulseLength = 0,
                        LastByteUsedBits = lastByteUsedBits,
                        PauseAfter = pause,
                    };
                }
            case 0x15:
                {
                    var tactsPerSample = reader.ReadUInt16();
                    var pause = reader.ReadUInt16();
                    var lastByteUsedBits = reader.ReadByte();
                    var length = reader.ReadUInt24();
                    var data = reader.ReadBytes(length);
                    return new TapeDataBlock { Pulses = DirectRecordingPulses(data, tactsPerSample, lastByteUsedBits), PauseAfter = pause };
                }
            case 0x16 or 0x17:
                // C64 ROM and turbo blocks, deprecated: their length counts its own four bytes here, as
                // in the current reader. (It reads the turbo block's length as a word; the TZX format
                // says a double word, as for the ROM block.)
                reader.Skip(reader.ReadUInt32() - 4);
                return null;
            case 0x18 or 0x19:
                // CSW recording and generalized data: not played, as in the current Klive IDE.
                reader.Skip(reader.ReadUInt32());
                return null;
            case 0x20:
                {
                    // A pause; 0 means "stop the tape", which plays as no pause.
                    var duration = reader.ReadUInt16();
                    return new TapeDataBlock
                    {
                        PauseAfter = duration,
                        PilotPulseLength = 0,
                        Sync1PulseLength = 0,
                        Sync2PulseLength = 0,
                        ZeroBitPulseLength = 0,
                        OneBitPulseLength = 0,
                        EndSyncPulseLength = 0,
                        LastByteUsedBits = 0,
                    };
                }
            case 0x21:
                reader.Skip(reader.ReadByte());
                return null;
            case 0x22 or 0x25 or 0x27:
                return null;
            case 0x23 or 0x24:
                reader.ReadUInt16();
                return null;
            case 0x26:
                reader.Skip(reader.ReadByte() * 2);
                return null;
            case 0x28:
                {
                    reader.ReadUInt16();
                    var selections = reader.ReadByte();
                    for (var i = 0; i < selections; i++)
                    {
                        reader.ReadUInt16();
                        reader.Skip(reader.ReadByte());
                    }
                    return null;
                }
            case 0x2a:
                reader.ReadUInt32();
                return null;
            case 0x2b:
                reader.ReadUInt32();
                reader.ReadByte();
                return null;
            case 0x30:
                reader.Skip(reader.ReadByte());
                return null;
            case 0x31:
                reader.ReadByte();
                reader.Skip(reader.ReadByte());
                return null;
            case 0x32:
                {
                    reader.ReadUInt16();
                    var strings = reader.ReadByte();
                    for (var i = 0; i < strings; i++)
                    {
                        reader.ReadByte();
                        reader.Skip(reader.ReadByte());
                    }
                    return null;
                }
            case 0x33:
                reader.Skip(reader.ReadByte() * 3);
                return null;
            case 0x34:
                reader.Skip(8);
                return null;
            case 0x35:
                reader.Skip(10);
                reader.Skip(reader.ReadUInt32());
                return null;
            case 0x40:
                // A snapshot, deprecated: its type, then a 24-bit length. (The current reader takes the
                // type as the length's low byte.)
                reader.ReadByte();
                reader.Skip(reader.ReadUInt24());
                return null;
            case 0x5a:
                reader.Skip(9);
                return null;
            default:
                throw new TapeFormatException($"Unknown TZX block type: {blockType}");
        }
    }

    /*
     * A direct recording's samples (one a bit, the most significant first) as pulses: each run of
     * equal samples is one pulse. A player makes an edge at every pulse's end, so the block's levels
     * are kept relative: if the level before it differs from its first sample, the whole block plays
     * inverted, which a loader timing edges does not see.
     */
    private static TapePulses[] DirectRecordingPulses(byte[] data, int tactsPerSample, int lastByteUsedBits)
    {
        var pulses = new List<TapePulses>();
        var level = -1;
        var run = 0;
        for (var i = 0; i < data.Length; i++)
        {
            var bits = i == data.Length - 1 && lastByteUsedBits > 0 ? lastByteUsedBits : 8;
            for (var b = 0; b < bits; b++)
            {
                var sample = (data[i] >> (7 - b)) & 1;
                if (sample != level && run > 0)
                {
                    pulses.Add(new TapePulses(run * tactsPerSample, 1));
                    run = 0;
                }
                level = sample;
                run++;
            }
        }
        if (run > 0)
        {
            pulses.Add(new TapePulses(run * tactsPerSample, 1));
        }
        return [.. pulses];
    }
}
