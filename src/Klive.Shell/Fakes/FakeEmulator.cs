using Avalonia;
using Avalonia.Controls;
using Avalonia.Input;
using Klive.Layout;
using Klive.Shell.Commands;
using Klive.Shell.Icons;
using Klive.Shell.Machines;

namespace Klive.Shell.Fakes;

/// <summary>
/// The emulator document (UI shell plan, step 20): the machine's picture (ZX Spectrum 48K plan,
/// P1) on a dark bezel; below it a fake virtual keyboard, a fake media strip and the status
/// information (EM11). It is always open (EM1) and there
/// is one (C3). It gets keys only while it has the keyboard focus (EM8), and passes them to the
/// machine by their place on the keyboard (ZX Spectrum 48K plan, K1, K2). The machine counts on
/// while another tab is in front; only drawing stops (EM10).
/// </summary>
public sealed class FakeEmulator : DockPanel
{
    /// <summary>The emulator document's id: there is only one (C3).</summary>
    public const string DocumentId = "emulator";

    private readonly TextBlock _status;
    private bool _keyboardShown = true;
    private bool _statusShown = true;
    private bool _pictureOnly;
    private WindowBase? _window;

    /// <summary>Creates the emulator of <paramref name="machine"/>, and its document.</summary>
    public FakeEmulator(MachineController machine)
    {
        Machine = machine ?? throw new ArgumentNullException(nameof(machine));
        Keys = new MachineKeys(machine);
        Focusable = true;
        Classes.Add("emulator");

        _status = new TextBlock { Classes = { "placeholder" } };
        StatusInformation = Strip("emulatorStatus", _status);
        Media = Strip("emulatorMedia", new TextBlock
        {
            Classes = { "placeholder" },
            Text = "Media: no tape, no disk. The tape and disk controls will be here.",
        });
        Keyboard = Strip("emulatorKeyboard", new TextBlock
        {
            Classes = { "placeholder" },
            Text = "Virtual keyboard: the machine's keyboard will be here.",
        });
        Picture = new MachineScreen();
        Screen = new Border { Classes = { "emulatorScreen" }, Child = Picture };
        foreach (var strip in new[] { StatusInformation, Media, Keyboard })
        {
            SetDock(strip, Avalonia.Controls.Dock.Bottom);
            Children.Add(strip);
        }

        Children.Add(Screen);

        Document = new Document(
            DocumentId, "Emulator", IconIds.Emulator, this,
            [
                new PaneCommand("Show/Hide Keyboard", IconIds.Keyboard, new Command("fake.emulator.keyboard", "Show/Hide Keyboard", () =>
                {
                    _keyboardShown = !_keyboardShown;
                    ShowStrips();
                })),
                new PaneCommand("Show/Hide Status Information", IconIds.Info, new Command(
                    "fake.emulator.status", "Show/Hide Status Information", () =>
                    {
                        _statusShown = !_statusShown;
                        ShowStrips();
                    })),
            ])
        {
            CanClose = false,
        };

        machine.FrameCompleted += (_, _) => Draw();
        machine.StateChanged += (_, _) => Draw();
        Draw();
    }

    /// <summary>The machine it shows.</summary>
    public MachineController Machine { get; }

    /// <summary>The emulator's document: always open, with no close button (EM1).</summary>
    public Document Document { get; }

    /// <summary>The bezel around the machine's picture.</summary>
    public Border Screen { get; }

    /// <summary>The machine's picture (P1).</summary>
    public MachineScreen Picture { get; }

    /// <summary>The fake virtual keyboard (EM11); its document command shows and hides it.</summary>
    public Border Keyboard { get; }

    /// <summary>The fake media strip (EM11).</summary>
    public Border Media { get; }

    /// <summary>The status information (EM11): frame count, frame time, clock; its document command shows and hides it.</summary>
    public Border StatusInformation { get; }

