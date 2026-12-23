// Ported from the current Klive IDE's test/sp128-hw/beta128/trdos.test.ts and the Disk Loader's tests of
// wd1793.test.ts, commit 9189b86a72 (ZX Spectrum clones plan, Q2, Q3). Klive cannot ship TR-DOS:
// KLIVE_TRDOS_ROM names a developer's own. Without it the last test is skipped.

using System.Text;
using Klive.Emulation.Machines.ZxSpectrum128;
using Klive.Emulation.Media;
using Klive.Shell.Machines;
using Xunit;

namespace Klive.Shell.Tests;

/// <summary>Machine › Floppy Disks › Boot Disk in Drive A (ZX Spectrum clones plan, U2), with real machines and the 128K's ROMs.</summary>
public class TrdosBootTests
{
    /*
     * A ROM that is not TR-DOS: its entry marks $9C40 with $A5, then $9C41 with 1 once R is down, and with 2
     * once ENTER is down after it.
     */
    private static readonly byte[] _standIn =
    [
        0xf3, 0x3e, 0xa5, 0x32, 0x40, 0x9c, // DI: LD A,$A5: LD ($9C40),A
        0x3e, 0xfb, 0xdb, 0xfe, 0xe6, 0x08, 0x20, 0xf8, // r: LD A,$FB: IN A,($FE): AND 8: JR NZ,r
        0x3e, 0x01, 0x32, 0x41, 0x9c, // LD A,1: LD ($9C41),A
        0x3e, 0xbf, 0xdb, 0xfe, 0xe6, 0x01, 0x20, 0xf8, // enter: LD A,$BF: IN A,($FE): AND 1: JR NZ,enter
        0x3e, 0x02, 0x32, 0x41, 0x9c, 0x18, 0xfe, // LD A,2: LD ($9C41),A: JR $
    ];

    [Theory]
    [InlineData(ZxSpectrum128Model.Pentagon128, 1)]
    [InlineData(ZxSpectrum128Model.Pentagon128, 8)]
    [InlineData(ZxSpectrum128Model.Pentagon128, 24)]
    [InlineData(ZxSpectrum128Model.ScorpionZs256, 1)]
    public void The_machine_enters_TR_DOS_from_48_BASIC_and_runs_the_disk(ZxSpectrum128Model model, int multiplier)
    {
        var (controller, machine) = Create(model, StandIn());
        controller.ClockMultiplier = multiplier;
        controller.InsertDisk(0, "a.trd", TrdFile.Read(TrdFile.CreateBlank(80, 2)), writeProtected: true);

        controller.BootDisk();

        Assert.Equal(MachineState.Running, controller.State);
        RunUntil(controller, () => machine.ReadMemory(0x9c40) == 0xa5, 700);
        Assert.True(machine.TrdosPaged);
        Assert.Equal(0, machine.ReadMemory(0x9c41));
        RunUntil(controller, () => machine.ReadMemory(0x9c41) == 2, 200);
        RunUntil(controller, () => !controller.IsTyping, 10);
        Assert.True(machine.HasDisk(0));
    }

    [Fact]
    public void A_machine_that_runs_or_is_paused_starts_again()
    {
        var (controller, machine) = Create(ZxSpectrum128Model.Pentagon128, StandIn());
        controller.InsertDisk(0, "a.trd", TrdFile.Read(TrdFile.CreateBlank(80, 2)), writeProtected: true);
        controller.BootDisk();
        RunUntil(controller, () => machine.ReadMemory(0x9c40) == 0xa5, 700);
        controller.Pause();
        controller.RunIteration();

        // The words the keys wait for are in the old run's memory: the reset must come first.
        controller.BootDisk();
        RunUntil(controller, () => controller.FrameCount == 1, 5);
        Assert.Equal(0, machine.ReadMemory(0x9c40));
        RunUntil(controller, () => machine.ReadMemory(0x9c41) == 2, 900);
    }

