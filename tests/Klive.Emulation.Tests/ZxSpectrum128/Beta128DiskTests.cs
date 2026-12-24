// Ported from the writing cases of the current Klive IDE's test/sp128-hw/beta128/wd1793.test.ts, commit
// 9189b86a72 (ZX Spectrum clones plan, D3, D4), with the drives as the host uses them.

using Klive.Emulation.Machines.ZxSpectrum128;
using Klive.Emulation.Media;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum128;

public class Beta128DiskTests
{
    private const byte Side0 = 0x5c;
    private const byte Side1 = 0x4c;

    private const byte StatusLostData = 0x04;
    private const byte StatusRecordNotFound = 0x10;
    private const byte StatusProtected = 0x40;

    /* The information sector's place on its track, and its type's */
    private const int InfoSector = 9;
    private const int DiskType = 0xe3;

    [Theory]
    [InlineData(Side0, 2)]
    [InlineData(Side1, 3)]
    public void A_written_sector_reads_back_and_goes_to_its_place_in_the_file(byte system, int fileTrack)
    {
        var contents = TrdFile.CreateBlank(80, 2);
        var (machine, disk) = CreatePentagon(contents);
        Seek(machine, 1);
        machine.Call(Beta128TestRom.Sys, system);

        var data = WriteSector(machine, 3, 5);

        Assert.Equal(data, ReadSector(machine, 3));
        var changes = machine.TakeDiskChanges(0)!;
        var change = Assert.Single(changes.Sectors);
        Assert.Equal((fileTrack, 2), (change.TrackIndex, change.SectorIndex));
        var after = changes.ApplyTo(contents, disk);
        data.CopyTo(contents, (fileTrack * 4096) + (2 * 256));
        Assert.Equal(contents, after);
        // The changes are given once.
        Assert.Null(machine.TakeDiskChanges(0));
    }

    [Fact]
    public void A_single_sided_disks_sectors_go_to_its_tracks()
    {
        var contents = TrdFile.CreateBlank(40, 1);
        var (machine, disk) = CreatePentagon(contents);
        Seek(machine, 7);

        var data = WriteSector(machine, 1, 9);

        Assert.Equal(data, machine.TakeDiskChanges(0)!.ApplyTo(contents, disk)[(7 * 4096)..((7 * 4096) + 256)]);
    }

    [Fact]
    public void A_protected_disk_takes_nothing_until_it_is_released()
    {
        var (machine, _) = CreatePentagon(TrdFile.CreateBlank(80, 2));
        machine.SetDiskWriteProtected(0, true);
        machine.Call(Beta128TestRom.Sector, 1);

        Assert.Equal(StatusProtected, machine.Call(Beta128TestRom.Write, 0xa0).A);
        Assert.Null(machine.TakeDiskChanges(0));

        machine.SetDiskWriteProtected(0, false);
        WriteSector(machine, 1, 2);
        Assert.NotNull(machine.TakeDiskChanges(0));
    }

    [Fact]
    public void A_formatted_track_reads_back_and_extends_the_disk()
    {
        var contents = TrdFile.CreateBlank(40, 2);
        var (machine, disk) = CreatePentagon(contents);
        Seek(machine, 42);

        machine.InitCode(BetaDisk.FormatTrack(42, 0, 1000, flaw: 0), Beta128TestRom.Buffer);
        Assert.Equal(0, machine.Call(Beta128TestRom.Write, 0xf0).A & StatusLostData);

        Assert.Equal([.. Enumerable.Range(0, 256).Select(i => BetaDisk.ByteAt(1000 + (9 * 256) + i))], ReadSector(machine, 9));
        var changes = machine.TakeDiskChanges(0)!;
        Assert.Equal(43, changes.NewLayout!.CylinderCount);
        var after = changes.ApplyTo(contents, disk);
        Assert.Equal(43 * 2 * 4096, after.Length);
        Assert.Equal(contents, after[..contents.Length]);
        // The next change is a sector's again.
        WriteSector(machine, 2, 4);
        Assert.Null(machine.TakeDiskChanges(0)!.NewLayout);
    }

