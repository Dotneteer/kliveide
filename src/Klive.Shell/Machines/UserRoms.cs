using Klive.Emulation.Machines.Timex;
using Klive.Shell.Settings;

namespace Klive.Shell.Machines;

/// <summary>
/// The ROMs of the user's own, which Klive cannot ship and the settings name (ZX Spectrum clones plan, R1), as
/// last read.
/// </summary>
public sealed record UserRoms
{
    private static readonly RomFile _none = new(null, null);

    /// <summary>The TR-DOS ROM, which connects the Pentagon's and the Scorpion's drives.</summary>
    public RomFile Trdos { get; init; } = _none;

    /// <summary>The Scorpion's own ROM.</summary>
    public RomFile Scorpion { get; init; } = _none;

    /// <summary>The Timex Computer 2048's ROM.</summary>
    public RomFile Tc2048 { get; init; } = _none;

    /// <summary>The Timex Computer 2068's ROM.</summary>
    public RomFile Tc2068 { get; init; } = _none;

    /// <summary>The Timex Sinclair 2068's ROM.</summary>
    public RomFile Ts2068 { get; init; } = _none;

    /// <summary>Reads the ROMs that <paramref name="settings"/> name; a file that cannot be used has its <see cref="RomFile.Error"/>.</summary>
    public static UserRoms Read(UserSettings settings)
    {
        ArgumentNullException.ThrowIfNull(settings);
        return new UserRoms
        {
            Trdos = RomFile.Read(settings.TrdosRomFile, RomFile.TrdosSize),
            Scorpion = RomFile.Read(settings.ScorpionRomFile, RomFile.ScorpionSize),
            Tc2048 = RomFile.Read(settings.Tc2048RomFile, RomFile.Tc2048Size),
            Tc2068 = RomFile.Read(settings.Tc2068RomFile, RomFile.Timex2068Size),
            Ts2068 = RomFile.Read(settings.Ts2068RomFile, RomFile.Timex2068Size),
        };
    }

    /// <summary>Whether two settings name the same files.</summary>
    public static bool SameFiles(UserSettings a, UserSettings b)
    {
        ArgumentNullException.ThrowIfNull(a);
        ArgumentNullException.ThrowIfNull(b);
        return a.TrdosRomFile == b.TrdosRomFile && a.ScorpionRomFile == b.ScorpionRomFile
            && a.Tc2048RomFile == b.Tc2048RomFile && a.Tc2068RomFile == b.Tc2068RomFile && a.Ts2068RomFile == b.Ts2068RomFile;
    }

    /// <summary>
    /// What the media strip says of the ROMs <paramref name="model"/> uses: why one cannot be used, which is an
    /// error, or what the machine misses without one; <see langword="null"/> when there is nothing to say.
    /// </summary>
    public (string? Note, bool IsError) NoteOf(MachineModel model)
    {
        ArgumentNullException.ThrowIfNull(model);
        if (model.ModelTimex is { } timex)
        {
            var (name, rom) = ($"{timex.ToString().ToUpperInvariant()} ROM", Of(timex));
            return rom switch
            {
                // The machine runs all the same, on the 48K's ROM.
                { Error: { } error } => ($"Cannot use the {name}: {error}", true),
                { Contents: null } when timex == TimexModel.Tc2048 =>
                    ($"It runs the 48K's ROM: a {name}, named in Settings, takes its place.", false),
                { Contents: null } =>
                    ($"It runs the 48K's ROM, which starts no cartridges: a {name}, named in Settings, does.", false),
                _ => (null, false),
            };
        }
        return (model.UsesScorpionRom, model.UsesTrdosRom) switch
        {
            // The machine runs all the same, on the 128K's ROMs.
            (true, _) when Scorpion.Error is { } error => ($"Cannot use the Scorpion ROM: {error}", true),
            (true, _) when Scorpion.Contents is not null => (null, false),
            (_, true) when Trdos.Error is { } error => ($"Disks: cannot use the TR-DOS ROM: {error}", true),
            (true, _) when Trdos.Contents is null =>
                ("Disks: a Scorpion ROM or a TR-DOS ROM, named in Settings, connects the drives.", false),
            (_, true) when Trdos.Contents is null =>
                ("Disks: a TR-DOS ROM, named in Settings, connects the drives.", false),
            _ => (null, false),
        };
    }

    internal RomFile Of(TimexModel model) => model switch
    {
        TimexModel.Tc2048 => Tc2048,
        TimexModel.Tc2068 => Tc2068,
        _ => Ts2068,
    };

    /* The setting that names a Timex model's ROM */
    internal static string? FileOf(UserSettings settings, TimexModel model) => model switch
    {
        TimexModel.Tc2048 => settings.Tc2048RomFile,
        TimexModel.Tc2068 => settings.Tc2068RomFile,
        _ => settings.Ts2068RomFile,
    };
}
