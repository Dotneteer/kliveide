// The ZX Spectrum +2A/+3 plan's Q3: the random commands build/spp3-reference.mjs sent to the C core's
// floppy controller, sent to the port, which must give the same bytes, results and state.

using System.Text.Json;
using Klive.Emulation.Machines.ZxSpectrumP3;
using Klive.Emulation.Media;
using Xunit;

namespace Klive.Emulation.Tests.ZxSpectrumP3;

public class Upd765ReferenceTests
{
    private static readonly JsonSerializerOptions _jsonOptions = new() { PropertyNameCaseInsensitive = true };

    [Fact]
    public void Every_command_matches_the_C_core()
    {
        var file = Path.Combine(AppContext.BaseDirectory, "ZxSpectrumP3", "Reference", "controller-commands.json");
        var cases = JsonSerializer.Deserialize<Reference>(File.ReadAllText(file), _jsonOptions)!.Cases;
        Assert.NotEmpty(cases);

        for (var number = 0; number < cases.Length; number++)
        {
            var (drives, disks, steps) = cases[number];
            var machine = new ZxSpectrumP3Machine(new ZxSpectrumP3Model(ZxSpectrumP3RomSet.Amstrad41, drives));
            for (var drive = 0; drive < drives; drive++)
            {
                machine.InsertDisk(drive, disks[drive].ToDiskImage(), writeProtected: true);
            }
            for (var i = 0; i < steps.Length; i++)
            {
                var step = steps[i];
                var written = 0;
                var (data, result) = FdcSession.Run(machine, [.. step.Command.Select(b => (byte)b)], place =>
                {
                    written++;
                    return step.Host < 0 ? disks[0].ByteAt(-step.Host - 1 + place) : (byte)step.Host;
                });
                for (var frame = 0; frame < step.Frames; frame++)
                {
                    machine.ExecuteFrame();
                }

                Assert.Equal(
                    $"case {number} step {i}: {Describe(step.Command, step.Data, step.Hash, step.Written, step.Result, step.State)}",
                    $"case {number} step {i}: {Describe(step.Command, data.Length, Fnv1a(data), written, [.. result.Select(b => (int)b)], DiskSpec.FdcState(machine))}");

                if (i < drives)
                {
                    // The first commands select each drive, and the script turns its motor on.
                    machine.WritePort(FdcSession.MotorPort, 0x08);
                    for (var frame = 0; frame < 60; frame++)
                    {
                        machine.ExecuteFrame();
                    }
                }
            }
        }
    }

    private static string Describe(int[] command, int data, uint hash, int written, int[] result, int[] state) =>
        $"[{Hex(command)}] read {data} ({hash:X8}), wrote {written}, result [{Hex(result)}], state [{Hex(state)}]";

    private static string Hex(int[] bytes) => string.Join(' ', bytes.Select(b => b.ToString("X2", System.Globalization.CultureInfo.InvariantCulture)));

    private static uint Fnv1a(byte[] bytes) => bytes.Aggregate(0x811c9dc5u, (hash, b) => (hash ^ b) * 0x01000193u);

    private sealed record Reference(Case[] Cases);

    private sealed record Case(int Drives, DiskSpec[] Disks, Step[] Steps);

    /* Host is the byte a scan is given, or below 0 the place in drive A:'s data its bytes come from */
    private sealed record Step(int[] Command, int Host, int Frames, int Data, uint Hash, int Written, int[] Result, int[] State);
}

/// <summary>
/// A disk as build/spp3-reference.mjs writes it: a sector is C, H, R, N, ST1, ST2, its stored length and
/// its copies, and a track that is <see langword="null"/> is unformatted.
/// </summary>
internal sealed record DiskSpec(int Cylinders, int Sides, int? Fill, int[][]?[] Tracks)
{
    public byte ByteAt(int offset) => (byte)(Fill ?? ((offset * 7) + ((offset >> 8) * 13)));

    public DiskImage ToDiskImage()
    {
        var offset = 0;
        return new DiskImage
        {
            Format = DiskFormat.CpcExtended,
            CylinderCount = Cylinders,
            SideCount = Sides,
            Tracks =
            [
                .. Tracks.Select(track => track is null
                    ? new DiskTrack { IsUnformatted = true }
                    : new DiskTrack { SizeCode = 2, Gap3 = 0x4e, Filler = 0xe5, Sectors = [.. track.Select(Sector)] }),
            ],
        };

        DiskSector Sector(int[] s)
        {
            var data = new byte[s[6] * s[7]];
            for (var i = 0; i < data.Length; i++)
            {
                data[i] = ByteAt(offset++);
            }
            return new DiskSector
            {
                C = (byte)s[0],
                H = (byte)s[1],
                R = (byte)s[2],
                N = (byte)s[3],
                St1 = (byte)s[4],
                St2 = (byte)s[5],
                Data = data,
                Copies = s[7],
            };
        }
    }

    /// <summary>The controller's registers and the selected drive's, as the script's fdcState.</summary>
    public static int[] FdcState(ZxSpectrumP3Machine machine)
    {
        var fdc = machine.Fdc;
        var drive = fdc.Drive(fdc.CurrentDrive);
        return
        [
            fdc.MainStatus, fdc.Sr0, fdc.Sr1, fdc.Sr2, fdc.Sr3, (int)fdc.Phase, (int)fdc.Command,
            fdc.CommandBytesReceived, fdc.ResultBytesLeft, fdc.CurrentDrive,
            drive.CurrentCylinder, drive.CurrentHead, drive.MotorSpeed,
        ];
    }
}
