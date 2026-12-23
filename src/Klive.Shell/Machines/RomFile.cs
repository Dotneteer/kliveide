namespace Klive.Shell.Machines;

/// <summary>
/// A ROM of the user's own, which Klive cannot ship and the settings name (ZX Spectrum clones plan,
/// R1): its bytes, or why there are none.
/// </summary>
/// <param name="Contents">The ROM; <see langword="null"/> when no file is named, or it cannot be used.</param>
/// <param name="Error">Why the named file cannot be used; <see langword="null"/> when it can, or none is named.</param>
public sealed record RomFile(byte[]? Contents, string? Error)
{
    /// <summary>The size of a TR-DOS ROM.</summary>
    public const int TrdosSize = 0x4000;

    /// <summary>The size of a Scorpion ROM: the 128K editor, 48 BASIC, the service monitor and TR-DOS.</summary>
    public const int ScorpionSize = 0x10000;

    /// <summary>
    /// Reads the ROM at <paramref name="path"/>. It never throws for the file: one that is missing or
    /// not of <paramref name="size"/> bytes is an <see cref="Error"/>.
    /// </summary>
    public static RomFile Read(string? path, int size)
    {
        if (string.IsNullOrEmpty(path))
        {
            return new RomFile(null, null);
        }
        try
        {
            // The length first: the user may have named any file, however large.
            var length = new FileInfo(path).Length;
            return length == size
                ? new RomFile(File.ReadAllBytes(path), null)
                : new RomFile(null, FormattableString.Invariant($"{Path.GetFileName(path)} has {length:N0} bytes, not {size:N0}."));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return new RomFile(null, e.Message);
        }
    }
}
