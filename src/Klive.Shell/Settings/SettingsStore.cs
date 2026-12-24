using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization.Metadata;
using Klive.Layout;
using Klive.Shell.Machines;

namespace Klive.Shell.Settings;

/// <summary>What <see cref="SettingsStore.Load"/> found in the file.</summary>
public enum SettingsFileState
{
    /// <summary>There is no file yet: the defaults.</summary>
    Missing,

    /// <summary>The file was read. Broken values, if any, fell back to their defaults.</summary>
    Loaded,

    /// <summary>
    /// The file could not be read as settings: the defaults. The next save keeps the file as a
    /// backup instead of overwriting it.
    /// </summary>
    Damaged,
}

/// <summary>The settings a load produced, and what it found on the way.</summary>
/// <param name="Settings">The settings: the file's values, with defaults for the rest.</param>
/// <param name="State">What the file was like.</param>
/// <param name="Problems">One line for each value that fell back to its default, or why the file is damaged.</param>
public sealed record SettingsLoad(UserSettings Settings, SettingsFileState State, IReadOnlyList<string> Problems);

/// <summary>
/// Reads and writes the user settings file (UI shell plan, S2). The file is JSON; values it does
/// not know, from a newer version, are kept when it saves. Not thread-safe: the UI thread owns it.
/// </summary>
/// <param name="path">The settings file's absolute path.</param>
public sealed class SettingsStore(string path)
{
    /// <summary>
    /// The settings file's name. While the current Klive IDE is in use, the preview keeps its own
    /// file beside the current one's <c>klive.settings</c>: the two formats differ.
    /// </summary>
    public const string FileName = "klive-preview.settings";

    /// <summary>The folder under the user's home folder, shared with the current Klive IDE.</summary>
    public const string FolderName = "Klive";

    /// <summary>An environment variable that names another settings file, for isolated test runs.</summary>
    public const string OverrideVariable = "KLIVE_SETTINGS_FILE";

    private const string ThemeName = "theme";
    private const string AccentName = "accent";
    private const string ZoomName = "zoomPercent";
    private const string MacMenuBarName = "macMenuBar";
    private const string HiddenStatusBarItemsName = "hiddenStatusBarItems";
    private const string LayoutName = "layout";
    private const string DocumentsName = "documents";
    private const string MachineModelName = "machineModel";
    private const string ClockMultiplierName = "clockMultiplier";
    private const string SoundLevelName = "soundLevel";
    private const string FastLoadName = "fastLoad";
    private const string SnowEffectName = "snowEffect";
    private const string LateUlaTimingName = "lateUlaTiming";
    private const string EmulatorScreenName = "emulatorScreen";
    private const string ShowKeyboardName = "showKeyboard";
    private const string TrdosRomFileName = "trdosRomFile";
    private const string ScorpionRomFileName = "scorpionRomFile";
    private const string Tc2048RomFileName = "tc2048RomFile";
    private const string Tc2068RomFileName = "tc2068RomFile";
    private const string Ts2068RomFileName = "ts2068RomFile";
    private static readonly string[] _knownNames =
    [
        ThemeName, AccentName, ZoomName, MacMenuBarName, HiddenStatusBarItemsName, LayoutName, DocumentsName,
        MachineModelName, ClockMultiplierName, SoundLevelName, FastLoadName, SnowEffectName, LateUlaTimingName,
        EmulatorScreenName, ShowKeyboardName, TrdosRomFileName, ScorpionRomFileName,
        Tc2048RomFileName, Tc2068RomFileName, Ts2068RomFileName,
    ];

    private static readonly JsonDocumentOptions _readOptions =
        new() { CommentHandling = JsonCommentHandling.Skip, AllowTrailingCommas = true };

    private bool _loaded;
    private bool _damaged;
    private JsonObject _unknown = [];

    /// <summary>The settings file's absolute path.</summary>
    public string Path { get; } = System.IO.Path.IsPathFullyQualified(path)
        ? path
        : throw new ArgumentException($"The settings file needs an absolute path: {path}", nameof(path));

    /// <summary>The store of the user's own settings file, or the one the environment names.</summary>
    public static SettingsStore ForUser() => new(ResolvePath(
        Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
        Environment.GetEnvironmentVariable(OverrideVariable)));

    /// <summary>
    /// The settings file under <paramref name="home"/>, unless <paramref name="overridePath"/> names
    /// another one. The override must be absolute, so a test never writes somewhere by accident.
    /// </summary>
    public static string ResolvePath(string home, string? overridePath)
    {
        if (string.IsNullOrEmpty(overridePath))
        {
            return System.IO.Path.Combine(home, FolderName, FileName);
        }

        return System.IO.Path.IsPathFullyQualified(overridePath)
            ? System.IO.Path.GetFullPath(overridePath)
            : throw new ArgumentException($"{OverrideVariable} must be an absolute path: {overridePath}");
    }

