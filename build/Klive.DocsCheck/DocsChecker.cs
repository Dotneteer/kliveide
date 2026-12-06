using System.Text.RegularExpressions;

namespace Klive.DocsCheck;

/// <summary>A place in the documentation that breaks one of the rules.</summary>
/// <param name="File">The document, relative to the repository root, with '/' separators.</param>
/// <param name="Line">The 1-based line, or 0 when the problem is about the whole file.</param>
/// <param name="Message">What is wrong, in a sentence.</param>
public sealed record DocsProblem(string File, int Line, string Message)
{
    /// <inheritdoc/>
    public override string ToString() => Line > 0 ? $"{File}:{Line}: {Message}" : $"{File}: {Message}";
}

/// <summary>What the code holds, for checking names in the documentation.</summary>
/// <param name="Words">Every identifier-like word of the code files.</param>
/// <param name="Namespaces">The namespaces declared in C# files, and the project names.</param>
/// <param name="DottedNames">Every dotted name written in the code, such as a resource key.</param>
internal sealed record CodeIndex(
    IReadOnlySet<string> Words, IReadOnlySet<string> Namespaces, IReadOnlySet<string> DottedNames);

/// <summary>
/// Checks the documentation against the code (documentation plan, M3): links and paths exist,
/// type names in backticks exist in the code, the size limits hold, and every project in
/// <c>src/</c> has a README.
/// </summary>
public static partial class DocsChecker
{
    /// <summary>The most lines <c>AGENTS.md</c> may have (rule A1).</summary>
    public const int AgentsMaxLines = 80;

    /// <summary>The most lines a note in <c>.ai/</c> may have (rule A4).</summary>
    public const int NoteMaxLines = 200;

    // Plans are designs: they name files and types that do not exist yet. Reference documents are
    // searched, not read (rule A6). Neither is held to the rules for notes.
    private static readonly string[] _referenceNotes = [".ai/current-klive-features.md"];

    private static readonly string[] _codeExtensions =
        [".cs", ".axaml", ".csproj", ".props", ".targets", ".slnx", ".runsettings", ".yml", ".json"];

    private static readonly string[] _pathExtensions =
    [
        ".md", ".cs", ".csproj", ".props", ".targets", ".slnx", ".json", ".yml", ".yaml", ".axaml",
        ".runsettings", ".png", ".icns", ".ico",
    ];

    /// <summary>Runs every rule on the repository at <paramref name="root"/>.</summary>
    /// <returns>The problems found, in file order; empty when the documentation is in order.</returns>
    public static IReadOnlyList<DocsProblem> Check(string root)
    {
        var problems = new List<DocsProblem>();
        var documents = Documents(root).ToList();
        var code = IndexCode(root);
        foreach (var document in documents)
        {
            var lines = File.ReadAllLines(Path.Combine(root, document));
            problems.AddRange(CheckLinks(root, document, lines));
            problems.AddRange(CheckPaths(root, document, lines));
            if (document.StartsWith("docs/", StringComparison.Ordinal) || IsProjectReadme(document))
            {
                problems.AddRange(CheckTypeNames(document, lines, code));
            }
        }

        problems.AddRange(CheckSizes(root));
        problems.AddRange(CheckProjectReadmes(root));
        return problems;
    }

    /// <summary>
    /// The documents the link and path rules cover: the README, <c>AGENTS.md</c>, <c>docs/</c>,
    /// the project READMEs and the notes in <c>.ai/</c>, but not the plans and reference documents.
    /// </summary>
    internal static IEnumerable<string> Documents(string root)
    {
        foreach (var name in new[] { "README.md", "AGENTS.md" })
        {
            if (File.Exists(Path.Combine(root, name)))
            {
                yield return name;
            }
        }

        foreach (var folder in new[] { "docs", "src", ".ai" })
        {
            var full = Path.Combine(root, folder);
            if (!Directory.Exists(full))
            {
                continue;
            }

            foreach (var file in Directory.EnumerateFiles(full, "*.md", SearchOption.AllDirectories)
                         .Select(f => Relative(root, f))
                         .Where(f => !IsBuildOutput(f) && !IsExemptNote(f))
                         .Order(StringComparer.Ordinal))
            {
                if (folder != "src" || IsProjectReadme(file))
                {
                    yield return file;
                }
            }
        }
    }

