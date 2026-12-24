// The current Klive IDE's test/zx8081-hw/ula-timing.test.ts (ZX80 and ZX81 plan, Q2).

using Klive.Emulation.Machines.Zx8081;
using Xunit;
using static Klive.Emulation.Tests.Zx8081.Zx8081Session;

namespace Klive.Emulation.Tests.Zx8081;

public class UlaTimingTests
{
    [Fact]
    public void A_PAL_machine_sends_a_frame_every_311_lines()
    {
        var session = new Zx8081Session().Boot();
        var before = session.Machine.TvFrames;

        session.Run(100);

        // 100 machine frames of 65,000 T are 100.97 TV frames of 311 x 207 T.
        Assert.InRange(session.Machine.TvFrames - before, 100, 101);
        Assert.Equal(311, session.Machine.LastFrameLines);
        Assert.Equal(0x40, session.Machine.ReadPort(0xfefe) & 0x40);
    }

    [Fact]
    public void An_NTSC_machine_reads_bit_6_low_and_sends_263_lines()
    {
        var session = new Zx8081Session(Zx8081Model.Zx81(isNtsc: true)).Boot().Run(60);

        // MARGIN, which the ROM sets from the port's bit 6.
        Assert.Equal(31, session.Machine.ReadMemory(0x4028));
        Assert.Equal(263, session.Machine.LastFrameLines);
        Assert.Equal(240, session.Machine.ScreenHeight);
        Assert.Equal(352 * 240, session.Machine.PixelBuffer.Length);
        Assert.Equal(0, session.Machine.ReadPort(0xfefe) & 0x40);
    }

    [Fact]
    public void Each_line_of_the_picture_is_207_tacts()
    {
        var machine = new Zx8081Session().Boot().Machine;
        var entries = new List<long>();
        while (entries.Count < 400)
        {
            machine.ExecuteInstruction();
            if (machine.ProgramCounter == 0x0038)
            {
                entries.Add(machine.Tacts);
            }
        }

        var lines = entries.Zip(entries.Skip(1), (a, b) => b - a).Where(gap => gap < 300).ToList();

        Assert.True(lines.Count > 300);
        Assert.All(lines, gap => Assert.Equal(207, gap));
    }

    [Fact]
    public void The_picture_starts_at_the_same_tact_of_its_line_while_a_program_runs()
    {
        // The NMIs interrupt instructions of every length: 10 LET A=RND, 20 GOTO 10.
        var session = new Zx8081Session().Boot().Type("10LA=").Chord(Shift, NewLine).Type("T\n").Run(50)
            .Type("20G10\n").Run(50).Type("R\n").Run(20);
        var machine = session.Machine;
        Assert.Equal("", session.Row(23));
        // The display routine jumps into the display file's upper echo once a picture.
        var start = session.PeekWord(0x400c) | 0x8000;
        var timers = new List<int>();
        var last = -1_000_000L;
        while (timers.Count < 8)
        {
            machine.ExecuteInstruction();
            if (machine.ProgramCounter == start)
            {
                if (machine.Tacts - last > 10_000)
                {
                    timers.Add(machine.Hcounter);
                }
                last = machine.Tacts;
            }
        }

        Assert.Single(timers.Distinct());
    }

    [Fact]
    public void WAIT_holds_the_NMI_that_ends_a_HALT_to_the_end_of_HSYNC()
    {
        var machine = new Zx8081Session().Boot().Machine;
        // The HALTs are reached after code of different lengths.
        byte[] code =
        [
            0xf3, // di
            0xd3, 0xfe, // out (#fe),a: the NMI generator on
            0x76, // loop: halt
            0x00, // nop
            0x76, // halt
            0xe3, 0xe3, // ex (sp),hl twice
            0x76, // halt
            0xdd, 0x23, // inc ix
            0x3a, 0x00, 0x40, // ld a,(#4000)
            0x18, 0xf3, // jr loop
        ];
        for (var i = 0; i < code.Length; i++)
        {
            machine.WriteMemory(0x6000 + i, code[i]);
        }
        machine.Cpu.PC = 0x6000;
        // A' counts the blank lines in the ROM's NMI handler: from $80 it returns at once.
        machine.Cpu.AFAlt = 0x8000;
        var timers = new List<int>();
        while (timers.Count < 60)
        {
            machine.ExecuteInstruction();
            if (machine.ProgramCounter == 0x0066)
            {
                timers.Add(machine.Hcounter);
            }
        }

        Assert.Single(timers.Distinct());
    }

    [Fact]
    public void The_picture_is_the_same_for_100_frames()
    {
        var session = new Zx8081Session().Boot().Type("P\"JITTER\"\n").Run(50);
        var picture = session.Machine.PixelBuffer.ToArray();

        for (var i = 0; i < 100; i++)
        {
            session.Run(1);
            Assert.True(session.Machine.PixelBuffer.SequenceEqual(picture), $"The picture of frame {i + 1} differs");
        }
    }
}
