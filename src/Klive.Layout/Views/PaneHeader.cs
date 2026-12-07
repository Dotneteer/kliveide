using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Layout;

namespace Klive.Layout.Views;

/// <summary>
/// The header of a pane in a side bar (rule P4): a chevron and the pane's name. Clicking it
/// collapses or expands the pane, and dragging it moves the pane (M4); the pane's commands show at its right end while the mouse is
/// over it (K3).
/// </summary>
public sealed class PaneHeader : Border
{
    private readonly Decorator _chevron = new() { Classes = { "chevron" }, VerticalAlignment = VerticalAlignment.Center };
    private readonly StackPanel _commands = new() { Orientation = Orientation.Horizontal, IsVisible = false };
    private bool _pressed;

    internal PaneHeader(PaneGroup group, Pane pane)
    {
        Group = group;
        Pane = pane;
        var name = new TextBlock { Text = pane.Name, Classes = { "name" }, VerticalAlignment = VerticalAlignment.Center };
        foreach (var command in pane.Commands)
        {
            _commands.Children.Add(CommandButtons.Create(command));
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
        _chevron.Child = LayoutIcons.Create(Pane.IsExpanded ? LayoutIcons.Expanded : LayoutIcons.Collapsed);
        Classes.Set("expanded", Pane.IsExpanded);
    }

    /// <inheritdoc/>
    protected override void OnPointerPressed(PointerPressedEventArgs e)
    {
        base.OnPointerPressed(e);
        // A command's button handles its own press, so this runs only for the header itself.
        if (e.GetCurrentPoint(this).Properties.IsLeftButtonPressed)
        {
            _pressed = true;
            e.Handled = true;
        }
    }

    /// <inheritdoc/>
    protected override void OnPointerReleased(PointerReleasedEventArgs e)
    {
        base.OnPointerReleased(e);
        // A click: a drag of the header marks its release handled (M4), so it does not get here.
        if (_pressed && e.InitialPressMouseButton == MouseButton.Left && Bounds.WithX(0).WithY(0).Contains(e.GetPosition(this)))
        {
            Group.ToggleExpanded(Pane);
            e.Handled = true;
        }

        _pressed = false;
    }

    /// <inheritdoc/>
    protected override void OnPointerCaptureLost(PointerCaptureLostEventArgs e)
    {
        base.OnPointerCaptureLost(e);
        _pressed = false;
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
