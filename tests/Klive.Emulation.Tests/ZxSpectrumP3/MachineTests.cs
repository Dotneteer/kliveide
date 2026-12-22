// Ported from the current Klive IDE's test/zxSpectrum/ZxSpectrumP3eWasmV2Machine.test.ts, commit
// 9189b86a72 (ZX Spectrum +2A/+3 plan, Q1): the frame, the picture, the keyboard and the sound; and
// tests of the paging, the ports and the floating bus from spp3e.c, which that IDE has none for. The
// disks come with the floppy controller, and the adapter's part is the host's.

using Klive.Emulation.Machines.ZxSpectrumP3;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrumP3;

public class MachineTests
{
    [Fact]
    public void Runs_a_frame_of_the_gate_array_s_timing()
    {
        var machine = SpP3TestHelpers.Create();

        Assert.Equal(70908, machine.TactsInFrame);
        Assert.Equal(3546900, machine.BaseClockFrequency);
        Assert.Equal(311, machine.RasterLines);
        Assert.Equal(228, machine.ScreenLineTime);
        Assert.Equal(32, machine.InterruptTacts);
        Assert.Equal(5, machine.UlaFetchDelay);
        Assert.Equal(352, machine.ScreenWidth);
        Assert.Equal(287, machine.ScreenHeight);
        Assert.Equal(0, machine.PixelBufferStartOffset);

        machine.ExecuteFrame();

        Assert.Equal(1, machine.Frames);
        Assert.NotEqual(0, machine.ProgramCounter);
        Assert.Equal(machine.TactsInFrame, machine.Tacts);
    }

    [Theory]
    [InlineData(0, true)]
    [InlineData(31, true)]
    [InlineData(32, false)]
    public void The_INT_line_is_active_for_the_frame_s_first_32_tacts(int frameTact, bool active)
    {
        // DI, then NOPs: the line goes active and inactive with no interrupt taken.
        var machine = SpP3TestHelpers.Create(SpP3TestHelpers.TestRom(0xf3));
        machine.ExecuteInstruction();

        machine.SetTacts(machine.NextFrameStartTact + frameTact);
        machine.ExecuteInstruction();

        Assert.Equal(active, machine.InterruptLineActive);
    }

    [Fact]
    public void A_clock_multiplier_puts_more_tacts_in_a_frame()
    {
        var machine = SpP3TestHelpers.Create();

        machine.TargetClockMultiplier = 2;
        machine.ExecuteFrame();

        Assert.Equal(2, machine.ClockMultiplier);
        Assert.Equal(1, machine.Frames);
        // The last instruction can end after the frame does.
        Assert.InRange(machine.Tacts, 2 * machine.TactsInFrame, (2 * machine.TactsInFrame) + 12);
    }

    /* $7FFD bit 4 is the ROM's low bit, $1FFD bit 2 its high bit */
    [Theory]
    [InlineData(0x00, 0x00, 0)]
    [InlineData(0x10, 0x00, 1)]
    [InlineData(0x00, 0x04, 2)]
    [InlineData(0x10, 0x04, 3)]
    public void Two_ports_select_the_ROM_in_either_order(byte port7ffd, byte port1ffd, int rom)
    {
        foreach (var lowFirst in new[] { true, false })
        {
            var machine = WithMarkedMemory();
            machine.WritePort(lowFirst ? 0x7ffd : 0x1ffd, lowFirst ? port7ffd : port1ffd);
            machine.WritePort(lowFirst ? 0x1ffd : 0x7ffd, lowFirst ? port1ffd : port7ffd);

            Assert.Equal(rom, machine.SelectedRom);
            Assert.Equal(0x10 + rom, machine.ReadMemory(0x0000));
        }
    }

