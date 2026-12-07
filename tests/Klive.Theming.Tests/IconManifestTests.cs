using System.Text.RegularExpressions;
using Xunit;

namespace Klive.Theming.Tests;

/// <summary>
/// The vendored Lucide icons (icons plan, I2, I3): the folder holds exactly what the manifest lists,
/// each file is the Lucide icon of its name, and Lucide's licence is there.
/// </summary>
public class IconManifestTests
{
    private static readonly string _iconsDir = Path.Combine(TokenTests.RepositoryRoot(), "src", "Klive.Theming", "Icons");

    [Fact]
    public void The_Lucide_folder_holds_exactly_the_manifest_icons()
    {
        var listed = ManifestNames().Order(StringComparer.Ordinal).ToList();
        var present = Directory.EnumerateFiles(Path.Combine(_iconsDir, "Lucide"), "*.svg")
            .Select(f => Path.GetFileNameWithoutExtension(f))
            .Order(StringComparer.Ordinal)
            .ToList();

        Assert.NotEmpty(listed);
        Assert.Equal(listed, present);
    }

    [Fact]
    public void Every_icon_comes_from_the_pinned_version_under_its_own_name()
    {
        var version = Setting("version");
        foreach (var name in ManifestNames())
        {
            var text = File.ReadAllText(Path.Combine(_iconsDir, "Lucide", name + ".svg"));
            Assert.Contains($"@license lucide-static v{version} - ISC", text, StringComparison.Ordinal);
            Assert.Contains($"lucide-{name}\"", text, StringComparison.Ordinal);
        }
    }

    [Fact]
    public void The_manifest_pins_a_version_and_its_hash()
    {
        Assert.Matches(@"^\d+\.\d+\.\d+$", Setting("version"));
        Assert.StartsWith("sha512-", Setting("integrity"), StringComparison.Ordinal);
    }

    [Fact]
    public void Lucides_licence_ships()
    {
        var licence = File.ReadAllText(Path.Combine(_iconsDir, "Licenses", "Lucide-LICENSE.txt"));
        Assert.StartsWith("ISC License", licence, StringComparison.Ordinal);
    }

    private static IEnumerable<string> Lines() =>
        File.ReadAllLines(Path.Combine(_iconsDir, "lucide.txt")).Select(l => l.Trim());

    private static IEnumerable<string> ManifestNames() =>
        Lines().Where(l => Regex.IsMatch(l, "^[a-z0-9]+(-[a-z0-9]+)*$"));

    private static string Setting(string key) =>
        Lines().Single(l => l.StartsWith(key + " ", StringComparison.Ordinal))[(key.Length + 1)..].Trim();
}
