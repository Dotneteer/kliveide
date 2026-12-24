// Ported from the current Klive IDE's test/timex-hw/2068-flows.test.ts and the ROM test of
// test/harness/timex/self-tests/session.test.ts, commit 9189b86a72 (ZX Spectrum clones plan, Q2, Q3, R2). Klive
// cannot ship the Timex ROMs: KLIVE_TC2048_ROM and KLIVE_TS2068_ROM name a developer's own, the second
// as one 24K file, HOME then EXROM. Without them those tests are skipped.

using Klive.Emulation.Machines.Timex;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Media;
using Xunit;
using static Klive.Emulation.Tests.Timex.TimexTestHelpers;

namespace Klive.Emulation.Tests.Timex;

public class TimexRomTests
{
    /* The keys' numbers: line * 5 + bit */
    private const int KeyJ = 33;
    private const int KeyP = 25;
    private const int KeyEnter = 30;
    private const int KeySymbolShift = 36;

    /* The main loops the ROMs wait for a line in */
    private const ushort MainLoop48 = 0x12ac;
    private const ushort MainLoopTs2068 = 0x0e32;

    private static byte[] RomNamedBy(string variable)
    {
        var path = Environment.GetEnvironmentVariable(variable);
        Assert.SkipUnless(File.Exists(path), $"{variable} names no ROM");
        return File.ReadAllBytes(path!);
    }

    private static void RunTo(TimexMachine machine, ushort address, int maxFrames = 400)
    {
        while (machine.Cpu.PC != address)
        {
            Assert.True(machine.Frames < maxFrames, $"The machine did not reach ${address:X4}");
            machine.ExecuteInstruction();
        }
    }

    private static void Press(TimexMachine machine, params int[] keys)
    {
        foreach (var key in keys)
        {
            machine.SetKeyStatus(key, true);
        }
        machine.RunFrames(4);
        foreach (var key in keys)
        {
            machine.SetKeyStatus(key, false);
        }
        machine.RunFrames(8);
    }

    /* Types LOAD "" with a tape in the deck; true once its BASIC program is in the memory */
    private static bool LoadsTape(TimexMachine machine)
    {
        var tape = Path.Combine(SpectrumKit.KitSession.KitFolder, "border-time/Border Time (2011-08-20)(Bobrowski, Jan)[!].tap");
        var blocks = TapeFile.Read(File.ReadAllBytes(tape)).Blocks;
        machine.InsertTape(blocks);
        machine.FastLoad = true;
        machine.RunFrames(20);
        Press(machine, KeyJ);
        Press(machine, KeySymbolShift, KeyP);
        Press(machine, KeySymbolShift, KeyP);
        Press(machine, KeyEnter);
        var program = blocks[1].Data[1..33];
        var start = machine.ReadMemory(0x5c53) | (machine.ReadMemory(0x5c54) << 8);
        for (var frame = 0; frame < 500; frame++)
        {
            machine.ExecuteFrame();
            if (program.Select((b, i) => machine.ReadMemory(start + i) == b).All(same => same))
            {
                return true;
            }
        }
        return false;
    }

    [Fact]
    public void The_ROMs_checksum_is_CRC_32()
    {
        Assert.Equal(0xcbf43926, TimexMachine.Crc32("123456789"u8));
        Assert.Equal(0xddee531f, TimexMachine.Crc32(ZxSpectrum48Machine.LoadRom()));
    }

    [Theory]
    [InlineData(TimexModel.Tc2048)]
    [InlineData(TimexModel.Tc2068)]
    [InlineData(TimexModel.Ts2068)]
    public void A_tape_loads_with_the_48Ks_ROM(TimexModel model)
    {
        var machine = new TimexMachine(model);
        RunTo(machine, MainLoop48);

        Assert.True(LoadsTape(machine));
    }

    [Fact]
    public void A_ROM_with_other_tape_routines_has_no_traps()
    {
        var rom = ZxSpectrum48Machine.LoadRom();
        rom[0x0604] ^= 0xff;
        var machine = new TimexMachine(rom);
        RunTo(machine, MainLoop48);

        Assert.False(LoadsTape(machine));
    }

    [Fact]
    public void The_TC2048s_own_ROM_boots_and_loads_a_tape()
    {
        var machine = new TimexMachine(RomNamedBy("KLIVE_TC2048_ROM"));
        RunTo(machine, MainLoop48);

        Assert.True(LoadsTape(machine));
    }

    [Fact]
    public void The_TS2068s_own_ROM_boots_and_loads_a_tape_through_its_EXROM()
    {
        var machine = new TimexMachine(RomNamedBy("KLIVE_TS2068_ROM"), TimexModel.Ts2068);
        RunTo(machine, MainLoopTs2068);

        Assert.True(LoadsTape(machine));
    }

    [Fact]
    public void The_TS2068s_own_ROM_starts_a_cartridge()
    {
        // A cartridge of machine code (TS2068 Technical Manual 5.1.1): byte 1 is 1, bytes 2-3 its start,
        // byte 4 the chunks it uses, low active. At $0010: ld a,$c3; ld ($9000),a; ld a,2; out ($fe),a; jr $.
        // At $0038, for an interrupt before it starts: ei; ret.
        var chunk = new byte[0x2000];
        ((ReadOnlySpan<byte>)[0x00, 0x01, 0x10, 0x00, 0xfe]).CopyTo(chunk);
        ((ReadOnlySpan<byte>)[0x3e, 0xc3, 0x32, 0x00, 0x90, 0x3e, 0x02, 0xd3, 0xfe, 0x18, 0xfe]).CopyTo(chunk.AsSpan(0x10));
        ((ReadOnlySpan<byte>)[0xfb, 0xc9]).CopyTo(chunk.AsSpan(0x38));
        var machine = new TimexMachine(RomNamedBy("KLIVE_TS2068_ROM"), TimexModel.Ts2068);
        machine.InsertCartridge(Dock([2, 0, 0, 0, 0, 0, 0, 0], _ => chunk));

        machine.HardReset();
        machine.RunFrames(300);

        Assert.Equal(0xc3, machine.ReadMemory(0x9000));
        Assert.Equal(2, machine.BorderColor);
        Assert.Equal(TimexChunkSource.Dock, machine.GetChunkSource(0));
    }
}
