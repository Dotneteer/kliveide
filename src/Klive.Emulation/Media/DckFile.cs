// Ported from the current Klive IDE's src/common/timex/dckFile.ts, commit 9189b86a72 (ZX Spectrum clones
// plan, step 7).

namespace Klive.Emulation.Media;

/// <summary>What an 8K chunk of a cartridge's bank is: its byte in the file's header.</summary>
[Flags]
public enum DckChunk
{
    /// <summary>Nothing is there.</summary>
    Empty = 0,

    /// <summary>The chunk is RAM; without it, ROM.</summary>
    Ram = 1,

    /// <summary>The file has the chunk's contents. RAM without them starts cleared.</summary>
    Image = 2,
}

/// <summary>One bank of a cartridge file.</summary>
public sealed class DckBank
{
    internal DckBank(byte bank, DckChunk[] chunkTypes, byte[]?[] chunks)
    {
        Bank = bank;
        ChunkTypes = chunkTypes;
        Chunks = chunks;
    }

    /// <summary>Which bank it is: <see cref="DckFile.DockBank"/>, <see cref="DckFile.ExromBank"/> or <see cref="DckFile.HomeBank"/>; others are reserved.</summary>
    public byte Bank { get; }

    /// <summary>The types of the bank's eight chunks, from $0000 up.</summary>
    public IReadOnlyList<DckChunk> ChunkTypes { get; }

    /// <summary>The 8K contents of each chunk, or null for a chunk the file has none for.</summary>
    public IReadOnlyList<byte[]?> Chunks { get; }
}

/// <summary>A cartridge file that cannot be read; the message says why.</summary>
public sealed class DckFormatException(string message) : Exception(message);

/// <summary>
/// Reads <c>.dck</c> files, the cartridges of the Timex 2068s: one bank after another, each a byte
/// with the bank's number, a byte for the type of each of its eight 8K chunks, and the contents of those that
/// have <see cref="DckChunk.Image"/>.
/// </summary>
public static class DckFile
{
    /// <summary>The bank of the cartridge port, the DOCK.</summary>
    public const byte DockBank = 0;

    /// <summary>The bank of the machine's EXROM.</summary>
    public const byte ExromBank = 254;

    /// <summary>The machine's own memory.</summary>
    public const byte HomeBank = 255;

    private const int ChunkCount = 8;
    private const int ChunkSize = 0x2000;
    private const int HeaderSize = 1 + ChunkCount;

    /// <summary>
    /// Reads a file's banks. A file with none, or one that ends early, is a <see cref="DckFormatException"/>.
    /// </summary>
    public static IReadOnlyList<DckBank> Read(ReadOnlySpan<byte> contents)
    {
        var banks = new List<DckBank>();
        while (!contents.IsEmpty)
        {
            if (contents.Length < HeaderSize)
            {
                throw new DckFormatException($"The cartridge file ends in the header of its bank {banks.Count + 1}.");
            }
            var types = new DckChunk[ChunkCount];
            var chunks = new byte[]?[ChunkCount];
            var bank = contents[0];
            for (var chunk = 0; chunk < ChunkCount; chunk++)
            {
                types[chunk] = (DckChunk)contents[1 + chunk] & (DckChunk.Ram | DckChunk.Image);
            }
            contents = contents[HeaderSize..];
            for (var chunk = 0; chunk < ChunkCount; chunk++)
            {
                if ((types[chunk] & DckChunk.Image) == 0)
                {
                    continue;
                }
                if (contents.Length < ChunkSize)
                {
                    throw new DckFormatException($"The cartridge file ends in chunk {chunk} of its bank {banks.Count + 1}.");
                }
                chunks[chunk] = contents[..ChunkSize].ToArray();
                contents = contents[ChunkSize..];
            }
            banks.Add(new DckBank(bank, types, chunks));
        }
        return banks.Count != 0 ? banks : throw new DckFormatException("The cartridge file is empty.");
    }
}
