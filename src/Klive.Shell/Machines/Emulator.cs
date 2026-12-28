using System.Diagnostics;
using System.Globalization;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Threading;
using Klive.Emulation;
using Klive.Emulation.Machines.Zx8081;
using Klive.Emulation.Machines.ZxSpectrum128;
using Klive.Emulation.Machines.ZxSpectrumP3;
using Klive.Emulation.Media;
using Klive.Layout;
using Klive.Layout.Views;
using Klive.Shell.Commands;
using Klive.Shell.Icons;
using Klive.Theming;

namespace Klive.Shell.Machines;

/// <summary>
/// The emulator document (UI shell plan, step 20): the machine's picture (ZX Spectrum 48K plan,
/// P1), a dark rectangle before the first picture; below it, under a splitter that sets its height, the machine's virtual
/// keyboard (K3), then the media strip with the tape (T4) and the disks (ZX Spectrum +2A/+3 plan, U4). In its own window
/// the status information comes last (EM11); in the main window that window's status bar has it. It is always open (EM1) and there
/// is one (C3). It gets keys only while it has the keyboard focus (EM8), and passes them to the
/// machine by their place on the keyboard (ZX Spectrum 48K plan, K1, K2). The machine counts on
/// while another tab is in front; only drawing stops (EM10).
/// </summary>
public sealed class Emulator : DockPanel
{
    /// <summary>The emulator document's id: there is only one (C3).</summary>
    public const string DocumentId = "emulator";

    private readonly TextBlock _media;
    private readonly TextBlock[] _disks;
    private readonly TextBlock _cartridge;
    private readonly TextBlock _romNote;
    private readonly string?[] _diskErrors = new string?[MachineController.DiskSlots];
    private bool _pictureOnly;
    private double _dragStartHeight;
    private WindowBase? _window;
    private long _statusShownAt;
    private (string Name, long Frames, double Last, double Average, long Clock) _statusValues;
    private Size _placedPictureSize;

    /// <summary>
    /// How often a running machine's frames refresh the status information (performance plan,
    /// step 4): text set on every frame would cost a layout pass 50 times a second. A change of
    /// the state, the clock or the machine shows at once.
    /// </summary>
    public static readonly TimeSpan StatusInterval = TimeSpan.FromMilliseconds(250);

