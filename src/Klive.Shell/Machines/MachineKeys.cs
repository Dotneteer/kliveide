using Avalonia.Input;
using Klive.Emulation;
using Klive.Emulation.Spectrum;

namespace Klive.Shell.Machines;

/// <summary>
/// Turns the host's key presses, and the virtual keyboard's clicks (K3), into the machine's (ZX
/// Spectrum 48K plan, K1, K2), with the
/// current Klive IDE's rules (<c>useEmulatorKeyboard.ts</c>): keys reach the machine only while it
/// runs; a key that comes with Command or Ctrl is the IDE's shortcut and never reaches it; and
/// wherever key-ups stop arriving, every key still held is let go (see <see cref="ReleaseAll"/>).
/// </summary>
/// <remarks>
/// Two host keys can press the same Spectrum key (both Shifts press Caps Shift, and Backspace does
/// too): a Spectrum key is let go only when no host key holds it any more. A click holds its keys
/// the same way, until the button goes up; a click on a shift alone latches it (see
/// <see cref="Click"/>).
/// </remarks>
public sealed class MachineKeys
{
    private readonly MachineController _machine;
    private IReadOnlyDictionary<PhysicalKey, SpectrumKey[]> _mapping;
    private bool _hasSymbolShift = true;
    private readonly HashSet<PhysicalKey> _held = [];
    private readonly int[] _holds = new int[40];
    private readonly List<SpectrumKey> _clicked = [];
    private readonly HashSet<SpectrumKey> _latched = [];
    private bool _unlatchedByClick;
    private bool _latchClick = true;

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

    /// <summary>Raised after a Spectrum key went down or up, or a shift was latched or let go.</summary>
    public event EventHandler? Changed;

    /// <summary>The Spectrum keys held down now, by the host's keys, a click or a latch.</summary>
    public IEnumerable<SpectrumKey> Pressed =>
        Enumerable.Range(0, _holds.Length).Where(k => _holds[k] > 0).Select(k => (SpectrumKey)k);

    /// <summary>The shifts latched by a click (<see cref="Click"/>).</summary>
    public IReadOnlyCollection<SpectrumKey> Latched => _latched;

    /// <summary>Whether <paramref name="key"/> is held down now.</summary>
    public bool IsPressed(SpectrumKey key) => _holds[(int)key] > 0;

    /// <summary>Whether a click holds keys now, between <see cref="Click"/> and <see cref="EndClick"/>.</summary>
    public bool IsClicking => _clicked.Count > 0;

    /// <summary>
    /// Takes another machine's keys (ZX80 and ZX81 plan, K1): the host keys' mapping, and whether the key in
    /// Symbol Shift's place is a shift, which a click latches. On the ZX80 and the ZX81 it is the full stop.
    /// The keys held go up first.
    /// </summary>
    public void UseLayout(IReadOnlyDictionary<PhysicalKey, SpectrumKey[]> mapping, bool hasSymbolShift)
    {
        ArgumentNullException.ThrowIfNull(mapping);
        if (mapping == _mapping && hasSymbolShift == _hasSymbolShift)
        {
            return;
        }
        ReleaseAll();
        _mapping = mapping;
        _hasSymbolShift = hasSymbolShift;
    }

    /// <summary>
    /// The virtual keyboard's button went down on a key (K3): <paramref name="keys"/> go down until
    /// <see cref="EndClick"/>. A click on a shift alone latches it: it stays down after the button
    /// goes up, until the next click on another key ends, or until a click on the latched shift. Returns
    /// whether the machine took the click: only while it runs and types nothing by itself. Without
    /// <paramref name="latch"/>, the shifts go up with the button: the 128K's EXTEND MODE is one key.
    /// </summary>
    public bool Click(IReadOnlyList<SpectrumKey> keys, bool latch = true)
    {
        ArgumentNullException.ThrowIfNull(keys);
        if (_machine.State != MachineState.Running || _machine.IsTyping || IsClicking || keys.Count == 0)
        {
            return false;
        }
        var distinct = keys.Distinct().ToList();
        _latchClick = latch;
        // A click on a latched shift lets it go.
        _unlatchedByClick = distinct.All(IsShift) && distinct.Any(_latched.Contains);
        foreach (var key in distinct)
        {
            _clicked.Add(key);
            Hold(key);
        }
        Changed?.Invoke(this, EventArgs.Empty);
        return true;
    }

