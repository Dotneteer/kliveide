// ZX Spectrum 128K plan, F3: nothing allocates in a frame, while the machine pages, writes the AY,
// switches the screen and samples the sound. The machine thread's whole frame is held to it in
// Klive.Shell.Tests (MachineControllerTests).

using System.Text.Json;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum128;

public class AllocationTests
{
    [Fact]
    public void A_frame_of_paging_AY_writes_and_sound_allocates_nothing()
    {
        // The golden test's program (build/sp128-reference.mjs assembles it): every frame it pages
        // $7FFD, switches the shadow screen, writes the AY and the beeper, and reads the floating bus.
        var file = Path.Combine(AppContext.BaseDirectory, "ZxSpectrum128", "Reference", "timing-exercise.json");
        var program = JsonDocument.Parse(File.ReadAllText(file)).RootElement.GetProperty("program");
        var bytes = program.GetProperty("bytes").EnumerateArray().Select(b => (byte)b.GetInt32()).ToArray();

        var machine = new Klive.Emulation.Machines.ZxSpectrum128.ZxSpectrum128Machine();
        machine.SetAudioSampleRate(48_000);
        machine.SetAudioTapsEnabled(true);
        for (var frame = 0; frame < 120; frame++)
        {
            machine.ExecuteFrame();
        }
        machine.InitCode(bytes, program.GetProperty("address").GetInt32());
        machine.Cpu.PC = (ushort)program.GetProperty("pc").GetInt32();

        // The JIT settles first; then frames that page between all eight banks.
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
