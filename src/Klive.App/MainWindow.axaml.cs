using Avalonia.Controls;
using Avalonia.Platform.Storage;
using Avalonia.Threading;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Media;
using Klive.Emulation.Spectrum;
using Klive.Layout;
using Klive.Shell.Audio;
using Klive.Shell.Commands;
using Klive.Shell.Documents;
using Klive.Shell.Fakes;
using Klive.Shell.Icons;
using Klive.Shell.Machines;
using Klive.Theming.Icons;

namespace Klive.App;

/// <summary>The IDE's main window. The UI shell plan fills it step by step.</summary>
public partial class MainWindow : Window
{
    /// <summary>A main window with the default layout, the emulator and Welcome open.</summary>
    public MainWindow()
        : this(null) => OpenDocuments(null);

    /// <summary>
    /// A main window with the layout saved when the IDE closed last (S1), or the default one
    /// where nothing was saved or it cannot come back; no document is open until
    /// <see cref="OpenDocuments"/>.
    /// </summary>
    internal MainWindow(SavedShell? layout)
    {
        InitializeComponent();
        Documents = new DocumentArea();
        DocumentWindows = new DocumentWindows(Documents);
        FakeDocuments = new FakeDocuments(Documents);
        CodeFiles = new CodeFiles(Documents, AskToSave);
        DocumentAreaView.Area = Documents;
        Activities = new ActivityBarModel(WindowLayout);
        FakePanes.AddActivities(Activities, FakeDocuments);
        ActivityBarView.Model = Activities;
        PrimarySideBarView.Activities = Activities;
        var secondary = FakePanes.SecondaryGroup();
        SecondarySideBarView.Group = secondary;
        Panel = new PanelModel();
        FakePanes.AddPanelTabs(Panel);
        PanelView.Model = Panel;
        Arrangement = new PaneArrangement(Activities, secondary, Panel);
        ActivityBarView.Arrangement = Arrangement;
        PrimarySideBarView.Arrangement = Arrangement;
        SecondarySideBarView.Arrangement = Arrangement;
        PanelView.Arrangement = Arrangement;
        // M4: panes and activity icons are dragged in the layout.
        Layout.Arrangement = Arrangement;
        // R1: the machine runs on a thread of its own; what it reports comes back on the UI thread.
        // A1: the sound, where the host has an audio device; without one the machine runs silent.
        Audio = SdlAudioOutput.TryOpen(out var audioError, AudioDriver);
        AudioError = audioError;
        // Performance plan, step 1: KLIVE_FRAME_STATS=1 logs where the frames' time goes. The machine
        // thread posts to the dispatcher taken here, on the UI thread: reading Dispatcher.UIThread
        // from it could make the dispatcher there, owned by the wrong thread, in a headless test
        // session that has just reset it.
        var dispatcher = Dispatcher.UIThread;
        Machine = new MachineController(new ZxSpectrum48Machine(), action => dispatcher.Post(action), audio: Audio)
        {
            Statistics = FrameStatistics.FromEnvironment(),
        };
        Closed += (_, _) =>
        {
            // The machine thread gives the disks' files their last changes, then they are written (D5).
            Machine.Dispose();
            foreach (var file in _diskFiles)
            {
                file?.Flush(_diskFlushTimeout);
            }
            Audio?.Dispose();
        };
        // T3: a SAVE's file goes to the saved files' folder, rewritten as each block completes.
        Machine.TapeSaved += (_, e) => SaveTapeFile(e);
        Emulator = new Emulator(Machine);
        StatusBarModel = new StatusBarModel(Documents);
        // The machine's information, which the emulator's own window shows too (EM11).
        StatusBarModel.Add(Emulator.FrameTimeItem);
        StatusBarModel.Add(Emulator.FrameCountItem);
        StatusBarModel.AddRight(Emulator.MachineTypeItem);
        // An item hidden in either window is hidden in both, and saved once (B2).
        StatusBarModel.Changed += (_, _) => Emulator.StatusBar.SetHiddenIds(StatusBarModel.HiddenIds);
        Emulator.StatusBar.HiddenChanged += (_, _) =>
        {
            foreach (var item in new[] { Emulator.FrameTimeItem, Emulator.FrameCountItem, Emulator.MachineTypeItem })
            {
                StatusBarModel.SetHidden(item, Emulator.StatusBar.IsHidden(item));
            }
        };
        StatusBarView.Model = StatusBarModel;
        if (layout is not null)
        {
            WindowLayout.Restore(layout.Parts);
            Arrangement.Restore(layout.Panes);
        }
    }

