using System.Windows.Input;
using Avalonia.Controls;

namespace Klive.Layout.Views;

/// <summary>
/// The context menus for hiding panes and bringing them back (rule P5). A pane's menu starts with
/// "Hide" for that pane; every menu lists all the built-in panes, grouped by where they start,
/// each checked while it is shown. The items are built each time the menu opens, so they show the
/// state of the moment.
/// </summary>
public static class PaneMenus
{
    /// <summary>Gives <paramref name="target"/> the menu, for <paramref name="pane"/> when it is a pane's.</summary>
    public static void Attach(Control target, PaneArrangement arrangement, Pane? pane = null)
    {
        ArgumentNullException.ThrowIfNull(target);
        var menu = new ContextMenu();
        menu.Opening += (_, _) => menu.ItemsSource = Build(arrangement, pane);
        // Built now too, so the menu is never empty, even before it first opens.
        menu.ItemsSource = Build(arrangement, pane);
        target.ContextMenu = menu;
    }

    /// <summary>The menu's items now: "Hide" for <paramref name="pane"/> if given, then every built-in pane.</summary>
    public static IReadOnlyList<Control> Build(PaneArrangement arrangement, Pane? pane = null)
    {
        ArgumentNullException.ThrowIfNull(arrangement);
        var items = new List<Control>();
        if (pane is not null && !arrangement.IsHidden(pane))
        {
            items.Add(new MenuItem { Header = $"Hide {pane.Name}", Command = new ActionCommand(() => arrangement.Hide(pane)) });
            items.Add(new Separator());
        }

        string? home = null;
        foreach (var each in arrangement.All)
        {
            var eachHome = arrangement.HomeNameOf(each);
            if (home is not null && eachHome != home)
            {
                items.Add(new Separator());
            }

            home = eachHome;
            items.Add(new MenuItem
            {
                Header = each.Name,
                ToggleType = MenuItemToggleType.CheckBox,
                IsChecked = !arrangement.IsHidden(each),
                Command = new ActionCommand(() => arrangement.Toggle(each)),
            });
        }

        return items;
    }

    private sealed class ActionCommand(Action run) : ICommand
    {
        public event EventHandler? CanExecuteChanged { add { } remove { } }

        public bool CanExecute(object? parameter) => true;

        public void Execute(object? parameter) => run();
    }
}
