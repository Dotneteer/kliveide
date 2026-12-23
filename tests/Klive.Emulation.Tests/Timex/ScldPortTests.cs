// Ported from the current Klive IDE's test/timex-hw/scld-ports.test.ts, commit 9189b86a72 (ZX Spectrum
// clones plan, Q2): the SCLD's ports, its interrupt and its timing on the TC2048. The timing is checked
// against the 48K, whose raster the TC2048 keeps.

using Klive.Emulation.Machines.Timex;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Spectrum;
using Xunit;
using static Klive.Emulation.Tests.Timex.TimexTestHelpers;

namespace Klive.Emulation.Tests.Timex;

public class ScldPortTests
{
    [Fact]
    public void Port_FF_reads_back_the_last_value_written()
    {
        var machine = Booted();
        foreach (byte value in (byte[])[0x00, 0x06, 0x3e, 0x41, 0x80, 0xff])
        {
            machine.WritePort(0x00ff, value);
            Assert.Equal(value, machine.ReadPort(0x00ff));
            Assert.Equal(value, machine.PortFf);
        }
    }

    [Fact]
    public void Port_FF_decodes_the_full_low_byte()
    {
        var machine = Booted();
        machine.WritePort(0x7fff, 0x02);
        Assert.Equal(0x02, machine.PortFf);

        machine.WritePort(0x00fd, 0x06);
        machine.WritePort(0x00fb, 0x06);
        machine.WritePort(0x00fe, 0x06);
        Assert.Equal(0x02, machine.PortFf);
    }

    [Fact]
    public void A_reset_clears_port_FF_and_the_joystick()
    {
        var machine = Booted();
        machine.WritePort(0x00ff, 0x46);
        machine.KempstonState = 0x1f;

        machine.Reset();

        Assert.Equal(0, machine.PortFf);
        Assert.Equal(0, machine.ReadPort(0x001f));
    }

    [Fact]
    public void Bit_6_holds_off_the_frame_interrupt()
    {
        var machine = Booted();
        int Frames() => machine.ReadMemory(23672) | (machine.ReadMemory(23673) << 8);
        machine.RunFrames(5);
        var counting = Frames();
        machine.RunFrames(10);
        Assert.Equal(10, Frames() - counting);

        machine.WritePort(0x00ff, 0x40);
        var raised = machine.InterruptsRaised;
        var held = Frames();
        machine.RunFrames(10);
        Assert.Equal(held, Frames());
        Assert.Equal(raised, machine.InterruptsRaised);

        machine.WritePort(0x00ff, 0x00);
        machine.RunFrames(10);
        Assert.Equal(10, Frames() - held);
    }

    [Fact]
    public void The_Kempston_port_answers_A5_low_with_A0_high()
    {
        var machine = Booted();
        Assert.Equal(0x00, machine.ReadPort(0x001f));

        // Only the five pins reach the port.
        machine.KempstonState = 0xf9;
        Assert.Equal(0x19, machine.ReadPort(0x001f));
        Assert.Equal(0x19, machine.ReadPort(0x00df));
        Assert.Equal(0x19, machine.ReadPort(0xff1f));

        // The top border: nothing is fetched, so the floating bus is $FF.
        machine.MoveToFrameTact(100);
        Assert.Equal(0xff, machine.ReadPort(0x003f));
    }

    [Fact]
    public void The_TC2048_has_the_48Ks_frame_at_its_own_clock_and_a_picture_twice_as_wide()
    {
        var machine = new TimexMachine();
        var spectrum = new ZxSpectrum48Machine();

        Assert.Equal(3_528_000, machine.BaseClockFrequency);
        Assert.Equal(69_888, machine.TactsInFrame);
        Assert.Equal(224, machine.ScreenLineTime);
        Assert.Equal(312, machine.RasterLines);
        Assert.Equal(2 * spectrum.ScreenWidth, machine.ScreenWidth);
        Assert.Equal(spectrum.ScreenHeight, machine.ScreenHeight);
    }