    /// <summary>Reads the file. It never throws for the file's content: what it cannot use falls back to the defaults.</summary>
    public SettingsLoad Load()
    {
        _loaded = true;
        _damaged = false;
        _unknown = [];
        var defaults = new UserSettings();
        if (!File.Exists(Path))
        {
            return new(defaults, SettingsFileState.Missing, []);
        }

        JsonObject root;
        try
        {
            root = JsonNode.Parse(File.ReadAllText(Path), documentOptions: _readOptions) as JsonObject
                ?? throw new JsonException("The file does not hold a JSON object.");
        }
        catch (Exception e) when (e is JsonException or IOException or UnauthorizedAccessException)
        {
            _damaged = true;
            return new(defaults, SettingsFileState.Damaged, [e.Message]);
        }

        var problems = new List<string>();
        var ctx = SettingsJsonContext.Default;
        var settings = new UserSettings
        {
            Theme = Read(root, ThemeName, ctx.Theme, defaults.Theme, Enum.IsDefined, problems),
            Accent = Read(root, AccentName, ctx.AccentId, defaults.Accent, Enum.IsDefined, problems),
            ZoomPercent = Read(root, ZoomName, ctx.Int32, defaults.ZoomPercent, UserSettings.IsValidZoom, problems),
            MacMenuBar = Read(root, MacMenuBarName, ctx.MacMenuBar, defaults.MacMenuBar, Enum.IsDefined, problems),
            HiddenStatusBarItems = Read(
                root, HiddenStatusBarItemsName, ctx.StringArray, [.. defaults.HiddenStatusBarItems],
                ids => ids.All(id => !string.IsNullOrWhiteSpace(id)), problems),
            // S1: a layout from another version, or a broken one, gives way to the default layout.
            Layout = ReadOptional(root, LayoutName, ctx.SavedShell, IsWhole, problems),
            Documents = ReadOptional(root, DocumentsName, ctx.SavedDocuments, IsWhole, problems),
            // U3: the 48K's values (pal48, ntsc48, pal16) load as their models.
            MachineModel = MachineModels.IdOfSetting(Read(
                root, MachineModelName, ctx.String, defaults.MachineModel, v => MachineModels.IdOfSetting(v) is not null, problems))!,
            ClockMultiplier = Read(
                root, ClockMultiplierName, ctx.Int32, defaults.ClockMultiplier, UserSettings.IsValidClockMultiplier, problems),
            SoundLevel = Read(root, SoundLevelName, ctx.Double, defaults.SoundLevel, UserSettings.IsValidSoundLevel, problems),
            FastLoad = Read(root, FastLoadName, ctx.Boolean, defaults.FastLoad, _ => true, problems),
            SnowEffect = Read(root, SnowEffectName, ctx.Boolean, defaults.SnowEffect, _ => true, problems),
            LateUlaTiming = Read(root, LateUlaTimingName, ctx.Boolean, defaults.LateUlaTiming, _ => true, problems),
            EmulatorScreen = Read(root, EmulatorScreenName, ctx.ScreenScaling, defaults.EmulatorScreen, Enum.IsDefined, problems),
            ShowKeyboard = Read(root, ShowKeyboardName, ctx.Boolean, defaults.ShowKeyboard, _ => true, problems),
            TrdosRomFile = ReadOptional(root, TrdosRomFileName, ctx.String, System.IO.Path.IsPathFullyQualified, problems),
            ScorpionRomFile = ReadOptional(root, ScorpionRomFileName, ctx.String, System.IO.Path.IsPathFullyQualified, problems),
            Tc2048RomFile = ReadOptional(root, Tc2048RomFileName, ctx.String, System.IO.Path.IsPathFullyQualified, problems),
            Tc2068RomFile = ReadOptional(root, Tc2068RomFileName, ctx.String, System.IO.Path.IsPathFullyQualified, problems),
            Ts2068RomFile = ReadOptional(root, Ts2068RomFileName, ctx.String, System.IO.Path.IsPathFullyQualified, problems),
        };
        foreach (var (name, value) in root)
        {
            if (!_knownNames.Contains(name))
            {
                _unknown[name] = value?.DeepClone();
            }
        }

        return new(settings, SettingsFileState.Loaded, problems);
    }

