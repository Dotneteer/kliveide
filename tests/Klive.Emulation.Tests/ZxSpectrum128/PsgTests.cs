// Ported from the current Klive IDE's test/wasm/zxSpectrum/wasm-psg-audio.test.ts, commit
// f0f84414ca (ZX Spectrum 128K plan, Q1): the 48K's and the 128K's cases. The +3E's wait for its
// machine.

using Klive.Emulation.Machines.ZxSpectrum128;
using Klive.Emulation.Tests.ZxSpectrum48;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum128;

/// <summary>The AY-3-8912: its registers, its ports, and its sound in the beeper's samples.</summary>
public class PsgTests
{
    [Fact]
    public void The_48K_keeps_the_AY_ports_on_its_fallback()
    {
        var machine = Sp48TestHelpers.Create(Sp48TestHelpers.TestRom());

        machine.WritePort(0xfffd, 0x08);
        machine.WritePort(0xbffd, 0x0f);

        Assert.Equal(0xff, machine.ReadPort(0xfffd));
        Assert.Equal(0xff, machine.ReadPort(0xbffd));
    }

    [Fact]
    public void Resets_the_registers_and_the_selected_index()
    {
        var machine = Sp128TestHelpers.Create();

        Assert.Equal(0, machine.AyRegisterIndex);
        foreach (var register in new[] { 0, 1, 6, 7, 8, 13 })
        {
            Assert.Equal(0, machine.GetAyRegisterValue(register));
        }
    }

    [Theory]
    [InlineData(1, 0xff, 0x0f)]
    [InlineData(6, 0xff, 0x1f)]
    [InlineData(8, 0xff, 0x1f)]
    [InlineData(13, 0xff, 0x0f)]
    public void Applies_the_register_index_and_the_read_masks(int register, byte value, byte masked)
    {
        var machine = Sp128TestHelpers.Create();

        SetRegister(machine, register, value);

        Assert.Equal(register, machine.AyRegisterIndex);
        Assert.Equal(value, machine.GetAyRegisterValue(register));
        Assert.Equal(masked, machine.ReadAyRegisterValue());
    }

    [Fact]
    public void Decodes_the_index_and_data_ports()
    {
        var machine = Sp128TestHelpers.Create();

        machine.WritePort(0xfffd, 0x18);
        Assert.Equal(0x08, machine.AyRegisterIndex);

        machine.WritePort(0xbffd, 0x07);
        Assert.Equal(0x07, machine.ReadPort(0xfffd));
    }

    [Fact]
    public void Updates_the_tone_period_and_the_volume()
    {
        var machine = Sp128TestHelpers.Create();

        SetRegister(machine, 0, 0x34);
        SetRegister(machine, 1, 0x12);
        SetRegister(machine, 7, 0x3e);
        SetRegister(machine, 8, 0x1f);

        Assert.Equal(0x0234, machine.GetAyTonePeriod(0));
        Assert.Equal(0x0f, machine.GetAyVolume(0));
    }

    /* The +3E's case (spp3eGetPsgToneB and the rest): the same AY, so the 128K answers it too */
    [Fact]
    public void Shows_the_tone_and_volume_of_channels_B_and_C()
    {
        var machine = Sp128TestHelpers.Create();

        SetRegister(machine, 2, 0x20);
        SetRegister(machine, 3, 0x01);
        SetRegister(machine, 4, 0x30);
        SetRegister(machine, 5, 0x02);
        SetRegister(machine, 9, 0x1e);
        SetRegister(machine, 10, 0x1d);

        Assert.Equal(0x0120, machine.GetAyTonePeriod(1));
        Assert.Equal(0x0230, machine.GetAyTonePeriod(2));
        Assert.Equal(0x0e, machine.GetAyVolume(1));
        Assert.Equal(0x0d, machine.GetAyVolume(2));
    }

    [Fact]
    public void Generates_tone_audio_and_reacts_to_the_mixer_disable()
    {
        var toneMachine = Sp128TestHelpers.Create();
        var mutedMachine = Sp128TestHelpers.Create();

        var toneEnergy = CaptureEnergy(toneMachine, () => ConfigureToneA(toneMachine, 4, 0x3e, 0x0f));
        var mutedEnergy = CaptureEnergy(mutedMachine, () => ConfigureToneA(mutedMachine, 4, 0x3f, 0x0f));

        Assert.True(toneEnergy > 0);
        Assert.True(mutedEnergy < toneEnergy);
        Assert.NotEmpty(toneMachine.AudioSamples.ToArray());
        Assert.NotEmpty(mutedMachine.AudioSamples.ToArray());
    }

    [Fact]
    public void Noise_alone_gives_nonzero_varied_samples()
    {
        var machine = Sp128TestHelpers.Create();

        var energy = CaptureEnergy(
            machine,
            () =>
            {
                SetRegister(machine, 6, 0x00);
                SetRegister(machine, 7, 0x37);
                SetRegister(machine, 8, 0x0f);
            },
            44100);

        var samples = machine.MachineAudioSamples.ToArray();
        Assert.True(energy > 0);
        Assert.True(samples.Count(s => s != 0) > samples.Length / 4);
        Assert.True(samples.Distinct().Count() > 8);
    }

