using Avalonia;
using Avalonia.Headless.XUnit;
using Avalonia.Threading;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Shell.Audio;
using Klive.Shell.Commands;
using Klive.Shell.Machines;
using Klive.Shell.Menus;
using Klive.Shell.Settings;
using Xunit;

namespace Klive.App.Tests;

/// <summary>The Machine menu's settings (ZX Spectrum 48K plan, U1-U3): saved, checked, and on the machine.</summary>
public sealed class MachineMenuTests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("klive-machine-menu-");
    private readonly UserSettings _settings;
    private readonly SettingsStore? _store;

    public MachineMenuTests()
    {
        _settings = App.Settings;
        _store = App.Store;
        App.Store = new SettingsStore(FilePath);
    }

    private static App App => (App)Application.Current!;

    private string FilePath => Path.Combine(_folder.FullName, SettingsStore.FileName);

    public void Dispose()
    {
        App.Store = _store;
        App.Apply(_settings);
        _folder.Delete(recursive: true);
    }

    [AvaloniaFact]
    public void Each_choice_is_checked_saved_and_given_to_the_machine()
    {
        App.Apply(new UserSettings());
        var window = Open();
        Assert.True(App.Commands[CommandIds.MachineModel(ZxSpectrum48Model.Pal48)].IsChecked);
        Assert.True(App.Commands[CommandIds.ClockMultiplier(1)].IsChecked);
        Assert.True(App.Commands[CommandIds.SoundLevel("High")].IsChecked);
        Assert.True(App.Commands[CommandIds.FastLoad].IsChecked);
        Assert.True(App.Commands[CommandIds.SnowEffect].IsChecked);
        Assert.False(App.Commands[CommandIds.LateUlaTiming].IsChecked);

        Run(CommandIds.ClockMultiplier(4));
        Run(CommandIds.SoundLevel("Mute"));
        Run(CommandIds.FastLoad);
        Run(CommandIds.LateUlaTiming);

        Assert.True(App.Commands[CommandIds.ClockMultiplier(4)].IsChecked);
        Assert.False(App.Commands[CommandIds.ClockMultiplier(1)].IsChecked);
        Assert.False(App.Commands[CommandIds.FastLoad].IsChecked);
        Assert.Equal((4, SoundLevels.Mute, false), (window.Machine.ClockMultiplier, window.Machine.SoundLevel, window.Machine.FastLoad));
        var saved = new SettingsStore(FilePath).Load().Settings;
        Assert.Equal(App.Settings, saved);
        Assert.Equal((4, false, true), (saved.ClockMultiplier, saved.FastLoad, saved.LateUlaTiming));
        Assert.Contains("ZX Spectrum 48K · ", window.Emulator.StatusText, StringComparison.Ordinal);
        Assert.Contains("14.0000 MHz", window.Emulator.StatusText, StringComparison.Ordinal);
        window.Close();
    }

    [AvaloniaFact]
    public void Another_model_stops_the_running_machine_which_waits_to_start_as_that_model()
    {
        App.Apply(new UserSettings());
        var window = Open();
        Run(CommandIds.MachineRun);
        WaitUntil(() => window.Machine.FrameCount > 20, "the first frames");

        Assert.NotNull(window.Emulator.Picture.Bitmap);

        Run(CommandIds.MachineModel(ZxSpectrum48Model.Ntsc48));

        Assert.Equal(MachineState.Stopped, window.Machine.State);
        WaitUntil(() => window.Machine.TactsInFrame == 59_136, "the NTSC frame");
        Assert.Null(window.Emulator.Picture.Bitmap);
        Assert.Equal("Not yet started. Press F5 to start or Ctrl+F5 to debug machine.", window.Emulator.StateOverlay.Text);
        Assert.Equal(ZxSpectrum48Model.Ntsc48, window.Spectrum.Model);
        Assert.StartsWith("ZX Spectrum 48K (NTSC) · ", window.Emulator.StatusText, StringComparison.Ordinal);
        Assert.Contains("3.5275 MHz", window.Emulator.StatusText, StringComparison.Ordinal);
        Assert.True(App.Commands[CommandIds.MachineModel(ZxSpectrum48Model.Ntsc48)].IsChecked);
        Run(CommandIds.MachineRun);
        WaitUntil(() => window.Machine.FrameCount > 5, "the NTSC machine's frames");
        Run(CommandIds.MachineStop);
        window.Close();
    }

    [AvaloniaFact]
    public void A_new_window_gets_the_saved_settings()
    {
        App.Apply(new UserSettings { MachineModel = ZxSpectrum48Model.Pal16, ClockMultiplier = 2, SnowEffect = false });

        var window = Open();
        // The model, the multiplier and the snow are commands of their own on the machine thread.
        WaitUntil(() => window.Spectrum.Model == ZxSpectrum48Model.Pal16 && window.Spectrum.TargetClockMultiplier == 2
            && !window.Spectrum.SnowEffect, "the 16K's settings");

        Assert.Equal(2, window.Spectrum.TargetClockMultiplier);
        Assert.False(window.Spectrum.SnowEffect);
        Assert.Equal(MachineState.Stopped, window.Machine.State);
        Assert.StartsWith("ZX Spectrum 16K · ", window.Emulator.StatusText, StringComparison.Ordinal);
        window.Close();
    }

    [AvaloniaFact]
    public void View_Emulator_Screen_scales_the_picture_by_its_steps_or_to_fit()
    {
        App.Apply(new UserSettings());
        var window = Open();
        window.Width = 1600;
        window.Height = 1200;
        window.Documents.Open(window.Emulator.Document);
        Settle(window);
        var picture = window.Emulator.Picture;
        var space = picture.Bounds.Size;
        var fit = Math.Min(space.Width / 352, space.Height / 288);
        Assert.True(fit > 1.5, $"room for more than 1.5x: {fit}");
        // Fit to Space is the default.
        Assert.True(App.Commands[CommandIds.EmulatorScreen(ScreenScaling.Fit)].IsChecked);
        Assert.Equal(fit, picture.Scale, 9);

        Run(CommandIds.EmulatorScreen(ScreenScaling.HalfSteps));
        Settle(window);
        Assert.Equal(Math.Floor(fit * 2) / 2, picture.Scale);

        Run(CommandIds.EmulatorScreen(ScreenScaling.WholeSteps));
        Settle(window);
        Assert.Equal(Math.Floor(fit), picture.Scale);
        Assert.Equal(352 * Math.Floor(fit), picture.PictureBounds.Width);
        // The state overlay moves with the picture's corner.
        var at = window.Emulator.StateOverlay.TranslatePoint(default, picture)!.Value;
        Assert.Equal(picture.PictureBounds.X + 8, at.X, 0.5);

        Run(CommandIds.EmulatorScreen(ScreenScaling.Fit));
        Settle(window);
        Assert.Equal(fit, picture.Scale, 9);
        Assert.True(App.Commands[CommandIds.EmulatorScreen(ScreenScaling.Fit)].IsChecked);
        Assert.Equal(ScreenScaling.Fit, new SettingsStore(FilePath).Load().Settings.EmulatorScreen);
        window.Close();
    }

    [AvaloniaFact]
    public void The_keyboards_visibility_is_saved_and_a_new_window_shows_it_so()
    {
        App.Apply(new UserSettings());
        var window = Open();
        Assert.True(window.Emulator.KeyboardShown);

        Run(CommandIds.ToggleEmulatorKeyboard);

        Assert.False(window.Emulator.KeyboardShown);
        Assert.False(App.Settings.ShowKeyboard);
        Assert.False(new SettingsStore(FilePath).Load().Settings.ShowKeyboard);
        window.Close();

        // The next window, as the next start, keeps it hidden; the emulator's own command saves it too.
        var next = Open();
        Assert.False(next.Emulator.KeyboardShown);
        Assert.False(next.Emulator.Keyboard.IsVisible);
        Assert.False(App.Commands[CommandIds.ToggleEmulatorKeyboard].IsChecked);
        next.Emulator.Document.Commands[0].Command.Execute(null);
        Assert.True(new SettingsStore(FilePath).Load().Settings.ShowKeyboard);
        Assert.True(App.Commands[CommandIds.ToggleEmulatorKeyboard].IsChecked);
        next.Close();
    }

    private static void Settle(MainWindow window)
    {
        window.UpdateLayout();
        Dispatcher.UIThread.RunJobs();
        window.UpdateLayout();
    }

    private static MainWindow Open()
    {
        App.MenuBar = MenuBarKind.MacOSNative;
        var window = App.CreateMainWindow();
        window.Show();
        window.UpdateLayout();
        Dispatcher.UIThread.RunJobs();
        return window;
    }

    private static void Run(string id)
    {
        Assert.True(App.Commands.Run(id), $"{id} could not run");
        Dispatcher.UIThread.RunJobs();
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
}
