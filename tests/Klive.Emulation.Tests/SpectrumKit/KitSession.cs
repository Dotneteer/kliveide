// Ported from the current Klive IDE's test/spectrum-kit/kit.ts and the parts of
// test/harness/sp48/session.ts the kit uses, commit f0f84414ca (ZX Spectrum 48K plan, Q3).

using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Media;
using Klive.Emulation.Spectrum;

namespace Klive.Emulation.Tests.SpectrumKit;

/// <summary>
/// A ZX Spectrum 48K running a program of the accuracy kit (<c>SpectrumTests/</c>): loaded from its
/// tape as a user loads it, then run frame by frame, with its screen read as text and as a picture.
/// </summary>
internal sealed class KitSession
{
    /* The ROM's main loop, where BASIC waits for a line (SP48_MAIN_ENTRY) */
    private const ushort MainEntry = 0x12ac;

    /* The ROM's character set, codes 32-127 */
    private const int RomCharset = 0x3d00;

    /// <summary>A 48K with the ULA's options; the snow effect is on by default, as in the current kit.</summary>
    public KitSession(bool lateTiming = false, bool snow = true, byte[]? rom = null)
    {
        Machine = rom is null ? new ZxSpectrum48Machine() : new ZxSpectrum48Machine(rom);
        Machine.LateTiming = lateTiming;
        Machine.SnowEffect = snow;
        Machine.HardReset();
    }

    /// <summary>The kit's folder in the repository.</summary>
    public static string KitFolder { get; } = Path.Combine(RepositoryRoot(), "tests", "Klive.Emulation.Tests", "SpectrumTests");

    /// <summary>Where the runs' pictures go, for a check by eye: <c>.local/spectrum-kit/</c>.</summary>
    public static string OutputFolder { get; } = Path.Combine(RepositoryRoot(), ".local", "spectrum-kit");

    public ZxSpectrum48Machine Machine { get; }

    /// <summary>The frames run since the session started.</summary>
    public int Frames { get; private set; }

    /// <summary>Runs <paramref name="count"/> whole frames.</summary>
    public KitSession RunFrames(int count = 1)
    {
        for (var i = 0; i < count; i++)
        {
            var start = Machine.Frames;
            while (Machine.Frames == start)
            {
                Machine.ExecuteFrame();
            }
            Frames++;
        }
        return this;
    }

    /// <summary>Runs until the ROM waits for a BASIC line.</summary>
    public KitSession BootToBasic(int maxFrames = 400)
    {
        var limit = Machine.Frames + maxFrames;
        while (Machine.Cpu.PC != MainEntry)
        {
            Machine.ExecuteInstruction();
            if (Machine.Frames > limit)
            {
                throw new InvalidOperationException("The ROM did not reach its main loop.");
            }
        }
        Frames = (int)Machine.Frames;
        return this;
    }

    /// <summary>
    /// Loads a kit tape as a user does: boots to BASIC, puts the tape in the deck, and types
    /// <c>LOAD ""</c> and ENTER; run frames afterwards for the program to load and start.
    /// <paramref name="slow"/>: at the real tape speed, for a program with its own loader.
    /// </summary>
    public KitSession LoadTape(string file, bool slow = false)
    {
        var tape = TapeFile.Read(File.ReadAllBytes(Path.Combine(KitFolder, file)));
        if (Frames == 0)
        {
            BootToBasic();
        }
        Machine.FastLoad = !slow;
        Machine.InsertTape(tape.Blocks);
        // In K mode J is LOAD; Symbol Shift and P is the quote.
        return TypeKeys(
            [[SpectrumKey.J], [SpectrumKey.SShift, SpectrumKey.P], [SpectrumKey.SShift, SpectrumKey.P], [SpectrumKey.Enter]],
            hold: 5,
            gap: 10);
    }

    /// <summary>Presses each chord for <paramref name="hold"/> frames, then frees it for <paramref name="gap"/>.</summary>
    public KitSession TypeKeys(SpectrumKey[][] chords, int hold = 3, int gap = 3)
    {
        foreach (var chord in chords)
        {
            foreach (var key in chord)
            {
                Machine.SetKeyStatus((int)key, true);
            }
            RunFrames(hold);
            foreach (var key in chord)
            {
                Machine.SetKeyStatus((int)key, false);
            }
            RunFrames(gap);
        }
        return this;
    }

    /// <summary>Presses a chord: held 5 frames, then 10 frames free.</summary>
    public KitSession Press(params SpectrumKey[] keys) => TypeKeys([keys], hold: 5, gap: 10);

    /// <summary>
    /// The character in a screen cell (row 0-23, column 0-31), found by comparing the cell's eight
    /// pixel rows with the ROM's character set (codes 32-127), INVERSE or not; <see langword="null"/>
    /// for a cell that matches none.
    /// </summary>
    public char? ScreenChar(int row, int col)
    {
        Span<byte> cell = stackalloc byte[8];
        for (var line = 0; line < 8; line++)
        {
            var address = 0x4000 | ((row & 0x18) << 8) | (line << 8) | ((row & 0x07) << 5) | col;
            cell[line] = Machine.ReadMemory(address);
        }
        for (var code = 32; code < 128; code++)
        {
            var glyphs = RomCharset + ((code - 32) * 8);
            var same = true;
            var inverse = true;
            for (var line = 0; line < 8; line++)
            {
                var glyph = Machine.ReadMemory(glyphs + line);
                same &= cell[line] == glyph;
                inverse &= cell[line] == (byte)~glyph;
            }
            if (same || inverse)
            {
                return (char)code;
            }
        }
        return null;
    }