    /// <summary>
    /// Opens the documents saved when the IDE closed last (S1), the pop-out windows' too, which
    /// <see cref="DocumentWindows.PoppedOut"/> tells the app to show; or, where nothing was saved
    /// or it cannot come back, the default ones: the emulator and Welcome. <paramref name="placed"/>
    /// learns each pop-out window's saved place before it is shown.
    /// </summary>
    internal void OpenDocuments(SavedDocuments? documents, Action<DocumentArea, SavedWindow?>? placed = null)
    {
        if (documents is null || !DocumentWindows.Restore(documents, OpenSaved, placed))
        {
            // EM1: the emulator is always open, the first tab; Welcome is in front at start.
            Documents.Open(Emulator.Document);
            FakeDocuments.OpenWelcome();
        }
        else if (DocumentWindows.AreaOf(Emulator.Document) is null)
        {
            // EM1: a layout without the emulator, such as one where it was alone in its window,
            // still has it: in the active region, behind the document in front.
            var active = Documents.ActiveDocument;
            Documents.Open(Emulator.Document);
            if (active is not null)
            {
                Documents.ActiveRegion.Select(active);
            }
        }
    }

    // S1: the document of a saved id, made anew, or null when it cannot come back.
    private Document? OpenSaved(string id) =>
        id == Emulator.Document.Id ? Emulator.Document : FakeDocuments.Restore(id) ?? CodeFiles.Restore(id);

    /// <summary>The side bars, the panel and the panes as the settings save them (S1); <paramref name="window"/> is the main window's place.</summary>
    internal SavedShell SaveLayout(SavedWindow? window) =>
        new() { MainWindow = window, Parts = WindowLayout.Save(), Panes = Arrangement.Save() };

    /// <summary>The main content area's regions and documents (C1, C6).</summary>
    internal DocumentArea Documents { get; }

    /// <summary>The main content area's documents and the pop-out windows' (W1-W3).</summary>
    internal DocumentWindows DocumentWindows { get; }

    /// <summary>The machine's controller, which the toolbar's controls act on (ZX Spectrum 48K plan, R2).</summary>
    internal MachineController Machine { get; }

    /// <summary>The audio output the machine plays through; <see langword="null"/> where it could not open (<see cref="AudioError"/>).</summary>
    internal SdlAudioOutput? Audio { get; }

    /// <summary>The SDL audio driver the main window opens; the system's if <see langword="null"/>. The tests name <c>dummy</c>.</summary>
    internal static string? AudioDriver { get; set; }

    /// <summary>Where a SAVE's <c>.tzx</c> and <c>.p</c> files go (T3): <c>~/Klive/SavedFiles</c>. The tests name another folder.</summary>
    internal static string SavedFilesFolder { get; set; } = SavedFiles.DefaultFolder;

    /// <summary>The last file a SAVE wrote, or <see langword="null"/>.</summary>
    internal string? LastSavedFile { get; private set; }

    /// <summary>Why the audio output could not open, or <see langword="null"/>.</summary>
    internal string? AudioError { get; }

    /// <summary>
    /// The emulated ZX Spectrum, the 48K, the 128K, the +2A/+3 or a clone (ZX Spectrum 128K plan, R1): only the machine
    /// thread touches it, the tests only read it.
    /// </summary>
    internal ZxSpectrumCore Spectrum => (ZxSpectrumCore)Machine.Machine;

    /// <summary>The fake emulator, whose document is always open (EM1).</summary>
    internal Emulator Emulator { get; }

