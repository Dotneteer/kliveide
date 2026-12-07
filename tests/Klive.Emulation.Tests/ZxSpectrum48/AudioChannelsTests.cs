// Ported from the current Klive IDE's test/wasm/zxSpectrum/wasm-audio-channels.test.ts, commit
// f0f84414ca (ZX Spectrum 48K plan, Q2): the 48K's cases that the core answers. The channel list,
// the gains as fractions and the state-image comparison belong to the host's mixer, which comes
// with the sound step.

using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Spectrum;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum48;

/// <summary>
/// The audio mixer's gains and taps: the gains change only what is heard (at unity not one bit,
/// muted to exact silence, and never the machine), and the taps report each source before its gain.
/// </summary>
public class AudioChannelsTests
{
    /* DI, then a loop through all four EAR/MIC states, each held for a different time */
    private static readonly byte[] _beeperLoop = Sp48TestHelpers.TestRom(
        0xf3,
        0x3e, 0x18, 0xd3, 0xfe, 0x06, 0x30, 0x10, 0xfe,
        0x3e, 0x10, 0xd3, 0xfe, 0x06, 0x20, 0x10, 0xfe,
        0x3e, 0x08, 0xd3, 0xfe, 0x06, 0x40, 0x10, 0xfe,
        0x3e, 0x00, 0xd3, 0xfe, 0x06, 0x18, 0x10, 0xfe,
        0x18, 0xde);

    /* DI, then JR $ */
    private static readonly byte[] _idle = Sp48TestHelpers.TestRom(0xf3, 0x18, 0xfe);

    private static readonly int[] _channels =
        [ZxSpectrumCore.AudioChannelBeeper, ZxSpectrumCore.AudioChannelMic, ZxSpectrumCore.AudioChannelTape];

    [Fact]
    public void Leaves_the_output_unchanged_bit_for_bit_at_unity_gain_and_with_taps_on()
    {
        var plain = Start(_beeperLoop);
        var touched = Start(_beeperLoop);
        foreach (var channel in _channels)
        {
            touched.SetAudioChannelGain(channel, 500);
        }
        foreach (var channel in _channels)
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
        var machine = Start(_beeperLoop);
        foreach (var channel in _channels)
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
        var plain = Start(_beeperLoop);
        var muted = Start(_beeperLoop);
        foreach (var channel in _channels)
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
        Assert.Equal(plain.Memory.ToArray(), muted.Memory.ToArray());
    }

    [Fact]
    public void Taps_each_source_before_its_gain()
    {
        var unity = Start(_beeperLoop);
        var muted = Start(_beeperLoop);
        unity.SetAudioTapsEnabled(true);
        muted.SetAudioTapsEnabled(true);
        foreach (var channel in _channels)
        {
            muted.SetAudioChannelGain(channel, 0);
        }
        unity.ExecuteFrame();
        muted.ExecuteFrame();

        var unityTaps = unity.AudioTaps.ToArray();
        Assert.Equal(unityTaps, muted.AudioTaps.ToArray());

        // The program moves the beeper and MIC; nothing loads, so the tape channel is silent.
        var beeper = Column(unityTaps, ZxSpectrumCore.AudioChannelBeeper);
        var mic = Column(unityTaps, ZxSpectrumCore.AudioChannelMic);
        Assert.True(beeper.Distinct().Count() > 2);
        Assert.True(mic.Distinct().Count() > 2);
        Assert.All(Column(unityTaps, ZxSpectrumCore.AudioChannelTape), v => Assert.Equal(0, v));

        // EAR is two thirds of the beeper level, MIC one third.
        Assert.True(beeper.Max() / 32767.0 > 0.45);
        Assert.Equal(0.5, (double)mic.Max() / beeper.Max(), 2);
    }

    [Fact]
    public void Reports_no_taps_while_they_are_off()
    {
        var machine = Start(_beeperLoop);
        machine.ExecuteFrame();

        Assert.Equal(0, machine.AudioTaps.ToArray().Count(v => v != 0));
    }

    [Fact]
    public void Clamps_a_gain_to_4_and_ignores_unknown_channels()
    {
        var machine = Start(_idle);

        machine.SetAudioChannelGain(ZxSpectrumCore.AudioChannelBeeper, 9000);
        Assert.Equal(4000, machine.GetAudioChannelGain(ZxSpectrumCore.AudioChannelBeeper));
        machine.SetAudioChannelGain(ZxSpectrumCore.AudioChannels, 0);
        Assert.Equal(0, machine.GetAudioChannelGain(ZxSpectrumCore.AudioChannels));
    }

    private static ZxSpectrum48Machine Start(byte[] rom)
    {
        var machine = Sp48TestHelpers.Create(rom);
        machine.SetAudioSampleRate(44100);
        return machine;
    }

    private static short[] FrameSamples(ZxSpectrum48Machine machine)
    {
        machine.ExecuteFrame();
        return machine.AudioSamples.ToArray();
    }

    private static short[] Column(short[] taps, int channel) =>
        Enumerable.Range(0, taps.Length / ZxSpectrumCore.AudioChannels)
            .Select(s => taps[(s * ZxSpectrumCore.AudioChannels) + channel])
            .ToArray();
}
