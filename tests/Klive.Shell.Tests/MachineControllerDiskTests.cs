using Klive.Emulation.Machines.ZxSpectrum128;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Machines.ZxSpectrumP3;
using Klive.Emulation.Media;
using Klive.Shell.Machines;
using Xunit;

namespace Klive.Shell.Tests;

/// <summary>The controller's floppy drives (ZX Spectrum +2A/+3 plan, D5, R1), with a real +3 and the thread turned by hand.</summary>
public class MachineControllerDiskTests
{
    private static readonly byte[] _written = [.. Enumerable.Repeat((byte)0x5a, 512)];

    [Fact]
    public void The_disk_commands_reach_the_drive_on_the_machine_thread()
    {
        var (controller, machine) = Create();
        var changes = 0;
        controller.DisksChanged += (_, _) => changes++;
        Assert.Equal(2, controller.DriveCount);
        Assert.Null(controller.DiskIn(0));

        controller.InsertDisk(1, "game.dsk", Blank(), writeProtected: true);
        Assert.Equal(new MachineDisk("game.dsk", true), controller.DiskIn(1));
        Assert.False(machine.HasDisk(1));
        controller.RunIteration();
        Assert.True(machine.HasDisk(1) && machine.IsDiskWriteProtected(1));

        controller.SetDiskWriteProtected(1, false);
        controller.RunIteration();
        Assert.False(machine.IsDiskWriteProtected(1));
        controller.EjectDisk(1);
        controller.EjectDisk(1);
        controller.SetDiskWriteProtected(1, true);
        controller.RunIteration();

        Assert.False(machine.HasDisk(1));
        Assert.Null(controller.DiskIn(1));
        Assert.Equal(3, changes);
    }

    [Fact]
    public void What_the_machine_writes_comes_after_the_frame_and_stays_on_the_disk_over_a_reset()
    {
        var (controller, machine) = Create();
        var written = new List<DiskChanges>();
        controller.InsertDisk(0, "game.dsk", Blank(), writeProtected: false, written.Add);
        controller.Start(debug: false);
        controller.RunIteration();
        Assert.True(machine.HasDisk(0));

        WriteSector(controller, machine);

        var change = Assert.Single(Assert.Single(written).Sectors);
        Assert.Equal((0, 2), (change.TrackIndex, change.SectorIndex));
        Assert.Equal(_written, change.Data);

        controller.SetDiskWriteProtected(0, true);
        controller.Restart();
        controller.RunIteration();

        Assert.Single(written);
        Assert.Equal(_written, machine.GetDisk(0)!.Tracks[0].Sectors[2].Data);
        Assert.True(machine.IsDiskWriteProtected(0));
        controller.Stop();
        controller.Start(debug: false);
        controller.RunIteration();
        Assert.Equal(_written, machine.GetDisk(0)!.Tracks[0].Sectors[2].Data);
    }

    [Fact]
    public void Another_model_or_machine_gets_the_disks_its_drives_hold_and_the_others_wait()
    {
        var (controller, machine) = Create();
        var written = new List<DiskChanges>();
        controller.InsertDisk(0, "a.dsk", Blank(), writeProtected: false, written.Add);
        controller.InsertDisk(1, "b.dsk", Blank(), writeProtected: true);
        controller.Start(debug: false);
        controller.RunIteration();
        WriteSector(controller, machine);

        // One drive: B:'s disk is out of the UI's sight.
        controller.Configure(m => ((ZxSpectrumP3Machine)m).HardReset(new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Plus3E, 1)), newMachine: true);
        controller.RunIteration();
        Assert.Equal(1, controller.DriveCount);
        Assert.Equal("a.dsk", controller.DiskIn(0)?.Name);
        Assert.Null(controller.DiskIn(1));
        Assert.Equal(_written, machine.GetDisk(0)!.Tracks[0].Sectors[2].Data);
        Assert.Throws<ArgumentOutOfRangeException>(() => controller.InsertDisk(1, "c.dsk", Blank(), writeProtected: true));

