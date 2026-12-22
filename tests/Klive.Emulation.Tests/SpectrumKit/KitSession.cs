// Ported from the current Klive IDE's test/spectrum-kit/kit.ts and the parts of
// test/harness/sp48/session.ts and test/harness/sp128/session.ts the kit uses, commit f0f84414ca
// (ZX Spectrum 48K plan, Q3; ZX Spectrum 128K plan, Q3).

using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using Klive.Emulation.Machines.ZxSpectrum128;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Machines.ZxSpectrumP3;
using Klive.Emulation.Media;
using Klive.Emulation.Spectrum;
using Klive.Emulation.Tests.ZxSpectrum128;

namespace Klive.Emulation.Tests.SpectrumKit;

/// <summary>
/// A ZX Spectrum 48K, 128K or +2A/+3 running a program of the accuracy kit (<c>SpectrumTests/</c>): loaded
/// from its tape as a user loads it, then run frame by frame, with its screen read as text and as a
/// picture.
/// </summary>
internal sealed class KitSession
{
    /* The 48K ROM's main loop, where BASIC waits for a line (SP48_MAIN_ENTRY) */
    private const ushort MainEntry = 0x12ac;

    /* The 128K's start-up menu waits for a key here, in ROM 0 (SP128_MAIN_WAITING_LOOP) */
    private const ushort MenuWaitingLoop = 0x2653;

    /* The 48 BASIC ROM's character set, codes 32-127 */
    private const int RomCharset = 0x3d00;

    private readonly IMachine _machine;

    /// <summary>A 48K with the ULA's options; the snow effect is on by default, as in the current kit.</summary>
    public KitSession(bool lateTiming = false, bool snow = true, byte[]? rom = null)
    {
        var machine = rom is null ? new ZxSpectrum48Machine() : new ZxSpectrum48Machine(rom);
        machine.LateTiming = lateTiming;
        machine.SnowEffect = snow;
        machine.HardReset();
        (Machine, _machine) = (machine, machine);
    }

    private KitSession(ZxSpectrum128Machine machine) => (Machine, _machine) = (machine, machine);

    private KitSession(ZxSpectrumP3Machine machine) => (Machine, _machine) = (machine, machine);

    /// <summary>A 128K with the ULA's options, as the current kit's <c>kitMachine({ model: "128k" })</c>.</summary>
    public static KitSession Sp128(bool lateTiming = false, bool snow = true)
    {
        var machine = new ZxSpectrum128Machine { LateTiming = lateTiming, SnowEffect = snow };
        machine.HardReset();
        return new KitSession(machine);
    }

    /// <summary>A +2A/+3 model at power-on (ZX Spectrum +2A/+3 plan, Q1).</summary>
    public static KitSession P3(ZxSpectrumP3Model model) => new(new ZxSpectrumP3Machine(model));

    /// <summary>The kit's folder in the repository.</summary>
    public static string KitFolder { get; } = Path.Combine(RepositoryRoot(), "tests", "Klive.Emulation.Tests", "SpectrumTests");

    /// <summary>Where the runs' pictures go, for a check by eye: <c>.local/spectrum-kit/</c>.</summary>
    public static string OutputFolder { get; } = Path.Combine(RepositoryRoot(), ".local", "spectrum-kit");

    /// <summary>The machine: the 48K, the 128K or the +2A/+3.</summary>
    public ZxSpectrumCore Machine { get; }

    /// <summary>The 48K, for what only it has.</summary>
    public ZxSpectrum48Machine Spectrum48 => (ZxSpectrum48Machine)Machine;

    /// <summary>The 128K, for what only it has.</summary>
    public ZxSpectrum128Machine Spectrum128 => (ZxSpectrum128Machine)Machine;

