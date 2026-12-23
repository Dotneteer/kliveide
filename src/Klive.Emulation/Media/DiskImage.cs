// Ported from the current Klive IDE's src/emu/machines/disk/ (DiskInformation.ts, DiskImageError.ts),
// commit 9189b86a72 (ZX Spectrum +2A/+3 plan, D1).

namespace Klive.Emulation.Media;

/// <summary>The container formats of a disk image.</summary>
public enum DiskFormat
{
    /// <summary>The standard CPC DSK: every track's block has the same size.</summary>
    Cpc,

    /// <summary>The extended CPC DSK: unformatted tracks, sectors of any size, weak sectors.</summary>
    CpcExtended,

    /// <summary>A TR-DOS disk's TRD: sixteen sectors of 256 bytes on every track (<see cref="TrdFile"/>).</summary>
    Trd,
}

/// <summary>Why a disk image cannot be read, written or changed.</summary>
public enum DiskFormatError
{
    /// <summary>The file is not a DSK.</summary>
    NotDsk,

    /// <summary>The DSK's header is damaged.</summary>
    BadHeader,

    /// <summary>The number of sides is not one or two.</summary>
    BadSides,

    /// <summary>The number of tracks is more than the format holds, or none.</summary>
    BadTracks,

    /// <summary>The file ends before its contents do.</summary>
    Truncated,

    /// <summary>A track's block does not start with its header.</summary>
    MissingTrackInfo,

    /// <summary>A track's sectors do not fit its block, or the format.</summary>
    BadTrack,

    /// <summary>A track is larger than the format holds.</summary>
    TooLarge,

    /// <summary>A change is for a sector the image does not have.</summary>
    NoSector,

    /// <summary>The file is not an SCL.</summary>
    NotScl,

    /// <summary>The disk is another system's: a TR-DOS disk in a +3's drive, or a +3's in a Beta 128's.</summary>
    OtherSystem,
}

/// <summary>A disk image that cannot be read, written or changed; the message says why.</summary>
public sealed class DiskFormatException(DiskFormatError error, string message) : Exception(message)
{
    /// <summary>The reason.</summary>
    public DiskFormatError Error { get; } = error;
}

/// <summary>A disk: its tracks and their sectors, as a disk image file stores them.</summary>
public sealed class DiskImage
{
    /// <summary>The file's format.</summary>
    public required DiskFormat Format { get; init; }

    /// <summary>The sides, 1 or 2.</summary>
    public required int SideCount { get; init; }

    /// <summary>The tracks on each side.</summary>
    public required int CylinderCount { get; init; }

    /// <summary>The program that made the file, up to 14 characters.</summary>
    public string Creator { get; init; } = "";

    /// <summary>The tracks in the file's order: a track's index is <c>cylinder * SideCount + side</c>.</summary>
    public required IReadOnlyList<DiskTrack> Tracks { get; init; }

    /// <summary>A standard DSK's size of every track's block, its header included; 0 when there is none.</summary>
    public int StandardTrackSize { get; init; }

    /// <summary>The bytes after the last track (an extended DSK's Offset-Info block, for example, or what is past the last cylinder of a TRD), kept as they are.</summary>
    public byte[] Trailer { get; init; } = [];
}

/// <summary>A track of a disk, one side of a cylinder.</summary>
public sealed class DiskTrack
{
    /// <summary>Whether the track is unformatted: it has no sectors, and takes no room in the file.</summary>
    public bool IsUnformatted { get; init; }

    /// <summary>The cylinder its header names.</summary>
    public byte Cylinder { get; init; }

    /// <summary>The side its header names.</summary>
    public byte Side { get; init; }

    /// <summary>The data rate its header names; 0 for unknown.</summary>
    public byte DataRate { get; init; }

    /// <summary>The recording mode its header names; 0 for unknown.</summary>
    public byte RecordingMode { get; init; }

    /// <summary>The sector size code its header names.</summary>
    public byte SizeCode { get; init; }

    /// <summary>The length of the gap after each sector.</summary>
    public byte Gap3 { get; init; }

    /// <summary>The byte a format fills the sectors with.</summary>
    public byte Filler { get; init; }

    /// <summary>The sectors in their physical order.</summary>
    public IReadOnlyList<DiskSector> Sectors { get; init; } = [];
}

/// <summary>
/// A sector of a track: its ID, the status the controller read it with, and its bytes. An ID need
/// not be the sector's place: copy protections use others, and repeat them.
/// </summary>
public sealed class DiskSector
{
    /// <summary>The ID's cylinder.</summary>
    public required byte C { get; init; }

    /// <summary>The ID's head.</summary>
    public required byte H { get; init; }

    /// <summary>The ID's record: the sector's number.</summary>
    public required byte R { get; init; }

    /// <summary>The ID's size code: the sector holds <c>128 &lt;&lt; N</c> bytes.</summary>
    public required byte N { get; init; }

    /// <summary>The controller's status register 1 for it: a CRC error, for example.</summary>
    public byte St1 { get; init; }

    /// <summary>The controller's status register 2 for it: a deleted data mark, for example.</summary>
    public byte St2 { get; init; }

    /// <summary>
    /// The bytes the file stores: fewer than the size code says for a sector read in part, and every
    /// copy, back to back, for a weak one.
    /// </summary>
    public required byte[] Data { get; init; }

    /// <summary>The copies in <see cref="Data"/>: more than one for a weak sector, which reads differently each time.</summary>
    public int Copies { get; init; } = 1;

    /// <summary>Where the bytes are in the file; <see cref="DskFile.Write"/> and <see cref="TrdFile.Write"/> set it to their place in the new file.</summary>
    public int DataPosition { get; internal set; }
}
