using Avalonia.Controls;
using Klive.Shell.Settings;
using Klive.Theming;

namespace Klive.App;

/// <summary>
/// The settings this plan needs: theme, accent, zoom and, on macOS, the menu bar. It closes with
/// the edited settings on OK, or <see langword="null"/> on Cancel.
/// </summary>
public partial class SettingsWindow : Window
{
    private static readonly Choice<Theme>[] _themes = [new(Klive.Theming.Theme.Dark, "Dark"), new(Klive.Theming.Theme.Light, "Light")];

    private static readonly Choice<AccentId>[] _accents = [.. Palette.Accents.Select(a => new Choice<AccentId>(a.Id, a.Label))];

    private static readonly Choice<int>[] _zooms =
    [
        .. Enumerable.Range(0, ((UserSettings.MaxZoomPercent - UserSettings.MinZoomPercent) / UserSettings.ZoomStepPercent) + 1)
            .Select(i => UserSettings.MinZoomPercent + (i * UserSettings.ZoomStepPercent))
            .Select(percent => new Choice<int>(percent, $"{percent}%")),
    ];

    private static readonly Choice<MacMenuBar>[] _menuBars =
        [new(MacMenuBar.Native, "At the top of the screen"), new(MacMenuBar.InWindow, "In the window")];

    private readonly UserSettings _original;

    /// <summary>For Avalonia's designer only.</summary>
    public SettingsWindow()
        : this(new UserSettings(), showMenuBar: true)
    {
    }

    /// <summary>A dialog showing <paramref name="settings"/>.</summary>
    /// <param name="settings">The settings to edit.</param>
    /// <param name="showMenuBar">Whether to offer the menu bar setting: on macOS only.</param>
    public SettingsWindow(UserSettings settings, bool showMenuBar)
    {
        InitializeComponent();
        _original = settings;
        Select(ThemeChoice, _themes, settings.Theme);
        Select(AccentChoice, _accents, settings.Accent);
        Select(ZoomChoice, _zooms, settings.ZoomPercent);
        Select(MenuBarChoice, _menuBars, settings.MacMenuBar);
        MenuBarLabel.IsVisible = MenuBarChoice.IsVisible = MenuBarNote.IsVisible = showMenuBar;
        Ok.Click += (_, _) => Close(Edited);
        Cancel.Click += (_, _) => Close(null);
    }

    /// <summary>The settings as the dialog shows them now.</summary>
    public UserSettings Edited => _original with
    {
        Theme = Selected<Theme>(ThemeChoice),
        Accent = Selected<AccentId>(AccentChoice),
        ZoomPercent = Selected<int>(ZoomChoice),
        MacMenuBar = Selected<MacMenuBar>(MenuBarChoice),
    };

    private static void Select<T>(ComboBox box, Choice<T>[] choices, T value)
    {
        box.ItemsSource = choices;
        box.SelectedItem = choices.FirstOrDefault(c => EqualityComparer<T>.Default.Equals(c.Value, value)) ?? choices[0];
    }

    private static T Selected<T>(ComboBox box) => ((Choice<T>)box.SelectedItem!).Value;

    /// <summary>One choice of a combo box: its value and its text.</summary>
    private sealed record Choice<T>(T Value, string Label)
    {
        public override string ToString() => Label;
    }
}
