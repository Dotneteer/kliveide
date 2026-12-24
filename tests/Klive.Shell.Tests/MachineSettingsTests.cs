using Klive.Emulation.Machines.Timex;
using Klive.Emulation.Machines.ZxSpectrum128;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Machines.ZxSpectrumP3;
using Klive.Emulation.Media;
using Klive.Shell.Audio;
using Klive.Shell.Machines;
using Klive.Shell.Settings;
using Xunit;

namespace Klive.Shell.Tests;

/// <summary>
/// The Machine menu's settings reach the machine (ZX Spectrum 48K plan, U1, U2; ZX Spectrum 128K
/// plan, R1, R2, U1, Q4): a 48K model by a hard reset, the 128K by another machine.
/// </summary>
public class MachineSettingsTests
{
    [Fact]
    public void The_models_have_the_current_Klive_IDEs_ids_and_names_in_the_menus_order()
    {
        Assert.Equal(
            ["sp48/pal", "sp48/ntsc", "sp48/pal-16k", "sp128/sp128", "sp128/pentagon", "scorpion/zs256", "timex/tc2048", "timex/tc2068", "timex/ts2068", "spp3e/nofdd", "spp3e/fdd1", "spp3e/fdd2",
                "spp3e/plus2a", "spp3e/plus2a-es", "spp3e/plus3-fdd1", "spp3e/plus3-fdd2", "spp3e/plus3-v40-fdd1",
                "spp3e/plus3-v40-fdd2", "spp3e/plus3-es-fdd1", "spp3e/plus3-es-fdd2",
                "zx81/zx81-16k", "zx81/zx81-1k", "zx81/zx81-64k", "zx81/zx81-16k-us", "zx81/zx81-1k-us",
                "zx80/zx80-16k", "zx80/zx80-1k", "zx80/zx80-8krom-16k"],
            MachineModels.All.Select(m => m.Id));
        Assert.Equal(
            ["ZX Spectrum 48K", "ZX Spectrum 48K (NTSC)", "ZX Spectrum 16K", "ZX Spectrum 128K", "Pentagon 128", "Scorpion ZS-256", "Timex Computer 2048",
                "Timex Computer 2068", "Timex Sinclair 2068", "ZX Spectrum +2E",
                "ZX Spectrum +3E (1 FDD)", "ZX Spectrum +3E (2 FDDs)", "ZX Spectrum +2A", "ZX Spectrum +2A (Spanish)",
                "ZX Spectrum +3 (1 FDD)", "ZX Spectrum +3 (2 FDDs)", "ZX Spectrum +3 v4.0 (1 FDD)",
                "ZX Spectrum +3 v4.0 (2 FDDs)", "ZX Spectrum +3 (Spanish, 1 FDD)", "ZX Spectrum +3 (Spanish, 2 FDDs)",
                "Sinclair ZX81 (16K)", "Sinclair ZX81 (1K)", "Sinclair ZX81 (64K)", "Timex Sinclair 1000 / ZX81 US (16K, NTSC)", "ZX81 US (1K, NTSC)",
                "Sinclair ZX80 (16K)", "Sinclair ZX80 (1K)", "Sinclair ZX80 with the 8K ROM (16K)"],
            MachineModels.All.Select(m => m.Name));
        Assert.Equal(
            ["ZX Spectrum 48K", "ZX Spectrum 48K", "ZX Spectrum 48K", "ZX Spectrum 128K", "ZX Spectrum 128K", "Scorpion ZS-256",
                .. Enumerable.Repeat("Timex TC2048/TC2068/TS2068", 3),
                .. Enumerable.Repeat("ZX Spectrum +2A/+3/+2E/+3E", 11),
                .. Enumerable.Repeat("Sinclair ZX81", 5), .. Enumerable.Repeat("Sinclair ZX80", 3)],
            MachineModels.All.Select(m => m.MachineName));
        Assert.Same(MachineModels.Sp48Pal, MachineModels.Of("zx81"));
        Assert.Same(MachineModels.Sp48Ntsc, MachineModels.ModelOf(new ZxSpectrum48Machine(ZxSpectrum48Model.Ntsc48)));
        Assert.Same(MachineModels.Sp128Model, MachineModels.ModelOf(new ZxSpectrum128Machine()));
        Assert.Same(MachineModels.ScorpionZs256, MachineModels.ModelOf(new ZxSpectrum128Machine(ZxSpectrum128Model.ScorpionZs256)));
        Assert.Same(MachineModels.TimexModels[2], MachineModels.ModelOf(new TimexMachine(TimexModel.Ts2068)));
        Assert.Same(MachineModels.Pentagon128, MachineModels.ModelOf(new ZxSpectrum128Machine(ZxSpectrum128Model.Pentagon128)));
    }

