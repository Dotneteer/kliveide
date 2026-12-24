// Ported from the current Klive IDE's src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-scld.c,
// commit 9189b86a72 (ZX Spectrum clones plan, N4, N5): the Timex SCLD's screen modes, port $FF, the
// TC2048's Kempston port, and the 2068s' ports $F4 to $F6 with their joysticks.
//
// Port $FF: bits 0-2 select the video mode - 000 the primary display file at $4000, 001 the second one
// at $6000, 010 extended colour (pixels from the primary file, an attribute byte per 8 x 1 pixels at the
// same address in the second), 110 the 64-column mode (even columns from the primary file, odd ones from
// the second). Bits 3-5 pick the 64-column ink; the paper is its complement, and so is the border. Bit 6
// inhibits the frame interrupt. Bit 7 selects the EXROM bank instead of the cartridge for the chunks port
// $F4 maps: nothing on the TC2048.
//
// The other mode values are undocumented. They are decoded bit by bit, as the ZX Spectrum Next does:
// bit 0 moves the pixel (and plain attribute) fetches to the second file, bit 1 takes the attribute byte
// from the second file's pixel address, bit 2 draws the two fetched bytes as 16 narrow pixels.
//
// The picture has two buffer pixels per Spectrum pixel in every mode, so a mode change in mid-frame needs
// no size change; the timing tables stay in Spectrum pixels.

namespace Klive.Emulation.Machines.Timex;

public sealed partial class TimexMachine
{
    /* SP48_PIXEL_SCALE */
    private const int PixelScale = 2;

    /* Where the second display file is from the primary one */
    private const int SecondDisplayFile = 0x2000;

    /*
     * The 64-column mode's BRIGHT bit (sp48ScldHiresBright): set on the TC models (the World of Spectrum
     * FAQ), clear on the TS2068 (its manual, 5.2.3)
     */
    private int _hiresBright;

    private byte _portFf;
    private byte _portF4;
    private byte _kempstonState;

    /* The 2068s' two joysticks (sp48TimexJoystick) */
    private readonly byte[] _joysticks = new byte[2];

    /// <summary>The SCLD's control register, as port $FF reads it.</summary>
    public byte PortFf => _portFf;

    /// <summary>
    /// The TC2048's Kempston joystick port, active high: bit 0 right, 1 left, 2 down, 3 up, 4 fire. The
    /// 2068s have none. Nothing drives it yet (R3).
    /// </summary>
    public byte KempstonState
    {
        get => _kempstonState;
        set => _kempstonState = (byte)(value & 0x1f);
    }

    /// <summary>The 2068s' port $F4: bit n maps the 8K chunk n from the cartridge or the EXROM.</summary>
    public byte PortF4 => _portF4;

    /// <summary>
    /// Sets the pins of a 2068's joystick, 0 for player 1 or 1 for player 2, in the order of
    /// <see cref="KempstonState"/>. Nothing drives them yet (R3).
    /// </summary>
    public void SetJoystick(int player, byte pins) => _joysticks[player & 0x01] = (byte)(pins & 0x1f);

    /* The 64-column mode's attribute: ink from bits 3-5, the paper its complement */
    private int ScldHiresAttr()
    {
        var ink = (_portFf >> 3) & 0x07;
        return _hiresBright | ((ink ^ 0x07) << 3) | ink;
    }

    /* The border: the paper colour in the 64-column mode, port $FE's colour otherwise */
    private uint ScldBorderPixel() =>
        (_portFf & 0x04) != 0 ? _attrColors[AttrColorIndex(0, ScldHiresAttr(), 0)] : GetBorderPixel(_borderColor);

    private protected override uint FillBorderPixel() => ScldBorderPixel();

    /* The byte the SCLD fetches at a pixel-fetch tact */
    private byte ScldFetchPixel(in UlaTact entry) =>
        ReadScreenMemoryOffset((_portFf & 0x01) != 0 ? entry.PixelAddress + SecondDisplayFile : entry.PixelAddress);

