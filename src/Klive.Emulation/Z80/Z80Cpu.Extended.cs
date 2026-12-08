// Ported from the current Klive IDE's src/emu/z80/wasm/z80.c ("Extended instruction
// implementations", "Z80N extended instruction implementations", the `extendedOps` jump table
// and `getExtendedOperation`), commit f0f84414ca (ZX Spectrum 48K plan, N2). The T80N variants
// of the Next's CPU (Z80_T80N, D1-D8) are not ported: they come with the Next.

namespace Klive.Emulation.Z80;

public sealed partial class Z80Cpu<TBus>
{
    private void ExecuteExtendedOp(byte opCode)
    {
        if (Z80NMode && ExecuteZ80NOp(opCode))
        {
            return;
        }

        switch (opCode)
        {
            // 0x40-0x4f
            case 0x40: B = ExtIn(); break;
            case 0x41: ExtOutFrom(B); break;
            case 0x42: TactPlus7WithAddress(IR); Sbc16FromHl(BC); break;
            case 0x43: Store16(C, B); break;
            case 0x44: Ext44Neg(); break;
            case 0x45: Ext45Retn(); break;
            case 0x46: InterruptMode = 0; break;
            case 0x47: TactPlus1WithAddress(IR); I = A; break;
            case 0x48: C = ExtIn(); break;
            case 0x49: ExtOutFrom(C); break;
            case 0x4a: TactPlus7WithAddress(IR); Adc16ToHl(BC); break;
            case 0x4b: ExtLoadPairFromAddr(ref _bc); break;
            case 0x4c: Ext44Neg(); break;
            case 0x4d: Ext45Retn(); break;
            case 0x4e: InterruptMode = 0; break;
            case 0x4f: TactPlus1WithAddress(IR); R = A; break;

            // 0x50-0x5f
            case 0x50: D = ExtIn(); break;
            case 0x51: ExtOutFrom(D); break;
            case 0x52: TactPlus7WithAddress(IR); Sbc16FromHl(DE); break;
            case 0x53: Store16(E, D); break;
            case 0x54: Ext44Neg(); break;
            case 0x55: Ext45Retn(); break;
            case 0x56: InterruptMode = 1; break;
            case 0x57: Ext57LdAI(); break;
            case 0x58: E = ExtIn(); break;
            case 0x59: ExtOutFrom(E); break;
            case 0x5a: TactPlus7WithAddress(IR); Adc16ToHl(DE); break;
            case 0x5b: ExtLoadPairFromAddr(ref _de); break;
            case 0x5c: Ext44Neg(); break;
            case 0x5d: Ext45Retn(); break;
            case 0x5e: InterruptMode = 2; break;
            case 0x5f: Ext5fLdAR(); break;

            // 0x60-0x6f
            case 0x60: H = ExtIn(); break;
            case 0x61: ExtOutFrom(H); break;
            case 0x62: TactPlus7WithAddress(IR); Sbc16FromHl(HL); break;
            case 0x63: Store16(L, H); break;
            case 0x64: Ext44Neg(); break;
            case 0x65: Ext45Retn(); break;
            case 0x66: InterruptMode = 0; break;
            case 0x67: Ext67Rrd(); break;
            case 0x68: L = ExtIn(); break;
            case 0x69: ExtOutFrom(L); break;
            case 0x6a: TactPlus7WithAddress(IR); Adc16ToHl(HL); break;
            case 0x6b: ExtLoadPairFromAddr(ref _hl); break;
            case 0x6c: Ext44Neg(); break;
            case 0x6d: Ext45Retn(); break;
            case 0x6e: InterruptMode = 0; break;
            case 0x6f: Ext6fRld(); break;

            // 0x70-0x7f
            case 0x70: _ = ExtIn(); break;
            case 0x71: ExtOutFrom(0); break;
            case 0x72: TactPlus7WithAddress(IR); Sbc16FromHl(_sp); break;
            case 0x73: Store16(Lo(_sp), Hi(_sp)); break;
            case 0x74: Ext44Neg(); break;
            case 0x75: Ext45Retn(); break;
            case 0x76: InterruptMode = 1; break;
            case 0x77: break;
            case 0x78: A = ExtIn(); break;
            case 0x79: ExtOutFrom(A); break;
            case 0x7a: TactPlus7WithAddress(IR); Adc16ToHl(_sp); break;
            case 0x7b: Ext7bLdSpAddr(); break;
            case 0x7c: Ext44Neg(); break;
            case 0x7d: Ext45Retn(); break;
            case 0x7e: InterruptMode = 2; break;
            case 0x7f: break;

            // 0xa0-0xaf
            case 0xa0: ExtLdiCore(1, false); break;
            case 0xa1: ExtCpiCore(1, false); break;
            case 0xa2: ExtIniCore(1, false); break;
            case 0xa3: ExtOutiCore(1, false); break;
            case 0xa8: ExtLdiCore(-1, false); break;
            case 0xa9: ExtCpiCore(-1, false); break;
            case 0xaa: ExtIniCore(-1, false); break;
            case 0xab: ExtOutiCore(-1, false); break;

            // 0xb0-0xbf
            case 0xb0: ExtLdiCore(1, true); break;
            case 0xb1: ExtCpiCore(1, true); break;
            case 0xb2: ExtIniCore(1, true); break;
            case 0xb3: ExtOutiCore(1, true); break;
            case 0xb8: ExtLdiCore(-1, true); break;
            case 0xb9: ExtCpiCore(-1, true); break;
            case 0xba: ExtIniCore(-1, true); break;
            case 0xbb: ExtOutiCore(-1, true); break;

            // Every other ED opcode is a NOP
            default: break;
        }
    }