    [Fact]
    public void The_first_time_every_setting_reaches_the_stopped_machine_which_stays_stopped()
    {
        var (controller, machine) = Create();
        var settings = new UserSettings
        {
            MachineModel = MachineModels.Sp48Ntsc.Id,
            ClockMultiplier = 4,
            SoundLevel = SoundLevels.Low,
            FastLoad = false,
            SnowEffect = false,
            LateUlaTiming = true,
        };

        MachineSettings.Apply(controller, null, settings);
        controller.RunIteration();

        Assert.Equal(MachineState.Stopped, controller.State);
        Assert.Equal(ZxSpectrum48Model.Ntsc48, machine.Model);
        Assert.Equal(4, machine.TargetClockMultiplier);
        Assert.False(machine.FastLoad);
        Assert.False(machine.SnowEffect);
        Assert.True(machine.LateTiming);
        Assert.Equal(SoundLevels.Low, controller.SoundLevel, 6);
        // The controller reads the model's clock and frame again.
        Assert.Equal((machine.BaseClockFrequency, machine.TactsInFrame), (controller.BaseClockFrequency, controller.TactsInFrame));
        Assert.Equal(59_136, controller.TactsInFrame);
        Assert.Equal(4L * machine.BaseClockFrequency, controller.ClockFrequency);
    }

    [Fact]
    public void Another_model_stops_a_running_machine_which_waits_to_start_and_the_other_settings_do_not()
    {
        var (controller, machine) = Create();
        var settings = new UserSettings();
        MachineSettings.Apply(controller, null, settings);
        controller.Start(debug: false);
        RunFrames(controller, 3);

        var faster = settings with { ClockMultiplier = 2, LateUlaTiming = true };
        MachineSettings.Apply(controller, settings, faster);
        RunFrames(controller, 1);
        Assert.Equal(4, controller.FrameCount);
        Assert.Equal(2, machine.ClockMultiplier);
        Assert.True(machine.LateTiming);

        Assert.True(controller.HasStarted);
        MachineSettings.Apply(controller, faster, faster with { MachineModel = MachineModels.Sp48Pal16K.Id });
        Assert.False(controller.RunIteration());

        // As the current Klive IDE makes a new machine: it waits for Run, with no picture.
        Assert.Equal(MachineState.Stopped, controller.State);
        Assert.False(controller.HasStarted);
        Assert.False(controller.Frames.Read(_ => { }));
        Assert.Equal(ZxSpectrum48Model.Pal16, machine.Model);
        controller.Start(debug: false);
        RunFrames(controller, 1);
        Assert.Equal(1, controller.FrameCount);
        // The 16K has no RAM above $8000.
        Assert.Equal(0xff, machine.ReadMemory(0x9000));
    }

    [Fact]
    public void Settings_the_machine_has_already_are_not_sent_again()
    {
        var (controller, _) = Create();
        var settings = new UserSettings();
        MachineSettings.Apply(controller, null, settings);
        controller.RunIteration();
        var configured = 0;
        controller.Configured += (_, _) => configured++;

        MachineSettings.Apply(controller, settings, settings with { });
        controller.RunIteration();

        Assert.Equal(0, configured);
    }

