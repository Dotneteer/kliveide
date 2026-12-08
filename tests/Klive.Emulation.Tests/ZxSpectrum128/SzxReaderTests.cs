using Klive.Emulation.Machines.ZxSpectrum128;
using Klive.Emulation.Tests.SpectrumKit;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum128;

/// <summary>The test-only SZX reader (ZX Spectrum 128K plan, Q3) on the Butler Timing Tests 128K.</summary>
public class SzxReaderTests
{
    private static byte[] TimingTests128K() => File.ReadAllBytes(Path.Combine(
        KitSession.KitFolder,
        "timing-tests-128k",
        "ZX Spectrum Timing Tests - 128K v1.0 (2015-03-30)(Butler, Richard; Butler, Tim)[!].szx"));

    [Fact]
    public void The_snapshot_gives_the_machine_its_registers_paging_and_RAM()
    {
        var machine = new ZxSpectrum128Machine();

        SzxReader.Load(machine, TimingTests128K());

        Assert.Equal((0x15e8, 0xff3e, 1), (machine.Cpu.PC, machine.Cpu.SP, machine.Cpu.InterruptMode));
        // $7FFD = $30: ROM 1, bank 0 at $C000, the normal screen, the paging locked.
        Assert.Equal((0x30, 1, 0, 5), (machine.Port7ffd, machine.SelectedRom, machine.SelectedBank, machine.ScreenBank));
        Assert.Equal(0, machine.BorderColor);
        // The 48 BASIC's system variables are in bank 5: ERR_SP points into the RAM.
        var errSp = machine.ReadRamBank(5, 0x1c3d) | (machine.ReadRamBank(5, 0x1c3e) << 8);
        Assert.InRange(errSp, 0x5c00, 0xffff);
    }

    [Fact]
    public void A_block_the_reader_does_not_know_fails()
    {
        byte[] unknown = [(byte)'X', (byte)'Y', (byte)'Z', (byte)'W', 0, 0, 0, 0];

        var e = Assert.Throws<InvalidDataException>(() => SzxReader.Load(new ZxSpectrum128Machine(), [.. TimingTests128K(), .. unknown]));

        Assert.Contains("XYZW", e.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_snapshot_of_another_machine_fails()
    {
        var file = TimingTests128K();
        file[6] = 1;

        Assert.Throws<InvalidDataException>(() => SzxReader.Load(new ZxSpectrum128Machine(), file));
    }
}