    /// <summary>
    /// Brings the emulator's tab to the front, in its region, which becomes active (C3), and gives
    /// the emulator the keyboard focus (EM9).
    /// </summary>
    internal void FocusEmulator()
    {
        // C3: a popped-out emulator's window comes to the front instead (DocumentWindows.Alone).
        Documents.Open(Emulator.Document);
        // After the next layout pass, when the emulator is in the window.
        Dispatcher.UIThread.Post(() => Emulator.Focus(), DispatcherPriority.Loaded);
    }

    /// <summary>
    /// Puts the machine's controls on the toolbar (EM4): a button for each command
    /// (<see cref="MachineToolbar"/>).
    /// </summary>
    internal void BindToolbar(IEnumerable<Command?> commands) => MachineToolbar.Fill(MachineControls, commands);

    /// <summary>The status bar's items, and which are hidden (B2).</summary>
    internal StatusBarModel StatusBarModel { get; }

    /// <summary>The files open in the fake code editor (step 15).</summary>
    internal CodeFiles CodeFiles { get; }

    /// <summary>
    /// Asks what to do with a file's unsaved changes before it closes; the tests replace it.
    /// </summary>
    internal Func<string, Task<SaveChoice>>? AskToSaveOverride { get; set; }

    /// <summary>File › Open File...: picks files and opens them in the fake code editor.</summary>
    internal async Task OpenFileAsync()
    {
        var files = await StorageProvider.OpenFilePickerAsync(new FilePickerOpenOptions { Title = "Open File", AllowMultiple = true });
        foreach (var file in files)
        {
            if (file.TryGetLocalPath() is { } path)
            {
                await CodeFiles.OpenAsync(path);
            }
        }
    }

    /// <summary>Machine › Select Tape File... (T4): picks a file of the machine's tapes and puts it in the tape deck.</summary>
    internal async Task SelectTapeFileAsync()
    {
        var files = await StorageProvider.OpenFilePickerAsync(new FilePickerOpenOptions
        {
            Title = "Select Tape File",
            FileTypeFilter = [TapeFileType(Machine.TapeSystem)],
        });
        if (files.Count > 0 && files[0].TryGetLocalPath() is { } path)
        {
            InsertTapeFile(path);
        }
    }

    /* The files of a system's tapes (ZX80 and ZX81 plan, T4); a pattern's case matters on Linux */
    private static FilePickerFileType TapeFileType(TapeSystem? system) => system switch
    {
        TapeSystem.Zx81 => new("ZX81 programs") { Patterns = ["*.p", "*.P", "*.81"] },
        TapeSystem.Zx80 => new("ZX80 programs") { Patterns = ["*.o", "*.O", "*.80"] },
        _ => new("Tape files") { Patterns = ["*.tap", "*.tzx"] },
    };

    /// <summary>
    /// Reads a tape file and puts it in the deck; a file that cannot be read, or another system's tape,
    /// leaves the deck as it was, and the media strip says why.
    /// </summary>
    internal bool InsertTapeFile(string path)
    {
        try
        {
            Machine.InsertTape(Path.GetFileName(path), ReadTape(path, Machine.TapeSystem ?? TapeSystem.Spectrum));
            Emulator.TapeError = null;
            return true;
        }
        catch (Exception e) when (e is TapeFormatException or IOException or UnauthorizedAccessException)
        {
            Emulator.TapeError = $"Cannot read {Path.GetFileName(path)}: {e.Message}";
            return false;
        }
    }

    /* The tape of a file, for a machine of `system` */
    private static IReadOnlyList<TapeDataBlock> ReadTape(string path, TapeSystem system)
    {
        // The extension tells first: a Spectrum's reader can take another computer's program for a TAP.
        if (ZxProgramFile.SystemOf(path) is { } own && own != system)
        {
            throw new TapeFormatException($"It is a {NameOf(own)} tape, which the machine does not play");
        }
        var contents = File.ReadAllBytes(path);
        if (system == TapeSystem.Spectrum)
        {
            return TapeFile.Read(contents).Blocks;
        }
        var program = ZxProgramFile.Read(contents, Path.GetFileName(path));
        return program.System == system
            ? program.ToTape()
            : throw new TapeFormatException($"It is a {NameOf(program.System)} tape, which the machine does not play");

        static string NameOf(TapeSystem system) => system switch
        {
            TapeSystem.Zx80 => "ZX80",
            TapeSystem.Zx81 => "ZX81",
            _ => "ZX Spectrum",
        };
    }

