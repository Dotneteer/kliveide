// ZX Spectrum +2A/+3 plan, F3: nothing allocates in a frame, while the machine pages by both ports,
// writes the AY, reads the floating bus, switches the screen and samples the sound.

using System.Text.Json;
using Klive.Emulation.Machines.ZxSpectrumP3;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrumP3;

public class AllocationTests
{
    [Fact]
    public void A_frame_of_paging_AY_writes_and_sound_allocates_nothing()
    {
        // The paging exercise (build/spp3-reference.mjs assembles it): every frame it pages
        // the ROMs, the banks and the all-RAM layouts, writes the AY and the beeper, and reads the
        // floating bus.
        var file = Path.Combine(AppContext.BaseDirectory, "ZxSpectrumP3", "Reference", "paging-exercise.json");
        var program = JsonDocument.Parse(File.ReadAllText(file)).RootElement.GetProperty("program");
        var bytes = program.GetProperty("bytes").EnumerateArray().Select(b => (byte)b.GetInt32()).ToArray();

        var machine = new ZxSpectrumP3Machine();
        machine.SetAudioSampleRate(48_000);
        machine.SetAudioTapsEnabled(true);
        for (var frame = 0; frame < 150; frame++)
        {
            machine.ExecuteFrame();
        }
        machine.InitCode(bytes, program.GetProperty("address").GetInt32());
        foreach (var bank in program.GetProperty("banks").EnumerateArray())
        {
            var offset = bank.GetProperty("offset").GetInt32();
            foreach (var value in bank.GetProperty("bytes").EnumerateArray())
            {
                machine.WriteRamBank(bank.GetProperty("bank").GetInt32(), offset++, (byte)value.GetInt32());
            }
        }
        machine.Cpu.PC = (ushort)program.GetProperty("pc").GetInt32();

        // The JIT settles first; then a full round of banks and all-RAM layouts, twice.
        for (var frame = 0; frame < 50; frame++)
        {
            machine.ExecuteFrame();
        }
        Allocations.AssertNone(() =>
        {
            for (var frame = 0; frame < 32; frame++)
            {
                machine.ExecuteFrame();
            }
        });

        Assert.Equal(0x3e, machine.GetAyRegisterValue(7));
    }

    [Fact]
    public void Reading_and_writing_a_disk_allocates_nothing()
    {
        var fdc = new FdcSession("plus3-format0");
        var machine = fdc.Machine;
        ReadTrackZero(machine);
        WriteSector(machine);
        machine.TakeDiskChanges(0);
        var bytes = 0;

        Allocations.AssertNone(
            () =>
            {
                bytes = 0;
                for (var i = 0; i < 10; i++)
                {
                    bytes += ReadTrackZero(machine);
                    Assert.Null(machine.TakeDiskChanges(0));
                    machine.ExecuteFrame();
                }
                WriteSector(machine);
            },
            // Taking the written sector copies it, so that is not measured.
            betweenRounds: () => machine.TakeDiskChanges(0));

        Assert.Equal(10 * 9 * 512, bytes);
        Assert.NotNull(machine.TakeDiskChanges(0));
    }

    private static void WriteSector(ZxSpectrumP3Machine machine)
    {
        foreach (var b in (ReadOnlySpan<byte>)[0x45, 0x00, 0, 0, 1, 2, 1, 0x2a, 0xff])
        {
            machine.WritePort(FdcSession.DataPort, b);
        }
        while (machine.Fdc.Phase == Upd765Phase.Execution)
        {
            machine.WritePort(FdcSession.DataPort, 0x5a);
        }
        while (machine.Fdc.Phase == Upd765Phase.Result)
        {
            machine.ReadPort(FdcSession.DataPort);
        }
    }

    /* READ DATA of the nine sectors, and its result; how many bytes came from the disk */
    private static int ReadTrackZero(ZxSpectrumP3Machine machine)
    {
        foreach (var b in (ReadOnlySpan<byte>)[0x46, 0x00, 0, 0, 1, 2, 9, 0x2a, 0xff])
        {
            machine.WritePort(FdcSession.DataPort, b);
        }
        var bytes = 0;
        while (machine.Fdc.Phase == Upd765Phase.Execution)
        {
            machine.ReadPort(FdcSession.DataPort);
            bytes++;
        }
        while (machine.Fdc.Phase == Upd765Phase.Result)
        {
            machine.ReadPort(FdcSession.DataPort);
        }
        return bytes;
    }
}
