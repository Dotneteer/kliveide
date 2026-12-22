using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Avalonia.Threading;
using Klive.Emulation.Machines.ZxSpectrumP3;
using Klive.Emulation.Media;
using Klive.Emulation.Spectrum;
using Klive.Shell.Commands;
using Klive.Shell.Machines;
using Klive.Shell.Menus;
using Klive.Shell.Settings;
using Xunit;

namespace Klive.App.Tests;

/// <summary>The floppy disks in the IDE (ZX Spectrum +2A/+3 plan, Q6): Machine › Floppy Disks, the media strip and the disks' files.</summary>
public sealed class DiskTests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("klive-disks-");
    private readonly UserSettings _settings = App.Settings;
    private readonly SettingsStore? _store = App.Store;

    public DiskTests() => App.Store = null;

    private static App App => (App)Application.Current!;

    public void Dispose()
    {
        App.Store = _store;
        App.Apply(_settings);
        _folder.Delete(recursive: true);
    }

    [AvaloniaFact]
    public void The_menu_and_the_media_strip_follow_the_models_drives()
    {
        var window = Open(MachineModels.Sp48Pal.Id);
        var submenu = MenuBars.CreateInWindow(MenuStructure.Build(App.Commands, MenuBarKind.InWindow, App.MachineName, App.FloppyDisks))
            .Items.OfType<MenuItem>().Single(m => (string?)m.Header == "Machine")
            .Items.OfType<MenuItem>().Single(m => (string?)m.Header == "Floppy Disks");
        Assert.False(submenu.IsEnabled);
        Assert.False(App.Commands[CommandIds.CreateDiskFile].CanRun || App.Commands[CommandIds.InsertDisk(0)].CanRun);
        Assert.Null(window.Emulator.DiskText(0));

        Select(window, "spp3e/plus3-fdd1", drives: 1);
        Assert.True(submenu.IsEnabled);
        Assert.Equal(
            ["Create Disk File...", "Insert Disk into Drive A...", "Eject Disk from Drive A", "Write Protect Drive A",
                "Insert Disk into Drive B...", "Eject Disk from Drive B", "Write Protect Drive B"],
            submenu.Items.OfType<MenuItem>().Select(m => (string)m.Header!));
        Assert.True(App.Commands[CommandIds.CreateDiskFile].CanRun && App.Commands[CommandIds.InsertDisk(0)].CanRun);
        Assert.False(App.Commands[CommandIds.InsertDisk(1)].CanRun || App.Commands[CommandIds.EjectDisk(0)].CanRun);
        Assert.Equal(("Tape: none", "A: no disk", null), Strip(window));

        Select(window, "spp3e/plus3-fdd2", drives: 2);
        Assert.True(App.Commands[CommandIds.InsertDisk(1)].CanRun);
        Assert.Equal(("Tape: none", "A: no disk", "B: no disk"), Strip(window));

        Select(window, "spp3e/plus2a", drives: 0);
        Assert.False(submenu.IsEnabled);
        Assert.Equal(("Tape: none. Machine › Tape › Select Tape File... puts one in the deck.", null, null), Strip(window));
        window.Close();
    }

    [AvaloniaFact]
    public void A_disk_goes_in_write_protected_and_comes_out()
    {
        var window = Open("spp3e/plus3-fdd2", drives: 2);
        var path = Create(window, "game.dsk");

        Assert.True(window.InsertDiskFile(0, path));

        var protect = App.Commands[CommandIds.WriteProtectDisk(0)];
        Assert.Equal("A: game.dsk (write protected)", window.Emulator.DiskText(0));
        Assert.Equal("Change Disk in Drive A...", App.Commands[CommandIds.InsertDisk(0)].Name);
        Assert.True(protect.IsChecked && protect.CanRun);
        Run(CommandIds.WriteProtectDisk(0));
        Assert.False(protect.IsChecked);
        Assert.Equal("A: game.dsk", window.Emulator.DiskText(0));

        // One file in two drives would have two writers.
        Assert.False(window.InsertDiskFile(1, path));
        Assert.Equal("B: Cannot read game.dsk: It is in drive A:.", window.Emulator.DiskText(1));
        Assert.False(window.CreateDiskFile(path, BlankDiskType.DoubleSided));
        // The same file again, in its own drive, is read again.
        Assert.True(window.InsertDiskFile(0, path));

        Run(CommandIds.EjectDisk(0));
        Assert.Equal("A: no disk", window.Emulator.DiskText(0));
        Assert.Equal("Insert Disk into Drive A...", App.Commands[CommandIds.InsertDisk(0)].Name);
        Assert.False(protect.CanRun || protect.IsChecked);
        Assert.True(window.InsertDiskFile(1, path));
        Assert.Equal("B: game.dsk (write protected)", window.Emulator.DiskText(1));
        window.Close();
    }

    [AvaloniaFact]
    public void A_file_that_is_not_a_disk_leaves_the_drive_as_it_was_and_says_why()
    {
        var window = Open("spp3e/plus3-fdd1", drives: 1);
        Assert.True(window.InsertDiskFile(0, Create(window, "game.dsk")));
        var notADisk = Path.Combine(_folder.FullName, "notes.dsk");
        File.WriteAllBytes(notADisk, new byte[1000]);

        Assert.False(window.InsertDiskFile(0, notADisk));

        Assert.StartsWith("A: game.dsk · Cannot read notes.dsk: ", window.Emulator.DiskText(0), StringComparison.Ordinal);
        Assert.Equal("game.dsk", window.Machine.DiskIn(0)?.Name);
        Assert.False(window.CreateDiskFile(Path.Combine(_folder.FullName, "none", "x.dsk"), BlankDiskType.SingleSided));
        Assert.Contains("Cannot create x.dsk: ", window.Emulator.DiskText(0), StringComparison.Ordinal);
        Create(window, "other.dsk");
        Assert.Equal("A: game.dsk (write protected)", window.Emulator.DiskText(0));
        window.Close();
    }

    /* The real ROM saves a program; the file has it, a reset keeps it, and so does another model */
    [AvaloniaFact]
    public void What_plus3_BASIC_saves_is_in_the_file_and_on_the_disk_after_a_reset()
    {
        var window = Open("spp3e/plus3-fdd1", drives: 1);
        var path = Create(window, "game.dsk");
        var blank = File.ReadAllBytes(path);
        Assert.True(window.InsertDiskFile(0, path));
        Run(CommandIds.WriteProtectDisk(0));
        window.Machine.ClockMultiplier = 8;
        Run(CommandIds.MachineRun);
        // The boot takes the CPU's time, so an eighth of the frames it takes at 1x.
        WaitUntil(() => window.Machine.FrameCount > 100, "the start-up menu", SlowSeconds);

        // The menu's +3 BASIC, then SAVE "abc" of an empty program's one line.
        window.Machine.Type(
        [
            Key(SpectrumKey.CShift, SpectrumKey.N6), Key(SpectrumKey.Enter),
            new Keystroke(60, 5, [(int)SpectrumKey.N1]), Key(SpectrumKey.R), Key(SpectrumKey.E), Key(SpectrumKey.M), Key(SpectrumKey.Enter),
            new Keystroke(60, 5, [(int)SpectrumKey.S]), Key(SpectrumKey.A), Key(SpectrumKey.V), Key(SpectrumKey.E),
            Key(SpectrumKey.SShift, SpectrumKey.P), Key(SpectrumKey.A), Key(SpectrumKey.B), Key(SpectrumKey.C),
            Key(SpectrumKey.SShift, SpectrumKey.P), Key(SpectrumKey.Enter),
        ]);

        WaitUntil(() => DiskNames(path).Contains("ABC", StringComparison.Ordinal), "the saved file", SlowSeconds);
        Assert.Equal("A: game.dsk", window.Emulator.DiskText(0));
        // The last frames' writes, once the ROM is done, then the disk stays as the file is.
        var frame = window.Machine.FrameCount;
        WaitUntil(() => window.Machine.FrameCount > frame + 100, "the end of the SAVE", SlowSeconds);
        Run(CommandIds.MachineRestart);
        Assert.True(window.Machine.WaitForCommands(TimeSpan.FromSeconds(10)));
        WaitUntil(() => window.Machine.FrameCount > 5, "the restarted machine", SlowSeconds);
        Run(CommandIds.MachineStop);
        Assert.True(window.Machine.WaitForCommands(TimeSpan.FromSeconds(10)));
        var disk = ((IDiskDrives)window.Spectrum).GetDisk(0)!;
        Assert.Equal(File.ReadAllBytes(path), DskFile.Write(disk));
        Assert.NotEqual(blank, File.ReadAllBytes(path));

        // A model with other ROMs has the disk in its drive too.
        Select(window, "spp3e/fdd1", drives: 1);
        Assert.Equal("A: game.dsk", window.Emulator.DiskText(0));
        window.Close();
    }

    [AvaloniaFact]
    public void A_write_error_shows_and_closing_the_window_writes_what_is_left()
    {
        var window = Open("spp3e/plus3-fdd1", drives: 1);
        var path = Create(window, "game.dsk");
        Assert.True(window.InsertDiskFile(0, path));
        Run(CommandIds.WriteProtectDisk(0));
        // The file's place is a folder: nothing can write there.
        File.Delete(path);
        Directory.CreateDirectory(path);

        window.Machine.ClockMultiplier = 1;
        Run(CommandIds.MachineRun);
        window.Machine.Configure(m => StartWriting((ZxSpectrumP3Machine)m));

        WaitUntil(() => window.Emulator.DiskText(0)!.StartsWith("A: game.dsk · Cannot save: ", StringComparison.Ordinal), "the error");
        Directory.Delete(path);

        window.Close();

        Assert.All(DskFile.Read(File.ReadAllBytes(path)).Tracks[0].Sectors[2].Data, b => Assert.Equal(0x5a, b));
    }

    [AvaloniaFact]
    public void The_create_disk_dialog_offers_the_five_types_and_the_window_writes_them()
    {
        var window = Open("spp3e/plus3-fdd1", drives: 1);
        var dialog = new CreateDiskWindow();
        dialog.Show();
        var choice = dialog.GetControl<ComboBox>("TypeChoice");
        Assert.Equal("Single-sided CPC (180K)", choice.SelectedItem);
        Assert.Equal(Enum.GetValues<BlankDiskType>(), CreateDiskWindow.Types.Select(t => t.Type));
        Assert.Equal(5, choice.ItemCount);
        dialog.Close();

        foreach (var (type, _) in CreateDiskWindow.Types)
        {
            var path = Path.Combine(_folder.FullName, $"{type}.dsk");
            Assert.True(window.CreateDiskFile(path, type));
            Assert.Equal(BlankDisk.Create(type), File.ReadAllBytes(path));
            Assert.True(window.InsertDiskFile(0, path), $"{type} goes in the drive");
        }
        window.Close();
    }

    /* The names in a disk's directory: the first block after the reserved track */
    private static string DiskNames(string path)
    {
        using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
        var bytes = new byte[file.Length];
        file.ReadExactly(bytes);
        return System.Text.Encoding.Latin1.GetString(DskFile.Read(bytes).Tracks[1].Sectors[0].Data);
    }

    private static readonly byte[] _writeProgram =
    [
        0xf3, // DI
        0x01, 0xfd, 0x1f, 0x3e, 0x0c, 0xed, 0x79, // LD BC,$1FFD: LD A,$0C (the motor): OUT (C),A
        0x01, 0x00, 0x00, 0x16, 0x06, // LD BC,0: LD D,6 (over two seconds)
        0x0b, 0x78, 0xb1, 0x20, 0xfb, 0x15, 0x20, 0xf8, // wait: DEC BC: LD A,B: OR C: JR NZ,wait: DEC D: JR NZ,wait
        0x21, 0x00, 0x90, 0x11, 0x09, 0x02, // LD HL,$9000: LD DE,521
        0x01, 0xfd, 0x2f, 0xed, 0x78, 0x87, 0x30, 0xfb, // send: LD BC,$2FFD: ready: IN A,(C): ADD A,A: JR NC,ready
        0x06, 0x3f, 0x7e, 0xed, 0x79, 0x23, 0x1b, 0x7a, 0xb3, 0x20, 0xed, // LD B,$3F: LD A,(HL): OUT (C),A: INC HL: DEC DE: LD A,D: OR E: JR NZ,send
        0x18, 0xfe, // JR $
    ];

    /* Puts the program in the machine, and starts it: WRITE DATA of drive A:'s track 0, sector 3 */
    private static void StartWriting(ZxSpectrumP3Machine machine)
    {
        byte[] sent = [0x45, 0x00, 0, 0, 3, 2, 3, 0x2a, 0xff, .. Enumerable.Repeat((byte)0x5a, 512)];
        for (var i = 0; i < _writeProgram.Length; i++)
        {
            machine.WriteMemory(0x8000 + i, _writeProgram[i]);
        }
        for (var i = 0; i < sent.Length; i++)
        {
            machine.WriteMemory(0x9000 + i, sent[i]);
        }
        machine.Cpu.PC = 0x8000;
    }

    private string Create(MainWindow window, string name)
    {
        var path = Path.Combine(_folder.FullName, name);
        Assert.True(window.CreateDiskFile(path, BlankDiskType.SingleSided));
        return path;
    }

    private static (string? Tape, string? A, string? B) Strip(MainWindow window) =>
        (window.Emulator.MediaText, window.Emulator.DiskText(0), window.Emulator.DiskText(1));

    private static Keystroke Key(params SpectrumKey[] keys) => new(10, 5, [.. keys.Select(k => (int)k)]);

    private static void Select(MainWindow window, string model, int drives)
    {
        Run(CommandIds.MachineModel(model));
        WaitUntil(() => window.Machine.DriveCount == drives, $"{model}'s drives");
    }

    private static MainWindow Open(string model, int drives = 0)
    {
        App.Apply(new UserSettings { MachineModel = model });
        App.MenuBar = MenuBarKind.MacOSNative;
        var window = App.CreateMainWindow();
        window.Show();
        window.UpdateLayout();
        Dispatcher.UIThread.RunJobs();
        WaitUntil(() => window.Machine.DriveCount == drives, "the machine's drives");
        return window;
    }

    private static void Run(string id)
    {
        Assert.True(App.Commands.Run(id), $"{id} could not run");
        Dispatcher.UIThread.RunJobs();
    }

    /*
     * How long a wait for hundreds of frames may take. CI measures the coverage with an
     * instrumented emulator, whose frames at 8x are several times slower than real time.
     */
    private const int SlowSeconds = 300;

    private static void WaitUntil(Func<bool> condition, string what, int seconds = 10)
    {
        var started = DateTime.UtcNow;
        while (!condition() && DateTime.UtcNow - started < TimeSpan.FromSeconds(seconds))
        {
            Thread.Sleep(5);
            Dispatcher.UIThread.RunJobs();
        }
        Assert.True(condition(), what);
    }
}
