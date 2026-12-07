using Avalonia.Controls;
using Klive.Shell.Commands;
using Klive.Shell.Icons;
using Klive.Theming.Icons;

namespace Klive.App;

/// <summary>
/// The machine's controls on a toolbar (EM4, EM5): the main window's and the emulator window's. A
/// button for each command shows the command's icon, with its name as the tooltip.
/// </summary>
internal static class MachineToolbar
{
    /// <summary>Adds a button for each of <paramref name="commands"/> to <paramref name="panel"/>.</summary>
    public static void Fill(Panel panel, IEnumerable<Command> commands)
    {
        foreach (var command in commands)
        {
            var button = new Button
            {
                Classes = { "toolbarButton" },
                Command = command,
                Content = new KliveIcon { Icon = command.Icon ?? IconIds.Fallback, Classes = { "icon" } },
            };
            ToolTip.SetTip(button, command.Name);
            command.NameChanged += (_, _) => ToolTip.SetTip(button, command.Name);
            panel.Children.Add(button);
        }
    }
}
