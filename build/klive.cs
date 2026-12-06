// The developer commands that take more than one plain `dotnet` call (build plan, D1).
// Run from anywhere in the repository:
//
//   dotnet run build/klive.cs -- <command>
//
// Commands:
//   test-all   every test except E2E, the Slow ones included
//   coverage   the unit tests with code coverage, and a summary of it
//
// It is a .NET 10 file-based app, so it needs nothing but the .NET SDK, on every platform.
// File-based apps publish with Native AOT by default; this script is only ever run, so that is
// off, which also keeps the AOT compiler package out of its restore.
#:property PublishAot=false

using System.Diagnostics;
using System.Globalization;
using System.Xml.Linq;

var root = FindRepositoryRoot();
var command = args.Length > 0 ? args[0] : "help";

return command switch
{
    "test-all" => Run("dotnet", "test", "Klive.slnx", "--settings", "build/all.runsettings"),
    "coverage" => Coverage(),
    _ => Help(),
};

int Help()
{
    Console.WriteLine("Usage: dotnet run build/klive.cs -- <command>");
    Console.WriteLine();
    Console.WriteLine("  test-all   every test except E2E, the Slow ones included");
    Console.WriteLine("  coverage   the unit tests with code coverage, and a summary of it");
    return command == "help" ? 0 : 1;
}

int Coverage()
{
    var results = Path.Combine(root, "artifacts", "coverage");
    if (Directory.Exists(results))
    {
        Directory.Delete(results, recursive: true);
    }

    var exitCode = Run("dotnet", "test", "Klive.slnx", "--collect", "XPlat Code Coverage",
        "--results-directory", results);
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
