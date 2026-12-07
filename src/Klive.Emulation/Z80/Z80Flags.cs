// Ported from the current Klive IDE's src/emu/z80/wasm/z80.c ("Constants"), commit f0f84414ca
// (ZX Spectrum 48K plan, N2).

namespace Klive.Emulation.Z80;

/// <summary>The bits of the Z80's F register.</summary>
public static class Z80Flags
{
    /// <summary>Sign.</summary>
    public const byte S = 0x80;

    /// <summary>Zero.</summary>
    public const byte Z = 0x40;

    /// <summary>Bit 5 of the result (undocumented).</summary>
    public const byte R5 = 0x20;

    /// <summary>Half carry.</summary>
    public const byte H = 0x10;

    /// <summary>Bit 3 of the result (undocumented).</summary>
    public const byte R3 = 0x08;

    /// <summary>Parity or overflow.</summary>
    public const byte PV = 0x04;

    /// <summary>Add or subtract.</summary>
    public const byte N = 0x02;

    /// <summary>Carry.</summary>
    public const byte C = 0x01;
}

/// <summary>The prefix the Z80 is in the middle of, between two cycles of a prefixed instruction.</summary>
public enum Z80Prefix : byte
{
    /// <summary>No prefix: the next byte is an instruction's first.</summary>
    None = 0,

    /// <summary>After ED.</summary>
    ED = 1,

    /// <summary>After CB.</summary>
    CB = 2,

    /// <summary>After DD.</summary>
    DD = 3,

    /// <summary>After FD.</summary>
    FD = 4,

    /// <summary>After DD CB.</summary>
    DDCB = 5,

    /// <summary>After FD CB.</summary>
    FDCB = 6,
}
