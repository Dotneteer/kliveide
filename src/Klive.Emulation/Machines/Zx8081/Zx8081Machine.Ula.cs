// Ported from the current Klive IDE's src/emu/machines/zx8081/wasm/zx8081/zx8081-ula.c, commit
// 9189b86a72 (ZX80 and ZX81 plan, N1), which comes from CLK's Machines/Sinclair/ZX8081/ZX8081.cpp (MIT;
// Copyright (c) 2015 Thomas Harte; the full notice is in Zx8081Machine.cs): the line timer, HSYNC and
// VSYNC, the ZX81's NMI generator and WAIT, the INT on A6 during a refresh, the character fetch at the
// refresh, and the ports.

using System.Runtime.CompilerServices;

namespace Klive.Emulation.Machines.Zx8081;

public sealed partial class Zx8081Machine
{
    /* The line timing, in tacts */
    private const int LineTacts = 207;
    private const int HsyncStartZx81 = 16;
    private const int HsyncEndZx81 = 32;
    private const int HsyncStartZx80 = 13;
    private const int HsyncEndZx80 = 33;

    /* The model's ULA, and its ROM */
    private bool _isZx81 = true;
    private bool _romIsZx81 = true;

    /* The line timer. The ZX81 wraps it every 207 T; the ZX80's runs on until an INT acknowledge. */
    private int _hcounter;
    /* The next timer value at which something happens: HSYNC's start or end, the ZX81's wrap */
    private int _nextUlaEvent;
    private int _hsyncStart = HsyncStartZx81;
    private int _hsyncEnd = HsyncEndZx81;

    /* The character row's line (0-7): counts HSYNCs, reset by an OUT while the NMI generator is off */
    private int _lineCounter;

    /* The ZX81's NMI generator: on with OUT ($FE), off with OUT ($FD) */
    private bool _nmiEnabled;
    /* The NMI line, asserted during HSYNC while the generator is on */
    private bool _nmiLine;
    /* The NMI edge, latched until the CPU acknowledges it: the Z80's NMI is edge-triggered */
    private bool _nmiLatched;

    /* The INT the ULA raises for the next instruction boundary, and this instruction's candidate */
    private bool _intPending;
    private bool _intCandidateValid;
    private long _intCandidateEndTact;

    private void UlaComputeNextEvent()
    {
        if (_hcounter < _hsyncStart)
        {
            _nextUlaEvent = _hsyncStart;
        }
        else if (_hcounter < _hsyncEnd)
        {
            _nextUlaEvent = _hsyncEnd;
        }
        else
        {
            _nextUlaEvent = _isZx81 ? LineTacts : int.MaxValue;
        }
    }

    private void UlaReset()
    {
        (_hsyncStart, _hsyncEnd) = _isZx81 ? (HsyncStartZx81, HsyncEndZx81) : (HsyncStartZx80, HsyncEndZx80);
        _hcounter = 0;
        _lineCounter = 0;
        _nmiEnabled = false;
        _nmiLine = false;
        _nmiLatched = false;
        _intPending = false;
        _intCandidateValid = false;
        _m1Fetch = false;
        _hasLatchedVideoByte = false;
        UlaComputeNextEvent();
    }

    /* Advances the line timer tact by tact over `value` tacts the CPU's count already has, firing HSYNC's start and end */
    [MethodImpl(MethodImplOptions.NoInlining)]
    private void UlaStep(int value)
    {
        var tact = _cpu.Tacts - value;
        for (var i = 0; i < value; i++)
        {
            tact++;
            _hcounter++;
            if (_hcounter == _hsyncStart)
            {
                _hsync = true;
                _lineCounter = (_lineCounter + 1) & 7;
                if (_nmiEnabled)
                {
                    _nmiLine = true;
                    _nmiLatched = true;
                }
            }
            else if (_hcounter == _hsyncEnd)
            {
                _hsync = false;
                StartLine(tact);
                if (_nmiEnabled)
                {
                    _nmiLine = false;
                }
            }
            if (_isZx81 && _hcounter >= LineTacts)
            {
                _hcounter = 0;
            }
        }
        UlaComputeNextEvent();
    }

