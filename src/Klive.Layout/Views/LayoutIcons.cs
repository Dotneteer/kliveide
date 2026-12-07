using Avalonia.Controls;

namespace Klive.Layout.Views;

/// <summary>
/// How the layout's views show icons (icons plan, I8): the activities', documents' and commands'
/// icons, and the views' own marks (a tab's close button and unsaved mark, a pane's chevron, the
/// open-documents button). <c>Klive.Layout</c> knows no icon set: by default an icon is its id as
/// text. The app sets <see cref="Factory"/> and the marks' ids once at start, before it makes a
/// view, to draw them from its icon set. Every icon a view makes has the <c>icon</c> class.
/// </summary>
public static class LayoutIcons
{
    /// <summary>Makes the control that shows the icon of an id; by default a text block.</summary>
    public static Func<string, Control> Factory { get; set; } = id => new TextBlock { Text = id };

    /// <summary>The id of a tab's close button.</summary>
    public static string Close { get; set; } = "×";

    /// <summary>The id of a tab's unsaved mark.</summary>
    public static string Unsaved { get; set; } = "●";

    /// <summary>The id of an expanded pane's chevron.</summary>
    public static string Expanded { get; set; } = "▾";

    /// <summary>The id of a collapsed pane's chevron.</summary>
    public static string Collapsed { get; set; } = "▸";

    /// <summary>The id of the tab row's open-documents button.</summary>
    public static string DocumentList { get; set; } = "⌄";

    /// <summary>The icon of <paramref name="id"/>, with the <c>icon</c> class.</summary>
    internal static Control Create(string id)
    {
        var icon = Factory(id);
        icon.Classes.Add("icon");
        return icon;
    }
}
