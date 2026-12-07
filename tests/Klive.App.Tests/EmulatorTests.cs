using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Input;
using Avalonia.Media;
using Avalonia.Threading;
using Klive.Layout.Views;
using Klive.Shell.Commands;
using Klive.Shell.Documents;
using Klive.Shell.Fakes;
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

    private static App App => (App)Application.Current!;

    public void Dispose() => _folder.Delete(recursive: true);

    private static MainWindow Open()
    {
        App.MenuBar = MenuBarKind.MacOSNative;
        var window = App.CreateMainWindow();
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

    private static Button[] Toolbar(MainWindow window) =>
        [.. window.GetControl<StackPanel>("MachineControls").Children.OfType<Button>()];

    // EM4, EM9
    [AvaloniaFact]
    public void The_toolbars_controls_change_the_machines_state_and_Run_focuses_the_emulator()
    {
        var window = Open();
        var machine = window.Machine;
        var buttons = Toolbar(window);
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
        Assert.Single(window.Documents.Regions.SelectMany(r => r.Documents), d => d.Id == FakeEmulator.DocumentId);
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
        Assert.True(emulator.LastDrawnFrame >= window.Machine.FrameCount);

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
        Assert.True(emulator.LastDrawnFrame >= window.Machine.FrameCount);
        Assert.True(emulator.DrawnFrames > drawn);
        Run(window, CommandIds.MachineStop);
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
}
