namespace Klive.Emulation.Media;

/// <summary>
/// A machine's cartridge port (ZX Spectrum clones plan, U3): the Timex 2068s' DOCK. The machine's thread
/// uses it, as it uses the machine.
/// </summary>
public interface ICartridgePort
{
    /// <summary>Whether the machine's model has the port.</summary>
    bool HasCartridgePort { get; }

    /// <summary>The cartridge in the port, or <see langword="null"/>. It stays there over a reset.</summary>
    DckBank? Cartridge { get; }

    /// <summary>
    /// Puts a cartridge in the port, or takes it out with <see langword="null"/>. The machine's ROM looks for one
    /// only when it starts, so a reset has to follow.
    /// </summary>
    void InsertCartridge(DckBank? cartridge);
}
