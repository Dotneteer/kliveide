using Klive.Emulation.Machines.ZxSpectrum128;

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
            var n = i + drive;
            data[i] = (byte)(((n & 0xff) * 7) + ((n >> 8) * 13) + (n >> 16));
        }
        return data;
    }

    /// <summary>The bytes of a sector of such a disk.</summary>
    public static Span<byte> Sector(byte[] disk, int cylinder, int side, int sector) =>
        disk.AsSpan((((((cylinder * 2) + side) * 16) + sector - 1) * SectorSize), SectorSize);

    public static void InsertBetaDisk(this ZxSpectrum128Machine machine, int drive, byte[] data, int cylinders, int sides) =>
        machine.Beta.Controller.InsertDisk(drive, data, cylinders, sides, writeProtected: true);
}
