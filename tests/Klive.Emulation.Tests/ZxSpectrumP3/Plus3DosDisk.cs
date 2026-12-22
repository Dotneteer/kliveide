using System.Text;
using Klive.Emulation.Media;

namespace Klive.Emulation.Tests.ZxSpectrumP3;

/// <summary>
/// Makes a disk with files on it for the +3 to read: the +3's own format, 40 tracks of nine 512-byte
/// sectors, with one reserved track, 1K blocks and a directory of two (ZX Spectrum +2A/+3 plan, Q4).
/// </summary>
internal sealed class Plus3DosDisk
{
    private const int TrackSize = 9 * 512;
    private const int BlockSize = 1024;
    private const int RecordSize = 128;
    private const int BlocksPerEntry = 16;

    /* The disk from track 1 on: the directory in blocks 0 and 1, then the files */
    private readonly byte[] _blocks = [.. Enumerable.Repeat((byte)0xe5, 39 * TrackSize)];
    private int _nextBlock = 2;
    private int _nextEntry;

    /// <summary>A BASIC program; <paramref name="line"/> is where it starts itself.</summary>
    public Plus3DosDisk AddProgram(string name, byte[] program, int line) => Add(name, 0, program, line, program.Length);

    /// <summary>A code file.</summary>
    public Plus3DosDisk AddCode(string name, byte[] code, int address) => Add(name, 3, code, address, 0x8000);

    /// <summary>A BASIC line: its number and length, the tokens, and ENTER.</summary>
    public static byte[] Line(int number, params byte[] tokens) =>
        [(byte)(number >> 8), (byte)number, (byte)(tokens.Length + 1), (byte)((tokens.Length + 1) >> 8), .. tokens, 0x0d];

    /// <summary>The disk as a DSK file.</summary>
    public byte[] ToDsk() =>
        DskFile.Write(DiskBuilder.Build(40, 1, (cylinder, _) =>
        {
            var sectors = DiskBuilder.Run(1, 9);
            if (cylinder > 0)
            {
                for (var i = 0; i < sectors.Length; i++)
                {
                    var start = ((cylinder - 1) * TrackSize) + (i * 512);
                    sectors[i] = sectors[i] with { Data = _blocks[start..(start + 512)] };
                }
            }
            return new TrackSpec(sectors);
        }));

    private Plus3DosDisk Add(string name, byte type, byte[] data, int parameter1, int parameter2)
    {
        byte[] file = [.. Header(type, data.Length, parameter1, parameter2), .. data];
        var firstBlock = _nextBlock;
        file.CopyTo(_blocks, firstBlock * BlockSize);
        var blockCount = (file.Length + BlockSize - 1) / BlockSize;
        _nextBlock += blockCount;

        // An entry holds 16 blocks: a longer file has more entries, numbered.
        for (var extent = 0; extent * BlocksPerEntry < blockCount; extent++)
        {
            var entry = _blocks.AsSpan(_nextEntry++ * 32, 32);
            entry.Clear();
            Encoding.ASCII.GetBytes(name.ToUpperInvariant().PadRight(11), entry[1..12]);
            entry[12] = (byte)extent;
            var extentBytes = Math.Min(file.Length - (extent * BlocksPerEntry * BlockSize), BlocksPerEntry * BlockSize);
            entry[15] = (byte)((extentBytes + RecordSize - 1) / RecordSize);
            for (var i = 0; i * BlockSize < extentBytes; i++)
            {
                entry[16 + i] = (byte)(firstBlock + (extent * BlocksPerEntry) + i);
            }
        }
        return this;
    }

    /* +3DOS's 128-byte header, with BASIC's own in it: the type, the length and two parameters */
    private static byte[] Header(byte type, int length, int parameter1, int parameter2)
    {
        var header = new byte[128];
        "PLUS3DOS\u001a\u0001\0"u8.CopyTo(header);
        BitConverter.TryWriteBytes(header.AsSpan(11), length + header.Length);
        header[15] = type;
        BitConverter.TryWriteBytes(header.AsSpan(16), (ushort)length);
        BitConverter.TryWriteBytes(header.AsSpan(18), (ushort)parameter1);
        BitConverter.TryWriteBytes(header.AsSpan(20), (ushort)parameter2);
        header[127] = (byte)header.Sum(b => b);
        return header;
    }
}
