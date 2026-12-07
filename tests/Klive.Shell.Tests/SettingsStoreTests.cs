using System.Text.Json.Nodes;
using Klive.Shell.Settings;
using Klive.Theming;
using Xunit;

namespace Klive.Shell.Tests;

public sealed class SettingsStoreTests : IDisposable
{
    private readonly DirectoryInfo _folder = Directory.CreateTempSubdirectory("klive-settings-");

    private string FilePath => Path.Combine(_folder.FullName, "Klive", SettingsStore.FileName);

    public void Dispose() => _folder.Delete(recursive: true);

    private SettingsStore Store() => new(FilePath);

    private void WriteFile(string text)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(FilePath)!);
        File.WriteAllText(FilePath, text);
    }

    [Fact]
    public void Without_a_file_the_defaults_load_and_nothing_is_written()
    {
        var load = Store().Load();

        Assert.Equal(SettingsFileState.Missing, load.State);
        Assert.Equal(new UserSettings(), load.Settings);
        Assert.Empty(load.Problems);
        Assert.False(File.Exists(FilePath));
    }

    [Fact]
    public void The_defaults_are_dark_Sinclair_Blue_100_percent_and_the_native_menu_bar()
    {
        var defaults = new UserSettings();

        Assert.Equal(Theme.Dark, defaults.Theme);
        Assert.Equal(AccentId.SinclairBlue, defaults.Accent);
        Assert.Equal(100, defaults.ZoomPercent);
        Assert.Equal(MacMenuBar.Native, defaults.MacMenuBar);
    }

    [Fact]
    public void Saved_settings_load_back_the_same()
    {
        var settings = new UserSettings
        {
            Theme = Theme.Light,
            Accent = AccentId.PhosphorGreen,
            ZoomPercent = 130,
            MacMenuBar = MacMenuBar.InWindow,
            HiddenStatusBarItems = ["build.result", "editor.position"],
        };

        Store().Save(settings);
        var load = Store().Load();

        Assert.Equal(SettingsFileState.Loaded, load.State);
        Assert.Equal(settings, load.Settings);
        Assert.Empty(load.Problems);
    }

    [Fact]
    public void The_file_is_readable_JSON_with_kebab_case_values()
    {
        Store().Save(new UserSettings { Accent = AccentId.SpectrumMagenta });

        var root = JsonNode.Parse(File.ReadAllText(FilePath))!.AsObject();

        Assert.Equal("dark", (string?)root["theme"]);
        Assert.Equal("spectrum-magenta", (string?)root["accent"]);
        Assert.Equal(100, (int?)root["zoomPercent"]);
        Assert.Equal("native", (string?)root["macMenuBar"]);
    }

    [Fact]
    public void Broken_values_fall_back_to_their_defaults_and_good_ones_stay()
    {
        WriteFile("""
            {
              // Comments and trailing commas are forgiven.
              "theme": "light",
              "accent": "neon",
              "zoomPercent": 125,
              "macMenuBar": 1,
              "hiddenStatusBarItems": ["machine.state", ""],
            }
            """);

        var load = Store().Load();

        Assert.Equal(SettingsFileState.Loaded, load.State);
        Assert.Equal(new UserSettings { Theme = Theme.Light }, load.Settings);
        Assert.Equal(4, load.Problems.Count);
        Assert.Contains(load.Problems, p => p.Contains("\"hiddenStatusBarItems\"", StringComparison.Ordinal));
        Assert.Contains(load.Problems, p => p.Contains("\"accent\"", StringComparison.Ordinal));
        Assert.Contains(load.Problems, p => p.Contains("\"zoomPercent\"", StringComparison.Ordinal));
        Assert.Contains(load.Problems, p => p.Contains("\"macMenuBar\"", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData(40, false)]
    [InlineData(50, true)]
    [InlineData(110, true)]
    [InlineData(115, false)]
    [InlineData(300, true)]
    [InlineData(310, false)]
    public void Zoom_is_a_10_percent_step_from_50_to_300(int percent, bool valid) =>
        Assert.Equal(valid, UserSettings.IsValidZoom(percent));

    [Fact]
    public void Zooming_steps_10_percent_and_stays_within_50_to_300()
    {
        Assert.Equal(110, UserSettings.ZoomedIn(100));
        Assert.Equal(90, UserSettings.ZoomedOut(100));
        Assert.Equal(300, UserSettings.ZoomedIn(300));
        Assert.Equal(50, UserSettings.ZoomedOut(50));

        var percent = UserSettings.MinZoomPercent;
        var steps = 0;
        while (percent < UserSettings.MaxZoomPercent)
        {
            percent = UserSettings.ZoomedIn(percent);
            Assert.True(UserSettings.IsValidZoom(percent));
            steps++;
        }

        Assert.Equal(25, steps);
    }

    [Theory]
    [InlineData("{ \"theme\": ")]
    [InlineData("[1, 2, 3]")]
    [InlineData("")]
    public void A_damaged_file_loads_the_defaults(string text)
    {
        WriteFile(text);

        var load = Store().Load();

        Assert.Equal(SettingsFileState.Damaged, load.State);
        Assert.Equal(new UserSettings(), load.Settings);
        Assert.Single(load.Problems);
    }

    [Fact]
    public void A_damaged_file_is_kept_as_a_backup_and_not_overwritten()
    {
        const string damaged = "{ \"theme\": \"light\", oops";
        WriteFile(damaged);
        var store = Store();
        Assert.Equal(SettingsFileState.Damaged, store.Load().State);

        store.Save(new UserSettings { Theme = Theme.Light });

        Assert.Equal(damaged, File.ReadAllText(FilePath + ".damaged"));
        Assert.Equal(new UserSettings { Theme = Theme.Light }, Store().Load().Settings);
    }

    [Fact]
    public void An_earlier_backup_is_not_overwritten_either()
    {
        WriteFile("first damage");
        var store = Store();
        store.Load();
        store.Save(new UserSettings());
        WriteFile("second damage");
        store.Load();

        store.Save(new UserSettings());

        Assert.Equal("first damage", File.ReadAllText(FilePath + ".damaged"));
        Assert.Equal("second damage", File.ReadAllText(FilePath + ".damaged-2"));
    }

    [Fact]
    public void Values_this_version_does_not_know_are_kept_when_it_saves()
    {
        WriteFile("""{ "theme": "light", "layout": { "panel": { "height": 240 } } }""");
        var store = Store();
        var settings = store.Load().Settings;

        store.Save(settings with { Accent = AccentId.Ember });

        var root = JsonNode.Parse(File.ReadAllText(FilePath))!.AsObject();
        Assert.Equal(240, (int?)root["layout"]!["panel"]!["height"]);
        Assert.Equal("ember", (string?)root["accent"]);
    }

    [Fact]
    public void Saving_before_loading_still_keeps_the_file_safe()
    {
        WriteFile("not json");

        Store().Save(new UserSettings());

        Assert.Equal("not json", File.ReadAllText(FilePath + ".damaged"));
    }

    [Fact]
    public void The_settings_file_lives_in_the_Klive_folder_of_the_home_folder()
    {
        var home = Path.Combine(_folder.FullName, "home");

        Assert.Equal(Path.Combine(home, "Klive", "klive-preview.settings"), SettingsStore.ResolvePath(home, null));
        Assert.Equal(Path.Combine(home, "Klive", "klive-preview.settings"), SettingsStore.ResolvePath(home, ""));
    }

    [Fact]
    public void The_environment_can_name_another_file_but_only_by_an_absolute_path()
    {
        var other = Path.Combine(_folder.FullName, "isolated.settings");

        Assert.Equal(other, SettingsStore.ResolvePath("/home", other));
        Assert.Throws<ArgumentException>(() => SettingsStore.ResolvePath("/home", "relative.settings"));
        Assert.Throws<ArgumentException>(() => new SettingsStore("relative.settings"));
    }
}