    [Fact]
    public void The_128K_replaces_a_running_48K_which_waits_to_start_with_the_128Ks_frame_and_the_settings()
    {
        var (controller, first) = Create();
        var settings = new UserSettings { ClockMultiplier = 2, FastLoad = false, SnowEffect = false, LateUlaTiming = true };
        MachineSettings.Apply(controller, null, settings);
        controller.Start(debug: false);
        RunFrames(controller, 3);
        var configured = 0;
        controller.Configured += (_, _) => configured++;

        var sp128 = settings with { MachineModel = MachineModels.Sp128Model.Id };
        MachineSettings.Apply(controller, settings, sp128);
        Assert.False(controller.RunIteration());

        var machine = Assert.IsType<ZxSpectrum128Machine>(controller.Machine);
        Assert.NotSame(first, machine);
        Assert.Equal(MachineState.Stopped, controller.State);
        Assert.False(controller.HasStarted);
        Assert.False(controller.Frames.Read(_ => { }));
        Assert.True(configured > 0);
        Assert.Equal((3_546_900, 70_908), (controller.BaseClockFrequency, controller.TactsInFrame));
        Assert.Equal((machine.ScreenWidth, machine.ScreenHeight), (controller.ScreenWidth, controller.ScreenHeight));
        Assert.Equal(2, machine.TargetClockMultiplier);
        Assert.False(machine.FastLoad);
        Assert.False(machine.SnowEffect);
        Assert.True(machine.LateTiming);

        // Run powers it on with a hard reset, which the 128K's sets the multiplier back after (R1).
        controller.Start(debug: false);
        RunFrames(controller, 2);
        Assert.Equal(2, machine.TargetClockMultiplier);
        Assert.Equal(2, machine.ClockMultiplier);
        Assert.Equal(2, controller.FrameCount);

        // And back: a 48K model is another machine again.
        MachineSettings.Apply(controller, sp128, sp128 with { MachineModel = MachineModels.Sp48Ntsc.Id });
        controller.RunIteration();
        var back = Assert.IsType<ZxSpectrum48Machine>(controller.Machine);
        Assert.Equal(ZxSpectrum48Model.Ntsc48, back.Model);
        Assert.Equal(59_136, controller.TactsInFrame);
        Assert.Equal(MachineState.Stopped, controller.State);
    }

    [Fact]
    public void A_48K_model_of_the_running_48K_is_a_hard_reset_of_the_same_machine()
    {
        var (controller, machine) = Create();
        var settings = new UserSettings();
        MachineSettings.Apply(controller, null, settings);

        MachineSettings.Apply(controller, settings, settings with { MachineModel = MachineModels.Sp48Pal16K.Id });
        controller.RunIteration();

        Assert.Same(machine, controller.Machine);
        Assert.Equal(ZxSpectrum48Model.Pal16, machine.Model);
    }

    /* ZX Spectrum clones plan, N1, U1 */
    [Fact]
    public void The_Pentagon_is_a_hard_reset_of_the_running_128K_with_its_own_frame_and_no_ULA_options()
    {
        var (controller, _) = Create();
        var settings = new UserSettings { ClockMultiplier = 2, MachineModel = MachineModels.Sp128Model.Id };
        MachineSettings.Apply(controller, null, settings);
        controller.RunIteration();
        var machine = Assert.IsType<ZxSpectrum128Machine>(controller.Machine);
        TapeDataBlock[] tape = [new() { Data = [0x00, 0x03, 0x41, 0x42] }];
        controller.InsertTape("test.tap", tape);
        controller.RunIteration();

        var pentagon = settings with { MachineModel = MachineModels.Pentagon128.Id };
        MachineSettings.Apply(controller, settings, pentagon);
        controller.RunIteration();

        Assert.Same(machine, controller.Machine);
        Assert.Equal(ZxSpectrum128Model.Pentagon128, machine.Model);
        Assert.Equal((3_500_000, 71_680), (controller.BaseClockFrequency, controller.TactsInFrame));
        Assert.Equal(2, machine.TargetClockMultiplier);
        Assert.Same(tape, machine.TapeBlocks);
        Assert.False(MachineModels.Pentagon128.HasUlaOptions);
        Assert.True(MachineModels.Sp128Model.HasUlaOptions);

        // Run's hard reset keeps the model, and the 128K comes back whole.
        controller.Start(debug: false);
        RunFrames(controller, 2);
        Assert.Equal(ZxSpectrum128Model.Pentagon128, machine.Model);
        MachineSettings.Apply(controller, pentagon, settings);
        controller.RunIteration();
        Assert.Equal((3_546_900, 70_908), (controller.BaseClockFrequency, controller.TactsInFrame));
    }

