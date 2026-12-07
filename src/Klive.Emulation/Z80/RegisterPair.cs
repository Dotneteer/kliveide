// Ported from the current Klive IDE's src/emu/z80/wasm/z80.c ("Types": RegisterPair), commit
// f0f84414ca (ZX Spectrum 48K plan, N2).

using System.Runtime.InteropServices;

namespace Klive.Emulation.Z80;

/// <summary>
/// A 16-bit register pair whose two halves can be read and written on their own, as the C core's
/// union does. Every platform Klive runs on is little-endian, so the low byte is at offset 0.
/// </summary>
[StructLayout(LayoutKind.Explicit)]
internal struct RegisterPair
{
    [FieldOffset(0)]
    public ushort Word;

    [FieldOffset(0)]
    public byte Low;

    [FieldOffset(1)]
    public byte High;
}