    /* extInTo and ext70InC: IN r,(C), its flags (IN_C_FLAGS) and WZ */
    private byte ExtIn()
    {
        WZ = (ushort)(BC + 1);
        var value = ReadPort(BC);
        F = (byte)((F & Z80Flags.C) | Sz53Flags(value));
        return value;
    }

    private void ExtOutFrom(byte value)
    {
        WritePort(BC, value);
        WZ = (ushort)(BC + 1);
    }

    private byte LdAIRFlags(byte value) => (byte)((F & Z80Flags.C) | Sz53Flags(value) | (Iff2 ? Z80Flags.PV : 0));

    private void ExtLoadPairFromAddr(ref RegisterPair pair)
    {
        var address = ReadU16Le();
        pair.Low = ReadMemory(address);
        WZ = (ushort)(address + 1);
        pair.High = ReadMemory(WZ);
    }

    private void Ext44Neg()
    {
        var value = A;
        A = 0;
        Sub8FromA(value);
    }

    private void Ext45Retn()
    {
        Iff1 = Iff2;
        RetnExecuted = true;
        RetCore();
        _bus.AfterRetn(this);
    }

    private void Ext57LdAI()
    {
        TactPlus1WithAddress(IR);
        A = I;
        F = LdAIRFlags(A);
        AfterLdAIR = true;
    }

    private void Ext5fLdAR()
    {
        TactPlus1WithAddress(IR);
        A = R;
        F = LdAIRFlags(A);
        AfterLdAIR = true;
    }

    private void Ext67Rrd()
    {
        var value = ReadMemory(HL);
        TactPlus4WithAddress(HL);
        WriteMemory(HL, (byte)((A << 4) | (value >> 4)));
        A = (byte)((A & 0xf0) | (value & 0x0f));
        F = (byte)((F & Z80Flags.C) | Sz53PvFlags(A));
        WZ = (ushort)(HL + 1);
    }

    private void Ext6fRld()
    {
        var value = ReadMemory(HL);
        TactPlus4WithAddress(HL);
        WriteMemory(HL, (byte)((value << 4) | (A & 0x0f)));
        A = (byte)((A & 0xf0) | (value >> 4));
        F = (byte)((F & Z80Flags.C) | Sz53PvFlags(A));
        WZ = (ushort)(HL + 1);
    }