    [Fact]
    public void Only_a_disk_in_drive_A_of_a_machine_with_TR_DOS_and_the_128Ks_ROMs_boots()
    {
        var (pentagon, _) = Create(ZxSpectrum128Model.Pentagon128, null);
        Assert.False(pentagon.CanBootDisk);
        pentagon.BootDisk();
        Assert.Equal(MachineState.Stopped, pentagon.State);

        var (controller, _) = Create(ZxSpectrum128Model.ScorpionZs256, StandIn());
        Assert.True(controller.CanBootDisk);
        controller.InsertDisk(1, "b.trd", TrdFile.Read(TrdFile.CreateBlank(80, 2)), writeProtected: true);
        controller.BootDisk();
        Assert.Equal(MachineState.Stopped, controller.State);

        // The drives stay with the Scorpion's own ROM, but its menu is another.
        var changes = 0;
        controller.DisksChanged += (_, _) => changes++;
        controller.Configure(m =>
        {
            ((ZxSpectrum128Machine)m).SetScorpionRom(new byte[ZxSpectrum128Machine.ScorpionRomSize]);
            m.HardReset();
        }, newMachine: true);
        controller.RunIteration();
        Assert.Equal((2, false, 1), (controller.DriveCount, controller.CanBootDisk, changes));

        controller.SwitchMachine(Machine(ZxSpectrum128Model.Pentagon128, StandIn()));
        Assert.True(controller.CanBootDisk);
        controller.SwitchMachine(Machine(ZxSpectrum128Model.Sinclair128, StandIn()));
        Assert.False(controller.CanBootDisk);
    }

    [Fact]
    public void Keys_that_wait_in_vain_are_dropped()
    {
        var (controller, machine) = Create(ZxSpectrum128Model.Pentagon128, null);
        controller.Start(debug: false);
        controller.Type([new(0, 1, [1]) { After = _ => false }, new(0, 1, [2])]);
        controller.Type([new(0, 1000, [3])]);

        RunUntil(controller, () => machine.GetKeyboardLine(0) != 0, MachineController.MaxKeystrokeWait + 2);

        Assert.Equal(MachineController.MaxKeystrokeWait + 1, controller.FrameCount);
        Assert.Equal(1 << 3, machine.GetKeyboardLine(0));
    }

    [Fact]
    public void TR_DOS_itself_boots_a_disk_that_loads_from_side_1_and_saves_a_file()
    {
        var path = Environment.GetEnvironmentVariable("KLIVE_TRDOS_ROM");
        Assert.SkipUnless(File.Exists(path), "KLIVE_TRDOS_ROM names no ROM");
        var (controller, machine) = Create(ZxSpectrum128Model.Pentagon128, File.ReadAllBytes(path!));
        var data = Enumerable.Range(0, 300).Select(i => (byte)((i * 11) + 3)).ToArray();
        // The first file is on track 1: cylinder 0, side 1.
        var disk = TrdFile.CreateBlank(80, 2, "KLIVE");
        AddFile(disk, 0, "data", 'C', 50000, data.Length, data);
        byte[] boot =
        [
            .. Line(10, [Poke, .. Number(40000), .. ","u8, .. Number(42)]),
            .. Line(20, [.. TrdosCommand, Load, .. "\"data\""u8, Code, .. "50000"u8]),
            .. Line(30, [.. TrdosCommand, Save, .. "\"out\""u8, Code, .. "40000,16"u8]),
            .. Line(40, [Poke, .. Number(40001), .. ","u8, .. Number(7)]),
        ];
        AddFile(disk, 1, "boot", 'B', boot.Length, boot.Length, [.. boot, 0x80, 0xaa, 10, 0]);
        controller.InsertDisk(0, "a.trd", TrdFile.Read(disk), writeProtected: false);

        controller.BootDisk();
        RunUntil(controller, () => machine.ReadMemory(40001) == 7, 4500);

        Assert.Equal(42, machine.ReadMemory(40000));
        Assert.Equal(data, Enumerable.Range(50000, data.Length).Select(machine.ReadMemory));
        var after = TrdFile.Write(machine.GetDisk(0)!);
        var entry = after.AsSpan(2 * 16, 16);
        Assert.Equal("out     C", Encoding.Latin1.GetString(entry[..9]));
        Assert.Equal((40000, 16), (BitConverter.ToUInt16(entry[9..]), BitConverter.ToUInt16(entry[11..])));
        Assert.Equal(42, after[((entry[15] * 16) + entry[14]) * 256]);
    }

