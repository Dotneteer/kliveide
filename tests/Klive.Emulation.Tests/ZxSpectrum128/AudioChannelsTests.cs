// Ported from the current Klive IDE's test/wasm/zxSpectrum/wasm-audio-channels.test.ts, commit
// f0f84414ca (ZX Spectrum 128K plan, A2): the 128K's cases that the core answers, with a tone on
// AY channel A beside the beeper. The channel list and the state-image comparison belong to the
// host's mixer.

using Klive.Emulation.Machines.ZxSpectrum128;
using Klive.Emulation.Spectrum;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum128;

/// <summary>The audio mixer's gains and taps on the 128K, the AY's three channels included.</summary>
public class AudioChannelsTests
{
    /* DI, then a loop through all four EAR/MIC states, each held for a different time */
    private static readonly byte[] _beeperLoop = Sp128TestHelpers.TestRom(
        0xf3,
        0x3e, 0x18, 0xd3, 0xfe, 0x06, 0x30, 0x10, 0xfe,
        0x3e, 0x10, 0xd3, 0xfe, 0x06, 0x20, 0x10, 0xfe,
        0x3e, 0x08, 0xd3, 0xfe, 0x06, 0x40, 0x10, 0xfe,
        0x3e, 0x00, 0xd3, 0xfe, 0x06, 0x18, 0x10, 0xfe,
        0x18, 0xde);

    /* DI, then JR $ */
    private static readonly byte[] _idle = Sp128TestHelpers.TestRom(0xf3, 0x18, 0xfe);

    [Fact]
    public void Leaves_the_output_unchanged_bit_for_bit_at_unity_gain_and_with_taps_on()
    {
        var plain = StartTone(_beeperLoop);
        var touched = StartTone(_beeperLoop);
        for (var channel = 0; channel < ZxSpectrumCore.AudioChannels; channel++)
        {
            touched.SetAudioChannelGain(channel, 500);
        }
        for (var channel = 0; channel < ZxSpectrumCore.AudioChannels; channel++)
        {
            touched.SetAudioChannelGain(channel, 1000);
        }
        touched.SetAudioTapsEnabled(true);

        for (var frame = 0; frame < 5; frame++)
        {
            Assert.Equal(FrameSamples(plain), FrameSamples(touched));
        }
    }

    [Fact]
    public void Is_silent_with_every_channel_muted()
    {
        var machine = StartTone(_beeperLoop);
        for (var channel = 0; channel < ZxSpectrumCore.AudioChannels; channel++)
        {
            machine.SetAudioChannelGain(channel, 0);
        }

        for (var frame = 0; frame < 3; frame++)
        {
            var samples = FrameSamples(machine);
            Assert.NotEmpty(samples);
            Assert.All(samples, s => Assert.Equal(0, s));
        }
    }

    [Fact]
    public void Runs_the_machine_the_same_whatever_the_gains()
    {
        var plain = StartTone(_beeperLoop);
        var muted = StartTone(_beeperLoop);
        for (var channel = 0; channel < ZxSpectrumCore.AudioChannels; channel++)
        {
            muted.SetAudioChannelGain(channel, 0);
        }
        muted.SetAudioTapsEnabled(true);

        for (var frame = 0; frame < 5; frame++)
        {
            plain.ExecuteFrame();
            muted.ExecuteFrame();
        }

        Assert.Equal(plain.Cpu.PC, muted.Cpu.PC);
        Assert.Equal(plain.Tacts, muted.Tacts);
        Assert.Equal(plain.Cpu.B, muted.Cpu.B);
        Assert.Equal(plain.MachineAudioSamples.ToArray(), muted.MachineAudioSamples.ToArray());
        Assert.NotEqual(plain.AudioSamples.ToArray(), muted.AudioSamples.ToArray());
    }

    [Fact]
    public void Taps_each_source_before_its_gain()
    {
        var unity = StartTone(_beeperLoop);
        var muted = StartTone(_beeperLoop);
        unity.SetAudioTapsEnabled(true);
        muted.SetAudioTapsEnabled(true);
        for (var channel = 0; channel < ZxSpectrumCore.AudioChannels; channel++)
        {
            muted.SetAudioChannelGain(channel, 0);
        }
        unity.ExecuteFrame();
        muted.ExecuteFrame();

        var unityTaps = unity.AudioTaps.ToArray();
        Assert.Equal(unityTaps, muted.AudioTaps.ToArray());
        Assert.True(Column(unityTaps, ZxSpectrumCore.AudioChannelBeeper).Distinct().Count() > 2);
        Assert.True(Column(unityTaps, ZxSpectrumCore.AudioChannelMic).Distinct().Count() > 2);
        Assert.All(Column(unityTaps, ZxSpectrumCore.AudioChannelTape), v => Assert.Equal(0, v));
        Assert.True(Column(unityTaps, ZxSpectrumCore.AudioChannelAyA).Distinct().Count() > 2);
    }

    [Fact]
    public void AY_channel_A_gain_scales_channel_A_alone()
    {
        var full = Start(_idle);
        var half = Start(_idle);
        full.SetAudioTapsEnabled(true);
        half.SetAudioChannelGain(ZxSpectrumCore.AudioChannelAyA, 500);
        foreach (var machine in new[] { full, half })
        {
            ToneA(machine, 0x40);
            for (var frame = 0; frame < 10; frame++)
            {
                machine.ExecuteFrame();
            }
        }

        var taps = full.AudioTaps.ToArray();
        Assert.True(Column(taps, ZxSpectrumCore.AudioChannelAyA).Distinct().Count() > 2);
        Assert.Single(Column(taps, ZxSpectrumCore.AudioChannelAyB).Distinct());
        Assert.Single(Column(taps, ZxSpectrumCore.AudioChannelAyC).Distinct());

        var ratio = Energy(half.AudioSamples.ToArray()) / Energy(full.AudioSamples.ToArray());
        Assert.InRange(ratio, 0.45, 0.55);
    }

    private static ZxSpectrum128Machine Start(byte[] rom)
    {
        var machine = Sp128TestHelpers.Create(rom);
        machine.SetAudioSampleRate(44100);
        return machine;
    }

    /* The sample rate and a tone on AY channel A */
    private static ZxSpectrum128Machine StartTone(byte[] rom)
    {
        var machine = Start(rom);
        ToneA(machine, 0x60);
        return machine;
    }

    /* A square on AY channel A, the others silent */
    private static void ToneA(ZxSpectrum128Machine machine, int period)
    {
        foreach (var (register, value) in new[] { (0, period & 0xff), (1, (period >> 8) & 0x0f), (7, 0x3e), (8, 0x0f) })
        {
            machine.WritePort(0xfffd, (byte)register);
            machine.WritePort(0xbffd, (byte)value);
        }
    }

    private static short[] FrameSamples(ZxSpectrum128Machine machine)
    {
        machine.ExecuteFrame();
        return machine.AudioSamples.ToArray();
    }

    private static double Energy(short[] samples) => samples.Sum(s => Math.Abs((double)s));

    private static short[] Column(short[] taps, int channel) =>
        Enumerable.Range(0, taps.Length / ZxSpectrumCore.AudioChannels)
            .Select(s => taps[(s * ZxSpectrumCore.AudioChannels) + channel])
            .ToArray();
}