    /// <summary>Every relative Markdown link points to a file or folder that exists.</summary>
    internal static IEnumerable<DocsProblem> CheckLinks(string root, string document, string[] lines)
    {
        var folder = Path.GetDirectoryName(Path.Combine(root, document))!;
        for (var i = 0; i < lines.Length; i++)
        {
            foreach (Match match in LinkPattern().Matches(lines[i]))
            {
                var target = match.Groups[1].Value;
                if (target.Contains("://", StringComparison.Ordinal) || target.StartsWith('#')
                    || target.StartsWith("mailto:", StringComparison.Ordinal))
                {
                    continue;
                }

                var path = target.Split('#')[0];
                if (!Exists(Path.Combine(folder, path)))
                {
                    yield return new DocsProblem(document, i + 1, $"The link target '{target}' does not exist.");
                }
            }
        }
    }

    /// <summary>
    /// Every file path in backticks exists, relative to the repository root or to the document. A
    /// path is a name with a known file extension, or a name with '/' whose first folder exists.
    /// </summary>
    internal static IEnumerable<DocsProblem> CheckPaths(string root, string document, string[] lines)
    {
        var folder = Path.GetDirectoryName(Path.Combine(root, document))!;
        for (var i = 0; i < lines.Length; i++)
        {
            foreach (var code in CodeSpans(lines[i]))
            {
                if (!LooksLikePath(root, folder, code))
                {
                    continue;
                }

                if (!Exists(Path.Combine(root, code)) && !Exists(Path.Combine(folder, code)))
                {
                    yield return new DocsProblem(document, i + 1, $"The path '{code}' does not exist.");
                }
            }
        }
    }

    /// <summary>
    /// Every type name in backticks still exists in the code. A PascalCase name such as
    /// <c>MainWindow</c> must be a word of the code. A dotted name that starts like a namespace or
    /// project, such as <c>Klive.App</c>, must start with a real one, and the rest must be words;
    /// any other dotted name, such as <c>Program.Main</c>, must be words in all its parts. A dotted
    /// name written in the code as it is, such as the resource key <c>Klive.Surface.Canvas</c>, passes.
    /// </summary>
    internal static IEnumerable<DocsProblem> CheckTypeNames(string document, string[] lines, CodeIndex code)
    {
        for (var i = 0; i < lines.Length; i++)
        {
            foreach (var span in CodeSpans(lines[i]))
            {
                var name = span.EndsWith("()", StringComparison.Ordinal) ? span[..^2] : span;
                if (!TypeNamePattern().IsMatch(name) || !name.Any(char.IsLower))
                {
                    continue;
                }

                var missing = MissingParts(name, code);
                if (missing != null)
                {
                    yield return new DocsProblem(document, i + 1, $"'{span}' is not in the code ({missing}).");
                }
            }
        }
    }

    private static string? MissingParts(string name, CodeIndex code)
    {
        // A dotted name written in the code as it is, such as a resource key in a string.
        if (code.DottedNames.Contains(name))
        {
            return null;
        }

        var parts = name.Split('.');
        var start = 0;
        var root = parts[0];
        if (parts.Length > 1
            && code.Namespaces.Any(n => n == root || n.StartsWith(root + ".", StringComparison.Ordinal)))
        {
            // The longest real namespace or project the name starts with.
            for (var length = parts.Length; length > 0 && start == 0; length--)
            {
                if (code.Namespaces.Contains(string.Join('.', parts[..length])))
                {
                    start = length;
                }
            }

            if (start == 0)
            {
                return "no namespace or project of that name";
            }
        }

        var missing = parts[start..].Where(part => !code.Words.Contains(part)).ToList();
        return missing.Count == 0 ? null : string.Join(", ", missing) + " not found";
    }

    /// <summary><c>AGENTS.md</c> and the notes in <c>.ai/</c> stay under their size limits.</summary>
    internal static IEnumerable<DocsProblem> CheckSizes(string root)
    {
        var agents = Path.Combine(root, "AGENTS.md");
        if (File.Exists(agents) && File.ReadAllLines(agents).Length > AgentsMaxLines)
        {
            yield return new DocsProblem("AGENTS.md", 0,
                $"It has {File.ReadAllLines(agents).Length} lines; the limit is {AgentsMaxLines}.");
        }

        var notes = Path.Combine(root, ".ai");
        if (!Directory.Exists(notes))
        {
            yield break;
        }

        foreach (var note in Directory.EnumerateFiles(notes, "*.md", SearchOption.AllDirectories)
                     .Select(f => Relative(root, f))
                     .Where(f => !IsExemptNote(f))
                     .Order(StringComparer.Ordinal))
        {
            var count = File.ReadAllLines(Path.Combine(root, note)).Length;
            if (count > NoteMaxLines)
            {
                yield return new DocsProblem(note, 0,
                    $"It has {count} lines; the limit for a note is {NoteMaxLines}. Split it by topic.");
            }
        }
    }

