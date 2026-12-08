using Klive.Shell.Machines;
using Xunit;

namespace Klive.Shell.Tests;

/// <summary>Where a SAVE's files go (ZX Spectrum 48K plan, T3).</summary>
public sealed class SavedFilesTests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("klive-saved-");

    public void Dispose() => _folder.Delete(recursive: true);

    [Fact]
    public void The_default_folder_is_the_current_Klive_IDEs()
    {
        var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
        Assert.Equal(Path.Combine(home, "Klive", "SavedFiles"), SavedFiles.DefaultFolder);
    }

    [Fact]
    public void A_file_is_written_into_a_new_folder_and_written_over_later()
    {
        var folder = Path.Combine(_folder.FullName, "SavedFiles");

        SavedFiles.Save(folder, "game.tzx", [1, 2]);
        var path = SavedFiles.Save(folder, "game.tzx", [3]);

        Assert.Equal(Path.Combine(folder, "game.tzx"), path);
        Assert.Equal([3], File.ReadAllBytes(path));
    }

    [Theory]
    [InlineData("a/b.tzx", "a_b.tzx")]
    [InlineData("..\\x:y.tzx", ".._x_y.tzx")]
    [InlineData("ok?*.tzx", "ok__.tzx")]
    [InlineData("..", "export.tzx")]
    public void A_name_cannot_leave_the_folder_or_break_a_systems_rules(string name, string written)
    {
        var path = SavedFiles.Save(_folder.FullName, name, [0]);

        Assert.Equal(Path.Combine(_folder.FullName, written), path);
        Assert.True(File.Exists(path));
    }
}
