using Avalonia.Input;
using Klive.Emulation;
using Klive.Emulation.Spectrum;
using Klive.Shell.Machines;
using Xunit;
using static Klive.Emulation.Spectrum.SpectrumKey;

namespace Klive.Shell.Tests;

/// <summary>The host keyboard on the ZX Spectrum's matrix (ZX Spectrum 48K plan, step 6: K1, K2).</summary>
public class MachineKeysTests
{
    [Fact]
    public void The_mapping_is_the_current_Klive_IDEs_by_the_keys_place()
    {
        var mapping = SpectrumKeyMapping.Default;
        Assert.Equal(65, mapping.Count);

        // Every key of the matrix has a host key of its own.
        var single = mapping.Values.Where(k => k.Length == 1).Select(k => k[0]).ToHashSet();
        Assert.Equal(Enum.GetValues<SpectrumKey>().ToHashSet(), single);
        Assert.Equal([SShift], mapping[PhysicalKey.AltRight]);
        Assert.Equal([N7], mapping[PhysicalKey.NumPad7]);
        Assert.Equal([Enter], mapping[PhysicalKey.NumPadEnter]);

        // The combinations are a shift and a key.
        Assert.All(mapping.Values.Where(k => k.Length > 1), k =>
        {
            Assert.Equal(2, k.Length);
            Assert.Contains(k[0], (SpectrumKey[])[CShift, SShift]);
        });
        Assert.Equal([CShift, N0], mapping[PhysicalKey.Backspace]);
        Assert.Equal([CShift, N5], mapping[PhysicalKey.ArrowLeft]);
        Assert.Equal([CShift, N6], mapping[PhysicalKey.ArrowDown]);
        Assert.Equal([CShift, N7], mapping[PhysicalKey.ArrowUp]);
        Assert.Equal([CShift, N8], mapping[PhysicalKey.ArrowRight]);
        Assert.Equal([CShift, N1], mapping[PhysicalKey.Home]);
        Assert.Equal([SShift, N], mapping[PhysicalKey.Comma]);
        Assert.Equal([SShift, M], mapping[PhysicalKey.Period]);
        Assert.Equal([SShift, K], mapping[PhysicalKey.NumPadAdd]);
        Assert.Equal([SShift, J], mapping[PhysicalKey.NumPadSubtract]);
        Assert.Equal([SShift, B], mapping[PhysicalKey.NumPadMultiply]);
        Assert.Equal([SShift, V], mapping[PhysicalKey.NumPadDivide]);
    }

    [Fact]
    public void The_matrix_numbers_its_keys_as_the_core_does()
    {
        Assert.Equal(0, (int)CShift);
        Assert.Equal(10, (int)Q);
        Assert.Equal(25, (int)P);
        Assert.Equal(30, (int)Enter);
        Assert.Equal(36, (int)SShift);
        Assert.Equal(39, (int)B);
    }

    [Fact]
    public void A_key_goes_down_and_up_once_and_only_while_the_machine_runs()
    {
        var (keys, machine, controller) = Create();
        Assert.False(keys.KeyDown(PhysicalKey.Q, KeyModifiers.None));

        controller.Start(debug: false);
        Assert.True(keys.KeyDown(PhysicalKey.Q, KeyModifiers.None));
        Assert.False(keys.KeyDown(PhysicalKey.Q, KeyModifiers.None));
        Assert.Equal([Q], keys.Pressed);
        keys.KeyUp(PhysicalKey.Q, KeyModifiers.None);
        Assert.False(keys.KeyDown(PhysicalKey.F5, KeyModifiers.None));
        controller.RunIteration();

        Assert.Equal(["Q down", "Q up"], machine.Keys);
        Assert.Empty(keys.Pressed);
    }

