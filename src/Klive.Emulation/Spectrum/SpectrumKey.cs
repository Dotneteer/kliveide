// The keys of the ZX Spectrum's matrix, from the current Klive IDE's
// src/emu/machines/zxSpectrum/SpectrumKeyCode.ts, commit f0f84414ca (ZX Spectrum 48K plan, K1).

namespace Klive.Emulation.Spectrum;

/// <summary>
/// A key of the ZX Spectrum's 40-key matrix, numbered as <see cref="ZxSpectrumCore.SetKeyStatus"/>
/// takes it: the half-row's line times 5 plus the key's bit.
/// </summary>
public enum SpectrumKey
{
    /// <summary>Caps Shift.</summary>
    CShift = 0,
#pragma warning disable CS1591 // Each key is named as it is printed on the keyboard.
    Z,
    X,
    C,
    V,
    A,
    S,
    D,
    F,
    G,
    Q,
    W,
    E,
    R,
    T,
    N1,
    N2,
    N3,
    N4,
    N5,
    N0,
    N9,
    N8,
    N7,
    N6,
    P,
    O,
    I,
    U,
    Y,
    Enter,
    L,
    K,
    J,
    H,
    Space,
#pragma warning restore CS1591

    /// <summary>Symbol Shift.</summary>
    SShift,
#pragma warning disable CS1591
    M,
    N,
    B,
#pragma warning restore CS1591
}
