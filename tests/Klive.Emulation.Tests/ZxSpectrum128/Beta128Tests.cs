// Ported from the current Klive IDE's test/sp128-hw/beta128/wd1793.test.ts, commit 9189b86a72 (ZX
// Spectrum clones plan, D1, D2): the interface, its trap and the reading commands, from a program. The
// expected values are the FD179X data sheet's and the Beta 128 documentation's. The cases that
// write come with writing (step 3), and the host's with the host (step 4).

using Klive.Emulation.Machines.ZxSpectrum128;
using Klive.Emulation.Media;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum128;

public class Beta128Tests
{
    /* At the Pentagon's 3.5 MHz: a millisecond, a byte at 250 kbit/s, and a turn at 300 rpm */
    private const int Millisecond = 3500;
    private const int ByteTime = 112;
    private const int Revolution = 700_000;

    /* The system register: drive A:, reset released, HLT and MFM; the side bit is inverted */
    private const byte Side0 = 0x5c;
    private const byte Side1 = 0x4c;

    private const byte StatusBusy = 0x01;
    private const byte StatusTrack0Lost = 0x04;
    private const byte StatusSeekRnf = 0x10;
    private const byte StatusHead = 0x20;
    private const byte StatusProtected = 0x40;
    private const byte StatusNotReady = 0x80;

    private static readonly byte[] _disk = BetaDisk.Bytes(80);

    // ------------------------------------------------------------------------------------------
    // The interface

    [Fact]
    public void Only_a_Pentagon_with_a_TR_DOS_ROM_has_the_interface()
    {
        var machine = new ZxSpectrum128Machine(ZxSpectrum128Model.Pentagon128);
        Assert.False(machine.HasBeta128);

        machine.SetTrdosRom(Beta128TestRom.Build());
        Assert.False(machine.HasBeta128);
        machine.HardReset();
        Assert.True(machine.HasBeta128);

        machine.HardReset(ZxSpectrum128Model.Sinclair128);
        Assert.False(machine.HasBeta128);

        machine.SetTrdosRom([]);
        machine.HardReset(ZxSpectrum128Model.Pentagon128);
        Assert.False(machine.HasBeta128);
        Assert.Throws<ArgumentException>(() => machine.SetTrdosRom(new byte[0x2000]));
    }

    [Theory]
    [InlineData(0x10, 0x3d00, true)]
    [InlineData(0x10, 0x3dff, true)]
    [InlineData(0x10, 0x3cff, false)]
    [InlineData(0x10, 0x3e00, false)]
    [InlineData(0x00, 0x3d00, false)]
    public void A_fetch_from_3D00_to_3DFF_with_48_BASIC_in_pages_TR_DOS_in(byte port7ffd, int address, bool paged)
    {
        var machine = CreatePentagon(null);
        machine.WritePort(0x7ffd, port7ffd);
        machine.Cpu.PC = (ushort)address;

        machine.ExecuteInstruction();

        Assert.Equal(paged, machine.TrdosPaged);
    }

    [Fact]
    public void Without_the_interface_nothing_pages()
    {
        var machine = new ZxSpectrum128Machine(ZxSpectrum128Model.Pentagon128);
        machine.WritePort(0x7ffd, 0x10);
        machine.Cpu.PC = 0x3d00;

        machine.ExecuteInstruction();

        Assert.False(machine.TrdosPaged);
        Assert.Equal(0xff, machine.ReadPort(0xff));
    }

    [Fact]
    public void The_trapped_fetch_reads_TR_DOS_and_one_from_RAM_pages_it_out()
    {
        var machine = CreatePentagon(null);

        machine.Call(Beta128TestRom.Sys, Side1);

        // The OUT ran from the ROM, and the port took it, so both were in.
        Assert.Equal(Side1, machine.Beta.SystemRegister);
        Assert.False(machine.TrdosPaged);
        Assert.Equal(machine.ReadRomBank(1, 0x3d00), machine.ReadMemory(0x3d00));
    }

    [Fact]
    public void A_data_read_from_the_traps_addresses_pages_nothing()
    {
        var machine = CreatePentagon(null);
        machine.WritePort(0x7ffd, 0x10);
        machine.InitCode([0x3a, 0x00, 0x3d], 0x8000); // LD A,($3D00)
        machine.Cpu.PC = 0x8000;

        machine.ExecuteInstruction();

        Assert.Equal(machine.ReadRomBank(1, 0x3d00), (byte)(machine.Cpu.AF >> 8));
        Assert.False(machine.TrdosPaged);
    }

