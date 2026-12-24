// The Beta 128's drives as the host sees them (ZX Spectrum clones plan, D3): the part of the current
// Klive IDE's Beta128Disks.ts and ZxSpectrum128WasmV2Machine.ts that is not the disks' files.

using Klive.Emulation.Media;
using Klive.Emulation.Spectrum;

namespace Klive.Emulation.Machines.ZxSpectrum128;

public sealed partial class ZxSpectrum128Machine
{
    /// <summary>The Beta 128's two drives; 0 for a machine without one. A reset keeps their disks.</summary>
    public int DriveCount => HasBeta128 ? Beta128.DriveCount : 0;

    /// <inheritdoc/>
    public DiskSystem DiskSystem => DiskSystem.TrDos;

    /// <inheritdoc/>
    public void CheckDisk(DiskImage disk)
    {
        ArgumentNullException.ThrowIfNull(disk);
        TrdFile.CheckShape(disk);
    }

    /// <inheritdoc/>
    public void InsertDisk(int drive, DiskImage disk, bool writeProtected)
    {
        ArgumentNullException.ThrowIfNull(disk);
        Beta.InsertDisk(Checked(drive), disk, writeProtected);
    }

    /// <inheritdoc/>
    public void EjectDisk(int drive) => Beta.Controller.EjectDisk(Checked(drive));

    /// <inheritdoc/>
    public DiskImage? GetDisk(int drive) => Beta.GetDisk(Checked(drive));

    /// <inheritdoc/>
    public bool HasDisk(int drive) => Beta.Controller.HasDisk(Checked(drive));

    /// <inheritdoc/>
    public bool IsDiskWriteProtected(int drive) => Beta.Controller.IsWriteProtected(Checked(drive));

    /// <inheritdoc/>
    public void SetDiskWriteProtected(int drive, bool value) => Beta.Controller.SetWriteProtected(Checked(drive), value);

    /// <inheritdoc/>
    public DiskChanges? TakeDiskChanges(int drive) => Beta.TakeChanges(Checked(drive));

    private int Checked(int drive)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(drive);
        ArgumentOutOfRangeException.ThrowIfGreaterThanOrEqual(drive, DriveCount);
        return drive;
    }
}