    private void Ext7bLdSpAddr()
    {
        var address = ReadU16Le();
        var low = ReadMemory(address);
        WZ = (ushort)(address + 1);
        _sp = Pair(ReadMemory(WZ), low);
    }

    private void ExtLdiCore(int delta, bool repeat)
    {
        var value = ReadMemory(HL);
        WriteMemory(DE, value);
        TactPlus2WithAddress(DE);
        BC--;
        var flagsValue = (byte)(value + A);
        F = (byte)((F & (Z80Flags.C | Z80Flags.Z | Z80Flags.S)) | (BC != 0 ? Z80Flags.PV : 0) |
            (flagsValue & Z80Flags.R3) | ((flagsValue & 0x02) != 0 ? Z80Flags.R5 : 0));
        if (repeat && BC != 0)
        {
            TactPlus5WithAddress(DE);
            _pc -= 2;
            WZ = (ushort)(_pc + 1);
        }
        HL = (ushort)(HL + delta);
        DE = (ushort)(DE + delta);
    }

    private void ExtCpiCore(int delta, bool repeat)
    {
        var value = ReadMemory(HL);
        var result = (byte)(A - value);
        var flags = (byte)((F & Z80Flags.C) | Z80Flags.N | (result & Z80Flags.S));
        TactPlus5WithAddress(HL);
        BC--;
        if (BC != 0) flags |= Z80Flags.PV;
        if (result == 0) flags |= Z80Flags.Z;
        if (((A ^ value ^ result) & 0x10) != 0) flags |= Z80Flags.H;
        if ((flags & Z80Flags.H) != 0) result--;
        flags |= (byte)((result & Z80Flags.R3) | ((result & 0x02) != 0 ? Z80Flags.R5 : 0));
        F = flags;
        if (repeat && (F & (Z80Flags.PV | Z80Flags.Z)) == Z80Flags.PV)
        {
            TactPlus5WithAddress(HL);
            _pc -= 2;
            WZ = (ushort)(_pc + 1);
        }
        else
        {
            WZ = (ushort)(WZ + delta);
        }
        HL = (ushort)(HL + delta);
    }

    private void ExtIniCore(int delta, bool repeat)
    {
        TactPlus1WithAddress(IR);
        var value = ReadPort(BC);
        WriteMemory(HL, value);
        WZ = (ushort)(BC + delta);
        B--;
        var flagsValue = (byte)(value + C + delta);
        F = (byte)(((value & 0x80) != 0 ? Z80Flags.N : 0) |
            (flagsValue < value ? Z80Flags.H | Z80Flags.C : 0) |
            (ParityFlag((byte)((flagsValue & 0x07) ^ B)) != 0 ? Z80Flags.PV : 0) |
            Sz53Flags(B));
        if (repeat && B != 0)
        {
            TactPlus5WithAddress(HL);
            _pc -= 2;
        }
        HL = (ushort)(HL + delta);
    }

    private void ExtOutiCore(int delta, bool repeat)
    {
        TactPlus1WithAddress(IR);
        var value = ReadMemory(HL);
        B--;
        WZ = (ushort)(BC + delta);
        WritePort(BC, value);
        HL = (ushort)(HL + delta);
        var flagsValue = (byte)(value + L);
        F = (byte)(((value & 0x80) != 0 ? Z80Flags.N : 0) |
            (flagsValue < value ? Z80Flags.H | Z80Flags.C : 0) |
            (ParityFlag((byte)((flagsValue & 0x07) ^ B)) != 0 ? Z80Flags.PV : 0) |
            Sz53Flags(B));
        if (repeat && B != 0)
        {
            TactPlus5WithAddress(HL);
            _pc -= 2;
        }
    }

    // -------------------------------------------------------------------------------------------
    // Z80N extended instructions (getExtendedOperation with z80nMode on)
    // -------------------------------------------------------------------------------------------

