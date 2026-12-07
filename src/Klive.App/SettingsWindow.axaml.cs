using Avalonia.Controls;
using Klive.Shell.Settings;

namespace Klive.App;

/// <summary>
/// The settings this plan needs outside the menus: the macOS menu bar, so the app offers the
/// dialog on macOS only. The theme, the accent and the zoom are in the View menu. It closes with
/// the edited settings on OK, or <see langword="null"/> on Cancel.
/// </summary>
public partial class SettingsWindow : Window
{
    private static readonly Choice<MacMenuBar>[] _menuBars =
        [new(MacMenuBar.Native, "At the top of the screen"), new(MacMenuBar.InWindow, "In the window")];

    private readonly UserSettings _original;

    /// <summary>For Avalonia's designer only.</summary>
    public SettingsWindow()
        : this(new UserSettings())
    {
    }

    /// <summary>A dialog showing <paramref name="settings"/>.</summary>
    public SettingsWindow(UserSettings settings)
    {
        InitializeComponent();
        _original = settings;
        Select(MenuBarChoice, _menuBars, settings.MacMenuBar);
        Ok.Click += (_, _) => Close(Edited);
        Cancel.Click += (_, _) => Close(null);
    }

    /// <summary>The settings as the dialog shows them now.</summary>
    public UserSettings Edited => _original with { MacMenuBar = Selected<MacMenuBar>(MenuBarChoice) };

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