    // FORMAT writes the disk's type, and the file is read by it. The current IDE patches the file by the
    // shape it was opened with, so its file reads back with the tracks in other places.
    [Fact]
    public void A_disk_that_becomes_single_sided_and_double_sided_again_keeps_its_file_readable()
    {
        var contents = TrdFile.CreateBlank(80, 2);
        var (machine, disk) = CreatePentagon(contents);
        Seek(machine, 1);
        var cylinder1 = WriteSector(machine, 1, 33);
        machine.Call(Beta128TestRom.Sys, Side1);
        var side1 = WriteSector(machine, 1, 44);
        contents = machine.TakeDiskChanges(0)!.ApplyTo(contents, disk);
        machine.Call(Beta128TestRom.Sys, Side0);
        Seek(machine, 0);

        WriteDiskType(machine, 0x18);
        var changes = machine.TakeDiskChanges(0)!;
        contents = changes.ApplyTo(contents, changes.NewLayout!);

        var read = TrdFile.Read(contents);
        Assert.Equal((80, 1, 80 * 4096), (read.CylinderCount, read.SideCount, contents.Length));
        Assert.Equal(cylinder1, read.Tracks[1].Sectors[0].Data);

        WriteDiskType(machine, 0x16);
        contents = machine.TakeDiskChanges(0)!.ApplyTo(contents, read);

        read = TrdFile.Read(contents);
        Assert.Equal((80, 2), (read.CylinderCount, read.SideCount));
        Assert.Equal(cylinder1, read.Tracks[2].Sectors[0].Data);
        Assert.Equal(side1, read.Tracks[3].Sectors[0].Data);
    }