    [Fact]
    public void Port_7FFD_pages_the_top_bank_and_the_shadow_screen()
    {
        var machine = WithMarkedMemory();

        machine.WritePort(0x7ffd, 0x0b);

        Assert.Equal(3, machine.SelectedBank);
        Assert.Equal(7, machine.ScreenBank);
        Assert.Equal(new byte[] { 0x10, 5, 2, 3 }, Slots(machine));
        Assert.Equal(7, machine.ReadScreenMemory(0));
    }

    [Theory]
    [InlineData(0x01, new byte[] { 0, 1, 2, 3 })]
    [InlineData(0x03, new byte[] { 4, 5, 6, 7 })]
    [InlineData(0x05, new byte[] { 4, 5, 6, 3 })]
    [InlineData(0x07, new byte[] { 4, 7, 6, 3 })]
    public void Port_1FFD_pages_the_all_RAM_layouts(byte value, byte[] banks)
    {
        var machine = WithMarkedMemory();

        machine.WritePort(0x1ffd, value);

        Assert.True(machine.InSpecialPagingMode);
        Assert.Equal(banks, Slots(machine));
        // Slot 0 is RAM, so it takes writes.
        machine.WriteMemory(0x0001, 0xaa);
        Assert.Equal(0xaa, machine.ReadRamBank(banks[0], 1));

        machine.WritePort(0x1ffd, 0x00);
        Assert.Equal(new byte[] { 0x10, 5, 2, 0 }, Slots(machine));
    }

    [Fact]
    public void A_ROM_takes_no_writes()
    {
        var machine = WithMarkedMemory();

        machine.WriteMemory(0x0000, 0xaa);

        Assert.Equal(0x10, machine.ReadMemory(0x0000));
    }

    [Theory]
    [InlineData(0x7ffd, true, false)]
    [InlineData(0x4001, true, false)]
    [InlineData(0x7fff, false, false)]
    [InlineData(0x1ffd, false, true)]
    [InlineData(0x1001, false, true)]
    [InlineData(0x2ffd, false, false)]
    [InlineData(0x3ffd, false, false)]
    [InlineData(0x0ffd, false, false)]
    [InlineData(0x1fff, false, false)]
    public void Decodes_the_paging_ports(int port, bool is7ffd, bool is1ffd)
    {
        var machine = SpP3TestHelpers.Create();

        machine.WritePort(port, 0x02);

        Assert.Equal(is7ffd ? 0x02 : 0, machine.Port7ffd);
        Assert.Equal(is1ffd ? 0x02 : 0, machine.Port1ffd);
    }

    /* The C core locks $7FFD alone; whether the real machine locks $1FFD too is the plan's Q-C */
    [Fact]
    public void Bit_5_locks_7FFD_alone_until_a_reset()
    {
        var machine = WithMarkedMemory();

        machine.WritePort(0x7ffd, 0x23);
        machine.WritePort(0x7ffd, 0x14);
        Assert.False(machine.PagingEnabled);
        Assert.Equal(3, machine.SelectedBank);
        Assert.Equal(0, machine.SelectedRom);

        machine.WritePort(0x1ffd, 0x04);
        Assert.Equal(2, machine.SelectedRom);

        machine.Reset();
        Assert.True(machine.PagingEnabled);
        Assert.Equal(0, machine.Port1ffd);
        Assert.Equal(new byte[] { 0x10, 5, 2, 0 }, Slots(machine));
    }

    [Fact]
    public void Port_1FFD_bit_3_runs_the_disk_motor()
    {
        var machine = SpP3TestHelpers.Create();

        machine.WritePort(0x1ffd, 0x08);
        Assert.True(machine.DiskMotorOn);

        machine.WritePort(0x1ffd, 0x00);
        Assert.False(machine.DiskMotorOn);
    }

    [Fact]
    public void The_disk_ports_read_FF_without_a_drive()
    {
        var machine = SpP3TestHelpers.Create();
        LeaveOnTheBus(machine, 0x42);

        Assert.Equal(0xff, machine.ReadPort(0x2ffd));
        Assert.Equal(0xff, machine.ReadPort(0x3ffd));
    }

