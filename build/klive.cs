// The developer commands that take more than one plain `dotnet` call (build plan, D1).
// Run from anywhere in the repository:
//
//   dotnet run build/klive.cs -- <command>
//
// Commands:
//   test-all   every test except E2E, the Slow ones included
//   coverage   the unit tests with code coverage, and a summary of it
//   kit        this platform's install kits, smoke-tested; `kit --release` leaves the commit
//              hash out of the kit names
//   docs       the documentation checks (Klive.DocsCheck)
//   icons      the Lucide icons the manifest (src/Klive.Theming/Icons/lucide.txt) lists, fetched
//              from its pinned lucide-static version; `icons --latest` pins the latest version
//              first
//
// It is a .NET 10 file-based app, so it needs nothing but the .NET SDK, on every platform.
// File-based apps publish with Native AOT by default; this script is only ever run, so that is
// off, which also keeps the AOT compiler package out of its restore.
#:property PublishAot=false
#:project Klive.DocsCheck/Klive.DocsCheck.csproj

using System.Diagnostics;
using System.Formats.Tar;
using System.Globalization;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Runtime.InteropServices;
using System.Xml.Linq;
using Klive.DocsCheck;

var root = FindRepositoryRoot();
var command = args.Length > 0 ? args[0] : "help";

return command switch
{
    "test-all" => Run("dotnet", "test", "Klive.slnx", "--settings", "build/all.runsettings"),
    "coverage" => Coverage(),
    "kit" => Kit(args.Contains("--release")),
    "docs" => Docs(),
    "icons" => await Icons(args.Contains("--latest")),
    _ => Help(),
};

int Help()
{
    Console.WriteLine("Usage: dotnet run build/klive.cs -- <command>");
    Console.WriteLine();
    Console.WriteLine("  test-all   every test except E2E, the Slow ones included");
    Console.WriteLine("  coverage   the unit tests with code coverage, and a summary of it");
    Console.WriteLine("  kit        this platform's install kits, smoke-tested (--release: no commit hash)");
    Console.WriteLine("  docs       the documentation checks");
    Console.WriteLine("  icons      the Lucide icons of the manifest (--latest: pin the latest version first)");
    return command == "help" ? 0 : 1;
}

int Docs()
{
    var problems = DocsChecker.Check(root);
    foreach (var problem in problems)
    {
        Console.Error.WriteLine(problem);
    }

    Console.WriteLine(problems.Count == 0
        ? "The documentation checks passed."
        : $"The documentation checks found {problems.Count} problem(s).");
    return problems.Count == 0 ? 0 : 1;
}

