// What the port adds to the C core (ZX80 and ZX81 plan, A1, Q2): the silent sound, and no allocations.

using Klive.Emulation.Machines.Zx8081;
using Xunit;

namespace Klive.Emulation.Tests.Zx8081;

public class Zx8081MachineTests
{
    [Theory]
    [InlineData(false, 44100, 50)]
    [InlineData(false, 48000, 50)]
    [InlineData(true, 44100, 60)]
    public void The_sound_is_silence_at_the_hosts_rate(bool isNtsc, int rate, int framesASecond)
    {
        var machine = new Zx8081Machine(Zx8081Model.Zx81(isNtsc: isNtsc));
        machine.SetAudioSampleRate(rate);
        var pairs = 0;
        for (var i = 0; i < framesASecond * 2; i++)
        {
            machine.ExecuteFrame();
            Assert.Equal(-1, machine.AudioSamples.IndexOfAnyExcept((short)0));
            pairs += machine.AudioSamples.Length / 2;
        }

        // An NTSC frame is not quite a 60th of a second.
        Assert.InRange(pairs, (rate * 2) - 1, (rate * 2) + 2);
    }

    [Fact]
    public void Running_allocates_nothing()
    {
        var session = new Zx8081Session().Boot();

        Allocations.AssertNone(session.Machine.ExecuteFrame);
    }

    [Theory]
    [InlineData(1, 0x4400, 0x4000)]
    [InlineData(16, 0x8000, 0x4000)]
    public void The_RAM_echoes_over_the_upper_memory(int ramKb, int echo, int address)
    {
        var machine = new Zx8081Machine(Zx8081Model.Zx81(ramKb));

        machine.WriteMemory(echo + 0x123, 0x5a);

        Assert.Equal(0x5a, machine.ReadMemory(address + 0x123));
    }

    [Fact]
    public void The_64K_model_has_RAM_from_2000_and_no_echo()
    {
        var machine = new Zx8081Machine(Zx8081Model.Zx81(64));

        machine.CpuWriteMemory(0x2000, 1);
        machine.CpuWriteMemory(0xa000, 2);
        machine.CpuWriteMemory(0x1fff, 3);

        Assert.Equal(1, machine.ReadMemory(0x2000));
        Assert.Equal(2, machine.ReadMemory(0xa000));
        Assert.NotEqual(3, machine.ReadMemory(0x1fff));
    }

    [Fact]
    public void Another_model_is_another_ROM_and_memory()
    {
        var machine = new Zx8081Machine();
        var zx81 = machine.ReadMemory(0x0001);

        machine.HardReset(Zx8081Model.Zx80());

        Assert.NotEqual(zx81, machine.ReadMemory(0x0001));
        // The 4K ROM is there four times.
        Assert.Equal(machine.ReadMemory(0x0123), machine.ReadMemory(0x3123));
        Assert.Throws<ArgumentOutOfRangeException>(() => machine.HardReset(Zx8081Model.Zx81(2)));
    }

    [Fact]
    public void The_keyboard_is_the_lines_the_address_selects()
    {
        var machine = new Zx8081Machine();
        machine.SetKeyStatus(Zx8081Session.Shift, true);
        machine.SetKeyStatus(39, true);

        Assert.Equal(0x1e, machine.ReadPort(0xfefe) & 0x1f);
        Assert.Equal(0x0f, machine.ReadPort(0x7ffe) & 0x1f);
        Assert.Equal(0x0e, machine.ReadPort(0x00fe) & 0x1f);
        Assert.Equal(0xff, machine.ReadPort(0xfeff));

        machine.SetKeyStatus(39, false);
        Assert.Equal(0x1f, machine.ReadPort(0x7ffe) & 0x1f);
    }
}
