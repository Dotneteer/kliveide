using System.Text.Json.Nodes;
using Klive.Layout;
using Klive.Shell.Audio;
using Klive.Shell.Machines;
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

    [Fact]
    public void The_machine_settings_round_trip_and_broken_ones_fall_back()
    {
        var settings = new UserSettings
        {
            MachineModel = MachineModels.Sp48Pal16K.Id,
            ClockMultiplier = 24,
            SoundLevel = SoundLevels.Mute,
            FastLoad = false,
            SnowEffect = false,
            LateUlaTiming = true,
            EmulatorScreen = ScreenScaling.WholeSteps,
            ShowKeyboard = false,
            TrdosRomFile = Path.GetFullPath("trdos.rom"),
            ScorpionRomFile = Path.GetFullPath("scorpion.rom"),
            Tc2048RomFile = Path.GetFullPath("tc2048.rom"),
            Tc2068RomFile = Path.GetFullPath("tc2068.rom"),
            Ts2068RomFile = Path.GetFullPath("ts2068.rom"),
        };
        Store().Save(settings);
        var file = File.ReadAllText(FilePath);
        Assert.Contains("\"machineModel\": \"sp48/pal-16k\"", file, StringComparison.Ordinal);
        Assert.Contains("\"soundLevel\": 0", file, StringComparison.Ordinal);
        Assert.Contains("\"emulatorScreen\": \"whole-steps\"", file, StringComparison.Ordinal);
        Assert.Contains("\"showKeyboard\": false", file, StringComparison.Ordinal);
        Assert.Equal(settings, Store().Load().Settings);
        Assert.NotEqual(settings, settings with { Tc2068RomFile = null });

        WriteFile("""
            { "machineModel": "zx81", "clockMultiplier": 3, "soundLevel": 0.5, "fastLoad": "no", "snowEffect": false, "lateUlaTiming": null, "emulatorScreen": "huge", "trdosRomFile": "trdos.rom", "scorpionRomFile": 64, "ts2068RomFile": "ts2068.rom" }
            """);
        var load = Store().Load();

        Assert.Equal(new UserSettings { SnowEffect = false }, load.Settings);
        Assert.Equal(9, load.Problems.Count);
        Assert.Equal(ScreenScaling.Fit, new UserSettings().EmulatorScreen);
        Assert.True(new UserSettings().ShowKeyboard);
        Assert.Equal(1, new UserSettings().ClockMultiplier);
        Assert.Equal("sp48/pal", new UserSettings().MachineModel);
        Assert.Equal(SoundLevels.High, new UserSettings().SoundLevel);
        Assert.True(new UserSettings().FastLoad && new UserSettings().SnowEffect && !new UserSettings().LateUlaTiming);
    }

    /* ZX Spectrum 128K plan, U3: the 48K's setting held its model's name; a file with it still loads */
    [Theory]
    [InlineData("pal48", "sp48/pal")]
    [InlineData("ntsc48", "sp48/ntsc")]
    [InlineData("pal16", "sp48/pal-16k")]
    [InlineData("Pal48", "sp48/pal")]
    [InlineData("Ntsc48", "sp48/ntsc")]
    [InlineData("Pal16", "sp48/pal-16k")]
    [InlineData("sp128/sp128", "sp128/sp128")]
    [InlineData("sp128/pentagon", "sp128/pentagon")]
    [InlineData("timex/ts2068", "timex/ts2068")]
    [InlineData("spp3e/plus3-fdd1", "spp3e/plus3-fdd1")]
    [InlineData("sp48/ntsc", "sp48/ntsc")]
    public void The_machine_model_loads_from_a_model_id_or_the_48Ks_old_value(string value, string modelId)
    {
        WriteFile($$"""{ "machineModel": "{{value}}" }""");

        var load = Store().Load();

        Assert.Empty(load.Problems);
        Assert.Equal(modelId, load.Settings.MachineModel);
        Store().Save(load.Settings);
        Assert.Contains($"\"machineModel\": \"{modelId}\"", File.ReadAllText(FilePath), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData(40, false)]
    [InlineData(50, true)]
    [InlineData(110, true)]
    [InlineData(115, false)]
    [InlineData(75, true)]
    [InlineData(175, true)]
    [InlineData(185, false)]
    [InlineData(300, true)]
    [InlineData(310, false)]
    public void Zoom_is_a_10_percent_step_from_50_to_300_or_a_level_of_the_menu(int percent, bool valid) =>
        Assert.Equal(valid, UserSettings.IsValidZoom(percent));

    [Fact]
    public void Zooming_steps_10_percent_and_stays_within_50_to_300()
    {
        Assert.Equal(110, UserSettings.ZoomedIn(100));
        Assert.Equal(90, UserSettings.ZoomedOut(100));
        Assert.Equal(300, UserSettings.ZoomedIn(300));
        Assert.Equal(50, UserSettings.ZoomedOut(50));
        // The menu's levels off the grid step to the grid's neighbours.
        Assert.Equal((80, 70), (UserSettings.ZoomedIn(75), UserSettings.ZoomedOut(75)));
        Assert.Equal((180, 170), (UserSettings.ZoomedIn(175), UserSettings.ZoomedOut(175)));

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
        WriteFile("""{ "theme": "light", "recentProjects": { "panel": { "height": 240 } } }""");
        var store = Store();
        var settings = store.Load().Settings;

        store.Save(settings with { Accent = AccentId.Ember });

        var root = JsonNode.Parse(File.ReadAllText(FilePath))!.AsObject();
        Assert.Equal(240, (int?)root["recentProjects"]!["panel"]!["height"]);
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

    private static readonly SavedShell _layout = new()
    {
        MainWindow = new() { X = -1200, Y = 40, Width = 1400, Height = 900, IsMaximized = true },
        Parts = new()
        {
            PrimarySideBar = new() { Size = 280, IsVisible = true },
            SecondarySideBar = new() { Size = 240, IsVisible = false },
            Panel = new() { Size = 300, IsVisible = true },
            PanelPosition = PanelPosition.Above,
            PrimarySide = Side.Right,
            IsPanelMaximized = true,
        },
        Panes = new()
        {
            Activities =
            [
                new() { Id = "explorer", Name = "Explorer", Icon = "E", Panes = [new() { Id = "files", IsExpanded = false, Weight = 2.5 }] },
                new() { Id = "watch.moved", Name = "Watch", Icon = "W", Panes = [new() { Id = "watch" }] },
            ],
            SelectedActivity = "watch.moved",
            SecondaryPanes = [new() { Id = "outline" }],
            PanelTabs = [new() { Id = "output", Panes = [new() { Id = "output" }] }, new() { Id = "log", Name = "Log", Panes = [] }],
            SelectedPanelTab = "log",
        },
    };

    private static readonly SavedDocuments _documents = new()
    {
        Main = new()
        {
            IsRow = true,
            Children =
            [
                new() { Weight = 3, Documents = [new() { Id = "emulator" }, new() { Id = "file:main.kz80.asm", IsTemporary = true }], Active = "emulator" },
                new() { Documents = [new() { Id = "code:/tmp/a.asm", State = "17" }], Active = "code:/tmp/a.asm", IsActiveRegion = true },
            ],
        },
        PopOuts = [new() { Window = new() { X = 100, Y = 120, Width = 640, Height = 480 }, Root = new() { Documents = [new() { Id = "memory" }] } }],
        EmulatorWindow = null,
    };

    // S1, S2
    [Fact]
    public void A_complex_layout_and_its_documents_round_trip_through_the_file()
    {
        var settings = new UserSettings { Theme = Theme.Light, Layout = _layout, Documents = _documents };

        Store().Save(settings);
        var load = Store().Load();

        Assert.Empty(load.Problems);
        Assert.Equal(settings, load.Settings);
        Assert.NotEqual(settings with { Layout = _layout with { Parts = _layout.Parts with { PrimarySide = Side.Left } } }, load.Settings);
        var root = JsonNode.Parse(File.ReadAllText(FilePath))!.AsObject();
        Assert.Equal(1, (int?)root["layout"]!["version"]);
        Assert.Equal("above", (string?)root["layout"]!["parts"]!["panelPosition"]);
        Assert.Equal("right", (string?)root["layout"]!["parts"]!["primarySide"]);
        Assert.Equal(1, (int?)root["documents"]!["version"]);
        Assert.False(root["documents"]!.AsObject().ContainsKey("emulatorWindow"));
    }

    // S1
    [Theory]
    [InlineData("layout", """{ "version": 0, "parts": { "panelPosition": "above" } }""")]
    [InlineData("layout", """{ "parts": { "panelPosition": "above" } }""")]
    [InlineData("layout", """{ "version": 1, "parts": { "panelPosition": "sideways" } }""")]
    [InlineData("layout", """{ "version": 1, "panes": { "activities": 7 } }""")]
    [InlineData("layout", """{ "version": 1, "panes": { "secondaryPanes": [ null ] } }""")]
    [InlineData("layout", """[ 1, 2 ]""")]
    [InlineData("documents", """{ "version": 0, "main": { "documents": [ { "id": "welcome" } ] } }""")]
    [InlineData("documents", """{ "main": { "documents": [ { "id": "welcome" } ] } }""")]
    [InlineData("documents", """{ "version": 1, "main": null }""")]
    [InlineData("documents", """{ "version": 1, "main": { "children": [ null ] } }""")]
    [InlineData("documents", """{ "version": 1, "popOuts": [ { "root": { "documents": [ { "id": null } ] } } ] }""")]
    [InlineData("documents", "\"broken\"")]
    public void A_layout_from_an_older_version_or_a_broken_one_falls_back_to_the_default_layout(string part, string value)
    {
        WriteFile($$"""{ "theme": "light", "{{part}}": {{value}} }""");

        var load = Store().Load();

        Assert.Equal(SettingsFileState.Loaded, load.State);
        Assert.Equal(new UserSettings { Theme = Theme.Light }, load.Settings);
        Assert.StartsWith($"\"{part}\"", Assert.Single(load.Problems), StringComparison.Ordinal);
    }

    // S1
    [Fact]
    public void Without_a_saved_layout_the_file_has_none_and_the_default_layout_loads()
    {
        Store().Save(new UserSettings());

        var root = JsonNode.Parse(File.ReadAllText(FilePath))!.AsObject();
        Assert.False(root.ContainsKey("layout"));
        Assert.False(root.ContainsKey("documents"));
        Assert.Null(Store().Load().Settings.Layout);
    }
}
