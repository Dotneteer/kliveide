// The current Klive IDE's test/harness/zx81/session.ts: one real ZX80 or ZX81 driven as a person would.

using System.Runtime.InteropServices;
using System.Security.Cryptography;
using Klive.Emulation.Machines.Zx8081;
using Klive.Emulation.Media;
using Xunit;

namespace Klive.Emulation.Tests.Zx8081;

/// <summary>Runs a ZX80 or ZX81: boots it, types, loads programs, and reads its screen and picture.</summary>
internal sealed class Zx8081Session
{
    public const int Shift = 0;
    public const int NewLine = 30;
    public const int Space = 35;

    /* The keys' characters, line by line, from bit 0 */
    private const string Keys = "\0ZXCVASDFGQWERT1234509876POIUY\nLKJH .MNB";

    /* The symbols on SHIFT and a key: on the 8K ROM, and on the ZX80's own */
    private const string Zx81Symbols = "$U(I)O\"P-J+K=L:Z;X?C/V*B<N>M,.";
    private const string Zx80Symbols = "$U(I)O*P\"Y-J+K=L:Z;X?C/V<N>M,.";

    public Zx8081Session(Zx8081Model? model = null)
    {
        Machine = new Zx8081Machine(model);
    }

    public Zx8081Machine Machine { get; }

    private bool HasZx81Rom => Machine.Model.HasZx81Rom;

    /// <summary>A program of the tests' folder.</summary>
    public static ZxProgramFile Program(string name) => ZxProgramFile.Read(ProgramBytes(name), name);

    public static byte[] ProgramBytes(string name) =>
        File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Zx8081", "Programs", name));

    public Zx8081Session Run(int frames)
    {
        for (var i = 0; i < frames; i++)
        {
            Machine.ExecuteFrame();
        }
        return this;
    }

    public Zx8081Session RunUntil(Func<bool> condition, int maxFrames, string what)
    {
        // A condition is asked once a frame: it may be one that is true once.
        for (var i = 0; !condition(); i++)
        {
            Assert.True(i < maxFrames, $"{what} did not happen in {maxFrames} frames (PC ${Machine.ProgramCounter:X4})");
            Machine.ExecuteFrame();
        }
        return this;
    }

    /// <summary>Runs instructions until the PC is at an address.</summary>
    public Zx8081Session RunTo(int address, int maxInstructions = 5_000_000)
    {
        for (var i = 0; i < maxInstructions; i++)
        {
            Machine.ExecuteInstruction();
            if (Machine.ProgramCounter == address)
            {
                return this;
            }
        }
        Assert.Fail($"The PC never reached ${address:X4}");
        return this;
    }

    /// <summary>Runs until the display file shows the K cursor, and 5 frames more.</summary>
    public Zx8081Session Boot() => RunUntil(HasKCursor, 400, "The K cursor").Run(5);

    public bool HasKCursor()
    {
        var display = PeekWord(0x400c);
        return display >= 0x4000
            && Enumerable.Range(display, (24 * 33) + 1).Any(a => a < 0x10000 && Machine.ReadMemory(a) == 0xb0);
    }

    /// <summary>Types text: each key is 4 frames down and 6 up, as the ROM's debounce needs.</summary>
    public Zx8081Session Type(string text)
    {
        var symbols = HasZx81Rom ? Zx81Symbols : Zx80Symbols;
        foreach (var c in text)
        {
            var symbol = symbols.IndexOf(c);
            if (symbol >= 0 && symbol % 2 == 0)
            {
                Chord(Shift, Keys.IndexOf(symbols[symbol + 1]));
            }
            else
            {
                var key = Keys.IndexOf(c);
                Assert.True(key > 0, $"The keyboard has no '{c}'");
                Chord(key);
            }
        }
        return this;
    }

    public Zx8081Session Chord(params int[] keys)
    {
        foreach (var key in keys)
        {
            Machine.SetKeyStatus(key, true);
        }
        Run(4);
        foreach (var key in keys)
        {
            Machine.SetKeyStatus(key, false);
        }
        return Run(6);
    }

    /// <summary>Puts a program in the deck and types the ROM's LOAD.</summary>
    public Zx8081Session Load(ZxProgramFile program, bool fastLoad = true)
    {
        Machine.FastLoad = fastLoad;
        Machine.InsertTape(program.ToTape());
        Machine.ArmAutoRun();
        return Type(HasZx81Rom ? "J\"\"\n" : "W\n");
    }

    public Zx8081Session LoadToEnd(ZxProgramFile program, bool fastLoad = true, int maxFrames = 200) =>
        Load(program, fastLoad).RunUntil(Machine.TakeAutoRunHit, maxFrames, "The end of the load").Run(50);

    public int PeekWord(int address) => Machine.ReadMemory(address) | (Machine.ReadMemory(address + 1) << 8);

    /// <summary>A row of the display file as text, without its trailing spaces.</summary>
    public string Row(int row)
    {
        var address = PeekWord(0x400c) + 1;
        for (; row > 0; address++)
        {
            if (Machine.ReadMemory(address) == 0x76)
            {
                row--;
            }
        }
        var line = new List<byte>();
        for (; Machine.ReadMemory(address) != 0x76 && line.Count < 32; address++)
        {
            line.Add(Machine.ReadMemory(address));
        }
        return ZxProgramFile.Text([.. line], HasZx81Rom).TrimEnd();
    }

    public bool IsInk(int x, int y) => Machine.PixelBuffer[(y * Machine.ScreenWidth) + x] == 0xff000000;

    /// <summary>A part of the picture, a line a string: # for ink.</summary>
    public string[] PixelArt(int x, int y, int width, int height) =>
        [.. Enumerable.Range(y, height).Select(py =>
            string.Concat(Enumerable.Range(x, width).Select(px => IsInk(px, py) ? '#' : '.')))];

    /// <summary>The SHA-256 of the picture's words: the current Klive IDE's test/zx8081-hw/goldens.json.</summary>
    public string PictureHash() => Convert.ToHexStringLower(SHA256.HashData(MemoryMarshal.AsBytes(Machine.PixelBuffer)));
}
