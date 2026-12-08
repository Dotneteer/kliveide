namespace Klive.Emulation.Media;

/// <summary>A tape file the readers cannot read; the message says why.</summary>
public sealed class TapeFormatException(string message) : Exception(message);

/*
 * The little-endian reads the TAP and TZX readers share: the current Klive IDE's
 * src/common/utils/BinaryReader.ts, which throws when a read runs past the end.
 */
internal ref struct TapeReader(ReadOnlySpan<byte> bytes)
{
    private readonly ReadOnlySpan<byte> _bytes = bytes;

    public int Position { get; private set; }

    public readonly int Length => _bytes.Length;

    public readonly bool AtEnd => Position == _bytes.Length;

    public void Seek(int position)
    {
        if (position < 0 || position > _bytes.Length)
        {
            throw new TapeFormatException("Stream position is over the end of the stream");
        }
        Position = position;
    }

    public byte ReadByte()
    {
        if (Position >= _bytes.Length)
        {
            throw new TapeFormatException("Reading past the end of the stream");
        }
        return _bytes[Position++];
    }

    public int ReadUInt16() => ReadByte() | (ReadByte() << 8);

    public int ReadUInt24() => ReadByte() | (ReadByte() << 8) | (ReadByte() << 16);

    public long ReadUInt32() => ReadByte() | ((long)ReadByte() << 8) | ((long)ReadByte() << 16) | ((long)ReadByte() << 24);

    public byte[] ReadBytes(long count)
    {
        if (count < 0 || count > _bytes.Length - Position)
        {
            throw new TapeFormatException("Reading past the end of the stream");
        }
        var result = _bytes.Slice(Position, (int)count).ToArray();
        Position += (int)count;
        return result;
    }

    public void Skip(long count)
    {
        if (count < 0 || count > _bytes.Length - Position)
        {
            throw new TapeFormatException("Reading past the end of the stream");
        }
        Position += (int)count;
    }
}
