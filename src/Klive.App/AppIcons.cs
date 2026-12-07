using Klive.Layout.Views;
using Klive.Shell.Icons;
using Klive.Theming.Icons;

namespace Klive.App;

/// <summary>
/// Gives the layout's views the icon set (icons plan, I8): they draw every icon as a
/// <see cref="KliveIcon"/>, and their own marks take their <see cref="IconIds"/>.
/// </summary>
internal static class AppIcons
{
    /// <summary>Sets <see cref="LayoutIcons"/>; called once at start, before any view is made.</summary>
    public static void Install()
    {
        LayoutIcons.Factory = id => new KliveIcon { Icon = id };
        LayoutIcons.Close = IconIds.Close;
        LayoutIcons.Unsaved = IconIds.Unsaved;
        LayoutIcons.Expanded = IconIds.PaneExpanded;
        LayoutIcons.Collapsed = IconIds.PaneCollapsed;
        LayoutIcons.DocumentList = IconIds.DocumentList;
    }
}
