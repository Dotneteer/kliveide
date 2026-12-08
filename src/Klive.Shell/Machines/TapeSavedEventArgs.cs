namespace Klive.Shell.Machines;

/// <summary>A SAVE's blocks so far, as a <c>.tzx</c> file (ZX Spectrum 48K plan, T3).</summary>
/// <param name="name">The file's name, from the SAVE's header: <c>name.tzx</c>.</param>
/// <param name="contents">The file's bytes.</param>
public sealed class TapeSavedEventArgs(string name, byte[] contents) : EventArgs
{
    /// <summary>The file's name, from the SAVE's header: <c>name.tzx</c>, or <c>export.tzx</c>.</summary>
    public string Name { get; } = name;

    /// <summary>The file's bytes.</summary>
    public ReadOnlyMemory<byte> Contents { get; } = contents;
}
