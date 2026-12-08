// Ported from the current Klive IDE's src/emu/z80/wasm/z80.c ("Standard instruction
// implementations" and the `standardOps` jump table), commit f0f84414ca (ZX Spectrum 48K plan,
// N2). The jump table is a switch in the table's order; the one-line operations are written in
// it, the others are methods named after their C functions.

namespace Klive.Emulation.Z80;

public sealed partial class Z80Cpu<TBus>
{
    private void ExecuteStandardOp(byte opCode)
    {
        switch (opCode)
        {
            // 0x00-0x0f
            case 0x00: break;
            case 0x01: BC = ReadU16Le(); break;
            case 0x02: Op02LdBcA(); break;
            case 0x03: BC++; TactPlus2WithAddress(IR); break;
            case 0x04: B = Inc8(B); break;
            case 0x05: B = Dec8(B); break;
            case 0x06: B = FetchCodeByte(); break;
            case 0x07: Op07Rlca(); break;
            case 0x08: (_af, _afAlt) = (_afAlt, _af); break;
            case 0x09: TactPlus7WithAddress(IR); AddHl(BC); break;
            case 0x0a: WZ = (ushort)(BC + 1); A = ReadMemory(BC); break;
            case 0x0b: BC--; TactPlus2WithAddress(IR); break;
            case 0x0c: C = Inc8(C); break;
            case 0x0d: C = Dec8(C); break;
            case 0x0e: C = FetchCodeByte(); break;
            case 0x0f: Op0fRrca(); break;

            // 0x10-0x1f
            case 0x10: Op10Djnz(); break;
            case 0x11: DE = ReadU16Le(); break;
            case 0x12: WriteMemory(DE, A); WH = A; break;
            case 0x13: DE++; TactPlus2WithAddress(IR); break;
            case 0x14: D = Inc8(D); break;
            case 0x15: D = Dec8(D); break;
            case 0x16: D = FetchCodeByte(); break;
            case 0x17: Op17Rla(); break;
            case 0x18: RelativeJump(FetchCodeByte()); break;
            case 0x19: TactPlus7WithAddress(IR); AddHl(DE); break;
            case 0x1a: WZ = (ushort)(DE + 1); A = ReadMemory(DE); break;
            case 0x1b: DE--; TactPlus2WithAddress(IR); break;
            case 0x1c: E = Inc8(E); break;
            case 0x1d: E = Dec8(E); break;
            case 0x1e: E = FetchCodeByte(); break;
            case 0x1f: Op1fRra(); break;

            // 0x20-0x2f
            case 0x20: JrIf((F & Z80Flags.Z) == 0); break;
            case 0x21: HL = ReadU16Le(); break;
            case 0x22: Store16(L, H); break;
            case 0x23: HL++; TactPlus2WithAddress(IR); break;
            case 0x24: H = Inc8(H); break;
            case 0x25: H = Dec8(H); break;
            case 0x26: H = FetchCodeByte(); break;
            case 0x27: Op27Daa(); break;
            case 0x28: JrIf((F & Z80Flags.Z) != 0); break;
            case 0x29: TactPlus7WithAddress(IR); AddHl(HL); break;
            case 0x2a: Op2aLdHlAddr(); break;
            case 0x2b: HL--; TactPlus2WithAddress(IR); break;
            case 0x2c: L = Inc8(L); break;
            case 0x2d: L = Dec8(L); break;
            case 0x2e: L = FetchCodeByte(); break;
            case 0x2f: Op2fCpl(); break;

            // 0x30-0x3f
            case 0x30: JrIf((F & Z80Flags.C) == 0); break;
            case 0x31: _sp = ReadU16Le(); break;
            case 0x32: Op32LdAddrA(); break;
            case 0x33: _sp++; TactPlus2WithAddress(IR); break;
            case 0x34: Op34IncHlPtr(); break;
            case 0x35: Op35DecHlPtr(); break;
            case 0x36: WriteMemory(HL, FetchCodeByte()); break;
            case 0x37: Op37Scf(); break;
            case 0x38: JrIf((F & Z80Flags.C) != 0); break;
            case 0x39: TactPlus7WithAddress(IR); AddHl(_sp); break;
            case 0x3a: WZ = ReadU16Le(); A = ReadMemory(WZ); WZ++; break;
            case 0x3b: _sp--; TactPlus2WithAddress(IR); break;
            case 0x3c: A = Inc8(A); break;
            case 0x3d: A = Dec8(A); break;
            case 0x3e: A = FetchCodeByte(); break;
            case 0x3f: Op3fCcf(); break;

            // 0x40-0x4f
            case 0x40: break;
            case 0x41: B = C; break;
            case 0x42: B = D; break;
            case 0x43: B = E; break;
            case 0x44: B = H; break;
            case 0x45: B = L; break;
            case 0x46: B = ReadMemory(HL); break;
            case 0x47: B = A; break;
            case 0x48: C = B; break;
            case 0x49: break;
            case 0x4a: C = D; break;
            case 0x4b: C = E; break;
            case 0x4c: C = H; break;
            case 0x4d: C = L; break;
            case 0x4e: C = ReadMemory(HL); break;
            case 0x4f: C = A; break;

            // 0x50-0x5f
            case 0x50: D = B; break;
            case 0x51: D = C; break;
            case 0x52: break;
            case 0x53: D = E; break;
            case 0x54: D = H; break;
            case 0x55: D = L; break;
            case 0x56: D = ReadMemory(HL); break;
            case 0x57: D = A; break;
            case 0x58: E = B; break;
            case 0x59: E = C; break;
            case 0x5a: E = D; break;
            case 0x5b: break;
            case 0x5c: E = H; break;
            case 0x5d: E = L; break;
            case 0x5e: E = ReadMemory(HL); break;
            case 0x5f: E = A; break;

            // 0x60-0x6f
            case 0x60: H = B; break;
            case 0x61: H = C; break;
            case 0x62: H = D; break;
            case 0x63: H = E; break;
            case 0x64: break;
            case 0x65: H = L; break;
            case 0x66: H = ReadMemory(HL); break;
            case 0x67: H = A; break;
            case 0x68: L = B; break;
            case 0x69: L = C; break;
            case 0x6a: L = D; break;
            case 0x6b: L = E; break;
            case 0x6c: L = H; break;
            case 0x6d: break;
            case 0x6e: L = ReadMemory(HL); break;
            case 0x6f: L = A; break;

            // 0x70-0x7f
            case 0x70: WriteMemory(HL, B); break;
            case 0x71: WriteMemory(HL, C); break;
            case 0x72: WriteMemory(HL, D); break;
            case 0x73: WriteMemory(HL, E); break;
            case 0x74: WriteMemory(HL, H); break;
            case 0x75: WriteMemory(HL, L); break;
            case 0x76: Op76Halt(); break;
            case 0x77: WriteMemory(HL, A); break;
            case 0x78: A = B; break;
            case 0x79: A = C; break;
            case 0x7a: A = D; break;
            case 0x7b: A = E; break;
            case 0x7c: A = H; break;
            case 0x7d: A = L; break;
            case 0x7e: A = ReadMemory(HL); break;
            case 0x7f: break;

            // 0x80-0xbf: the ALU with B, C, D, E, H, L, (HL), A
            case >= 0x80 and <= 0xbf: Alu8WithA(opCode >> 3, Reg8OrMemHl(opCode)); break;

            // 0xc0-0xcf
            case 0xc0: RetIf((F & Z80Flags.Z) == 0); break;
            case 0xc1: PopTo(ref _bc); break;
            case 0xc2: JpIf((F & Z80Flags.Z) == 0); break;
            case 0xc3: WZ = ReadU16Le(); _pc = WZ; break;
            case 0xc4: CallIf((F & Z80Flags.Z) == 0); break;
            case 0xc5: PushPair(_bc); break;
            case 0xc6: Add8ToA(FetchCodeByte()); break;
            case 0xc7: RstCore(0x0000); break;
            case 0xc8: RetIf((F & Z80Flags.Z) != 0); break;
            case 0xc9: RetCore(); break;
            case 0xca: JpIf((F & Z80Flags.Z) != 0); break;
            case 0xcb: break;
            case 0xcc: CallIf((F & Z80Flags.Z) != 0); break;
            case 0xcd: WZ = ReadU16Le(); CallCore(); break;
            case 0xce: Adc8ToA(FetchCodeByte()); break;
            case 0xcf: RstCore(0x0008); break;

            // 0xd0-0xdf
            case 0xd0: RetIf((F & Z80Flags.C) == 0); break;
            case 0xd1: PopTo(ref _de); break;
            case 0xd2: JpIf((F & Z80Flags.C) == 0); break;
            case 0xd3: OpD3OutNA(); break;
            case 0xd4: CallIf((F & Z80Flags.C) == 0); break;
            case 0xd5: PushPair(_de); break;
            case 0xd6: Sub8FromA(FetchCodeByte()); break;
            case 0xd7: RstCore(0x0010); break;
            case 0xd8: RetIf((F & Z80Flags.C) != 0); break;
            case 0xd9: OpD9Exx(); break;
            case 0xda: JpIf((F & Z80Flags.C) != 0); break;
            case 0xdb: OpDbInAN(); break;
            case 0xdc: CallIf((F & Z80Flags.C) != 0); break;
            case 0xdd: break;
            case 0xde: Sbc8FromA(FetchCodeByte()); break;
            case 0xdf: RstCore(0x0018); break;

            // 0xe0-0xef
            case 0xe0: RetIf((F & Z80Flags.PV) == 0); break;
            case 0xe1: PopTo(ref _hl); break;
            case 0xe2: JpIf((F & Z80Flags.PV) == 0); break;
            case 0xe3: OpE3ExSpHl(); break;
            case 0xe4: CallIf((F & Z80Flags.PV) == 0); break;
            case 0xe5: PushPair(_hl); break;
            case 0xe6: And8WithA(FetchCodeByte()); break;
            case 0xe7: RstCore(0x0020); break;
            case 0xe8: RetIf((F & Z80Flags.PV) != 0); break;
            case 0xe9: _pc = HL; break;
            case 0xea: JpIf((F & Z80Flags.PV) != 0); break;
            case 0xeb: (_de, _hl) = (_hl, _de); break;
            case 0xec: CallIf((F & Z80Flags.PV) != 0); break;
            case 0xed: break;
            case 0xee: Xor8WithA(FetchCodeByte()); break;
            case 0xef: RstCore(0x0028); break;

            // 0xf0-0xff
            case 0xf0: RetIf((F & Z80Flags.S) == 0); break;
            case 0xf1: PopTo(ref _af); break;
            case 0xf2: JpIf((F & Z80Flags.S) == 0); break;
            case 0xf3: Iff1 = false; Iff2 = false; break;
            case 0xf4: CallIf((F & Z80Flags.S) == 0); break;
            case 0xf5: PushPair(_af); break;
            case 0xf6: Or8WithA(FetchCodeByte()); break;
            case 0xf7: RstCore(0x0030); break;
            case 0xf8: RetIf((F & Z80Flags.S) != 0); break;
            case 0xf9: TactPlus2WithAddress(IR); _sp = HL; break;
            case 0xfa: JpIf((F & Z80Flags.S) != 0); break;
            case 0xfb: Iff1 = true; Iff2 = true; EiBacklog = 2; break;
            case 0xfc: CallIf((F & Z80Flags.S) != 0); break;
            case 0xfd: break;
            case 0xfe: Cp8WithA(FetchCodeByte()); break;
            case 0xff: RstCore(0x0038); break;
        }
    }