    private bool ExecuteZ80NOp(byte opCode)
    {
        switch (opCode)
        {
            case 0x23: A = (byte)((A << 4) | (A >> 4)); break;
            case 0x24: Z80n24MirrorA(); break;
            case 0x27: F = (byte)(Z80Flags.H | Sz53PvFlags((byte)(A & FetchCodeByte()))); break;
            case 0x28: Z80n28Bsla(); break;
            case 0x29: Z80n29Bsra(); break;
            case 0x2a: Z80n2aBsrl(); break;
            case 0x2b: Z80n2bBsrf(); break;
            case 0x2c: Z80n2cBrlc(); break;
            case 0x30: DE = (ushort)(D * E); break;
            /* ADD HL/DE/BC,A clear carry; other flags stay */
            case 0x31: HL = (ushort)(HL + A); F = (byte)(F & ~Z80Flags.C); break;
            case 0x32: DE = (ushort)(DE + A); F = (byte)(F & ~Z80Flags.C); break;
            case 0x33: BC = (ushort)(BC + A); F = (byte)(F & ~Z80Flags.C); break;
            case 0x34: HL = (ushort)(HL + ReadU16Le()); TactPlusN(2); break;
            case 0x35: DE = (ushort)(DE + ReadU16Le()); TactPlusN(2); break;
            case 0x36: BC = (ushort)(BC + ReadU16Le()); TactPlusN(2); break;
            case 0x8a: Z80n8aPushNN(); break;
            case 0x90: Z80n90Outinb(); break;
            case 0x91: Z80n91NextregN(); break;
            case 0x92: Z80n92NextregA(); break;
            case 0x93: Z80n93Pixeldn(); break;
            case 0x94: Z80n94Pixelad(); break;
            case 0x95: A = (byte)(0x80 >> (E & 0x07)); break;
            case 0x98: Z80n98JpC(); break;
            case 0xa4: Z80nLdXCore(1); break;
            case 0xa5: Z80nA5Ldws(); break;
            case 0xac: Z80nLdXCore(-1); break;
            case 0xb4: Z80nB4Ldirx(); break;
            case 0xb7: Z80nB7Ldpirx(); break;
            case 0xbc: Z80nBcLddrx(); break;
            default: return false;
        }
        return true;
    }

    private void Z80n24MirrorA()
    {
        var value = A;
        value = (byte)(((value & 0xf0) >> 4) | ((value & 0x0f) << 4));
        value = (byte)(((value & 0xcc) >> 2) | ((value & 0x33) << 2));
        A = (byte)(((value & 0xaa) >> 1) | ((value & 0x55) << 1));
    }

    private void Z80n28Bsla()
    {
        var shiftAmount = B & 0x1f;
        if (shiftAmount == 0) return;
        DE = shiftAmount >= 0x10 ? (ushort)0 : (ushort)(DE << shiftAmount);
    }

    private void Z80n29Bsra()
    {
        var shiftAmount = B & 0x1f;
        var signSet = (DE & 0x8000) != 0;
        if (shiftAmount == 0) return;
        if (shiftAmount >= 15)
        {
            DE = signSet ? (ushort)0xffff : (ushort)0x0000;
            return;
        }
        DE = (ushort)((DE >> shiftAmount) | (signSet ? 0xffff << (15 - shiftAmount) : 0));
    }

    private void Z80n2aBsrl()
    {
        var shiftAmount = B & 0x1f;
        if (shiftAmount == 0) return;
        DE = shiftAmount >= 0x10 ? (ushort)0 : (ushort)(DE >> shiftAmount);
    }

    private void Z80n2bBsrf()
    {
        var shiftAmount = B & 0x1f;
        if (shiftAmount == 0) return;
        DE = shiftAmount >= 0x10 ? (ushort)0xffff : (ushort)((DE >> shiftAmount) | (0xffff << (16 - shiftAmount)));
    }