    /// <summary>Machine › Cartridge › Insert Cartridge... (ZX Spectrum clones plan, U3): picks a <c>.dck</c> file and puts it in the port.</summary>
    internal async Task SelectCartridgeFileAsync()
    {
        var files = await StorageProvider.OpenFilePickerAsync(new FilePickerOpenOptions
        {
            Title = "Select Cartridge File",
            FileTypeFilter = [new FilePickerFileType("Timex cartridges") { Patterns = ["*.dck"] }, FilePickerFileTypes.All],
        });
        if (files.Count > 0 && files[0].TryGetLocalPath() is { } path)
        {
            InsertCartridgeFile(path);
        }
    }

    /// <summary>
    /// Reads a cartridge's file and puts it in the machine's port; one that cannot be read leaves the port as it
    /// was, and the media strip says why.
    /// </summary>
    internal bool InsertCartridgeFile(string path)
    {
        try
        {
            // A file may have banks for the machine's own ROMs too; the port takes the DOCK's.
            var cartridge = DckFile.Read(File.ReadAllBytes(path)).FirstOrDefault(bank => bank.Bank == DckFile.DockBank)
                ?? throw new DckFormatException("It has no bank for the cartridge port.");
            Emulator.CartridgeError = null;
            Machine.InsertCartridge(Path.GetFileName(path), cartridge);
            return true;
        }
        catch (Exception e) when (e is DckFormatException or IOException or UnauthorizedAccessException)
        {
            Emulator.CartridgeError = $"Cannot read {Path.GetFileName(path)}: {e.Message}";
            return false;
        }
    }

    /// <summary>Machine › Cartridge › Eject Cartridge.</summary>
    internal void EjectCartridge()
    {
        Emulator.CartridgeError = null;
        Machine.EjectCartridge();
    }

    /* The files of the disks in the drives (ZX Spectrum +2A/+3 plan, D5), by MachineController.DiskSlot */
    private readonly DiskFile?[] _diskFiles = new DiskFile?[MachineController.DiskSlots];

    /* How long the IDE waits for a disk's file: a local one takes milliseconds, a lost network drive much longer */
    private static readonly TimeSpan _diskFlushTimeout = TimeSpan.FromSeconds(5);

    private static readonly FilePickerFileType _dskFileType = new("Disk files") { Patterns = ["*.dsk"] };
    private static readonly FilePickerFileType _trdFileType = new("TR-DOS disk files") { Patterns = ["*.trd"] };
    private static readonly FilePickerFileType _trdosFileTypes = new("TR-DOS disk files") { Patterns = ["*.trd", "*.scl"] };

    private int SlotOf(int drive) => MachineController.DiskSlot(Machine.DiskSystem, drive);

    /// <summary>Where Create Disk File... starts: <c>~/Klive/Disks</c>. The tests name another folder.</summary>
    internal static string DisksFolder { get; set; } = DiskFile.DefaultFolder;

    /// <summary>Machine › Floppy Disks › Insert Disk (U3): picks a <c>.dsk</c> file, or a <c>.trd</c> or <c>.scl</c> one for TR-DOS, and puts it in the drive.</summary>
    internal async Task SelectDiskFileAsync(int drive)
    {
        var files = await StorageProvider.OpenFilePickerAsync(new FilePickerOpenOptions
        {
            Title = "Select Disk File",
            FileTypeFilter = [Machine.DiskSystem == DiskSystem.TrDos ? _trdosFileTypes : _dskFileType, FilePickerFileTypes.All],
        });
        if (files.Count > 0 && files[0].TryGetLocalPath() is { } path)
        {
            InsertDiskFile(drive, path);
        }
    }

