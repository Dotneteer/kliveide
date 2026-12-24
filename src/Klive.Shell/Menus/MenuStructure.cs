using Klive.Shell.Audio;
using Klive.Shell.Commands;
using Klive.Shell.Machines;
using Klive.Shell.Settings;
using Klive.Theming;

namespace Klive.Shell.Menus;

/// <summary>
/// The IDE's one menu structure (UI shell plan, B4-B6), written once with every item of B6. A
/// menu shows only the commands registered so far: items join the menus with their features, and
/// separators and menus left empty disappear.
/// </summary>
public static class MenuStructure
{
    /// <summary>The name of Machine › Floppy Disks.</summary>
    public const string FloppyDisks = "Floppy Disks";

    /// <summary>The name of Machine › Cartridge.</summary>
    public const string Cartridge = "Cartridge";

    private const string Separator = "-";

    /// <summary>
    /// The menus for a menu bar, with the commands of <paramref name="commands"/>.
    /// <paramref name="machineName"/>, if given, names the machine's own submenu as it changes
    /// (ZX Spectrum 128K plan, U2); it is the 48K's otherwise. <paramref name="floppyDisks"/>, if
    /// given, disables Machine › Floppy Disks for a machine without drives (ZX Spectrum +2A/+3 plan, U3),
    /// and <paramref name="cartridge"/> Machine › Cartridge for one without a port (ZX Spectrum clones plan, U3).
    /// </summary>
    public static IReadOnlyList<TopMenu> Build(
        CommandRegistry commands, MenuBarKind kind, MenuLabel? machineName = null, MenuLabel? floppyDisks = null,
        MenuLabel? cartridge = null)
    {
        var mac = kind == MenuBarKind.MacOSNative;
        var menus = new List<TopMenu>();
        if (mac)
        {
            // The system adds Hide, Hide Others, Show All and Quit after these.
            Add("Klive IDE", [CommandIds.About, Separator, CommandIds.Settings], isApplicationMenu: true);
        }

        Add("File", [
            CommandIds.NewProject, CommandIds.OpenFolder, CommandIds.MakeProject, Separator,
            CommandIds.OpenFile, Separator,
            CommandIds.CloseFolder,
            .. mac ? Array.Empty<object>() : [Separator, CommandIds.Settings, Separator, CommandIds.Quit],
        ]);
        if (mac)
        {
            Add("Edit", [
                CommandIds.Undo, CommandIds.Redo, Separator,
                CommandIds.Cut, CommandIds.Copy, CommandIds.Paste, CommandIds.PasteAndMatchStyle,
                CommandIds.Delete, Separator,
                CommandIds.SelectAll,
            ]);
        }

        Add("View", [
            CommandIds.ToggleToolbar, CommandIds.ToggleStatusBar, CommandIds.TogglePrimarySideBar,
            CommandIds.ToggleSecondarySideBar, CommandIds.TogglePanel, Separator,
            CommandIds.GoBack, CommandIds.GoForward, Separator,
            new Submenu("Zoom", [
                CommandIds.ZoomReset, CommandIds.ZoomIn, CommandIds.ZoomOut, Separator,
                .. UserSettings.ZoomLevels.Select(CommandIds.ZoomLevel),
            ]),
            new Submenu("Emulator Screen", [.. Enum.GetValues<ScreenScaling>().Select(CommandIds.EmulatorScreen)]),
            // macOS adds its own Enter Full Screen to a menu titled View; ours would repeat it.
            .. mac ? Array.Empty<object>() : [CommandIds.ToggleFullScreen],
            Separator,
            new Submenu("Theme", [.. ThemeItems(Theme.Dark), Separator, .. ThemeItems(Theme.Light)]),
            Separator,
            CommandIds.ResetLayout,
        ]);
        // ZX Spectrum 48K plan, U1, as the current Klive IDE's Machine menu: the machine type, running
        // it, its speed and sound, its tape, and its hardware's options in a submenu named after it.
        Add("Machine", [
            // The machines of many models have submenus of their own (ZX Spectrum clones plan, U1; ZX Spectrum
            // +2A/+3 plan, U1; ZX80 and ZX81 plan, U1).
            new Submenu("Machine Type", [
                .. MachineModels.All.Except([.. MachineModels.TimexModels, .. MachineModels.SpP3Models, .. MachineModels.Zx81Models, .. MachineModels.Zx80Models])
                    .Select(m => CommandIds.MachineModel(m.Id)),
                Models(MachineModels.TimexModels),
                Models(MachineModels.SpP3Models),
                Models(MachineModels.Zx81Models),
                Models(MachineModels.Zx80Models),
            ]),
            Separator,
            CommandIds.MachineRun, CommandIds.MachinePause, CommandIds.MachineStop, CommandIds.MachineRestart,
            Separator,
            new Submenu("Speed", [.. UserSettings.ClockMultipliers.Select(CommandIds.ClockMultiplier)]),
            new Submenu("Sound", [.. SoundLevels.All.Select(level => CommandIds.SoundLevel(level.Name))]),
            Separator,
            new Submenu("Tape", [
                CommandIds.SelectTapeFile, CommandIds.LoadAndRunTape, CommandIds.RewindTape, CommandIds.EjectTape, Separator,
                CommandIds.FastLoad,
            ]),
            // U3 of the ZX Spectrum +2A/+3 plan: a group for each drive.
            new Submenu(FloppyDisks, [
                CommandIds.CreateDiskFile, Separator, CommandIds.BootDisk,
                .. Enumerable.Range(0, MachineController.MaxDrives).SelectMany(drive => new object[]
                {
                    Separator, CommandIds.InsertDisk(drive), CommandIds.EjectDisk(drive), CommandIds.SaveDiskAsTrd(drive),
                    CommandIds.WriteProtectDisk(drive),
                }),
            ], floppyDisks),
            new Submenu(Cartridge, [CommandIds.InsertCartridge, CommandIds.EjectCartridge], cartridge),
            new Submenu(MachineModels.Sp48Pal.MachineName, [CommandIds.SnowEffect, CommandIds.LateUlaTiming], machineName),
        ]);
        Add("Help", [
            .. mac ? Array.Empty<object>() : [CommandIds.About],
            CommandIds.HomePage, CommandIds.Welcome,
        ]);
        return menus;

        void Add(string label, object[] items, bool isApplicationMenu = false)
        {
            var entries = Resolve(items, commands);
            if (entries.Count > 0)
            {
                menus.Add(new TopMenu(label, entries, isApplicationMenu));
            }
        }
    }