    /* ZX Spectrum clones plan, R1 */
    [Fact]
    public void A_TR_DOS_ROM_gives_the_Pentagon_its_drives_and_another_one_starts_it_anew()
    {
        var (controller, _) = Create();
        var rom = new UserRoms { Trdos = new RomFile(new byte[RomFile.TrdosSize], null) };
        var settings = new UserSettings { MachineModel = MachineModels.Pentagon128.Id, TrdosRomFile = "/trdos.rom" };
        MachineSettings.Apply(controller, null, settings, rom);
        controller.RunIteration();
        Assert.Equal(2, controller.DriveCount);
        controller.Start(debug: false);
        RunFrames(controller, 1);

        var without = settings with { TrdosRomFile = null };
        MachineSettings.Apply(controller, settings, without);
        controller.RunIteration();
        Assert.Equal((0, MachineState.Stopped), (controller.DriveCount, controller.State));

        // The running 128K takes it without a reset, and has it as it becomes a Pentagon.
        var sp128 = without with { MachineModel = MachineModels.Sp128Model.Id };
        MachineSettings.Apply(controller, without, sp128);
        controller.Start(debug: false);
        RunFrames(controller, 1);
        MachineSettings.Apply(controller, sp128, sp128 with { TrdosRomFile = "/trdos.rom" }, rom);
        RunFrames(controller, 1);
        Assert.Equal((0, MachineState.Running), (controller.DriveCount, controller.State));
        MachineSettings.Apply(controller, sp128 with { TrdosRomFile = "/trdos.rom" }, settings, rom);
        controller.RunIteration();
        Assert.Equal(2, controller.DriveCount);
        Assert.True(MachineModels.Pentagon128.UsesTrdosRom && !MachineModels.Sp128Model.UsesTrdosRom);
    }

    /* ZX Spectrum clones plan, N2, R1 */
    [Fact]
    public void The_Scorpion_is_a_machine_of_its_own_with_the_128Ks_ROMs_or_the_users()
    {
        var (controller, _) = Create();
        var sp128 = new UserSettings { MachineModel = MachineModels.Sp128Model.Id };
        MachineSettings.Apply(controller, null, sp128);
        controller.RunIteration();
        var first = controller.Machine;

        var settings = sp128 with { MachineModel = MachineModels.ScorpionZs256.Id };
        MachineSettings.Apply(controller, sp128, settings);
        controller.RunIteration();
        var machine = Assert.IsType<ZxSpectrum128Machine>(controller.Machine);
        Assert.NotSame(first, machine);
        Assert.Equal((ZxSpectrum128Model.ScorpionZs256, false), (machine.Model, machine.UsesScorpionRom));
        Assert.Equal((3_500_000, 69_888, 0), (controller.BaseClockFrequency, controller.TactsInFrame, controller.DriveCount));
        Assert.False(MachineModels.ScorpionZs256.HasUlaOptions);

        // Its own ROM starts it anew, with the drives that ROM's TR-DOS runs.
        controller.Start(debug: false);
        RunFrames(controller, 1);
        var own = settings with { ScorpionRomFile = "/scorpion.rom" };
        var rom = new UserRoms { Scorpion = new RomFile(new byte[RomFile.ScorpionSize], null) };
        MachineSettings.Apply(controller, settings, own, rom);
        controller.RunIteration();
        Assert.Equal((2, MachineState.Stopped, true), (controller.DriveCount, controller.State, machine.UsesScorpionRom));

        // It has TR-DOS already, so the TR-DOS ROM changes nothing for it, until its own ROM goes.
        controller.Start(debug: false);
        RunFrames(controller, 1);
        var both = own with { TrdosRomFile = "/trdos.rom" };
        var trdos = new UserRoms { Trdos = new RomFile(new byte[RomFile.TrdosSize], null) };
        var roms = trdos with { Scorpion = rom.Scorpion };
        MachineSettings.Apply(controller, own, both, roms);
        RunFrames(controller, 1);
        Assert.Equal(MachineState.Running, controller.State);
        MachineSettings.Apply(controller, both, both with { ScorpionRomFile = null }, trdos);
        controller.RunIteration();
        Assert.Equal((2, MachineState.Stopped, false), (controller.DriveCount, controller.State, machine.UsesScorpionRom));

        // Chosen with the ROMs named already, it is made with them.
        MachineSettings.Apply(controller, both, both with { MachineModel = MachineModels.Pentagon128.Id }, roms);
        controller.RunIteration();
        Assert.NotSame(machine, controller.Machine);
        MachineSettings.Apply(controller, both with { MachineModel = MachineModels.Pentagon128.Id }, both, roms);
        controller.RunIteration();
        Assert.True(Assert.IsType<ZxSpectrum128Machine>(controller.Machine).UsesScorpionRom);
    }