    /// <summary>
    /// Reads a disk's file and puts the disk in a drive, write-protected (U3). One that cannot be
    /// read leaves the drive as it was, and the media strip says why.
    /// </summary>
    internal bool InsertDiskFile(int drive, string path)
    {
        // The file may be the one in the drive: it gets its last changes before it is read again.
        FlushDiskFile(drive);
        var system = Machine.DiskSystem;
        try
        {
            RefuseInDrive(path, exceptDrive: drive);
            var file = DiskFile.Open(path, system);
            Machine.InsertDisk(drive, file.Name, file.Disk, writeProtected: true, file.Write, file.SavesChanges);
            _diskFiles[SlotOf(drive)] = file;
            var dispatcher = Dispatcher.UIThread;
            file.ErrorChanged += (_, _) => dispatcher.Post(() => ShowDiskError(system, drive, file));
            Emulator.SetDiskError(drive, file.Warning);
            return true;
        }
        catch (Exception e) when (e is DiskFormatException or IOException or UnauthorizedAccessException)
        {
            Emulator.SetDiskError(drive, $"Cannot read {Path.GetFileName(path)}: {e.Message}");
            return false;
        }
    }

    /// <summary>Machine › Floppy Disks › Eject Disk (U3), once its file has what the machine wrote.</summary>
    internal void EjectDisk(int drive)
    {
        var file = _diskFiles[SlotOf(drive)];
        Machine.EjectDisk(drive);
        FlushDiskFile(drive);
        _diskFiles[SlotOf(drive)] = null;
        Emulator.SetDiskError(drive, file?.Error is { } error ? $"Cannot save {file.Name}: {error}" : null);
    }

    /// <summary>
    /// Machine › Floppy Disks › Save Disk as TRD... (ZX Spectrum clones plan, U2): asks for a file for the
    /// disk of an SCL, which cannot take the machine's changes.
    /// </summary>
    internal async Task SaveDiskAsTrdAsync(int drive)
    {
        if (_diskFiles[SlotOf(drive)] is not { } disk)
        {
            return;
        }
        IStorageFolder? folder = null;
        if (Path.GetDirectoryName(disk.FilePath) is { } path)
        {
            folder = await StorageProvider.TryGetFolderFromPathAsync(path);
        }
        var file = await StorageProvider.SaveFilePickerAsync(new FilePickerSaveOptions
        {
            Title = "Save Disk as TRD",
            SuggestedStartLocation = folder,
            SuggestedFileName = Path.ChangeExtension(disk.Name, ".trd"),
            DefaultExtension = "trd",
            FileTypeChoices = [_trdFileType],
            ShowOverwritePrompt = true,
        });
        // The dialog does not stop the machine's menu: the disk may be another by now.
        if (file?.TryGetLocalPath() is { } target && _diskFiles[SlotOf(drive)] == disk)
        {
            SaveDiskAsTrd(drive, target);
        }
    }

    /// <summary>Gives a drive's disk, with what the machine wrote, a TRD file, which gets the later changes; the media strip says why it could not.</summary>
    internal bool SaveDiskAsTrd(int drive, string path)
    {
        if (_diskFiles[SlotOf(drive)] is not { } file)
        {
            return false;
        }
        try
        {
            RefuseInDrive(path);
            // The last frame's writes come first.
            Machine.WaitForCommands(_diskFlushTimeout);
            file.SaveAs(path);
            Machine.SetDiskFile(drive, file.Name);
            Emulator.SetDiskError(drive, null);
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            Emulator.SetDiskError(drive, $"Cannot save {Path.GetFileName(path)}: {e.Message}");
            return false;
        }
    }