    [Fact]
    public void The_ports_answer_only_while_TR_DOS_is_in()
    {
        var machine = CreatePentagon(_disk);

        machine.WritePort(0xff, Side1);

        Assert.Equal(Side0, machine.Beta.SystemRegister);
        Assert.Equal(0xff, machine.ReadPort(0x1f));
    }

    [Fact]
    public void A_reset_pages_TR_DOS_out_and_keeps_the_disk()
    {
        var machine = CreatePentagon(_disk);
        machine.SetTrdosPaged(true);

        machine.Reset();

        Assert.False(machine.TrdosPaged);
        Assert.Equal(0, machine.Beta.SystemRegister);
        Assert.True(machine.Beta.Controller.HasDisk(0));
    }

    // The C core does not check this: TR-DOS's own code at the ROM loader's address is not the loader.
    [Theory]
    [InlineData(false, true)]
    [InlineData(true, false)]
    public void The_tapes_trap_is_48_BASICs_alone(bool trdosPaged, bool loads)
    {
        var machine = CreatePentagon(null);
        machine.InsertTape(TapeFile.Read([0x03, 0x00, 0xff, 0x12, 0xed]).Blocks);
        machine.FastLoad = false;
        machine.WritePort(0x7ffd, 0x10);
        machine.SetTrdosPaged(trdosPaged);
        machine.Cpu.PC = 0x056c;

        machine.ExecuteInstruction();

        Assert.Equal(loads, machine.TapeMode != 0);
    }

    // ------------------------------------------------------------------------------------------
    // Type I commands

    [Fact]
    public void Seek_and_Restore_move_the_head_and_the_track_register()
    {
        var machine = CreatePentagon(_disk);

        var sought = Seek(machine, 30);
        Assert.Equal((30, 30), Heads(machine));
        Assert.Equal(0, sought.A & (StatusTrack0Lost | StatusBusy));
        Assert.InRange(sought.Tacts, 30 * 6 * Millisecond, (30 * 6 * Millisecond) + 3000);

        var restored = machine.Call(Beta128TestRom.Wait, 0x00);
        Assert.Equal((0, 0), Heads(machine));
        Assert.Equal(StatusTrack0Lost, restored.A & StatusTrack0Lost);
    }

    [Theory]
    [InlineData(0, 6)]
    [InlineData(1, 12)]
    [InlineData(2, 20)]
    [InlineData(3, 30)]
    public void The_commands_low_bits_set_the_step_rate(byte rate, int milliseconds)
    {
        var machine = CreatePentagon(_disk);

        var sought = Seek(machine, 4, (byte)(0x10 | rate));

        Assert.InRange(sought.Tacts, 4 * milliseconds * Millisecond, (4 * milliseconds * Millisecond) + 3000);
    }

    [Fact]
    public void The_steps_update_the_track_register_only_with_the_u_flag()
    {
        var machine = CreatePentagon(_disk);

        // Step In twice with u, once without; Step Out with u; Step, which goes out again, without.
        machine.Call(Beta128TestRom.Wait, 0x50);
        machine.Call(Beta128TestRom.Wait, 0x50);
        Assert.Equal((2, 2), Heads(machine));
        machine.Call(Beta128TestRom.Wait, 0x40);
        Assert.Equal((2, 3), Heads(machine));
        machine.Call(Beta128TestRom.Wait, 0x70);
        Assert.Equal((1, 2), Heads(machine));
        machine.Call(Beta128TestRom.Wait, 0x20);
        Assert.Equal((1, 1), Heads(machine));
    }

    [Fact]
    public void Verify_reads_an_ID_after_30_ms_and_fails_after_five_turns_on_a_track_the_disk_lacks()
    {
        var machine = CreatePentagon(BetaDisk.Bytes(40), cylinders: 40);

        var good = Seek(machine, 10, 0x14);
        Assert.Equal(0, good.A & StatusSeekRnf);
        Assert.InRange(good.Tacts, (10 * 6 * Millisecond) + (30 * Millisecond), (10 * 6 * Millisecond) + (30 * Millisecond) + Revolution);

        var bad = Seek(machine, 60, 0x14);
        Assert.Equal(StatusSeekRnf, bad.A & StatusSeekRnf);
        Assert.True(bad.Tacts >= (50 * 6 * Millisecond) + (30 * Millisecond) + (5 * Revolution));
    }

    [Fact]
    public void The_Index_bit_pulses_once_a_turn()
    {
        var machine = CreatePentagon(_disk);

        var (edges, _, _, _, tacts) = machine.Call(Beta128TestRom.IndexCount);

        Assert.InRange(edges, tacts / Revolution, (tacts / Revolution) + 1);
        Assert.True(edges > 3);
    }

