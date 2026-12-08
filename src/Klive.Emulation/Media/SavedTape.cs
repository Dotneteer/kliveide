// Ported from the current Klive IDE's src/emu/machines/tape/savedTapeTzx.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, T3).

using System.Text;

namespace Klive.Emulation.Media;

/// <summary>What a SAVE wrote: a <c>.tzx</c> file and its name.</summary>
public static class SavedTape
{
    /// <summary>
    /// The blocks a SAVE captured, as a TZX file named after the first Spectrum header among them
    /// (<c>export</c> when there is none), each a standard-speed block with a one-second pause.
    /// </summary>
    public static (string Name, byte[] Contents) ToTzx(IEnumerable<byte[]> blocks)
    {
        ArgumentNullException.ThrowIfNull(blocks);
        using var stream = new MemoryStream();
        stream.Write("ZXTape!"u8);
        stream.WriteByte(0x1a);
        stream.WriteByte(1);
        stream.WriteByte(20);
        var savedName = "export";
        foreach (var data in blocks)
        {
            if (data.Length == 0x13 && data[0] == 0x00)
            {
                savedName = HeaderName(data) ?? savedName;
            }
            stream.WriteByte(0x10);
            WriteWord(stream, 1000);
            WriteWord(stream, data.Length);
            stream.Write(data);
        }
        return ($"{savedName}.tzx", stream.ToArray());
    }

    /* The file name in a Spectrum tape header (bytes 2-11), printable characters only */
    private static string? HeaderName(byte[] data)
    {
        var name = new StringBuilder();
        for (var i = 2; i < 12; i++)
        {
            if (data[i] is >= 32 and <= 126)
            {
                name.Append((char)data[i]);
            }
        }
        var trimmed = name.ToString().Trim();
        return trimmed.Length > 0 ? trimmed : null;
    }

    private static void WriteWord(Stream stream, int value)
    {
        stream.WriteByte((byte)value);
        stream.WriteByte((byte)(value >> 8));
    }
}