    /// <summary>Machine › Floppy Disks › Create Disk File... (U3): asks for the type and the file, and writes a blank disk.</summary>
    internal async Task CreateDiskFileAsync()
    {
        var trdos = Machine.DiskSystem == DiskSystem.TrDos;
        if (await new CreateDiskWindow(Machine.DiskSystem).ShowDialog<CreateDiskWindow.NewDisk?>(this) is not { } type)
        {
            return;
        }
        IStorageFolder? folder = null;
        try
        {
            Directory.CreateDirectory(DisksFolder);
            folder = await StorageProvider.TryGetFolderFromPathAsync(DisksFolder);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // The dialog starts where the system has it.
        }
        var file = await StorageProvider.SaveFilePickerAsync(new FilePickerSaveOptions
        {
            Title = "Create Disk File",
            SuggestedStartLocation = folder,
            SuggestedFileName = trdos ? "disk.trd" : "disk.dsk",
            DefaultExtension = trdos ? "trd" : "dsk",
            FileTypeChoices = [trdos ? _trdFileType : _dskFileType],
            ShowOverwritePrompt = true,
        });
        if (file?.TryGetLocalPath() is { } path)
        {
            CreateDiskFile(path, type.Create(path));
        }
    }

    /// <summary>Writes a blank disk's file; the media strip says why it could not.</summary>
    internal bool CreateDiskFile(string path, byte[] contents)
    {
        try
        {
            RefuseInDrive(path);
            File.WriteAllBytes(path, contents);
            // An earlier attempt's message goes.
            Emulator.SetDiskError(0, _diskFiles[SlotOf(0)]?.Error is { } error ? $"Cannot save: {error}" : null);
            return true;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            Emulator.SetDiskError(0, $"Cannot create {Path.GetFileName(path)}: {e.Message}");
            return false;
        }
    }

    /* A file in a drive has its writer: nothing else may write it, or read it into another drive */
    private void RefuseInDrive(string path, int exceptDrive = -1)
    {
        var slot = Array.FindIndex(_diskFiles, file => file?.IsAt(path) == true);
        if (slot >= 0 && !(exceptDrive >= 0 && slot == SlotOf(exceptDrive)))
        {
            var drive = $"It is in drive {(char)('A' + (slot % MachineController.MaxDrives))}:";
            throw new IOException(slot == SlotOf(slot % MachineController.MaxDrives) ? drive + "." : drive + " of another machine.");
        }
    }

    private void FlushDiskFile(int drive)
    {
        if (_diskFiles[SlotOf(drive)] is { } file)
        {
            Machine.WaitForCommands(_diskFlushTimeout);
            file.Flush(_diskFlushTimeout);
        }
    }

    /* What a disk's file says after a write; a disk no longer in the drive says nothing */
    private void ShowDiskError(DiskSystem system, int drive, DiskFile file)
    {
        if (_diskFiles[MachineController.DiskSlot(system, drive)] == file)
        {
            Emulator.SetDiskError(drive, file.Error is { } error ? $"Cannot save: {error}" : null, system);
        }
    }

    private void SaveTapeFile(TapeSavedEventArgs saved)
    {
        try
        {
            LastSavedFile = SavedFiles.Save(SavedFilesFolder, saved.Name, saved.Contents.Span);
            Emulator.TapeError = null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            Emulator.TapeError = $"Cannot save {saved.Name}: {e.Message}";
        }
    }

    private Task<SaveChoice> AskToSave(string fileName) =>
        AskToSaveOverride is { } ask ? ask(fileName) : new SaveChangesWindow(fileName).ShowDialog<SaveChoice>(this);

    /// <summary>The fake documents, until the real ones come.</summary>
    internal FakeDocuments FakeDocuments { get; }

    /// <summary>Where every pane is: hiding, showing and Reset Layout (P5, P6).</summary>
    internal PaneArrangement Arrangement { get; }

    /// <summary>The panel's tabs, and the one it shows (P3).</summary>
    internal PanelModel Panel { get; }

    /// <summary>The activities of the activity bar, and the one the primary side bar shows (P2).</summary>
    internal ActivityBarModel Activities { get; }

    /// <summary>The in-window menu bar, or <see langword="null"/> when macOS shows the menus.</summary>
    internal Menu? MenuBar { get; private set; }

    /// <summary>Shows <paramref name="menuBar"/> at the top of the window, above the toolbar (B3).</summary>
    internal void ShowMenuBar(Menu menuBar)
    {
        // The name is for the style in the AXAML; code finds the bar through MenuBar.
        menuBar.Name = "MenuBar";
        MenuBar = menuBar;
        DockPanel.SetDock(menuBar, Dock.Top);
        Frame.Children.Insert(0, menuBar);
    }

