using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Avalonia.Threading;
using Klive.Emulation.Media;
using Klive.Emulation.Spectrum;
using Klive.Shell.Commands;
using Klive.Shell.Machines;
using Klive.Shell.Menus;
using Xunit;

namespace Klive.App.Tests;

/// <summary>The tape in the IDE (ZX Spectrum 48K plan, T3, T4): the Machine menu's commands, the media strip, SAVE.</summary>
public sealed class TapeTests : IDisposable
{
    private static readonly string _kit = Path.Combine(RepositoryRoot(), "tests", "Klive.Emulation.Tests", "SpectrumTests");
    private static readonly string _borderTime = Path.Combine(_kit, "border-time", "Border Time (2011-08-20)(Bobrowski, Jan)[!].tap");

    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("klive-tape-");

    private static App App => (App)Application.Current!;

    public void Dispose() => _folder.Delete(recursive: true);

    [AvaloniaFact]
    public void The_media_strip_follows_the_tape_and_the_commands_need_one()
    {
        var window = Open();
        Assert.Equal("Tape: none. Machine › Tape › Select Tape File... puts one in the deck.", window.Emulator.MediaText);
        Assert.True(App.Commands[CommandIds.SelectTapeFile].CanRun);
        Assert.False(App.Commands[CommandIds.RewindTape].CanRun);
        Assert.False(App.Commands[CommandIds.EjectTape].CanRun);

        Assert.True(window.InsertTapeFile(_borderTime));
        Dispatcher.UIThread.RunJobs();

        Assert.Equal("Tape: Border Time (2011-08-20)(Bobrowski, Jan)[!].tap · block 1 of 4", window.Emulator.MediaText);
        Assert.True(App.Commands[CommandIds.RewindTape].CanRun);
        Assert.True(App.Commands.Run(CommandIds.EjectTape));
        Assert.Equal("Tape: none. Machine › Tape › Select Tape File... puts one in the deck.", window.Emulator.MediaText);
        Assert.False(App.Commands[CommandIds.EjectTape].CanRun);
        window.Close();
    }

    [AvaloniaFact]
    public void The_toolbar_has_the_keyboard_and_the_tapes_buttons_as_the_current_Klive_IDE()
    {
        var window = Open();
        var children = window.MachineControls.Children.ToList();
        var buttons = children.OfType<Button>().ToList();
        Button Button(string name) => buttons.Single(b => (string?)ToolTip.GetTip(b) == name);
        // Dividers part the groups: the machine's controls, the keyboard, the tape.
        Assert.Equal(2, children.OfType<Border>().Count(b => b.Classes.Contains("toolbarSeparator")));
        Assert.IsType<Border>(children[children.IndexOf(Button("Show/Hide Keyboard")) - 1]);
        Assert.IsType<Border>(children[children.IndexOf(Button("Fast Load")) - 1]);

        // Show/Hide Keyboard is marked while the keyboard shows.
        var keyboard = Button("Show/Hide Keyboard");
        Assert.Contains("selected", keyboard.Classes);
        keyboard.Command!.Execute(null);
        Dispatcher.UIThread.RunJobs();
        Assert.False(window.Emulator.KeyboardShown);
        Assert.DoesNotContain("selected", keyboard.Classes);
        keyboard.Command.Execute(null);
        Assert.True(window.Emulator.KeyboardShown);

        // Fast Load is the Machine menu's setting.
        var settings = App.Settings;
        var store = App.Store;
        App.Store = null;
        try
        {
            var fastLoad = Button("Fast Load");
            Assert.Equal(App.Settings.FastLoad, fastLoad.Classes.Contains("selected"));
            fastLoad.Command!.Execute(null);
            Assert.Equal(!settings.FastLoad, App.Settings.FastLoad);
            Assert.Equal(App.Settings.FastLoad, fastLoad.Classes.Contains("selected"));
            Assert.Equal(App.Settings.FastLoad, window.Machine.FastLoad);
        }
        finally
        {
            App.Store = store;
            App.Apply(settings);
        }

        // Rewind needs a tape.
        var rewind = Button("Rewind Tape");
        Assert.False(rewind.IsEffectivelyEnabled);
        Assert.True(window.InsertTapeFile(_borderTime));
        Dispatcher.UIThread.RunJobs();
        Assert.True(rewind.IsEffectivelyEnabled);
        window.Close();
    }