        // No drives at all, then a new +3 with two.
        var changes = 0;
        controller.DisksChanged += (_, _) => changes++;
        controller.SwitchMachine(new ZxSpectrum48Machine());
        controller.RunIteration();
        Assert.Equal((0, 1), (controller.DriveCount, changes));
        Assert.Null(controller.DiskIn(0));

        var plus3 = new ZxSpectrumP3Machine(new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Amstrad41, 2));
        controller.SwitchMachine(plus3);
        controller.RunIteration();

        Assert.Equal((2, 2), (controller.DriveCount, changes));
        Assert.Equal(("a.dsk", "b.dsk"), (controller.DiskIn(0)?.Name, controller.DiskIn(1)?.Name));
        Assert.Equal(_written, plus3.GetDisk(0)!.Tracks[0].Sectors[2].Data);
        Assert.Equal((false, true), (plus3.IsDiskWriteProtected(0), plus3.IsDiskWriteProtected(1)));
        controller.Start(debug: false);
        controller.RunIteration();
        WriteSector(controller, plus3);
        Assert.Equal(2, written.Count);
    }

    [Fact]
    public void A_disk_the_drive_cannot_hold_is_refused_and_the_old_one_stays()
    {
        var (controller, machine) = Create();
        controller.InsertDisk(0, "game.dsk", Blank(), writeProtected: true);
        var tall = new DiskImage
        {
            Format = DiskFormat.CpcExtended,
            CylinderCount = 120,
            SideCount = 1,
            Tracks = [.. Enumerable.Range(0, 120).Select(_ => new DiskTrack { IsUnformatted = true })],
        };

        Assert.Throws<DiskFormatException>(() => controller.InsertDisk(0, "tall.dsk", tall, writeProtected: true));

        controller.RunIteration();
        Assert.Equal("game.dsk", controller.DiskIn(0)?.Name);
        Assert.Equal(40, machine.GetDisk(0)?.CylinderCount);
    }

    [Fact]
    public void Waiting_for_the_commands_waits_for_the_machine_thread()
    {
        var machine = new ZxSpectrumP3Machine(new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Amstrad41, 1));
        using var controller = new MachineController(machine, action => { });

        controller.InsertDisk(0, "game.dsk", Blank(), writeProtected: true);

        Assert.True(controller.WaitForCommands(TimeSpan.FromSeconds(10)));
        Assert.True(machine.HasDisk(0));
        controller.Dispose();
        Assert.True(controller.WaitForCommands(TimeSpan.Zero));
    }

    /* ZX Spectrum clones plan, U2 */
    [Fact]
    public void The_Pentagons_disks_and_the_plus3s_keep_their_own_drives()
    {
        var (controller, machine) = Create();
        controller.InsertDisk(0, "a.dsk", Blank(), writeProtected: false);
        controller.InsertDisk(1, "b.dsk", Blank(), writeProtected: true);
        controller.RunIteration();
        var changes = 0;
        controller.DisksChanged += (_, _) => changes++;

        var pentagon = Pentagon();
        controller.SwitchMachine(pentagon);
        Assert.Equal((DiskSystem.TrDos, 2, 1), (controller.DiskSystem, controller.DriveCount, changes));
        Assert.Null(controller.DiskIn(0));
        Assert.Throws<DiskFormatException>(() => controller.InsertDisk(0, "a.dsk", Blank(), writeProtected: true));
        // Before the machine thread's turn, too.
        controller.InsertDisk(0, "a.scl", TrdFile.Read(TrdFile.CreateBlank(80, 2)), writeProtected: false, savesChanges: false);
        controller.RunIteration();
        Assert.True(pentagon.HasDisk(0));
        Assert.False(pentagon.HasDisk(1));
        Assert.Equal(new MachineDisk("a.scl", false, SavesChanges: false), controller.DiskIn(0));
        controller.SetDiskFile(0, "a.trd");
        controller.SetDiskFile(1, "b.trd");
        Assert.Equal(new MachineDisk("a.trd", false), controller.DiskIn(0));
        Assert.Null(controller.DiskIn(1));

        controller.SwitchMachine(machine);
        controller.RunIteration();
        Assert.Equal(("a.dsk", "b.dsk"), (controller.DiskIn(0)?.Name, controller.DiskIn(1)?.Name));
        Assert.True(machine.IsDiskWriteProtected(1));
        controller.EjectDisk(0);

        controller.SwitchMachine(Pentagon());
        controller.RunIteration();
        Assert.Equal("a.trd", controller.DiskIn(0)?.Name);
        Assert.True(((ZxSpectrum128Machine)controller.Machine).HasDisk(0));
    }

    private static ZxSpectrum128Machine Pentagon()
    {
        var machine = new ZxSpectrum128Machine();
        machine.SetTrdosRom(new byte[RomFile.TrdosSize]);
        machine.HardReset(ZxSpectrum128Model.Pentagon128);
        return machine;
    }

    private static DiskImage Blank() => DskFile.Read(BlankDisk.Create(BlankDiskType.SingleSided));

    /* The running machine writes the sector: about two and a half seconds of its time */
    private static void WriteSector(MachineController controller, ZxSpectrumP3Machine machine)
    {
        StartWriting(machine);
        for (var i = 0; i < 400; i++)
        {
            controller.RunIteration();
        }
    }

    private static readonly byte[] _writeProgram =
    [
        0xf3, // DI
        0x01, 0xfd, 0x1f, 0x3e, 0x0c, 0xed, 0x79, // LD BC,$1FFD: LD A,$0C (the motor): OUT (C),A
        0x01, 0x00, 0x00, 0x16, 0x06, // LD BC,0: LD D,6 (over two seconds)
        0x0b, 0x78, 0xb1, 0x20, 0xfb, 0x15, 0x20, 0xf8, // wait: DEC BC: LD A,B: OR C: JR NZ,wait: DEC D: JR NZ,wait
        0x21, 0x00, 0x90, 0x11, 0x09, 0x02, // LD HL,$9000: LD DE,521
        0x01, 0xfd, 0x2f, 0xed, 0x78, 0x87, 0x30, 0xfb, // send: LD BC,$2FFD: ready: IN A,(C): ADD A,A: JR NC,ready
        0x06, 0x3f, 0x7e, 0xed, 0x79, 0x23, 0x1b, 0x7a, 0xb3, 0x20, 0xed, // LD B,$3F: LD A,(HL): OUT (C),A: INC HL: DEC DE: LD A,D: OR E: JR NZ,send
        0x18, 0xfe, // JR $
    ];

    /* Puts the program in the machine, and starts it: WRITE DATA of drive A:'s track 0, sector 3 */
    private static void StartWriting(ZxSpectrumP3Machine machine)
    {
        byte[] sent = [0x45, 0x00, 0, 0, 3, 2, 3, 0x2a, 0xff, .. Enumerable.Repeat((byte)0x5a, 512)];
        for (var i = 0; i < _writeProgram.Length; i++)
        {
            machine.WriteMemory(0x8000 + i, _writeProgram[i]);
        }
        for (var i = 0; i < sent.Length; i++)
        {
            machine.WriteMemory(0x9000 + i, sent[i]);
        }
        machine.Cpu.PC = 0x8000;
    }

    private static (MachineController Controller, ZxSpectrumP3Machine Machine) Create()
    {
        var machine = new ZxSpectrumP3Machine(new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Amstrad41, 2));
        return (new MachineController(machine, action => action(), new Clock(), startThread: false), machine);
    }

    /* A clock that is always at the next frame's time */
    private sealed class Clock : IFrameClock
    {
        public long Frequency => 1_000_000_000;

        public long Now { get; private set; }

        public void WaitUntil(long deadline, WaitHandle wake) => Now = Math.Max(Now, deadline);
    }
}
