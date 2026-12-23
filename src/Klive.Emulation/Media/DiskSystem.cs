namespace Klive.Emulation.Media;

/// <summary>
/// The kind of disks a machine's drives take (ZX Spectrum clones plan, D3). A disk of one system
/// does not go into the drives of the other.
/// </summary>
public enum DiskSystem
{
    /// <summary>The +3's: DSK files (<see cref="DskFile"/>).</summary>
    Plus3,

    /// <summary>The Beta 128's: TRD and SCL files (<see cref="TrdFile"/>, <see cref="SclFile"/>).</summary>
    TrDos,
}
