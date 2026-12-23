namespace Klive.Emulation.Media;

/// <summary>
/// A machine's floppy drives (ZX Spectrum +2A/+3 plan, D4; the clones plan, D3), numbered from 0, which is A:. The machine's
/// thread uses it, as it uses the machine. The machine does no I/O: it keeps a copy of each disk,
/// and its owner writes the changes to the disk's file.
/// </summary>
public interface IDiskDrives
{
    /// <summary>The drives; 0 for a model without.</summary>
    int DriveCount { get; }

    /// <summary>The disks the drives take. Any thread may read it: a machine's never changes.</summary>
    DiskSystem DiskSystem { get; }

    /// <summary>
    /// Checks that a drive can hold a disk; a <see cref="DiskFormatException"/> if it cannot. Any
    /// thread may call it: it does not use the drives' state.
    /// </summary>
    void CheckDisk(DiskImage disk);

    /// <summary>
    /// Puts a disk in a drive, in place of the one in it. A disk larger than the drive holds is a
    /// <see cref="DiskFormatException"/>, and the drive keeps its own.
    /// </summary>
    void InsertDisk(int drive, DiskImage disk, bool writeProtected);

    /// <summary>Takes the disk out of a drive.</summary>
    void EjectDisk(int drive);

    /// <summary>A copy of the disk in a drive with what the machine wrote; <see langword="null"/> for an empty drive.</summary>
    DiskImage? GetDisk(int drive);

    /// <summary>Whether a drive has a disk.</summary>
    bool HasDisk(int drive);

    /// <summary>Whether the disk in a drive is write-protected.</summary>
    bool IsDiskWriteProtected(int drive);

    /// <summary>Sets or clears the write protection of the disk in a drive.</summary>
    void SetDiskWriteProtected(int drive, bool value);

    /// <summary>
    /// What the machine wrote on a drive's disk since the last call; <see langword="null"/> for nothing.
    /// Take it after each frame: a disk that goes out, a new one and, on the +3, a reset lose what was not taken.
    /// </summary>
    DiskChanges? TakeDiskChanges(int drive);
}
