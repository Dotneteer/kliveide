namespace Klive.Emulation.Media;

/// <summary>The computers whose tapes a deck plays: each has its own files and its own recording.</summary>
public enum TapeSystem
{
    /// <summary>The ZX Spectrum and its clones: <c>.tap</c> and <c>.tzx</c> files.</summary>
    Spectrum,

    /// <summary>The ZX80 with its own ROM: <c>.o</c> and <c>.80</c> program files.</summary>
    Zx80,

    /// <summary>The ZX81, and a ZX80 with the ZX81's ROM: <c>.p</c> and <c>.81</c> program files.</summary>
    Zx81,
}
