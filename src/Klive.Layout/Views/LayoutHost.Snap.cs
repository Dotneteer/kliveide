using System.Diagnostics;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Media;
using Avalonia.Threading;

namespace Klive.Layout.Views;

/// <summary>
/// How the host shows that a splitter drag snaps a part closed on purpose (rule L6a), on top of
/// the model, which snaps at once:
/// <list type="bullet">
/// <item>Below the minimum the cursor points one way: towards closing while the part is shown,
/// towards opening while it is hidden.</item>
/// <item>Between the minimum and half of it, where the part stays at the minimum, the part's
/// content fades as it nears the point where it closes.</item>
/// <item>When the part snaps closed or open, it slides there over <see cref="SnapDuration"/>
/// instead of jumping.</item>
/// <item>The selected activity's marker fades and slides with the primary side bar.</item>
/// </list>
/// </summary>
public sealed partial class LayoutHost
{
    /// <summary>How long a snapped part slides closed or open; zero snaps at once.</summary>
    public static readonly StyledProperty<TimeSpan> SnapDurationProperty =
        AvaloniaProperty.Register<LayoutHost, TimeSpan>(nameof(SnapDuration), TimeSpan.FromMilliseconds(140));

    /// <summary>The content's opacity at the point where the part closes.</summary>
    internal const double ClosingOpacity = 0.4;

    private static readonly Stopwatch _stopwatch = Stopwatch.StartNew();
    private readonly Dictionary<LayoutPart, (double From, TimeSpan Start)> _slides = [];
    private readonly HashSet<Control> _clipped = [];
    private DispatcherTimer? _slideTimer;
    private LayoutPart? _draggedPart;
    private double _requestedSize;

    /// <summary>How long a snapped part slides closed or open; zero snaps at once.</summary>
    public TimeSpan SnapDuration
    {
        get => GetValue(SnapDurationProperty);
        set => SetValue(SnapDurationProperty, value);
    }

    /// <summary>The time the slides are measured in; the tests set their own.</summary>
    internal Func<TimeSpan> Clock { get; set; } = () => _stopwatch.Elapsed;

    /// <summary>Whether <paramref name="part"/> is sliding closed or open.</summary>
    internal bool IsSliding(LayoutPart part) => _slides.ContainsKey(part);

    /// <summary>The size <paramref name="part"/> is drawn at now: its shown size, or where its slide is.</summary>
    internal double DisplayedSizeOf(LayoutPart part)
    {
        var target = ShownSizeOf(part);
        if (!_slides.TryGetValue(part, out var slide))
        {
            return target;
        }

        var duration = SnapDuration.TotalMilliseconds;
        var progress = duration <= 0 ? 1 : Math.Clamp((Clock() - slide.Start).TotalMilliseconds / duration, 0, 1);
        // Eases out: fast at first, settling at the end.
        var eased = 1 - Math.Pow(1 - progress, 3);
        return slide.From + ((target - slide.From) * eased);
    }

    /// <summary>A splitter drag: asks the model for the size (L6) and shows what it means (L6a).</summary>
    internal void DragTo(LayoutPart part, double size)
    {
        size = Math.Max(0, size);
        var wasVisible = Layout.IsVisible(part);
        var from = DisplayedSizeOf(part);
        _draggedPart = part;
        _requestedSize = size;
        Layout.Drag(part, size);
        if (Layout.IsVisible(part) != wasVisible && SnapDuration > TimeSpan.Zero)
        {
            StartSlide(part, from);
        }

        _splitters[part].CursorType = CursorFor(part, size);
        Sync();
    }

    /// <summary>A splitter drag ended: the fade and the one-way cursor go.</summary>
    private void EndSplitterDrag()
    {
        _draggedPart = null;
        // Sync gives the splitter its two-way cursor again.
        Sync();
    }

    /// <summary>Moves the slides on; the finished ones end.</summary>
    internal void TickSlides()
    {
        var now = Clock();
        foreach (var (part, slide) in _slides.ToList())
        {
            if (now - slide.Start >= SnapDuration)
            {
                _slides.Remove(part);
            }
        }

        if (_slides.Count == 0)
        {
            _slideTimer?.Stop();
            // A part that slid closed is no longer placed, so its clip is taken off here.
            foreach (var content in _clipped)
            {
                content.Clip = null;
            }

            _clipped.Clear();
        }

        Sync();
    }

    private void StartSlide(LayoutPart part, double from)
    {
        _slides[part] = (from, Clock());
        _slideTimer ??= new DispatcherTimer(TimeSpan.FromMilliseconds(15), DispatcherPriority.Render, (_, _) => TickSlides());
        _slideTimer.Start();
    }

    private StandardCursorType CursorFor(LayoutPart part, double size)
    {
        if (size >= Layout.MinimumOf(part))
        {
            return TwoWayCursor(part);
        }

        // The way that closes the part, or, while it is hidden, the way that opens it.
        var towardsPositive = GrowsTowardsPositive(part) != Layout.IsVisible(part);
        return part == LayoutPart.Panel
            ? towardsPositive ? StandardCursorType.BottomSide : StandardCursorType.TopSide
            : towardsPositive ? StandardCursorType.RightSide : StandardCursorType.LeftSide;
    }

