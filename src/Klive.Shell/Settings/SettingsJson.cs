using System.Text.Json;
using System.Text.Json.Serialization;
using Klive.Theming;

namespace Klive.Shell.Settings;

/// <summary>
/// The source-generated JSON of the settings file: no reflection, so it works with Native AOT.
/// Names are camelCase and enum values kebab-case strings, such as <c>"accent": "sinclair-blue"</c>.
/// </summary>
[JsonSourceGenerationOptions(
    WriteIndented = true,
    Converters = [typeof(ThemeJsonConverter), typeof(AccentIdJsonConverter), typeof(MacMenuBarJsonConverter)])]
[JsonSerializable(typeof(Theme))]
[JsonSerializable(typeof(AccentId))]
[JsonSerializable(typeof(MacMenuBar))]
[JsonSerializable(typeof(int))]
[JsonSerializable(typeof(string[]))]
internal sealed partial class SettingsJsonContext : JsonSerializerContext;

internal sealed class ThemeJsonConverter()
    : JsonStringEnumConverter<Theme>(JsonNamingPolicy.KebabCaseLower, allowIntegerValues: false);

internal sealed class AccentIdJsonConverter()
    : JsonStringEnumConverter<AccentId>(JsonNamingPolicy.KebabCaseLower, allowIntegerValues: false);

internal sealed class MacMenuBarJsonConverter()
    : JsonStringEnumConverter<MacMenuBar>(JsonNamingPolicy.KebabCaseLower, allowIntegerValues: false);