    [Fact]
    public void An_envelope_shaped_volume_gives_output()
    {
        var machine = Sp128TestHelpers.Create();

        var energy = CaptureEnergy(
            machine,
            () =>
            {
                SetRegister(machine, 0, 0x04);
                SetRegister(machine, 7, 0x3e);
                SetRegister(machine, 8, 0x10);
                SetRegister(machine, 11, 0x02);
                SetRegister(machine, 12, 0x00);
                SetRegister(machine, 13, 0x0e);
            },
            44100);

        Assert.True(energy > 0);
        Assert.True(machine.AyCurrentOutput >= 0);
    }

    [Fact]
    public void Mixes_the_beeper_and_the_AY()
    {
        var beeperMachine = Sp128TestHelpers.Create();
        var psgMachine = Sp128TestHelpers.Create();
        var mixedMachine = Sp128TestHelpers.Create();

        var beeperEnergy = CaptureEnergy(beeperMachine, () => beeperMachine.WritePort(0x00fe, 0x18), 44100);
        var psgEnergy = CaptureEnergy(psgMachine, () => ConfigureToneA(psgMachine, 4, 0x3e, 0x0f), 44100);
        var mixedEnergy = CaptureEnergy(
            mixedMachine,
            () =>
            {
                mixedMachine.WritePort(0x00fe, 0x18);
                ConfigureToneA(mixedMachine, 4, 0x3e, 0x0f);
            },
            44100);

        Assert.True(beeperEnergy > 0);
        Assert.True(psgEnergy > 0);
        Assert.True(mixedEnergy > beeperEnergy);
    }

    [Fact]
    public void A_register_change_mid_frame_affects_the_later_output()
    {
        var machine = Sp128TestHelpers.Create();

        machine.SetAudioSampleRate(1000);
        ConfigureToneA(machine, 4, 0x3e, 0x02);
        machine.SetTacts(machine.TactsInFrame / 2);
        SetRegister(machine, 8, 0x0f);
        machine.ExecuteFrame();

        var samples = machine.MachineAudioSamples.ToArray();
        var half = samples.Length / 2;
        var firstHalfEnergy = samples.Take(half).Sum(s => Math.Abs((int)s));
        var secondHalfEnergy = samples.Skip(half).Sum(s => Math.Abs((int)s));

        Assert.True(firstHalfEnergy > 0);
        Assert.True(secondHalfEnergy > 0);
        Assert.NotEqual(firstHalfEnergy, secondHalfEnergy);
    }

    /*
     * A silent AY is not at zero: volume 0 maps through the resistor table to -0.125 a channel. It
     * is mixed in front of the DC-blocking filter, as the real machines couple their sound through a
     * capacitor, so silence settles at zero.
     */
    [Fact]
    public void Settles_to_zero_when_silent()
    {
        var machine = Sp128TestHelpers.Create();
        machine.SetAudioSampleRate(48000);

        // About 1.2 s: the 1.4 Hz filter's time constant is ~0.11 s.
        for (var frame = 0; frame < 60; frame++)
        {
            machine.ExecuteFrame();
        }

        var samples = machine.AudioSamples.ToArray();
        Assert.NotEmpty(samples);
        Assert.All(samples, s => Assert.True(Math.Abs(s / 32768.0) < 0.001, $"sample {s}"));
    }

    [Fact]
    public void A_reset_silences_the_AY()
    {
        var machine = Sp128TestHelpers.Create();
        ConfigureToneA(machine, 4, 0x3e, 0x0f);

        machine.Reset();

        Assert.Equal(0, machine.GetAyRegisterValue(8));
        Assert.Equal(0, machine.GetAyTonePeriod(0));
        Assert.Equal(0, machine.AyRegisterIndex);
    }

    private static void SetRegister(ZxSpectrum128Machine machine, int register, byte value)
    {
        machine.SetAyRegisterIndex(register);
        machine.WriteAyRegisterValue(value);
    }

    private static void ConfigureToneA(ZxSpectrum128Machine machine, int period, byte mixer, byte volume)
    {
        SetRegister(machine, 0, (byte)(period & 0xff));
        SetRegister(machine, 1, (byte)((period >> 8) & 0x0f));
        SetRegister(machine, 7, mixer);
        SetRegister(machine, 8, volume);
    }

    private static long CaptureEnergy(ZxSpectrum128Machine machine, Action configure, int sampleRate = 1000)
    {
        machine.SetAudioSampleRate(sampleRate);
        configure();
        machine.ExecuteFrame();
        return machine.MachineAudioSamples.ToArray().Sum(s => (long)Math.Abs((int)s));
    }
}
