using Avalonia.Input;
using Klive.Shell.Audio;
using Klive.Shell.Commands;
using Klive.Shell.Machines;
using Klive.Shell.Menus;
using Klive.Shell.Settings;
using Klive.Theming;
using Xunit;

namespace Klive.Shell.Tests;

public class MenuStructureTests
{
    private static readonly string[] _themeIds =
    [
        .. Enum.GetValues<Theme>().SelectMany(t => Palette.Accents.Select(a => CommandIds.ThemeWithAccent(t, a.Id))),
    ];

    private static readonly string[] _zoomLevelIds = [.. UserSettings.ZoomLevels.Select(CommandIds.ZoomLevel)];

    private static readonly string[] _modelIds = [.. MachineModels.All.Select(m => CommandIds.MachineModel(m.Id))];

    private static readonly string[] _speedIds = [.. UserSettings.ClockMultipliers.Select(CommandIds.ClockMultiplier)];

    private static readonly string[] _soundIds = [.. SoundLevels.All.Select(l => CommandIds.SoundLevel(l.Name))];

    private static readonly string[] _screenIds = [.. Enum.GetValues<ScreenScaling>().Select(CommandIds.EmulatorScreen)];

    private static readonly string[] _diskIds =
        [.. Enumerable.Range(0, 2).SelectMany(d => new[] { CommandIds.InsertDisk(d), CommandIds.EjectDisk(d), CommandIds.SaveDiskAsTrd(d), CommandIds.WriteProtectDisk(d) })];

    private static readonly string[] _allIds =
    [
        .. typeof(CommandIds).GetFields().Select(f => (string)f.GetRawConstantValue()!),
        .. _themeIds,
        .. _zoomLevelIds,
        .. _modelIds,
        .. _speedIds,
        .. _soundIds,
        .. _screenIds,
        .. _diskIds,
    ];

    private static CommandRegistry Registry(params string[] ids)
    {
        var registry = new CommandRegistry(new Dictionary<string, KeyGesture>());
        foreach (var id in ids)
        {
            registry.Register(new Command(id, id, () => { }));
        }

        return registry;
    }

    /// <summary>A menu as text: command ids, "-" for separators, "Label›[...]" for submenus.</summary>
    private static string Show(IEnumerable<MenuEntry> entries) => string.Join(", ", entries.Select(e => e switch
    {
        CommandEntry c => c.Command.Id,
        SubmenuEntry s => $"{s.Text}›[{Show(s.Entries)}]",
        _ => "-",
    }));

    [Fact]
    public void The_machines_submenu_is_named_after_the_machine_as_it_changes()
    {
        var name = new MenuLabel("ZX Spectrum 48K");
        var machine = MenuStructure.Build(Registry(_allIds), MenuBarKind.InWindow, name).Single(m => m.Label == "Machine");
        var submenu = machine.Entries.OfType<SubmenuEntry>().Last();
        var changes = 0;
        name.Changed += (_, _) => changes++;

        name.Text = "ZX Spectrum 128K";
        name.Text = "ZX Spectrum 128K";

        Assert.Equal("ZX Spectrum 128K", submenu.Text);
        Assert.Equal(1, changes);
        Assert.Equal("ZX Spectrum 128K›[machine.snowEffect, machine.lateUlaTiming]", Show([submenu]));

        // A machine without options disables it (ZX Spectrum +2A/+3 plan, U2).
        Assert.True(submenu.IsEnabled);
        name.IsEnabled = false;
        Assert.False(submenu.IsEnabled);
        Assert.Equal(2, changes);
    }

    private static Dictionary<string, string> Menus(CommandRegistry registry, MenuBarKind kind) =>
        MenuStructure.Build(registry, kind).ToDictionary(m => m.Label, m => Show(m.Entries));

