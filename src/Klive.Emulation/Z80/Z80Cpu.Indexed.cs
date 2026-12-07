// Ported from the current Klive IDE's src/emu/z80/wasm/z80.c ("Indexed instruction
// implementations" and the `indexedOps` jump table), commit f0f84414ca (ZX Spectrum 48K plan,
// N2). The table's entries that are not indexed operations are the standard table's, so the
// switch hands those to it.

namespace Klive.Emulation.Z80;

public sealed partial class Z80Cpu<TBus>
{
    private void ExecuteIndexedOp(byte opCode)
    {
        ref var index = ref ActiveIndexPair();
        switch (opCode)
        {
            case 0x09: TactPlus7WithAddress(IR); index.Word = Add16(index.Word, BC); break;
            case 0x19: TactPlus7WithAddress(IR); index.Word = Add16(index.Word, DE); break;
            case 0x21: index.Low = FetchCodeByte(); index.High = FetchCodeByte(); break;
            case 0x22: Store16(index.Low, index.High); break;
            case 0x23: index.Word++; TactPlus2WithAddress(IR); break;
            case 0x24: index.High = Inc8(index.High); break;
            case 0x25: index.High = Dec8(index.High); break;
            case 0x26: index.High = FetchCodeByte(); break;
            case 0x29: TactPlus7WithAddress(IR); index.Word = Add16(index.Word, index.Word); break;
            case 0x2a: Idx2aLdXAddr(ref index); break;
            case 0x2b: index.Word--; TactPlus2WithAddress(IR); break;
            case 0x2c: index.Low = Inc8(index.Low); break;
            case 0x2d: index.Low = Dec8(index.Low); break;
            case 0x2e: index.Low = FetchCodeByte(); break;
            case 0x34: Idx34IncXPtr(); break;
            case 0x35: Idx35DecXPtr(); break;
            case 0x36: Idx36LdXPtrN(ref index); break;
            case 0x39: TactPlus7WithAddress(IR); index.Word = Add16(index.Word, _sp); break;

            case 0x44: B = index.High; break;
            case 0x45: B = index.Low; break;
            case 0x46: B = ReadMemory(ReadIndexedAddress()); break;
            case 0x4c: C = index.High; break;
            case 0x4d: C = index.Low; break;
            case 0x4e: C = ReadMemory(ReadIndexedAddress()); break;
            case 0x54: D = index.High; break;
            case 0x55: D = index.Low; break;
            case 0x56: D = ReadMemory(ReadIndexedAddress()); break;
            case 0x5c: E = index.High; break;
            case 0x5d: E = index.Low; break;
            case 0x5e: E = ReadMemory(ReadIndexedAddress()); break;

            case 0x60: index.High = B; break;
            case 0x61: index.High = C; break;
            case 0x62: index.High = D; break;
            case 0x63: index.High = E; break;
            case 0x65: index.High = index.Low; break;
            case 0x66: H = ReadMemory(ReadIndexedAddress()); break;
            case 0x67: index.High = A; break;
            case 0x68: index.Low = B; break;
            case 0x69: index.Low = C; break;
            case 0x6a: index.Low = D; break;
            case 0x6b: index.Low = E; break;
            case 0x6c: index.Low = index.High; break;
            case 0x6e: L = ReadMemory(ReadIndexedAddress()); break;
            case 0x6f: index.Low = A; break;

            case 0x70: WriteMemory(ReadIndexedAddress(), B); break;
            case 0x71: WriteMemory(ReadIndexedAddress(), C); break;
            case 0x72: WriteMemory(ReadIndexedAddress(), D); break;
            case 0x73: WriteMemory(ReadIndexedAddress(), E); break;
            case 0x74: WriteMemory(ReadIndexedAddress(), H); break;
            case 0x75: WriteMemory(ReadIndexedAddress(), L); break;
            case 0x77: WriteMemory(ReadIndexedAddress(), A); break;
            case 0x7c: A = index.High; break;
            case 0x7d: A = index.Low; break;
            case 0x7e: A = ReadMemory(ReadIndexedAddress()); break;

            /* idx84AddAXh ... idxBeCpXPtr: the ALU with XH, XL or (IX+d) */
            case >= 0x80 and <= 0xbf when (opCode & 0x07) == 4: Alu8WithA(opCode >> 3, index.High); break;
            case >= 0x80 and <= 0xbf when (opCode & 0x07) == 5: Alu8WithA(opCode >> 3, index.Low); break;
            case >= 0x80 and <= 0xbf when (opCode & 0x07) == 6:
                Alu8WithA(opCode >> 3, ReadMemory(ReadIndexedAddress()));
                break;

            case 0xe1: PopTo(ref index); break;
            case 0xe3: IdxE3ExSpX(ref index); break;
            case 0xe5: PushPair(index); break;
            case 0xe9: _pc = index.Word; break;
            case 0xf9: TactPlus2WithAddress(IR); _sp = index.Word; break;

            default: ExecuteStandardOp(opCode); break;
        }
    }

    private void Idx2aLdXAddr(ref RegisterPair index)
    {
        var address = ReadU16Le();
        index.Low = ReadMemory(address);
        WZ = (ushort)(address + 1);
        index.High = ReadMemory(WZ);
    }

    private void Idx34IncXPtr()
    {
        var address = ReadIndexedAddress();
        var value = ReadMemory(address);
        TactPlus1WithAddress(address);
        value = Inc8(value);
        WriteMemory(address, value);
    }

    private void Idx35DecXPtr()
    {
        var address = ReadIndexedAddress();
        var value = ReadMemory(address);
        TactPlus1WithAddress(address);
        value = Dec8(value);
        WriteMemory(address, value);
    }

    private void Idx36LdXPtrN(ref RegisterPair index)
    {
        var displacement = FetchCodeByte();
        WZ = (ushort)(index.Word + (sbyte)displacement);
        var value = FetchCodeByte();
        TactPlus2WithAddress(_pc);
        WriteMemory(WZ, value);
    }

    private void IdxE3ExSpX(ref RegisterPair index)
    {
        var sp1 = (ushort)(_sp + 1);
        var tempL = ReadMemory(_sp);
        var tempH = ReadMemory(sp1);
        TactPlus1WithAddress(sp1);
        WriteMemory(sp1, index.High);
        WriteMemory(_sp, index.Low);
        TactPlus2WithAddress(_sp);
        WL = tempL;
        WH = tempH;
        index.Word = WZ;
    }
}