    private void Z80n2cBrlc()
    {
        var rolls = B & 0x0f;
        if (rolls == 0) return;
        DE = (ushort)((DE << rolls) | (DE >> (16 - rolls)));
    }

    private void Z80n8aPushNN()
    {
        _sp--;
        WriteMemory(_sp, FetchCodeByte());
        _sp--;
        WriteMemory(_sp, FetchCodeByte());
        TactPlusN(3);
    }

    private void Z80n90Outinb()
    {
        TactPlus1WithAddress(IR);
        var value = ReadMemory(HL);
        WritePort(BC, value);
        HL++;
    }

    /*
     * After their operands, both NEXTREGs run two more M-cycles that the T80N's microcode leaves as
     * bus read cycles, so they are timed as reads: 3 T each. Nothing is read or logged. The write
     * happens in the first of them.
     */
    private void Z80n91NextregN()
    {
        var reg = FetchCodeByte();
        var value = FetchCodeByte();
        _bus.DelayMemoryRead(this, _pc);
        TbBlueOut(reg, value);
        _bus.DelayMemoryRead(this, _pc); /* 20 T in all */
    }

    private void Z80n92NextregA()
    {
        var reg = FetchCodeByte();
        /* 17 T in all */
        _bus.DelayMemoryRead(this, _pc);
        TbBlueOut(reg, A);
        _bus.DelayMemoryRead(this, _pc);
    }

    private void Z80n93Pixeldn()
    {
        /* The pixel row y = H4H3 L7L6L5 H2H1H0 counts up by one and wraps from 255 to 0; H7-H5 and
           L4-L0 stay */
        var y = (byte)((((H >> 3) & 0x03) << 6) | (((L >> 5) & 0x07) << 3) | (H & 0x07));
        y++;
        H = (byte)((H & 0xe0) | (((y >> 6) & 0x03) << 3) | (y & 0x07));
        L = (byte)((((y >> 3) & 0x07) << 5) | (L & 0x1f));
    }

    private void Z80n94Pixelad()
    {
        HL = (ushort)(0x4000 + ((D & 0xc0) << 5) + ((D & 0x07) << 8) + ((D & 0x38) << 2) + (E >> 3));
    }

    private void Z80n98JpC()
    {
        _pc = (ushort)((_pc & 0xc000) | (ReadPort(BC) << 6));
        WZ = _pc;
        TactPlusN(1);
    }

    private void Z80nLdXCore(int delta)
    {
        var value = ReadMemory(HL);
        if (value != A)
        {
            WriteMemory(DE, value);
        }
        else
        {
            TactPlusN(3);
        }
        TactPlus2WithAddress(DE);
        BC--;
        DE++;
        HL = (ushort)(HL + delta);
    }

    private void Z80nA5Ldws()
    {
        var value = ReadMemory(HL);
        WriteMemory(DE, value);
        L++;
        /* INC D's flags, but without PreserveC: carry out of D + 1 */
        var d = D;
        D = Inc8(d);
        F = (byte)((F & ~Z80Flags.C) | (d == 0xff ? Z80Flags.C : 0));
    }

    private void Z80nB4Ldirx()
    {
        Z80nLdXCore(1);
        if (BC != 0)
        {
            TactPlus5WithAddress(DE);
            _pc -= 2;
        }
    }

    private void Z80nB7Ldpirx()
    {
        var sourceAddress = (ushort)((HL & ~0x07) | (E & 0x07));
        if (B != 0 || C != 1) WZ = _pc;
        var value = ReadMemory(sourceAddress);
        if (value != A)
        {
            WriteMemory(DE, value);
        }
        else
        {
            TactPlusN(3);
        }
        TactPlus2WithAddress(DE);
        BC--;
        if (BC != 0)
        {
            TactPlus5WithAddress(DE);
            _pc -= 2;
        }
        DE++;
    }

    private void Z80nBcLddrx()
    {
        Z80nLdXCore(-1);
        if (BC != 0)
        {
            TactPlus5WithAddress(DE);
            _pc -= 2;
        }
    }
}