    [Fact]
    public void Contention_is_the_48Ks_tact_for_tact()
    {
        var machine = new TimexMachine();
        var spectrum = new ZxSpectrum48Machine();

        for (var tact = 0; tact < machine.TactsInFrame; tact++)
        {
            Assert.Equal(spectrum.GetContentionValue(tact), machine.GetContentionValue(tact));
        }
        Assert.Equal(6, machine.GetContentionValue(14335));
    }

    [Fact]
    public void A_contended_loop_takes_as_long_as_on_the_48K()
    {
        // ei; halt; di; ld hl,$4000; ld bc,3000; loop: ld a,(hl); inc hl; dec bc; ld a,b; or c; jr nz,loop; jr $
        byte[] code =
            [0xfb, 0x76, 0xf3, 0x21, 0x00, 0x40, 0x01, 0xb8, 0x0b, 0x7e, 0x23, 0x0b, 0x78, 0xb1, 0x20, 0xf9, 0x18, 0xfe];
        var timex = new TimexMachine();
        var spectrum = new ZxSpectrum48Machine();

        Run(timex, timex.WriteMemory);
        Run(spectrum, spectrum.WriteMemory);

        Assert.True(timex.TotalContentionDelaySinceStart > 1000);
        Assert.Equal(spectrum.TotalContentionDelaySinceStart, timex.TotalContentionDelaySinceStart);
        Assert.Equal(spectrum.Tacts, timex.Tacts);

        void Run(ZxSpectrumCore machine, Action<int, byte> write)
        {
            for (var frame = 0; frame < 120; frame++)
            {
                machine.ExecuteFrame();
            }
            for (var i = 0; i < code.Length; i++)
            {
                write(0x8000 + i, code[i]);
            }
            machine.Cpu.PC = 0x8000;
            machine.Cpu.Halted = false;
            while (machine.Cpu.PC != 0x8010)
            {
                machine.ExecuteInstruction();
            }
        }
    }

    [Fact]
    public void The_floating_bus_has_what_the_SCLD_fetches_in_its_mode()
    {
        const byte RenderPhaseBorderFetchPixel = 2;
        var machine = Booted();
        machine.WriteMemory(DisplayFileAddress(0, 0), 0xa5);
        machine.WriteMemory(DisplayFileAddress(0, 0) + 0x2000, 0x5a);
        var fetchTact = Enumerable.Range(14_000, 400).First(tact =>
            machine.GetRenderingPixelAddress(tact) == 0 && machine.GetRenderingPhase(tact) == RenderPhaseBorderFetchPixel);

        // The bus shows a byte fetched 5 T before the read.
        machine.WritePort(0x00ff, 0);
        machine.MoveToFrameTact(fetchTact + 5);
        Assert.Equal(0xa5, machine.ReadFloatingBus());
        machine.WritePort(0x00ff, 1);
        machine.MoveToFrameTact(fetchTact + 5);
        Assert.Equal(0x5a, machine.ReadFloatingBus());
    }

    [Fact]
    public void A_frame_of_mode_changes_allocates_nothing()
    {
        // The reference scenario's program does the same every frame; here one OUT a pass is enough:
        // loop: inc a; and $3f; out ($ff),a; ld (hl),a; inc l; jr loop
        byte[] code = [0x3c, 0xe6, 0x3f, 0xd3, 0xff, 0x77, 0x2c, 0x18, 0xf7];
        var machine = Booted();
        for (var i = 0; i < code.Length; i++)
        {
            machine.WriteMemory(0x8000 + i, code[i]);
        }
        machine.Cpu.PC = 0x8000;
        machine.Cpu.HL = 0x6000;
        machine.Cpu.Iff1 = false;
        machine.Cpu.Halted = false;
        machine.RunFrames(50);

        Allocations.AssertNone(() => machine.RunFrames(32));

        Assert.InRange(machine.Cpu.PC, 0x8000, 0x8009);
    }
}
