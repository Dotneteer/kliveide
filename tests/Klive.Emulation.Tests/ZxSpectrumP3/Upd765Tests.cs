// Ported from the current Klive IDE's test/sp128-hw/plus3-disk/upd765.test.ts and
// test/wasm/zxSpectrum/wasm-p3e-disk.test.ts, commit 9189b86a72 (ZX Spectrum +2A/+3 plan, Q3): the
// controller driven through its ports on the corpus disks. The expected results come from the NEC data
// sheet.

using Klive.Emulation.Machines.ZxSpectrumP3;
using Klive.Emulation.Media;
using Klive.Emulation.Tests.Media;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrumP3;

public class Upd765Tests
{
    // ------------------------------------------------------------------------------------------
    // The ports, the drives and the short commands

    [Fact]
    public void Without_a_drive_the_ports_read_FF()
    {
        var machine = Create(driveCount: 0);

        machine.WritePort(FdcSession.DataPort, 0x08);

        Assert.Equal(0xff, machine.ReadPort(FdcSession.StatusPort));
        Assert.Equal(0xff, machine.ReadPort(FdcSession.DataPort));
        Assert.Throws<ArgumentOutOfRangeException>(() => machine.InsertDisk(0, DskCorpus.Disks["plus3-format0"](), true));
    }

    [Fact]
    public void An_unknown_command_gives_80()
    {
        var machine = Create();
        var fdc = machine.Fdc;
        Assert.Equal(0x80, machine.ReadPort(FdcSession.StatusPort));
        Assert.Equal(0xff, machine.ReadPort(FdcSession.DataPort));
        Assert.Equal((Upd765Phase.Command, 0), (fdc.Phase, fdc.CurrentDrive));

        machine.WritePort(FdcSession.DataPort, 0xa9);

        Assert.Equal((0xa9, Upd765Command.Invalid), (fdc.CommandRegister, fdc.Command));
        Assert.Equal(0xd0, machine.ReadPort(FdcSession.StatusPort));
        Assert.Equal((Upd765Phase.Result, 1), (fdc.Phase, fdc.ResultBytesLeft));
        Assert.Equal(0x80, machine.ReadPort(FdcSession.DataPort));
        Assert.Equal(Upd765Phase.Command, fdc.Phase);
        Assert.Equal(0x80, machine.ReadPort(FdcSession.StatusPort));
    }

    [Fact]
    public void A_disk_goes_in_a_drive_and_out()
    {
        var machine = Create();
        var drive = machine.Fdc.Drive(1);

        machine.InsertDisk(1, DskCorpus.Disks["plus3-format0"](), writeProtected: true);

        Assert.True(machine.HasDisk(1));
        Assert.False(machine.HasDisk(0));
        Assert.True(machine.IsDiskWriteProtected(1));
        Assert.False(drive.HasTwoHeads);
        // A disk of 40 tracks, in a drive that steps to 42.
        Assert.Equal(42, drive.MaxCylinders);
        machine.SetDiskWriteProtected(1, false);
        Assert.False(machine.IsDiskWriteProtected(1));

        machine.InsertDisk(1, DskCorpus.Disks["ds80"](), writeProtected: false);
        Assert.True(drive.HasTwoHeads);
        Assert.Equal(84, drive.MaxCylinders);

        machine.EjectDisk(1);
        Assert.False(machine.HasDisk(1));
        Assert.False(drive.Ready);
    }

    [Fact]
    public void A_disk_too_large_for_the_drive_is_refused_and_the_old_one_stays()
    {
        var machine = Create();
        machine.InsertDisk(0, DskCorpus.Disks["plus3-format0"](), writeProtected: true);

        // 84 tracks of two 8K sectors on two sides: 2.6 MB.
        var large = DiskBuilder.Build(84, 2, (_, _) => new TrackSpec(DiskBuilder.Run(1, 2)) { N = 6 });
        var error = Assert.Throws<DiskFormatException>(() => machine.InsertDisk(0, large, writeProtected: false));
        var tall = DiskBuilder.Build(103, 1, (_, _) => null);
        Assert.Throws<DiskFormatException>(() => machine.InsertDisk(0, tall, writeProtected: false));

        Assert.Equal(DiskFormatError.TooLarge, error.Error);
        Assert.True(machine.HasDisk(0));
        Assert.True(machine.IsDiskWriteProtected(0));
    }

