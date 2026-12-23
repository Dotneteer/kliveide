namespace Klive.Shell.Machines;

/// <summary>A disk in one of the machine's floppy drives, as the UI knows it (ZX Spectrum +2A/+3 plan, U4).</summary>
/// <param name="Name">Its file's name.</param>
/// <param name="WriteProtected">Whether it is write-protected.</param>
/// <param name="SavesChanges">Whether its file gets what the machine writes; an SCL's does not (ZX Spectrum clones plan, U2).</param>
public sealed record MachineDisk(string Name, bool WriteProtected, bool SavesChanges = true);