    /* ZX Spectrum clones plan, N3, R1, U4 */
    [Fact]
    public void The_Timex_models_are_one_machine_with_a_ROM_each_or_the_48Ks()
    {
        var (controller, spectrum) = Create();
        var sinclair = spectrum.ReadMemory(0x1000);
        var other = (byte)~sinclair;
        var roms = new UserRoms { Tc2048 = Filled(RomFile.Tc2048Size, other), Ts2068 = Filled(RomFile.Timex2068Size, 0x5a) };
        var settings = new UserSettings { ClockMultiplier = 2, LateUlaTiming = true, Tc2048RomFile = "/tc2048.rom", Ts2068RomFile = "/ts2068.rom" };
        MachineSettings.Apply(controller, null, settings, roms);
        var tc2048 = settings with { MachineModel = "timex/tc2048" };
        MachineSettings.Apply(controller, settings, tc2048, roms);
        controller.RunIteration();

        var machine = Assert.IsType<TimexMachine>(controller.Machine);
        Assert.Equal((TimexModel.Tc2048, other), (machine.Model, machine.ReadMemory(0x1000)));
        Assert.Equal((704, 288, 0.5), (controller.ScreenWidth, controller.ScreenHeight, controller.PixelAspectRatio));
        Assert.Equal((352, 288), (controller.PictureSize.Width, controller.PictureSize.Height));
        Assert.Equal(2, machine.TargetClockMultiplier);
        Assert.False(machine.LateTiming || MachineModels.TimexModels[0].HasUlaOptions);

        // The TC2068 has no ROM named: the 48K's comes back in the TC2048's place.
        var tc2068 = settings with { MachineModel = "timex/tc2068" };
        MachineSettings.Apply(controller, tc2048, tc2068, roms);
        controller.RunIteration();
        Assert.Same(machine, controller.Machine);
        Assert.Equal((TimexModel.Tc2068, sinclair), (machine.Model, machine.ReadMemory(0x1000)));

        var ts2068 = settings with { MachineModel = "timex/ts2068" };
        MachineSettings.Apply(controller, tc2068, ts2068, roms);
        controller.RunIteration();
        Assert.Equal((58_688, 0x5a), (controller.TactsInFrame, machine.ReadMemory(0x1000)));

        // Only its own ROM starts it anew.
        controller.Start(debug: false);
        RunFrames(controller, 1);
        var others = ts2068 with { Tc2048RomFile = null, TrdosRomFile = "/trdos.rom" };
        MachineSettings.Apply(controller, ts2068, others, roms);
        RunFrames(controller, 1);
        Assert.Equal(MachineState.Running, controller.State);
        MachineSettings.Apply(controller, others, others with { Ts2068RomFile = null });
        controller.RunIteration();
        Assert.Equal((MachineState.Stopped, sinclair), (controller.State, machine.ReadMemory(0x1000)));

        static RomFile Filled(int size, byte value) => new([.. Enumerable.Repeat(value, size)], null);
    }