    [Fact]
    public void A_key_with_Command_or_Ctrl_is_a_shortcut_and_letting_go_of_Command_releases_every_key()
    {
        var (keys, machine, controller) = Create();
        controller.Start(debug: false);

        Assert.False(keys.KeyDown(PhysicalKey.S, KeyModifiers.Meta));
        Assert.False(keys.KeyDown(PhysicalKey.S, KeyModifiers.Control));
        keys.KeyDown(PhysicalKey.A, KeyModifiers.None);
        keys.KeyDown(PhysicalKey.Backspace, KeyModifiers.None);
        // macOS never sends their key-ups if Command went down meanwhile.
        keys.KeyUp(PhysicalKey.MetaLeft, KeyModifiers.None);
        controller.RunIteration();

        Assert.Equal(["A down", "CShift down", "N0 down", "A up", "CShift up", "N0 up"], machine.Keys);
    }

    [Fact]
    public void A_Spectrum_key_two_host_keys_hold_goes_up_with_the_last_of_them()
    {
        var (keys, machine, controller) = Create();
        controller.Start(debug: false);

        keys.KeyDown(PhysicalKey.ShiftLeft, KeyModifiers.None);
        keys.KeyDown(PhysicalKey.Backspace, KeyModifiers.Shift);
        keys.KeyUp(PhysicalKey.Backspace, KeyModifiers.Shift);
        Assert.Equal([CShift], keys.Pressed);
        keys.KeyUp(PhysicalKey.ShiftLeft, KeyModifiers.None);
        controller.RunIteration();

        Assert.Equal(["CShift down", "N0 down", "N0 up", "CShift up"], machine.Keys);
    }

    [Fact]
    public void Letting_go_of_the_last_Shift_releases_both_Shifts()
    {
        var (keys, _, controller) = Create();
        controller.Start(debug: false);

        keys.KeyDown(PhysicalKey.ShiftLeft, KeyModifiers.None);
        keys.KeyDown(PhysicalKey.ShiftRight, KeyModifiers.Shift);
        keys.KeyUp(PhysicalKey.ShiftRight, KeyModifiers.None);

        Assert.Empty(keys.Pressed);
    }

    [Fact]
    public void A_pause_or_a_stop_releases_every_key()
    {
        var (keys, machine, controller) = Create();
        controller.Start(debug: false);
        keys.KeyDown(PhysicalKey.Q, KeyModifiers.None);
        controller.Pause();
        controller.Continue(debug: false);
        keys.KeyDown(PhysicalKey.W, KeyModifiers.None);
        controller.Stop();
        controller.RunIteration();

        Assert.Equal(["Q down", "Q up", "W down", "W up"], machine.Keys);
    }

    [Fact]
    public void A_click_holds_its_keys_until_the_button_goes_up_and_only_while_the_machine_runs()
    {
        var (keys, machine, controller) = Create();
        Assert.False(keys.Click([Q]));

        controller.Start(debug: false);
        var changes = 0;
        keys.Changed += (_, _) => changes++;
        Assert.True(keys.Click([Q, CShift]));
        Assert.False(keys.Click([W]));
        Assert.Equal([CShift, Q], keys.Pressed.Order());
        keys.EndClick();
        keys.EndClick();
        controller.RunIteration();

        Assert.Equal(["Q down", "CShift down", "Q up", "CShift up"], machine.Keys);
        Assert.Empty(keys.Latched);
        Assert.Equal(2, changes);
    }

    [Fact]
    public void A_clicked_shift_latches_until_the_next_key_s_click_ends()
    {
        var (keys, machine, controller) = Create();
        controller.Start(debug: false);

        keys.Click([CShift]);
        keys.EndClick();
        Assert.Equal([CShift], keys.Latched);
        Assert.True(keys.IsPressed(CShift));
        keys.Click([SShift]);
        keys.EndClick();
        Assert.Equal([CShift, SShift], keys.Latched.Order());

        keys.Click([N1]);
        Assert.Equal([CShift, N1, SShift], keys.Pressed.Order());
        keys.EndClick();
        controller.RunIteration();

        Assert.Empty(keys.Latched);
        Assert.Empty(keys.Pressed);
        Assert.Equal(["CShift down", "SShift down", "N1 down", "N1 up", "CShift up", "SShift up"], machine.Keys);
    }

