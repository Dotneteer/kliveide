// The ZX Spectrum 48K plan's step 2 test: the real ROM boots to its copyright screen.

using System.Text;
using Klive.Emulation.Machines.ZxSpectrum48;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum48;

public class RomBootTests
{
    private const int FontAddress = 0x3d00;

    [Theory]
    [InlineData(ZxSpectrum48Model.Pal48)]
    [InlineData(ZxSpectrum48Model.Ntsc48)]
    [InlineData(ZxSpectrum48Model.Pal16)]
    public void The_ROM_boots_to_its_copyright_screen(ZxSpectrum48Model model)
    {
        var machine = new ZxSpectrum48Machine(model);
        for (var frame = 0; frame < 150; frame++)
        {
            machine.ExecuteFrame();
        }

        Assert.Equal("© 1982 Sinclair Research Ltd", ReadScreenLine(machine, 23).TrimEnd());
        Assert.Equal(string.Empty, ReadScreenLine(machine, 0).TrimEnd());

        // The paper is white and the border too: the picture's corner and its middle.
        var white = machine.PixelBuffer[0];
        Assert.Equal(white, machine.PixelBuffer[(machine.ScreenHeight / 2 * machine.ScreenWidth) + (machine.ScreenWidth / 2)]);
        Assert.Equal(7, machine.BorderColor);
    }

    /* Decodes a character row of the screen against the ROM's font; © is the font's $7F */
    private static string ReadScreenLine(ZxSpectrum48Machine machine, int row)
    {
        var text = new StringBuilder();
        for (var column = 0; column < 32; column++)
        {
            var cell = new byte[8];
            for (var line = 0; line < 8; line++)
            {
                var address = 0x4000 | ((row & 0x18) << 8) | (line << 8) | ((row & 0x07) << 5) | column;
                cell[line] = machine.ReadMemory(address);
            }
            text.Append(MatchGlyph(machine, cell));
        }
        return text.ToString();
    }

    private static char MatchGlyph(ZxSpectrum48Machine machine, byte[] cell)
    {
        for (var code = 32; code < 128; code++)
        {
            var match = true;
            for (var line = 0; line < 8 && match; line++)
            {
                match = machine.ReadMemory(FontAddress + ((code - 32) * 8) + line) == cell[line];
            }
            if (match)
            {
                return code == 0x7f ? '©' : (char)code;
            }
        }
        return '?';
    }
}
