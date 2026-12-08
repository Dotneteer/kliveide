// Ported from the current Klive IDE's src/common/structs/TapeDataBlock.ts and tape-const.ts,
// commit f0f84414ca (ZX Spectrum 48K plan, T1).

namespace Klive.Emulation.Media;

/// <summary><paramref name="Count"/> pulses of <paramref name="Length"/> tacts (at 3.5 MHz) each.</summary>
public readonly record struct TapePulses(int Length, int Count);

/// <summary>A block the tape device plays: a pilot, two syncs, the data's bits and a pause, or explicit pulses.</summary>
public sealed class TapeDataBlock
{
    /// <summary>The ROM's pilot pulse, in tacts.</summary>
    public const int PilotPulse = 2168;

    /// <summary>The ROM's first sync pulse.</summary>
    public const int Sync1Pulse = 667;

    /// <summary>The ROM's second sync pulse.</summary>
    public const int Sync2Pulse = 735;

    /// <summary>The ROM's pulse of a 0 bit.</summary>
    public const int Bit0Pulse = 855;

    /// <summary>The ROM's pulse of a 1 bit.</summary>
    public const int Bit1Pulse = 1710;

    /// <summary>The terminating sync pulse.</summary>
    public const int TermSyncPulse = 947;

    /// <summary>The block's bytes.</summary>
    public byte[] Data { get; init; } = [];

    /// <summary>The pause after the block, in milliseconds.</summary>
    public int PauseAfter { get; init; } = 1000;

    /// <summary>The pilot pulse's length.</summary>
    public int PilotPulseLength { get; init; } = PilotPulse;

    /// <summary>The first sync pulse's length.</summary>
    public int Sync1PulseLength { get; init; } = Sync1Pulse;

    /// <summary>The second sync pulse's length.</summary>
    public int Sync2PulseLength { get; init; } = Sync2Pulse;

    /// <summary>A 0 bit's pulse length.</summary>
    public int ZeroBitPulseLength { get; init; } = Bit0Pulse;

    /// <summary>A 1 bit's pulse length.</summary>
    public int OneBitPulseLength { get; init; } = Bit1Pulse;

    /// <summary>The terminating sync pulse's length.</summary>
    public int EndSyncPulseLength { get; init; } = TermSyncPulse;

    /// <summary>
    /// The bits used in the last byte, from the most significant (6: <c>xxxxxx00</c>); 8 when not
    /// given.
    /// </summary>
    public int LastByteUsedBits { get; init; } = 8;

    /// <summary>The pilot's pulses; 0 leaves it to the device: 8063 before a header, 3223 before data.</summary>
    public int PilotPulseCount { get; init; }

    /// <summary>
    /// Explicit pulses, for the TZX blocks that are not a pilot, syncs and data: a pure tone (12h),
    /// a pulse sequence (13h) and a direct recording (15h, as its runs of equal samples). Every
    /// pulse ends with an edge. A block with pulses plays them, then its <see cref="PauseAfter"/>;
    /// its other values are not used.
    /// </summary>
    public IReadOnlyList<TapePulses>? Pulses { get; init; }
}
