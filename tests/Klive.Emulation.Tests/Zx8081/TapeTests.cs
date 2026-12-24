// The current Klive IDE's test/zx8081-hw/tape.test.ts, tape-save.test.ts and zx80.test.ts's tapes (ZX80 and
// ZX81 plan, Q2).

using Klive.Emulation.Machines.Zx8081;
using Klive.Emulation.Media;
using Xunit;
using static Klive.Emulation.Tests.Zx8081.Zx8081Session;

namespace Klive.Emulation.Tests.Zx8081;

public class TapeTests
{
    /* The system variables that change while the ROM runs: they differ with the time a load or a save takes */
    private static readonly HashSet<int> _volatile =
    [
        0x400e, 0x400f, 0x4018, 0x4019, 0x401a, 0x401b, 0x401c, 0x4025, 0x4026, 0x4027, 0x4028, 0x4034, 0x4035, 0x4039, 0x403a,
    ];

    [Fact]
    public void A_fast_and_a_real_time_load_end_with_the_same_program()
    {
        var program = Program("minimal.p");
        var fast = new Zx8081Session().Boot().LoadToEnd(program);
        var slow = new Zx8081Session().Boot().LoadToEnd(program, fastLoad: false, maxFrames: 1000);

        // One trap a byte, the name's too, and one for the wait for silence.
        Assert.Equal(program.TapeBytes.Length + 1, fast.Machine.TapeTraps);
        Assert.Equal(0, slow.Machine.TapeTraps);
        Assert.Equal(Stable(Memory(fast, program.Data.Length)), Stable(Memory(slow, program.Data.Length)));
        Assert.Equal("0/0", slow.Row(23));
    }

    [Theory]
    [InlineData("minimal.p")]
    [InlineData("BASE.p")]
    public void A_program_is_in_the_memory_as_in_its_file(string name)
    {
        var program = Program(name);
        var session = new Zx8081Session().Boot().LoadToEnd(program);

        var end = (program.Data[3] | (program.Data[4] << 8)) - 0x4009;
        const int Start = 0x407d - 0x4009;
        Assert.Equal(program.Data[Start..end], Memory(session, end)[Start..]);
        Assert.Equal("0/0", session.Row(23));
    }

    [Fact]
    public void A_1K_program_with_code_in_the_system_variables_loads_on_1K()
    {
        var program = Program("byteForever.p");
        var session = new Zx8081Session(Zx8081Model.Zx81(1)).Boot().Load(program);

        session.RunUntil(() => session.Machine.TapeAtEnd, 200, "The end of the tape");

        Assert.Equal(program.TapeBytes.Length + 1, session.Machine.TapeTraps);
    }

    [Fact]
    public void The_motor_runs_only_in_the_ROMs_LOAD()
    {
        var session = new Zx8081Session().Boot();
        var machine = session.Machine;
        machine.FastLoad = false;
        machine.InsertTape(Program("BASE.p").ToTape());

        session.Run(100);
        Assert.False(machine.TapeMotor);
        Assert.Equal(0, machine.TapePulsePosition);

        session.Type("J\"\"\n").Run(200);
        Assert.True(machine.TapePulsePosition > 0);
        Assert.False(machine.TapeAtEnd);
        Assert.Equal(0, machine.TapeBlockIndex);

        machine.RewindTape();
        Assert.Equal(0, machine.TapePulsePosition);
    }

