using System.Reflection;
using System.Runtime.InteropServices;
using Avalonia;
using Avalonia.Controls;

namespace Klive.App;

/// <summary>About Klive IDE: the version and the platform it runs on.</summary>
public partial class AboutWindow : Window
{
    public AboutWindow()
    {
        InitializeComponent();
        var version = typeof(AboutWindow).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()
            ?.InformationalVersion.Split('+')[0];
        Version.Text = $"Version {version}";
        Platform.Text =
            $".NET {Environment.Version}, Avalonia {typeof(Application).Assembly.GetName().Version?.ToString(3)}, " +
            RuntimeInformation.OSDescription;
        CloseButton.Click += (_, _) => Close();
    }
}
