namespace Klive.Shell.Machines;

/// <summary>
/// Where the files a machine saves go without a project: <c>~/Klive/SavedFiles</c>, as in the
/// current Klive IDE (ZX Spectrum 48K plan, T3).
/// </summary>
public static class SavedFiles
{
    /* The characters no file name may hold on Windows, the strictest of the three systems */
    private static readonly char[] _invalid = ['<', '>', ':', '"', '/', '\\', '|', '?', '*'];

    /// <summary>The folder under the user's home folder.</summary>
    public static string DefaultFolder { get; } =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Klive", "SavedFiles");

    /// <summary>
    /// Writes <paramref name="contents"/> as <paramref name="name"/> in <paramref name="folder"/>,
    /// over the file of that name if there is one; returns the file's path. A character no file
    /// name may hold becomes <c>_</c>, so a Spectrum file name cannot leave the folder.
    /// </summary>
    public static string Save(string folder, string name, ReadOnlySpan<byte> contents)
    {
        ArgumentException.ThrowIfNullOrEmpty(folder);
        ArgumentException.ThrowIfNullOrEmpty(name);
        var safe = new string([.. name.Select(c => c < ' ' || _invalid.Contains(c) ? '_' : c)]).Trim();
        if (safe.Length == 0 || safe.Trim('.').Length == 0)
        {
            safe = "export.tzx";
        }
        Directory.CreateDirectory(folder);
        var path = Path.Combine(folder, safe);
        File.WriteAllBytes(path, contents);
        return path;
    }
}
