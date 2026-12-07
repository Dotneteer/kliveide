// Ported from the current Klive IDE's test/wasm/zxSpectrum/wasm-beeper-audio.test.ts, commit
// f0f84414ca (ZX Spectrum 48K plan, Q2): the 48K's cases.

using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Spectrum;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum48;

public class BeeperAudioTests
{
    [Fact]
    public void Generates_samples_for_active_EAR_and_MIC_output()
    {
        var machine = Sp48TestHelpers.Create();
        machine.SetAudioSampleRate(1000);
        machine.WritePort(0x00fe, 0x18);
        machine.ExecuteFrame();

        Assert.InRange(machine.AudioSampleCount, 1, ZxSpectrumCore.AudioSampleCapacity);
        Assert.True(Energy(machine) > 0);
        ExpectInterleavedStereoPairsEqual(machine.AudioSamples);
    }

    [Fact]
    public void Starts_each_frame_with_a_fresh_non_empty_audio_collection()
    {
        var machine = Sp48TestHelpers.Create();
        machine.SetAudioSampleRate(1000);
        machine.WritePort(0x00fe, 0x18);
        machine.ExecuteFrame();
        var firstCount = machine.AudioSampleCount;
        var firstEnergy = Energy(machine);
        machine.ExecuteFrame();
        var secondCount = machine.AudioSampleCount;
        var secondEnergy = Energy(machine);

        Assert.True(firstCount > 0);
        Assert.InRange(secondCount, 1, ZxSpectrumCore.AudioSampleCapacity);
        Assert.True(firstEnergy > 0);
        Assert.True(secondEnergy > 0);
    }

    [Fact]
    public void The_sample_count_follows_the_sample_rate_and_the_clock_multiplier()
    {
        var lowRateCount = CaptureFrameSampleCount(Sp48TestHelpers.Create(), 1000);
        var highRateCount = CaptureFrameSampleCount(Sp48TestHelpers.Create(), 2000);
        var doubledClockMachine = Sp48TestHelpers.Create();
        doubledClockMachine.TargetClockMultiplier = 2;
        var doubledClockCount = CaptureFrameSampleCount(doubledClockMachine, 1000);

        Assert.True(lowRateCount > 0);
        Assert.True(highRateCount > lowRateCount);
        Assert.True(doubledClockCount >= lowRateCount);
    }

    [Fact]
    public void CPU_driven_FE_toggles_produce_non_zero_transitions()
    {
        var rom = Sp48TestHelpers.TestRom(
            0x3e, 0x10, // LD A,10H
            0xd3, 0xfe, // OUT (FEH),A
            0x3e, 0x00, // LD A,00H
            0xd3, 0xfe, // OUT (FEH),A
            0xc3, 0x00, 0x00); // JP 0000H
        var machine = Sp48TestHelpers.Create();
        machine.SetAudioSampleRate(1000);
        machine.UploadRom(rom);
        machine.ExecuteFrame();

        var samples = machine.AudioSamples.ToArray();
        Assert.True(machine.AudioSampleCount > 0);
        Assert.Contains(samples, s => s != 0);
        Assert.True(samples.Distinct().Count() > 1);
        ExpectInterleavedStereoPairsEqual(samples);
    }

    private static int CaptureFrameSampleCount(ZxSpectrum48Machine machine, int sampleRate)
    {
        machine.SetAudioSampleRate(sampleRate);
        machine.WritePort(0x00fe, 0x18);
        machine.ExecuteFrame();
        return machine.AudioSampleCount;
    }

    private static long Energy(ZxSpectrum48Machine machine)
    {
        long sum = 0;
        foreach (var sample in machine.AudioSamples)
        {
            sum += Math.Abs((int)sample);
        }
        return sum;
    }

    private static void ExpectInterleavedStereoPairsEqual(ReadOnlySpan<short> samples)
    {
        for (var i = 0; i < samples.Length; i += 2)
        {
            Assert.Equal(samples[i], samples[i + 1]);
        }
    }
}
