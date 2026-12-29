using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Avalonia.Threading;
using Klive.Emulation.Machines.Timex;
using Klive.Emulation.Media;
using Klive.Shell.Commands;
using Klive.Shell.Machines;
using Klive.Shell.Menus;
using Klive.Shell.Settings;
using Xunit;

namespace Klive.App.Tests;

/// <summary>The Timex machines in the IDE (ZX Spectrum clones plan, R1, U1, U3, U4, K1): the menu, the ROM's note, the cartridge and the picture.</summary>
public sealed class TimexTests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("klive-timex-");
    private readonly UserSettings _settings = App.Settings;
    private readonly SettingsStore? _store = App.Store;

    public TimexTests() => App.Store = null;

    private static App App => (App)Application.Current!;

    public void Dispose()
    {
        App.Store = _store;
        App.Apply(_settings);
        _folder.Delete(recursive: true);
    }

    [AvaloniaFact]
    public void A_Timex_shows_its_wide_picture_at_the_Spectrums_shape_with_the_48Ks_keyboard()
    {
        var window = Open("sp48/pal");
        window.Width = 1600;
        window.Height = 1200;
        window.Documents.Open(window.Emulator.Document);
        Run(CommandIds.EmulatorScreen(ScreenScaling.WholeSteps));
        window.UpdateLayout();
        var picture = window.Emulator.Picture;
        var spectrum = picture.PictureBounds;

        Run(CommandIds.MachineModel("timex/tc2048"));
        WaitUntil(() => picture.EmptySize == new Size(352, 288) && window.Machine.ScreenWidth == 704, "the Timex's picture");
        Assert.Equal(spectrum, picture.PictureBounds);
        Assert.IsType<ZxSpectrum48Keyboard>(window.Emulator.VirtualKeyboard);
        Assert.Equal("Timex TC2048/TC2068/TS2068", App.MachineName.Text);
        Assert.False(App.Commands[CommandIds.LateUlaTiming].CanRun);
        Assert.StartsWith("Timex Computer 2048 (", window.Emulator.MachineTypeItem.Text, StringComparison.Ordinal);

        Run(CommandIds.MachineRun);
        WaitUntil(() =>
        {
            window.UpdateLayout();
            Avalonia.Headless.AvaloniaHeadlessPlatform.ForceRenderTimerTick();
            return picture.Bitmap is not null;
        }, "a picture");
        Assert.Equal(new PixelSize(704, 288), picture.Bitmap!.PixelSize);
        Assert.Equal(spectrum, picture.PictureBounds);

        // The 48K's own pixels are square again.
        Run(CommandIds.MachineModel("sp48/pal"));
        WaitUntil(() => window.Machine.ScreenWidth == 352, "the 48K's picture");
        Assert.Equal(spectrum, picture.PictureBounds);
        window.Close();
    }

    [AvaloniaFact]
    public void The_users_ROM_boots_and_a_missing_one_is_said()
    {
        var window = Open("timex/tc2048");
        Assert.StartsWith("It runs the 48K's ROM: a TC2048 ROM", window.Emulator.RomNote, StringComparison.Ordinal);
        App.Apply(App.Settings with { Tc2048RomFile = Path.Combine(_folder.FullName, "none.rom") });
        Assert.StartsWith("Cannot use the TC2048 ROM: ", window.Emulator.RomNote, StringComparison.Ordinal);

        var path = Path.Combine(_folder.FullName, "tc2048.rom");
        File.WriteAllBytes(path, [.. Enumerable.Repeat((byte)0x5a, RomFile.Tc2048Size)]);
        App.Apply(App.Settings with { Tc2048RomFile = path });

        Assert.Null(window.Emulator.RomNote);
        var machine = Assert.IsType<TimexMachine>(window.Machine.Machine);
        WaitUntil(() => machine.ReadMemory(0x1000) == 0x5a, "the ROM");
        window.Close();
    }

    [AvaloniaFact]
    public void Machine_Cartridge_opens_on_the_2068s_and_its_cartridge_goes_in_and_out()
    {
        var window = Open("timex/tc2048");
        var submenu = MenuBars.CreateInWindow(MenuStructure.Build(App.Commands, MenuBarKind.InWindow, App.MachineName, App.FloppyDisks, App.Cartridge))
            .Items.OfType<MenuItem>().Single(m => (string?)m.Header == "Machine")
            .Items.OfType<MenuItem>().Single(m => (string?)m.Header == "Cartridge");
        Assert.False(submenu.IsEnabled || App.Commands[CommandIds.InsertCartridge].CanRun);
        Assert.Null(window.Emulator.CartridgeText);

        Run(CommandIds.MachineModel("timex/ts2068"));
        WaitUntil(() => window.Machine.HasCartridgePort, "the port");
        Assert.True(submenu.IsEnabled && App.Commands[CommandIds.InsertCartridge].CanRun);
        Assert.False(App.Commands[CommandIds.EjectCartridge].CanRun);
        Assert.Equal("Cartridge: none", window.Emulator.CartridgeText);

        Assert.True(window.InsertCartridgeFile(Write("game.dck", DckFile.DockBank)));
        Assert.Equal("Cartridge: game.dck", window.Emulator.CartridgeText);
        Assert.Equal("Change Cartridge...", App.Commands[CommandIds.InsertCartridge].Name);

        // One that is wrong leaves it there.
        Assert.False(window.InsertCartridgeFile(Write("home.dck", DckFile.HomeBank)));
        Assert.Equal(
            "Cartridge: game.dck · Cannot read home.dck: It has no bank for the cartridge port.", window.Emulator.CartridgeText);
        Assert.False(window.InsertCartridgeFile(Path.Combine(_folder.FullName, "none.dck")));
        Assert.Equal("game.dck", window.Machine.CartridgeName);

        Run(CommandIds.EjectCartridge);
        Assert.Equal("Cartridge: none", window.Emulator.CartridgeText);
        Assert.Equal("Insert Cartridge...", App.Commands[CommandIds.InsertCartridge].Name);
        Assert.False(App.Commands[CommandIds.EjectCartridge].CanRun);
        window.Close();
    }

    /* A file with one bank, of one 8K chunk at $8000 */
    private string Write(string name, byte bank)
    {
        var path = Path.Combine(_folder.FullName, name);
        File.WriteAllBytes(path, [bank, 0, 0, 0, 0, 2, 0, 0, 0, .. new byte[0x2000]]);
        return path;
    }

    private static MainWindow Open(string model)
    {
        App.Apply(new UserSettings { MachineModel = model });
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
