using Avalonia;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Input;
using Avalonia.Threading;
using Klive.Emulation.Machines.Zx8081;
using Klive.Emulation.Media;
using Klive.Emulation.Spectrum;
using Klive.Shell.Commands;
using Klive.Shell.Machines;
using Klive.Shell.Menus;
using Klive.Shell.Settings;
using Xunit;
using static Klive.Emulation.Spectrum.SpectrumKey;

namespace Klive.App.Tests;

/// <summary>The ZX80 and the ZX81 in the IDE (ZX80 and ZX81 plan, R1, U1-U3, K1, K2): the models, the program files and the keyboards.</summary>
public sealed class Zx8081Tests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("klive-zx81-");
    private readonly UserSettings _settings = App.Settings;
    private readonly SettingsStore? _store = App.Store;

    public Zx8081Tests() => App.Store = null;

    private static App App => (App)Application.Current!;

    public void Dispose()
    {
        App.Store = _store;
        App.Apply(_settings);
        _folder.Delete(recursive: true);
    }

    [AvaloniaFact]
    public void The_keyboard_and_the_picture_follow_the_model()
    {
        var window = Open("sp48/pal");
        Run(CommandIds.MachineModel("zx81/zx81-16k"));
        WaitUntil(() => window.Emulator.VirtualKeyboard is Zx81Keyboard, "the ZX81's keyboard");
        Assert.Same(window.Emulator.VirtualKeyboard, window.Emulator.Keyboard.Child);
        Assert.Equal("Sinclair ZX81", App.MachineName.Text);
        Assert.StartsWith("Sinclair ZX81 (16K) (", window.Emulator.MachineTypeItem.Text, StringComparison.Ordinal);
        Assert.False(App.Commands[CommandIds.SnowEffect].CanRun);
        Assert.False(App.Commands[CommandIds.InsertDisk(0)].CanRun);

        Run(CommandIds.MachineRun);
        WaitUntil(() =>
        {
            window.UpdateLayout();
            AvaloniaHeadlessPlatform.ForceRenderTimerTick();
            return window.Emulator.Picture.Bitmap is not null;
        }, "a picture");
        var machine = window.Machine.Machine;
        Assert.Equal(new PixelSize(machine.ScreenWidth, machine.ScreenHeight), window.Emulator.Picture.Bitmap!.PixelSize);

        // The ZX80's keyboard follows its ROM.
        Run(CommandIds.MachineModel("zx80/zx80-16k"));
        WaitUntil(() => window.Emulator.VirtualKeyboard is Zx80Keyboard, "the ZX80's keyboard");
        Run(CommandIds.MachineModel("zx80/zx80-8krom-16k"));
        WaitUntil(() => window.Emulator.VirtualKeyboard is Zx81Keyboard, "the ZX81's keyboard with its ROM");
        Run(CommandIds.MachineModel("sp48/pal"));
        WaitUntil(() => window.Emulator.VirtualKeyboard is ZxSpectrum48Keyboard, "the 48K's keyboard");
        window.Close();
    }

    [AvaloniaFact]
    public void Each_machine_takes_its_own_program_files_and_Load_and_Run_runs_one()
    {
        var window = Open("zx81/zx81-16k");
        Assert.True(App.Commands[CommandIds.SelectTapeFile].CanRun);
        Assert.False(App.Commands[CommandIds.LoadAndRunTape].CanRun);

        Assert.False(window.InsertTapeFile(Program("hi.o")));
        Assert.EndsWith("Cannot read hi.o: It is a ZX80 tape, which the machine does not play", window.Emulator.MediaText, StringComparison.Ordinal);
        Assert.True(window.InsertTapeFile(Program("minimal.p")));
        Assert.Equal("Tape: minimal.p", window.Emulator.MediaText);
        Assert.True(App.Commands[CommandIds.LoadAndRunTape].CanRun);

        Run(CommandIds.LoadAndRunTape);
        Assert.Equal(MachineState.Running, window.Machine.State);
        WaitUntil(() => window.Machine.TapeBlockIndex == 1, "the load");
        Assert.Equal("Tape: minimal.p · at its end", window.Emulator.MediaText);
        Run(CommandIds.MachineStop);

        // The Spectrum's deck is another one, and refuses the program.
        Run(CommandIds.MachineModel("sp48/pal"));
        WaitUntil(() => window.Machine.TapeSystem == TapeSystem.Spectrum, "the Spectrum's deck");
        Assert.StartsWith("Tape: none", window.Emulator.MediaText, StringComparison.Ordinal);
        Assert.False(App.Commands[CommandIds.LoadAndRunTape].CanRun);
        Assert.False(window.InsertTapeFile(Program("minimal.p")));
        Assert.Contains("It is a ZX81 tape", window.Emulator.MediaText, StringComparison.Ordinal);

        Run(CommandIds.MachineModel("zx81/zx81-1k"));
        WaitUntil(() => window.Machine.TapeName == "minimal.p", "the ZX81's tape again");
        window.Close();
    }

    [AvaloniaTheory]
    // 40 keys and 39 legends that SHIFT gives; the ZX81 has 25 functions and 20 graphics more.
    [InlineData("zx81/zx81-16k", 40 + 39 + 25 + 20)]
    [InlineData("zx80/zx80-16k", 40 + 39)]
    public void Every_legend_is_a_place_to_click(string model, int expected)
    {
        var window = Open(model);
        window.Width = 1600;
        window.Height = 1200;
        window.Documents.Open(window.Emulator.Document);
        Settle(window);
        var keyboard = window.Emulator.VirtualKeyboard;
        Assert.True(keyboard.Bounds.Width > 500, $"{keyboard.Bounds.Width} wide");

        var places = 0;
        foreach (var key in Enum.GetValues<SpectrumKey>())
        {
            foreach (var zone in Enum.GetValues<KeyZone>())
            {
                if (keyboard.PointOf(key, zone) is { } point)
                {
                    places++;
                    Assert.Equal((key, zone), keyboard.HitTest(point));
                }
            }
        }
        Assert.Equal(expected, places);
        window.Close();
    }

    [AvaloniaFact]
    public void The_ZX81s_legends_press_the_keys_and_type_the_modes()
    {
        var window = Open("zx81/zx81-16k");
        window.Width = 1600;
        window.Height = 1200;
        Run(CommandIds.MachineRun);
        WaitUntil(() => window.Machine.FrameCount > 2, "the first frames");
        Settle(window);
        var keyboard = window.Emulator.VirtualKeyboard;
        var machine = (Zx8081Machine)window.Machine.Machine;
        Point At(SpectrumKey key, KeyZone zone) => keyboard.TranslatePoint(keyboard.PointOf(key, zone)!.Value, window)!.Value;
        bool AllUp() => Enumerable.Range(0, 8).All(line => machine.GetKeyboardLine(line) == 0);
        void Click(Point at)
        {
            window.MouseDown(at, MouseButton.Left);
            window.MouseUp(at, MouseButton.Left);
            Settle(window);
        }

        // Clicks Q's legend, and checks the keys that the machine types by itself. The headless click runs the
        // dispatcher's jobs and a render: on a slow runner the typing can be over before it returns, so a thread
        // records the matrix meanwhile.
        void Types(KeyZone zone, ulong[] expected)
        {
            WaitUntil(() => !window.Machine.IsTyping && AllUp(), "the machine ready to type");
            // The click lands where the last frame drew the keyboard.
            window.UpdateLayout();
            window.CaptureRenderedFrame()?.Dispose();
            var seen = new List<ulong>();
            using var recording = new CancellationTokenSource();
            var recorder = new Thread(() =>
            {
                while (!recording.IsCancellationRequested)
                {
                    var matrix = Matrix([.. Enumerable.Range(0, 8).Select(line => (line, machine.GetKeyboardLine(line)))]);
                    if (seen.Count == 0 || seen[^1] != matrix)
                    {
                        seen.Add(matrix);
                    }
                    Thread.SpinWait(50);
                }
            })
            { IsBackground = true };
            recorder.Start();
            try
            {
                Click(At(Q, zone));
                WaitUntil(() => !window.Machine.IsTyping && AllUp(), "the end of the typing");
            }
            finally
            {
                recording.Cancel();
                recorder.Join();
            }
            // A read while the keys change can add a state between two, so the expected ones only come in order.
            var next = 0;
            foreach (var matrix in seen)
            {
                if (next < expected.Length && matrix == expected[next])
                {
                    next++;
                }
            }
            Assert.True(next == expected.Length, $"{zone}: {next} of {expected.Length} keystrokes in {string.Join(' ', seen.Select(m => $"{m:x16}"))}");
        }

        // The red legend holds SHIFT (line 0, bit 0) and the key (Q: line 2, bit 0).
        window.MouseDown(At(Q, KeyZone.Shifted), MouseButton.Left);
        Settle(window);
        WaitUntil(() => machine.GetKeyboardLine(0) == 0x01 && machine.GetKeyboardLine(2) == 0x01, "SHIFT and Q");
        window.MouseUp(At(Q, KeyZone.Shifted), MouseButton.Left);
        Settle(window);
        WaitUntil(AllUp, "the keys up");

        // The function types SHIFT and NEW LINE (line 6, bit 0), then the key alone.
        Types(KeyZone.Extended, [Matrix((0, 0x01), (6, 0x01)), Matrix((2, 0x01))]);

        // The graphic types SHIFT and 9 (line 4, bit 1) around SHIFT and the key.
        var graphics = Matrix((0, 0x01), (4, 0x02));
        Types(KeyZone.Graphics, [graphics, Matrix((0, 0x01), (2, 0x01)), graphics]);

        // SHIFT latches as on the Spectrum; the full stop does not.
        Click(At(SShift, KeyZone.Key));
        Assert.Empty(window.Emulator.Keys.Latched);
        Click(At(CShift, KeyZone.Key));
        Assert.Equal([CShift], window.Emulator.Keys.Latched);
        Run(CommandIds.MachineStop);
        window.Close();
    }

    /* The key matrix as one number, a byte for each line */
    private static ulong Matrix(params (int Line, byte Keys)[] lines) =>
        lines.Aggregate(0UL, (matrix, line) => matrix | ((ulong)line.Keys << (8 * line.Line)));

    private static string Program(string name) => Path.Combine(AppContext.BaseDirectory, "Zx8081", "Programs", name);

    private static MainWindow Open(string model)
    {
        App.Apply(new UserSettings { MachineModel = model });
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
        while (!condition() && DateTime.UtcNow - started < TimeSpan.FromSeconds(30))
        {
            Thread.Sleep(2);
            Dispatcher.UIThread.RunJobs();
        }
        Assert.True(condition(), what);
    }
}