    [Fact]
    public void The_head_unloads_after_15_turns_without_a_command()
    {
        var machine = CreatePentagon(_disk);

        Assert.Equal(StatusHead, machine.Call(Beta128TestRom.Wait, 0x08).A & StatusHead);
        Assert.Equal(StatusHead, machine.Call(Beta128TestRom.Status).A & StatusHead);
        machine.SetTacts(machine.Tacts + (15 * Revolution));

        Assert.Equal(0, machine.Call(Beta128TestRom.Status).A & StatusHead);
    }

    // ------------------------------------------------------------------------------------------
    // Type II commands

    [Theory]
    [InlineData(Side0, 0)]
    [InlineData(Side1, 1)]
    public void A_sector_reads_from_the_selected_side_at_the_disks_rate(byte system, int side)
    {
        var machine = CreatePentagon(_disk);
        Seek(machine, 1);
        machine.Call(Beta128TestRom.Sys, system);
        machine.Call(Beta128TestRom.Sector, 5);

        var read = machine.Call(Beta128TestRom.Read, 0x80);

        Assert.Equal(0, read.A);
        Assert.Equal(BetaDisk.Sector(_disk, 1, side, 5).ToArray(), Buffer(machine, read.Stored));
        Assert.InRange(read.Tacts, 256 * ByteTime, Revolution + (260 * ByteTime));
    }

    [Theory]
    [InlineData(17, 0)]
    [InlineData(1, 5)]
    public void Record_Not_Found_comes_after_four_turns(byte sector, byte track)
    {
        var machine = CreatePentagon(_disk);
        machine.Call(Beta128TestRom.Sector, sector);
        machine.Call(Beta128TestRom.Track, track);

        var read = machine.Call(Beta128TestRom.Read, 0x80);

        Assert.Equal(StatusSeekRnf, read.A);
        Assert.Equal(0, read.Stored);
        Assert.True(read.Tacts >= 4 * Revolution);
    }

    [Fact]
    public void A_multiple_read_goes_on_to_the_last_sector_and_then_finds_no_record()
    {
        var machine = CreatePentagon(_disk);
        machine.Call(Beta128TestRom.Sector, 1);

        var read = machine.Call(Beta128TestRom.Read, 0x90);

        Assert.Equal(StatusSeekRnf, read.A);
        Assert.Equal(_disk[..(16 * 256)], Buffer(machine, read.Stored));
    }

    [Theory]
    [InlineData(0xa0)]
    [InlineData(0xf0)]
    public void A_protected_disk_refuses_the_writing_commands(byte command)
    {
        var machine = CreatePentagon(_disk);
        machine.Call(Beta128TestRom.Sector, 1);

        var write = machine.Call(Beta128TestRom.Write, command);

        Assert.Equal(StatusProtected, write.A);
        Assert.Equal(_disk[..256], Buffer(machine, machine.Call(Beta128TestRom.Read, 0x80).Stored));
    }

    [Fact]
    public void A_CPU_slower_than_the_disk_loses_data()
    {
        var machine = CreatePentagon(_disk);
        machine.Call(Beta128TestRom.Sector, 1);

        Assert.Equal(StatusTrack0Lost, machine.Call(Beta128TestRom.SlowRead, 0x80).A & StatusTrack0Lost);
    }

    [Fact]
    public void An_empty_drive_is_not_ready_and_runs_no_reads()
    {
        var machine = CreatePentagon(null);

        var read = machine.Call(Beta128TestRom.Read, 0x80);

        Assert.Equal(StatusNotReady, read.A);
        Assert.Equal(0, read.Stored);
        Assert.True(read.Tacts < 1000);
    }

    // ------------------------------------------------------------------------------------------
    // Type III commands

    [Fact]
    public void Read_Address_gives_the_next_ID_and_puts_its_track_in_the_sector_register()
    {
        var machine = CreatePentagon(_disk);
        Seek(machine, 7);

        var read = machine.Call(Beta128TestRom.Read, 0xc0);

        var id = Buffer(machine, read.Stored);
        Assert.Equal(6, id.Length);
        Assert.Equal((7, 0, 1), (id[0], id[1], id[3]));
        Assert.InRange(id[2], 1, 16);
        Assert.Equal(Crc([0xa1, 0xa1, 0xa1, 0xfe, .. id[..4]]), (id[4] << 8) | id[5]);
        Assert.Equal((7 << 8) | 7, machine.Call(Beta128TestRom.Registers).BC);
    }

