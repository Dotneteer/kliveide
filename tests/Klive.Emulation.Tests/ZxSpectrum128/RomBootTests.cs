// The ZX Spectrum 128K plan's step 2 test: the real ROMs boot to the 128 menu.

using Klive.Emulation.Machines.ZxSpectrum128;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum128;

public class RomBootTests(ITestOutputHelper output)
{
    [Fact]
    public void The_ROMs_boot_to_the_128_menu()
    {
        var machine = new ZxSpectrum128Machine();
        for (var frame = 0; frame < 150; frame++)
        {
            machine.ExecuteFrame();
        }

        var screen = Enumerable.Range(0, 24).Select(row => machine.ReadScreenLine(row).TrimEnd()).ToList();
        foreach (var line in screen)
        {
            output.WriteLine(line);
        }
        Assert.Contains(screen, line => line.Contains("Tape Loader", StringComparison.Ordinal));
        Assert.Contains(screen, line => line.Contains("128 BASIC", StringComparison.Ordinal));
        Assert.Contains(screen, line => line.Contains("48 BASIC", StringComparison.Ordinal));
        Assert.Equal("© 1986 Sinclair Research Ltd", screen[23]);
        Assert.Equal(0, machine.SelectedRom);
    }
}
