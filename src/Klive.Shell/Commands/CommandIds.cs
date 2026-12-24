using System.Globalization;
using Klive.Theming;

namespace Klive.Shell.Commands;

/// <summary>
/// The ids of the IDE's commands, so code, the shortcut table and the menus name them the same way.
/// The menus list every command of the first menu structure (UI shell plan, B6); a menu shows a
/// command once its feature registers it.
/// </summary>
public static class CommandIds
{
    /// <summary>About Klive IDE: the version and the platform.</summary>
    public const string About = "app.about";

    /// <summary>Settings...: the user settings dialog.</summary>
    public const string Settings = "app.settings";

    /// <summary>Quit (macOS) or Exit: ends the app.</summary>
    public const string Quit = "app.quit";

    /// <summary>File › New Project...</summary>
    public const string NewProject = "file.newProject";

    /// <summary>File › Open Folder...</summary>
    public const string OpenFolder = "file.openFolder";

    /// <summary>File › Make Klive Project...</summary>
    public const string MakeProject = "file.makeProject";

    /// <summary>File › Open File...</summary>
    public const string OpenFile = "file.openFile";

    /// <summary>Save: writes the active document's file (C6). In no menu, as in the current Klive IDE; Cmd+S runs it.</summary>
    public const string Save = "document.save";

    /// <summary>File › Close Folder.</summary>
    public const string CloseFolder = "file.closeFolder";

    /// <summary>Edit › Undo (macOS).</summary>
    public const string Undo = "edit.undo";

    /// <summary>Edit › Redo (macOS).</summary>
    public const string Redo = "edit.redo";

    /// <summary>Edit › Cut (macOS).</summary>
    public const string Cut = "edit.cut";

    /// <summary>Edit › Copy (macOS).</summary>
    public const string Copy = "edit.copy";

    /// <summary>Edit › Paste (macOS).</summary>
    public const string Paste = "edit.paste";

    /// <summary>Edit › Paste and Match Style (macOS).</summary>
    public const string PasteAndMatchStyle = "edit.pasteAndMatchStyle";

    /// <summary>Edit › Delete (macOS).</summary>
    public const string Delete = "edit.delete";

    /// <summary>Edit › Select All (macOS).</summary>
    public const string SelectAll = "edit.selectAll";

    /// <summary>View › Toolbar: shows or hides the toolbar.</summary>
    public const string ToggleToolbar = "view.toggleToolbar";

    /// <summary>View › Status Bar: shows or hides the status bar.</summary>
    public const string ToggleStatusBar = "view.toggleStatusBar";

    /// <summary>View › Primary Side Bar.</summary>
    public const string TogglePrimarySideBar = "view.togglePrimarySideBar";

    /// <summary>View › Secondary Side Bar.</summary>
    public const string ToggleSecondarySideBar = "view.toggleSecondarySideBar";

    /// <summary>View › Panel.</summary>
    public const string TogglePanel = "view.togglePanel";

    /// <summary>Maximize Panel / Restore Panel (L9): on the panel, not in the menus.</summary>
    public const string TogglePanelMaximized = "view.togglePanelMaximized";

    /// <summary>Move Panel Above / Move Panel Below (L9): on the panel, not in the menus.</summary>
    public const string TogglePanelPosition = "view.togglePanelPosition";

    /// <summary>View › Go Back.</summary>
    public const string GoBack = "view.goBack";

    /// <summary>View › Go Forward.</summary>
    public const string GoForward = "view.goForward";

    /// <summary>View › Zoom › Actual Size.</summary>
    public const string ZoomReset = "view.zoomReset";

    /// <summary>View › Zoom › Zoom In.</summary>
    public const string ZoomIn = "view.zoomIn";

    /// <summary>View › Zoom › Zoom Out.</summary>
    public const string ZoomOut = "view.zoomOut";

    /// <summary>View › Zoom › a zoom level: <paramref name="percent"/>, one of <see cref="Settings.UserSettings.ZoomLevels"/>.</summary>
    public static string ZoomLevel(int percent) => $"view.zoom.{percent}";

    /// <summary>View › Emulator Screen › how the emulator's picture is scaled.</summary>
    public static string EmulatorScreen(Machines.ScreenScaling scaling) =>
        $"view.emulatorScreen.{scaling.ToString().ToLowerInvariant()}";

    /// <summary>View › Theme › a theme with an accent: one item for each pair.</summary>
    public static string ThemeWithAccent(Theme theme, AccentId accent) =>
        $"view.theme.{CamelCase(theme.ToString())}.{CamelCase(accent.ToString())}";

    /// <summary>View › Toggle Full Screen: the main window fills the screen, or stops filling it.</summary>
    public const string ToggleFullScreen = "view.toggleFullScreen";


    /// <summary>View › Reset Layout.</summary>
    public const string ResetLayout = "view.resetLayout";

    /// <summary>Help › Klive IDE Home Page: opens the web site in the browser.</summary>
    public const string HomePage = "help.homePage";

    // The machine's controls, on the toolbar (EM4) and in the Machine menu, and the Machine menu's
    // other commands (ZX Spectrum 48K plan, T4, U1); the Debug menu comes later (B6).

    /// <summary>Run Machine (Continue while paused): starts the machine and focuses the emulator (EM9).</summary>
    public const string MachineRun = "machine.run";

