// The current Klive IDE's test/zx8081-hw/screen.test.ts and zx80.test.ts, with the same recorded pictures
// (goldens.json), which were checked by eye there (ZX80 and ZX81 plan, Q2).

using Klive.Emulation.Machines.Zx8081;
using Xunit;
using static Klive.Emulation.Tests.Zx8081.Zx8081Session;

namespace Klive.Emulation.Tests.Zx8081;

public class ScreenTests
{
    [Fact]
    public void The_ZX81_boots_to_the_K_cursor()
    {
        var session = new Zx8081Session().Boot();

        Assert.Equal("a2338f62bda15baf504be5d2f91d311a765a7e0594414247d1ba3c3268c78f93", session.PictureHash());
        // 48 pixels of border, and row 23.
        Assert.Equal(
            ["########", "#.###.##", "#.##.###", "#...####", "#.##.###", "#.###.##", "#.####.#", "########"],
            session.PixelArt(48, 232, 8, 8));
        Assert.False(session.IsInk(47, 232));
        Assert.False(session.IsInk(56, 232));
    }

    [Fact]
    public void The_whole_character_set_and_its_inverse()
    {
        var session = new Zx8081Session().Boot().LoadToEnd(Program("Characters.P"));
        // It was saved in FAST mode, where a running program has no picture: SLOW, then RUN.
        Assert.Equal(0, session.Machine.ReadMemory(0x403b) & 0x80);
        session.Chord(Shift, 7).Chord(NewLine).Run(30).Type("R\n");
        // It ends with SAVE, which turns the picture off.
        session.RunTo(0x02f6, 50_000_000);

        Assert.Equal("fda03c889068d3e49082ff6ad1c1a7bcda2d5529f696d8f96a900e83fd605473", session.PictureHash());
        // Row 2 has "A" at column 12, and its inverse next to it.
        var glyph = Enumerable.Range(0, 8)
            .Select(row => Convert.ToString(session.Machine.ReadMemory(0x1e00 + (0x26 * 8) + row), 2).PadLeft(8, '0')
                .Replace('0', '.').Replace('1', '#'))
            .ToArray();
        Assert.Equal(glyph, session.PixelArt(48 + (12 * 8), 48 + 16, 8, 8));
        Assert.Equal(
            glyph.Select(row => string.Concat(row.Select(c => c == '#' ? '.' : '#'))),
            session.PixelArt(48 + (13 * 8), 48 + 16, 8, 8));
    }

    [Fact]
    public void Plot_0_0_lights_the_bottom_left_quarter_of_row_21()
    {
        var session = new Zx8081Session().Boot().Type("Q0,0\n").Run(30);

        Assert.Equal("0/0", session.Row(23));
        Assert.Equal(
            ["........", "........", "........", "........", "####....", "####....", "####....", "####...."],
            session.PixelArt(48, 48 + (21 * 8), 8, 8));
    }

    [Fact]
    public void Fast_mode_shows_no_picture_while_a_program_runs()
    {
        var session = new Zx8081Session().Boot().Chord(Shift, 8).Chord(NewLine).Run(30);
        // Waiting for a key, the ROM still displays.
        Assert.InRange(session.Machine.LastFrameLines, 200, 329);

        session.Type("10G10\n").Run(30).Type("R\n").Run(60);

        // The TV's vertical oscillator ends each frame.
        Assert.Equal(390, session.Machine.LastFrameLines);
        Assert.Equal("cfbb983f0160037900dd9145f11b7b397703782df046600b33fae9f6179f87cd", session.PictureHash());
    }

    [Fact]
    public void Hi_res_graphics_read_the_refresh_address_in_the_RAM()
    {
        var session = new Zx8081Session().Boot().Load(Program("hrg.p")).Run(380);

        // The picture moves, and the golden's typing took other frames than this one's.
        session.RunUntil(
            () => session.PictureHash() == "54074120bb9a51dbf48e9bd774dd3476c5647b7fbad2d4bf49ccc772cd19744a",
            40,
            "The golden's picture");
    }

    [Fact]
    public void A_machine_code_program_fills_the_screen_after_S()
    {
        // Its picture changes in every frame; ReferenceTests has it frame by frame.
        var session = new Zx8081Session().Boot().Load(Program("dezog-sample.p")).Run(400);
        var before = FilledRows(session);
        session.Type("S").Run(400);

        Assert.True(FilledRows(session) >= 20, $"{before} rows filled before S, {FilledRows(session)} after it");

        // The rows of characters with something in each quarter of the line
        static int FilledRows(Zx8081Session session) => Enumerable.Range(0, 24).Count(row =>
            Enumerable.Range(0, 4).All(quarter => string.Concat(session.PixelArt(48 + (quarter * 64), 48 + (row * 8), 64, 8)).Contains('#')));
    }

    [Fact]
    public void The_ZX80_boots_to_the_K_cursor_with_a_centred_picture()
    {
        var session = new Zx8081Session(Zx8081Model.Zx80()).Boot();

        Assert.Equal("K", session.Row(23));
        Assert.True(session.IsInk(48, 232));
        Assert.False(session.IsInk(47, 232));
        Assert.Equal("70db965caebb2080c499d70bbe618bce56849852c83d07cedbb6781a93f88017", session.PictureHash());
    }

    [Fact]
    public void A_ZX80_with_the_8K_ROM_stays_in_fast_mode()
    {
        var session = new Zx8081Session(Zx8081Model.Zx80(hasZx81Rom: true)).Boot();

        // The ROM finds no NMI generator.
        Assert.Equal(0, session.Machine.ReadMemory(0x403b) & 0x80);
        Assert.False(session.Machine.NmiEnabled);
        Assert.Equal("0/0", session.LoadToEnd(Program("BASE.p")).Row(23));
    }
}
