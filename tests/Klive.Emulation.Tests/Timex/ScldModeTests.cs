// Ported from the current Klive IDE's test/timex-hw/scld-modes.test.ts, commit 9189b86a72 (ZX Spectrum
// clones plan, Q2): the SCLD's screen modes on the TC2048. The picture is probed in a grid where one
// Spectrum pixel is two buffer pixels. The undocumented modes (3, 4, 5, 7) follow the Next's decoding.

using Klive.Emulation.Machines.Timex;
using Xunit;
using static Klive.Emulation.Tests.Timex.TimexTestHelpers;

namespace Klive.Emulation.Tests.Timex;

public class ScldModeTests
{
    /* Distinct contents in all four areas: which one a mode shows is visible in cell (0, 0) */
    private static TimexMachine FourAreas(int mode)
    {
        var machine = ScldScreen(mode);
        for (var line = 0; line < 8; line++)
        {
            machine.WriteMemory(DisplayFileAddress(line, 0), 0xf0);
            machine.WriteMemory(DisplayFileAddress(line, 0) + 0x2000, 0x0f);
        }
        machine.WriteMemory(0x5800, (2 << 3) | 1);
        machine.WriteMemory(0x7800, (4 << 3) | 3);
        machine.RenderInstantScreen();
        return machine;
    }

    /* The colours of the left and right halves of a column's cell on a paper line */
    private static void AssertHalves(TimexMachine machine, int line, int column, uint left, uint right)
    {
        var x = column * 16;
        Assert.Equal([left], machine.Colors(x, x + 7, line, line));
        Assert.Equal([right], machine.Colors(x + 8, x + 15, line, line));
    }

    [Theory]
    [InlineData(0, 1, 2)] // pixels from $4000, attributes from $5800
    [InlineData(1, 4, 3)] // pixels from $6000, attributes from $7800
    [InlineData(3, 1, 7)] // pixels and attributes from the same $6000 byte: $0F is INK 7, PAPER 1
    public void A_mode_picks_the_display_file_and_the_attributes(int mode, int left, int right)
    {
        var machine = FourAreas(mode);

        AssertHalves(machine, 0, 0, Color(left), Color(right));
        Assert.Equal(Color(1), machine.BorderPixel());
    }

    [Fact]
    public void Extended_colour_takes_one_attribute_per_pixel_line()
    {
        var machine = FourAreas(2);
        for (var line = 0; line < 8; line++)
        {
            machine.WriteMemory(DisplayFileAddress(line, 0) + 0x2000, (byte)((line << 3) | (7 - line)));
        }
        machine.WriteMemory(DisplayFileAddress(100, 3), 0xf0);
        machine.WriteMemory(DisplayFileAddress(100, 3) + 0x2000, 0x40 | (5 << 3) | 6);
        machine.RenderInstantScreen();

        for (var line = 0; line < 8; line++)
        {
            AssertHalves(machine, line, 0, Color(7 - line), Color(line));
        }
        AssertHalves(machine, 100, 3, Color(6, bright: true), Color(5, bright: true));
        Assert.Equal(Color(1), machine.BorderPixel());
    }

    [Fact]
    public void Extended_colour_keeps_FLASH()
    {
        var machine = ScldScreen(2);
        machine.WriteMemory(DisplayFileAddress(0, 0), 0xff);
        machine.WriteMemory(DisplayFileAddress(0, 0) + 0x2000, 0x80 | (2 << 3) | 5);
        machine.RenderInstantScreen();
        var first = machine.PaperPixel(0, 0);

        machine.RunFrames(16);
        machine.RenderInstantScreen();

        Assert.Equal(new HashSet<uint> { Color(5), Color(2) }, new HashSet<uint> { first, machine.PaperPixel(0, 0) });
    }

