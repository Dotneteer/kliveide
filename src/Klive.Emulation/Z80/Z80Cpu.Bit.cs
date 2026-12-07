// Ported from the current Klive IDE's src/emu/z80/wasm/z80.c ("Bit instruction implementations",
// the indexed bit instructions and the `bitOps` and `indexedBitOps` jump tables), commit
// f0f84414ca (ZX Spectrum 48K plan, N2). The C core writes each of the 512 operations as a function,
// most of them from a macro; here each macro family is one method that decodes the opcode's bits:
// bits 0-2 the register (B, C, D, E, H, L, (HL), A), bits 3-5 the shift or the bit number.

namespace Klive.Emulation.Z80;

public sealed partial class Z80Cpu<TBus>
{
    private void ExecuteBitOp(byte opCode)
    {
        var register = opCode & 0x07;
        var bit = (opCode >> 3) & 0x07;
        switch (opCode >> 6)
        {
            case 0:
                /* bit00RlcB ... bit3fSrlA */
                if (register == 6)
                {
                    var value = Shift8(bit, ReadMemory(HL));
                    TactPlus1WithAddress(HL);
                    WriteMemory(HL, value);
                }
                else
                {
                    SetReg8(register, Shift8(bit, GetReg8(register)));
                }
                break;

            case 1:
                /* bit40Bit0B ... bit7fBit7A (DEFINE_BIT_REG_OP, DEFINE_BIT_MEM_OP) */
                if (register == 6)
                {
                    var value = ReadMemory(HL);
                    TactPlus1WithAddress(HL);
                    Bit8(bit, value, WH);
                }
                else
                {
                    var value = GetReg8(register);
                    Bit8(bit, value, value);
                }
                break;

            case 2:
                /* bit80Res0B ... bitBfRes7A (DEFINE_RES_REG_OP, DEFINE_RES_MEM_OP) */
                if (register == 6)
                {
                    var value = (byte)(ReadMemory(HL) & ~(1 << bit));
                    TactPlus1WithAddress(HL);
                    WriteMemory(HL, value);
                }
                else
                {
                    SetReg8(register, (byte)(GetReg8(register) & ~(1 << bit)));
                }
                break;

            default:
                /* bitC0Set0B ... bitFfSet7A (DEFINE_SET_REG_OP, DEFINE_SET_MEM_OP) */
                if (register == 6)
                {
                    var value = (byte)(ReadMemory(HL) | (1 << bit));
                    TactPlus1WithAddress(HL);
                    WriteMemory(HL, value);
                }
                else
                {
                    SetReg8(register, (byte)(GetReg8(register) | (1 << bit)));
                }
                break;
        }
    }

    /* The indexed bit operations, at WZ (IX+d or IY+d); a register operand also gets the result */
    private void ExecuteIndexedBitOp(byte opCode)
    {
        var register = opCode & 0x07;
        var bit = (opCode >> 3) & 0x07;
        byte value;
        switch (opCode >> 6)
        {
            case 0:
                /* xbit00RlcB ... xbit3fSrlA (DEFINE_INDEXED_BIT_SHIFT_REG_OP, _MEM_OP) */
                value = Shift8(bit, ReadMemory(WZ));
                break;

            case 1:
                /* xbit40Bit0 ... xbit78Bit7 (DEFINE_INDEXED_BIT_OP): every register form is the same */
                value = ReadMemory(WZ);
                TactPlus1WithAddress(WZ);
                Bit8(bit, value, WH);
                return;

            case 2:
                /* xbit80Res0B ... xbitBfRes7A (DEFINE_INDEXED_RES_REG_OP, _MEM_OP) */
                value = (byte)(ReadMemory(WZ) & ~(1 << bit));
                break;

            default:
                /* xbitC0Set0B ... xbitFfSet7A (DEFINE_INDEXED_SET_REG_OP, _MEM_OP) */
                value = (byte)(ReadMemory(WZ) | (1 << bit));
                break;
        }
        TactPlus1WithAddress(WZ);
        if (register != 6)
        {
            SetReg8(register, value);
        }
        WriteMemory(WZ, value);
    }

    /* rlc8, rrc8, rl8, rr8, sla8, sra8, sll8, srl8 by the opcode's bits 3-5 */
    private byte Shift8(int operation, byte value) => operation switch
    {
        0 => Rlc8(value),
        1 => Rrc8(value),
        2 => Rl8(value),
        3 => Rr8(value),
        4 => Sla8(value),
        5 => Sra8(value),
        6 => Sll8(value),
        _ => Srl8(value),
    };

    /* B, C, D, E, H, L, A by the opcode's bits 0-2; 6, (HL), is never passed */
    private byte GetReg8(int register) => register switch
    {
        0 => B,
        1 => C,
        2 => D,
        3 => E,
        4 => H,
        5 => L,
        _ => A,
    };

    private void SetReg8(int register, byte value)
    {
        switch (register)
        {
            case 0: B = value; break;
            case 1: C = value; break;
            case 2: D = value; break;
            case 3: E = value; break;
            case 4: H = value; break;
            case 5: L = value; break;
            default: A = value; break;
        }
    }
}