    /// <summary>Every project folder in <c>src/</c> has a <c>README.md</c> (rule H1).</summary>
    internal static IEnumerable<DocsProblem> CheckProjectReadmes(string root)
    {
        var src = Path.Combine(root, "src");
        if (!Directory.Exists(src))
        {
            yield break;
        }

        foreach (var project in Directory.EnumerateFiles(src, "*.csproj", SearchOption.AllDirectories)
                     .Order(StringComparer.Ordinal))
        {
            var folder = Path.GetDirectoryName(project)!;
            if (!File.Exists(Path.Combine(folder, "README.md")))
            {
                yield return new DocsProblem(Relative(root, folder), 0, "The project has no README.md.");
            }
        }
    }

    /// <summary>
    /// Reads the code files: their words (identifiers, project and property names) and the
    /// namespaces and project names, for <see cref="CheckTypeNames"/>.
    /// </summary>
    internal static CodeIndex IndexCode(string root)
    {
        var words = new HashSet<string>(StringComparer.Ordinal);
        var namespaces = new HashSet<string>(StringComparer.Ordinal);
        var dotted = new HashSet<string>(StringComparer.Ordinal);
        foreach (var file in Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories))
        {
            var relative = Relative(root, file);
            var extension = Path.GetExtension(file);
            if (IsBuildOutput(relative) || relative.StartsWith(".git/", StringComparison.Ordinal)
                || !_codeExtensions.Contains(extension, StringComparer.Ordinal))
            {
                continue;
            }

            if (extension == ".csproj")
            {
                namespaces.Add(Path.GetFileNameWithoutExtension(file));
            }

            var text = File.ReadAllText(file);
            foreach (Match match in WordPattern().Matches(text))
            {
                words.Add(match.Value);
            }

            foreach (Match match in DottedPattern().Matches(text))
            {
                dotted.Add(match.Value);
            }

            if (extension == ".cs")
            {
                foreach (Match match in NamespacePattern().Matches(text))
                {
                    namespaces.Add(match.Groups[1].Value);
                }
            }
        }

        return new CodeIndex(words, namespaces, dotted);
    }

    private static IEnumerable<string> CodeSpans(string line) =>
        CodeSpanPattern().Matches(line).Select(m => m.Groups[1].Value);

    private static bool LooksLikePath(string root, string folder, string code)
    {
        if (code.IndexOfAny(['<', '>', '*', ' ', '…', '$', '{']) >= 0 || code.StartsWith('/')
            || code.StartsWith('-') || code.Contains("://", StringComparison.Ordinal))
        {
            return false;
        }

        var extension = Path.GetExtension(code.TrimEnd('/'));
        if (Path.GetFileNameWithoutExtension(code.TrimEnd('/')).Length > 0
            && _pathExtensions.Contains(extension, StringComparer.Ordinal))
        {
            return true;
        }

        // A name with '/' whose first folder exists, such as `src/Klive.App` or `build/`; not a
        // branch name such as `dotneteer/aui`.
        var slash = code.IndexOf('/', StringComparison.Ordinal);
        if (slash <= 0)
        {
            return false;
        }

        var first = code[..slash];
        return Directory.Exists(Path.Combine(root, first)) || Directory.Exists(Path.Combine(folder, first));
    }

    private static bool Exists(string path) => File.Exists(path) || Directory.Exists(path);

    private static bool IsProjectReadme(string document) =>
        document.StartsWith("src/", StringComparison.Ordinal)
        && document.EndsWith("/README.md", StringComparison.Ordinal)
        && document.Count(c => c == '/') == 2;

    private static bool IsExemptNote(string document) =>
        document.StartsWith(".ai/plans/", StringComparison.Ordinal) && document != ".ai/plans/README.md"
        || _referenceNotes.Contains(document, StringComparer.Ordinal);

    private static bool IsBuildOutput(string relative) =>
        relative.Split('/').Any(part => part is "bin" or "obj" or "artifacts" or "node_modules");

    private static string Relative(string root, string path) =>
        Path.GetRelativePath(root, path).Replace('\\', '/');

    [GeneratedRegex(@"\]\(([^)\s]+)\)")]
    private static partial Regex LinkPattern();

    [GeneratedRegex(@"`([^`]+)`")]
    private static partial Regex CodeSpanPattern();

    [GeneratedRegex(@"^[A-Z][A-Za-z0-9]*(\.[A-Z][A-Za-z0-9]*)*$")]
    private static partial Regex TypeNamePattern();

    [GeneratedRegex(@"[A-Za-z_][A-Za-z0-9_]*")]
    private static partial Regex WordPattern();

    [GeneratedRegex(@"[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+")]
    private static partial Regex DottedPattern();

    [GeneratedRegex(@"^\s*namespace\s+([A-Za-z_][A-Za-z0-9_.]*)", RegexOptions.Multiline)]
    private static partial Regex NamespacePattern();
}