    [Fact]
    public void The_in_window_bar_holds_the_B6_items_in_order()
    {
        var menus = MenuStructure.Build(Registry(_allIds), MenuBarKind.InWindow);

        Assert.Equal(["File", "View", "Machine", "Help"], menus.Select(m => m.Label));
        Assert.DoesNotContain(menus, m => m.IsApplicationMenu);
        var text = Menus(Registry(_allIds), MenuBarKind.InWindow);
        Assert.Equal(
            "file.newProject, file.openFolder, file.makeProject, -, file.openFile, -, file.closeFolder, -, app.settings, -, app.quit",
            text["File"]);
        Assert.Equal(
            "view.toggleToolbar, view.toggleStatusBar, view.togglePrimarySideBar, view.toggleSecondarySideBar, view.togglePanel, -, " +
            "view.goBack, view.goForward, -, " +
            $"Zoom›[view.zoomReset, view.zoomIn, view.zoomOut, -, {string.Join(", ", _zoomLevelIds)}], " +
            "Emulator Screen›[view.emulatorScreen.fit, view.emulatorScreen.halfsteps, view.emulatorScreen.wholesteps], " +
            "view.toggleFullScreen, -, " +
            $"Theme›[{string.Join(", ", _themeIds[..6])}, -, {string.Join(", ", _themeIds[6..])}], -, view.resetLayout",
            text["View"]);
        Assert.Equal("app.about, help.homePage, help.welcome", text["Help"]);
        Assert.Equal(
            "Machine Type›[machine.model.sp48.pal, machine.model.sp48.ntsc, machine.model.sp48.pal-16k, machine.model.sp128.sp128, machine.model.sp128.pentagon, machine.model.scorpion.zs256, " +
            "Timex TC2048/TC2068/TS2068›[machine.model.timex.tc2048, machine.model.timex.tc2068, machine.model.timex.ts2068], " +
            "ZX Spectrum +2A/+3/+2E/+3E›[machine.model.spp3e.nofdd, machine.model.spp3e.fdd1, machine.model.spp3e.fdd2, " +
            "machine.model.spp3e.plus2a, machine.model.spp3e.plus2a-es, machine.model.spp3e.plus3-fdd1, machine.model.spp3e.plus3-fdd2, " +
            "machine.model.spp3e.plus3-v40-fdd1, machine.model.spp3e.plus3-v40-fdd2, machine.model.spp3e.plus3-es-fdd1, " +
            "machine.model.spp3e.plus3-es-fdd2], " +
            "Sinclair ZX81›[machine.model.zx81.zx81-16k, machine.model.zx81.zx81-1k, machine.model.zx81.zx81-64k, " +
            "machine.model.zx81.zx81-16k-us, machine.model.zx81.zx81-1k-us], " +
            "Sinclair ZX80›[machine.model.zx80.zx80-16k, machine.model.zx80.zx80-1k, machine.model.zx80.zx80-8krom-16k]], -, " +
            "machine.run, machine.pause, machine.stop, machine.restart, -, " +
            $"Speed›[{string.Join(", ", _speedIds)}], " +
            "Sound›[machine.sound.mute, machine.sound.low, machine.sound.medium, machine.sound.high, machine.sound.highest], -, " +
            "Tape›[machine.selectTapeFile, machine.loadAndRunTape, machine.rewindTape, machine.ejectTape, -, machine.fastLoad], " +
            "Floppy Disks›[machine.createDiskFile, -, machine.bootDisk, -, machine.insertDisk.a, machine.ejectDisk.a, machine.saveDiskAsTrd.a, machine.writeProtectDisk.a, -, " +
            "machine.insertDisk.b, machine.ejectDisk.b, machine.saveDiskAsTrd.b, machine.writeProtectDisk.b], " +
            "Cartridge›[machine.insertCartridge, machine.ejectCartridge], " +
            "ZX Spectrum 48K›[machine.snowEffect, machine.lateUlaTiming]",
            text["Machine"]);
        Assert.Equal("machine.speed.1", _speedIds[0]);
    }

    [Fact]
    public void The_macOS_bar_has_the_application_menu_and_Edit_and_leaves_the_system_items_to_macOS()
    {
        var menus = MenuStructure.Build(Registry(_allIds), MenuBarKind.MacOSNative);

        Assert.Equal(["Klive IDE", "File", "Edit", "View", "Machine", "Help"], menus.Select(m => m.Label));
        Assert.True(menus[0].IsApplicationMenu);
        var text = Menus(Registry(_allIds), MenuBarKind.MacOSNative);
        Assert.Equal("app.about, -, app.settings", text["Klive IDE"]);
        Assert.Equal(
            "file.newProject, file.openFolder, file.makeProject, -, file.openFile, -, file.closeFolder", text["File"]);
        Assert.Equal(
            "edit.undo, edit.redo, -, edit.cut, edit.copy, edit.paste, edit.pasteAndMatchStyle, edit.delete, -, edit.selectAll",
            text["Edit"]);
        // macOS adds Enter Full Screen to a View menu itself.
        Assert.DoesNotContain("view.toggleFullScreen", text["View"], StringComparison.Ordinal);
        Assert.Equal("help.homePage, help.welcome", text["Help"]);
    }

    [Fact]
    public void Menus_show_only_registered_commands_and_drop_what_is_left_empty()
    {
        var registry = Registry(CommandIds.About, CommandIds.Settings, CommandIds.Quit, CommandIds.ToggleFullScreen, CommandIds.HomePage);

        Assert.Equal(
            new Dictionary<string, string>
            {
                ["File"] = "app.settings, -, app.quit",
                ["View"] = "view.toggleFullScreen",
                ["Help"] = "app.about, help.homePage",
            },
            Menus(registry, MenuBarKind.InWindow));
        Assert.Equal(
            new Dictionary<string, string>
            {
                ["Klive IDE"] = "app.about, -, app.settings",
                ["Help"] = "help.homePage",
            },
            Menus(registry, MenuBarKind.MacOSNative));
    }

    [Fact]
    public void View_Theme_lists_every_accent_in_dark_then_in_light()
    {
        var accents = Palette.Accents.Select(a => a.Id).ToList();

        Assert.Equal(
            [
                .. accents.Select(a => CommandIds.ThemeWithAccent(Theme.Dark, a)), "-",
                .. accents.Select(a => CommandIds.ThemeWithAccent(Theme.Light, a)),
            ],
            Menus(Registry(_themeIds), MenuBarKind.InWindow)["View"]["Theme›[".Length..^1].Split(", "));
        Assert.Equal("view.theme.light.spectrumMagenta", CommandIds.ThemeWithAccent(Theme.Light, AccentId.SpectrumMagenta));
    }

    [Fact]
    public void Separators_never_start_end_or_repeat_and_empty_submenus_disappear()
    {
        var text = Menus(Registry(CommandIds.ToggleToolbar, CommandIds.ZoomIn, CommandIds.ResetLayout), MenuBarKind.InWindow);

        Assert.Equal("view.toggleToolbar, -, Zoom›[view.zoomIn], -, view.resetLayout", text["View"]);
        Assert.Equal("view.resetLayout", Menus(Registry(CommandIds.ResetLayout), MenuBarKind.InWindow)["View"]);
    }

    [Fact]
    public void Menu_items_carry_the_registered_command() =>
        Assert.Same(
            Registry(CommandIds.HomePage) is var registry ? registry[CommandIds.HomePage] : null,
            Assert.IsType<CommandEntry>(MenuStructure.Build(registry, MenuBarKind.InWindow).Single().Entries.Single()).Command);
}