    [Fact]
    public void The_media_strip_says_which_ROM_a_Timex_misses()
    {
        var roms = new UserRoms { Ts2068 = new RomFile(null, "gone") };
        Assert.Equal(("It runs the 48K's ROM: a TC2048 ROM, named in Settings, takes its place.", false), roms.NoteOf(MachineModels.TimexModels[0]));
        Assert.Equal(
            ("It runs the 48K's ROM, which starts no cartridges: a TC2068 ROM, named in Settings, does.", false),
            roms.NoteOf(MachineModels.TimexModels[1]));
        Assert.Equal(("Cannot use the TS2068 ROM: gone", true), roms.NoteOf(MachineModels.TimexModels[2]));
        roms = roms with { Ts2068 = new RomFile(new byte[RomFile.Timex2068Size], null) };
        Assert.Equal((null, false), roms.NoteOf(MachineModels.TimexModels[2]));
        Assert.Equal((null, false), roms.NoteOf(MachineModels.Sp48Pal));
    }

    [Fact]
    public void A_ROM_file_is_read_or_says_why_not()
    {
        var path = Path.GetTempFileName();
        try
        {
            File.WriteAllBytes(path, new byte[0x2000]);
            Assert.Equal(new RomFile(null, null), RomFile.Read(null, RomFile.TrdosSize));
            Assert.Equal($"{Path.GetFileName(path)} has 8,192 bytes, not 16,384.", RomFile.Read(path, RomFile.TrdosSize).Error);
            Assert.NotNull(RomFile.Read(path + ".none", RomFile.TrdosSize).Error);
            var rom = RomFile.Read(path, 0x2000);
            Assert.Equal((0x2000, null), (rom.Contents?.Length, rom.Error));
        }
        finally
        {
            File.Delete(path);
        }
    }

    [Fact]
    public void The_settings_start_on_the_128K_when_the_file_says_so()
    {
        var (controller, _) = Create();

        MachineSettings.Apply(controller, null, new UserSettings { MachineModel = MachineModels.Sp128Model.Id });
        controller.RunIteration();

        Assert.IsType<ZxSpectrum128Machine>(controller.Machine);
        Assert.Equal(70_908, controller.TactsInFrame);
    }

    [Fact]
    public void The_tape_goes_into_the_new_machine_and_back_in_after_the_128Ks_reset()
    {
        var (controller, _) = Create();
        var settings = new UserSettings();
        MachineSettings.Apply(controller, null, settings);
        TapeDataBlock[] tape = [new() { Data = [0x00, 0x03, 0x41, 0x42] }];
        controller.InsertTape("test.tap", tape);
        controller.RunIteration();

        MachineSettings.Apply(controller, settings, settings with { MachineModel = MachineModels.Sp128Model.Id });
        controller.RunIteration();
        var deck = Assert.IsAssignableFrom<ITapeDeck>(controller.Machine);
        Assert.Same(tape, deck.TapeBlocks);
        Assert.Equal("test.tap", controller.TapeName);

        // The 128K's reset takes the tape out (T1a); the controller puts it back.
        controller.Start(debug: false);
        RunFrames(controller, 1);
        Assert.Same(tape, deck.TapeBlocks);

        controller.EjectTape();
        controller.Restart();
        RunFrames(controller, 1);
        Assert.Empty(deck.TapeBlocks);
    }

