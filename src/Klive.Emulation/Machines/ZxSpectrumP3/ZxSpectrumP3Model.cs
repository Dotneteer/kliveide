// The models' data of the current Klive IDE's src/emu/machines/zxSpectrumP3e/p3RomSets.ts, commit
// 9189b86a72 (ZX Spectrum +2A/+3 plan, N6, N7). The ROM addresses the IDE's flows wait for come
// with those flows.

namespace Klive.Emulation.Machines.ZxSpectrumP3;

/// <summary>The ROM sets the +2A/+3 boots, four 16K ROMs each.</summary>
public enum ZxSpectrumP3RomSet
{
    /// <summary>The +3E ROMs, by Garry Lancaster: the +2E and the +3E.</summary>
    Plus3E,

    /// <summary>Amstrad's ROMs v4.0: the early +3.</summary>
    Amstrad40,

    /// <summary>Amstrad's ROMs v4.1: the +2A and the later +3.</summary>
    Amstrad41,

    /// <summary>Amstrad's ROMs v4.1 in Spanish.</summary>
    Amstrad41Spanish,
}

/// <summary>
/// A model of the +2A/+3's machine: the same hardware with a ROM set and 0, 1 or 2 floppy drives.
/// </summary>
/// <param name="RomSet">The ROMs it boots.</param>
/// <param name="DriveCount">Its floppy drives: 0 on the +2A and the +2E, else 1 or 2.</param>
public sealed record ZxSpectrumP3Model(ZxSpectrumP3RomSet RomSet, int DriveCount)
{
    /* The set's ROM files are <stem>-0.rom to <stem>-3.rom (p3RomSets.ts's romId) */
    internal string RomFileStem => RomSet switch
    {
        ZxSpectrumP3RomSet.Plus3E => "spp3e",
        ZxSpectrumP3RomSet.Amstrad40 => "spp3-40",
        ZxSpectrumP3RomSet.Amstrad41 => "spp3-41",
        ZxSpectrumP3RomSet.Amstrad41Spanish => "spp3-41es",
        _ => throw new InvalidOperationException($"Unknown ROM set {RomSet}."),
    };
}