    /// <summary>Creates the emulator of <paramref name="machine"/>, and its document.</summary>
    public Emulator(MachineController machine)
    {
        Machine = machine ?? throw new ArgumentNullException(nameof(machine));
        Keys = new MachineKeys(machine);
        Focusable = true;
        Classes.Add("emulator");

        StatusBar.Add(FrameTimeItem);
        StatusBar.Add(FrameCountItem);
        StatusBar.AddRight(MachineTypeItem);
        StatusInformation = Strip("emulatorStatus", new StatusBarView { Model = StatusBar });
        StatusInformation.IsVisible = false;
        _media = new TextBlock { Classes = { "placeholder" } };
        _disks = [.. Enumerable.Range(0, MachineController.MaxDrives).Select(_ => new TextBlock { Classes = { "placeholder" } })];
        _cartridge = new TextBlock { Classes = { "placeholder" }, IsVisible = false };
        _romNote = new TextBlock { Classes = { "placeholder" }, IsVisible = false };
        var media = new StackPanel { Orientation = Avalonia.Layout.Orientation.Horizontal, Children = { _media } };
        media.Children.AddRange(_disks);
        media.Children.Add(_cartridge);
        media.Children.Add(_romNote);
        Media = Strip("emulatorMedia", media);
        UseKeysOf(machine.Machine);
        VirtualKeyboard = KeyboardFor(machine.Machine);
        Keyboard = Strip("emulatorKeyboard", VirtualKeyboard);
        Picture = new MachineScreen
        {
            EmptySize = machine.PictureSize,
            Source = machine.Frames,
        };
        Picture.FrameShown += (_, _) => PictureShown();
        StateOverlay = new MachineStateOverlay();
        Screen = new Border { Classes = { "emulatorScreen" }, Child = new Panel { Children = { Picture, StateOverlay } } };
        // A click on the picture brings back the state overlay a click hid, as in the current Klive IDE.
        Picture.PointerPressed += (_, _) => StateOverlay.Show();
        Picture.ScalingChanged += (_, _) => PlaceStateOverlay();
        // The overlay's step from the picture's corner is a theme's token.
        ActualThemeVariantChanged += (_, _) => PlaceStateOverlay();
        Picture.PropertyChanged += (_, e) =>
        {
            if (e.Property == BoundsProperty)
            {
                PlaceStateOverlay();
            }
        };
        KeyboardSplitter = new LayoutSplitter(
            isHorizontal: true,
            () => _dragStartHeight = Keyboard.Bounds.Height,
            moved => Keyboard.Height = KeyboardHeightFor(_dragStartHeight - moved),
            () => { })
        {
            Classes = { "emulatorSplitter" },
        };
        foreach (var strip in new Control[] { StatusInformation, Media, Keyboard, KeyboardSplitter })
        {
            SetDock(strip, Avalonia.Controls.Dock.Bottom);
            Children.Add(strip);
        }

        Children.Add(Screen);

        Document = new Document(
            DocumentId, "Emulator", IconIds.Emulator, this,
            [
                new PaneCommand("Show/Hide Keyboard", IconIds.Keyboard, new Command("emulator.keyboard", "Show/Hide Keyboard", () =>
                {
                    KeyboardShown = !KeyboardShown;
                })),
            ])
        {
            CanClose = false,
        };

        machine.FrameCompleted += (_, _) => DrawFrame();
        machine.StateChanged += (_, _) => Draw();
        machine.ProgramCounterChanged += (_, _) => Draw();
        machine.Configured += (_, _) =>
        {
            // Another machine waits to be started: its predecessor's picture goes (U1).
            if (!machine.HasStarted)
            {
                Picture.Clear();
                Picture.EmptySize = machine.PictureSize;
            }
            // The 48K's keyboard is the Timex machines' too; the 128K and the +2A/+3 share one (ZX Spectrum
            // 128K plan, K2; ZX Spectrum +2A/+3 plan, K1; ZX Spectrum clones plan, K1). The ZX80's follows its ROM
            // (ZX80 and ZX81 plan, K1, K2).
            UseKeysOf(machine.Machine);
            if (KeyboardFor(machine.Machine, VirtualKeyboard) is { } keyboard)
            {
                VirtualKeyboard = keyboard;
                Keyboard.Child = keyboard;
            }
            Draw();
        };
        machine.TapeChanged += (_, _) => ShowTape();
        machine.DisksChanged += (_, _) => ShowDisks();
        machine.CartridgeChanged += (_, _) => ShowCartridge();
        ShowDisks();
        ShowCartridge();
        Draw();
    }

    /// <summary>The machine it shows.</summary>
    public MachineController Machine { get; }

    /// <summary>The emulator's document: always open, with no close button (EM1).</summary>
    public Document Document { get; }

    /// <summary>The place of the machine's picture, inside a margin.</summary>
    public Border Screen { get; }

    /// <summary>The machine's picture (P1).</summary>
    public MachineScreen Picture { get; }

    /// <summary>The machine's state over the top left of its picture, as in the current Klive IDE.</summary>
    public MachineStateOverlay StateOverlay { get; }

    /// <summary>The strip of the virtual keyboard (EM11); its document command shows and hides it.</summary>
    public Border Keyboard { get; }

    /// <summary>
    /// The splitter between the screen and the keyboard: dragging it sets the keyboard's height,
    /// within <see cref="MinKeyboardHeight"/> and a screen of <see cref="MinScreenHeight"/>.
    /// </summary>
    public LayoutSplitter KeyboardSplitter { get; }

    /// <summary>The keyboard's least height, with its margin, as the project author set it.</summary>
    public const double MinKeyboardHeight = 200;

    /// <summary>The least height the keyboard leaves to the screen.</summary>
    public const double MinScreenHeight = 120;

    /// <summary>The machine's virtual keyboard: the 48K's (K3), or the 128K's (ZX Spectrum 128K plan, K2), which the +2A/+3 has too, or the ZX81's or the ZX80's (ZX80 and ZX81 plan, K2).</summary>
    public SpectrumKeyboard VirtualKeyboard { get; private set; }

    /// <summary>The media strip (EM11): the tape in the deck and where it plays (T4), each drive's disk, and the cartridge.</summary>
    public Border Media { get; }

    /// <summary>The media strip's text for the tape.</summary>
    public string? MediaText => _media.Text;

