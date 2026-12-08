// Ported from the current Klive IDE's test/zxSpectrum/ZxSpectrum128WasmV2Machine.test.ts, commit
// f0f84414ca (ZX Spectrum 128K plan, Q1): the frame, the paging, the shadow screen, the picture
// and the interrupt. The adapter's diagnostics, debug steps and tape upload are the host's.

using Klive.Emulation.Machines.ZxSpectrum128;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum128;

public class MachineTests
{
    [Fact]
    public void Runs_a_frame_of_the_128K_timing()
    {
        var machine = Sp128TestHelpers.Create();

        Assert.Equal(70908, machine.TactsInFrame);
        Assert.Equal(3546900, machine.BaseClockFrequency);
        Assert.Equal(311, machine.RasterLines);
        Assert.Equal(228, machine.ScreenLineTime);
        Assert.Equal(35, machine.InterruptTacts);
        Assert.Equal(2, machine.UlaFetchDelay);
        Assert.Equal(352, machine.ScreenWidth);
        Assert.Equal(287, machine.ScreenHeight);
        Assert.Equal(0, machine.PixelBufferStartOffset);
        Assert.Equal(0, machine.SelectedRom);
        Assert.Equal(0, machine.SelectedBank);
        Assert.Equal(5, machine.ScreenBank);

        machine.ExecuteFrame();

        Assert.Equal(1, machine.Frames);
        Assert.NotEqual(0, machine.ProgramCounter);
        Assert.Equal(machine.TactsInFrame, machine.Tacts);
    }

    [Fact]
    public void Routes_paged_memory_and_the_shadow_screen()
    {
        var machine = Sp128TestHelpers.Create(Sp128TestHelpers.TestRom(0x10), Sp128TestHelpers.TestRom(0x11));

        machine.WriteMemory(0x4000, 0x42);
        machine.WriteMemory(0xc000, 0x99);
        Assert.Equal(0x42, machine.ReadMemory(0x4000));
        Assert.Equal(0x99, machine.ReadMemory(0xc000));
        Assert.Equal(0x42, machine.ReadScreenMemory(0));
        Assert.Equal(0x42, machine.ReadRamBank(5, 0));
        Assert.Equal(0x99, machine.ReadRamBank(0, 0));
        Assert.Equal(0x10, machine.ReadRomBank(0, 0));
        Assert.Equal(0x11, machine.ReadRomBank(1, 0));

        machine.WriteRamBank(3, 0, 0x33);
        machine.WriteRamBank(7, 0, 0x77);
        machine.WritePort(0x7ffd, 0x1b);

        Assert.Equal(3, machine.SelectedBank);
        Assert.Equal(1, machine.SelectedRom);
        Assert.True(machine.UseShadowScreen);
        Assert.Equal(7, machine.ScreenBank);
        Assert.Equal(0x1b, machine.Port7ffd);
        Assert.Equal(0x11, machine.ReadMemory(0x0000));
        Assert.Equal(0x33, machine.ReadMemory(0xc000));
        Assert.Equal(0x77, machine.ReadScreenMemory(0));
        // Bank 5 stays at $4000 whatever the ULA shows.
        Assert.Equal(0x42, machine.ReadMemory(0x4000));
    }

    [Fact]
    public void A_bank_paged_in_twice_is_one_memory()
    {
        var machine = Sp128TestHelpers.Create();

        machine.WritePort(0x7ffd, 0x05);
        machine.WriteMemory(0xc000, 0x55);
        Assert.Equal(0x55, machine.ReadMemory(0x4000));

        machine.WritePort(0x7ffd, 0x02);
        machine.WriteMemory(0x8001, 0x22);
        Assert.Equal(0x22, machine.ReadMemory(0xc001));
    }

    [Fact]
    public void The_ROM_slot_takes_no_writes()
    {
        var machine = Sp128TestHelpers.Create(Sp128TestHelpers.TestRom(0x10));

        machine.WriteMemory(0x0000, 0xaa);

        Assert.Equal(0x10, machine.ReadMemory(0x0000));
    }

    [Fact]
    public void Bit_5_locks_the_paging_until_a_reset()
    {
        var machine = Sp128TestHelpers.Create();

        machine.WritePort(0x7ffd, 0x23);
        Assert.Equal(3, machine.SelectedBank);
        Assert.False(machine.PagingEnabled);

        machine.WritePort(0x7ffd, 0x14);
        Assert.Equal(3, machine.SelectedBank);
        Assert.Equal(0, machine.SelectedRom);

        machine.Reset();
        Assert.True(machine.PagingEnabled);
        Assert.Equal(0, machine.SelectedBank);
        machine.WritePort(0x7ffd, 0x14);
        Assert.Equal(4, machine.SelectedBank);
        Assert.Equal(1, machine.SelectedRom);
    }