    /// <summary>
    /// Writes the settings, with the values the file held that this version does not know. A
    /// damaged file is first kept as a backup beside it (<c>klive-preview.settings.damaged</c>),
    /// never overwritten.
    /// </summary>
    public void Save(UserSettings settings)
    {
        if (!_loaded)
        {
            Load();
        }

        Directory.CreateDirectory(System.IO.Path.GetDirectoryName(Path)!);
        if (_damaged && File.Exists(Path))
        {
            File.Move(Path, FreeBackupPath());
        }

        _damaged = false;

        var ctx = SettingsJsonContext.Default;
        var root = new JsonObject
        {
            [ThemeName] = JsonSerializer.SerializeToNode(settings.Theme, ctx.Theme),
            [AccentName] = JsonSerializer.SerializeToNode(settings.Accent, ctx.AccentId),
            [ZoomName] = settings.ZoomPercent,
            [MacMenuBarName] = JsonSerializer.SerializeToNode(settings.MacMenuBar, ctx.MacMenuBar),
            [HiddenStatusBarItemsName] = JsonSerializer.SerializeToNode([.. settings.HiddenStatusBarItems], ctx.StringArray),
            [MachineModelName] = settings.MachineModel,
            [ClockMultiplierName] = settings.ClockMultiplier,
            [SoundLevelName] = settings.SoundLevel,
            [FastLoadName] = settings.FastLoad,
            [SnowEffectName] = settings.SnowEffect,
            [LateUlaTimingName] = settings.LateUlaTiming,
            [EmulatorScreenName] = JsonSerializer.SerializeToNode(settings.EmulatorScreen, ctx.ScreenScaling),
            [ShowKeyboardName] = settings.ShowKeyboard,
        };
        foreach (var (name, file) in new[]
        {
            (TrdosRomFileName, settings.TrdosRomFile), (ScorpionRomFileName, settings.ScorpionRomFile),
            (Tc2048RomFileName, settings.Tc2048RomFile), (Tc2068RomFileName, settings.Tc2068RomFile),
            (Ts2068RomFileName, settings.Ts2068RomFile),
        })
        {
            if (file is not null)
            {
                root[name] = file;
            }
        }

        if (settings.Layout is { } layout)
        {
            root[LayoutName] = JsonSerializer.SerializeToNode(layout, ctx.SavedShell);
        }

        if (settings.Documents is { } documents)
        {
            root[DocumentsName] = JsonSerializer.SerializeToNode(documents, ctx.SavedDocuments);
        }

        foreach (var (name, value) in _unknown)
        {
            root[name] = value?.DeepClone();
        }

        // Write a whole new file, then swap it in: a crash midway leaves the old file intact.
        var temporary = Path + ".tmp";
        File.WriteAllText(temporary, root.ToJsonString(ctx.Options));
        File.Move(temporary, Path, overwrite: true);
    }

    private string FreeBackupPath()
    {
        var backup = Path + ".damaged";
        for (var n = 2; File.Exists(backup); n++)
        {
            backup = $"{Path}.damaged-{n}";
        }

        return backup;
    }

    // S1: a saved layout of this version with nothing missing. The generated JSON code sets a
    // member the file leaves out to null, whatever the record's default, and lists may hold nulls.
    private static bool IsWhole(SavedShell layout) =>
        layout.Version == SavedShell.CurrentVersion
        && layout.Parts is { PrimarySideBar: not null, SecondarySideBar: not null, Panel: not null }
        && layout.Panes is { Activities: { } activities, SecondaryPanes: { } secondary, PanelTabs: { } tabs }
        && activities.All(a => a is { Id: not null, Name: not null, Icon: not null } && Whole(a.Panes))
        && Whole(secondary)
        && tabs.All(t => t is { Id: not null } && Whole(t.Panes));

    private static bool IsWhole(SavedDocuments documents) =>
        documents.Version == SavedDocuments.CurrentVersion
        && Whole(documents.Main)
        && documents.PopOuts is { } popOuts && popOuts.All(p => p is not null && Whole(p.Root));

    private static bool Whole(IReadOnlyList<SavedPane>? panes) => panes is not null && panes.All(p => p is { Id: not null });

    private static bool Whole(SavedRegionNode? node) =>
        node is { Documents: { } documents }
        && documents.All(d => d is { Id: not null })
        && (node.Children?.All(Whole) ?? true);

    private static T? ReadOptional<T>(JsonObject root, string name, JsonTypeInfo<T> type, Func<T, bool> isValid, List<string> problems)
        where T : class =>
        root.ContainsKey(name) ? Read(root, name, type, null!, v => v is not null && isValid(v), problems) : null;

    private static T Read<T>(
        JsonObject root, string name, JsonTypeInfo<T> type, T fallback, Func<T, bool> isValid, List<string> problems)
    {
        if (!root.TryGetPropertyValue(name, out var node))
        {
            return fallback;
        }

        try
        {
            if (node is not null && node.Deserialize(type) is { } value && isValid(value))
            {
                return value;
            }
        }
        catch (Exception e) when (e is JsonException or InvalidOperationException or FormatException)
        {
            // Reported below, like any other value that cannot be used.
        }

        var text = node?.ToJsonString() ?? "null";
        problems.Add($"\"{name}\": {(text.Length > 60 ? text[..60] + "..." : text)} is not valid; the default is used.");
        return fallback;
    }
}
