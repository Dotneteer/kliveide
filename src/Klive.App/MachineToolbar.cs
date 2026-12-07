using Avalonia.Controls;
using Klive.Shell.Commands;

namespace Klive.App;

/// <summary>
/// The machine's controls on a toolbar (EM4, EM5): the main window's and the emulator window's. A
/// button for each command shows a symbol for it until the icon set arrives, with the command's
/// name as the tooltip.
/// </summary>
internal static class MachineToolbar
{
    /// <summary>Adds a button for each of <paramref name="commands"/> to <paramref name="panel"/>.</summary>
    public static void Fill(Panel panel, IEnumerable<Command> commands)
    {
        foreach (var command in commands)
        {
            var button = new Button { Classes = { "toolbarButton" }, Command = command, Content = Symbol(command.Id) };
            ToolTip.SetTip(button, command.Name);
            command.NameChanged += (_, _) =>
            {
                ToolTip.SetTip(button, command.Name);
                button.Content = Symbol(command.Id);
            };
            panel.Children.Add(button);
        }
    }

    private static string Symbol(string id) => id switch
    {
        CommandIds.MachineRun => "▶",
        CommandIds.MachineDebug => "▷",
        CommandIds.MachinePause => "‖",
        CommandIds.MachineStop => "■",
        CommandIds.MachineRestart => "↻",
        CommandIds.StepInto => "↓",
        CommandIds.StepOver => "↷",
        CommandIds.StepOut => "↑",
        _ => "·",
    };
}