    /* The register of an opcode's low three bits (B, C, D, E, H, L, (HL), A), as the C table lists
       them; 6 reads (HL) as data */
    private byte Reg8OrMemHl(int opCode) => (opCode & 0x07) switch
    {
        0 => B,
        1 => C,
        2 => D,
        3 => E,
        4 => H,
        5 => L,
        6 => ReadMemory(HL),
        _ => A,
    };

    /* op80AddAB ... opBfCpA: the ALU operation of bits 3-5 */
    private void Alu8WithA(int operation, byte value)
    {
        switch (operation & 0x07)
        {
            case 0: Add8ToA(value); break;
            case 1: Adc8ToA(value); break;
            case 2: Sub8FromA(value); break;
            case 3: Sbc8FromA(value); break;
            case 4: And8WithA(value); break;
            case 5: Xor8WithA(value); break;
            case 6: Or8WithA(value); break;
            default: Cp8WithA(value); break;
        }
    }

    /* op20JrNz, op28JrZ, op30JrNc, op38JrC */
    private void JrIf(bool condition)
    {
        var offset = FetchCodeByte();
        if (condition)
        {
            RelativeJump(offset);
        }
    }

    /* opC0RetNz ... opF8RetM */
    private void RetIf(bool condition)
    {
        TactPlus1WithAddress(IR);
        if (condition) RetCore();
    }

