// Ported from the current Klive IDE's test/wasm/zxSpectrum/wasm-ula-first-row-border.test.ts,
// commit f0f84414ca (ZX Spectrum 48K plan, Q2): the 48K's case.

using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum48;

/// <summary>
/// The first visible row's left border. The ULA's timing table draws a row's left border at the
/// end of the raster line before it; the table once started at the first visible line, so row 0's
/// left border was never drawn.
/// </summary>
public class UlaFirstRowBorderTests
{
    /* The left border's width in pixels: 24 tacts, two pixels each */
    private const int LeftBorderPixels = 48;

    [Fact]
    public void Draws_the_first_rows_left_border_in_the_current_border_colour()
    {
        var machine = Sp48TestHelpers.Create();
        foreach (byte border in new byte[] { 0x07, 0x02 })
        {
            machine.WritePort(0x00fe, border);
            machine.ExecuteFrame();
            machine.ExecuteFrame();
            var pixels = machine.PixelBuffer;

            // The middle of row 0 is plain border; its left end must match it.
            var borderPixel = pixels[LeftBorderPixels + 100];
            foreach (var pixel in pixels[..LeftBorderPixels])
            {
                Assert.Equal(borderPixel, pixel);
            }
        }
    }
}