    [Fact]
    public void The_64_column_mode_shows_both_files_bytes_side_by_side()
    {
        var machine = ScldScreen(6 | (2 << 3));
        machine.WriteMemory(DisplayFileAddress(0, 0), 0x80);
        machine.WriteMemory(DisplayFileAddress(0, 0) + 0x2000, 0x01);
        machine.WriteMemory(DisplayFileAddress(0, 5), 0x10);
        machine.WriteMemory(DisplayFileAddress(0, 5) + 0x2000, 0x40);
        machine.WriteMemory(DisplayFileAddress(100, 31), 0x01);
        machine.WriteMemory(DisplayFileAddress(100, 31) + 0x2000, 0x80);
        machine.RenderInstantScreen();

        var red = Color(2, bright: true);
        Assert.Equal([0, 15, 80 + 3, 80 + 8 + 1], machine.XsOf(0, red));
        Assert.Equal([496 + 7, 496 + 8], machine.XsOf(100, red));
        Assert.Empty(machine.XsOf(1, red));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    [InlineData(4)]
    [InlineData(5)]
    [InlineData(6)]
    [InlineData(7)]
    public void The_64_column_mode_has_a_bright_ink_on_its_complement(int ink)
    {
        var machine = ScldScreen(6 | (ink << 3));
        machine.WriteMemory(DisplayFileAddress(0, 0), 0xff);
        machine.RenderInstantScreen();

        var paper = Color(7 - ink, bright: true);
        Assert.Equal([Color(ink, bright: true)], machine.Colors(0, 7, 0, 0));
        Assert.Equal([paper], machine.Colors(8, 511, 0, 191));
        Assert.Equal(paper, machine.BorderPixel());
    }

    [Fact]
    public void The_64_column_mode_ignores_the_attribute_files_and_FLASH()
    {
        var machine = ScldScreen(6);
        machine.Fill(0x5800, 0x300, 0xc2);
        machine.Fill(0x7800, 0x300, 0xc2);
        machine.WriteMemory(DisplayFileAddress(0, 0), 0xff);
        machine.RenderInstantScreen();
        Assert.Equal([Color(0, bright: true)], machine.Colors(0, 7, 0, 0));

        machine.RunFrames(16);
        machine.RenderInstantScreen();

        Assert.Equal([Color(0, bright: true)], machine.Colors(0, 7, 0, 0));
        Assert.Equal([Color(7, bright: true)], machine.Colors(8, 15, 0, 0));
    }

    [Theory]
    [InlineData(4, 0x5800, 0, 15)]
    [InlineData(5, 0x7800, 1, 15)]
    [InlineData(7, 0x6000, 1, 8 + 1)]
    public void The_undocumented_64_column_values_decode_bit_by_bit(int mode, int second, int firstX, int secondX)
    {
        var machine = ScldScreen(mode | (2 << 3));
        machine.Fill(0x5800, 0x300, 0x00);
        machine.Fill(0x7800, 0x300, 0x00);
        machine.WriteMemory(DisplayFileAddress(0, 0), 0x80);
        machine.WriteMemory(DisplayFileAddress(0, 0) + 0x2000, 0x40);
        if (second != 0x6000)
        {
            machine.WriteMemory(second, 0x01);
        }
        machine.RenderInstantScreen();

        Assert.Equal([firstX, secondX], machine.XsOf(0, Color(2, bright: true)));
    }

    [Fact]
    public void A_mode_change_takes_effect_at_the_OUT()
    {
        var machine = ScldScreen(0);
        // main: ei; halt; ld bc,1250; wait: dec bc; ld a,b; or c; jr nz,wait; ld a,$0e; out ($ff),a; halt; jr $
        byte[] code = [0xfb, 0x76, 0x01, 0xe2, 0x04, 0x0b, 0x78, 0xb1, 0x20, 0xfb, 0x3e, 0x0e, 0xd3, 0xff, 0x76, 0x18, 0xfe];
        for (var i = 0; i < code.Length; i++)
        {
            machine.WriteMemory(0x8000 + i, code[i]);
        }
        machine.Cpu.PC = 0x8000;
        machine.Cpu.Halted = false;
        while (machine.PortFf == 0)
        {
            machine.ExecuteInstruction();
        }
        // The rest of the OUT's frame
        machine.ExecuteFrame();

        var rows = Enumerable.Range(0, 192).Select(y => machine.PaperPixel(100, y)).ToArray();
        var switchRow = Array.IndexOf(rows, Color(6, bright: true));
        Assert.InRange(switchRow, 41, 159);
        Assert.All(rows[..switchRow], c => Assert.Equal(Color(7), c));
        Assert.All(rows[(switchRow + 1)..], c => Assert.Equal(Color(6, bright: true), c));
    }
}