    /// <summary>Why the last tape could not be read or saved; the media strip shows it until the next tape.</summary>
    public string? TapeError
    {
        get;
        set
        {
            field = value;
            ShowTape();
        }
    }

    /// <summary>The media strip's text for a drive, 0 for A:; <see langword="null"/> for one the machine has not.</summary>
    public string? DiskText(int drive) => _disks[drive].IsVisible ? _disks[drive].Text : null;

    /// <summary>
    /// Says in the media strip why a drive's disk could not be read or written, or, with
    /// <see langword="null"/>, that all is well again. The drive is the machine's, or
    /// <paramref name="system"/>'s, whose error shows when a machine of it is back.
    /// </summary>
    public void SetDiskError(int drive, string? error, DiskSystem? system = null)
    {
        _diskErrors[MachineController.DiskSlot(system ?? Machine.DiskSystem, drive)] = error;
        ShowDisks();
    }

    /// <summary>The media strip's text for the cartridge; <see langword="null"/> for a machine without a port for one.</summary>
    public string? CartridgeText => _cartridge.IsVisible ? _cartridge.Text : null;

    /// <summary>
    /// Why the last cartridge could not be read (ZX Spectrum clones plan, U3); the media strip shows it until the
    /// next one goes in or out.
    /// </summary>
    public string? CartridgeError
    {
        get;
        set
        {
            field = value;
            ShowCartridge();
        }
    }

    /// <summary>The media strip's text about the user's own ROMs, or <see langword="null"/>.</summary>
    public string? RomNote => _romNote.IsVisible ? _romNote.Text : null;

    /// <summary>
    /// Says in the media strip that a ROM of the user's own is missing or cannot be used, so why a machine
    /// has no drives or runs other ROMs (ZX Spectrum clones plan, R1); <see langword="null"/> for nothing to say.
    /// </summary>
    public void SetRomNote(string? note, bool isError = false)
    {
        _romNote.Text = note;
        _romNote.IsVisible = note is not null;
        _romNote.Classes.Set("error", isError);
        ToolTip.SetTip(_romNote, note);
        ShowTape();
    }

    /// <summary>
    /// The strip of the status information (EM11, ZX Spectrum 48K plan, U3), which shows
    /// <see cref="StatusBar"/> while the emulator is in its own window (<see cref="InOwnWindow"/>).
    /// </summary>
    public Border StatusInformation { get; }

    /// <summary>
    /// The status information: on the left the frame's time and the frame count, each with an icon
    /// as in the current Klive IDE, and at the right end the machine's type. The main window's
    /// status bar shows the same items.
    /// </summary>
    public StatusBarModel StatusBar { get; } = new();

    /// <summary>The machine's time for the last frame and on average, in milliseconds: "02.410 / 02.395".</summary>
    public StatusBarItem FrameTimeItem { get; } = new("machine.frameTime", "Frame Time (Last / Average, ms)") { Icon = IconIds.FrameTime };

    /// <summary>The frames since the machine's start: "1,234".</summary>
    public StatusBarItem FrameCountItem { get; } = new("machine.frameCount", "Frame Count") { Icon = IconIds.FrameCount };

    /// <summary>The machine's name and its clock with the multiplier: "ZX Spectrum 48K (3.500 MHz)".</summary>
    public StatusBarItem MachineTypeItem { get; } = new("machine.type", "Machine Type");

    /// <summary>
    /// Whether the emulator is popped out into its own window, so it shows its status information
    /// itself; among the main window's documents that window's status bar shows it.
    /// </summary>
    public bool InOwnWindow
    {
        get;
        set
        {
            field = value;
            ShowStrips();
        }
    }

    /// <summary>The machine's name, which the machine type starts with.</summary>
    public string MachineName
    {
        get;
        set
        {
            field = value;
            Draw();
        }
    } = "";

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

    /// <summary>
    /// Whether the virtual keyboard is shown (outside the picture-only mode): its document command
    /// and the toolbar's Show/Hide Keyboard turn it.
    /// </summary>
    public bool KeyboardShown
    {
        get;
        set
        {
            if (field == value)
            {
                return;
            }
            field = value;
            ShowStrips();
            KeyboardShownChanged?.Invoke(this, EventArgs.Empty);
        }
    } = true;