    /* ZX Spectrum +2A/+3 plan, Q6: the table of the current Klive IDE's P3_MODELS */
    [Theory]
    [InlineData("nofdd", ZxSpectrumP3RomSet.Plus3E, 0)]
    [InlineData("fdd1", ZxSpectrumP3RomSet.Plus3E, 1)]
    [InlineData("fdd2", ZxSpectrumP3RomSet.Plus3E, 2)]
    [InlineData("plus2a", ZxSpectrumP3RomSet.Amstrad41, 0)]
    [InlineData("plus2a-es", ZxSpectrumP3RomSet.Amstrad41Spanish, 0)]
    [InlineData("plus3-fdd1", ZxSpectrumP3RomSet.Amstrad41, 1)]
    [InlineData("plus3-fdd2", ZxSpectrumP3RomSet.Amstrad41, 2)]
    [InlineData("plus3-v40-fdd1", ZxSpectrumP3RomSet.Amstrad40, 1)]
    [InlineData("plus3-v40-fdd2", ZxSpectrumP3RomSet.Amstrad40, 2)]
    [InlineData("plus3-es-fdd1", ZxSpectrumP3RomSet.Amstrad41Spanish, 1)]
    [InlineData("plus3-es-fdd2", ZxSpectrumP3RomSet.Amstrad41Spanish, 2)]
    public void Each_P3_model_has_its_ROMs_and_drives_made_new_or_from_another(string modelId, ZxSpectrumP3RomSet romSet, int drives)
    {
        var model = MachineModels.Find($"spp3e/{modelId}");
        Assert.NotNull(model);
        Assert.False(model.HasUlaOptions);

        var made = Assert.IsType<ZxSpectrumP3Machine>(model.CreateMachine());
        Assert.Equal(new ZxSpectrumP3Model(romSet, drives), made.Model);
        Assert.Same(model, MachineModels.ModelOf(made));

        var other = new ZxSpectrumP3Machine(new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Amstrad40, 0));
        Assert.True(model.Runs(other));
        model.Select(other);
        Assert.Same(model, MachineModels.ModelOf(other));
    }

    [Fact]
    public void A_P3_model_of_the_running_P3_is_a_hard_reset_which_keeps_the_speed_and_the_tape()
    {
        var (controller, _) = Create();
        var settings = new UserSettings { ClockMultiplier = 2, MachineModel = "spp3e/nofdd" };
        MachineSettings.Apply(controller, null, settings);
        TapeDataBlock[] tape = [new() { Data = [0x00, 0x03, 0x41, 0x42] }];
        controller.InsertTape("test.tap", tape);
        controller.Start(debug: false);
        RunFrames(controller, 2);
        var machine = Assert.IsType<ZxSpectrumP3Machine>(controller.Machine);

        MachineSettings.Apply(controller, settings, settings with { MachineModel = "spp3e/plus3-fdd2" });
        Assert.False(controller.RunIteration());

        Assert.Same(machine, controller.Machine);
        Assert.Equal(new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Amstrad41, 2), machine.Model);
        Assert.Equal(MachineState.Stopped, controller.State);
        Assert.False(controller.HasStarted);
        // The power-on takes the tape out and sets the multiplier back; the controller gives both again.
        Assert.Equal(2, machine.TargetClockMultiplier);
        Assert.Same(tape, machine.TapeBlocks);

        controller.Start(debug: false);
        RunFrames(controller, 1);
        Assert.Equal(2, machine.ClockMultiplier);
        Assert.Same(tape, machine.TapeBlocks);
    }

    private static (MachineController Controller, ZxSpectrum48Machine Machine) Create()
    {
        var machine = new ZxSpectrum48Machine();
        return (new MachineController(machine, action => action(), new Clock(), startThread: false), machine);
    }

    private static void RunFrames(MachineController controller, int count)
    {
        var target = controller.FrameCount + count;
        for (var i = 0; i < 100 && controller.FrameCount < target; i++)
        {
            controller.RunIteration();
        }
        Assert.Equal(target, controller.FrameCount);
    }

    /* A clock that is always at the next frame's time */
    private sealed class Clock : IFrameClock
    {
        public long Frequency => 1_000_000_000;

        public long Now { get; private set; }

        public void WaitUntil(long deadline, WaitHandle wake) => Now = Math.Max(Now, deadline);
    }
}
