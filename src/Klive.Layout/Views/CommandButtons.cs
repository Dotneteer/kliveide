using Avalonia.Controls;

namespace Klive.Layout.Views;

/// <summary>
/// Buttons for pane commands (rule K1): the icon (<see cref="LayoutIcons"/>) as content, the name as
/// the tooltip.
/// </summary>
internal static class CommandButtons
{
    /// <summary>A button with the <c>paneCommand</c> class that runs <paramref name="command"/>.</summary>
    public static Button Create(PaneCommand command)
    {
        var button = new Button { Content = LayoutIcons.Create(command.Icon), Command = command.Command, Classes = { "paneCommand" } };
        ToolTip.SetTip(button, command.Name);
        return button;
    }
}