    /// <summary>Raised when <see cref="KeyboardShown"/> changed.</summary>
    public event EventHandler? KeyboardShownChanged;

    /// <summary>The frames drawn: only while the emulator is shown (EM10).</summary>
    public long DrawnFrames { get; private set; }

    /// <summary>The machine's frame number of the last picture drawn.</summary>
    public long LastDrawnFrame { get; private set; }

    /// <summary>The host's keys and the virtual keyboard's clicks, passed to the machine (K1-K3).</summary>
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
        Keyboard.IsVisible = KeyboardShown && !_pictureOnly;
        KeyboardSplitter.IsVisible = Keyboard.IsVisible;
        StatusInformation.IsVisible = InOwnWindow && !_pictureOnly;
        Media.IsVisible = !_pictureOnly;
    }

    /* The keyboard's height for a drag: the screen keeps its least height, then the keyboard */
    private double KeyboardHeightFor(double height)
    {
        var room = Screen.Bounds.Height + Keyboard.Bounds.Height - MinScreenHeight;
        return Math.Max(MinKeyboardHeight, Math.Min(height, room));
    }

    private void ShowTape()
    {
        _media.Classes.Set("error", TapeError is not null);
        _media.Text = (TapeError, Machine.TapeName) switch
        {
            ({ } error, _) => $"Tape: {error}",
            // The disks and the cartridge need the hint's room.
            (null, null) when Machine.DriveCount > 0 || Machine.HasCartridgePort || _romNote.IsVisible => "Tape: none",
            (null, null) => "Tape: none. Machine › Tape › Select Tape File... puts one in the deck.",
            // A ZX80's or a ZX81's tape is one program.
            (null, { } name) when Machine.TapeSystem != TapeSystem.Spectrum =>
                Machine.TapeBlockIndex >= Machine.TapeBlockCount ? $"Tape: {name} · at its end" : $"Tape: {name}",
            (null, { } name) when Machine.TapeBlockIndex >= Machine.TapeBlockCount =>
                $"Tape: {name} · at its end ({Machine.TapeBlockCount} blocks)",
            (null, { } name) => $"Tape: {name} · block {Machine.TapeBlockIndex + 1} of {Machine.TapeBlockCount}",
        };
    }

    /* Each drive's disk, whether it is protected, and what went wrong; the tooltip has what the strip cuts */
    private void ShowDisks()
    {
        for (var drive = 0; drive < _disks.Length; drive++)
        {
            var (text, disk, error) = (_disks[drive], Machine.DiskIn(drive), _diskErrors[MachineController.DiskSlot(Machine.DiskSystem, drive)]);
            text.IsVisible = drive < Machine.DriveCount;
            text.Classes.Set("error", error is not null);
            text.Text = $"{(char)('A' + drive)}: " + (disk, error) switch
            {
                (null, null) => "no disk",
                (null, _) => error,
                (_, null) => disk.Name + (disk.WriteProtected ? " (write protected)" : disk.SavesChanges ? "" : " (changes are not saved)"),
                _ => $"{disk.Name} · {error}",
            };
            ToolTip.SetTip(text, text.Text);
        }
        ShowTape();
    }

    /* As a disk: the cartridge's file, and what went wrong */
    private void ShowCartridge()
    {
        _cartridge.IsVisible = Machine.HasCartridgePort;
        _cartridge.Classes.Set("error", CartridgeError is not null);
        _cartridge.Text = "Cartridge: " + (Machine.CartridgeName, CartridgeError) switch
        {
            (null, null) => "none",
            ({ } name, null) => name,
            (null, { } error) => error,
            ({ } name, { } error) => $"{name} · {error}",
        };
        ToolTip.SetTip(_cartridge, _cartridge.Text);
        ShowTape();
    }

    /* The overlay sits a step in from the picture's top left corner, wherever the picture is centred */
    private void PlaceStateOverlay()
    {
        _placedPictureSize = Picture.PictureSize;
        var bounds = Picture.PictureBounds;
        var step = this.TryFindResource(TokenKeys.Space2, out var value) && value is double space ? space : 0;
        StateOverlay.Margin = new Thickness(bounds.X + step, bounds.Y + step, 0, 0);
    }

    private static Border Strip(string kind, Control content) => new() { Classes = { kind }, Child = content };

    /* The keyboard of `machine`, or null when `current` is already one */
    private SpectrumKeyboard? KeyboardFor(IMachine machine, SpectrumKeyboard? current) => machine switch
    {
        ZxSpectrum128Machine or ZxSpectrumP3Machine => current is ZxSpectrum128Keyboard ? null : new ZxSpectrum128Keyboard(Keys),
        Zx8081Machine { Model.HasZx81Rom: true } => current is Zx81Keyboard ? null : new Zx81Keyboard(Keys),
        Zx8081Machine => current is Zx80Keyboard ? null : new Zx80Keyboard(Keys),
        _ => current is ZxSpectrum48Keyboard ? null : new ZxSpectrum48Keyboard(Keys),
    };

    /* The host's keys as `machine` has them */
    private void UseKeysOf(IMachine machine)
    {
        if (machine is Zx8081Machine { Model: var model })
        {
            Keys.UseLayout(model.HasZx81Rom ? Zx8081KeyMapping.Zx81 : Zx8081KeyMapping.Zx80, hasSymbolShift: false);
        }
        else
        {
            Keys.UseLayout(SpectrumKeyMapping.Default, hasSymbolShift: true);
        }
    }

    private SpectrumKeyboard KeyboardFor(IMachine machine) => KeyboardFor(machine, null)!;

    /* A frame the machine completed; the frame diagnostic, when it is on, measures its handling */
    private void DrawFrame()
    {
        if (Machine.Statistics is not { } statistics)
        {
            DrawMachineFrame();
            return;
        }
        var allocated = GC.GetAllocatedBytesForCurrentThread();
        var start = Stopwatch.GetTimestamp();
        DrawMachineFrame();
        statistics.RecordDraw(
            Stopwatch.GetElapsedTime(start).TotalMilliseconds, GC.GetAllocatedBytesForCurrentThread() - allocated);
    }

    /*
     * A frame's work, kept small (performance plan, steps 4 and 5): the status information at most
     * every StatusInterval, and a request for the picture, which copies the newest frame when it
     * renders. The overlay's text follows the state, not the frames.
     */
    private void DrawMachineFrame()
    {
        // The last frame of a run that paused or stopped shows at once: nothing comes after it.
        if (Machine.State != MachineState.Running || Stopwatch.GetElapsedTime(_statusShownAt) >= StatusInterval)
        {
            ShowStatus();
        }
        ShowPicture();
    }

    /* Everything, for a change of the state, the clock, the machine or the window */
    private void Draw()
    {
        ShowStatus();
        StateOverlay.Update(Machine);
        ShowPicture();
        // After the picture: its size decides where it sits.
        PlaceStateOverlay();
    }

    /* The status information; the text is made again only when something in it changed */
    private void ShowStatus()
    {
        _statusShownAt = Stopwatch.GetTimestamp();
        var shown = (MachineName, Machine.FrameCount, Machine.LastFrameCpuMilliseconds,
            Machine.AverageFrameCpuMilliseconds, Machine.ClockFrequency);
        if (shown == _statusValues)
        {
            return;
        }
        _statusValues = shown;
        FrameTimeItem.Text = string.Create(
            CultureInfo.InvariantCulture,
            $"{Machine.LastFrameCpuMilliseconds:00.000} / {Machine.AverageFrameCpuMilliseconds:00.000}");
        FrameCountItem.Text = Machine.FrameCount.ToString("N0", CultureInfo.InvariantCulture);
        MachineTypeItem.Text = string.Create(
            CultureInfo.InvariantCulture, $"{MachineName} ({Machine.ClockFrequency / 1e6:0.000} MHz)").TrimStart();
    }

    /* The picture renders again only where it is shown: behind another tab it is not (EM10) */
    private void ShowPicture()
    {
        if (IsDrawing)
        {
            Picture.InvalidateVisual();
        }
    }

    /* In the picture's render, after it copied a newer frame: nothing here may change the layout */
    private void PictureShown()
    {
        DrawnFrames++;
        LastDrawnFrame = Picture.ShownFrame;
        // The copy into the bitmap; the upload to the GPU happens later, on the render thread.
        Machine.Statistics?.RecordPicture(Picture.LastCopyMilliseconds);
        if (Picture.PictureSize != _placedPictureSize)
        {
            // The overlay's place follows the picture's size, after the render.
            Dispatcher.UIThread.Post(PlaceStateOverlay);
        }
    }
}
