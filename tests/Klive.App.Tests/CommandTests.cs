using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless;
using Avalonia.Headless.XUnit;
using Avalonia.Input;
using Klive.Shell.Commands;
using Xunit;

namespace Klive.App.Tests;

public class CommandTests
{
    [AvaloniaFact]
    public void Toggle_Full_Screen_is_registered_with_its_shortcut()
    {
        var command = ((App)Application.Current!).Commands[CommandIds.ToggleFullScreen];

        Assert.Equal("Toggle Full Screen", command.Name);
        Assert.Equal(new KeyGesture(Key.F9, KeyModifiers.Control | KeyModifiers.Shift), command.Shortcut);
    }

    [AvaloniaFact]
    public void The_shortcut_toggles_full_screen_and_back()
    {
        var window = ((App)Application.Current!).CreateMainWindow();
        window.Show();
        window.WindowState = WindowState.Maximized;
        const RawInputModifiers modifiers = RawInputModifiers.Control | RawInputModifiers.Shift;

        window.KeyPressQwerty(PhysicalKey.F9, modifiers);
        Assert.Equal(WindowState.FullScreen, window.WindowState);

        window.KeyPressQwerty(PhysicalKey.F9, modifiers);
        Assert.Equal(WindowState.Maximized, window.WindowState);
    }
}