// The Lucide icons (icons plan, I2, I3): the manifest pins a lucide-static version and its npm
// integrity hash, and lists the icons Klive uses. This downloads that package, checks the hash,
// and copies the listed SVGs verbatim into Icons/Lucide, with Lucide's licence; a file the
// manifest no longer lists is removed. A name the package does not have fails the run.
async Task<int> Icons(bool latest)
{
    var iconsDir = Path.Combine(root, "src", "Klive.Theming", "Icons");
    var manifestPath = Path.Combine(iconsDir, "lucide.txt");
    var lines = File.ReadAllLines(manifestPath).ToList();
    string? Setting(string key) => lines
        .Select(l => l.Trim())
        .FirstOrDefault(l => l.StartsWith(key + " ", StringComparison.Ordinal))?[(key.Length + 1)..].Trim();
    var names = lines
        .Select(l => l.Trim())
        .Where(l => l.Length > 0 && !l.StartsWith('#') && !l.Contains(' ', StringComparison.Ordinal))
        .ToList();

    var badName = names.FirstOrDefault(n => !Regex.IsMatch(n, "^[a-z0-9]+(-[a-z0-9]+)*$"));
    if (badName != null)
    {
        Console.Error.WriteLine($"lucide.txt: \"{badName}\" is not a Lucide icon name.");
        return 1;
    }

    using var http = new HttpClient();
    if (latest)
    {
        using var info = JsonDocument.Parse(await http.GetStringAsync("https://registry.npmjs.org/lucide-static/latest"));
        var newVersion = info.RootElement.GetProperty("version").GetString()!;
        var newIntegrity = info.RootElement.GetProperty("dist").GetProperty("integrity").GetString()!;
        lines = [.. lines.Select(l =>
            l.StartsWith("version ", StringComparison.Ordinal) ? $"version {newVersion}"
            : l.StartsWith("integrity ", StringComparison.Ordinal) ? $"integrity {newIntegrity}"
            : l)];
        File.WriteAllLines(manifestPath, lines);
        Console.WriteLine($"Pinned lucide-static {newVersion}.");
    }

    var version = Setting("version");
    var integrity = Setting("integrity");
    if (version == null || integrity == null || !integrity.StartsWith("sha512-", StringComparison.Ordinal))
    {
        Console.Error.WriteLine("lucide.txt needs a `version` line and an `integrity sha512-...` line.");
        return 1;
    }

    var url = $"https://registry.npmjs.org/lucide-static/-/lucide-static-{version}.tgz";
    Console.WriteLine($"Downloading {url}");
    var package = await http.GetByteArrayAsync(url);
    if (Convert.ToBase64String(SHA512.HashData(package)) != integrity["sha512-".Length..])
    {
        Console.Error.WriteLine($"lucide-static {version} does not match the integrity hash in lucide.txt.");
        return 1;
    }

    // Only the listed icons and the licence are read out of the package; nothing else is written.
    var wanted = names.ToDictionary(n => $"package/icons/{n}.svg", n => n, StringComparer.Ordinal);
    var found = new Dictionary<string, byte[]>(StringComparer.Ordinal);
    byte[]? licence = null;
    using (var tar = new TarReader(new GZipStream(new MemoryStream(package), CompressionMode.Decompress)))
    {
        while (tar.GetNextEntry() is { } entry)
        {
            if (entry.DataStream == null || entry.EntryType is not (TarEntryType.RegularFile or TarEntryType.V7RegularFile))
            {
                continue;
            }

            if (wanted.TryGetValue(entry.Name, out var name) || entry.Name == "package/LICENSE")
            {
                using var data = new MemoryStream();
                entry.DataStream.CopyTo(data);
                if (name != null)
                {
                    found[name] = data.ToArray();
                }
                else
                {
                    licence = data.ToArray();
                }
            }
        }
    }

    var missing = names.Where(n => !found.ContainsKey(n)).ToList();
    if (missing.Count > 0 || licence == null)
    {
        foreach (var name in missing)
        {
            Console.Error.WriteLine($"lucide-static {version} has no icon \"{name}\".");
        }

        if (licence == null)
        {
            Console.Error.WriteLine($"lucide-static {version} has no LICENSE.");
        }

        return 1;
    }

    var lucideDir = Path.Combine(iconsDir, "Lucide");
    Directory.CreateDirectory(lucideDir);
    foreach (var stale in Directory.EnumerateFiles(lucideDir, "*.svg")
                 .Where(f => !found.ContainsKey(Path.GetFileNameWithoutExtension(f))))
    {
        File.Delete(stale);
    }

    foreach (var (name, data) in found)
    {
        File.WriteAllBytes(Path.Combine(lucideDir, name + ".svg"), data);
    }

    var licencesDir = Path.Combine(iconsDir, "Licenses");
    Directory.CreateDirectory(licencesDir);
    File.WriteAllBytes(Path.Combine(licencesDir, "Lucide-LICENSE.txt"), licence);
    Console.WriteLine($"Wrote {found.Count} icons of lucide-static {version}.");
    return 0;
}

int Coverage()
{
    var results = Path.Combine(root, "artifacts", "coverage");
    if (Directory.Exists(results))
    {
        Directory.Delete(results, recursive: true);
    }

    // Single hits: whether a line ran, not how often, which the table does not show. With counts,
    // the parallel tests share the counters of the emulator's hot path: its tests took 18 minutes, not
    // 31 seconds, and the App tests that need frames in real time failed on CI.
    var exitCode = Run("dotnet", "test", "Klive.slnx", "--collect", "XPlat Code Coverage",
        "--results-directory", results, "--",
        "DataCollectionRunSettings.DataCollectors.DataCollector.Configuration.SingleHit=true");
    if (exitCode != 0)
    {
        return exitCode;
    }

    // One Cobertura file per test project; each covers the assemblies that project tested.
    Console.WriteLine();
    Console.WriteLine("Line coverage by assembly:");
    var byAssembly = new SortedDictionary<string, (int Covered, int Valid)>(StringComparer.Ordinal);
    foreach (var file in Directory.EnumerateFiles(results, "coverage.cobertura.xml",
                 SearchOption.AllDirectories))
    {
        foreach (var package in XDocument.Load(file).Descendants("package"))
        {
            var name = (string?)package.Attribute("name") ?? "?";
            var lines = package.Descendants("line").ToList();
            var covered = lines.Count(l => (int?)l.Attribute("hits") > 0);
            var (oldCovered, oldValid) = byAssembly.GetValueOrDefault(name);
            byAssembly[name] = (Math.Max(oldCovered, covered), Math.Max(oldValid, lines.Count));
        }
    }

    // On GitHub Actions the same table goes to the job's summary page too.
    var summaryFile = Environment.GetEnvironmentVariable("GITHUB_STEP_SUMMARY");
    var summary = new List<string>
    {
        "### Line coverage", "", "| Assembly | Lines | Covered |", "|---|---:|---:|",
    };
    foreach (var (name, (covered, valid)) in byAssembly)
    {
        var percent = valid == 0 ? 100.0 : 100.0 * covered / valid;
        Console.WriteLine(string.Create(CultureInfo.InvariantCulture,
            $"  {name,-30} {percent,6:F1}%  ({covered}/{valid} lines)"));
        summary.Add(string.Create(CultureInfo.InvariantCulture,
            $"| {name} | {covered}/{valid} | {percent:F1}% |"));
    }

    if (!string.IsNullOrEmpty(summaryFile))
    {
        File.AppendAllLines(summaryFile, summary);
    }

    Console.WriteLine($"Reports: {results}");
    return 0;
}