    private const byte Code = 0xaf;
    private const byte Usr = 0xc0;
    private const byte Rem = 0xea;
    private const byte Load = 0xef;
    private const byte Poke = 0xf4;
    private const byte Save = 0xf8;
    private const byte Randomize = 0xf9;

    /* RANDOMIZE USR 15619: REM : and the command, whose numbers are digits only */
    private static byte[] TrdosCommand => [Randomize, Usr, .. Number(15619), .. ":"u8, Rem, .. ":"u8];

    /* A number as BASIC keeps it: its digits, then $0E and its five bytes */
    private static byte[] Number(int value) =>
        [.. Encoding.ASCII.GetBytes($"{value}"), 0x0e, 0, 0, (byte)value, (byte)(value >> 8), 0];

    private static byte[] Line(int number, byte[] body) =>
        [(byte)(number >> 8), (byte)number, (byte)(body.Length + 1), (byte)((body.Length + 1) >> 8), .. body, 0x0d];

    /* Adds a file after the last one, as TR-DOS's SAVE does (addTrdFile) */
    private static void AddFile(byte[] disk, int index, string name, char type, int start, int length, byte[] data)
    {
        const int Info = 0x800;
        var sectors = (byte)((data.Length + 255) / 256);
        var first = (disk[Info + 0xe2] * 16) + disk[Info + 0xe1];
        byte[] entry =
        [
            .. Encoding.ASCII.GetBytes(name.PadRight(8)), (byte)type, (byte)start, (byte)(start >> 8),
            (byte)length, (byte)(length >> 8), sectors, disk[Info + 0xe1], disk[Info + 0xe2],
        ];
        entry.CopyTo(disk, index * 16);
        data.CopyTo(disk, first * 256);
        disk[Info + 0xe1] = (byte)((first + sectors) % 16);
        disk[Info + 0xe2] = (byte)((first + sectors) / 16);
        disk[Info + 0xe4]++;
        BitConverter.TryWriteBytes(disk.AsSpan(Info + 0xe5), (ushort)(BitConverter.ToUInt16(disk, Info + 0xe5) - sectors));
    }

    private static byte[] StandIn()
    {
        var rom = new byte[RomFile.TrdosSize];
        _standIn.CopyTo(rom, 0x3d00);
        return rom;
    }

    private static ZxSpectrum128Machine Machine(ZxSpectrum128Model model, byte[]? trdosRom)
    {
        var machine = new ZxSpectrum128Machine(model);
        if (trdosRom is not null)
        {
            machine.SetTrdosRom(trdosRom);
            machine.HardReset();
        }
        return machine;
    }

    private static (MachineController Controller, ZxSpectrum128Machine Machine) Create(ZxSpectrum128Model model, byte[]? trdosRom)
    {
        var machine = Machine(model, trdosRom);
        return (new(machine, action => action(), new Clock(), startThread: false), machine);
    }

    private static void RunUntil(MachineController controller, Func<bool> done, int maxFrames)
    {
        for (var i = 0; i < 2 * maxFrames && !done(); i++)
        {
            controller.RunIteration();
        }
        Assert.True(done(), $"Not in {maxFrames} frames");
    }

    /* A clock that is always at the next frame's time */
    private sealed class Clock : IFrameClock
    {
        public long Frequency => 1_000_000_000;

        public long Now { get; private set; }

        public void WaitUntil(long deadline, WaitHandle wake) => Now = Math.Max(Now, deadline);
    }
}