    private static StandardCursorType TwoWayCursor(LayoutPart part) =>
        part == LayoutPart.Panel ? StandardCursorType.SizeNorthSouth : StandardCursorType.SizeWestEast;

    /// <summary>The content's opacity: fading through the dead zone, faded while sliding closed.</summary>
    internal double OpacityOf(LayoutPart part)
    {
        var minimum = Layout.MinimumOf(part);
        if (_draggedPart == part && _requestedSize < minimum)
        {
            var nearness = Math.Clamp((_requestedSize - (minimum / 2)) / (minimum / 2), 0, 1);
            return ClosingOpacity + ((1 - ClosingOpacity) * nearness);
        }

        return _slides.ContainsKey(part) && !Layout.IsVisible(part) ? ClosingOpacity : 1;
    }

    /// <summary>
    /// How strongly the activity bar draws the selected activity's marker: as the primary side
    /// bar's content fades, and in step with its slide; <see langword="null"/> when it is simply
    /// shown or hidden.
    /// </summary>
    internal double? MarkerFade()
    {
        const LayoutPart part = LayoutPart.PrimarySideBar;
        var fade = Math.Clamp(DisplayedSizeOf(part) / Layout.MinimumOf(part), 0, 1) * OpacityOf(part);
        return IsSliding(part) || (_draggedPart == part && fade < 1) ? fade : null;
    }

    /// <summary>The columns as drawn: the model's, with a sliding side bar at its slide's width.</summary>
    private List<LayoutColumn> DisplayedColumns()
    {
        var columns = Layout.Columns.ToList();
        foreach (var part in new[] { LayoutPart.PrimarySideBar, LayoutPart.SecondarySideBar })
        {
            if (!_slides.ContainsKey(part))
            {
                continue;
            }

            var kind = part == LayoutPart.PrimarySideBar ? ColumnKind.PrimarySideBar : ColumnKind.SecondarySideBar;
            var shown = DisplayedSizeOf(part);
            var delta = shown - ShownSizeOf(part);
            var index = columns.FindIndex(c => c.Kind == kind);
            if (index >= 0)
            {
                columns[index] = columns[index] with { Width = shown };
            }
            else
            {
                // A side bar sits next to the middle column, on its side.
                var middleIndex = columns.FindIndex(c => c.Kind == ColumnKind.Middle);
                var side = part == LayoutPart.PrimarySideBar ? Layout.PrimarySide : Layout.SecondarySide;
                columns.Insert(side == Side.Left ? middleIndex : middleIndex + 1, new LayoutColumn(kind, shown));
            }

            var middle = columns.FindIndex(c => c.Kind == ColumnKind.Middle);
            columns[middle] = columns[middle] with { Width = Math.Max(0, columns[middle].Width - delta) };
        }

        return columns;
    }

    /// <summary>The rows as drawn: the model's, with a sliding panel at its slide's height.</summary>
    private List<LayoutRow> DisplayedRows()
    {
        var rows = Layout.Rows.ToList();
        if (!_slides.ContainsKey(LayoutPart.Panel))
        {
            return rows;
        }

        var shown = DisplayedSizeOf(LayoutPart.Panel);
        var delta = shown - ShownSizeOf(LayoutPart.Panel);
        var index = rows.FindIndex(r => r.Kind == RowKind.Panel);
        if (index >= 0)
        {
            rows[index] = rows[index] with { Height = shown };
        }
        else
        {
            rows.Insert(Layout.PanelPosition == PanelPosition.Above ? 0 : rows.Count, new LayoutRow(RowKind.Panel, shown));
        }

        var main = rows.FindIndex(r => r.Kind == RowKind.MainContent);
        if (main >= 0)
        {
            rows[main] = rows[main] with { Height = Math.Max(0, rows[main].Height - delta) };
        }

        return rows;
    }

    /// <summary>
    /// Where a part's content goes: its place, or while it slides, its size at the minimum against
    /// the middle column, clipped to the place, so it slides under the edge instead of squeezing.
    /// </summary>
    private (Control Control, Rect Rect) Placed(LayoutPart part, Control content, Rect place)
    {
        var sliding = _slides.ContainsKey(part);
        if (!sliding)
        {
            if (_clipped.Remove(content))
            {
                content.Clip = null;
            }

            return (content, place);
        }

        var full = Math.Max(Layout.MinimumOf(part), part == LayoutPart.Panel ? place.Height : place.Width);
        Rect rect;
        Rect clip;
        if (part == LayoutPart.Panel)
        {
            var below = Layout.PanelPosition == PanelPosition.Below;
            rect = new Rect(place.X, below ? place.Y : place.Bottom - full, place.Width, full);
            clip = new Rect(0, below ? 0 : full - place.Height, place.Width, place.Height);
        }
        else
        {
            var side = part == LayoutPart.PrimarySideBar ? Layout.PrimarySide : Layout.SecondarySide;
            var left = side == Side.Left;
            rect = new Rect(left ? place.Right - full : place.X, place.Y, full, place.Height);
            clip = new Rect(left ? full - place.Width : 0, 0, place.Width, place.Height);
        }

        content.Clip = new RectangleGeometry(clip);
        _clipped.Add(content);
        return (content, rect);
    }
}
