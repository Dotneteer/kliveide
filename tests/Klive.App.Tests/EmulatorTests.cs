using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Input;
using Avalonia.Media;
using Avalonia.Threading;
using Klive.Emulation.Spectrum;
using Klive.Layout.Views;
using Klive.Shell.Audio;
using Klive.Shell.Commands;
using Klive.Shell.Documents;
using Klive.Shell.Machines;
using Klive.Shell.Menus;
using Xunit;

namespace Klive.App.Tests;

/// <summary>
/// The fake emulator document and the machine's controls (UI shell plan, step 20), on the real
/// machine's controller (ZX Spectrum 48K plan, step 4).
/// </summary>
public sealed class EmulatorTests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("klive-emulator-");
    private readonly List<MainWindow> _windows = [];

    private static App App => (App)Application.Current!;

    /*
     * Each window closes, which ends its machine's thread: a machine left running posts its
     * frames into the next tests' dispatcher, whose cleanup then lays out a window of a test gone
     * by ("Could not create glyphTypeface" on CI).
     */
    public void Dispose()
    {
        foreach (var window in _windows)
        {
            window.Close();
        }
        _folder.Delete(recursive: true);
    }

    private MainWindow Open()
    {
        App.MenuBar = MenuBarKind.MacOSNative;
        var window = App.CreateMainWindow();
        _windows.Add(window);
        window.Show();
        Settle(window);
        return window;
    }

    private static void Settle(MainWindow window)
    {
        window.UpdateLayout();
        Dispatcher.UIThread.RunJobs();
        window.UpdateLayout();
    }

    private static void Run(MainWindow window, string id)
    {
        Assert.True(App.Commands.Run(id), $"{id} could not run");
        Settle(window);
    }

    /* Lets the machine thread run until the window has seen `count` more frames */
    private static void WaitForFrames(MainWindow window, int count)
    {
        var target = window.Machine.FrameCount + count;
        var started = DateTime.UtcNow;
        while (window.Machine.FrameCount < target && DateTime.UtcNow - started < TimeSpan.FromSeconds(10))
        {
            Thread.Sleep(5);
            Dispatcher.UIThread.RunJobs();
        }
        Assert.True(window.Machine.FrameCount >= target, $"{window.Machine.FrameCount} frames, waiting for {target}");
    }

    /*
     * The picture is drawn at a render, which the headless dispatcher may run before or after the
     * frame's report: render once more, then compare with the frames reported before it.
     */
    private static void AssertDrawnFrameIsCurrent(MainWindow window)
    {
        var reported = window.Machine.FrameCount;
        window.CaptureRenderedFrame()?.Dispose();
        var drawn = window.Emulator.LastDrawnFrame;
        Assert.True(drawn >= reported, $"{drawn} drawn, {reported} reported");
    }

    private static Button[] Toolbar(MainWindow window) =>
        [.. window.GetControl<StackPanel>("MachineControls").Children.OfType<Button>()];

    // EM4, EM9
    [AvaloniaFact]
    public void The_toolbars_controls_change_the_machines_state_and_Run_focuses_the_emulator()
    {
        var window = Open();
        var machine = window.Machine;
        // The machine's controls: the first eight buttons; the keyboard and the tape's follow.
        var buttons = Toolbar(window)[..8];
        Assert.Equal(
            ["Run Machine", "Debug Machine", "Pause", "Stop", "Restart", "Step Into", "Step Over", "Step Out"],
            buttons.Select(b => (string?)ToolTip.GetTip(b)));
        Assert.Equal([true, true, false, false, false, false, false, false], buttons.Select(b => b.IsEffectivelyEnabled));
        Assert.Equal("Welcome", window.Documents.ActiveDocument!.Name);

        Run(window, CommandIds.MachineRun);
        Assert.Equal(MachineState.Running, machine.State);
        Assert.Same(window.Emulator.Document, window.Documents.ActiveDocument);
        Assert.True(window.Emulator.IsKeyboardFocusWithin);
        Assert.Equal("Machine: running", window.StatusBarModel.Left[0].Text);
        Assert.Equal([false, false, true, true, true, false, false, false], buttons.Select(b => b.IsEffectivelyEnabled));

        WaitForFrames(window, 1);

        Run(window, CommandIds.MachinePause);
        Assert.Equal("Continue", ToolTip.GetTip(buttons[0]));
        Assert.Equal("Continue Debugging", ToolTip.GetTip(buttons[1]));
        // R2: the Step commands wait for the debugging plan.
        Assert.Equal([true, true, false, true, true, false, false, false], buttons.Select(b => b.IsEffectivelyEnabled));
        Assert.False(App.Commands.Run(CommandIds.StepOver));

        Run(window, CommandIds.MachineDebug);
        Assert.True(machine.IsDebugging);
        Assert.Equal("Machine: debugging", window.StatusBarModel.Left[0].Text);
        WaitForFrames(window, 1);
        // Checked before the dispatcher runs: the restarted run starts its count again.
        Assert.True(App.Commands.Run(CommandIds.MachineRestart));
        Assert.Equal(0, machine.FrameCount);

        Run(window, CommandIds.MachineStop);
        Assert.Equal(MachineState.Stopped, machine.State);
        Assert.Equal("Run Machine", ToolTip.GetTip(buttons[0]));
    }

    // EM8, K1, K2
    [AvaloniaFact]
    public async Task Keys_reach_the_machines_matrix_only_while_the_emulator_has_the_focus()
    {
        var window = Open();
        var emulator = window.Emulator;
        Run(window, CommandIds.MachineRun);
        WaitForFrames(window, 1);
        var path = Path.Combine(_folder.FullName, "main.kz80.asm");
        await File.WriteAllTextAsync(path, "");
        var file = await window.CodeFiles.OpenAsync(path);
        window.Documents.Split(file, Klive.Layout.SplitSide.Right);
        Settle(window);

        // The emulator is shown, but the code editor has the focus: the editor gets the key.
        var editor = ((FakeCodeEditor)file.Content!).TextBox;
        editor.Focus();
        window.Documents.ActiveRegion.Select(window.Documents.ActiveRegion.Documents[0]);
        Settle(window);
        Assert.False(emulator.IsKeyboardFocusWithin);
        window.KeyPressQwerty(PhysicalKey.A, RawInputModifiers.None);
        Settle(window);
        WaitForFrames(window, 2);
        Assert.Null(emulator.LastKey);
        Assert.Equal(0, window.Spectrum.GetKeyboardLine(1));

        // A click on the emulator gives it the focus, and the keys, by their place: Q is line 2, bit 0.
        window.FocusEmulator();
        Settle(window);
        Assert.True(emulator.IsKeyboardFocusWithin);
        window.KeyPressQwerty(PhysicalKey.Q, RawInputModifiers.None);
        Assert.Equal(Key.Q, emulator.LastKey);
        WaitUntil(() => window.Spectrum.GetKeyboardLine(2) == 0x01, "Q down in the matrix");

        // The focus moves to the editor before Q's key-up: the emulator lets go of it.
        window.Documents.Open(file);
        Settle(window);
        editor.Focus();
        Settle(window);
        Assert.False(emulator.IsKeyboardFocusWithin);
        Assert.Empty(emulator.Keys.Pressed);
        WaitUntil(() => window.Spectrum.GetKeyboardLine(2) == 0x00, "Q up in the matrix");

        // The IDE's shortcuts still work while the emulator has the keys: F4 stops the machine.
        window.FocusEmulator();
        Settle(window);
        window.KeyPressQwerty(PhysicalKey.F4, RawInputModifiers.None);
        Settle(window);
        Assert.Equal(MachineState.Stopped, window.Machine.State);
    }

    private static void WaitUntil(Func<bool> condition, string what)
    {
        var started = DateTime.UtcNow;
        while (!condition() && DateTime.UtcNow - started < TimeSpan.FromSeconds(10))
        {
            Thread.Sleep(5);
            Dispatcher.UIThread.RunJobs();
        }
        Assert.True(condition(), what);
    }

    // EM1, C3
    [AvaloniaFact]
    public async Task Closing_commands_leave_the_emulator_open_and_opening_it_again_brings_it_to_the_front()
    {
        var window = Open();
        var emulator = window.Emulator.Document;
        var region = window.Documents.ActiveRegion;
        var view = window.GetControl<DocumentAreaView>("DocumentAreaView").ViewOf(region);
        Assert.False(view.CloseButtonOf(emulator).IsVisible);
        var items = RegionView.TabMenuItems(window.Documents, emulator).OfType<MenuItem>().ToList();
        Assert.False(items.Single(i => (string?)i.Header == "Close").IsEnabled);

        window.FakeDocuments.OpenMemory();
        Assert.True(await region.CloseOthersAsync(window.Documents.ActiveDocument!));
        Assert.Equal(["Emulator", "Memory"], region.Documents.Select(d => d.Name));
        Assert.True(await region.CloseAllAsync());
        Assert.Equal([emulator], region.Documents);
        Assert.False(RegionView.TabMenuItems(window.Documents, emulator).OfType<MenuItem>().Single(i => (string?)i.Header == "Close All").IsEnabled);

        window.FakeDocuments.OpenWelcome();
        window.FocusEmulator();
        Settle(window);
        Assert.Same(emulator, window.Documents.ActiveDocument);
        Assert.Single(window.Documents.Regions.SelectMany(r => r.Documents), d => d.Id == Emulator.DocumentId);
    }

    // EM10
    [AvaloniaFact]
    public void Behind_another_tab_the_machine_counts_on_and_drawing_stops()
    {
        var window = Open();
        var emulator = window.Emulator;
        // The machine runs on its own thread while the test lets the dispatcher run: counts are relative.
        Run(window, CommandIds.MachineRun);
        WaitForFrames(window, 1);
        // R3: the picture drawn is at least as new as the frame reported.
        AssertDrawnFrameIsCurrent(window);

        window.FakeDocuments.OpenWelcome();
        Settle(window);
        var drawn = emulator.DrawnFrames;
        var lastDrawn = emulator.LastDrawnFrame;
        WaitForFrames(window, 10);
        Assert.Equal(drawn, emulator.DrawnFrames);
        Assert.Equal(lastDrawn, emulator.LastDrawnFrame);

        window.FocusEmulator();
        Settle(window);
        WaitForFrames(window, 1);
        AssertDrawnFrameIsCurrent(window);
        Assert.True(emulator.DrawnFrames > drawn);
        Run(window, CommandIds.MachineStop);
    }

    // P1
    [AvaloniaFact]
    public void Before_the_first_picture_the_screen_is_a_dark_rectangle_on_the_documents_ground()
    {
        var window = Open();
        window.Width = 1600;
        window.Height = 1200;
        window.Documents.Open(window.Emulator.Document);
        Settle(window);
        var picture = window.Emulator.Picture;
        Assert.Null(picture.Bitmap);
        var bounds = picture.PictureBounds;
        Assert.Equal(352.0 / 288.0, bounds.Width / bounds.Height, 3);

        Color At(Point point)
        {
            using var frame = window.CaptureRenderedFrame()!;
            var at = picture.TranslatePoint(point, window)!.Value;
            return MainWindowFrameTests.Pixel(frame, (int)at.X, (int)at.Y);
        }
        Color Token(string key) =>
            ((ISolidColorBrush)window.FindResource(window.ActualThemeVariant, key)!).Color;
        var ground = Token("Klive.Surface.Canvas");
        // Beside the picture, where the bezel was, the document's ground shows.
        var beside = bounds.Width < picture.Bounds.Width
            ? new Point(bounds.Left / 2, bounds.Center.Y)
            : new Point(bounds.Center.X, bounds.Top / 2);
        Assert.Equal(Token("Klive.Device.Screen"), At(bounds.Center));
        Assert.Equal(ground, At(beside));

        // The machine's picture takes the rectangle's place, and stays after a stop.
        Run(window, CommandIds.MachineRun);
        WaitForFrames(window, 120);
        Run(window, CommandIds.MachineStop);
        Settle(window);
        Assert.NotNull(picture.Bitmap);
        Assert.Equal(Color.FromRgb(0xaa, 0xaa, 0xaa), At(bounds.Center));
        Assert.Equal(ground, At(beside));
    }

    // P1
    [AvaloniaFact]
    public void The_emulator_draws_the_machines_boot_screen_sharp_and_in_proportion()
    {
        var window = Open();
        // Room for the picture at more than its own size, so it is drawn with sharp pixels.
        window.Width = 1600;
        window.Height = 1200;
        var picture = window.Emulator.Picture;
        Run(window, CommandIds.MachineRun);
        WaitForFrames(window, 120);
        Run(window, CommandIds.MachinePause);
        Settle(window);

        var bitmap = picture.Bitmap!;
        Assert.Equal(new PixelSize(352, 288), bitmap.PixelSize);
        var bounds = picture.PictureBounds;
        Assert.True(bounds.Width >= 352, $"{bounds.Width} wide");
        Assert.Equal(352.0 / 288.0, bounds.Width / bounds.Height, 3);
        Assert.True(Math.Abs(bounds.Center.X - (picture.Bounds.Width / 2)) < 1 && Math.Abs(bounds.Center.Y - (picture.Bounds.Height / 2)) < 1);

        using var frame = window.CaptureRenderedFrame()!;
        var origin = picture.TranslatePoint(bounds.TopLeft, window)!.Value;
        var scale = bounds.Width / 352;
        Color At(int x, int y) => MainWindowFrameTests.Pixel(frame, (int)(origin.X + ((x + 0.5) * scale)), (int)(origin.Y + ((y + 0.5) * scale)));

        // The ROM's screen: white paper and border, the copyright line in black ink on the last
        // row (48 pixels of border, then 23 character rows of 8 lines), and nothing in the first.
        var white = Color.FromRgb(0xaa, 0xaa, 0xaa);
        Assert.Equal(white, At(4, 4));
        Assert.Equal(white, At(176, 144));
        int Ink(int row) =>
            Enumerable.Range(48, 256).Sum(x => Enumerable.Range(48 + (row * 8), 8).Count(y => At(x, y) == Colors.Black));
        Assert.True(Ink(23) > 100, $"{Ink(23)} ink pixels in the copyright line");
        Assert.Equal(0, Ink(0));

        Run(window, CommandIds.MachineStop);
    }

    // K3
    [AvaloniaFact]
    public void Clicks_on_the_virtual_keyboard_press_keys_and_the_shifts_latch()
    {
        var window = Open();
        window.Width = 1600;
        window.Height = 1200;
        var keyboard = window.Emulator.VirtualKeyboard;
        Run(window, CommandIds.MachineRun);
        WaitForFrames(window, 2);
        Settle(window);
        Assert.True(keyboard.Bounds.Width > 500, $"{keyboard.Bounds.Width} wide");

        // Every legend is a place to click of its own.
        var places = 0;
        foreach (var key in Enum.GetValues<SpectrumKey>())
        {
            foreach (var zone in Enum.GetValues<KeyZone>())
            {
                if (keyboard.PointOf(key, zone) is { } point)
                {
                    places++;
                    Assert.Equal((key, zone), keyboard.HitTest(point));
                }
            }
        }
        // 40 keys; 36 with a Symbol Shift legend, an extended legend above (the ink, on a number
        // key) and one below; 10 Caps Shift legends above the numbers; 8 graphics blocks.
        Assert.Equal(40 + (3 * 36) + 10 + 8, places);

        Point At(SpectrumKey key, KeyZone zone) =>
            keyboard.TranslatePoint(keyboard.PointOf(key, zone)!.Value, window)!.Value;
        Color Ground(SpectrumKey key)
        {
            using var frame = window.CaptureRenderedFrame()!;
            var point = keyboard.TranslatePoint(keyboard.GroundOf(key), window)!.Value;
            return MainWindowFrameTests.Pixel(frame, (int)point.X, (int)point.Y);
        }
        var keyColor = Color.Parse("#707070");
        Assert.Equal(keyColor, Ground(SpectrumKey.Q));

        // A click holds the key until the button goes up: Q is line 2, bit 0.
        var q = At(SpectrumKey.Q, KeyZone.Key);
        window.MouseDown(q, MouseButton.Left);
        Settle(window);
        WaitUntil(() => window.Spectrum.GetKeyboardLine(2) == 0x01, "Q down in the matrix");
        Assert.NotEqual(keyColor, Ground(SpectrumKey.Q));
        window.MouseUp(q, MouseButton.Left);
        Settle(window);
        WaitUntil(() => window.Spectrum.GetKeyboardLine(2) == 0x00, "Q up in the matrix");

        // Caps Shift (line 0, bit 0) stays down after its click...
        var capsShift = At(SpectrumKey.CShift, KeyZone.Key);
        window.MouseDown(capsShift, MouseButton.Left);
        window.MouseUp(capsShift, MouseButton.Left);
        Settle(window);
        WaitForFrames(window, 2);
        Assert.Equal(0x01, window.Spectrum.GetKeyboardLine(0));
        Assert.Equal([SpectrumKey.CShift], window.Emulator.Keys.Latched);
        Assert.NotEqual(keyColor, Ground(SpectrumKey.CShift));

        // ...until the next key's click ends: 1 is line 3, bit 0.
        var one = At(SpectrumKey.N1, KeyZone.Key);
        window.MouseDown(one, MouseButton.Left);
        Settle(window);
        WaitUntil(() => window.Spectrum.GetKeyboardLine(3) == 0x01 && window.Spectrum.GetKeyboardLine(0) == 0x01,
            "Caps Shift and 1 down in the matrix");
        window.MouseUp(one, MouseButton.Left);
        Settle(window);
        WaitUntil(() => window.Spectrum.GetKeyboardLine(3) == 0x00 && window.Spectrum.GetKeyboardLine(0) == 0x00,
            "Caps Shift and 1 up in the matrix");
        Assert.Empty(window.Emulator.Keys.Latched);
        Assert.Equal(keyColor, Ground(SpectrumKey.CShift));

        // An extended-mode legend types both shifts, then the key, by itself.
        // The machine thread holds each keystroke for a frame or two, so a sampler thread watches
        // the matrix: a poll from the UI thread can miss a press on a slow runner.
        var bothShifts = false;
        var qTyped = false;
        using var sampling = new CancellationTokenSource();
        var sampler = new Thread(() =>
        {
            while (!sampling.IsCancellationRequested)
            {
                bothShifts |= window.Spectrum.GetKeyboardLine(0) == 0x01 && window.Spectrum.GetKeyboardLine(7) == 0x02;
                qTyped |= window.Spectrum.GetKeyboardLine(2) == 0x01;
                Thread.SpinWait(50);
            }
        })
        { IsBackground = true };
        sampler.Start();
        // Wait until the machine takes a typed sequence (it runs, types nothing, no click holds keys).
        // Then, with no dispatcher job between, draw the layout the click is aimed at: the click lands
        // where the last frame drew the keyboard, and a job can move it.
        WaitUntil(() => window.Machine.State == MachineState.Running && !window.Machine.IsTyping && !window.Emulator.Keys.IsClicking,
            "the machine ready to type");
        window.UpdateLayout();
        window.CaptureRenderedFrame()?.Dispose();
        var extendedQ = At(SpectrumKey.Q, KeyZone.Extended);
        var target = window.InputHitTest(extendedQ);
        window.MouseDown(extendedQ, MouseButton.Left);
        // The headless MouseDown runs the dispatcher's jobs and a render around the click: on a slow
        // runner the typing can be over, its end reported, before it returns. So the sampler's
        // record is what shows the click typed, not IsTyping right after it.
        var click = $"state {window.Machine.State}, clicking {window.Emulator.Keys.IsClicking}, "
            + $"hit {keyboard.HitTest(window.TranslatePoint(extendedQ, keyboard)!.Value)}, input element {target}";
        WaitUntil(() => !window.Machine.IsTyping, "the typing done");
        sampling.Cancel();
        sampler.Join();
        Assert.True(bothShifts, $"both shifts down in the matrix after the click: {click}");
        Assert.True(qTyped, $"Q typed after the click: {click}");
        window.MouseUp(At(SpectrumKey.Q, KeyZone.Extended), MouseButton.Left);
        Assert.True(Enumerable.Range(0, 8).All(line => window.Spectrum.GetKeyboardLine(line) == 0));

        Run(window, CommandIds.MachineStop);
    }

    // K3
    [AvaloniaFact]
    public void The_splitter_sets_the_keyboards_height_and_the_keys_keep_a_margin()
    {
        var window = Open();
        window.Width = 1600;
        window.Height = 1200;
        var emulator = window.Emulator;
        window.Documents.Open(emulator.Document);
        Settle(window);
        var splitter = emulator.KeyboardSplitter;
        Assert.Equal(260, emulator.Keyboard.Bounds.Height);
        Assert.Equal(4, splitter.Bounds.Height);
        Assert.Equal(emulator.Keyboard.Bounds.Top, splitter.Bounds.Bottom);
        Assert.Equal(new Point(8, 8), emulator.VirtualKeyboard.Bounds.TopLeft);
        Assert.Equal(260 - 16, emulator.VirtualKeyboard.Bounds.Height);

        void Drag(double by)
        {
            var from = splitter.TranslatePoint(new Point(splitter.Bounds.Width / 2, 2), window)!.Value;
            window.MouseDown(from, MouseButton.Left);
            window.MouseMove(new Point(from.X, from.Y + (by / 2)), RawInputModifiers.LeftMouseButton);
            window.MouseMove(new Point(from.X, from.Y + by), RawInputModifiers.LeftMouseButton);
            window.MouseUp(new Point(from.X, from.Y + by), MouseButton.Left);
            Settle(window);
        }

        // Up makes the keyboard taller, down shorter.
        Drag(-100);
        Assert.Equal(360, emulator.Keyboard.Bounds.Height);
        Assert.Equal(emulator.Keyboard.Bounds.Top, splitter.Bounds.Bottom);
        Drag(1000);
        Assert.Equal(Emulator.MinKeyboardHeight, emulator.Keyboard.Bounds.Height);
        // The screen keeps its least height.
        Drag(-2000);
        Assert.Equal(Emulator.MinScreenHeight, emulator.Screen.Bounds.Height, 0.5);

        // The splitter hides with the keyboard.
        emulator.Document.Commands[0].Command.Execute(null);
        Settle(window);
        Assert.False(splitter.IsEffectivelyVisible);
        emulator.Document.Commands[0].Command.Execute(null);
        emulator.PictureOnly = true;
        Settle(window);
        Assert.False(splitter.IsEffectivelyVisible);
        emulator.PictureOnly = false;
        Settle(window);
        Assert.True(splitter.IsEffectivelyVisible);
    }

    // A1, A2
    [AvaloniaFact]
    public void The_machines_sound_plays_through_SDL_at_the_devices_rate()
    {
        var window = Open();
        Assert.True(window.Audio is not null, window.AudioError);
        Assert.Equal("dummy", SdlAudioOutput.DriverName);
        var ring = window.Machine.AudioRing!;
        Assert.Equal(window.Audio.SampleRate * 69_888.0 / 3_500_000, ring.SamplesPerFrame, 6);

        // The device takes the samples while the machine runs: playback starts, and the queue
        // stays bounded.
        Run(window, CommandIds.MachineRun);
        WaitForFrames(window, 25);
        WaitUntil(() => !ring.IsPriming, "the sound playing");
        Assert.InRange(ring.QueuedFrames, 0, AudioRing.MaxLagFrames);

        // A pause empties the ring, on the machine thread too: a frame it was making when the
        // pause came is not left in it.
        Run(window, CommandIds.MachinePause);
        WaitUntil(() => ring.QueuedFrames == 0, "the ring emptied by the pause");
        Thread.Sleep(50);
        Assert.Equal(0, ring.QueuedFrames);
        Run(window, CommandIds.MachineStop);
    }

    // EM11
    [AvaloniaFact]
    public void The_keyboard_and_the_status_information_show_and_hide()
    {
        var window = Open();
        var emulator = window.Emulator;
        Assert.True(emulator.Keyboard.IsVisible && emulator.Media.IsVisible && emulator.StatusInformation.IsVisible);

        foreach (var command in emulator.Document.Commands)
        {
            command.Command.Execute(null);
        }

        Assert.False(emulator.Keyboard.IsVisible);
        Assert.False(emulator.StatusInformation.IsVisible);
        Assert.True(emulator.Media.IsVisible);
    }

    [AvaloniaFact]
    public void The_machines_state_shows_over_the_pictures_top_left_until_a_click_hides_it()
    {
        var window = Open();
        window.Width = 1600;
        window.Height = 1200;
        window.Documents.Open(window.Emulator.Document);
        Settle(window);
        var overlay = window.Emulator.StateOverlay;
        var picture = window.Emulator.Picture;
        Assert.True(overlay.IsVisible);
        Assert.Equal("Not yet started. Press F5 to start or Ctrl+F5 to debug machine.", overlay.Text);
        // A step (8 pixels) in from the picture's corner, wherever the picture is centred.
        var corner = picture.PictureBounds.TopLeft;
        var at = overlay.TranslatePoint(default, picture)!.Value;
        // Layout rounds the margin to whole pixels.
        Assert.Equal(corner.X + 8, at.X, 0.5);
        Assert.Equal(corner.Y + 8, at.Y, 0.5);

        Run(window, CommandIds.MachineRun);
        WaitForFrames(window, 10);
        Assert.False(overlay.IsVisible);
        Run(window, CommandIds.MachinePause);
        WaitUntil(() => overlay.Text.StartsWith("Paused (PC: $", StringComparison.Ordinal), "the pause's text");
        Assert.True(overlay.IsVisible);

        // A click on the overlay hides it; one on the picture brings it back.
        var middle = overlay.TranslatePoint(new Point(overlay.Bounds.Width / 2, overlay.Bounds.Height / 2), window)!.Value;
        window.MouseDown(middle, MouseButton.Left);
        window.MouseUp(middle, MouseButton.Left);
        Settle(window);
        Assert.False(overlay.IsVisible);
        Run(window, CommandIds.MachineStop);
        Assert.False(overlay.IsVisible);
        var centre = picture.TranslatePoint(picture.PictureBounds.Center, window)!.Value;
        window.MouseDown(centre, MouseButton.Left);
        window.MouseUp(centre, MouseButton.Left);
        Settle(window);
        Assert.True(overlay.IsVisible);
        Assert.StartsWith("Stopped (PC: $", overlay.Text, StringComparison.Ordinal);
    }
}