    /* A machine's models in a submenu named after it */
    private static Submenu Models(IReadOnlyList<MachineModel> models) =>
        new(models[0].MachineName, [.. models.Select(m => CommandIds.MachineModel(m.Id))]);

    /// <summary>View › Theme's items for <paramref name="theme"/>: one for each accent, in the palette's order.</summary>
    private static IEnumerable<string> ThemeItems(Theme theme) =>
        Palette.Accents.Select(accent => CommandIds.ThemeWithAccent(theme, accent.Id));

    /// <summary>Turns the written structure into entries: registered commands only, separators tidied.</summary>
    private static List<MenuEntry> Resolve(IEnumerable<object> items, CommandRegistry commands)
    {
        var entries = new List<MenuEntry>();
        foreach (var item in items)
        {
            MenuEntry? entry = item switch
            {
                Separator => new SeparatorEntry(),
                string id => commands.Find(id) is { } command ? new CommandEntry(command) : null,
                Submenu submenu => Resolve(submenu.Items, commands) is { Count: > 0 } inner
                    ? new SubmenuEntry(submenu.Label, inner, submenu.LiveLabel)
                    : null,
                _ => throw new InvalidOperationException($"Unknown menu item {item}."),
            };

            // No separator first, and none right after another.
            if (entry is SeparatorEntry && (entries.Count == 0 || entries[^1] is SeparatorEntry))
            {
                continue;
            }

            if (entry is not null)
            {
                entries.Add(entry);
            }
        }

        // No separator last.
        if (entries.Count > 0 && entries[^1] is SeparatorEntry)
        {
            entries.RemoveAt(entries.Count - 1);
        }

        return entries;
    }

    private sealed record Submenu(string Label, object[] Items, MenuLabel? LiveLabel = null);
}
