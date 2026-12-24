// Ported from the current Klive IDE's src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-ports.c,
// commit f0f84414ca (ZX Spectrum 48K plan, N2, N7): port $FE, and the floating bus on the others.

namespace Klive.Emulation.Spectrum;

public abstract partial class ZxSpectrumCore
{
    /*
     * Which ports the ULA answers (SP48_PORT_IS_ULA): the address lines it decodes, and their value. A0
     * low on Sinclair's machines; the Timex 2068s decode the full low byte.
     */
    private protected int _ulaPortMask = 0x0001;
    private protected int _ulaPort;

    private bool PortIsUla(int address) => (address & _ulaPortMask) == _ulaPort;

    /* A read of a port that is not the ULA's (SP48_PORT_READ_NON_FE); the 48K's DivMMC and Interface 1 come later */
    private protected virtual byte ReadNonFePort(int address) => ReadFloatingBus();

    /* A write to a port that is not the ULA's (SP48_PORT_WRITE_NON_FE) */
    private protected virtual void WriteNonFePort(int address, byte value)
    {
    }

    private protected void ResetPortFe()
    {
        _portFeValue = 0;
        _borderColor = 7;
        _earBit = 0;
        _micBit = 0;
        _beeperLevel = 0;
        _earBitChangedFrom0Tacts = 0;
        _earBitChangedFrom1Tacts = 0;
    }

    internal byte ReadPort(int address)
    {
        if (!PortIsUla(address))
        {
            return ReadNonFePort(address);
        }

        var selectedLines = ~(address >> 8) & 0xff;
        var status = _keyboardSelectedLineValue[selectedLines];
        var portValue = ~status & 0xff;
        if (_tapeMode == TapeModeLoad)
        {
            var tapeEarBit = TapeGetEarBit() != 0 ? 0x40 : 0x00;
            return (byte)((portValue & 0xbf) | tapeEarBit);
        }

        if (!_portFeSensesEar)
        {
            // The gate array: bit 6 is 0 with no tape playing (spp3eReadPort).
            return (byte)(portValue & 0xbf);
        }

        var bit4Sensed = _earBit;
        if (bit4Sensed == 0)
        {
            // The C core computes these in 32-bit unsigned arithmetic, so a negative span wraps.
            var chargeTime = unchecked((uint)(_earBitChangedFrom1Tacts - _earBitChangedFrom0Tacts));
            if (chargeTime > 0)
            {
                chargeTime = chargeTime > 700 ? 2800u : 4 * chargeTime;
                bit4Sensed = unchecked((uint)(_tacts - _earBitChangedFrom1Tacts)) < chargeTime ? (byte)1 : (byte)0;
            }
        }

        var bit6Value = bit4Sensed != 0 ? 0x40 : 0x00;
        return (byte)((portValue & 0xbf) | bit6Value);
    }

    internal void WritePort(int address, byte value)
    {
        if (!PortIsUla(address))
        {
            WriteNonFePort(address, value);
            return;
        }

        _portFeValue = value;
        var nextBorderColor = (byte)(value & 0x07);
        if (nextBorderColor != _borderColor)
        {
            RenderUlaUntilCurrentTact();
            _borderColor = nextBorderColor;
            /* The 8-pixel chunk the change lands on may be drawn already */
            UlaRepaintBorderForChange();
        }

        var nextMicBit = (value & 0x08) != 0 ? (byte)1 : (byte)0;
        var nextEarBit = (value & 0x10) != 0 ? (byte)1 : (byte)0;
        if (nextEarBit != _earBit || nextMicBit != _micBit)
        {
            RecordAudioTransition(_tacts, _tapeMode == TapeModeLoad ? _tapeEarBit : nextEarBit, nextMicBit);
        }
        _micBit = nextMicBit;
        TapeProcessMicBit(_micBit);
        _beeperLevel = (byte)((_micBit != 0 ? 1 : 0) | (nextEarBit != 0 ? 2 : 0));

        if (_earBit != 0)
        {
            if (nextEarBit == 0)
            {
                _earBitChangedFrom1Tacts = _tacts;
                _earBit = 0;
            }
        }
        else if (nextEarBit != 0)
        {
            _earBitChangedFrom0Tacts = _tacts;
            _earBit = 1;
        }
    }
}