    [Fact]
    public void A_hard_reset_clears_every_RAM_bank_and_a_reset_none()
    {
        var machine = WithMarkedMemory();

        machine.Reset();
        Assert.Equal(7, machine.ReadRamBank(7, 0));

        machine.HardReset();
        for (var bank = 0; bank < 8; bank++)
        {
            Assert.Equal(0, machine.ReadRamBank(bank, 0));
        }
        Assert.Equal(0x13, machine.ReadRomBank(3, 0));
    }

    [Fact]
    public void Refreshes_the_picture_during_a_frame()
    {
        var machine = SpP3TestHelpers.Create();
        machine.WritePort(0xfe, 0x01);
        machine.WriteMemory(0x4000, 0x80);
        machine.WriteMemory(0x5800, 0x47);
        Assert.Equal(0x80, machine.ReadScreenMemory(0));

        machine.ExecuteFrame();

        var width = machine.ScreenWidth;
        var displayPixel = (48 * width) + 48;
        Assert.Contains(0xffaa0000u, machine.PixelBuffer[..(width * 2)].ToArray());
        Assert.Equal(0xffffffffu, machine.PixelBuffer[displayPixel]);
        Assert.Equal(0xff000000u, machine.PixelBuffer[displayPixel + 1]);
    }

    /* The bank the gate array shows, whatever slot the write goes through */
    [Fact]
    public void The_shadow_screen_shows_bank_7()
    {
        var machine = SpP3TestHelpers.Create();
        machine.WriteRamBank(5, 0x1800, 0x47);
        machine.WriteRamBank(7, 0x0000, 0x80);
        machine.WriteRamBank(7, 0x1800, 0x47);
        var displayPixel = (48 * machine.ScreenWidth) + 48;

        machine.ExecuteFrame();
        Assert.Equal(0xff000000u, machine.PixelBuffer[displayPixel]);

        machine.WritePort(0x7ffd, 0x08);
        machine.ExecuteFrame();
        Assert.Equal(0xffffffffu, machine.PixelBuffer[displayPixel]);
    }

    [Fact]
    public void Reads_the_keyboard()
    {
        var machine = SpP3TestHelpers.Create();

        machine.SetKeyStatus(0, true);
        Assert.Equal(0xbe, machine.ReadPort(0xfefe));

        machine.SetKeyStatus(0, false);
        machine.SetKeyStatus(6, true);
        machine.ExecuteFrame();
        Assert.Equal(0xbf, machine.ReadPort(0xfefe));
        Assert.Equal(0xbd, machine.ReadPort(0xfdfe));
    }

    /* A ULA's bit 6 follows the EAR output; the gate array's is 0 with no tape playing */
    [Fact]
    public void Port_FE_s_bit_6_ignores_the_EAR_output()
    {
        var machine = SpP3TestHelpers.Create();

        machine.WritePort(0xfe, 0x10);

        Assert.Equal(0xbf, machine.ReadPort(0xfefe));
    }

    [Fact]
    public void The_beeper_makes_samples_at_the_set_rate()
    {
        var machine = SpP3TestHelpers.Create();
        machine.SetAudioSampleRate(1000);
        machine.WritePort(0x00fe, 0x18);

        machine.ExecuteFrame();

        var samples = machine.AudioSamples.ToArray();
        Assert.InRange(samples.Length, 2 * 19, 2 * 20);
        Assert.Contains(samples, s => Math.Abs(s / 32768.0) > 0.001);
        Assert.All(Enumerable.Range(0, samples.Length / 2), i => Assert.Equal(samples[2 * i], samples[(2 * i) + 1]));
    }

