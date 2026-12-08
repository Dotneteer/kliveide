using System.Text.Json;
using System.Text.Json.Serialization;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Layout;
using Klive.Shell.Machines;
using Klive.Theming;

namespace Klive.Shell.Settings;

/// <summary>
/// The source-generated JSON of the settings file: no reflection, so it works with Native AOT.
/// Names are camelCase and enum values kebab-case strings, such as <c>"accent": "sinclair-blue"</c>;
/// a saved value that is <see langword="null"/> is left out, and a <see langword="null"/> where
/// the type allows none makes the value broken.
/// </summary>
[JsonSourceGenerationOptions(
    WriteIndented = true,
    PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase,
    DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    RespectNullableAnnotations = true,
    Converters = [typeof(ThemeJsonConverter), typeof(AccentIdJsonConverter), typeof(MacMenuBarJsonConverter), typeof(PanelPositionJsonConverter), typeof(SideJsonConverter), typeof(ZxSpectrum48ModelJsonConverter), typeof(ScreenScalingJsonConverter)])]
[JsonSerializable(typeof(Theme))]
[JsonSerializable(typeof(AccentId))]
[JsonSerializable(typeof(MacMenuBar))]
[JsonSerializable(typeof(ZxSpectrum48Model))]
[JsonSerializable(typeof(ScreenScaling))]
[JsonSerializable(typeof(int))]
[JsonSerializable(typeof(double))]
[JsonSerializable(typeof(bool))]
[JsonSerializable(typeof(string[]))]
[JsonSerializable(typeof(SavedShell))]
[JsonSerializable(typeof(SavedDocuments))]
internal sealed partial class SettingsJsonContext : JsonSerializerContext;

internal sealed class ThemeJsonConverter()
    : JsonStringEnumConverter<Theme>(JsonNamingPolicy.KebabCaseLower, allowIntegerValues: false);

internal sealed class AccentIdJsonConverter()
    : JsonStringEnumConverter<AccentId>(JsonNamingPolicy.KebabCaseLower, allowIntegerValues: false);

internal sealed class MacMenuBarJsonConverter()
    : JsonStringEnumConverter<MacMenuBar>(JsonNamingPolicy.KebabCaseLower, allowIntegerValues: false);

internal sealed class PanelPositionJsonConverter()
    : JsonStringEnumConverter<PanelPosition>(JsonNamingPolicy.KebabCaseLower, allowIntegerValues: false);

internal sealed class SideJsonConverter()
    : JsonStringEnumConverter<Side>(JsonNamingPolicy.KebabCaseLower, allowIntegerValues: false);

internal sealed class ZxSpectrum48ModelJsonConverter()
    : JsonStringEnumConverter<ZxSpectrum48Model>(JsonNamingPolicy.KebabCaseLower, allowIntegerValues: false);

internal sealed class ScreenScalingJsonConverter()
    : JsonStringEnumConverter<ScreenScaling>(JsonNamingPolicy.KebabCaseLower, allowIntegerValues: false);