    [AvaloniaFact]
    public void A_file_that_is_not_a_tape_leaves_the_deck_as_it_was_and_says_why()
    {
        var window = Open();
        Assert.True(window.InsertTapeFile(_borderTime));
        var notATape = Path.Combine(_folder.FullName, "notes.tap");
        File.WriteAllBytes(notATape, [5, 0, 1]);

        Assert.False(window.InsertTapeFile(notATape));

        Assert.Equal(
            "Tape: Cannot read notes.tap: The file is not a TZX file, and as a TAP file its block 1 runs past the end of the file",
            window.Emulator.MediaText);
        Assert.Equal("Border Time (2011-08-20)(Bobrowski, Jan)[!].tap", window.Machine.TapeName);
        window.Close();
    }

    [AvaloniaFact]
    public void A_fast_load_moves_the_media_strip_to_the_tapes_end()
    {
        var window = Open();
        window.InsertTapeFile(_borderTime);
        Assert.True(App.Commands.Run(CommandIds.MachineRun));
        WaitUntil(() => window.Machine.FrameCount > 100, "the boot");

        window.Machine.Type(LoadKeys());

        WaitUntil(() => window.Machine.TapeBlockIndex == 4, "the tape's end");
        Assert.Equal("Tape: Border Time (2011-08-20)(Bobrowski, Jan)[!].tap · at its end (4 blocks)", window.Emulator.MediaText);

        Assert.True(App.Commands.Run(CommandIds.RewindTape));
        Assert.Equal("Tape: Border Time (2011-08-20)(Bobrowski, Jan)[!].tap · block 1 of 4", window.Emulator.MediaText);
        Run(CommandIds.MachineStop);
        window.Close();
    }

    [AvaloniaFact]
    [Trait("Category", "Slow")]
    public void A_SAVE_writes_its_tzx_file_to_the_saved_files_folder()
    {
        var saved = MainWindow.SavedFilesFolder;
        MainWindow.SavedFilesFolder = _folder.FullName;
        try
        {
            var window = Open();
            Assert.True(App.Commands.Run(CommandIds.MachineRun));
            WaitUntil(() => window.Machine.FrameCount > 100, "the boot");

            // SAVE "abc", then a key for "Start tape, then press any key".
            window.Machine.Type(
            [
                Key(SpectrumKey.S), Key(SpectrumKey.SShift, SpectrumKey.P), Key(SpectrumKey.A), Key(SpectrumKey.B),
                Key(SpectrumKey.C), Key(SpectrumKey.SShift, SpectrumKey.P), Key(SpectrumKey.Enter),
                new Keystroke(40, 5, [(int)SpectrumKey.Enter]),
            ]);

            var file = Path.Combine(_folder.FullName, "abc.tzx");
            WaitUntil(() => File.Exists(file) && TapeFile.Read(File.ReadAllBytes(file)).Blocks.Count == 2, "the saved file", seconds: 40);
            Assert.Equal(file, window.LastSavedFile);
            var blocks = TapeFile.Read(File.ReadAllBytes(file)).Blocks;
            Assert.Equal((19, 0xff), (blocks[0].Data.Length, (int)blocks[1].Data[0]));
            Run(CommandIds.MachineStop);
            window.Close();
        }
        finally
        {
            MainWindow.SavedFilesFolder = saved;
        }
    }

    /* Each key after a gap of 5 frames, so the ROM sees a key pressed twice in a row as two */
    private static Keystroke Key(params SpectrumKey[] keys) => new(5, 5, [.. keys.Select(k => (int)k)]);

    /* LOAD "": J is LOAD in K mode; Symbol Shift and P is the quote */
    private static Keystroke[] LoadKeys() =>
        [Key(SpectrumKey.J), Key(SpectrumKey.SShift, SpectrumKey.P), Key(SpectrumKey.SShift, SpectrumKey.P), Key(SpectrumKey.Enter)];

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

    private static string RepositoryRoot()
    {
        for (var folder = new DirectoryInfo(AppContext.BaseDirectory); folder is not null; folder = folder.Parent)
        {
            if (File.Exists(Path.Combine(folder.FullName, "Klive.slnx")))
            {
                return folder.FullName;
            }
        }
        throw new InvalidOperationException("The repository's root is not above the test assembly.");
    }
}
