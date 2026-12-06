using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Layout;

namespace Klive.Layout.Views;

/// <summary>
/// The header of a pane in a side bar (rule P4): a chevron and the pane's name. Clicking it
/// collapses or expands the pane; the pane's commands show at its right end while the mouse is
/// over it (K3).
/// </summary>
public sealed class PaneHeader : Border
{
    private readonly TextBlock _chevron = new() { Classes = { "chevron" }, VerticalAlignment = VerticalAlignment.Center };
    private readonly StackPanel _commands = new() { Orientation = Orientation.Horizontal, IsVisible = false };

    internal PaneHeader(PaneGroup group, Pane pane)
    {
        Group = group;
        Pane = pane;
        var name = new TextBlock { Text = pane.Name, Classes = { "name" }, VerticalAlignment = VerticalAlignment.Center };
        foreach (var command in pane.Commands)
        {
            var button = new Button { Content = command.Icon, Command = command.Command, Classes = { "paneCommand" } };
            ToolTip.SetTip(button, command.Name);
            _commands.Children.Add(button);
        }

        DockPanel.SetDock(_chevron, Dock.Left);
        DockPanel.SetDock(_commands, Dock.Right);
        Child = new DockPanel { Children = { _chevron, _commands, name } };
        Update();
    }

    /// <summary>The group the pane is in.</summary>
    public PaneGroup Group { get; }

    /// <summary>The pane the header belongs to.</summary>
    public Pane Pane { get; }

    /// <summary>Whether the pane's commands show: while the mouse is over the header.</summary>
    public bool AreCommandsShown => _commands.IsVisible;

    /// <summary>Shows the pane's state: the chevron points down while it is expanded.</summary>
    internal void Update()
    {
        _chevron.Text = Pane.IsExpanded ? "▾" : "▸";
        Classes.Set("expanded", Pane.IsExpanded);
    }

    /// <inheritdoc/>
    protected override void OnPointerPressed(PointerPressedEventArgs e)
    {
        base.OnPointerPressed(e);
        // A command's button handles its own press, so this runs only for the header itself.
        if (e.GetCurrentPoint(this).Properties.IsLeftButtonPressed)
        {
            Group.ToggleExpanded(Pane);
            e.Handled = true;
        }
    }

    /// <inheritdoc/>
    protected override void OnPointerEntered(PointerEventArgs e)
    {
        base.OnPointerEntered(e);
        _commands.IsVisible = true;
    }

    /// <inheritdoc/>
    protected override void OnPointerExited(PointerEventArgs e)
    {
        base.OnPointerExited(e);
        _commands.IsVisible = false;
    }
}
