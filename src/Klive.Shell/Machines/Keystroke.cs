using Klive.Emulation;

namespace Klive.Shell.Machines;

/// <summary>
/// A keystroke the machine types by itself (ZX Spectrum 48K plan, K3), as the current Klive IDE's
/// <c>queueKeystroke</c> does: its keys go down <see cref="Delay"/> frames after the previous
/// keystroke's went up, and stay down for <see cref="Hold"/> frames.
/// </summary>
/// <param name="Delay">The frames to wait before the keys go down.</param>
/// <param name="Hold">The frames the keys stay down, at least one.</param>
/// <param name="Keys">The keys, by the machine's own numbers.</param>
public sealed record Keystroke(int Delay, int Hold, IReadOnlyList<int> Keys)
{
    /// <summary>
    /// If given, what the machine has to come to before the <see cref="Delay"/> starts: the machine thread
    /// asks between frames, and may read the machine. After <see cref="MaxWait"/>
    /// frames in vain, the rest of the sequence is dropped.
    /// </summary>
    public Func<IMachine, bool>? After { get; init; }

    /// <summary>The frames to wait for <see cref="After"/>.</summary>
    public int MaxWait { get; init; } = MachineController.MaxKeystrokeWait;

    /// <summary>
    /// If given, whether what <see cref="After"/> waits for will not come any more, so the rest of the sequence
    /// is dropped: asked after it, on the machine thread too.
    /// </summary>
    public Func<IMachine, bool>? GivesUp { get; init; }
}
