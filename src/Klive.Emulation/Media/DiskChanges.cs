// Ported from the current Klive IDE's src/emu/machines/disk/disk-changes.ts, commit 9189b86a72 (ZX
// Spectrum +2A/+3 plan, D1, D4). Its map from a packed key to bytes is typed here. A TR-DOS disk's
// changes (ZX Spectrum clones plan, D3) go the same way: its track and sector give the place in the file.

namespace Klive.Emulation.Media;

/// <summary>
/// A sector the machine wrote, by its place: its track's index in the image and its own in the track.
/// Its ID would not do, as protected disks repeat IDs.
/// </summary>
/// <param name="TrackIndex">The track's index in <see cref="DiskImage.Tracks"/>.</param>
/// <param name="SectorIndex">The sector's index in <see cref="DiskTrack.Sectors"/>.</param>
/// <param name="Data">The sector's new bytes.</param>
public sealed record DiskSectorChange(int TrackIndex, int SectorIndex, byte[] Data);

/// <summary>A part of a disk image's file to overwrite.</summary>
/// <param name="Position">Where it starts in the file.</param>
/// <param name="Data">The new bytes.</param>
public readonly record struct DiskFileWrite(int Position, ReadOnlyMemory<byte> Data);

/// <summary>
/// What a machine wrote on a disk since it was last asked: the sectors, or, when the disk's layout
/// changed (a track was formatted, a damaged sector written over), the whole disk as it is now.
/// </summary>
public sealed class DiskChanges
{
    private DiskChanges(IReadOnlyList<DiskSectorChange> sectors, DiskImage? newLayout)
    {
        Sectors = sectors;
        NewLayout = newLayout;
    }

    /// <summary>Changes to sectors; the layout is as it was.</summary>
    public static DiskChanges OfSectors(params IReadOnlyList<DiskSectorChange> sectors)
    {
        ArgumentNullException.ThrowIfNull(sectors);
        return new DiskChanges(sectors, null);
    }

    /// <summary>A new layout: the disk is now <paramref name="disk"/>.</summary>
    public static DiskChanges OfNewLayout(DiskImage disk)
    {
        ArgumentNullException.ThrowIfNull(disk);
        return new DiskChanges([], disk);
    }

    /// <summary>The sectors written; none when there is a new layout.</summary>
    public IReadOnlyList<DiskSectorChange> Sectors { get; }

    /// <summary>The whole disk, or <see langword="null"/> when the layout is the same.</summary>
    public DiskImage? NewLayout { get; }

    /// <summary>
    /// Where the changed sectors go in the file <paramref name="disk"/> was read from. A sector is
    /// written at its stored length, so the file's layout stays: one stored short keeps only those
    /// bytes, and a weak one gets the new bytes in every copy, as it reads the same from then on.
    /// </summary>
    public IReadOnlyList<DiskFileWrite> FileWrites(DiskImage disk)
    {
        ArgumentNullException.ThrowIfNull(disk);
        var writes = new List<DiskFileWrite>();
        foreach (var (trackIndex, sectorIndex, data) in Sectors)
        {
            if (trackIndex < 0 || trackIndex >= disk.Tracks.Count
                || sectorIndex < 0 || sectorIndex >= disk.Tracks[trackIndex].Sectors.Count)
            {
                throw new DiskFormatException(
                    DiskFormatError.NoSector, $"The disk image has no sector #{sectorIndex} on track #{trackIndex}.");
            }
            var sector = disk.Tracks[trackIndex].Sectors[sectorIndex];
            var copyLength = sector.Data.Length / sector.Copies;
            var bytes = data.AsMemory(0, Math.Min(copyLength, data.Length));
            for (var copy = 0; copy < sector.Copies; copy++)
            {
                writes.Add(new DiskFileWrite(sector.DataPosition + (copy * copyLength), bytes));
            }
        }
        return writes;
    }

    /// <summary>
    /// The file <paramref name="contents"/> of <paramref name="disk"/> after the changes: a new array,
    /// so a failure leaves the old one as it was. The disk is the one the file was read as, or the last
    /// <see cref="NewLayout"/> written to it. Do not read a TRD file again for it: a machine may have
    /// written another geometry in its information sector.
    /// </summary>
    public byte[] ApplyTo(ReadOnlySpan<byte> contents, DiskImage disk)
    {
        if (NewLayout is not null)
        {
            return NewLayout.Format == DiskFormat.Trd ? TrdFile.Write(NewLayout) : DskFile.Write(NewLayout);
        }
        return Patch(contents, FileWrites(disk));
    }

    /// <summary>The file after some writes; longer when they pass its end, as a TRD file may leave out its last tracks.</summary>
    private static byte[] Patch(ReadOnlySpan<byte> contents, IReadOnlyList<DiskFileWrite> writes)
    {
        var length = writes.Count == 0 ? 0 : writes.Max(w => w.Position + w.Data.Length);
        var result = new byte[Math.Max(contents.Length, length)];
        contents.CopyTo(result);
        foreach (var (position, data) in writes)
        {
            data.Span.CopyTo(result.AsSpan(position));
        }
        return result;
    }

    /// <summary>
    /// The DSK file <paramref name="contents"/> after the changes: a new array, so a failure leaves
    /// the old one as it was. A layout the DSK format does not hold is a <see cref="DiskFormatException"/>.
    /// </summary>
    public byte[] ApplyTo(ReadOnlySpan<byte> contents) => ApplyTo(contents, NewLayout ?? DskFile.Read(contents));
}