// The install kits of the platform this runs on (build plan, I1-I7 and E3): a Native AOT publish,
// packed by Velopack, renamed to KliveIde-<version>[-<commit>]-<os>-<arch>-<kind>, and the packed
// app started with --smoke-test. The kits are in artifacts/kits/<rid>.
int Kit(bool release)
{
    // While the current Klive IDE is in use, the rewrite installs under its own name beside it.
    const string PackId = "KliveIdePreview";
    const string Title = "Klive IDE Preview";
    const string BundleId = "dotneteer.kliveide.preview";

    var os = OperatingSystem.IsWindows() ? "win" : OperatingSystem.IsMacOS() ? "osx" : "linux";
    var arch = RuntimeInformation.OSArchitecture.ToString().ToLowerInvariant();
    var rid = $"{os}-{arch}";
    var version = (string?)XDocument.Load(Path.Combine(root, "Directory.Build.props"))
        .Descendants("Version").FirstOrDefault()
        ?? throw new InvalidOperationException("No <Version> in Directory.Build.props.");
    var label = release ? version : $"{version}-{Capture("git", "rev-parse", "--short", "HEAD")}";

    var publishDir = Path.Combine(root, "artifacts", "publish", rid);
    var packDir = Path.Combine(root, "artifacts", "velopack", rid);
    var kitDir = Path.Combine(root, "artifacts", "kits", rid);
    foreach (var dir in new[] { publishDir, packDir, kitDir })
    {
        if (Directory.Exists(dir))
        {
            Directory.Delete(dir, recursive: true);
        }
    }

    var exitCode = Run("dotnet", "publish", "src/Klive.App", "-c", "Release", "-r", rid, "-o", publishDir);
    if (exitCode != 0)
    {
        return exitCode;
    }

    // The ROMs may be distributed with their notices only (ZX Spectrum +2A/+3 plan, N7), and the ported code
    // with its licence (ZX80 and ZX81 plan, N3).
    foreach (var notice in new[]
        {
            "Roms/spp3-roms-readme.txt", "Roms/spp3e-roms-readme.txt", "Roms/zx8081-roms-readme.txt", "clock-signal-license.txt",
        })
    {
        if (!File.Exists(Path.Combine(publishDir, "Licenses", notice)))
        {
            Console.Error.WriteLine($"The publish has no Licenses/{notice}.");
            return 1;
        }
    }

    var icon = os switch { "win" => "klive-logo.ico", "osx" => "klive-logo.icns", _ => "klive-logo.png" };
    var pack = new List<string>
    {
        "vpk", "pack", "--packId", PackId, "--packVersion", version, "--packTitle", Title,
        "--packAuthors", "Dotneteer", "--packDir", publishDir, "--mainExe", os == "win" ? "Klive.exe" : "Klive",
        "--icon", Path.Combine(root, "packaging", icon), "--runtime", rid, "--channel", rid,
        "--outputDir", packDir,
    };
    if (os == "osx")
    {
        // No certificate (I5): "-" signs the bundle ad hoc, which Apple silicon needs to start it.
        pack.AddRange(["--bundleId", BundleId, "--signAppIdentity", "-"]);
    }

    exitCode = Run("dotnet", [.. pack]);
    if (exitCode != 0)
    {
        return exitCode;
    }

    // Only the kits a user installs are kept; the update feed files wait for the release plan.
    Directory.CreateDirectory(kitDir);
    var kits = new List<string>();
    foreach (var file in Directory.EnumerateFiles(packDir))
    {
        var name = Path.GetFileName(file);
        var kind = name.Contains("-Setup", StringComparison.Ordinal) ? "Setup"
            : name.Contains("-Portable", StringComparison.Ordinal) ? "Portable"
            : name.EndsWith(".AppImage", StringComparison.Ordinal) ? "" : null;
        if (kind == null)
        {
            continue;
        }

        var kit = Path.Combine(kitDir,
            $"KliveIde-{label}-{rid}{(kind.Length > 0 ? "-" + kind : "")}{Path.GetExtension(name)}");
        File.Copy(file, kit);
        kits.Add(kit);
    }

    var summary = new List<string> { $"### Kits: {rid}", "", "| Kit | Size |", "|---|---:|" };
    foreach (var kit in kits.Order(StringComparer.Ordinal))
    {
        var size = string.Create(CultureInfo.InvariantCulture, $"{new FileInfo(kit).Length / 1048576.0:F1} MB");
        Console.WriteLine($"  {Path.GetFileName(kit),-50} {size,10}");
        summary.Add($"| {Path.GetFileName(kit)} | {size} |");
    }

    var summaryFile = Environment.GetEnvironmentVariable("GITHUB_STEP_SUMMARY");
    if (!string.IsNullOrEmpty(summaryFile))
    {
        File.AppendAllLines(summaryFile, summary);
    }

    return SmokeTestKit(os, kits, Title);
}

