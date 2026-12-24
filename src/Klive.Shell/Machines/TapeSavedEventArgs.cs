namespace Klive.Shell.Machines;

/// <summary>A SAVE's blocks so far, as a <c>.tzx</c> file (ZX Spectrum 48K plan, T3); a ZX81's program, as a <c>.p</c> file (ZX80 and ZX81 plan, T3).</summary>
/// <param name="name">The file's name, as <see cref="Name"/>.</param>
/// <param name="contents">The file's bytes.</param>
public sealed class TapeSavedEventArgs(string name, byte[] contents) : EventArgs
{
    /// <summary>The file's name, from the SAVE's header or name: <c>name.tzx</c> or <c>name.p</c>, or <c>export</c> without one.</summary>
    public string Name { get; } = name;

    /// <summary>The file's bytes.</summary>
    public ReadOnlyMemory<byte> Contents { get; } = contents;
}
