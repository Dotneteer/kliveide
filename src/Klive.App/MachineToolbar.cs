using Avalonia.Controls;
using Klive.Shell.Commands;
using Klive.Shell.Icons;
using Klive.Theming.Icons;

namespace Klive.App;

/// <summary>
/// The machine's controls on a toolbar (EM4, EM5): the main window's and the emulator window's. A
/// button for each command shows the command's icon, with its name as the tooltip. As in the current
/// Klive IDE, the icon is coloured by what the command does to the machine: the button's class
/// (<c>run</c>, <c>debug</c> or <c>stop</c>) picks a <c>Klive.ToolbarIcon</c> token in the styles.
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
                Classes = { "toolbarButton", Tone(command.Id) },
                Command = command,
                Content = new KliveIcon { Icon = command.Icon ?? IconIds.Fallback, Classes = { "icon" } },
            };
            ToolTip.SetTip(button, command.Name);
            command.NameChanged += (_, _) => ToolTip.SetTip(button, command.Name);
            panel.Children.Add(button);
        }
    }

    /// <summary>The colour group of a machine command: starting, debugging or stopping.</summary>
    internal static string Tone(string id) => id switch
    {
        CommandIds.MachineRun or CommandIds.MachineRestart => "run",
        CommandIds.MachineStop => "stop",
        _ => "debug",
    };
}