    [Fact]
    public void A_reset_takes_the_disks_out()
    {
        var machine = Create();
        machine.InsertDisk(0, DskCorpus.Disks["plus3-format0"](), writeProtected: true);
        machine.Reset();
        Assert.False(machine.HasDisk(0));

        machine.InsertDisk(1, DskCorpus.Disks["plus3-format0"](), writeProtected: true);
        machine.HardReset(new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Amstrad41, 1));
        Assert.Throws<ArgumentOutOfRangeException>(() => machine.HasDisk(1));
    }

    [Fact]
    public void The_motor_takes_fifty_frames_to_make_the_drive_ready()
    {
        var machine = Create();
        var drive = machine.Fdc.Drive(0);
        machine.InsertDisk(0, DskCorpus.Disks["ds80"](), writeProtected: false);

        machine.Fdc.SelectDrive(0, 1);
        Assert.True(drive.Selected && drive.HeadLoaded && drive.Track0);
        Assert.False(machine.Fdc.Drive(1).Selected);
        Assert.Equal(1, drive.CurrentHead);
        Assert.Equal(0x1c, machine.Fdc.Sr3 & 0x5c);

        machine.WritePort(FdcSession.MotorPort, 0x08);
        Assert.True(machine.DiskMotorOn && drive.MotorOn);
        machine.ExecuteFrame();
        Assert.Equal((2, false), (drive.MotorSpeed, drive.Ready));
        for (var i = 0; i < 49; i++)
        {
            machine.ExecuteFrame();
        }
        Assert.Equal((100, true), (drive.MotorSpeed, drive.Ready));
        Assert.Equal(0x20, machine.Fdc.Sr3 & 0x20);

        // The acceleration ends a frame after the full speed; then the motor stops as it started.
        machine.WritePort(FdcSession.MotorPort, 0x00);
        machine.ExecuteFrame();
        Assert.False(drive.MotorOn || drive.Ready);
        Assert.Equal(98, drive.MotorSpeed);
    }

    [Fact]
    public void Specify_sense_drive_seek_and_sense_interrupt()
    {
        var machine = Create();
        var fdc = machine.Fdc;
        machine.InsertDisk(1, DskCorpus.Disks["ds80"](), writeProtected: true);

        Send(machine, 0x03, 0xdf, 0x03);
        Assert.Equal(Upd765Command.Specify, fdc.Command);
        Assert.Equal((3, 240, 1, true), (fdc.StepRate, fdc.HeadUnloadTime, fdc.HeadLoadTime, fdc.NonDmaMode));
        Assert.Equal(0x80, fdc.MainStatus);

        // Drive B:, head 1: protected, on track 0, two sides.
        Send(machine, 0x04, 0x05);
        Assert.Equal((Upd765Command.SenseDrive, 1, Upd765Phase.Result), (fdc.Command, fdc.CurrentDrive, fdc.Phase));
        Assert.Equal(0x5d, machine.ReadPort(FdcSession.DataPort));

        Send(machine, 0x0f, 0x01, 0x12);
        Assert.Equal((Upd765Command.Seek, Upd765Phase.Command), (fdc.Command, fdc.Phase));
        Assert.Equal((0x12, false), (fdc.Drive(1).CurrentCylinder, fdc.Drive(1).Track0));

        Send(machine, 0x08);
        Assert.Equal((0x21, 0x12), (machine.ReadPort(FdcSession.DataPort), machine.ReadPort(FdcSession.DataPort)));
        // The interrupt is gone: a second SENSE INTERRUPT is an invalid command.
        Send(machine, 0x08);
        Assert.Equal((0x80, 0x12), (machine.ReadPort(FdcSession.DataPort), machine.ReadPort(FdcSession.DataPort)));

        Send(machine, 0x07, 0x01);
        Assert.Equal((0, true), (fdc.Drive(1).CurrentCylinder, fdc.Drive(1).Track0));
    }

    // ------------------------------------------------------------------------------------------
    // READ DATA

    [Fact]
    public void A_read_ends_past_the_last_sector_with_End_of_Cylinder()
    {
        var fdc = new FdcSession("plus3-format0");
        fdc.Seek(2);

        var result = fdc.Read(2, 0, 5, 2, 5);

        Assert.Equal(DskCorpus.Pattern(2, 0, 5, 512), result.Data);
        result.AssertStatus(0x40, 0x80, 0x00);
        Assert.Equal([3, 0, 1, 2], result.Chrn);
    }

    [Fact]
    public void A_read_goes_on_from_R_to_EOT()
    {
        var result = new FdcSession("interleaved").Read(0, 0, 3, 2, 6);

        Assert.Equal(Enumerable.Range(3, 4).SelectMany(r => DskCorpus.Pattern(0, 0, r, 512)), result.Data);
        Assert.Equal(0x80, result.St1);
    }

    [Fact]
    public void CPC_data_sectors_are_found_on_their_own_track()
    {
        var fdc = new FdcSession("cpc-data");
        fdc.Seek(4);
        Assert.Equal(DskCorpus.Pattern(4, 0, 0xc9, 512), fdc.Read(4, 0, 0xc9, 2, 0xc9).Data);
    }

    [Fact]
    public void Sectors_of_mixed_sizes_are_read_at_their_own()
    {
        var fdc = new FdcSession("mixed-sizes");
        fdc.Seek(1);
        Assert.Equal(DskCorpus.Pattern(1, 0, 3, 1024), fdc.Read(1, 0, 3, 3, 3).Data);
        Assert.Equal(DskCorpus.Pattern(1, 0, 4, 128), fdc.Read(1, 0, 4, 0, 4).Data);
    }

    [Fact]
    public void A_missing_sector_is_No_Data_and_a_foreign_ID_Wrong_Cylinder()
    {
        var fdc = new FdcSession("foreign-ids");
        var missing = fdc.Read(0, 0, 12, 2, 12);
        missing.AssertStatus(0x40, 0x04, 0x00);
        Assert.Empty(missing.Data);

        // Track 7's IDs say cylinder 9, head 1: C = 7 finds R, but not the cylinder.
        fdc.Seek(7);
        fdc.Read(7, 0, 3, 2, 3).AssertStatus(0x40, 0x04, 0x10);
        Assert.Equal(DskCorpus.Pattern(7, 0, 3, 512), fdc.Run([0x46, 0x00, 9, 1, 3, 2, 3, 0x2a, 0xff]).Data);
    }

    [Fact]
    public void A_data_CRC_error_of_the_dump_ends_the_read_after_its_sector()
    {
        var fdc = new FdcSession("status-bytes");
        fdc.Seek(6);

        var result = fdc.Read(6, 0, 7, 2, 9);

        Assert.Equal(DskCorpus.Pattern(6, 0, 7, 512), result.Data);
        result.AssertStatus(0x40, 0x20, 0x20);
        Assert.Equal([6, 0, 7, 2], result.Chrn);
    }

    [Fact]
    public void A_deleted_sector_is_read_with_Control_Mark_or_skipped_with_SK()
    {
        var fdc = new FdcSession("status-bytes");
        fdc.Seek(6);

        // Without SK sector 4 is read, and the run ends after it.
        var read = fdc.Read(6, 0, 3, 2, 6);
        Assert.Equal(2 * 512, read.Data.Length);
        Assert.Equal(0x40, read.St2 & 0x40);

        // With SK it is skipped, and the run goes on to EOT.
        var skipped = fdc.Read(6, 0, 3, 2, 6, command: 0x66);
        Assert.Equal(3 * 512, skipped.Data.Length);
        Assert.Equal(DskCorpus.Pattern(6, 0, 5, 512), skipped.Data[512..1024]);

        // READ DELETED DATA reads it as its own.
        var deleted = fdc.Read(6, 0, 4, 2, 4, command: 0x4c);
        Assert.Equal(DskCorpus.Pattern(6, 0, 4, 512), deleted.Data);
        Assert.Equal(0, deleted.St2 & 0x40);
    }

    [Fact]
    public void A_weak_sector_gives_its_copies_in_turn()
    {
        var fdc = new FdcSession("weak-sectors");
        fdc.Seek(4);
        foreach (var copy in new[] { 0, 1, 2, 0 })
        {
            Assert.Equal(DskCorpus.Pattern(4, 0, 3, 512, copy), fdc.Read(4, 0, 3, 2, 3).Data);
        }
    }

    [Fact]
    public void A_sector_the_dump_cut_short_ends_with_zeros()
    {
        var fdc = new FdcSession("short-sector");
        fdc.Seek(3);
        Assert.Equal([.. DskCorpus.Pattern(3, 0, 5, 256), .. new byte[256]], fdc.Read(3, 0, 5, 2, 5).Data);
    }

    [Fact]
    public void With_MT_a_read_goes_on_to_side_1()
    {
        var fdc = new FdcSession("ds80");
        fdc.Seek(10);

        var result = fdc.Read(10, 0, 9, 2, 9, command: 0xc6);

        Assert.Equal(10 * 512, result.Data.Length);
        Assert.Equal(DskCorpus.Pattern(10, 0, 9, 512), result.Data[..512]);
        Assert.Equal(DskCorpus.Pattern(10, 1, 1, 512), result.Data[512..1024]);
        Assert.Equal([11, 0, 1, 2], result.Chrn);
    }

    [Fact]
    public void A_drive_that_is_not_ready_says_so()
    {
        var fdc = new FdcSession("plus3-format0");
        fdc.Machine.EjectDisk(0);
        fdc.Read(0, 0, 1, 2, 1).AssertStatus(0x48, 0x00, 0x00);
        fdc.Run([0x4a, 0x00]).AssertStatus(0x48, 0x00, 0x00);
    }

    [Fact]
    public void A_disk_changed_under_a_running_read_does_not_break_the_machine()
    {
        var fdc = new FdcSession("ds80");
        fdc.Seek(79);
        foreach (var b in (byte[])[0x46, 0x04, 79, 1, 9, 2, 9, 0x2a, 0xff])
        {
            fdc.Machine.WritePort(FdcSession.DataPort, b);
        }
        fdc.Machine.ReadPort(FdcSession.DataPort);

        fdc.Machine.InsertDisk(0, DiskBuilder.Build(1, 1, (_, _) => new TrackSpec(DiskBuilder.Run(1, 1)) { N = 7 }), writeProtected: true);
        for (var i = 0; i < 20_000 && fdc.Machine.Fdc.Phase != Upd765Phase.Command; i++)
        {
            fdc.Machine.ReadPort(FdcSession.DataPort);
        }

        Assert.Equal(Upd765Phase.Command, fdc.Machine.Fdc.Phase);
    }

    // ------------------------------------------------------------------------------------------
    // READ ID, READ TRACK, SCAN

    [Fact]
    public void Read_ID_gives_the_IDs_in_their_physical_order()
    {
        var fdc = new FdcSession("interleaved");
        Assert.Equal([1, 6, 2, 7, 3, 8, 4, 9, 5, 1], Enumerable.Range(0, 10).Select(_ => (int)fdc.Run([0x4a, 0x00]).Chrn[2]));
    }

    [Fact]
    public void An_unformatted_track_has_no_address_mark()
    {
        var fdc = new FdcSession("unformatted-tracks");
        fdc.Seek(39);
        fdc.Run([0x4a, 0x00]).AssertStatus(0x40, 0x01, 0x00);
        fdc.Read(39, 0, 1, 2, 1).AssertStatus(0x40, 0x01, 0x00);
    }

    [Fact]
    public void Read_track_reads_the_sectors_in_their_physical_order()
    {
        var result = new FdcSession("interleaved").Run([0x42, 0x00, 0, 0, 1, 2, 3, 0x2a, 0xff]);
        Assert.Equal(
            [.. DskCorpus.Pattern(0, 0, 1, 512), .. DskCorpus.Pattern(0, 0, 6, 512), .. DskCorpus.Pattern(0, 0, 2, 512)],
            result.Data);
    }

    [Fact]
    public void Scan_equal_finds_the_sector_that_holds_the_machines_bytes()
    {
        var fdc = new FdcSession("plus3-format0");
        var hit = fdc.Run([0x51, 0x00, 0, 0, 1, 2, 9, 0x2a, 0x01], DskCorpus.Pattern(0, 0, 1, 512));
        Assert.Equal(0x08, hit.St2 & 0x08);
        var miss = fdc.Run([0x51, 0x00, 0, 0, 1, 2, 1, 0x2a, 0x01], [.. Enumerable.Repeat((byte)0x11, 512)]);
        Assert.Equal(0x04, miss.St2 & 0x04);
    }

    // ------------------------------------------------------------------------------------------
    // WRITE DATA, WRITE DELETED DATA and FORMAT, and what the drive reports of them (D4)

    private static readonly byte[] _written = [.. Enumerable.Repeat((byte)0x5a, 512)];

    [Fact]
    public void A_write_protected_disk_is_not_written()
    {
        var fdc = new FdcSession("plus3-format0", writeProtected: true);
        fdc.Run([0x45, 0x00, 0, 0, 1, 2, 1, 0x2a, 0xff]).AssertStatus(0x40, 0x02, 0x00);
        fdc.Run([0x4d, 0x00, 2, 9, 0x2a, 0xe5]).AssertStatus(0x40, 0x02, 0x00);
        Assert.Null(fdc.Machine.TakeDiskChanges(0));
    }

    [Fact]
    public void A_written_sector_is_reported_by_its_physical_position_once()
    {
        var fdc = new FdcSession("duplicate-ids");
        fdc.Seek(5);

        var result = fdc.Write(5, 0, 4, 2, 4, _written);

        result.AssertStatus(0x40, 0x80, 0x00);
        var changes = fdc.Machine.TakeDiskChanges(0);
        Assert.NotNull(changes);
        Assert.Null(changes.NewLayout);
        // R = 4 is the track's fifth sector: the IDs are 1, 2, 3, 3, 4.
        var change = Assert.Single(changes.Sectors);
        Assert.Equal((5, 4), (change.TrackIndex, change.SectorIndex));
        Assert.Equal(_written, change.Data);
        Assert.Null(fdc.Machine.TakeDiskChanges(0));
        Assert.Equal(_written, fdc.Read(5, 0, 4, 2, 4).Data);
    }

    [Fact]
    public void A_write_goes_on_from_R_to_EOT_and_with_MT_to_side_1()
    {
        var fdc = new FdcSession("ds80");
        fdc.Seek(10);
        byte[] data = [.. Enumerable.Range(0, 11 * 512).Select(i => (byte)(i >> 7))];

        var result = fdc.Write(10, 0, 8, 2, 9, data, command: 0xc5);

        Assert.Equal([11, 0, 1, 2], result.Chrn);
        Assert.Equal(data, fdc.Read(10, 0, 8, 2, 9, command: 0xc6).Data);
        var changes = fdc.Machine.TakeDiskChanges(0)!.Sectors;
        Assert.Equal(
            [(20, 7), (20, 8), .. Enumerable.Range(0, 9).Select(i => (21, i))],
            changes.Select(c => (c.TrackIndex, c.SectorIndex)));
    }

    [Fact]
    public void A_write_gives_a_damaged_sector_a_good_CRC_and_a_new_layout()
    {
        var fdc = new FdcSession("status-bytes");
        fdc.Seek(6);

        fdc.Write(6, 0, 7, 2, 7, _written);

        var result = fdc.Read(6, 0, 7, 2, 7);
        Assert.Equal(_written, result.Data);
        result.AssertStatus(0x40, 0x80, 0x00);
        // The DSK keeps the status bytes in the track's header, so the whole disk is reported.
        var disk = fdc.Machine.TakeDiskChanges(0)!.NewLayout;
        Assert.NotNull(disk);
        var sector = disk.Tracks[6 * disk.SideCount].Sectors.Single(x => x.R == 7);
        Assert.Equal((0, 0), (sector.St1, sector.St2));
        Assert.Equal(_written, sector.Data);
    }

    [Fact]
    public void A_deleted_write_leaves_a_deleted_data_mark()
    {
        var fdc = new FdcSession("status-bytes");
        fdc.Seek(6);

        fdc.Write(6, 0, 1, 2, 1, _written, command: 0x49);

        Assert.Equal(0x40, fdc.Read(6, 0, 1, 2, 1).St2);
        Assert.Equal(0x00, fdc.Read(6, 0, 1, 2, 1, command: 0x4c).St2);
        Assert.NotNull(fdc.Machine.TakeDiskChanges(0)!.NewLayout);
        // Its mark is the same the next time, so only the sector changes.
        fdc.Write(6, 0, 1, 2, 1, _written, command: 0x49);
        Assert.Null(fdc.Machine.TakeDiskChanges(0)!.NewLayout);
    }

    [Fact]
    public void A_written_weak_sector_reads_the_same_each_time()
    {
        var fdc = new FdcSession("weak-sectors");
        fdc.Seek(4);

        fdc.Write(4, 0, 3, 2, 3, _written);

        for (var i = 0; i < 4; i++)
        {
            Assert.Equal(_written, fdc.Read(4, 0, 3, 2, 3).Data);
        }
    }

    [Fact]
    public void The_drive_reports_every_written_sector_so_the_file_follows_the_disk()
    {
        foreach (var name in new[] { "ds80", "weak-sectors", "short-sector", "mixed-sizes" })
        {
            var fdc = new FdcSession(name);
            var file = DskFile.Write(DskCorpus.Disks[name]());
            foreach (var (cylinder, r, n) in new[] { (1, 3, 3), (3, 5, 2), (4, 3, 2) })
            {
                fdc.Seek((byte)cylinder);
                fdc.Write((byte)cylinder, 0, (byte)r, (byte)n, (byte)r, [.. DskCorpus.Pattern(9, 1, r, 1024)]);
                if (fdc.Machine.TakeDiskChanges(0) is { } changes)
                {
                    file = changes.ApplyTo(file);
                }
            }
            Assert.Equal(DskFile.Write(fdc.Machine.Fdc.Drive(0).ToDiskImage()), file);
        }
    }

    [Fact]
    public void A_format_lays_a_new_track_and_reports_the_new_layout()
    {
        var fdc = new FdcSession("plus3-format0");
        fdc.Seek(3);
        Assert.Equal(1, fdc.Run([0x4a, 0x00]).Chrn[2]);

        // Five 1K sectors, IDs 11 to 15, full of $AA.
        byte[] ids = [.. Enumerable.Range(11, 5).SelectMany(r => new byte[] { 3, 0, (byte)r, 3 })];
        var result = fdc.Run([0x4d, 0x00, 3, 5, 0x40, 0xaa], ids);

        result.AssertStatus(0x00, 0x00, 0x00);
        Assert.Equal([3, 0, 15, 3], result.Chrn);
        // The format ends at the index hole, so the first ID comes next.
        Assert.Equal(11, fdc.Run([0x4a, 0x00]).Chrn[2]);
        var disk = fdc.Machine.TakeDiskChanges(0)!.NewLayout;
        Assert.NotNull(disk);
        // The standard format has one track size and one sector size for the whole disk.
        Assert.Equal(DiskFormat.CpcExtended, disk.Format);
        var track = disk.Tracks[3];
        Assert.Equal([11, 12, 13, 14, 15], track.Sectors.Select(x => (int)x.R));
        Assert.All(track.Sectors, x => Assert.Equal(Enumerable.Repeat((byte)0xaa, 1024), x.Data));
        Assert.Equal((0x40, 0xaa, 3), (track.Gap3, track.Filler, track.SizeCode));
        Assert.Equal(DskCorpus.Pattern(4, 0, 1, 512), disk.Tracks[4].Sectors[0].Data);
        Assert.Equal(Enumerable.Repeat((byte)0xaa, 1024), fdc.Read(3, 0, 13, 3, 13).Data);
        Assert.Null(fdc.Machine.TakeDiskChanges(0));
    }

    [Fact]
    public void A_format_past_the_images_last_track_makes_the_image_longer()
    {
        var fdc = new FdcSession("plus3-format0");
        fdc.Seek(41);
        fdc.Run([0x4d, 0x00, 2, 1, 0x2a, 0xe5], [41, 0, 1, 2]);

        var disk = fdc.Machine.TakeDiskChanges(0)!.NewLayout!;

        Assert.Equal(42, disk.CylinderCount);
        Assert.True(disk.Tracks[40].IsUnformatted);
        Assert.Single(disk.Tracks[41].Sectors);
        Assert.Equal(42, DskFile.Read(DskFile.Write(disk)).CylinderCount);
    }

    [Fact]
    public void Formatting_again_and_again_does_not_fill_the_drive()
    {
        var fdc = new FdcSession("plus3-format0");
        fdc.Seek(7);
        for (var i = 0; i < 40; i++)
        {
            // Eight 8K sectors: 64K a format, in a drive of 1 MB.
            byte[] ids = [.. Enumerable.Range(1, 8).SelectMany(r => new byte[] { 7, 0, (byte)r, 6 })];
            fdc.Run([0x4d, 0x00, 6, 8, 0x2a, (byte)i], ids).AssertStatus(0x00, 0x00, 0x00);
        }
        Assert.Equal(Enumerable.Repeat((byte)39, 8192), fdc.Read(7, 0, 8, 6, 8).Data);
        fdc.Seek(39);
        Assert.Equal(DskCorpus.Pattern(39, 0, 9, 512), fdc.Read(39, 0, 9, 2, 9).Data);
    }

    [Fact]
    public void A_format_the_drive_has_no_room_for_leaves_the_track_unformatted()
    {
        var fdc = new FdcSession("plus3-format0");
        var tracks = 0;
        FdcResult result;
        do
        {
            // Twelve 16K sectors a track: 192K.
            fdc.Seek((byte)tracks);
            byte[] ids = [.. Enumerable.Range(1, 12).SelectMany(r => new byte[] { (byte)tracks, 0, (byte)r, 7 })];
            result = fdc.Run([0x4d, 0x00, 7, 12, 0x2a, (byte)tracks], ids);
        }
        while (result.St1 == 0 && ++tracks < 40);

        result.AssertStatus(0x40, 0x04, 0x00);
        Assert.InRange(tracks, 4, 5);
        var disk = fdc.Machine.TakeDiskChanges(0)!.NewLayout!;
        Assert.True(disk.Tracks[tracks].IsUnformatted);
        Assert.Equal(DskCorpus.Pattern(39, 0, 9, 512), disk.Tracks[39].Sectors.Single(x => x.R == 9).Data);
        // No DSK file has a track this long: the host gets the reason.
        Assert.Throws<DiskFormatException>(() => DskFile.Write(disk));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void A_disk_changed_under_a_running_write_or_format_is_not_written(bool format)
    {
        var fdc = new FdcSession("plus3-format0");
        var machine = fdc.Machine;
        Send(machine, format ? [0x4d, 0x00, 2, 9, 0x2a, 0xe5] : [0x45, 0x00, 0, 0, 1, 2, 9, 0x2a, 0xff]);
        Send(machine, 1, 2, 3);
        var other = DskCorpus.Disks["interleaved"]();

        machine.InsertDisk(0, other, writeProtected: true);
        for (var i = 0; i < 1000 && machine.Fdc.Phase == Upd765Phase.Execution; i++)
        {
            Send(machine, 0x77);
        }

        Assert.Equal(Upd765Phase.Result, machine.Fdc.Phase);
        Assert.Equal(0x48, machine.ReadPort(FdcSession.DataPort));
        Assert.Null(machine.TakeDiskChanges(0));
        Assert.Equal(DskFile.Write(other), DskFile.Write(machine.Fdc.Drive(0).ToDiskImage()));
    }

    [Fact]
    public void A_disk_that_goes_out_takes_its_changes_with_it()
    {
        var fdc = new FdcSession("plus3-format0");
        fdc.Write(0, 0, 1, 2, 1, _written);
        fdc.Machine.EjectDisk(0);
        Assert.Null(fdc.Machine.TakeDiskChanges(0));
    }

    private static ZxSpectrumP3Machine Create(int driveCount = 2) =>
        new(new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Amstrad41, driveCount));

    private static void Send(ZxSpectrumP3Machine machine, params byte[] bytes)
    {
        foreach (var b in bytes)
        {
            machine.WritePort(FdcSession.DataPort, b);
        }
    }
}