    /*
     * The byte the SCLD fetches at an attribute-fetch tact: with bit 1 set, the second display file's
     * byte at the column's pixel address (the extended-colour attribute, or the 64-column mode's odd
     * column); otherwise the attribute file of the selected display file.
     */
    private byte ScldFetchAttr(in UlaTact entry)
    {
        if ((_portFf & 0x02) != 0)
        {
            return ReadScreenMemoryOffset(entry.PixelAddress + SecondDisplayFile);
        }
        return ReadScreenMemoryOffset((_portFf & 0x01) != 0 ? entry.AttributeAddress + SecondDisplayFile : entry.AttributeAddress);
    }

    /* The floating bus shows what the SCLD fetches */
    private protected override byte FloatingPixel(int tact) => ScldFetchPixel(in _rendering[tact]);

    private protected override byte FloatingAttr(int tact) => ScldFetchAttr(in _rendering[tact]);

    /* The SCLD keeps the old border behaviour: the chunk a change lands on is not drawn again */
    private protected override void UlaRepaintBorderForChange()
    {
    }

    /* Four buffer pixels: the two Spectrum pixels of one tact */
    private void ScldPut4(int index, uint c0, uint c1, uint c2, uint c3)
    {
        var i = index * PixelScale;
        if (i + 3 >= _pixelBufferWords)
        {
            return;
        }
        var pixels = _pixelBuffer.AsSpan(i, 4);
        pixels[0] = c0;
        pixels[1] = c1;
        pixels[2] = c2;
        pixels[3] = c3;
    }

    private void ScldRenderBorderPixelsAt(int index)
    {
        var pixel = ScldBorderPixel();
        ScldPut4(index, pixel, pixel, pixel, pixel);
    }

    /*
     * One tact of a fetched cell. In the 64-column mode the pixel byte (primary file) and the
     * "attribute" byte (the second file's odd column) form one 16-pixel row, drawn 4 narrow pixels a
     * tact; otherwise two Spectrum pixels, each two buffer pixels wide.
     */
    private void ScldRenderCellTact(int index, ref byte pixelByte, ref byte attrByte)
    {
        int pixels = pixelByte;
        if ((_portFf & 0x04) != 0)
        {
            var hires = AttrColorIndex(0, ScldHiresAttr(), 0);
            ScldPut4(
                index,
                _attrColors[hires | ((pixels >> 7) & 1)],
                _attrColors[hires | ((pixels >> 6) & 1)],
                _attrColors[hires | ((pixels >> 5) & 1)],
                _attrColors[hires | ((pixels >> 4) & 1)]);
            pixelByte = (byte)((pixels << 4) | (attrByte >> 4));
            attrByte = (byte)(attrByte << 4);
            return;
        }
        var colors = AttrColorIndex(FlashFlag(), attrByte, 0);
        var first = _attrColors[colors | ((pixels >> 7) & 1)];
        var second = _attrColors[colors | ((pixels >> 6) & 1)];
        ScldPut4(index, first, first, second, second);
        pixelByte = (byte)(pixels << 2);
    }

    /* The SCLD draws every tact the ULA's renderer would (RenderUlaUntilFrameTact, RenderUlaDisplay) */
    private protected override void RenderTacts(int start, int end)
    {
        for (var tact = start; tact < end; tact++)
        {
            RenderScldTact(tact);
        }
    }

    private void RenderScldTact(int tact)
    {
        ref readonly var entry = ref _rendering[tact];
        var index = entry.PixelIndex;
        switch (entry.Phase)
        {
            case RenderPhaseBorder:
                ScldRenderBorderPixelsAt(index);
                break;
            case RenderPhaseBorderFetchPixel:
                ScldRenderBorderPixelsAt(index);
                _pixelByte1 = ScldFetchPixel(in entry);
                break;
            case RenderPhaseBorderFetchAttr:
                ScldRenderBorderPixelsAt(index);
                _attrByte1 = ScldFetchAttr(in entry);
                break;
            case RenderPhaseDisplayB1:
                ScldRenderCellTact(index, ref _pixelByte1, ref _attrByte1);
                break;
            case RenderPhaseDisplayB1FetchB2:
                ScldRenderCellTact(index, ref _pixelByte1, ref _attrByte1);
                _pixelByte2 = ScldFetchPixel(in entry);
                break;
            case RenderPhaseDisplayB1FetchA2:
                ScldRenderCellTact(index, ref _pixelByte1, ref _attrByte1);
                _attrByte2 = ScldFetchAttr(in entry);
                break;
            case RenderPhaseDisplayB2:
                ScldRenderCellTact(index, ref _pixelByte2, ref _attrByte2);
                break;
            case RenderPhaseDisplayB2FetchB1:
                ScldRenderCellTact(index, ref _pixelByte2, ref _attrByte2);
                _pixelByte1 = ScldFetchPixel(in entry);
                break;
            case RenderPhaseDisplayB2FetchA1:
                ScldRenderCellTact(index, ref _pixelByte2, ref _attrByte2);
                _attrByte1 = ScldFetchAttr(in entry);
                break;
        }
    }

