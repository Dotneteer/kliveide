using System.Text.RegularExpressions;
using Avalonia.Logging;
using Avalonia.Platform;

namespace Klive.Theming.Icons;

/// <summary>
/// The icon set (icons plan, I4, I6): the SVG files embedded in this assembly, read on first use
/// and kept. An id is a file name: a Lucide icon under its Lucide name (<c>Icons/Lucide</c>), or a
/// Klive icon, <c>klive-</c> and a name (<c>Icons/Klive</c>).
/// </summary>
public static partial class KliveIcons
{
    /// <summary>What an unknown id draws: Lucide's question mark in a circle.</summary>
    public const string Fallback = "circle-help";

    private const string Root = "avares://Klive.Theming/Icons/";
    private static readonly string[] _folders = ["Lucide", "Klive"];
    private static readonly Dictionary<string, IconDrawing?> _cache = new(StringComparer.Ordinal);
    private static readonly HashSet<string> _reported = new(StringComparer.Ordinal);
    private static readonly Lock _lock = new();

    /// <summary>The ids of every embedded icon, in order.</summary>
    public static IReadOnlyList<string> Names =>
    [
        .. _folders
            .SelectMany(folder => AssetLoader.GetAssets(new Uri($"{Root}{folder}/"), null))
            .Select(asset => asset.AbsolutePath)
            .Where(path => path.EndsWith(".svg", StringComparison.Ordinal))
            .Select(path => Path.GetFileNameWithoutExtension(path))
            .Order(StringComparer.Ordinal),
    ];

    /// <summary>The icon <paramref name="id"/>, or <see langword="null"/> when there is none.</summary>
    public static IconDrawing? Find(string? id)
    {
        if (string.IsNullOrEmpty(id) || !ValidId().IsMatch(id))
        {
            return null;
        }

        lock (_lock)
        {
            if (!_cache.TryGetValue(id, out var drawing))
            {
                drawing = Load(id);
                _cache[id] = drawing;
            }

            return drawing;
        }
    }

    /// <summary>
    /// The icon <paramref name="id"/>, or the <see cref="Fallback"/> when there is none; a missing
    /// id is logged once.
    /// </summary>
    public static IconDrawing Get(string? id)
    {
        if (Find(id) is { } drawing)
        {
            return drawing;
        }

        lock (_lock)
        {
            if (_reported.Add(id ?? ""))
            {
                Logger.TryGet(LogEventLevel.Warning, "KliveIcon")?.Log(null, "There is no icon \"{Id}\".", id);
            }
        }

        return Find(Fallback) ?? throw new InvalidOperationException($"The fallback icon {Fallback} is missing.");
    }

    /// <summary>Adds an icon from SVG text, for tests: it is drawn as an embedded one would be.</summary>
    internal static void Add(string id, string svg)
    {
        var drawing = SvgIconParser.Parse(id, svg);
        lock (_lock)
        {
            _cache[id] = drawing;
        }
    }

    /// <summary>Reads an embedded SVG file's text, or <see langword="null"/>.</summary>
    internal static string? Source(string id)
    {
        foreach (var folder in _folders)
        {
            var uri = new Uri($"{Root}{folder}/{id}.svg");
            if (AssetLoader.Exists(uri))
            {
                using var reader = new StreamReader(AssetLoader.Open(uri));
                return reader.ReadToEnd();
            }
        }

        return null;
    }

    private static IconDrawing? Load(string id)
    {
        var source = Source(id);
        if (source == null)
        {
            return null;
        }

        try
        {
            return SvgIconParser.Parse(id, source);
        }
        catch (SvgIconException e)
        {
            // IconTests parse every embedded icon, so this is only a safety net.
            Logger.TryGet(LogEventLevel.Error, "KliveIcon")?.Log(null, "{Message}", e.Message);
            return null;
        }
    }

    [GeneratedRegex("^[a-z0-9]+(-[a-z0-9]+)*$")]
    private static partial Regex ValidId();
}
