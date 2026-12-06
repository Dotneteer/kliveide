using Avalonia.Input;
using Klive.Shell.Commands;
using Xunit;

namespace Klive.Shell.Tests;

public class ShortcutsTests
{
    [Fact]
    public void Cmd_is_the_command_key_on_macOS_and_Ctrl_elsewhere()
    {
        Assert.Equal(new KeyGesture(Key.O, KeyModifiers.Meta), Shortcuts.Parse("Cmd+O", macOS: true));
        Assert.Equal(new KeyGesture(Key.O, KeyModifiers.Control), Shortcuts.Parse("Cmd+O", macOS: false));
        Assert.Equal(new KeyGesture(Key.F9, KeyModifiers.Control | KeyModifiers.Shift), Shortcuts.Parse("Ctrl+Shift+F9", macOS: true));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void Every_shortcut_of_the_table_parses_and_no_two_share_a_gesture(bool macOS)
    {
        var gestures = Shortcuts.For(macOS);

        Assert.Equal(Shortcuts.Table.Values.Count(s => (macOS ? s.MacOS : s.Others) is not null), gestures.Count);
        Assert.Equal(gestures.Count, gestures.Values.Distinct().Count());
    }

    [Fact]
    public void Settings_and_Quit_have_the_macOS_shortcuts_and_none_elsewhere()
    {
        Assert.Equal(new KeyGesture(Key.OemComma, KeyModifiers.Meta), Shortcuts.For(macOS: true)[CommandIds.Settings]);
        Assert.Equal(new KeyGesture(Key.Q, KeyModifiers.Meta), Shortcuts.For(macOS: true)[CommandIds.Quit]);
        Assert.DoesNotContain(CommandIds.Settings, Shortcuts.For(macOS: false).Keys);
        Assert.DoesNotContain(CommandIds.Quit, Shortcuts.For(macOS: false).Keys);
    }

    [Fact]
    public void Full_screen_is_Ctrl_Shift_F9_as_in_the_current_Klive_IDE() =>
        Assert.Equal(
            new KeyGesture(Key.F9, KeyModifiers.Control | KeyModifiers.Shift),
            Shortcuts.For(OperatingSystem.IsMacOS())[CommandIds.ToggleFullScreen]);
}
