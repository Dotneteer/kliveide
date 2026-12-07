using Avalonia.Input;
using Klive.Emulation.Spectrum;

namespace Klive.Shell.Machines;

/// <summary>
/// Turns the host's key presses into the machine's (ZX Spectrum 48K plan, K1, K2), with the
/// current Klive IDE's rules (<c>useEmulatorKeyboard.ts</c>): keys reach the machine only while it
/// runs; a key that comes with Command or Ctrl is the IDE's shortcut and never reaches it; and
/// wherever key-ups stop arriving, every key still held is let go (see <see cref="ReleaseAll"/>).
/// </summary>
/// <remarks>
/// Two host keys can press the same Spectrum key (both Shifts press Caps Shift, and Backspace does
/// too): a Spectrum key is let go only when no host key holds it any more.
/// </remarks>
public sealed class MachineKeys
{
    private readonly MachineController _machine;
    private readonly IReadOnlyDictionary<PhysicalKey, SpectrumKey[]> _mapping;
    private readonly HashSet<PhysicalKey> _held = [];
    private readonly int[] _holds = new int[40];

    /// <summary>Takes the keys for <paramref name="machine"/>, with <paramref name="mapping"/> or the default one.</summary>
    public MachineKeys(MachineController machine, IReadOnlyDictionary<PhysicalKey, SpectrumKey[]>? mapping = null)
    {
        _machine = machine ?? throw new ArgumentNullException(nameof(machine));
        _mapping = mapping ?? SpectrumKeyMapping.Default;
        // A pause or a stop leaves the keys held: their key-ups are not passed on any more.
        machine.StateChanged += (_, _) =>
        {
            if (machine.State != MachineState.Running)
            {
                ReleaseAll();
            }
        };
    }

    /// <summary>The Spectrum keys the host holds down now.</summary>
    public IEnumerable<SpectrumKey> Pressed =>
        Enumerable.Range(0, _holds.Length).Where(k => _holds[k] > 0).Select(k => (SpectrumKey)k);

    /// <summary>
    /// A host key went down. Returns whether the machine took it; the caller leaves the event
    /// unhandled either way, so the IDE's shortcuts still work (K2).
    /// </summary>
    public bool KeyDown(PhysicalKey key, KeyModifiers modifiers)
    {
        if (_machine.State != MachineState.Running || IsCommand(key))
        {
            return false;
        }
        // macOS sends no key-up for a key released while Command is held, so those never go in.
        if ((modifiers & (KeyModifiers.Meta | KeyModifiers.Control)) != 0)
        {
            return false;
        }
        if (!_mapping.TryGetValue(key, out var keys) || !_held.Add(key))
        {
            return false;
        }
        foreach (var spectrumKey in keys)
        {
            if (_holds[(int)spectrumKey]++ == 0)
            {
                _machine.SetKeyStatus((int)spectrumKey, true);
            }
        }
        return true;
    }

    /// <summary>A host key went up.</summary>
    public void KeyUp(PhysicalKey key, KeyModifiers modifiers)
    {
        if (IsCommand(key))
        {
            // The key-ups that went missing while Command was held.
            ReleaseAll();
            return;
        }
        if ((key == PhysicalKey.ShiftLeft || key == PhysicalKey.ShiftRight) && (modifiers & KeyModifiers.Shift) == 0)
        {
            // No Shift is down any more: the other Shift's key-up may never come.
            Release(PhysicalKey.ShiftLeft);
            Release(PhysicalKey.ShiftRight);
            return;
        }
        Release(key);
    }

    /// <summary>
    /// Lets go of every key the host holds: where key-ups stop arriving (Command released, the
    /// emulator losing the focus, the window losing it, the machine leaving Running).
    /// </summary>
    public void ReleaseAll()
    {
        foreach (var key in _held.ToList())
        {
            Release(key);
        }
    }

    private void Release(PhysicalKey key)
    {
        if (!_held.Remove(key))
        {
            return;
        }
        foreach (var spectrumKey in _mapping[key])
        {
            if (--_holds[(int)spectrumKey] == 0)
            {
                _machine.SetKeyStatus((int)spectrumKey, false);
            }
        }
    }

    private static bool IsCommand(PhysicalKey key) =>
        key is PhysicalKey.MetaLeft or PhysicalKey.MetaRight;
}
