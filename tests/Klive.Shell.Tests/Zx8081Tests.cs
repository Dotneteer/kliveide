using Avalonia.Input;
using Klive.Emulation.Machines.Zx8081;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Media;
using Klive.Emulation.Spectrum;
using Klive.Shell.Machines;
using Xunit;
using static Klive.Emulation.Spectrum.SpectrumKey;

namespace Klive.Shell.Tests;

/// <summary>The ZX80 and the ZX81 under the machine controller (ZX80 and ZX81 plan, R1, U1, U2, K1, T3), with real machines and ROMs.</summary>
public class Zx8081Tests
{
    [Fact]
    public void Each_model_makes_its_machine_new_or_from_another()
    {
        foreach (var model in MachineModels.Zx81Models.Concat(MachineModels.Zx80Models))
        {
            var made = Assert.IsType<Zx8081Machine>(model.CreateMachine());
            Assert.Equal(model.MachineId, MachineModels.MachineIdOf(made));
            Assert.Same(model, MachineModels.ModelOf(made));
            Assert.False(model.HasUlaOptions);

            var other = (Zx8081Machine)(made.Model.IsZx81 ? MachineModels.Zx81Models : MachineModels.Zx80Models)[1].CreateMachine();
            model.Select(other);
            Assert.Equal(made.Model, other.Model);
        }
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void Load_and_Run_runs_a_ZX81_program(bool fastLoad)
    {
        var (controller, machine) = Create(Zx8081Model.Zx81());
        controller.FastLoad = fastLoad;
        Insert(controller, "minimal.p");

        controller.LoadAndRunTape();

        Assert.Equal(MachineState.Running, controller.State);
        RunUntil(controller, () => machine.TapeMotor || controller.TapeBlockIndex > 0, 500);
        // RUN waits for the load, but does not keep the user from the keys.
        RunUntil(controller, () => !controller.IsTyping, 100);
        RunUntil(controller, () => controller.TapeBlockIndex == 1, 5000);
        // R goes down (line 2, bit 3), then NEW LINE (line 6, bit 0).
        RunUntil(controller, () => machine.GetKeyboardLine(2) == 0x08, 200);
        RunUntil(controller, () => machine.GetKeyboardLine(6) == 0x01, 50);
        RunUntil(controller, () => machine.GetKeyboardLine(6) == 0, 50);
    }

    [Fact]
    public void Load_and_Run_runs_a_ZX80_program()
    {
        var (controller, machine) = Create(Zx8081Model.Zx80());
        Insert(controller, "hi.o");

        controller.LoadAndRunTape();

        // HI is the first line of the picture, which the program's end leaves on the screen.
        RunUntil(controller, () => controller.TapeBlockIndex == 1, 500);
        RunUntil(controller, () => DisplayStartsWith(machine, 0x2d, 0x2e), 300);
    }

    [Fact]
    public void A_program_that_runs_itself_gets_no_RUN()
    {
        var (controller, machine) = Create(Zx8081Model.Zx81());
        Insert(controller, "dezog-sample.p");

        controller.LoadAndRunTape();

        RunUntil(controller, () => controller.TapeBlockIndex == 1 && !controller.IsTyping, 700);
        RunUntil(controller, () => !machine.TapeMotor, 50);
        for (var i = 0; i < 300; i++)
        {
            controller.RunIteration();
            Assert.Equal(0, machine.GetKeyboardLine(2));
        }
    }

    [Fact]
    public void Load_and_Run_needs_a_ZX80_or_a_ZX81_and_a_program()
    {
        var (controller, _) = Create(Zx8081Model.Zx81());
        Assert.True(controller.CanLoadAndRunTape);
        controller.LoadAndRunTape();
        Assert.Equal(MachineState.Stopped, controller.State);

        controller.SwitchMachine(new ZxSpectrum48Machine());
        Assert.False(controller.CanLoadAndRunTape);
        controller.InsertTape("game.tap", [new() { Data = [0, 1] }]);
        controller.LoadAndRunTape();
        Assert.Equal(MachineState.Stopped, controller.State);
    }

    [Fact]
    public void Each_system_keeps_its_own_tape()
    {
        var (controller, zx81) = Create(Zx8081Model.Zx81());
        Insert(controller, "minimal.p");
        controller.RunIteration();
        Assert.Single(zx81.TapeBlocks);

        var spectrum = new ZxSpectrum48Machine();
        controller.SwitchMachine(spectrum);
        controller.RunIteration();
        Assert.Equal((TapeSystem.Spectrum, null, 0), (controller.TapeSystem, controller.TapeName, controller.TapeBlockCount));
        Assert.Empty(spectrum.TapeBlocks);
        controller.InsertTape("game.tap", [new() { Data = [0, 1] }, new() { Data = [0xff, 2] }]);

        var zx80 = new Zx8081Machine(Zx8081Model.Zx80());
        controller.SwitchMachine(zx80);
        controller.RunIteration();
        Assert.Equal((TapeSystem.Zx80, null), (controller.TapeSystem, controller.TapeName));
        Assert.Empty(zx80.TapeBlocks);
        Insert(controller, "hi.o");

        // The ZX80 with the ZX81's ROM plays the ZX81's tapes, and its own again with its own ROM.
        Select(controller, "zx80/zx80-8krom-16k");
        Assert.Equal((TapeSystem.Zx81, "minimal.p"), (controller.TapeSystem, controller.TapeName));
        Assert.Same(zx81.TapeBlocks[0], Assert.Single(zx80.TapeBlocks));
        controller.EjectTape();
        controller.RunIteration();
        Assert.Empty(zx80.TapeBlocks);
        Select(controller, "zx80/zx80-16k");
        Assert.Equal((TapeSystem.Zx80, "hi.o"), (controller.TapeSystem, controller.TapeName));
        Assert.Single(zx80.TapeBlocks);

        controller.SwitchMachine(new ZxSpectrum48Machine());
        controller.RunIteration();
        Assert.Equal(("game.tap", 2), (controller.TapeName, controller.TapeBlockCount));
    }

    [Fact]
    public void The_mapping_has_the_ZX81s_keys_and_the_ROMs_EDIT()
    {
        foreach (var mapping in new[] { Zx8081KeyMapping.Zx81, Zx8081KeyMapping.Zx80 })
        {
            var single = mapping.Values.Where(k => k.Length == 1).Select(k => k[0]).ToHashSet();
            Assert.Equal(Enum.GetValues<SpectrumKey>().ToHashSet(), single);
            Assert.Equal([SShift], mapping[PhysicalKey.Period]);
            Assert.Equal([CShift, SShift], mapping[PhysicalKey.Comma]);
            Assert.Equal([CShift], mapping[PhysicalKey.ShiftRight]);
            Assert.Equal([CShift, N0], mapping[PhysicalKey.Backspace]);
            Assert.Equal([CShift, Space], mapping[PhysicalKey.Escape]);
            Assert.Equal([CShift, N5], mapping[PhysicalKey.ArrowLeft]);
            Assert.False(mapping.ContainsKey(PhysicalKey.AltRight));
            // 10 digits twice, 26 letters, two each of NEW LINE, SHIFT, the full stop and EDIT, SPACE, the comma,
            // RUBOUT, BREAK and four arrows.
            Assert.Equal(20 + 26 + 8 + 1 + 3 + 4, mapping.Count);
        }
        Assert.Equal([CShift, N1], Zx8081KeyMapping.Zx81[PhysicalKey.F1]);
        Assert.Equal([CShift, Enter], Zx8081KeyMapping.Zx80[PhysicalKey.Backquote]);
    }

    [Fact]
    public void The_full_stop_is_no_shift_and_another_layout_lets_the_keys_go()
    {
        var (controller, machine) = Create(Zx8081Model.Zx81());
        var keys = new MachineKeys(controller);
        keys.UseLayout(Zx8081KeyMapping.Zx81, hasSymbolShift: false);
        controller.Start(debug: false);
        controller.RunIteration();

        keys.Click([SShift]);
        controller.RunIteration();
        Assert.Equal(0x02, machine.GetKeyboardLine(7));
        keys.EndClick();
        controller.RunIteration();
        Assert.Equal(0, machine.GetKeyboardLine(7));
        Assert.Empty(keys.Latched);

        keys.KeyDown(PhysicalKey.Period, KeyModifiers.None);
        keys.UseLayout(SpectrumKeyMapping.Default, hasSymbolShift: true);
        controller.RunIteration();
        Assert.Equal(0, machine.GetKeyboardLine(7));
    }

    [Fact]
    public void A_ZX81s_SAVE_comes_back_as_its_program_file()
    {
        var (controller, machine) = Create(Zx8081Model.Zx81());
        TapeSavedEventArgs? saved = null;
        controller.TapeSaved += (_, e) => saved = e;
        controller.Start(debug: false);
        for (var i = 0; i < 300; i++)
        {
            controller.RunIteration();
        }

        // SAVE "A": S is SAVE.
        controller.Type([
            Stroke(S), Stroke(P, CShift), Stroke(A), Stroke(P, CShift), Stroke(Enter),
        ]);
        RunUntil(controller, () => saved is not null, 1500);

        Assert.Equal("a.p", saved!.Name, ignoreCase: true);
        Assert.Equal(TapeSystem.Zx81, ZxProgramFile.Read(saved.Contents.Span.ToArray(), saved.Name).System);

        static Keystroke Stroke(params SpectrumKey[] keys) => new(8, 4, [.. keys.Select(k => (int)k)]);
    }

    private static void Select(MachineController controller, string modelId)
    {
        controller.Configure(MachineModels.Find(modelId)!.Select, newMachine: true);
        controller.RunIteration();
    }

    private static void Insert(MachineController controller, string program)
    {
        var path = Path.Combine(AppContext.BaseDirectory, "Zx8081", "Programs", program);
        controller.InsertTape(program, ZxProgramFile.Read(File.ReadAllBytes(path), program).ToTape());
    }

    /* The display file, after its first NEWLINE */
    private static bool DisplayStartsWith(Zx8081Machine machine, params int[] characters)
    {
        var address = machine.ReadMemory(0x400c) | (machine.ReadMemory(0x400d) << 8);
        return characters.Select((c, i) => machine.ReadMemory(address + 1 + i) == c).All(same => same);
    }

    private static void RunUntil(MachineController controller, Func<bool> condition, int maxFrames)
    {
        for (var i = 0; !condition(); i++)
        {
            Assert.True(i < maxFrames, $"It did not happen in {maxFrames} frames");
            controller.RunIteration();
        }
    }

    private static (MachineController Controller, Zx8081Machine Machine) Create(Zx8081Model model)
    {
        var machine = new Zx8081Machine(model);
        return (new MachineController(machine, action => action(), new Clock(), startThread: false), machine);
    }

    /* A clock that is always at the next frame's time */
    private sealed class Clock : IFrameClock
    {
        public long Frequency => 1_000_000_000;

        public long Now { get; private set; }

        public void WaitUntil(long deadline, WaitHandle wake) => Now = Math.Max(Now, deadline);
    }
}