    /// <summary>Debug Machine (Continue Debugging while paused): Run Machine, for debugging.</summary>
    public const string MachineDebug = "machine.debug";

    /// <summary>Pause: pauses the running machine.</summary>
    public const string MachinePause = "machine.pause";

    /// <summary>Stop: stops the machine.</summary>
    public const string MachineStop = "machine.stop";

    /// <summary>Restart: starts the machine again and focuses the emulator (EM9).</summary>
    public const string MachineRestart = "machine.restart";

    /// <summary>Machine › Select Tape File...: puts a tape file, or a ZX80 or ZX81 program, in the tape deck (ZX Spectrum 48K plan, T4).</summary>
    public const string SelectTapeFile = "machine.selectTapeFile";

    /// <summary>Machine › Tape › Load and Run: restarts a ZX80 or a ZX81, loads the program in the deck and runs it (ZX80 and ZX81 plan, U2).</summary>
    public const string LoadAndRunTape = "machine.loadAndRunTape";

    /// <summary>Machine › Rewind Tape: starts the tape again from its first block.</summary>
    public const string RewindTape = "machine.rewindTape";

    /// <summary>Machine › Eject Tape: takes the tape out of the deck.</summary>
    public const string EjectTape = "machine.ejectTape";

    /// <summary>Machine › Floppy Disks › Create Disk File...: writes a blank disk of the machine's system (ZX Spectrum +2A/+3 plan, U3; the clones plan, U2).</summary>
    public const string CreateDiskFile = "machine.createDiskFile";

    /// <summary>Machine › Floppy Disks › Boot Disk in Drive A: restarts the machine and boots a TR-DOS disk (ZX Spectrum clones plan, U2).</summary>
    public const string BootDisk = "machine.bootDisk";

    /// <summary>Machine › Floppy Disks › Insert Disk into Drive A..., or Change Disk in Drive A...; <paramref name="drive"/> is 0 for A:.</summary>
    public static string InsertDisk(int drive) => $"machine.insertDisk.{DriveLetter(drive)}";

    /// <summary>Machine › Floppy Disks › Eject Disk from Drive A.</summary>
    public static string EjectDisk(int drive) => $"machine.ejectDisk.{DriveLetter(drive)}";

    /// <summary>Machine › Floppy Disks › Save Disk in Drive A as TRD...: for a disk of an SCL file (ZX Spectrum clones plan, U2).</summary>
    public static string SaveDiskAsTrd(int drive) => $"machine.saveDiskAsTrd.{DriveLetter(drive)}";

    /// <summary>Machine › Floppy Disks › Write Protect Drive A.</summary>
    public static string WriteProtectDisk(int drive) => $"machine.writeProtectDisk.{DriveLetter(drive)}";

    /// <summary>Machine › Cartridge › Insert Cartridge..., or Change Cartridge...: a <c>.dck</c> file for a Timex 2068 (ZX Spectrum clones plan, U3).</summary>
    public const string InsertCartridge = "machine.insertCartridge";

    /// <summary>Machine › Cartridge › Eject Cartridge.</summary>
    public const string EjectCartridge = "machine.ejectCartridge";

    /// <summary>Show/Hide Keyboard on the toolbar: the emulator's virtual keyboard, as the current Klive IDE's toolbar has it.</summary>
    public const string ToggleEmulatorKeyboard = "emulator.toggleKeyboard";

    /// <summary>Machine › Tape › Fast Load: loads by the ROM's trap rather than in real time (T2).</summary>
    public const string FastLoad = "machine.fastLoad";

    /// <summary>
    /// Machine › Machine Type › a model: powers the machine on as the model of
    /// <paramref name="modelId"/> (U1), <c>machine.model.sp48.pal</c> for <c>sp48/pal</c>.
    /// </summary>
    public static string MachineModel(string modelId) => $"machine.model.{modelId.Replace('/', '.')}";

    /// <summary>Machine › Speed › a clock multiplier, one of <see cref="Settings.UserSettings.ClockMultipliers"/>.</summary>
    public static string ClockMultiplier(int multiplier) =>
        string.Create(CultureInfo.InvariantCulture, $"machine.speed.{multiplier}");

    /// <summary>Machine › Sound › a sound level, by its name in <see cref="Audio.SoundLevels.All"/>.</summary>
    public static string SoundLevel(string name) => $"machine.sound.{name.ToLowerInvariant()}";

    /// <summary>Machine › ZX Spectrum 48K › Snow Effect.</summary>
    public const string SnowEffect = "machine.snowEffect";

    /// <summary>Machine › ZX Spectrum 48K › Late ULA Timing.</summary>
    public const string LateUlaTiming = "machine.lateUlaTiming";

    /// <summary>Step Into: steps the paused machine.</summary>
    public const string StepInto = "debug.stepInto";

    /// <summary>Step Over: steps the paused machine over a call.</summary>
    public const string StepOver = "debug.stepOver";

    /// <summary>Step Out: runs the paused machine out of the current routine.</summary>
    public const string StepOut = "debug.stepOut";

    /// <summary>Help › Welcome Screen.</summary>
    public const string Welcome = "help.welcome";

    private static char DriveLetter(int drive) => (char)('a' + drive);

    private static string CamelCase(string name) => string.Concat(char.ToLowerInvariant(name[0]).ToString(), name[1..]);
}