// Starts the app from the packed kit (E3): the portable zip on Windows and macOS, the AppImage on
// Linux. Linux needs a display: in CI it runs under xvfb-run.
int SmokeTestKit(string os, List<string> kits, string title)
{
    var unpacked = Path.Combine(root, "artifacts", "smoke-test");
    if (Directory.Exists(unpacked))
    {
        Directory.Delete(unpacked, recursive: true);
    }

    Directory.CreateDirectory(unpacked);
    string app;
    if (os == "linux")
    {
        app = kits.Single(k => k.EndsWith(".AppImage", StringComparison.Ordinal));
        File.SetUnixFileMode(app, File.GetUnixFileMode(app) | UnixFileMode.UserExecute);
        // No FUSE on CI runners: the AppImage unpacks itself to a temporary folder instead.
        Environment.SetEnvironmentVariable("APPIMAGE_EXTRACT_AND_RUN", "1");
    }
    else
    {
        var zip = kits.Single(k => k.EndsWith("-Portable.zip", StringComparison.Ordinal));
        if (os == "osx")
        {
            // ditto keeps the bundle's signature and symbolic links; a plain unzip does not.
            var exitCode = Run("ditto", "-x", "-k", zip, unpacked);
            if (exitCode != 0)
            {
                return exitCode;
            }

            app = Path.Combine(unpacked, $"{title}.app", "Contents", "MacOS", "Klive");
        }
        else
        {
            System.IO.Compression.ZipFile.ExtractToDirectory(zip, unpacked);
            app = Path.Combine(unpacked, "current", "Klive.exe");
        }
    }

    Console.WriteLine($"Smoke test: {app}");
    var result = Run(app, "--smoke-test");
    Console.WriteLine(result == 0 ? "Smoke test passed." : $"Smoke test failed with exit code {result}.");
    return result;
}

string Capture(string fileName, params string[] arguments)
{
    var startInfo = new ProcessStartInfo(fileName) { WorkingDirectory = root, RedirectStandardOutput = true };
    foreach (var argument in arguments)
    {
        startInfo.ArgumentList.Add(argument);
    }

    using var process = Process.Start(startInfo)
        ?? throw new InvalidOperationException($"Could not start {fileName}.");
    var output = process.StandardOutput.ReadToEnd().Trim();
    process.WaitForExit();
    return output;
}

int Run(string fileName, params string[] arguments)
{
    var startInfo = new ProcessStartInfo(fileName) { WorkingDirectory = root };
    foreach (var argument in arguments)
    {
        startInfo.ArgumentList.Add(argument);
    }

    using var process = Process.Start(startInfo)
        ?? throw new InvalidOperationException($"Could not start {fileName}.");
    process.WaitForExit();
    return process.ExitCode;
}

static string FindRepositoryRoot()
{
    for (var dir = new DirectoryInfo(Directory.GetCurrentDirectory()); dir != null; dir = dir.Parent)
    {
        if (File.Exists(Path.Combine(dir.FullName, "Klive.slnx")))
        {
            return dir.FullName;
        }
    }

    throw new InvalidOperationException("Run this from inside the Klive IDE repository.");
}