    /*
     * WAIT: while the NMI generator is on and its line is asserted, and the CPU is not halted, the ULA
     * holds WAIT, which stretches the machine cycle to the end of HSYNC. The delay hooks run before the
     * access; the real WAIT is sampled at T2, a difference of 2 T at most.
     */
    private void DrainWait()
    {
        while (_nmiEnabled && _nmiLine)
        {
            AdvanceTacts(1);
        }
    }

    internal void DelayMemory()
    {
        AdvanceTacts(3);
        if (!_cpu.Halted)
        {
            DrainWait();
        }
    }

    internal void DelayPort()
    {
        AdvanceTacts(4);
        if (!_cpu.Halted)
        {
            DrainWait();
        }
    }

    /*
     * The NMI acknowledge: two tacts in, WAIT holds it to the end of HSYNC. This makes the picture free of
     * jitter, since the CPU waits in HALT for this NMI. The core leaves HALT only after the acknowledge's
     * tacts, but the halt line is already released here, so the WAIT applies.
     */
    internal void DelayNmiAck()
    {
        AdvanceTacts(2);
        DrainWait();
        _nmiLatched = false;
        AdvanceTacts(2);
    }

    /* The INT acknowledge resets the line timer */
    internal void IntAck()
    {
        _hcounter = 1;
        UlaComputeNextEvent();
    }

    /*
     * Every refresh, with I:R before the increment:
     * - INT is wired to A6: when A6 is low, INT is asserted for the refresh. It takes effect only if the
     *   refresh ends the instruction, so the frame loop compares the tact counter with the candidate after
     *   the instruction.
     * - A latched display byte becomes 8 pixels: the character's row from (I & $FE) + code * 8 + line,
     *   inverted unless bit 7 of the code is set. In RAM the byte comes from the refresh address itself: the
     *   ULA substitutes A0-A8 for the ROM only, so RAM sees the CPU's own I:R. WRX hi-res relies on that.
     */
    internal void Refresh(ushort address)
    {
        if ((address & 0x40) == 0)
        {
            _intCandidateEndTact = _cpu.Tacts + 1;
            _intCandidateValid = true;
        }
        if (_hasLatchedVideoByte)
        {
            var code = _latchedVideoByte;
            var charAddress = (address & 0xfe00) | ((code & 0x3f) << 3) | _lineCounter;
            var pattern = charAddress < _ramBase ? _rom[charAddress & _romMask] : _ram[address & _ramMask];
            VideoOutputByte((byte)((code & 0x80) != 0 ? pattern : ~pattern));
            _hasLatchedVideoByte = false;
        }
    }

    /*
     * IN: only A0 is decoded. With A0 low, VSYNC starts (while the NMI generator is off), and the result is
     * the keyboard rows the high byte selects (bits 0-4, low when pressed), bit 5 set, bit 6 the TV standard
     * (0 on a ZX81 of the USA) and bit 7 the tape's signal. Other reads are $FF.
     */
    internal byte ReadPort(int address)
    {
        if ((address & 1) != 0)
        {
            return 0xff;
        }
        if (!_nmiEnabled)
        {
            VideoSetVsync(true);
        }
        var value = (~_keyboardSelectedLineValue[~(address >> 8) & 0xff] & 0x1f) | 0x20;
        if (!(_isZx81 && Model.IsNtsc))
        {
            value |= 0x40;
        }
        if (_tapeEar)
        {
            value |= 0x80;
        }
        return (byte)value;
    }

    /*
     * OUT: any port, of which only A0 and A1 are decoded. With the NMI generator off, the line counter
     * resets and VSYNC ends. A1 low turns the generator off, A0 low on (the ZX81's only); off also releases
     * WAIT.
     */
    internal void WritePort(int address)
    {
        if (!_nmiEnabled)
        {
            _lineCounter = 0;
            VideoSetVsync(false);
        }
        if ((address & 2) == 0)
        {
            _nmiEnabled = false;
            _nmiLine = false;
        }
        if ((address & 1) == 0)
        {
            _nmiEnabled = _isZx81;
        }
    }

    /* After every instruction: the TV's horizontal flywheel, the tape motor */
    private void AfterInstruction()
    {
        VideoCheckFlywheel();
        TapeAfterInstruction();
    }

    // For the tests
    internal int Hcounter => _hcounter;

    internal int LineCounter => _lineCounter;

    internal bool NmiEnabled => _nmiEnabled;
}
