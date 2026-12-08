namespace Klive.Shell.Machines;

/// <summary>
/// A keystroke the machine types by itself (ZX Spectrum 48K plan, K3), as the current Klive IDE's
/// <c>queueKeystroke</c> does: its keys go down <see cref="Delay"/> frames after the previous
/// keystroke's went up, and stay down for <see cref="Hold"/> frames.
/// </summary>
/// <param name="Delay">The frames to wait before the keys go down.</param>
/// <param name="Hold">The frames the keys stay down, at least one.</param>
/// <param name="Keys">The keys, by the machine's own numbers.</param>
public sealed record Keystroke(int Delay, int Hold, IReadOnlyList<int> Keys);
