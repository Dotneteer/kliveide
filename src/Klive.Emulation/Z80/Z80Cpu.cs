// Ported from the current Klive IDE's src/emu/z80/wasm/z80.c ("Helpers", "CPU execution", the
// snooze and memory exports), commit 39eb6d58b4 (ZX Spectrum 48K plan, N2). The instructions are
// in the partial files beside it, one for each of the C file's sections.
//
// Not ported here: the T80N variant (Z80_T80N, the ZX Spectrum Next's CPU, which differs from a
// Zilog Z80 in a few flags and one instruction), the CMOS variant (Z80_CMOS, the Cambridge Z88),
// the benchmark-only switches, and the history and profile hooks. Their plans bring them; the
// places the C core calls a history or profile hook are marked "History:" and "Profile:".

using System.Runtime.CompilerServices;

namespace Klive.Emulation.Z80;

/// <summary>
/// A Z80 CPU that runs on the bus <typeparamref name="TBus"/>, one cycle at a time: an
/// instruction, one byte of a prefixed instruction, an interrupt acknowledge or a halted cycle.
/// </summary>
/// <typeparam name="TBus">The machine's bus. A struct, so its calls are inlined (N3).</typeparam>
public sealed partial class Z80Cpu<TBus> : Z80Core
    where TBus : struct, IZ80Bus
{
    private static readonly byte[] _sz53Flags = new byte[256];
    private static readonly byte[] _sz53PvFlags = new byte[256];

    private TBus _bus;

    static Z80Cpu()
    {
        for (var value = 0; value < 256; value++)
        {
            var flags = (byte)(value & (Z80Flags.S | Z80Flags.R5 | Z80Flags.R3));
            if (value == 0)
            {
                flags |= Z80Flags.Z;
            }
            _sz53Flags[value] = flags;
            _sz53PvFlags[value] = (byte)(flags | ParityFlag((byte)value));
        }
    }

    /// <summary>Creates a CPU on a bus and gives it its power-on state.</summary>
    public Z80Cpu(TBus bus)
    {
        _bus = bus;
        Reset();
    }

    /// <summary>The bus the CPU runs on.</summary>
    public ref TBus Bus => ref _bus;

    // -------------------------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------------------------

    private static byte Hi(ushort value) => (byte)(value >> 8);

    private static byte Lo(ushort value) => (byte)value;

    private static ushort Pair(byte high, byte low) => (ushort)((high << 8) | low);

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private ref RegisterPair ActiveIndexPair()
    {
        if (Prefix == Z80Prefix.FD || Prefix == Z80Prefix.FDCB)
        {
            return ref _iy;
        }
        return ref _ix;
    }

    /// <summary>Adds tacts through the bus (<c>z80TactPlusN</c>).</summary>
    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    public void TactPlusN(int value) => _bus.TactPlusN(this, value);

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private void TactPlus1WithAddress(ushort address)
    {
        _bus.DelayAddressBusAccess(this, address);
        TactPlusN(1);
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private void TactPlus2WithAddress(ushort address)
    {
        TactPlus1WithAddress(address);
        TactPlus1WithAddress(address);
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private void TactPlus4WithAddress(ushort address)
    {
        TactPlus2WithAddress(address);
        TactPlus2WithAddress(address);
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private void TactPlus5WithAddress(ushort address)
    {
        TactPlus4WithAddress(address);
        TactPlus1WithAddress(address);
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private void TactPlus7WithAddress(ushort address)
    {
        TactPlus5WithAddress(address);
        TactPlus2WithAddress(address);
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private void RefreshMemory() => _ir.Low = (byte)(((_ir.Low + 1) & 0x7f) | (_ir.Low & 0x80));

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private void RemoveFromHaltedState()
    {
        if (Halted)
        {
            _pc++;
            Halted = false;
        }
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private void LogAccess(ushort address, byte value, uint writeBit)
    {
        if (_accessLogCount < AccessLogCapacity)
        {
            _accessLog[_accessLogCount++] = address | ((uint)value << 16) | writeBit;
        }
        else
        {
            _accessLogOverflows++;
        }
    }

    /*
     * A code byte: an opcode, a displacement or an operand. It has a memory read's timing and side
     * effects, but it is not a data access, so it is never logged. `m1` marks an instruction's first
     * byte for the access profile.
     */
    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private byte ReadOpcodeMemory(ushort address)
    {
        // Profile: Z80_PROFILE_FETCH(address, m1)
        _bus.DelayMemoryRead(this, address);
        return _bus.ReadMemory(address);
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private byte ReadCodeMemory(ushort address) => ReadOpcodeMemory(address);

    /* A data read: logged while the machine captures bus events */
    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private byte ReadMemory(ushort address)
    {
        _bus.DelayMemoryRead(this, address);
        // Profile: Z80_PROFILE_READ(address)
        var value = _bus.ReadMemory(address);
        if (_bus.CaptureBusEvents)
        {
            LogAccess(address, value, 0);
        }
        return value;
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private void WriteMemory(ushort address, byte value)
    {
        _bus.DelayMemoryWrite(this, address);
        // Profile: Z80_PROFILE_WRITE(address)
        _bus.WriteMemory(address, value);
        if (_bus.CaptureBusEvents)
        {
            LogAccess(address, value, AccessLogWrite);
        }
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private byte ReadPort(ushort address)
    {
        _bus.DelayPortRead(this, address);
        var value = _bus.ReadPort(this, address);
        if (_bus.CaptureBusEvents)
        {
            _lastPortAddress = address;
            _lastPortValue = value;
            _lastPortIsWrite = false;
            _hasPortEvent = true;
        }
        return value;
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private void WritePort(ushort address, byte value)
    {
        _bus.DelayPortWrite(this, address);
        _bus.WritePort(this, address, value);
        if (_bus.CaptureBusEvents)
        {
            _lastPortAddress = address;
            _lastPortValue = value;
            _lastPortIsWrite = true;
            _hasPortEvent = true;
        }
    }

    private void TbBlueOut(byte address, byte value)
    {
        _bus.WriteTbBlue(this, address, value);
        _lastTbBlueAddress = address;
        _lastTbBlueValue = value;
        _hasTbBlueEvent = true;
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private byte FetchCodeByte()
    {
        var value = ReadCodeMemory(_pc);
        _pc++;
        return value;
    }

    [MethodImpl(MethodImplOptions.AggressiveInlining)]
    private ushort ReadU16Le()
    {
        var low = FetchCodeByte();
        var high = FetchCodeByte();
        return Pair(high, low);
    }

    private static byte ParityFlag(byte value)
    {
        var v = value ^ (value >> 4);
        v &= 0x0f;
        return ((0x6996 >> v) & 1) != 0 ? (byte)0 : Z80Flags.PV;
    }

    private static byte Sz53PvFlags(byte value) => _sz53PvFlags[value];

    private static byte Sz53Flags(byte value) => _sz53Flags[value];

    private byte Inc8(byte value)
    {
        var result = (byte)(value + 1);
        var flags = (byte)(F & Z80Flags.C);
        if ((result & 0x80) != 0) flags |= Z80Flags.S;
        if (result == 0) flags |= Z80Flags.Z;
        if ((value & 0x0f) == 0x0f) flags |= Z80Flags.H;
        if (value == 0x7f) flags |= Z80Flags.PV;
        flags |= (byte)(result & (Z80Flags.R5 | Z80Flags.R3));
        F = flags;
        return result;
    }

    private byte Dec8(byte value)
    {
        var result = (byte)(value - 1);
        var flags = (byte)((F & Z80Flags.C) | Z80Flags.N);
        if ((result & 0x80) != 0) flags |= Z80Flags.S;
        if (result == 0) flags |= Z80Flags.Z;
        if ((value & 0x0f) == 0x00) flags |= Z80Flags.H;
        if (value == 0x80) flags |= Z80Flags.PV;
        flags |= (byte)(result & (Z80Flags.R5 | Z80Flags.R3));
        F = flags;
        return result;
    }

    private void Add8ToA(byte value)
    {
        var oldA = A;
        var result = oldA + value;
        var newA = (byte)result;
        var flags = (byte)(newA & (Z80Flags.S | Z80Flags.R5 | Z80Flags.R3));
        if (newA == 0) flags |= Z80Flags.Z;
        if ((oldA & 0x0f) + (value & 0x0f) > 0x0f) flags |= Z80Flags.H;
        if ((~(oldA ^ value) & (oldA ^ newA) & 0x80) != 0) flags |= Z80Flags.PV;
        if (result > 0xff) flags |= Z80Flags.C;
        A = newA;
        F = flags;
    }

    private void Adc8ToA(byte value)
    {
        var oldA = A;
        var carry = F & Z80Flags.C;
        var result = oldA + value + carry;
        var newA = (byte)result;
        var flags = (byte)(newA & (Z80Flags.S | Z80Flags.R5 | Z80Flags.R3));
        if (newA == 0) flags |= Z80Flags.Z;
        if ((oldA & 0x0f) + (value & 0x0f) + carry > 0x0f) flags |= Z80Flags.H;
        if ((~(oldA ^ value) & (oldA ^ newA) & 0x80) != 0) flags |= Z80Flags.PV;
        if (result > 0xff) flags |= Z80Flags.C;
        A = newA;
        F = flags;
    }

    private void Sub8FromA(byte value)
    {
        var oldA = A;
        var result = (ushort)(oldA - value);
        var newA = (byte)result;
        var flags = (byte)((newA & (Z80Flags.S | Z80Flags.R5 | Z80Flags.R3)) | Z80Flags.N);
        if (newA == 0) flags |= Z80Flags.Z;
        if (((oldA ^ value ^ newA) & 0x10) != 0) flags |= Z80Flags.H;
        if (((oldA ^ value) & (oldA ^ newA) & 0x80) != 0) flags |= Z80Flags.PV;
        if (result > 0xff) flags |= Z80Flags.C;
        A = newA;
        F = flags;
    }

    private void Sbc8FromA(byte value)
    {
        var oldA = A;
        var carry = F & Z80Flags.C;
        var result = (ushort)(oldA - value - carry);
        var newA = (byte)result;
        var flags = (byte)((newA & (Z80Flags.S | Z80Flags.R5 | Z80Flags.R3)) | Z80Flags.N);
        if (newA == 0) flags |= Z80Flags.Z;
        if (((oldA ^ value ^ newA) & 0x10) != 0) flags |= Z80Flags.H;
        if (((oldA ^ value) & (oldA ^ newA) & 0x80) != 0) flags |= Z80Flags.PV;
        if (result > 0xff) flags |= Z80Flags.C;
        A = newA;
        F = flags;
    }

    private void And8WithA(byte value)
    {
        A &= value;
        F = (byte)(Z80Flags.H | Sz53PvFlags(A));
    }

    private void Xor8WithA(byte value)
    {
        A ^= value;
        F = Sz53PvFlags(A);
    }

    private void Or8WithA(byte value)
    {
        A |= value;
        F = Sz53PvFlags(A);
    }

    private void Cp8WithA(byte value)
    {
        var oldA = A;
        var result = (ushort)(oldA - value);
        var newValue = (byte)result;
        var flags = (byte)((value & (Z80Flags.R5 | Z80Flags.R3)) | Z80Flags.N | (newValue & Z80Flags.S));
        if (newValue == 0) flags |= Z80Flags.Z;
        if (((oldA ^ value ^ newValue) & 0x10) != 0) flags |= Z80Flags.H;
        if (((oldA ^ value) & (oldA ^ newValue) & 0x80) != 0) flags |= Z80Flags.PV;
        if (result > 0xff) flags |= Z80Flags.C;
        F = flags;
    }

    private byte Rlc8(byte value)
    {
        var result = (byte)((value << 1) | (value >> 7));
        F = (byte)((result & Z80Flags.C) | Sz53PvFlags(result));
        return result;
    }

    private byte Rrc8(byte value)
    {
        var result = (byte)((value >> 1) | (value << 7));
        F = (byte)((value & Z80Flags.C) | Sz53PvFlags(result));
        return result;
    }

    private byte Rl8(byte value)
    {
        var result = (byte)((value << 1) | (F & Z80Flags.C));
        F = (byte)((value >> 7) | Sz53PvFlags(result));
        return result;
    }

    private byte Rr8(byte value)
    {
        var result = (byte)((value >> 1) | ((F & Z80Flags.C) != 0 ? 0x80 : 0));
        F = (byte)((value & Z80Flags.C) | Sz53PvFlags(result));
        return result;
    }

    private byte Sla8(byte value)
    {
        var result = (byte)(value << 1);
        F = (byte)((value >> 7) | Sz53PvFlags(result));
        return result;
    }

    private byte Sra8(byte value)
    {
        var result = (byte)((value & 0x80) | (value >> 1));
        F = (byte)((value & Z80Flags.C) | Sz53PvFlags(result));
        return result;
    }

    private byte Sll8(byte value)
    {
        var result = (byte)((value << 1) | 0x01);
        F = (byte)((value >> 7) | Sz53PvFlags(result));
        return result;
    }

    private byte Srl8(byte value)
    {
        var result = (byte)(value >> 1);
        F = (byte)((value & Z80Flags.C) | Sz53PvFlags(result));
        return result;
    }

    private void Bit8(int bit, byte value, byte flagsSource)
    {
        var bitValue = value & (1 << bit);
        F = (byte)((F & Z80Flags.C) | Z80Flags.H | (flagsSource & (Z80Flags.R5 | Z80Flags.R3)) |
            (bitValue != 0 ? 0 : Z80Flags.PV | Z80Flags.Z) | (bitValue & Z80Flags.S));
    }

    private void AddHl(ushort value)
    {
        var oldHl = HL;
        var result = HL + value;
        var flags = (byte)(F & (Z80Flags.S | Z80Flags.Z | Z80Flags.PV));
        if ((HL & 0x0fff) + (value & 0x0fff) > 0x0fff) flags |= Z80Flags.H;
        if (result > 0xffff) flags |= Z80Flags.C;
        WZ = (ushort)(oldHl + 1);
        HL = (ushort)result;
        flags |= (byte)(H & (Z80Flags.R5 | Z80Flags.R3));
        F = flags;
    }

    private ushort Add16(ushort left, ushort right)
    {
        var result = left + right;
        var flags = (byte)(F & (Z80Flags.S | Z80Flags.Z | Z80Flags.PV));
        if ((left & 0x0fff) + (right & 0x0fff) > 0x0fff) flags |= Z80Flags.H;
        if (result > 0xffff) flags |= Z80Flags.C;
        WZ = (ushort)(left + 1);
        flags |= (byte)(Hi((ushort)result) & (Z80Flags.R5 | Z80Flags.R3));
        F = flags;
        return (ushort)result;
    }

    private void Adc16ToHl(ushort value)
    {
        var oldHl = HL;
        var carry = F & Z80Flags.C;
        var result = oldHl + value + carry;
        var newHl = (ushort)result;
        var flags = (byte)(Hi(newHl) & (Z80Flags.S | Z80Flags.R5 | Z80Flags.R3));
        if (newHl == 0) flags |= Z80Flags.Z;
        if ((oldHl & 0x0fff) + (value & 0x0fff) + carry > 0x0fff) flags |= Z80Flags.H;
        if ((~(oldHl ^ value) & (oldHl ^ newHl) & 0x8000) != 0) flags |= Z80Flags.PV;
        if (result > 0xffff) flags |= Z80Flags.C;
        WZ = (ushort)(oldHl + 1);
        HL = newHl;
        F = flags;
    }

    private void Sbc16FromHl(ushort value)
    {
        var oldHl = HL;
        var carry = F & Z80Flags.C;
        var result = (uint)(oldHl - value - carry);
        var newHl = (ushort)result;
        var flags = (byte)((Hi(newHl) & (Z80Flags.S | Z80Flags.R5 | Z80Flags.R3)) | Z80Flags.N);
        if (newHl == 0) flags |= Z80Flags.Z;
        if (((oldHl ^ value ^ newHl) & 0x1000) != 0) flags |= Z80Flags.H;
        if (((oldHl ^ value) & (oldHl ^ newHl) & 0x8000) != 0) flags |= Z80Flags.PV;
        if (result > 0xffff) flags |= Z80Flags.C;
        WZ = (ushort)(oldHl + 1);
        HL = newHl;
        F = flags;
    }

    private void RelativeJump(byte offset)
    {
        TactPlus5WithAddress(_pc);
        _pc = (ushort)(_pc + (sbyte)offset);
        WZ = _pc;
    }

    private void Store16(byte low, byte high)
    {
        var address = ReadU16Le();
        WriteMemory(address, low);
        WZ = (ushort)(address + 1);
        WriteMemory(WZ, high);
    }

    private void PopTo(ref RegisterPair pair)
    {
        pair.Low = ReadMemory(_sp);
        _sp++;
        pair.High = ReadMemory(_sp);
        _sp++;
    }

    private void PushPair(RegisterPair pair)
    {
        TactPlus1WithAddress(IR);
        _sp--;
        WriteMemory(_sp, pair.High);
        _sp--;
        WriteMemory(_sp, pair.Low);
    }

    private void PushStepOutEntry(ushort returnAddress, bool isInterrupt)
    {
        /* A full buffer overwrites its oldest entry: an interrupt's entry lost that way no longer counts */
        if (_stepOutStackCount == StepOutStackSize && _stepOutIsInterrupt[_stepOutStackPointer] && _interruptDepth > 0)
        {
            _interruptDepth--;
        }
        _stepOutStack[_stepOutStackPointer] = returnAddress;
        _stepOutIsInterrupt[_stepOutStackPointer] = isInterrupt;
        if (isInterrupt) _interruptDepth++;
        _stepOutStackPointer = (ushort)((_stepOutStackPointer + 1) % StepOutStackSize);
        if (_stepOutStackCount < StepOutStackSize)
        {
            _stepOutStackCount++;
        }
    }

    private void PushToStepOutStack(ushort returnAddress) => PushStepOutEntry(returnAddress, false);

    /*
     * Drop the newest return address, because a RET has just consumed it. Underflow is ignored: a
     * RET with nothing pushed is ordinary.
     */
    private void PopFromStepOutStack()
    {
        if (_stepOutStackCount == 0) return;

        _stepOutStackPointer = (ushort)((_stepOutStackPointer + StepOutStackSize - 1) % StepOutStackSize);
        _stepOutStackCount--;
        if (_stepOutIsInterrupt[_stepOutStackPointer] && _interruptDepth > 0) _interruptDepth--;
    }

    private void RetCore()
    {
        _wz.Low = ReadMemory(_sp);
        _sp++;
        _wz.High = ReadMemory(_sp);
        _sp++;
        _pc = WZ;
        RetExecuted = true;
        /* The single choke point for every RET: the conditional ones call this inside their condition
           and RETN/RETI delegate to it, so the shadow stack is balanced here and nowhere else. */
        PopFromStepOutStack();
        // Profile: Z80_PROFILE_RET()
    }

    private void CallCore()
    {
        PushToStepOutStack(_pc);
        // Profile: Z80_PROFILE_CALL(0)
        TactPlus1WithAddress(_pc);
        _sp--;
        WriteMemory(_sp, Hi(_pc));
        _sp--;
        WriteMemory(_sp, Lo(_pc));
        _pc = WZ;
    }

    private void RstCore(ushort address)
    {
        PushToStepOutStack(_pc);
        // Profile: Z80_PROFILE_CALL(1)
        TactPlus1WithAddress(IR);
        _sp--;
        WriteMemory(_sp, Hi(_pc));
        _sp--;
        WriteMemory(_sp, Lo(_pc));
        _pc = address;
        WZ = address;
    }

    private ushort ReadIndexedAddress()
    {
        var displacement = ReadCodeMemory(_pc);
        TactPlus5WithAddress(_pc);
        _pc++;
        WZ = (ushort)(ActiveIndexPair().Word + (sbyte)displacement);
        return WZ;
    }

    private void PushPcForInterrupt()
    {
        /*
         * An interrupt is a call the program did not write: it stacks a return address and the
         * handler ends with a RET/RETI/RETN. Recording it keeps the shadow stack aligned with the
         * real one.
         */
        PushStepOutEntry(_pc, true);
        _sp--;
        TactPlusN(1);
        WriteMemory(_sp, Hi(_pc));
        _sp--;
        WriteMemory(_sp, Lo(_pc));
    }

    private void ApplyAfterLdAIRInterruptQuirk()
    {
        if (AfterLdAIR)
        {
            /* The NMOS glitch only; the CMOS variant comes with the Cambridge Z88 */
            F &= unchecked((byte)~Z80Flags.PV);
            AfterLdAIR = false;
        }
    }

    private void ProcessNmi()
    {
        _bus.DelayNmiAck(this);
        RemoveFromHaltedState();
        Iff2 = Iff1;
        Iff1 = false;
        ApplyAfterLdAIRInterruptQuirk();
        PushPcForInterrupt();
        // Profile: Z80_PROFILE_INT(1)
        _bus.Refresh(this, IR);
        RefreshMemory();
        _pc = 0x0066;
        WZ = 0x0066;
    }

    private void ProcessInt()
    {
        TactPlusN(6);
        _bus.IntAck(this);
        RemoveFromHaltedState();
        var intVector = InterruptVector;
        Iff1 = false;
        Iff2 = false;
        ApplyAfterLdAIRInterruptQuirk();
        PushPcForInterrupt();
        // Profile: Z80_PROFILE_INT(0)
        _bus.Refresh(this, IR);
        RefreshMemory();

        if (InterruptMode == 2)
        {
            var address = Pair(I, intVector);
            _wz.Low = ReadMemory(address);
            _wz.High = ReadMemory((ushort)(address + 1));
        }
        else
        {
            WZ = 0x0038;
        }
        _pc = WZ;
    }

    // -------------------------------------------------------------------------------------------
    // CPU execution
    // -------------------------------------------------------------------------------------------

    /// <summary>
    /// Runs one CPU cycle (<c>z80ExecuteCpuCycle</c>): a reset, an NMI or INT acknowledge, a halted
    /// cycle, or the fetch and execution of one opcode byte. A prefixed instruction takes one cycle
    /// for each prefix.
    /// </summary>
    public void ExecuteCpuCycle()
    {
        RetExecuted = false;
        RetnExecuted = false;

        if (EiBacklog > 0)
        {
            EiBacklog--;
        }

        if (SigRst)
        {
            var z80nMode = Z80NMode;
            Reset();
            Z80NMode = z80nMode;
            SigRst = false;
            return;
        }

        if (SigNmi && Prefix == Z80Prefix.None)
        {
            // History: Z80_HISTORY_EVENT(Z80_HISTORY_KIND_NMI); Profile: Z80_PROFILE_MARK()
            ProcessNmi();
            // Profile: Z80_PROFILE_ACK_END(1)
            return;
        }

        if (SigInt && Prefix == Z80Prefix.None && Iff1 && EiBacklog == 0)
        {
            // History: Z80_HISTORY_EVENT(Z80_HISTORY_KIND_INT); Profile: Z80_PROFILE_MARK()
            ProcessInt();
            // Profile: Z80_PROFILE_ACK_END(0)
            return;
        }

        AfterLdAIR = false;

        if (Halted)
        {
            // History: Z80_HISTORY_EVENT(Z80_HISTORY_KIND_HALT); Profile: Z80_PROFILE_MARK()
            /*
             * A halted CPU fetches the byte after the HALT and ignores it (PC stays on the HALT
             * here, so that is PC + 1): a HALT at $7FFF on the 48K is contended once, its halted
             * cycles are not.
             */
            _bus.DelayMemoryRead(this, (ushort)(_pc + 1));
            _bus.Refresh(this, IR);
            RefreshMemory();
            _bus.DelayRefreshBusAccess(this, IR);
            TactPlusN(1);
            // Profile: Z80_PROFILE_HALT_END()
            return;
        }

        var m1Active = Prefix == Z80Prefix.None;
        if (m1Active)
        {
            // History: Z80_HISTORY_BEGIN()
            _bus.BeforeOpcodeFetch(this);
        }
        OpCode = ReadOpcodeMemory(_pc);
        if (m1Active)
        {
            _bus.Refresh(this, IR);
            RefreshMemory();
            _bus.DelayRefreshBusAccess(this, IR);
            TactPlusN(1);
            _bus.AfterOpcodeFetch(this);
            // History: Z80_HISTORY_COMMIT()
        }
        else if (Prefix != Z80Prefix.DDCB && Prefix != Z80Prefix.FDCB)
        {
            /*
             * The byte after a CB/ED/DD/FD prefix is fetched by a second M1, which refreshes too: R
             * counts every M1, so a prefixed instruction adds 2 to R. The displacement and opcode of
             * DDCB/FDCB are plain reads and do not count. Its fourth T-state comes here, before the
             * operation, as in the first M1, so the ZX Spectrum contends the operands at the right
             * T-state.
             */
            _bus.Refresh(this, IR);
            RefreshMemory();
            _bus.DelayRefreshBusAccess(this, IR);
            TactPlusN(1);
        }
        _pc++;

        switch (Prefix)
        {
            case Z80Prefix.None:
                switch (OpCode)
                {
                    case 0xcb:
                        Prefix = Z80Prefix.CB;
                        break;
                    case 0xed:
                        Prefix = Z80Prefix.ED;
                        break;
                    case 0xdd:
                        Prefix = Z80Prefix.DD;
                        break;
                    case 0xfd:
                        Prefix = Z80Prefix.FD;
                        break;
                    default:
                        ExecuteStandardOp(OpCode);
                        Prefix = Z80Prefix.None;
                        break;
                }
                break;

            case Z80Prefix.CB:
                ExecuteBitOp(OpCode);
                Prefix = Z80Prefix.None;
                break;

            case Z80Prefix.ED:
                ExecuteExtendedOp(OpCode);
                Prefix = Z80Prefix.None;
                break;

            case Z80Prefix.DD:
            case Z80Prefix.FD:
                if (OpCode == 0xdd)
                {
                    Prefix = Z80Prefix.DD;
                }
                else if (OpCode == 0xfd)
                {
                    Prefix = Z80Prefix.FD;
                }
                else if (OpCode == 0xcb)
                {
                    Prefix = Prefix == Z80Prefix.DD ? Z80Prefix.DDCB : Z80Prefix.FDCB;
                }
                else if (OpCode == 0xed)
                {
                    /*
                     * ED cancels the DD/FD, which has cost its M1 and nothing else: the ED
                     * instruction uses HL. The Next's T80N does the same (t80n.vhd ~520: an ED
                     * prefix clears XY_State).
                     */
                    Prefix = Z80Prefix.ED;
                }
                else
                {
                    ExecuteIndexedOp(OpCode);
                    Prefix = Z80Prefix.None;
                }
                break;

            case Z80Prefix.DDCB:
            case Z80Prefix.FDCB:
                WZ = (ushort)(ActiveIndexPair().Word + (sbyte)OpCode);
                OpCode = ReadCodeMemory(_pc);
                TactPlus2WithAddress(_pc);
                _pc++;
                ExecuteIndexedBitOp(OpCode);
                Prefix = Z80Prefix.None;
                break;
        }
        // Profile: a prefixed instruction is one span; Z80_PROFILE_END() when no prefix is pending
    }

    /// <summary>
    /// One snoozed "instruction" (<c>z80SnoozeCycle</c>): nothing executes and 16 tacts pass,
    /// through the bus, so the machine sees them as one step.
    /// </summary>
    public void SnoozeCycle() => TactPlusN(16);

    /// <summary>Reads memory through the bus, with no timing (<c>z80PeekMemory</c>).</summary>
    public byte PeekMemory(ushort address) => _bus.ReadMemory(address);

    /// <summary>Writes memory through the bus, with no side effect (<c>z80PokeMemory</c>).</summary>
    public void PokeMemory(ushort address, byte value) => _bus.PokeMemory(address, value);
}