    /* ZX Spectrum 128K plan, K2: EXTEND MODE is one key, both shifts, and latches neither */
    [Fact]
    public void A_click_that_does_not_latch_lets_both_shifts_go_with_the_button()
    {
        var (keys, _, controller) = Create();
        controller.Start(debug: false);

        keys.Click([SShift, CShift], latch: false);
        Assert.Equal([CShift, SShift], keys.Pressed.Order());
        keys.EndClick();

        Assert.Empty(keys.Latched);
        Assert.Empty(keys.Pressed);
    }

    [Fact]
    public void A_click_on_a_latched_shift_lets_it_go()
    {
        var (keys, machine, controller) = Create();
        controller.Start(debug: false);

        keys.Click([CShift]);
        keys.EndClick();
        keys.Click([CShift]);
        Assert.True(keys.IsPressed(CShift));
        keys.EndClick();
        controller.RunIteration();

        Assert.Empty(keys.Latched);
        Assert.Equal(["CShift down", "CShift up"], machine.Keys);
    }

    [Fact]
    public void Typing_lets_the_latched_shifts_go_and_waits_for_no_click()
    {
        var (keys, machine, controller) = Create();
        controller.Start(debug: false);
        keys.Click([SShift]);
        keys.EndClick();

        Assert.True(keys.Type([new(0, 1, [(int)Q])]));
        Assert.Empty(keys.Latched);
        Assert.True(controller.IsTyping);
        Assert.False(keys.Click([W]));
        Assert.False(keys.Type([new(0, 1, [(int)E])]));
        controller.RunIteration();

        Assert.Equal(["SShift down", "SShift up", "Q down", "Q up"], machine.Keys);
        Assert.False(controller.IsTyping);
    }

    [Fact]
    public void A_stop_or_letting_go_of_everything_releases_the_latched_shifts_and_the_click()
    {
        var (keys, machine, controller) = Create();
        controller.Start(debug: false);
        keys.Click([CShift]);
        keys.EndClick();
        keys.Click([Q]);
        keys.ReleaseAll();
        keys.EndClick();
        keys.Click([SShift]);
        keys.EndClick();
        controller.Stop();
        controller.RunIteration();

        Assert.Empty(keys.Latched);
        Assert.Equal(["CShift down", "Q down", "Q up", "CShift up", "SShift down", "SShift up"], machine.Keys);
    }

    private static (MachineKeys Keys, KeyLog Machine, MachineController Controller) Create()
    {
        var machine = new KeyLog();
        var controller = new MachineController(machine, action => action(), new SystemFrameClock(), startThread: false);
        return (new MachineKeys(controller), machine, controller);
    }

    /* A machine that only logs its keys */
    private sealed class KeyLog : IMachine
    {
        public List<string> Keys { get; } = [];

        public int BaseClockFrequency => 3_500_000;

        public ushort ProgramCounter { get; set; }

        public int TactsInFrame => 69_888;

        public int TargetClockMultiplier { get; set; } = 1;

        public long Frames => 0;

        public int ScreenWidth => 1;

        public int ScreenHeight => 1;

        public ReadOnlySpan<uint> PixelBuffer => new uint[2];

        public int PixelBufferStartOffset => 1;

        public void HardReset()
        {
        }

        public void ExecuteFrame()
        {
        }

        public byte ReadMemory(int address) => 0;

        public ReadOnlySpan<short> AudioSamples => [];

        public void SetAudioSampleRate(int rate)
        {
        }

        public void SetKeyStatus(int key, bool down) => Keys.Add($"{(SpectrumKey)key} {(down ? "down" : "up")}");
    }
}