    [Fact]
    public void The_tape_stays_in_the_deck_over_a_reset_and_goes_back_to_its_start()
    {
        var session = new Zx8081Session().Boot().LoadToEnd(Program("minimal.p"));
        var machine = session.Machine;
        Assert.True(machine.TapeAtEnd);
        Assert.Equal(1, machine.TapeBlockIndex);

        machine.HardReset();

        Assert.Single(machine.TapeBlocks);
        Assert.False(machine.TapeAtEnd);
        machine.EjectTape();
        Assert.Empty(machine.TapeBlocks);
        Assert.True(machine.TapeAtEnd);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void The_ZX80_loads_its_programs(bool fastLoad)
    {
        var program = Program("hi.o");
        var session = new Zx8081Session(Zx8081Model.Zx80()).Boot().LoadToEnd(program, fastLoad, 1000);

        Assert.Equal(fastLoad ? program.TapeBytes.Length : 0, session.Machine.TapeTraps);
        var end = (program.Data[8] | (program.Data[9] << 8)) - 0x4000;
        Assert.Equal(
            program.Data[0x28..end],
            Enumerable.Range(0x4028, end - 0x28).Select(session.Machine.ReadMemory));
    }

    [Fact]
    public void A_save_gives_the_programs_p_file()
    {
        var session = WithProgram();
        var end = session.PeekWord(0x4014);
        var machine = session.Machine;
        Assert.Equal(0, machine.TapeSavedRevision);

        session.Type("S\"PROG\"\n").RunUntil(() => machine.TapeSavedRevision == 1, 100, "The SAVE");

        Assert.Equal("PROG.p", ZxProgramFile.SavedFileName(machine.TapeSavedBlocks[0]));
        Assert.Equal(end - 0x4009, machine.TapeSavedBlocks[1].Length);
        Assert.False(machine.IsSaving);
        Assert.Equal("0/0", session.Run(50).Row(23));

        // It loads into another machine, and runs.
        var file = ZxProgramFile.Read(machine.TapeSavedBlocks[1], "PROG.p");
        var other = new Zx8081Session().Boot().LoadToEnd(file).Type("R\n").Run(50);
        Assert.Equal("HI", other.Row(0));
    }

    [Fact]
    public void A_real_time_save_gives_the_same_file()
    {
        var fast = WithProgram().Type("S\"PROG\"\n");
        fast.RunUntil(() => fast.Machine.TapeSavedRevision == 1, 100, "The fast SAVE");
        var slow = WithProgram();
        slow.Machine.FastLoad = false;
        slow.Type("S\"PROG\"\n").Run(250);
        Assert.Equal(0, slow.Machine.TapeSavedRevision);

        slow.RunUntil(() => slow.Machine.TapeSavedRevision == 1, 2000, "The real-time SAVE");

        Assert.Equal(fast.Machine.TapeSavedBlocks[0], slow.Machine.TapeSavedBlocks[0]);
        Assert.Equal(Stable(fast.Machine.TapeSavedBlocks[1]), Stable(slow.Machine.TapeSavedBlocks[1]));
    }

    [Fact]
    public void BREAK_in_a_save_drops_the_file()
    {
        var session = WithProgram();
        var machine = session.Machine;
        machine.FastLoad = false;
        session.Type("S\"PROG\"\n").Run(50);
        Assert.True(machine.IsSaving);

        machine.SetKeyStatus(Space, true);
        session.Run(10);
        machine.SetKeyStatus(Space, false);
        session.Run(400);

        Assert.Equal(0, machine.TapeSavedRevision);
        Assert.StartsWith("D/", session.Row(23), StringComparison.Ordinal);
    }

    [Fact]
    public void Only_the_ZX80_with_its_own_ROM_takes_the_ZX80s_tapes()
    {
        Assert.Equal(TapeSystem.Zx81, new Zx8081Machine().TapeSystem);
        Assert.Equal(TapeSystem.Zx80, new Zx8081Machine(Zx8081Model.Zx80()).TapeSystem);
        Assert.Equal(TapeSystem.Zx81, new Zx8081Machine(Zx8081Model.Zx80(hasZx81Rom: true)).TapeSystem);
    }

    /* 10 PRINT "HI", and the K cursor back after its listing */
    private static Zx8081Session WithProgram()
    {
        var session = new Zx8081Session().Boot().Type("10P\"HI\"\n");
        return session.RunUntil(() => session.Row(0).Length > 0 && session.HasKCursor(), 200, "The listing").Run(10);
    }

    private static byte[] Memory(Zx8081Session session, int length) =>
        [.. Enumerable.Range(0x4009, length).Select(session.Machine.ReadMemory)];

    private static int[] Stable(byte[] program) =>
        [.. program.Select((b, i) => _volatile.Contains(0x4009 + i) ? -1 : b)];
}
