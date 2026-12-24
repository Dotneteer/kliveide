// The models' hardware, from the current Klive IDE's src/emu/machines/zx8081/zx8081MachineInfo.ts
// (Zx8081Hardware), commit 9189b86a72 (ZX80 and ZX81 plan, N2).

namespace Klive.Emulation.Machines.Zx8081;

/// <summary>
/// A model of the ZX80/ZX81 machine: which of the two computers it is, its ROM, its RAM and its TV standard.
/// </summary>
/// <param name="IsZx81">The ZX81's ULA, with the NMI generator of its SLOW mode; else the ZX80's.</param>
/// <param name="HasZx81Rom">The 8K ZX81 ROM, which a ZX80 can have as an upgrade; else the ZX80's 4K ROM.</param>
/// <param name="RamKb">The RAM: 1, 16 or 64 kilobytes.</param>
/// <param name="IsNtsc">The machine for the USA: 60 frames a second, and bit 6 of port $FE reads 0.</param>
public sealed record Zx8081Model(bool IsZx81, bool HasZx81Rom, int RamKb, bool IsNtsc = false)
{
    /// <summary>The ZX81 with <paramref name="ramKb"/> kilobytes of RAM.</summary>
    public static Zx8081Model Zx81(int ramKb = 16, bool isNtsc = false) => new(true, true, ramKb, isNtsc);

    /// <summary>The ZX80 with <paramref name="ramKb"/> kilobytes of RAM, with its own ROM or the 8K one.</summary>
    public static Zx8081Model Zx80(int ramKb = 16, bool hasZx81Rom = false) => new(false, hasZx81Rom, ramKb);
}