    /* opC2JpNz ... opFaJpM */
    private void JpIf(bool condition)
    {
        WZ = ReadU16Le();
        if (condition) _pc = WZ;
    }

    /* opC4CallNz ... opFcCallM */
    private void CallIf(bool condition)
    {
        WZ = ReadU16Le();
        if (condition) CallCore();
    }

    private void Op02LdBcA()
    {
        WriteMemory(BC, A);
        WZ = Pair(A, Lo((ushort)(BC + 1)));
    }

    private void Op07Rlca()
    {
        var a = A;
        var carry = (a & 0x80) != 0 ? Z80Flags.C : 0;
        A = (byte)((a << 1) | (a >> 7));
        F = (byte)((F & (Z80Flags.S | Z80Flags.Z | Z80Flags.PV)) | (A & (Z80Flags.R5 | Z80Flags.R3)) | carry);
    }

    private void Op0fRrca()
    {
        var a = A;
        var carry = (a & 0x01) != 0 ? Z80Flags.C : 0;
        A = (byte)((a >> 1) | (a << 7));
        F = (byte)((F & (Z80Flags.S | Z80Flags.Z | Z80Flags.PV)) | (A & (Z80Flags.R5 | Z80Flags.R3)) | carry);
    }

    private void Op10Djnz()
    {
        TactPlus1WithAddress(IR);
        var offset = FetchCodeByte();
        B--;
        if (B != 0)
        {
            RelativeJump(offset);
        }
    }

