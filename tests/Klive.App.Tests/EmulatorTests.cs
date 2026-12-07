using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Input;
using Avalonia.LogicalTree;
using Avalonia.Threading;
using Klive.Layout.Views;
using Klive.Shell.Commands;
using Klive.Shell.Documents;
using Klive.Shell.Fakes;
using Klive.Shell.Menus;
using Xunit;

namespace Klive.App.Tests;

/// <summary>The fake emulator document and the machine's controls (UI shell plan, step 20).</summary>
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
        Assert.Equal(FakeMachineState.Running, machine.State);
        Assert.Same(window.Emulator.Document, window.Documents.ActiveDocument);
        Assert.True(window.Emulator.IsKeyboardFocusWithin);
        Assert.Equal("Machine: running", window.StatusBarModel.Left[0].Text);
        Assert.Equal([false, false, true, true, true, false, false, false], buttons.Select(b => b.IsEffectivelyEnabled));

        Run(window, CommandIds.MachinePause);
        Assert.Equal("Continue", ToolTip.GetTip(buttons[0]));
        Assert.Equal("Continue Debugging", ToolTip.GetTip(buttons[1]));
        var frames = machine.FrameCount;
        Run(window, CommandIds.StepOver);
        Assert.Equal(frames + 1, machine.FrameCount);

        Run(window, CommandIds.MachineDebug);
        Assert.True(machine.IsDebugging);
        Assert.Equal("Machine: debugging", window.StatusBarModel.Left[0].Text);
        machine.Tick();
        // Checked before the dispatcher runs, so the window's clock adds no frame.
        Assert.True(App.Commands.Run(CommandIds.MachineRestart));
        Assert.Equal(0, machine.FrameCount);

        Run(window, CommandIds.MachineStop);
        Assert.Equal(FakeMachineState.Stopped, machine.State);
        Assert.Equal("Run Machine", ToolTip.GetTip(buttons[0]));
    }

    // EM8
    [AvaloniaFact]
    public async Task Keys_reach_the_emulator_only_while_it_has_the_focus()
    {
        var window = Open();
        var emulator = window.Emulator;
        var path = Path.Combine(_folder.FullName, "main.kz80.asm");
        await File.WriteAllTextAsync(path, "");
        var file = await window.CodeFiles.OpenAsync(path);
        window.Documents.Split(file, Klive.Layout.SplitSide.Right);
        Settle(window);

        // The emulator is shown, but the code editor has the focus: the editor gets the key.
        ((FakeCodeEditor)file.Content!).TextBox.Focus();
        window.Documents.ActiveRegion.Select(window.Documents.ActiveRegion.Documents[0]);
        Settle(window);
        window.KeyPressQwerty(PhysicalKey.A, RawInputModifiers.None);
        Settle(window);
        Assert.Null(emulator.LastKey);

        // A click on the emulator gives it the focus, and the keys.
        window.FocusEmulator();
        Settle(window);
        Assert.True(emulator.IsKeyboardFocusWithin);
        window.KeyPressQwerty(PhysicalKey.Q, RawInputModifiers.None);
        Assert.Equal(Key.Q, emulator.LastKey);
        Assert.Contains("Last key: Q", emulator.GetLogicalDescendants().OfType<TextBlock>().Select(t => t.Text));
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
        // The window's clock ticks too, while the test lets the dispatcher run: counts are relative.
        Run(window, CommandIds.MachineRun);
        window.Machine.Tick();
        Assert.Equal(window.Machine.FrameCount, emulator.LastDrawnFrame);

        window.FakeDocuments.OpenWelcome();
        Settle(window);
        var drawn = emulator.DrawnFrames;
        var lastDrawn = emulator.LastDrawnFrame;
        var frames = window.Machine.FrameCount;
        for (var i = 0; i < 10; i++)
        {
            window.Machine.Tick();
        }

        Assert.Equal(frames + 10, window.Machine.FrameCount);
        Assert.Equal(drawn, emulator.DrawnFrames);
        Assert.Equal(lastDrawn, emulator.LastDrawnFrame);

        window.FocusEmulator();
        Settle(window);
        window.Machine.Tick();
        Assert.Equal(window.Machine.FrameCount, emulator.LastDrawnFrame);
        Assert.True(emulator.DrawnFrames > drawn);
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