    [Fact]
    public void Read_Track_gives_a_whole_turn_with_its_address_marks()
    {
        var machine = CreatePentagon(_disk);

        var raw = Buffer(machine, machine.Call(Beta128TestRom.Read, 0xe0).Stored);

        Assert.Equal(6250, raw.Length);
        var id = raw.AsSpan().IndexOf((ReadOnlySpan<byte>)[0xa1, 0xfe, 0, 0, 1, 1]);
        Assert.Equal(114, id);
        var data = raw.AsSpan().IndexOf((ReadOnlySpan<byte>)[0xa1, 0xfb]) + 2;
        Assert.Equal(_disk[..256], raw[data..(data + 256)]);
        Assert.Equal(Crc([0xa1, 0xa1, 0xa1, 0xfb, .. _disk[..256]]), (raw[data + 256] << 8) | raw[data + 257]);
    }

    // ------------------------------------------------------------------------------------------
    // Force Interrupt and the reset line

    [Fact]
    public void Force_Interrupt_ends_a_command_and_interrupts_only_when_asked()
    {
        var machine = CreatePentagon(_disk);
        var fdc = machine.Beta.Controller;
        machine.Call(Beta128TestRom.Sector, 17);
        machine.Call(Beta128TestRom.Command, 0x80);
        Assert.True(fdc.Busy);

        machine.Call(Beta128TestRom.Command, 0xd0);
        Assert.Equal((false, false), (fdc.Busy, fdc.Intrq));

        machine.Call(Beta128TestRom.Command, 0xd8);
        Assert.True(fdc.Intrq);
        // With no command to end, the status shows the Type I bits.
        Assert.Equal(StatusTrack0Lost, machine.Call(Beta128TestRom.Status).A & StatusTrack0Lost);
        Assert.False(fdc.Intrq);
    }

    [Fact]
    public void The_reset_line_resets_the_controller_and_its_release_runs_a_Restore()
    {
        var machine = CreatePentagon(_disk);
        Seek(machine, 20);

        machine.Call(Beta128TestRom.Sys, Side0 & 0xfb);
        Assert.Equal(StatusNotReady, machine.Call(Beta128TestRom.Status).A & StatusNotReady);

        machine.Call(Beta128TestRom.Sys, Side0);
        machine.Call(Beta128TestRom.WaitIntrq);
        Assert.Equal((0, 0), Heads(machine));
    }

    [Fact]
    public void Drive_numbers_without_a_drive_are_not_ready()
    {
        var machine = CreatePentagon(_disk);

        machine.Call(Beta128TestRom.Sys, Side0 | 0x02);

        Assert.Equal(StatusNotReady, machine.Call(Beta128TestRom.Status).A & StatusNotReady);
        Assert.Equal(StatusNotReady, machine.Call(Beta128TestRom.Read, 0xe0).A);
    }

    /* A Pentagon with the test ROM, a disk in drive A: unless null, and the controller out of its reset */
    private static ZxSpectrum128Machine CreatePentagon(byte[]? disk, int cylinders = 80)
    {
        var machine = new ZxSpectrum128Machine(ZxSpectrum128Model.Pentagon128);
        machine.SetTrdosRom(Beta128TestRom.Build());
        machine.HardReset();
        if (disk is not null)
        {
            machine.InsertBetaDisk(0, disk, cylinders, sides: 2);
        }
        machine.Call(Beta128TestRom.Sys, Side0);
        machine.Call(Beta128TestRom.WaitIntrq);
        return machine;
    }

    private static CallResult Seek(ZxSpectrum128Machine machine, byte cylinder, byte command = 0x10)
    {
        machine.Call(Beta128TestRom.Data, cylinder);
        return machine.Call(Beta128TestRom.Wait, command);
    }

    private static (int Register, int Head) Heads(ZxSpectrum128Machine machine) =>
        (machine.Beta.Controller.Track, machine.Beta.Controller.HeadCylinder(0));

    private static byte[] Buffer(ZxSpectrum128Machine machine, int length)
    {
        var data = new byte[length];
        for (var i = 0; i < length; i++)
        {
            data[i] = machine.ReadMemory(Beta128TestRom.Buffer + i);
        }
        return data;
    }

    private static int Crc(byte[] bytes)
    {
        var crc = 0xffff;
        foreach (var b in bytes)
        {
            crc ^= b << 8;
            for (var i = 0; i < 8; i++)
            {
                crc = ((crc & 0x8000) != 0 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
            }
        }
        return crc;
    }
}