    [Fact]
    public void The_floating_bus_gives_the_last_contended_byte_with_bit_0_set()
    {
        var machine = SpP3TestHelpers.Create();
        LeaveOnTheBus(machine, 0x42);

        // The gate array fetches nothing in the border.
        machine.SetTacts(machine.NextFrameStartTact + 3);

        Assert.Equal(0x43, machine.ReadPort(0x0ffd));
        // A1 high is no floating bus port, nor is one with A5 to A7 low.
        Assert.Equal(0xff, machine.ReadPort(0x0fff));
        Assert.Equal(0xff, machine.ReadPort(0x0f1d));
        // A byte through memory that is not contended leaves the bus as it is.
        machine.CpuWriteMemory(0x8000, 0x24);
        Assert.Equal(0x43, machine.ReadPort(0x0ffd));

        machine.WritePort(0x7ffd, 0x20);
        Assert.Equal(0xff, machine.ReadPort(0x0ffd));
    }

    [Fact]
    public void The_floating_bus_gives_the_gate_array_s_last_read_while_it_fetches()
    {
        var machine = SpP3TestHelpers.Create();
        for (var offset = 0; offset < 0x1800; offset++)
        {
            machine.WriteRamBank(5, offset, 0x5a);
        }
        for (var offset = 0x1800; offset < 0x1b00; offset++)
        {
            machine.WriteRamBank(5, offset, 0x5a);
        }
        machine.ExecuteFrame();

        var fetchTact = Enumerable.Range(0, machine.TactsInFrame)
            .First(tact => machine.GetRenderingPhase(tact) == 2 && machine.GetRenderingPixelAddress(tact) == 0);
        machine.SetTacts(machine.NextFrameStartTact + fetchTact + 228 + 3);

        Assert.Equal(0x5a, machine.ReadPort(0x0ffd));
    }

    /* The IDE's look at the memory must not change what the machine does next (spp3ePeekMemory) */
    [Fact]
    public void The_IDE_s_reads_leave_the_floating_bus_alone()
    {
        var machine = SpP3TestHelpers.Create();
        machine.WriteRamBank(5, 0x2000, 0x24);
        LeaveOnTheBus(machine, 0x42);
        machine.SetTacts(machine.NextFrameStartTact + 3);

        machine.ReadMemory(0x6000);

        Assert.Equal(0x43, machine.ReadPort(0x0ffd));
        machine.CpuReadMemory(0x6000);
        Assert.Equal(0x25, machine.ReadPort(0x0ffd));
    }

    [Fact]
    public void A_hard_reset_makes_another_model()
    {
        var machine = new ZxSpectrumP3Machine();
        var plus3 = new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Amstrad40, 1);
        Assert.Equal(new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Amstrad41, 0), machine.Model);

        machine.HardReset(plus3);

        Assert.Equal(plus3, machine.Model);
        var fresh = new ZxSpectrumP3Machine(plus3);
        for (var offset = 0; offset < 0x4000; offset++)
        {
            Assert.Equal(fresh.ReadRomBank(0, offset), machine.ReadRomBank(0, offset));
        }
        Assert.Throws<ArgumentOutOfRangeException>(() => machine.HardReset(plus3 with { DriveCount = 3 }));
        Assert.Equal(plus3, machine.Model);
    }

    /* A byte through contended memory, as the CPU writes it */
    private static void LeaveOnTheBus(ZxSpectrumP3Machine machine, byte value) => machine.CpuWriteMemory(0x7000, value);

    /* ROM n starts with $10 + n, and bank n with n */
    private static ZxSpectrumP3Machine WithMarkedMemory()
    {
        var machine = SpP3TestHelpers.Create(
            SpP3TestHelpers.TestRom(0x10), SpP3TestHelpers.TestRom(0x11), SpP3TestHelpers.TestRom(0x12), SpP3TestHelpers.TestRom(0x13));
        for (var bank = 0; bank < 8; bank++)
        {
            machine.WriteRamBank(bank, 0, (byte)bank);
        }
        return machine;
    }

    private static byte[] Slots(ZxSpectrumP3Machine machine) =>
        [machine.ReadMemory(0x0000), machine.ReadMemory(0x4000), machine.ReadMemory(0x8000), machine.ReadMemory(0xc000)];
}