    /// <summary>The +2A/+3, for what only it has.</summary>
    public ZxSpectrumP3Machine SpectrumP3 => (ZxSpectrumP3Machine)Machine;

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
                _machine.ExecuteFrame();
            }
            Frames++;
        }
        return this;
    }

    /// <summary>Runs until the 48K's ROM waits for a BASIC line.</summary>
    public KitSession BootToBasic(int maxFrames = 400) => RunUntil(() => Machine.Cpu.PC == MainEntry, maxFrames);

    /// <summary>Loads a 128K <c>.szx</c> snapshot of the kit (<see cref="SzxReader"/>).</summary>
    public KitSession LoadSnapshot(string file)
    {
        SzxReader.Load(Spectrum128, File.ReadAllBytes(Path.Combine(KitFolder, file)));
        Frames = 0;
        return this;
    }

    /// <summary>
    /// Runs a +2A/+3 until its start-up menu waits for a key: p3RomSets.ts's <c>mainWaitingLoop</c>,
    /// in ROM 0.
    /// </summary>
    public KitSession BootToMenuP3()
    {
        var menu = SpectrumP3.Model.RomSet is ZxSpectrumP3RomSet.Plus3E or ZxSpectrumP3RomSet.Amstrad40 ? 0x0706 : 0x070b;
        return RunUntil(() => SpectrumP3.Cpu.PC == menu && SpectrumP3.SelectedRom == 0, 600);
    }

    /* Runs instruction by instruction until the condition holds */
    private KitSession RunUntil(Func<bool> condition, int maxFrames)
    {
        var limit = Machine.Frames + maxFrames;
        while (!condition())
        {
            Machine.ExecuteInstruction();
            if (Machine.Frames > limit)
            {
                throw new InvalidOperationException("The machine did not reach the point it was run to.");
            }
        }
        Frames = (int)Machine.Frames;
        return this;
    }

    /// <summary>
    /// Loads a kit tape as a user does: on the 48K, boots to BASIC, puts the tape in the deck, and
    /// types <c>LOAD ""</c> and ENTER; on the 128K and the +2A/+3, as the current IDE's tape-load
    /// flow, runs from a hard reset to the start-up menu, puts the tape in, and presses ENTER on
    /// Tape Loader (Loader on the +2A/+3). Run
    /// frames afterwards for the program to load and start. <paramref name="slow"/>: at the real
    /// tape speed, for a program with its own loader.
    /// </summary>
    public KitSession LoadTape(string file, bool slow = false)
    {
        var tape = TapeFile.Read(File.ReadAllBytes(Path.Combine(KitFolder, file)));
        if (Machine is ZxSpectrum128Machine sp128)
        {
            // The 128K's reset takes the tape out: it goes in at the menu.
            sp128.HardReset();
            Frames = 0;
            RunUntil(() => sp128.Cpu.PC == MenuWaitingLoop && sp128.SelectedRom == 0, 400);
            Machine.FastLoad = !slow;
            Machine.InsertTape(tape.Blocks);
            return TypeKeys([[SpectrumKey.Enter]], hold: 5, gap: 0);
        }
        if (Machine is ZxSpectrumP3Machine p3)
        {
            p3.HardReset();
            Frames = 0;
            BootToMenuP3();
            Machine.FastLoad = !slow;
            Machine.InsertTape(tape.Blocks);
            return TypeKeys([[SpectrumKey.Enter]], hold: 5, gap: 0);
        }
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
                _machine.SetKeyStatus((int)key, true);
            }
            RunFrames(hold);
            foreach (var key in chord)
            {
                _machine.SetKeyStatus((int)key, false);
            }
            RunFrames(gap);
        }
        return this;
    }

    /// <summary>Reads the memory as the CPU sees it now, with no side effect.</summary>
    public byte Peek(int address) => _machine.ReadMemory(address);

    /// <summary>Presses a chord: held 5 frames, then 10 frames free.</summary>
    public KitSession Press(params SpectrumKey[] keys) => TypeKeys([keys], hold: 5, gap: 10);

    /// <summary>Types lower-case letters, digits, spaces, quotes, colons and commas, as +3 BASIC takes them, a key at a time.</summary>
    public KitSession TypeText(string text)
    {
        foreach (var c in text)
        {
            Press(c switch
            {
                ' ' => [SpectrumKey.Space],
                '"' => [SpectrumKey.SShift, SpectrumKey.P],
                ':' => [SpectrumKey.SShift, SpectrumKey.Z],
                ',' => [SpectrumKey.SShift, SpectrumKey.N],
                >= '0' and <= '9' => [Enum.Parse<SpectrumKey>($"N{c}")],
                _ => [Enum.Parse<SpectrumKey>(char.ToUpperInvariant(c).ToString())],
            });
        }
        return this;
    }

    /// <summary>
    /// The character in a screen cell (row 0-23, column 0-31), found by comparing the cell's eight
    /// pixel rows with the 48 BASIC ROM's character set (codes 32-127), INVERSE or not;
    /// <see langword="null"/> for a cell that matches none. The 128K's and the
    /// +2A/+3's screen is the bank it shows.
    /// </summary>
    public char? ScreenChar(int row, int col)
    {
        Span<byte> cell = stackalloc byte[8];
        for (var line = 0; line < 8; line++)
        {
            var offset = ((row & 0x18) << 8) | (line << 8) | ((row & 0x07) << 5) | col;
            cell[line] = Machine switch
            {
                ZxSpectrum128Machine sp128 => sp128.ReadRamBank(sp128.ScreenBank, offset),
                ZxSpectrumP3Machine p3 => p3.ReadRamBank(p3.ScreenBank, offset),
                _ => _machine.ReadMemory(0x4000 | offset),
            };
        }
        for (var code = 32; code < 128; code++)
        {
            var glyphs = RomCharset + ((code - 32) * 8);
            var same = true;
            var inverse = true;
            for (var line = 0; line < 8; line++)
            {
                var glyph = Machine switch
                {
                    ZxSpectrum128Machine sp128 => sp128.ReadRomBank(1, glyphs + line),
                    ZxSpectrumP3Machine p3 => p3.ReadRomBank(3, glyphs + line),
                    _ => _machine.ReadMemory(glyphs + line),
                };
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
    /// <paramref name="done"/> matches the text or <paramref name="maxPages"/> pass. With a
    /// <paramref name="prompt"/>, SPACE is pressed for a single frame, and only while the text
    /// asks for a key: a key held through a test can change its result.
    /// </summary>
    public List<string> PageThrough(Func<string, bool> done, int frames = 300, int maxPages = 120, Action<string>? onPage = null, Func<string, bool>? prompt = null)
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
            if (prompt is null)
            {
                Press(SpectrumKey.Space);
            }
            else if (prompt(text))
            {
                TypeKeys([[SpectrumKey.Space]], hold: 1, gap: 10);
            }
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