    private void Op17Rla()
    {
        var a = A;
        var carry = (a & 0x80) != 0 ? Z80Flags.C : 0;
        A = (byte)((a << 1) | (F & Z80Flags.C));
        F = (byte)((F & (Z80Flags.S | Z80Flags.Z | Z80Flags.PV)) | (A & (Z80Flags.R5 | Z80Flags.R3)) | carry);
    }

    private void Op1fRra()
    {
        var a = A;
        var carry = (a & 0x01) != 0 ? Z80Flags.C : 0;
        A = (byte)((a >> 1) | ((F & Z80Flags.C) != 0 ? 0x80 : 0));
        F = (byte)((F & (Z80Flags.S | Z80Flags.Z | Z80Flags.PV)) | (A & (Z80Flags.R5 | Z80Flags.R3)) | carry);
    }

    private void Op27Daa()
    {
        byte add = 0;
        var carry = (byte)(F & Z80Flags.C);
        if ((F & Z80Flags.H) != 0 || (A & 0x0f) > 9)
        {
            add = 6;
        }
        if (carry != 0 || A > 0x99)
        {
            add |= 0x60;
        }
        if (A > 0x99)
        {
            carry = Z80Flags.C;
        }
        if ((F & Z80Flags.N) != 0)
        {
            Sub8FromA(add);
        }
        else
        {
            Add8ToA(add);
        }
        F = (byte)((F & ~(Z80Flags.C | Z80Flags.PV)) | carry | ParityFlag(A));
    }

    private void Op2aLdHlAddr()
    {
        var address = ReadU16Le();
        WZ = (ushort)(address + 1);
        var low = ReadMemory(address);
        var high = ReadMemory(WZ);
        HL = Pair(high, low);
    }

    private void Op2fCpl()
    {
        A ^= 0xff;
        F = (byte)((F & (Z80Flags.C | Z80Flags.PV | Z80Flags.Z | Z80Flags.S)) | (A & (Z80Flags.R5 | Z80Flags.R3)) |
            Z80Flags.N | Z80Flags.H);
    }

    private void Op32LdAddrA()
    {
        var address = ReadU16Le();
        WL = (byte)(address + 1);
        WH = A;
        WriteMemory(address, A);
    }

    private void Op34IncHlPtr()
    {
        var value = ReadMemory(HL);
        TactPlus1WithAddress(HL);
        value = Inc8(value);
        WriteMemory(HL, value);
    }

    private void Op35DecHlPtr()
    {
        var value = ReadMemory(HL);
        TactPlus1WithAddress(HL);
        value = Dec8(value);
        WriteMemory(HL, value);
    }

    private void Op37Scf()
    {
        F = (byte)((F & (Z80Flags.S | Z80Flags.Z | Z80Flags.PV)) | Z80Flags.C);
        F = (byte)((F & ~(Z80Flags.R5 | Z80Flags.R3)) | (A & (Z80Flags.R5 | Z80Flags.R3)));
    }

    private void Op3fCcf()
    {
        F = (byte)((F & (Z80Flags.S | Z80Flags.Z | Z80Flags.PV)) | ((F & Z80Flags.C) != 0 ? Z80Flags.H : Z80Flags.C));
        F = (byte)((F & ~(Z80Flags.R5 | Z80Flags.R3)) | (A & (Z80Flags.R5 | Z80Flags.R3)));
    }

    private void OpD3OutNA()
    {
        var portLow = FetchCodeByte();
        var port = (ushort)((A << 8) | portLow);
        WH = A;
        WL = (byte)(portLow + 1);
        WritePort(port, A);
    }

    private void OpD9Exx()
    {
        (_bc, _bcAlt) = (_bcAlt, _bc);
        (_de, _deAlt) = (_deAlt, _de);
        (_hl, _hlAlt) = (_hlAlt, _hl);
    }

    private void OpDbInAN()
    {
        var port = (ushort)(FetchCodeByte() | (A << 8));
        A = ReadPort(port);
        WZ = (ushort)(port + 1);
    }

    private void OpE3ExSpHl()
    {
        var sp1 = (ushort)(_sp + 1);
        var tempL = ReadMemory(_sp);
        var tempH = ReadMemory(sp1);
        TactPlus1WithAddress(sp1);
        WriteMemory(sp1, H);
        WriteMemory(_sp, L);
        TactPlus2WithAddress(_sp);
        WL = tempL;
        WH = tempH;
        HL = WZ;
    }

    private void Op76Halt()
    {
        Halted = true;
        _pc--;
    }
}