    /* The SCLD after a reset: the primary display file, interrupts on, HOME mapped, the joysticks released */
    private void ScldReset()
    {
        _portFf = 0;
        _portF4 = 0;
        _kempstonState = 0;
        Array.Clear(_joysticks);
        RebuildChunkMap();
    }

    /*
     * Writes the control register. The picture is drawn up to now first, so a mode change takes effect
     * at the tact of the OUT, as the fetches that follow it see the new mode. Bit 7 switches the 2068s'
     * mapped chunks between the cartridge and the EXROM.
     */
    private void ScldWritePortFf(byte value)
    {
        if (value == _portFf)
        {
            return;
        }
        RenderUlaUntilCurrentTact();
        var bankChanged = ((value ^ _portFf) & 0x80) != 0;
        _portFf = value;
        if (bankChanged)
        {
            RebuildChunkMap();
        }
    }

    /*
     * The AY's port A, as the 2068 wires it to the joysticks (TS2068 Technical Manual 2.1.7, 4.3): an IN
     * from $F6 with register 14 selected and port A an input reads player 1's while A8 is high and
     * player 2's while A9 is high, low active: bit 0 up, 1 down, 2 left, 3 right, 7 the button.
     */
    private byte ReadJoysticks(int address)
    {
        var value = 0xff;
        for (var player = 0; player < 2; player++)
        {
            if ((address & (0x100 << player)) == 0)
            {
                continue;
            }
            var pins = _joysticks[player];
            var pressed = ((pins >> 3) & 0x01) | ((pins >> 1) & 0x02) | ((pins << 1) & 0x04) | ((pins << 3) & 0x08) | ((pins << 3) & 0x80);
            value &= ~pressed;
        }
        return (byte)value;
    }

    /* Port $F6's read (timexReadAyData) */
    private byte ReadAyData(int address) =>
        PsgActive && (PsgRegisterIndex & 0x0f) == AyPortA && (PsgGetRegisterValue(AyEnable) & 0x40) == 0
            ? ReadJoysticks(address)
            : PsgDataRead();

    /*
     * The ports the ULA does not answer:
     * - $FF (the full low byte): the SCLD's control register, read back as written;
     * - on the 2068s $F4, the chunk map, $F5, the AY's register select, and $F6, its data;
     * - on the TC2048 A5 low: the built-in Kempston joystick. Klive decodes A5 alone, as the Kempston interface
     *   does: the TC2048's own decoding is not documented;
     * - anything else: the floating bus, as on the 48K.
     */
    private protected override byte ReadNonFePort(int address)
    {
        if ((address & 0xff) == 0xff)
        {
            return _portFf;
        }
        if (_is2068)
        {
            return (address & 0xff) switch
            {
                0xf4 => _portF4,
                0xf6 => ReadAyData(address),
                _ => ReadFloatingBus(),
            };
        }
        if ((address & 0x21) == 0x01)
        {
            return _kempstonState;
        }
        return ReadFloatingBus();
    }

    private protected override void WriteNonFePort(int address, byte value)
    {
        if ((address & 0xff) == 0xff)
        {
            ScldWritePortFf(value);
            return;
        }
        if (!_is2068)
        {
            return;
        }
        switch (address & 0xff)
        {
            case 0xf4:
                _portF4 = value;
                RebuildChunkMap();
                break;
            case 0xf5:
                PsgAddressWrite(value);
                break;
            case 0xf6:
                PsgDataWrite(value);
                break;
            default:
                break;
        }
    }
}
