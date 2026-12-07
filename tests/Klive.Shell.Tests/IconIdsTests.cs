using System.Reflection;
using Klive.Shell.Icons;
using Xunit;

namespace Klive.Shell.Tests;

/// <summary>The icons' meanings (icons plan, I5).</summary>
public class IconIdsTests
{
    private static readonly string _iconsDir = Path.Combine(RepositoryRoot(), "src", "Klive.Theming", "Icons");

    [Fact]
    public void Every_meaning_names_an_icon_of_the_set()
    {
        foreach (var (meaning, id) in Ids())
        {
            Assert.True(File.Exists(Path.Combine(_iconsDir, "Lucide", id + ".svg"))
                || File.Exists(Path.Combine(_iconsDir, "Klive", id + ".svg")),
                $"IconIds.{meaning} is \"{id}\", which is not an icon of the set.");
        }
    }

    [Fact]
    public void Every_icon_of_the_set_has_a_meaning()
    {
        // The manifest keeps only what Klive uses (I3): an icon nobody names is a leftover.
        var named = Ids().Select(i => i.Id).ToHashSet(StringComparer.Ordinal);
        foreach (var file in Directory.EnumerateFiles(Path.Combine(_iconsDir, "Lucide"), "*.svg"))
        {
            var id = Path.GetFileNameWithoutExtension(file);
            Assert.True(named.Contains(id), $"The icon \"{id}\" has no IconIds meaning.");
        }
    }

    private static IEnumerable<(string Meaning, string Id)> Ids() =>
        typeof(IconIds).GetFields(BindingFlags.Public | BindingFlags.Static)
            .Where(f => f.IsLiteral && f.FieldType == typeof(string))
            .Select(f => (f.Name, (string)f.GetRawConstantValue()!));

    private static string RepositoryRoot()
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir != null; dir = dir.Parent)
        {
            if (File.Exists(Path.Combine(dir.FullName, "Klive.slnx")))
            {
                return dir.FullName;
            }
        }

        throw new InvalidOperationException("The repository root was not found.");
    }
}