    /// <summary>
    /// The virtual keyboard's button went up (or the pointer was lost): the click's keys go up,
    /// but a shift clicked alone stays latched; a click on another key lets the latched shifts go.
    /// </summary>
    public void EndClick()
    {
        if (!IsClicking)
        {
            return;
        }
        var clicked = _clicked.ToList();
        _clicked.Clear();
        if (_latchClick && clicked.All(IsShift))
        {
            foreach (var key in clicked)
            {
                if (_unlatchedByClick)
                {
                    if (_latched.Remove(key))
                    {
                        Unhold(key);
                    }
                    Unhold(key);
                }
                else if (!_latched.Add(key))
                {
                    // Latched already, by the other zone of the same key: one hold is enough.
                    Unhold(key);
                }
            }
        }
        else
        {
            foreach (var key in clicked)
            {
                Unhold(key);
            }
            ReleaseLatched();
        }
        _unlatchedByClick = false;
        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>
    /// Has the machine type <paramref name="keystrokes"/> by itself (K3), as a click on an
    /// extended-mode or graphics legend does: the latched shifts go first. Returns whether the
    /// machine took it: only while it runs, types nothing else and no click holds keys.
    /// </summary>
    public bool Type(IReadOnlyList<Keystroke> keystrokes, Func<IMachine, bool>? when = null)
    {
        if (_machine.State != MachineState.Running || _machine.IsTyping || IsClicking)
        {
            return false;
        }
        if (_latched.Count > 0)
        {
            ReleaseLatched();
            Changed?.Invoke(this, EventArgs.Empty);
        }
        _machine.Type(keystrokes, when);
        return true;
    }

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
            Hold(spectrumKey);
        }
        Changed?.Invoke(this, EventArgs.Empty);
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
    /// Lets go of every key held, the host's, a click's and the latched shifts: where key-ups stop
    /// arriving (Command released, the emulator losing the focus, the window losing it, the
    /// machine leaving Running).
    /// </summary>
    public void ReleaseAll()
    {
        if (_held.Count == 0 && _clicked.Count == 0 && _latched.Count == 0)
        {
            return;
        }
        foreach (var key in _held.ToList())
        {
            Release(key);
        }
        foreach (var key in _clicked)
        {
            Unhold(key);
        }
        _clicked.Clear();
        _unlatchedByClick = false;
        ReleaseLatched();
        Changed?.Invoke(this, EventArgs.Empty);
    }

    private void Release(PhysicalKey key)
    {
        if (!_held.Remove(key))
        {
            return;
        }
        foreach (var spectrumKey in _mapping[key])
        {
            Unhold(spectrumKey);
        }
        Changed?.Invoke(this, EventArgs.Empty);
    }

    private void ReleaseLatched()
    {
        foreach (var key in _latched)
        {
            Unhold(key);
        }
        _latched.Clear();
    }

    /* A key goes down with its first hold and up with its last */
    private void Hold(SpectrumKey key)
    {
        if (_holds[(int)key]++ == 0)
        {
            _machine.SetKeyStatus((int)key, true);
        }
    }

    private void Unhold(SpectrumKey key)
    {
        if (--_holds[(int)key] == 0)
        {
            _machine.SetKeyStatus((int)key, false);
        }
    }

    private bool IsShift(SpectrumKey key) => key is SpectrumKey.CShift || (key is SpectrumKey.SShift && _hasSymbolShift);

    private static bool IsCommand(PhysicalKey key) =>
        key is PhysicalKey.MetaLeft or PhysicalKey.MetaRight;
}
