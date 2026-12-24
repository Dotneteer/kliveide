using System.Collections.Frozen;
using Avalonia.Input;
using Klive.Emulation.Spectrum;
using static Klive.Emulation.Spectrum.SpectrumKey;

namespace Klive.Shell.Machines;

/// <summary>
/// Which ZX80 and ZX81 keys a host key presses (ZX80 and ZX81 plan, K1), by its place on the keyboard as for the
/// Spectrum (<see cref="SpectrumKeyMapping"/>). Ported from the current Klive IDE's
/// <c>Zx8081KeyMappings.ts</c>, commit 9189b86a72.
/// </summary>
/// <remarks>
/// The keys have the Spectrum's numbers: SHIFT is <see cref="CShift"/>, NEW LINE is <see cref="Enter"/> and the
/// full stop is <see cref="SShift"/>. The ROM decides the layout, so a ZX80 with the 8K ROM has the ZX81's.
/// </remarks>
public static class Zx8081KeyMapping
{
    /// <summary>The ZX81 ROM's mapping: EDIT is SHIFT and 1.</summary>
    public static FrozenDictionary<PhysicalKey, SpectrumKey[]> Zx81 { get; } = Mapping(edit: [CShift, N1]);

    /// <summary>The ZX80 ROM's mapping: EDIT is SHIFT and NEW LINE.</summary>
    public static FrozenDictionary<PhysicalKey, SpectrumKey[]> Zx80 { get; } = Mapping(edit: [CShift, Enter]);

    private static FrozenDictionary<PhysicalKey, SpectrumKey[]> Mapping(SpectrumKey[] edit)
    {
        // The letters, the digits, NEW LINE, SPACE and SHIFT are where the Spectrum has them.
        var mapping = SpectrumKeyMapping.Default
            .Where(entry => entry.Value.Length == 1 && entry.Value[0] != SShift)
            .ToDictionary();
        mapping[PhysicalKey.Period] = [SShift];
        mapping[PhysicalKey.NumPadDecimal] = [SShift];
        mapping[PhysicalKey.Comma] = [CShift, SShift];
        // RUBOUT and BREAK.
        mapping[PhysicalKey.Backspace] = [CShift, N0];
        mapping[PhysicalKey.Escape] = [CShift, Space];
        mapping[PhysicalKey.ArrowLeft] = [CShift, N5];
        mapping[PhysicalKey.ArrowDown] = [CShift, N6];
        mapping[PhysicalKey.ArrowUp] = [CShift, N7];
        mapping[PhysicalKey.ArrowRight] = [CShift, N8];
        mapping[PhysicalKey.Backquote] = edit;
        mapping[PhysicalKey.F1] = edit;
        return mapping.ToFrozenDictionary();
    }
}
