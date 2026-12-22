// Ported from the current Klive IDE's test/zxSpectrum/p3-rom-sets.test.ts and
// test/machines/p3-rom-images.test.ts, commit 9189b86a72 (ZX Spectrum +2A/+3 plan, Q1): the ROM
// images, and every ROM set booting to its menu and loading a tape. Its disks are in Plus3DosTests.cs;
// injecting code comes with the code injection.

using System.Text;
using Klive.Emulation.Machines.ZxSpectrumP3;
using Klive.Emulation.Spectrum;
using Klive.Emulation.Tests.SpectrumKit;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrumP3;

public class RomSetTests(ITestOutputHelper output)
{
    private const string FloatingBusTest = "floating-spy";

    [Theory]
    [InlineData(ZxSpectrumP3RomSet.Plus3E, null, new[] { 0x7f4a5482u, 0x5aeb4675u, 0x504755cbu, 0x04448eaau })]
    [InlineData(ZxSpectrumP3RomSet.Amstrad40, "V 4.0", new[] { 0x17373da2u, 0xf1d1d99eu, 0x3dbf351du, 0x04448eaau })]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41, "V 4.1", new[] { 0x30c9f490u, 0xa7916b3fu, 0xc9a0b748u, 0xb88fd6e3u })]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41Spanish, "V 4.1", new[] { 0x1f86147au, 0xa8ac4966u, 0xf6bb0296u, 0xf6d25389u })]
    public void The_ROM_images_are_the_recorded_ones(ZxSpectrumP3RomSet romSet, string? version, uint[] crcs)
    {
        var machine = new ZxSpectrumP3Machine(new ZxSpectrumP3Model(romSet, 0));
        var roms = Enumerable.Range(0, 4)
            .Select(rom => Enumerable.Range(0, 0x4000).Select(offset => machine.ReadRomBank(rom, offset)).ToArray())
            .ToArray();

        Assert.Equal(crcs, roms.Select(Crc32));
        var text = Encoding.Latin1.GetString(roms[0]);
        Assert.Contains("1982, 1986, 1987 Amstrad Plc.", text, StringComparison.Ordinal);
        if (version is not null)
        {
            Assert.Contains($"SPECTRUM +3 test program {version}", text, StringComparison.Ordinal);
        }
    }

    /* Without a drive the ROMs call the machine a +2A or a +2E */
    [Theory]
    [InlineData(ZxSpectrumP3RomSet.Plus3E, 0, "128 +2e", "Loader", false)]
    [InlineData(ZxSpectrumP3RomSet.Plus3E, 1, "128 +3e", "Loader", false)]
    [InlineData(ZxSpectrumP3RomSet.Plus3E, 2, "128 +3e", "Loader", false)]
    [InlineData(ZxSpectrumP3RomSet.Amstrad40, 0, "128 +2A", "Loader", true)]
    [InlineData(ZxSpectrumP3RomSet.Amstrad40, 1, "128 +3", "Loader", true)]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41, 0, "128 +2A", "Loader", true)]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41, 1, "128 +3", "Loader", true)]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41, 2, "128 +3", "Loader", true)]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41Spanish, 0, "128 +2A", "Cargador", true)]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41Spanish, 1, "128 +3", "Cargador", true)]
    public void Boots_to_its_start_up_menu(ZxSpectrumP3RomSet romSet, int drives, string banner, string loader, bool amstrad)
    {
        var s = KitSession.P3(new ZxSpectrumP3Model(romSet, drives));

        s.BootToMenuP3().RunFrames(5);

        var text = s.ScreenText();
        output.WriteLine(text);
        Assert.Contains(banner, text, StringComparison.Ordinal);
        Assert.Contains(loader, text, StringComparison.Ordinal);
        Assert.Contains("+3 BASIC", text, StringComparison.Ordinal);
        Assert.Contains("48 BASIC", text, StringComparison.Ordinal);
        Assert.Contains("1982, 1986, 1987 Amstrad Plc.", text, StringComparison.Ordinal);
        Assert.Equal(!amstrad, text.Contains("Garry Lancaster", StringComparison.Ordinal));
    }

    /* With a drive the Loader looks for a disk first, and with none in it goes on to the tape */
    [Theory]
    [InlineData(ZxSpectrumP3RomSet.Plus3E, 0, Traits = ["Category", "Slow"])]
    [InlineData(ZxSpectrumP3RomSet.Plus3E, 1, Traits = ["Category", "Slow"])]
    [InlineData(ZxSpectrumP3RomSet.Amstrad40, 0, Traits = ["Category", "Slow"])]
    [InlineData(ZxSpectrumP3RomSet.Amstrad40, 1, Traits = ["Category", "Slow"])]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41, 0, Traits = ["Category", "Slow"])]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41, 1)]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41Spanish, 0, Traits = ["Category", "Slow"])]
    [InlineData(ZxSpectrumP3RomSet.Amstrad41Spanish, 1, Traits = ["Category", "Slow"])]
    public void The_Loader_fast_loads_a_tape(ZxSpectrumP3RomSet romSet, int drives)
    {
        var s = KitSession.P3(new ZxSpectrumP3Model(romSet, drives));
        var tape = Directory.GetFiles(Path.Combine(KitSession.KitFolder, FloatingBusTest), "*.tap").Single();
        s.LoadTape(tape);

        for (var frame = 0; frame < 3000 && !s.ScreenText().Contains("ULA TYPE", StringComparison.Ordinal); frame += 25)
        {
            s.RunFrames(25);
        }

        output.WriteLine(s.ScreenText());
        Assert.Contains("FLOATING BUS test program", s.ScreenText(), StringComparison.Ordinal);
        Assert.True(s.Machine.TapeLoadStartCount > 0);
    }

    /* +3 BASIC takes its keywords letter by letter; 48 BASIC's P is PRINT */
    [Fact]
    public void Runs_a_command_in_both_BASICs()
    {
        var plus3 = KitSession.P3(new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Amstrad41, 0));
        plus3.BootToMenuP3().RunFrames(5);
        // The menu's second item: down, then ENTER.
        plus3.Press(SpectrumKey.CShift, SpectrumKey.N6).Press(SpectrumKey.Enter).RunFrames(50);
        foreach (var key in new[]
        {
            SpectrumKey.P, SpectrumKey.R, SpectrumKey.I, SpectrumKey.N, SpectrumKey.T, SpectrumKey.Space, SpectrumKey.N4,
            SpectrumKey.N2, SpectrumKey.Enter,
        })
        {
            plus3.Press(key);
        }
        plus3.RunFrames(50);
        output.WriteLine(plus3.ScreenText());
        Assert.Contains("0 OK, 0:1", plus3.ScreenText(), StringComparison.Ordinal);
        Assert.Equal("print 42", plus3.ScreenLine(0));
        Assert.Equal("42", plus3.ScreenLine(1));

        var basic48 = KitSession.P3(new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Amstrad41, 0));
        basic48.BootToMenuP3().RunFrames(5);
        // Up from the first item wraps to the last, 48 BASIC.
        basic48.Press(SpectrumKey.CShift, SpectrumKey.N7).Press(SpectrumKey.Enter).RunFrames(100);
        basic48.Press(SpectrumKey.P).Press(SpectrumKey.N4).Press(SpectrumKey.N2).Press(SpectrumKey.Enter).RunFrames(20);
        output.WriteLine(basic48.ScreenText());
        Assert.Equal("42", basic48.ScreenLine(0));
        Assert.Equal(3, basic48.SpectrumP3.SelectedRom);
        Assert.False(basic48.SpectrumP3.PagingEnabled);
    }

    private static uint Crc32(byte[] bytes)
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
}