    /// <summary>
    /// Whether only the machine's picture shows, as in the emulator window's full screen (EM7): the
    /// keyboard, the media strip and the status information hide, and come back as they were.
    /// </summary>
    public bool PictureOnly
    {
        get => _pictureOnly;
        set
        {
            _pictureOnly = value;
            ShowStrips();
        }
    }

    /// <summary>The frames drawn: only while the emulator is shown (EM10).</summary>
    public long DrawnFrames { get; private set; }

    /// <summary>The machine's frame number of the last picture drawn.</summary>
    public long LastDrawnFrame { get; private set; }

    /// <summary>The host's keys, passed to the machine (K1, K2).</summary>
    public MachineKeys Keys { get; }

    /// <summary>The last key the emulator got (EM8); <see langword="null"/> before the first.</summary>
    public Key? LastKey { get; private set; }

    /// <summary>Whether the emulator is shown, so it draws its frames (EM10).</summary>
    public bool IsDrawing => IsEffectivelyVisible && TopLevel.GetTopLevel(this) is not null;

    /// <inheritdoc/>
    protected override void OnAttachedToVisualTree(VisualTreeAttachmentEventArgs e)
    {
        base.OnAttachedToVisualTree(e);
        _window = TopLevel.GetTopLevel(this) as WindowBase;
        if (_window is not null)
        {
            _window.Deactivated += ReleaseKeys;
        }
        Draw();
    }

    /// <inheritdoc/>
    protected override void OnDetachedFromVisualTree(VisualTreeAttachmentEventArgs e)
    {
        base.OnDetachedFromVisualTree(e);
        if (_window is not null)
        {
            _window.Deactivated -= ReleaseKeys;
            _window = null;
        }
        Keys.ReleaseAll();
    }

    /// <inheritdoc/>
    protected override void OnPropertyChanged(AvaloniaPropertyChangedEventArgs change)
    {
        base.OnPropertyChanged(change);
        // K2: key-ups go elsewhere once the emulator loses the focus.
        if (change.Property == IsKeyboardFocusWithinProperty && !IsKeyboardFocusWithin)
        {
            Keys.ReleaseAll();
        }
    }

    /// <inheritdoc/>
    protected override void OnPointerPressed(PointerPressedEventArgs e)
    {
        base.OnPointerPressed(e);
        Focus();
    }

    /// <inheritdoc/>
    protected override void OnKeyDown(KeyEventArgs e)
    {
        base.OnKeyDown(e);
        LastKey = e.Key;
        // A key the machine takes is handled, so it does not move the focus; the others, such as
        // F5 and Cmd+S, are left to the IDE's shortcuts (K2).
        if (Keys.KeyDown(e.PhysicalKey, e.KeyModifiers))
        {
            e.Handled = true;
        }
    }

    /// <inheritdoc/>
    protected override void OnKeyUp(KeyEventArgs e)
    {
        base.OnKeyUp(e);
        Keys.KeyUp(e.PhysicalKey, e.KeyModifiers);
    }

    private void ReleaseKeys(object? sender, EventArgs e) => Keys.ReleaseAll();

    private void ShowStrips()
    {
        Keyboard.IsVisible = _keyboardShown && !_pictureOnly;
        StatusInformation.IsVisible = _statusShown && !_pictureOnly;
        Media.IsVisible = !_pictureOnly;
    }

    private static Border Strip(string kind, Control content) => new() { Classes = { kind }, Child = content };

    private void Draw()
    {
        _status.Text = $"Frame {Machine.FrameCount:N0} · {Machine.FrameMilliseconds:0.00} ms per frame · " +
            $"{Machine.BaseClockFrequency / 1e6:0.0000} MHz · {Machine.State}";
        if (!IsDrawing)
        {
            return;
        }

        if (Picture.Show(Machine.Frames) is { } frame)
        {
            DrawnFrames++;
            LastDrawnFrame = frame;
        }
    }
}