    /// <summary>The layout of the side bars, the main content area and the panel (L1-L9).</summary>
    internal WindowLayout WindowLayout => Layout.Layout;

    /// <summary>Whether the toolbar is shown (View › Toolbar).</summary>
    internal bool IsToolbarVisible
    {
        get => Toolbar.IsVisible;
        set => Toolbar.IsVisible = value;
    }

    /// <summary>Whether the status bar is shown (View › Status Bar).</summary>
    internal bool IsStatusBarVisible
    {
        get => StatusBar.IsVisible;
        set => StatusBar.IsVisible = value;
    }

    /// <summary>
    /// Gives the panel's buttons their commands: each shows the icon of what its command will do,
    /// with the command's name as the tooltip.
    /// </summary>
    internal void BindPanelCommands(Command position, Command maximize)
    {
        Bind(PanelPositionButton, position);
        Bind(PanelMaximizeButton, maximize);

        static void Bind(Button button, Command command)
        {
            button.Command = command;
            Show();
            command.NameChanged += (_, _) => Show();

            void Show()
            {
                ToolTip.SetTip(button, command.Name);
                button.Content = new KliveIcon
                {
                    Classes = { "icon" },
                    Icon = command.Name switch
                    {
                        "Maximize Panel" => IconIds.Maximize,
                        "Restore Panel" => IconIds.Restore,
                        "Move Panel Above" => IconIds.PanelTop,
                        _ => IconIds.PanelBottom,
                    },
                };
            }
        }
    }

    /// <summary>Fills the screen, or goes back to the state the window had before (W4).</summary>
    internal void ToggleFullScreen() => FullScreen.Toggle(this);

    /// <summary>
    /// The smoke test's tour (step 28): steps that each show one fake document or one place of
    /// panes, every pane expanded, so each draws once. The side bars and the panel are shown on
    /// the way, and the emulator goes through every model but the 48K's; each step's name says what it shows.
    /// </summary>
    internal IEnumerable<(string Name, Action Show)> TourSteps()
    {
        yield return ("Memory", () => FakeDocuments.OpenMemory());
        yield return ("Disassembly", () => FakeDocuments.OpenDisassembly());
        foreach (var name in FakeDocuments.Files)
        {
            yield return (name, () => FakeDocuments.OpenFile(name, temporary: false));
        }

        yield return ("Welcome", () => FakeDocuments.OpenWelcome());
        // As every model but the 48K's, a +3 the last one shown (OrderBy keeps the others' order), with its keyboard: they
        // load their ROMs from the assembly's resources, which the AOT kit must carry. Opening the
        // document draws a frame; a switch alone, of a machine not started, draws none in the
        // headless tests.
        yield return ("Emulator", () =>
        {
            foreach (var model in MachineModels.All.Where(m => m.MachineId != MachineModels.Sp48)
                .OrderBy(m => m.MachineId == MachineModels.SpP3))
            {
                Machine.SwitchMachine(model.CreateMachine());
            }
            Documents.Open(Emulator.Document);
        }
        );
        foreach (var activity in Activities.Activities.ToList())
        {
            yield return (activity.Name, () =>
            {
                if (Activities.Selected != activity || !WindowLayout.IsVisible(LayoutPart.PrimarySideBar))
                {
                    Activities.Click(activity);
                }

                ExpandAll(activity.Panes);
            }
            );
        }

        yield return ("Secondary Side Bar", () =>
        {
            WindowLayout.SetVisible(LayoutPart.SecondarySideBar, true);
            ExpandAll(Arrangement.Secondary);
        }
        );
        foreach (var tab in Panel.Tabs.ToList())
        {
            yield return (tab.Name, () =>
            {
                WindowLayout.SetVisible(LayoutPart.Panel, true);
                Panel.Select(tab);
            }
            );
        }

        static void ExpandAll(PaneGroup group)
        {
            foreach (var pane in group.Panes.Where(p => !p.IsExpanded).ToList())
            {
                group.SetExpanded(pane, true);
            }
        }
    }
}
