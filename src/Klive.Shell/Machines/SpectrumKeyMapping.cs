using System.Collections.Frozen;
using Avalonia.Input;
using Klive.Emulation.Spectrum;
using static Klive.Emulation.Spectrum.SpectrumKey;

namespace Klive.Shell.Machines;

/// <summary>
/// Which ZX Spectrum keys a host key presses (ZX Spectrum 48K plan, K1), by the key's place on the
/// keyboard (<see cref="PhysicalKey"/>), so a German or French keyboard types the key in the same
/// place. Ported from the current Klive IDE's <c>SpectrumKeyMappings.ts</c> and
/// <c>default.mapping.json</c> (the same table), commit f0f84414ca; a key is one Spectrum key, or
/// a shift and a key.
/// </summary>
public static class SpectrumKeyMapping
{
    /// <summary>The default mapping.</summary>
    public static FrozenDictionary<PhysicalKey, SpectrumKey[]> Default { get; } = new Dictionary<PhysicalKey, SpectrumKey[]>
    {
        [PhysicalKey.Digit1] = [N1],
        [PhysicalKey.Digit2] = [N2],
        [PhysicalKey.Digit3] = [N3],
        [PhysicalKey.Digit4] = [N4],
        [PhysicalKey.Digit5] = [N5],
        [PhysicalKey.Digit6] = [N6],
        [PhysicalKey.Digit7] = [N7],
        [PhysicalKey.Digit8] = [N8],
        [PhysicalKey.Digit9] = [N9],
        [PhysicalKey.Digit0] = [N0],

        [PhysicalKey.NumPad1] = [N1],
        [PhysicalKey.NumPad2] = [N2],
        [PhysicalKey.NumPad3] = [N3],
        [PhysicalKey.NumPad4] = [N4],
        [PhysicalKey.NumPad5] = [N5],
        [PhysicalKey.NumPad6] = [N6],
        [PhysicalKey.NumPad7] = [N7],
        [PhysicalKey.NumPad8] = [N8],
        [PhysicalKey.NumPad9] = [N9],
        [PhysicalKey.NumPad0] = [N0],

        [PhysicalKey.Q] = [Q],
        [PhysicalKey.W] = [W],
        [PhysicalKey.E] = [E],
        [PhysicalKey.R] = [R],
        [PhysicalKey.T] = [T],
        [PhysicalKey.Y] = [Y],
        [PhysicalKey.U] = [U],
        [PhysicalKey.I] = [I],
        [PhysicalKey.O] = [O],
        [PhysicalKey.P] = [P],

        [PhysicalKey.A] = [A],
        [PhysicalKey.S] = [S],
        [PhysicalKey.D] = [D],
        [PhysicalKey.F] = [F],
        [PhysicalKey.G] = [G],
        [PhysicalKey.H] = [H],
        [PhysicalKey.J] = [J],
        [PhysicalKey.K] = [K],
        [PhysicalKey.L] = [L],
        [PhysicalKey.Enter] = [Enter],
        [PhysicalKey.NumPadEnter] = [Enter],

        [PhysicalKey.ShiftLeft] = [CShift],
        [PhysicalKey.ShiftRight] = [CShift],
        [PhysicalKey.Z] = [Z],
        [PhysicalKey.X] = [X],
        [PhysicalKey.C] = [C],
        [PhysicalKey.V] = [V],
        [PhysicalKey.B] = [B],
        [PhysicalKey.N] = [N],
        [PhysicalKey.M] = [M],
        [PhysicalKey.Space] = [Space],
        [PhysicalKey.AltRight] = [SShift],

        [PhysicalKey.Comma] = [SShift, N],
        [PhysicalKey.NumPadDecimal] = [SShift, M],
        [PhysicalKey.Period] = [SShift, M],
        [PhysicalKey.NumPadDivide] = [SShift, V],
        [PhysicalKey.NumPadMultiply] = [SShift, B],
        [PhysicalKey.NumPadAdd] = [SShift, K],
        [PhysicalKey.NumPadSubtract] = [SShift, J],
        [PhysicalKey.Backspace] = [CShift, N0],
        [PhysicalKey.ArrowLeft] = [CShift, N5],
        [PhysicalKey.ArrowDown] = [CShift, N6],
        [PhysicalKey.ArrowUp] = [CShift, N7],
        [PhysicalKey.ArrowRight] = [CShift, N8],
        [PhysicalKey.Home] = [CShift, N1],
    }.ToFrozenDictionary();
}
