using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Primitives;
using Avalonia.Interactivity;
using Avalonia.Layout;

namespace Klive.Layout.Views;

/// <summary>
/// The scrolling part of a tab row (rule C4), a region's or the panel's: its tabs scroll sideways
/// when they do not fit, with the mouse wheel or a thin <see cref="ScrollBar"/> over the tabs'
/// bottom (the <c>tabScrollBar</c> class), there only while they do not fit and shown by the app's
/// style while the mouse is over the row. A tab asked for with <see cref="Reveal"/> is scrolled
/// just enough to show it whole, and a drag held near either end scrolls the tabs
/// (<see cref="StepTowards"/>).
/// </summary>
public sealed class TabStrip : Panel
{
    /// <summary>How far one step of the mouse wheel scrolls the tabs, in pixels: Avalonia's own step.</summary>
    public const double WheelStep = 50;

    /// <summary>
    /// How far the tabs scroll at each <see cref="AutoScrollInterval"/> while a drag is held near
    /// one of the strip's ends, in pixels.
    /// </summary>
    public const double AutoScrollStep = 8;

    /// <summary>How often the tabs scroll while a drag is held near one of the strip's ends.</summary>
    public static readonly TimeSpan AutoScrollInterval = TimeSpan.FromMilliseconds(20);

    private Control? _reveal;

    /// <summary>A strip that scrolls <paramref name="tabs"/>.</summary>
    public TabStrip(Control tabs)
    {
        ArgumentNullException.ThrowIfNull(tabs);
        Scroller = new ScrollViewer
        {
            Content = tabs,
            HorizontalScrollBarVisibility = ScrollBarVisibility.Hidden,
            VerticalScrollBarVisibility = ScrollBarVisibility.Disabled,
        };
        // Only the thumb takes the mouse, so a click on a tab's bottom still reaches the tab.
        ScrollBar = new ScrollBar
        {
            Orientation = Orientation.Horizontal,
            Visibility = ScrollBarVisibility.Auto,
            AllowAutoHide = false,
            VerticalAlignment = VerticalAlignment.Bottom,
            Classes = { "tabScrollBar" },
        };
        Scroller.ScrollChanged += (_, _) => UpdateBar();
        Scroller.PropertyChanged += (_, e) =>
        {
            if (e.Property == ScrollViewer.ExtentProperty || e.Property == ScrollViewer.ViewportProperty)
            {
                UpdateBar();
            }
        };
        ScrollBar.ValueChanged += (_, e) =>
        {
            if (e.NewValue != Scroller.Offset.X)
            {
                Scroller.Offset = Scroller.Offset.WithX(e.NewValue);
            }
        };
        // The mouse wheel scrolls the tabs sideways, whichever way it turns.
        Scroller.AddHandler(PointerWheelChangedEvent, (_, e) => e.Handled = ScrollByWheel(e.Delta), RoutingStrategies.Tunnel);
        // After a layout pass the tabs have their places: the asked-for one can be shown whole.
        Scroller.LayoutUpdated += (_, _) => RevealNow();
        Children.Add(Scroller);
        Children.Add(ScrollBar);
    }

    /// <summary>The scroller of the tabs.</summary>
    public ScrollViewer Scroller { get; }

    /// <summary>The thin scroll bar: visible only while the tabs do not fit.</summary>
    public ScrollBar ScrollBar { get; }

    /// <summary>
    /// Asks for <paramref name="tab"/> to be shown whole after the next layout pass, scrolling the
    /// least it takes: a tab cut at the left comes to the left end, one cut at the right to the
    /// right end.
    /// </summary>
    public void Reveal(Control tab)
    {
        _reveal = tab;
        Scroller.InvalidateArrange();
    }

    /// <summary>
    /// One step of a drag held at <paramref name="x"/> (in this strip's coordinates): within the
    /// strip's height of either end, the tabs scroll <see cref="AutoScrollStep"/> that way.
    /// </summary>
    /// <returns>Whether they scrolled.</returns>
    public bool StepTowards(double x)
    {
        var step = x < Bounds.Height ? -AutoScrollStep : x > Bounds.Width - Bounds.Height ? AutoScrollStep : 0;
        var offset = Math.Clamp(Scroller.Offset.X + step, 0, Farthest);
        if (offset == Scroller.Offset.X)
        {
            return false;
        }

        Scroller.Offset = Scroller.Offset.WithX(offset);
        // The tabs move now, so what is placed by them is placed right.
        Scroller.UpdateLayout();
        return true;
    }

    private double Farthest => Math.Max(0, Scroller.Extent.Width - Scroller.Viewport.Width);

    private void UpdateBar()
    {
        ScrollBar.Maximum = Farthest;
        ScrollBar.ViewportSize = Scroller.Viewport.Width;
        ScrollBar.Value = Scroller.Offset.X;
    }

    // The larger of the wheel's two directions scrolls, so a plain wheel and a trackpad both work.
    private bool ScrollByWheel(Vector delta)
    {
        var step = Math.Abs(delta.X) > Math.Abs(delta.Y) ? delta.X : delta.Y;
        if (step == 0 || Farthest == 0)
        {
            return false;
        }

        Scroller.Offset = Scroller.Offset.WithX(Math.Clamp(Scroller.Offset.X - (step * WheelStep), 0, Farthest));
        return true;
    }

    private void RevealNow()
    {
        var viewport = Scroller.Viewport.Width;
        if (_reveal is not { } tab || viewport <= 0)
        {
            return;
        }

        _reveal = null;
        if (tab.TranslatePoint(default, Scroller.Content as Visual ?? Scroller) is not { } at)
        {
            return;
        }

        var offset = Scroller.Offset.X;
        if (at.X < offset)
        {
            offset = at.X;
        }
        else if (at.X + tab.Bounds.Width > offset + viewport)
        {
            // A tab wider than the row shows its start.
            offset = Math.Min(at.X, at.X + tab.Bounds.Width - viewport);
        }

        if (offset != Scroller.Offset.X)
        {
            Scroller.Offset = Scroller.Offset.WithX(offset);
        }
    }
}
