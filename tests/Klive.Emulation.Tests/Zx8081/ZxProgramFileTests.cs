// The current Klive IDE's test/zx8081/zx-p-file.test.ts (ZX80 and ZX81 plan, Q2).

using Klive.Emulation.Media;
using Xunit;
using static Klive.Emulation.Tests.Zx8081.Zx8081Session;

namespace Klive.Emulation.Tests.Zx8081;

public class ZxProgramFileTests
{
    [Fact]
    public void A_ZX81_program_goes_on_tape_after_an_empty_name()
    {
        var contents = ProgramBytes("Characters.P");
        var file = ZxProgramFile.Read(contents, "Characters.P");

        Assert.Equal(TapeSystem.Zx81, file.System);
        Assert.Equal([0x80, .. contents], file.TapeBytes);
        Assert.Equal(file.TapeBytes, Assert.Single(file.ToTape()).Data);
    }

    [Fact]
    public void A_ZX80_program_is_its_own_tape()
    {
        var file = Program("hi.o");

        Assert.Equal(TapeSystem.Zx80, file.System);
        Assert.Equal(file.Data, file.TapeBytes);
        Assert.Equal(1, file.RamKb);
    }

    [Theory]
    [InlineData("minimal.p", 1)]
    [InlineData("BASE.p", 1)]
    [InlineData("byteForever.p", 1)]
    [InlineData("chess.p", 16)]
    public void The_memory_a_program_needs_comes_from_its_end(string name, int ramKb) =>
        Assert.Equal(ramKb, Program(name).RamKb);

    [Theory]
    [InlineData("zero.p")]
    [InlineData("zero.o")]
    [InlineData("zero")]
    public void An_empty_file_is_not_a_program(string name) =>
        Assert.Throws<TapeFormatException>(() => ZxProgramFile.Read([], name));

    [Fact]
    public void Without_a_telling_extension_the_contents_decide()
    {
        Assert.Equal(TapeSystem.Zx81, ZxProgramFile.Read(ProgramBytes("BASE.p"), "BASE.bin").System);
        Assert.Equal(TapeSystem.Zx80, ZxProgramFile.Read(ProgramBytes("hi.o"), "hi").System);
    }

    [Theory]
    [InlineData("a.p", TapeSystem.Zx81)]
    [InlineData("A.81", TapeSystem.Zx81)]
    [InlineData("a.O", TapeSystem.Zx80)]
    [InlineData("a.80", TapeSystem.Zx80)]
    [InlineData("a.tap", TapeSystem.Spectrum)]
    [InlineData("a.TZX", TapeSystem.Spectrum)]
    [InlineData("a.txt", null)]
    public void The_extension_tells_the_computer(string name, TapeSystem? system) =>
        Assert.Equal(system, ZxProgramFile.SystemOf(name));

    [Fact]
    public void The_character_sets_are_the_ROMs()
    {
        byte[] symbols = [0x12, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18];

        Assert.Equal("><=+-*/", ZxProgramFile.Text(symbols, isZx81: true));
        Assert.Equal("-+*/=><", ZxProgramFile.Text(symbols, isZx81: false));
        Assert.Equal("\"AA", ZxProgramFile.Text([0x0b, 0x26, 0xa6], isZx81: true));
        Assert.Equal("\"", ZxProgramFile.Text([0x01], isZx81: false));
    }

    [Theory]
    // The last character has bit 7 set, as the ROM sends it.
    [InlineData(new byte[] { 0x35, 0x37, 0x34, 0xac }, "PROG.p")]
    [InlineData(new byte[] { 0x26, 0x00, 0x27, 0x1b, 0x9d }, "A B.1.p")]
    [InlineData(new byte[] { 0x26, 0x18, 0x27, 0x0e, 0x28, 0x81 }, "A_B_C_.p")]
    [InlineData(new byte[] { }, "export.p")]
    [InlineData(new byte[] { 0x80 }, "export.p")]
    [InlineData(new byte[] { 0x98 }, "export.p")]
    public void A_saved_program_is_named_after_its_name_on_tape(byte[] nameOnTape, string fileName) =>
        Assert.Equal(fileName, ZxProgramFile.SavedFileName(nameOnTape));
}