    [Theory]
    [InlineData(0x7ffd, true)]
    [InlineData(0x3ffd, false)]
    [InlineData(0x7fff, false)]
    [InlineData(0x4001, true)]
    [InlineData(0xfffd, false)]
    public void Decodes_7FFD_by_A15_and_A1(int port, bool pages)
    {
        var machine = Sp128TestHelpers.Create();

        machine.WritePort(port, 0x01);

        Assert.Equal(pages ? 1 : 0, machine.SelectedBank);
    }

    [Fact]
    public void A_hard_reset_clears_every_RAM_bank()
    {
        var machine = Sp128TestHelpers.Create();
        for (var bank = 0; bank < 8; bank++)
        {
            machine.WriteRamBank(bank, 0x1234, (byte)(bank + 1));
        }

        machine.Reset();
        Assert.Equal(8, machine.ReadRamBank(7, 0x1234));

        machine.HardReset();
        for (var bank = 0; bank < 8; bank++)
        {
            Assert.Equal(0, machine.ReadRamBank(bank, 0x1234));
        }
    }

    [Fact]
    public void Refreshes_the_picture_during_a_frame()
    {
        var machine = Sp128TestHelpers.Create();
        machine.WritePort(0xfe, 0x01);
        machine.WriteMemory(0x4000, 0x80);
        machine.WriteMemory(0x5800, 0x47);

        var width = machine.ScreenWidth;
        var displayPixel = (48 * width) + 48;
        Assert.Equal(0xff000000u, machine.PixelBuffer[displayPixel]);

        machine.ExecuteFrame();

        Assert.Contains(0xffaa0000u, machine.PixelBuffer[..(width * 2)].ToArray());
        Assert.Equal(0xffffffffu, machine.PixelBuffer[displayPixel]);
        Assert.Equal(0xff000000u, machine.PixelBuffer[displayPixel + 1]);
    }

    [Fact]
    public void The_shadow_screen_shows_bank_7()
    {
        var machine = Sp128TestHelpers.Create();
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
    public void The_interrupt_lasts_35_tacts_and_the_ROM_can_poll_the_keyboard()
    {
        // EI, then NOPs: the CPU takes the frame's interrupt and runs on.
        var machine = Sp128TestHelpers.Create(Sp128TestHelpers.TestRom(0xfb, 0x00, 0x00));
        machine.SetKeyStatus(0, true);

        machine.ExecuteFrame();

        Assert.True(machine.InterruptsRaised > 0);
        Assert.NotEqual(0, machine.ProgramCounter);
        Assert.Equal(0xbe, machine.ReadPort(0xfefe));

    }

    [Theory]
    [InlineData(0, true)]
    [InlineData(34, true)]
    [InlineData(35, false)]
    public void The_INT_line_is_active_for_the_frame_s_first_35_tacts(int frameTact, bool active)
    {
        // DI, then NOPs: the line goes active and inactive with no interrupt taken.
        var machine = Sp128TestHelpers.Create(Sp128TestHelpers.TestRom(0xf3));
        machine.ExecuteInstruction();

        machine.SetTacts(machine.NextFrameStartTact + frameTact);
        machine.ExecuteInstruction();

        Assert.Equal(active, machine.InterruptLineActive);
    }

    [Fact]
    public void Ports_with_A5_to_A7_low_read_FF_and_others_the_floating_bus()
    {
        var machine = Sp128TestHelpers.Create();
        machine.WriteRamBank(5, 0x0000, 0x5a);
        machine.WriteRamBank(7, 0x0000, 0xa5);

        var fetchTact = FirstPixelFetchTact(machine);
        machine.SetTacts(machine.NextFrameStartTact + fetchTact + 3);
        Assert.Equal(0x5a, machine.ReadPort(0x40ff));
        Assert.Equal(0xff, machine.ReadPort(0x401f));

        machine.WritePort(0x7ffd, 0x08);
        Assert.Equal(0xa5, machine.ReadPort(0x40ff));

        // In the border the ULA fetches nothing.
        machine.SetTacts(machine.NextFrameStartTact + 3);
        Assert.Equal(0xff, machine.ReadPort(0x40ff));
    }

    /* The first frame tact at which the ULA fetches the bitmap of $4000 */
    private static int FirstPixelFetchTact(ZxSpectrum128Machine machine)
    {
        for (var tact = 0; tact < machine.TactsInFrame; tact++)
        {
            var phase = machine.GetRenderingPhase(tact);
            if (phase == 2 && machine.GetRenderingPixelAddress(tact) == 0)
            {
                return tact;
            }
        }
        throw new InvalidOperationException("The ULA never fetches $4000.");
    }
}
