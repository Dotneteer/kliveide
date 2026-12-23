// Ported from the current Klive IDE's test/harness/timex/session.ts and test/timex-hw/_timex-helpers.ts,
// commit 9189b86a72 (ZX Spectrum clones plan, Q2): the parts the tests here use.

using Klive.Emulation.Machines.Timex;
using Klive.Emulation.Media;
using Xunit;

namespace Klive.Emulation.Tests.Timex;

internal static class TimexTestHelpers
{
    /* The core's 16 colours, as the pixel buffer holds them: 0-7 without BRIGHT, 8-15 with it */
    private static readonly uint[] _colors =
    [
        0xff000000, 0xffaa0000, 0xff0000aa, 0xffaa00aa, 0xff00aa00, 0xffaaaa00, 0xff00aaaa, 0xffaaaaaa,
        0xff000000, 0xffff0000, 0xff0000ff, 0xffff00ff, 0xff00ff00, 0xffffff00, 0xff00ffff, 0xffffffff,
    ];

    public static uint Color(int n, bool bright = false) => _colors[(bright ? 8 : 0) + n];

    /// <summary>The display file address of pixel row <paramref name="line"/>, column <paramref name="column"/>, from $4000.</summary>
    public static int DisplayFileAddress(int line, int column) =>
        0x4000 | ((line & 0xc0) << 5) | ((line & 0x07) << 8) | ((line & 0x38) << 2) | column;

    /// <summary>The bytes of a .dck file with one bank: a header, then the contents of the chunks whose type has them.</summary>
    public static byte[] DckBytes(byte bank, int[] types, Func<int, byte[]> contents) =>
        [bank, .. types.Select(t => (byte)t), .. Enumerable.Range(0, 8).Where(c => (types[c] & 2) != 0).SelectMany(contents)];

    /// <summary>A cartridge with these chunks in the DOCK.</summary>
    public static DckBank Dock(int[] types, Func<int, byte[]> contents) =>
        Assert.Single(DckFile.Read(DckBytes(DckFile.DockBank, types, contents)));

    /// <summary>A machine at the 48K ROM's editor.</summary>
    public static TimexMachine Booted(TimexModel model = TimexModel.Tc2048)
    {
        var machine = new TimexMachine(model);
        machine.RunFrames(120);
        return machine;
    }

    /// <summary>
    /// A booted TC2048 with interrupts off, both display files blank (black ink on white paper), a blue
    /// border, and port $FF set to <paramref name="mode"/>.
    /// </summary>
    public static TimexMachine ScldScreen(int mode)
    {
        var machine = Booted();
        machine.Cpu.Iff1 = false;
        machine.Fill(0x4000, 0x1800, 0x00);
        machine.Fill(0x5800, 0x300, 0x38);
        machine.Fill(0x6000, 0x1800, 0x00);
        machine.Fill(0x7800, 0x300, 0x38);
        machine.WritePort(0x00fe, 1);
        machine.WritePort(0x00ff, (byte)mode);
        machine.RenderInstantScreen();
        return machine;
    }

    public static void RunFrames(this TimexMachine machine, int count)
    {
        for (var i = 0; i < count; i++)
        {
            machine.ExecuteFrame();
        }
    }

    public static void Fill(this TimexMachine machine, int address, int length, byte value)
    {
        for (var i = 0; i < length; i++)
        {
            machine.WriteMemory(address + i, value);
        }
    }

    /// <summary>The color at a paper position of the 512-wide grid: two grid pixels per Spectrum pixel.</summary>
    public static uint PaperPixel(this TimexMachine machine, int x, int y) =>
        machine.PixelBuffer[machine.PaperStart + (y * machine.ScreenWidth) + x];

    /// <summary>The color of the border near the picture's top left corner.</summary>
    public static uint BorderPixel(this TimexMachine machine) => machine.PixelBuffer[(machine.ScreenWidth * 2) + 4];

    /// <summary>The grid x of every pixel of a color on a paper line.</summary>
    public static int[] XsOf(this TimexMachine machine, int line, uint color) =>
        [.. Enumerable.Range(0, 512).Where(x => machine.PaperPixel(x, line) == color)];

    /// <summary>The distinct colors of a rectangle of the grid, both ends included.</summary>
    public static uint[] Colors(this TimexMachine machine, int x0, int x1, int y0, int y1) =>
        [.. Enumerable.Range(y0, y1 - y0 + 1)
            .SelectMany(y => Enumerable.Range(x0, x1 - x0 + 1).Select(x => machine.PaperPixel(x, y)))
            .Distinct()];

    /// <summary>Moves the clock to a tact of the current frame, running nothing.</summary>
    public static void MoveToFrameTact(this TimexMachine machine, int tact) =>
        machine.SetTacts(machine.Tacts - machine.CurrentFrameTactValue + tact);
}
