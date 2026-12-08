using Avalonia;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Input;
using Avalonia.Media;
using Avalonia.Threading;
using Klive.Emulation.Spectrum;
using Klive.Shell.Commands;
using Klive.Shell.Machines;
using Klive.Shell.Menus;
using Klive.Shell.Settings;
using Xunit;
using static Klive.Emulation.Spectrum.SpectrumKey;

namespace Klive.App.Tests;

/// <summary>The ZX Spectrum 128K's virtual keyboard (ZX Spectrum 128K plan, K2, Q4), with headless clicks.</summary>
public sealed class ZxSpectrum128KeyboardTests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("klive-128-keyboard-");
    private readonly UserSettings _settings;
    private readonly SettingsStore? _store;

    public ZxSpectrum128KeyboardTests()
    {
        _settings = App.Settings;
        _store = App.Store;
        App.Store = new SettingsStore(Path.Combine(_folder.FullName, SettingsStore.FileName));
    }

    private static App App => (App)Application.Current!;

    public void Dispose()
    {
        App.Store = _store;
        App.Apply(_settings);
        _folder.Delete(recursive: true);
    }

    [AvaloniaFact]
    public void The_keyboard_follows_the_machine()
    {
        App.Apply(new UserSettings());
        var window = Open();
        var first = window.Emulator.VirtualKeyboard;
        Assert.IsType<ZxSpectrum48Keyboard>(first);

        Run(CommandIds.MachineModel(MachineModels.Sp128Model.Id));
        WaitUntil(() => window.Emulator.VirtualKeyboard is ZxSpectrum128Keyboard, "the 128K's keyboard");
        Assert.Same(window.Emulator.VirtualKeyboard, window.Emulator.Keyboard.Child);

        // The 48K's models share their keyboard; the 128K's goes with the 128K.
        Run(CommandIds.MachineModel(MachineModels.Sp48Ntsc.Id));
        WaitUntil(() => window.Emulator.VirtualKeyboard is ZxSpectrum48Keyboard, "the 48K's keyboard again");
        var back = window.Emulator.VirtualKeyboard;
        Run(CommandIds.MachineModel(MachineModels.Sp48Pal.Id));
        WaitUntil(() => window.Machine.TactsInFrame == 69_888, "the PAL frame");
        Assert.Same(back, window.Emulator.VirtualKeyboard);
        window.Close();
    }

    [AvaloniaFact]
    public void Every_legend_is_a_place_to_click_and_the_keys_that_stand_for_two_press_both()
    {
        App.Apply(new UserSettings { MachineModel = MachineModels.Sp128Model.Id });
        var window = Open();
        window.Width = 1600;
        window.Height = 1200;
        Run(CommandIds.MachineRun);
        WaitUntil(() => window.Machine.FrameCount > 2, "the first frames");
        Settle(window);
        var keyboard = Assert.IsType<ZxSpectrum128Keyboard>(window.Emulator.VirtualKeyboard);
        Assert.True(keyboard.Bounds.Width > 500, $"{keyboard.Bounds.Width} wide");

        var places = 0;
        foreach (var key in Enum.GetValues<SpectrumKey>())
        {
            foreach (SpectrumKey? with in new SpectrumKey?[] { null, CShift, SShift })
            {
                foreach (var zone in Enum.GetValues<KeyZone>())
                {
                    if (keyboard.PointOf(key, zone, with) is { } point)
                    {
                        places++;
                        Assert.Equal((key, zone), keyboard.HitTest(point));
                    }
                }
            }
        }
        // 26 letters with a key, a Symbol Shift, an extended and an extended-shifted legend; 10
        // numbers with these but 8 inks, and 8 graphics blocks; ENTER, both shifts; 12 keys with
        // Caps Shift (INV VIDEO, BREAK, the arrows...) and 4 with Symbol Shift (. , ; ").
        Assert.Equal((26 * 4) + (10 * 3) + 8 + 8 + 3 + 12 + 4, places);

        Point At(SpectrumKey key, KeyZone zone, SpectrumKey? with = null) =>
            keyboard.TranslatePoint(keyboard.PointOf(key, zone, with)!.Value, window)!.Value;
        Color Ground(SpectrumKey key, SpectrumKey? with = null)
        {
            using var frame = window.CaptureRenderedFrame()!;
            var point = keyboard.TranslatePoint(keyboard.GroundOf(key, with), window)!.Value;
            return MainWindowFrameTests.Pixel(frame, (int)point.X, (int)point.Y);
        }
        var raised = Color.Parse("#303030");
        Assert.Equal(raised, Ground(N4, CShift));

        // INV VIDEO is Caps Shift (line 0, bit 0) and 4 (line 3, bit 3), held with the button.
        var inverse = At(N4, KeyZone.Key, CShift);
        window.MouseDown(inverse, MouseButton.Left);
        Settle(window);
        WaitUntil(() => window.Spectrum.GetKeyboardLine(0) == 0x01 && window.Spectrum.GetKeyboardLine(3) == 0x08,
            "Caps Shift and 4 down in the matrix");
        Assert.NotEqual(raised, Ground(N4, CShift));
        window.MouseUp(inverse, MouseButton.Left);
        Settle(window);
        WaitUntil(() => AllUp(window), "INV VIDEO up in the matrix");
        Assert.Empty(window.Emulator.Keys.Latched);

        // The full stop is Symbol Shift (line 7, bit 1) and M (line 7, bit 2).
        var stop = At(M, KeyZone.Key, SShift);
        window.MouseDown(stop, MouseButton.Left);
        Settle(window);
        WaitUntil(() => window.Spectrum.GetKeyboardLine(7) == 0x06, "Symbol Shift and M down in the matrix");
        window.MouseUp(stop, MouseButton.Left);
        Settle(window);
        WaitUntil(() => AllUp(window), "the full stop up in the matrix");

        // EXTEND MODE is both shifts, and latches neither.
        var extend = At(SShift, KeyZone.Key, CShift);
        window.MouseDown(extend, MouseButton.Left);
        Settle(window);
        WaitUntil(() => window.Spectrum.GetKeyboardLine(0) == 0x01 && window.Spectrum.GetKeyboardLine(7) == 0x02,
            "both shifts down in the matrix");
        window.MouseUp(extend, MouseButton.Left);
        Settle(window);
        WaitUntil(() => AllUp(window), "EXTEND MODE up in the matrix");
        Assert.Empty(window.Emulator.Keys.Latched);

        // ENTER's top half, which has no legend, is ENTER (line 6, bit 0), and both halves show it down.
        var top = keyboard.TranslatePoint(keyboard.GroundOf(Enter), window)!.Value;
        Assert.Equal((Enter, KeyZone.Key), keyboard.HitTest(window.TranslatePoint(top, keyboard)!.Value));
        window.MouseDown(top, MouseButton.Left);
        Settle(window);
        WaitUntil(() => window.Spectrum.GetKeyboardLine(6) == 0x01, "ENTER down in the matrix");
        Assert.NotEqual(raised, Ground(Enter));
        window.MouseUp(top, MouseButton.Left);
        Settle(window);
        WaitUntil(() => AllUp(window), "ENTER up in the matrix");

        // A lone Caps Shift still latches, as on the 48K.
        var capsShift = At(CShift, KeyZone.Key);
        window.MouseDown(capsShift, MouseButton.Left);
        window.MouseUp(capsShift, MouseButton.Left);
        Settle(window);
        Assert.Equal([CShift], window.Emulator.Keys.Latched);

        Run(CommandIds.MachineStop);
        window.Close();
    }

    private static bool AllUp(MainWindow window) =>
        Enumerable.Range(0, 8).All(line => window.Spectrum.GetKeyboardLine(line) == 0);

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
