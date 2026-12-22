// ZX Spectrum +2A/+3 plan, F3: nothing allocates in a frame, while the machine pages by both ports,
// writes the AY, reads the floating bus, switches the screen and samples the sound.

using System.Text.Json;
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

        var machine = new Klive.Emulation.Machines.ZxSpectrumP3.ZxSpectrumP3Machine();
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
        var allocated = GC.GetAllocatedBytesForCurrentThread();
        for (var frame = 0; frame < 32; frame++)
        {
            machine.ExecuteFrame();
        }

        Assert.Equal(0, GC.GetAllocatedBytesForCurrentThread() - allocated);
        Assert.Equal(0x3e, machine.GetAyRegisterValue(7));
    }
}
