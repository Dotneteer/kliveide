using Klive.Emulation.Machines.ZxSpectrum128;
using Klive.Emulation.Media;

namespace Klive.Emulation.Tests.ZxSpectrum128;

/// <summary>Disks for the Beta 128's drives, in the controller's layout: by cylinder, with two sides.</summary>
internal static class BetaDisk
{
    public const int SectorSize = 256;
    private const int CylinderSize = 2 * 16 * SectorSize;

    /// <summary>A disk's bytes, different in each sector, as build/sp128-reference.mjs makes them.</summary>
    public static byte[] Bytes(int cylinders, int drive = 0)
    {
        var data = new byte[cylinders * CylinderSize];
        for (var i = 0; i < data.Length; i++)
        {
            data[i] = ByteAt(i + drive);
        }
        return data;
    }

    /// <summary>The pattern's byte at a place, as the script's diskByte.</summary>
    public static byte ByteAt(int place) => (byte)(((place & 0xff) * 7) + ((place >> 8) * 13) + (place >> 16));

    /// <summary>What a formatter gives Write Track, as the script's formatTrack.</summary>
    public static byte[] FormatTrack(int cylinder, int side, int place, int flaw)
    {
        var track = new List<byte>();
        Fill(40, 0x4e);
        for (var r = 1; r <= 16; r++)
        {
            Fill(12, 0);
            track.AddRange([0xf5, 0xf5, 0xf5, 0xfe, (byte)cylinder, (byte)side, (byte)r, (byte)(r == flaw ? 2 : 1), 0xf7]);
            Fill(22, 0x4e);
            Fill(12, 0);
            track.AddRange([0xf5, 0xf5, 0xf5, 0xfb]);
            for (var i = 0; i < SectorSize; i++)
            {
                track.Add(ByteAt(place + (r * SectorSize) + i));
            }
            track.Add(0xf7);
            Fill(24, 0x4e);
        }
        Fill(6400 - track.Count, 0x4e);
        return [.. track];

        void Fill(int count, byte value) => track.AddRange(Enumerable.Repeat(value, count));
    }

    /// <summary>A disk of the pattern's bytes, whatever its information sector says of it.</summary>
    public static DiskImage Image(int cylinders, int sides, int drive = 0)
    {
        var data = Bytes(cylinders, drive);
        return new DiskImage
        {
            Format = DiskFormat.Trd,
            CylinderCount = cylinders,
            SideCount = sides,
            Tracks = [.. Enumerable.Range(0, cylinders * sides).Select(
                i => TrdFile.Track(i, sides, sector => Sector(data, i / sides, i % sides, sector).ToArray()))],
        };
    }

    /// <summary>The checksum of the disk in a drive, as the script's betaDiskChecksum.</summary>
    public static uint Checksum(ZxSpectrum128Machine machine, int drive)
    {
        var fdc = machine.Beta.Controller;
        if (drive > 1 || !fdc.HasDisk(drive))
        {
            return 0;
        }
        var hash = 0x811c9dc5u;
        Add((byte)fdc.Cylinders(drive));
        Add((byte)fdc.Sides(drive));
        foreach (var b in fdc.DiskData(drive)[..(fdc.Cylinders(drive) * CylinderSize)])
        {
            Add(b);
        }
        return hash;

        void Add(byte b) => hash = (hash ^ b) * 0x01000193u;
    }

    /// <summary>The bytes of a sector of such a disk.</summary>
    public static Span<byte> Sector(byte[] disk, int cylinder, int side, int sector) =>
        disk.AsSpan((((((cylinder * 2) + side) * 16) + sector - 1) * SectorSize), SectorSize);

    public static void InsertBetaDisk(this ZxSpectrum128Machine machine, int drive, byte[] data, int cylinders, int sides) =>
        machine.Beta.Controller.InsertDisk(drive, data, cylinders, sides, writeProtected: true);
}
