// The ZX Spectrum clones plan's Q4: the random accesses build/sp128-reference.mjs made to the C core's
// Beta 128, made to the port, which must give the same bytes at the same tacts, the same state and the
// same disks. What it wrote, taken after every step, must also keep the disks' files as the disks are.

using System.Text.Json;
using Klive.Emulation.Machines.ZxSpectrum128;
using Klive.Emulation.Media;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrum128;

public class Wd1793ReferenceTests
{
    private static readonly JsonSerializerOptions _jsonOptions = new() { PropertyNameCaseInsensitive = true };

    [Theory]
    [InlineData("beta128-commands")]
    [InlineData("beta128-writes")]
    public void Every_access_matches_the_C_core(string name)
    {
        var file = Path.Combine(AppContext.BaseDirectory, "ZxSpectrum128", "Reference", $"{name}.json");
        var (writable, cases) = JsonSerializer.Deserialize<Reference>(File.ReadAllText(file), _jsonOptions)!;
        Assert.NotEmpty(cases);
        var writtenDisks = 0;

        for (var number = 0; number < cases.Length; number++)
        {
            var (multiplier, disks, steps, checksums) = cases[number];
            var files = new (byte[] Contents, DiskImage Disk)?[disks.Length];
            var written = new bool[disks.Length];
            var machine = new ZxSpectrum128Machine(ZxSpectrum128Model.Pentagon128);
            machine.SetTrdosRom(new byte[0x4000]);
            machine.HardReset();
            machine.TargetClockMultiplier = multiplier;
            machine.ExecuteFrame();
            for (var drive = 0; drive < disks.Length; drive++)
            {
                if (disks[drive] is { } disk)
                {
                    var image = BetaDisk.Image(disk.Cylinders, disk.Sides, drive);
                    files[drive] = (TrdFile.Write(image), image);
                    machine.InsertDisk(drive, image, writeProtected: !writable);
                }
            }
            machine.SetTrdosPaged(true);

            var start = machine.Tacts;
            for (var i = 0; i < steps.Length; i++)
            {
                var step = steps[i];
                var (bytes, hash) = Run(machine, step.Op, multiplier);
                var op = string.Join(' ', step.Op.Select(e => e.ToString()));
                Assert.Equal(
                    $"case {number} step {i} ({op}): {Describe(step.Bytes, step.Hash, step.Tacts, step.State)}",
                    $"case {number} step {i} ({op}): {Describe(bytes, hash, machine.Tacts - start, State(machine))}");
                if (step.Disk is { } checksum)
                {
                    Assert.True(
                        checksum == BetaDisk.Checksum(machine, machine.Beta.SystemRegister & 3),
                        $"case {number} step {i} ({op}): the disk differs");
                }
                for (var drive = 0; drive < files.Length; drive++)
                {
                    if (machine.TakeDiskChanges(drive) is { } changes)
                    {
                        written[drive] = true;
                        var (contents, disk) = files[drive]!.Value;
                        files[drive] = (changes.ApplyTo(contents, disk), changes.NewLayout ?? disk);
                    }
                }
            }
            for (var drive = 0; drive < files.Length; drive++)
            {
                if (checksums is not null)
                {
                    Assert.Equal(checksums[drive], BetaDisk.Checksum(machine, drive));
                }
                if (files[drive] is { } kept)
                {
                    // These disks' information sectors are the pattern's, so a disk of one side nobody wrote
                    // is not the shape its file would be read as.
                    Assert.Equal(TrdFile.Write(written[drive] ? machine.GetDisk(drive)! : kept.Disk), kept.Contents);
                    writtenDisks += written[drive] ? 1 : 0;
                }
            }
        }
        Assert.Equal(writable, writtenDisks > 50);
    }

    private static (int Bytes, uint Hash) Run(ZxSpectrum128Machine machine, JsonElement[] op, int multiplier)
    {
        var bytes = 0;
        var hash = 0x811c9dc5u;
        if (op[0].GetString() == "out")
        {
            machine.WritePort((ushort)op[1].GetInt32(), (byte)op[2].GetInt32());
            machine.SetTacts(machine.Tacts + op[3].GetInt32());
            return (bytes, hash);
        }
        var write = op[0].GetString() == "write";
        var place = write ? op[3].GetInt32() : 0;
        var limit = write ? op[4].GetInt32() : int.MaxValue;
        var format = op.Length > 5 && op[5].ValueKind == JsonValueKind.Array ? op[5].EnumerateArray().Select(e => e.GetInt32()).ToArray() : null;
        var track = format is null ? null : BetaDisk.FormatTrack(format[0], format[1], place, format[2]);

        machine.WritePort(0x1f, (byte)op[1].GetInt32());
        var end = machine.Tacts + (multiplier * 3850000L);
        while (machine.Tacts < end && bytes < limit)
        {
            var lines = machine.ReadPort(0xff);
            if ((lines & 0x40) != 0 && write)
            {
                machine.WritePort(0x7f, track is null ? BetaDisk.ByteAt(place + bytes) : track[bytes]);
                bytes++;
            }
            else if ((lines & 0x40) != 0)
            {
                hash = (hash ^ machine.ReadPort(0x7f)) * 0x01000193u;
                bytes++;
            }
            else if ((lines & 0x80) != 0)
            {
                break;
            }
            machine.SetTacts(machine.Tacts + op[2].GetInt32());
        }
        return (bytes, hash);
    }

    private static int[] State(ZxSpectrum128Machine machine)
    {
        var fdc = machine.Beta.Controller;
        fdc.SetTime(machine.Tacts, 3500.0 * machine.ClockMultiplier);
        var status = fdc.ReadStatus();
        return
        [
            fdc.Busy ? 1 : 0, status, fdc.Track, fdc.Sector, fdc.Data, fdc.Command, fdc.Intrq ? 1 : 0, fdc.Drq ? 1 : 0,
            machine.Beta.SystemRegister, fdc.HeadCylinder(0), fdc.HeadCylinder(1),
        ];
    }

    private static string Describe(int bytes, uint hash, long tacts, int[] state) =>
        $"read {bytes} ({hash:X8}) by {tacts}, state [{string.Join(' ', state)}]";

    private sealed record Reference(bool Writable, Case[] Cases);

    /* A drive's disk is null when the drive is empty */
    private sealed record Case(int Multiplier, Disk?[] Disks, Step[] Steps, uint[]? Checksums);

    private sealed record Disk(int Cylinders, int Sides);

    private sealed record Step(JsonElement[] Op, int Bytes, uint Hash, long Tacts, int[] State, uint? Disk);
}
