// Ported from the current Klive IDE's test/timex-hw/2068-ay.test.ts, commit 9189b86a72 (ZX Spectrum
// clones plan, Q2): the 2068s' AY and joysticks, and each model's frame. The sources of the facts are
// the TS2068 Technical Manual's 2.1.6, 2.1.7, 2.1.13.4 and 4.3.

using Klive.Emulation.Machines.Timex;
using Xunit;
using static Klive.Emulation.Tests.Timex.TimexTestHelpers;

namespace Klive.Emulation.Tests.Timex;

public class Timex2068AyTests
{
    private static void WriteAy(TimexMachine machine, byte register, byte value)
    {
        machine.WritePort(0x00f5, register);
        machine.WritePort(0x00f6, value);
    }

    private static byte ReadAy(TimexMachine machine, byte register, int port = 0x00f6)
    {
        machine.WritePort(0x00f5, register);
        return machine.ReadPort(port);
    }

    [Fact]
    public void Ports_F5_and_F6_are_the_AYs()
    {
        var machine = Booted(TimexModel.Ts2068);
        WriteAy(machine, 0, 0x34);
        WriteAy(machine, 1, 0x02);
        WriteAy(machine, 8, 0x0f);

        Assert.Equal(0x02, ReadAy(machine, 1));
        Assert.Equal(0x34, ReadAy(machine, 0));
        Assert.Equal(0x234, machine.GetAyTonePeriod(0));
        Assert.Equal(0x0f, machine.GetAyVolume(0));
    }

    [Fact]
    public void The_TC2048_has_no_AY()
    {
        var machine = Booted();
        WriteAy(machine, 0, 0x34);

        Assert.Equal(0, machine.GetAyRegisterValue(0));
    }

    [Theory]
    [InlineData(TimexModel.Ts2068)]
    [InlineData(TimexModel.Tc2068)]
    public void The_AY_runs_at_half_the_CPUs_clock(TimexModel model)
    {
        const int Frames = 60;
        var machine = Booted(model);
        machine.Cpu.Iff1 = false;
        WriteAy(machine, 0, 100);
        WriteAy(machine, 1, 0);
        WriteAy(machine, 7, 0x3e);
        WriteAy(machine, 8, 0x0f);

        var edges = 0;
        var last = 0;
        for (var frame = 0; frame < Frames; frame++)
        {
            machine.ExecuteFrame();
            var samples = machine.AudioSamples;
            for (var i = 0; i < samples.Length; i += 2)
            {
                edges += last < 0 && samples[i] >= 0 ? 1 : 0;
                last = samples[i];
            }
        }

        var seconds = Frames * (double)machine.TactsInFrame / machine.BaseClockFrequency;
        var expected = machine.BaseClockFrequency / 32.0 / 100;
        Assert.InRange(edges / seconds, expected * 0.97, expected * 1.03);
    }

    [Fact]
    public void Register_14_reads_the_joysticks_A8_and_A9_pick()
    {
        var machine = Booted(TimexModel.Ts2068);
        Assert.Equal(0xff, ReadAy(machine, 14, 0x01f6));

        machine.SetJoystick(0, 0x08 | 0x10); // up and fire
        machine.SetJoystick(1, 0x01 | 0x04); // right and down

        Assert.Equal(0xff & ~0x81, ReadAy(machine, 14, 0x01f6));
        Assert.Equal(0xff & ~0x0a, ReadAy(machine, 14, 0x02f6));
        Assert.Equal(0xff & ~0x8b, ReadAy(machine, 14, 0x03f6));
        Assert.Equal(0xff, ReadAy(machine, 14, 0x00f6));

        machine.SetJoystick(0, 0x02); // left
        Assert.Equal(0xff & ~0x04, ReadAy(machine, 14, 0x01f6));

        machine.Reset();
        Assert.Equal(0xff, ReadAy(machine, 14, 0x01f6));
    }

    [Fact]
    public void Register_14_reads_its_own_value_while_port_A_is_an_output()
    {
        var machine = Booted(TimexModel.Ts2068);
        machine.SetJoystick(0, 0x1f);
        WriteAy(machine, 7, 0x40);
        WriteAy(machine, 14, 0x5a);

        Assert.Equal(0x5a, ReadAy(machine, 14, 0x01f6));
    }

    [Theory]
    [InlineData(TimexModel.Tc2068, 312, 69_888)]
    [InlineData(TimexModel.Ts2068, 262, 58_688)]
    public void Each_model_has_its_frame(TimexModel model, int lines, int tacts)
    {
        var machine = new TimexMachine(model);

        Assert.Equal(model, machine.Model);
        Assert.Equal(3_528_000, machine.BaseClockFrequency);
        Assert.Equal(224, machine.ScreenLineTime);
        Assert.Equal(lines, machine.RasterLines);
        Assert.Equal(tacts, machine.TactsInFrame);
    }

    [Fact]
    public void A_hard_reset_changes_the_model()
    {
        var machine = Booted(TimexModel.Ts2068);
        WriteAy(machine, 0, 0x34);

        machine.HardReset(TimexModel.Tc2048);
        machine.RunFrames(120);
        var fresh = Booted();

        Assert.Equal(fresh.TactsInFrame, machine.TactsInFrame);
        Assert.Equal(fresh.Memory, machine.Memory);
        Assert.Equal(fresh.PixelBuffer, machine.PixelBuffer);
        Assert.Equal(fresh.AudioSamples, machine.AudioSamples);
    }

    [Theory]
    [InlineData(TimexModel.Ts2068, false)]
    [InlineData(TimexModel.Tc2068, true)]
    public void The_64_column_mode_is_BRIGHT_on_the_TC_models_only(TimexModel model, bool bright)
    {
        var machine = Booted(model);
        machine.Cpu.Iff1 = false;
        machine.Fill(0x4000, 0x1800, 0x00);
        machine.WriteMemory(DisplayFileAddress(0, 0), 0xff);
        machine.WritePort(0x00ff, 6 | (1 << 3));
        machine.RenderInstantScreen();

        Assert.Equal(Color(1, bright), machine.PaperPixel(0, 0));
        Assert.Equal(Color(6, bright), machine.PaperPixel(16, 0));
    }

    [Fact]
    public void The_TS2068_counts_60_frames_a_second()
    {
        var machine = Booted(TimexModel.Ts2068);
        int Frames() => machine.ReadMemory(23672) | (machine.ReadMemory(23673) << 8);
        var before = Frames();

        machine.RunFrames(60);

        Assert.Equal(60, Frames() - before);
        Assert.Equal(60.11, machine.BaseClockFrequency / (double)machine.TactsInFrame, 0.05);
    }
}