/// <summary>A +3 with a corpus disk in drive A: and its motor up to speed, driven through the controller's ports.</summary>
internal sealed class FdcSession
{
    public const ushort MotorPort = 0x1ffd;
    public const ushort StatusPort = 0x2ffd;
    public const ushort DataPort = 0x3ffd;

    public FdcSession(string corpusDisk, bool writeProtected = false)
    {
        Machine.InsertDisk(0, DskFile.Read(DskFile.Write(DskCorpus.Disks[corpusDisk]())), writeProtected);
        // DI, HALT: the frames turn the motor, and the ROM does not use the controller meanwhile.
        Machine.InitCode([0xf3, 0x76], 0x8000);
        Machine.Cpu.PC = 0x8000;
        Machine.WritePort(MotorPort, 0x08);
        for (var i = 0; i < 200 && !Machine.Fdc.Drive(0).Ready; i++)
        {
            Machine.ExecuteFrame();
        }
        Assert.True(Machine.Fdc.Drive(0).Ready);
    }

    public ZxSpectrumP3Machine Machine { get; } = new(new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Amstrad41, 2));

    /// <summary>Sends a command and moves its data: reads it, or writes <paramref name="write"/>.</summary>
    public FdcResult Run(byte[] command, byte[]? write = null) => Run(Machine, command, i => write is not null && i < write.Length ? write[i] : (byte)0);

    public static FdcResult Run(ZxSpectrumP3Machine machine, byte[] command, Func<int, byte> write)
    {
        foreach (var b in command)
        {
            machine.WritePort(DataPort, b);
        }
        var data = new List<byte>();
        var written = 0;
        for (var guard = 0; machine.Fdc.Phase == Upd765Phase.Execution && guard < 200_000; guard++)
        {
            if ((machine.ReadPort(StatusPort) & 0x40) != 0)
            {
                data.Add(machine.ReadPort(DataPort));
            }
            else
            {
                machine.WritePort(DataPort, write(written++));
            }
        }
        var result = new List<byte>();
        while (machine.Fdc.Phase == Upd765Phase.Result)
        {
            result.Add(machine.ReadPort(DataPort));
        }
        return new FdcResult([.. data], [.. result]);
    }

    public FdcResult Read(byte c, byte h, byte r, byte n, byte eot, byte command = 0x46) =>
        Run([command, (byte)(h << 2), c, h, r, n, eot, 0x2a, 0xff]);

    public FdcResult Write(byte c, byte h, byte r, byte n, byte eot, byte[] data, byte command = 0x45) =>
        Run([command, (byte)(h << 2), c, h, r, n, eot, 0x2a, 0xff], data);

    public void Seek(byte cylinder) => Run([0x0f, 0x00, cylinder]);
}

/// <summary>A command's data and its result: ST0, ST1, ST2, C, H, R, N.</summary>
internal sealed record FdcResult(byte[] Data, byte[] Result)
{
    public byte St1 => Result[1];

    public byte St2 => Result[2];

    public byte[] Chrn => Result[3..7];

    public void AssertStatus(byte st0, byte st1, byte st2) => Assert.Equal([st0, st1, st2], Result[..3]);
}