    /// <summary>A screen row as text, <c>?</c> for a cell no character matches, trailing spaces removed.</summary>
    public string ScreenLine(int row)
    {
        var text = new StringBuilder(32);
        for (var col = 0; col < 32; col++)
        {
            text.Append(ScreenChar(row, col) ?? '?');
        }
        return text.ToString().TrimEnd();
    }

    /// <summary>The screen's text, one line a row.</summary>
    public string ScreenText() => string.Join('\n', Enumerable.Range(0, 24).Select(ScreenLine));

    /// <summary>A pixel of the picture as the emulator shows it, as 0xRRGGBB; row 0 is the first visible line.</summary>
    public int PictureRgb(int row, int col)
    {
        var word = Machine.PixelBuffer[Machine.PixelBufferStartOffset + (row * Machine.ScreenWidth) + col];
        // The machine's words are R, G, B, A in memory: 0xAABBGGRR.
        return (int)(((word & 0xff) << 16) | (word & 0xff00) | ((word >> 16) & 0xff));
    }

    /// <summary>A hash of the whole picture.</summary>
    public string ScreenHash()
    {
        var pixels = Machine.PixelBuffer.Slice(Machine.PixelBufferStartOffset, Machine.ScreenWidth * Machine.ScreenHeight);
        return Convert.ToHexString(SHA256.HashData(System.Runtime.InteropServices.MemoryMarshal.AsBytes(pixels)));
    }

    /// <summary>
    /// Pages through a program that shows one result screen after another and waits for a key:
    /// runs <paramref name="frames"/> frames, keeps the text, presses SPACE, until
    /// <paramref name="done"/> matches the text or <paramref name="maxPages"/> pass.
    /// </summary>
    public List<string> PageThrough(Func<string, bool> done, int frames = 300, int maxPages = 120, Action<string>? onPage = null)
    {
        var pages = new List<string>();
        for (var page = 0; page < maxPages; page++)
        {
            RunFrames(frames);
            var text = ScreenText();
            pages.Add(text);
            onPage?.Invoke(text);
            if (done(text))
            {
                break;
            }
            Press(SpectrumKey.Space);
        }
        return pages;
    }

    /// <summary>Writes the picture and its text to <c>.local/spectrum-kit/&lt;name&gt;.png</c> and <c>.txt</c>.</summary>
    public void SavePicture(string name)
    {
        Directory.CreateDirectory(OutputFolder);
        var width = Machine.ScreenWidth;
        var height = Machine.ScreenHeight;
        var rgb = new byte[width * height * 3];
        for (var y = 0; y < height; y++)
        {
            for (var x = 0; x < width; x++)
            {
                var pixel = PictureRgb(y, x);
                var i = ((y * width) + x) * 3;
                rgb[i] = (byte)(pixel >> 16);
                rgb[i + 1] = (byte)(pixel >> 8);
                rgb[i + 2] = (byte)pixel;
            }
        }
        File.WriteAllBytes(Path.Combine(OutputFolder, $"{name}.png"), Png(width, height, rgb));
        File.WriteAllText(Path.Combine(OutputFolder, $"{name}.txt"), ScreenText());
    }

    /* An RGB picture as a PNG: one IDAT, no filter */
    private static byte[] Png(int width, int height, byte[] rgb)
    {
        using var raw = new MemoryStream();
        using (var zlib = new ZLibStream(raw, CompressionLevel.Optimal, leaveOpen: true))
        {
            for (var y = 0; y < height; y++)
            {
                zlib.WriteByte(0);
                zlib.Write(rgb, y * width * 3, width * 3);
            }
        }
        using var png = new MemoryStream();
        png.Write([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
        var header = new byte[13];
        WriteBigEndian(header, 0, width);
        WriteBigEndian(header, 4, height);
        header[8] = 8;
        header[9] = 2;
        Chunk(png, "IHDR", header);
        Chunk(png, "IDAT", raw.ToArray());
        Chunk(png, "IEND", []);
        return png.ToArray();
    }

    private static void Chunk(Stream png, string type, byte[] data)
    {
        var bytes = new byte[12 + data.Length];
        WriteBigEndian(bytes, 0, data.Length);
        Encoding.ASCII.GetBytes(type, 0, 4, bytes, 4);
        data.CopyTo(bytes, 8);
        WriteBigEndian(bytes, 8 + data.Length, (int)Crc32(bytes.AsSpan(4, 4 + data.Length)));
        png.Write(bytes);
    }

    private static uint Crc32(ReadOnlySpan<byte> bytes)
    {
        var crc = 0xffffffffu;
        foreach (var b in bytes)
        {
            crc ^= b;
            for (var k = 0; k < 8; k++)
            {
                crc = (crc & 1) != 0 ? 0xedb88320u ^ (crc >> 1) : crc >> 1;
            }
        }
        return ~crc;
    }

    private static void WriteBigEndian(byte[] bytes, int offset, int value)
    {
        bytes[offset] = (byte)(value >> 24);
        bytes[offset + 1] = (byte)(value >> 16);
        bytes[offset + 2] = (byte)(value >> 8);
        bytes[offset + 3] = (byte)value;
    }

    private static string RepositoryRoot()
    {
        for (var folder = new DirectoryInfo(AppContext.BaseDirectory); folder is not null; folder = folder.Parent)
        {
            if (File.Exists(Path.Combine(folder.FullName, "Klive.slnx")))
            {
                return folder.FullName;
            }
        }
        throw new InvalidOperationException("The repository's root is not above the test assembly.");
    }
}