    // The C core's host writes nothing for a sector that did not come to its end.
    [Fact]
    public void A_sector_cut_short_goes_to_the_file_as_the_disk_has_it()
    {
        var contents = TrdFile.CreateBlank(80, 2);
        var (machine, disk) = CreatePentagon(contents);
        StartWrite(machine, bytes: 20);

        machine.WritePort(0x1f, 0xd0);

        var after = machine.TakeDiskChanges(0)!.ApplyTo(contents, disk);
        Assert.Equal(TrdFile.Write(machine.GetDisk(0)!), after);
        Assert.NotEqual(contents, after);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void A_disk_changed_under_a_write_is_not_written(bool eject)
    {
        var contents = TrdFile.CreateBlank(80, 2);
        var (machine, _) = CreatePentagon(contents);
        StartWrite(machine, bytes: 20);

        if (eject)
        {
            machine.EjectDisk(0);
        }
        machine.InsertDisk(0, TrdFile.Read(contents), writeProtected: false);
        for (var i = 0; i < 1000; i++)
        {
            machine.SetTacts(machine.Tacts + 112);
            machine.WritePort(0x7f, 0x77);
        }

        Assert.Equal(StatusRecordNotFound, machine.ReadPort(0x1f));
        Assert.Null(machine.TakeDiskChanges(0));
        Assert.Equal(contents, TrdFile.Write(machine.GetDisk(0)!));
    }

    [Fact]
    public void A_reset_and_a_hard_reset_keep_the_disk_and_what_was_written()
    {
        var (machine, _) = CreatePentagon(TrdFile.CreateBlank(80, 2));
        var data = WriteSector(machine, 2, 31);

        machine.Reset();
        machine.HardReset();

        Assert.Equal(data, machine.GetDisk(0)!.Tracks[0].Sectors[1].Data);
        Assert.Single(machine.TakeDiskChanges(0)!.Sectors);
    }

    [Fact]
    public void The_drives_are_there_only_with_the_interface()
    {
        var machine = new ZxSpectrum128Machine(ZxSpectrum128Model.Pentagon128);
        Assert.Equal(0, machine.DriveCount);
        Assert.Throws<ArgumentOutOfRangeException>(() => machine.HasDisk(0));

        machine.SetTrdosRom(Beta128TestRom.Build());
        machine.HardReset();
        Assert.Equal(2, machine.DriveCount);
        Assert.Null(machine.GetDisk(1));
        Assert.Null(machine.TakeDiskChanges(1));
        Assert.Throws<ArgumentOutOfRangeException>(() => machine.HasDisk(2));

        machine.HardReset(ZxSpectrum128Model.Sinclair128);
        Assert.Equal(0, machine.DriveCount);
    }

    [Fact]
    public void Each_system_takes_its_own_disks()
    {
        var (machine, _) = CreatePentagon(TrdFile.CreateBlank(80, 2));
        var plus3Disk = DskFile.Read(BlankDisk.Create(BlankDiskType.SingleSided));

        Assert.Equal(DiskFormatError.OtherSystem, Assert.Throws<DiskFormatException>(() => machine.CheckDisk(plus3Disk)).Error);
        Assert.Throws<DiskFormatException>(() => machine.InsertDisk(0, plus3Disk, false));
        Assert.True(machine.HasDisk(0));

        var plus3 = new Klive.Emulation.Machines.ZxSpectrumP3.ZxSpectrumP3Machine();
        var error = Assert.Throws<DiskFormatException>(() => plus3.CheckDisk(TrdFile.Read(TrdFile.CreateBlank(80, 2))));
        Assert.Equal(DiskFormatError.OtherSystem, error.Error);
    }

    /* A Pentagon with the test ROM and a writable disk in drive A:, out of the controller's reset */
    private static (ZxSpectrum128Machine Machine, DiskImage Disk) CreatePentagon(byte[] contents)
    {
        var machine = new ZxSpectrum128Machine(ZxSpectrum128Model.Pentagon128);
        machine.SetTrdosRom(Beta128TestRom.Build());
        machine.HardReset();
        var disk = TrdFile.Read(contents);
        machine.InsertDisk(0, disk, writeProtected: false);
        machine.Call(Beta128TestRom.Sys, Side0);
        machine.Call(Beta128TestRom.WaitIntrq);
        return (machine, disk);
    }

    private static void Seek(ZxSpectrum128Machine machine, byte cylinder)
    {
        machine.Call(Beta128TestRom.Data, cylinder);
        machine.Call(Beta128TestRom.Wait, 0x10);
    }

    private static byte[] WriteSector(ZxSpectrum128Machine machine, byte sector, int seed)
    {
        byte[] data = [.. Enumerable.Range(0, 256).Select(i => (byte)((i * 13) + seed))];
        WriteSector(machine, sector, data);
        return data;
    }

    private static void WriteSector(ZxSpectrum128Machine machine, byte sector, byte[] data)
    {
        machine.Call(Beta128TestRom.Sector, sector);
        machine.InitCode(data, Beta128TestRom.Buffer);
        Assert.Equal(0, machine.Call(Beta128TestRom.Write, 0xa0).A);
    }

    private static byte[] ReadSector(ZxSpectrum128Machine machine, byte sector)
    {
        machine.Call(Beta128TestRom.Sector, sector);
        machine.InitCode(new byte[256], Beta128TestRom.Buffer);
        Assert.Equal((0, 256), (machine.Call(Beta128TestRom.Read, 0x80) is var read ? read.A : 0, read.Stored));
        return [.. Enumerable.Range(0, 256).Select(i => machine.ReadMemory(Beta128TestRom.Buffer + i))];
    }

    private static void WriteDiskType(ZxSpectrum128Machine machine, byte type)
    {
        var info = ReadSector(machine, InfoSector);
        info[DiskType] = type;
        WriteSector(machine, InfoSector, info);
    }

    /* Starts a Write Sector of sector 1 through the ports, and gives it some of its bytes */
    private static void StartWrite(ZxSpectrum128Machine machine, int bytes)
    {
        machine.Call(Beta128TestRom.Sector, 1);
        machine.SetTrdosPaged(true);
        machine.WritePort(0x1f, 0xa0);
        for (var given = 0; given < bytes;)
        {
            if ((machine.ReadPort(0xff) & 0x40) != 0)
            {
                machine.WritePort(0x7f, 0x55);
                given++;
            }
            machine.SetTacts(machine.Tacts + 50);
        }
    }
}
