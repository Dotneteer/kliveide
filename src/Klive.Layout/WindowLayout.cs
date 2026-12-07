namespace Klive.Layout;

/// <summary>
/// The layout of the main window between the toolbar and the status bar (rules L1-L9): the activity
/// bar, the two side bars, and the middle column with the main content area and the panel. It holds
/// the sizes, what is shown, the sides and the panel's state, and keeps the rules when any of them
/// changes. Views draw it and report splitter drags and window sizes back; it knows nothing about
/// Avalonia.
/// </summary>
public sealed class WindowLayout
{
    /// <summary>A side bar's starting width, as a share of the layout's width: the current Klive IDE's.</summary>
    public const double DefaultSideBarShare = 0.25;

    /// <summary>The panel's starting height, as a share of the layout's height: the current Klive IDE's.</summary>
    public const double DefaultPanelShare = 0.33;

    private readonly Part _primary;
    private readonly Part _secondary;
    private readonly Part _panel;
    private double _activityBarWidth;
    private Side _primarySide = Side.Left;
    private PanelPosition _panelPosition = PanelPosition.Below;

    /// <summary>
    /// Creates the default layout for a space of <paramref name="width"/> × <paramref name="height"/>:
    /// the primary side bar and the panel shown, the secondary side bar hidden, each at its share of
    /// the space.
    /// </summary>
    /// <param name="width">The width between the window's edges.</param>
    /// <param name="height">The height between the toolbar and the status bar.</param>
    /// <param name="activityBarWidth">The activity bar's width, which does not change with dragging.</param>
    /// <param name="minimums">The minimum sizes; L5's by default.</param>
    public WindowLayout(double width, double height, double activityBarWidth, LayoutMinimums? minimums = null)
    {
        Minimums = minimums ?? LayoutMinimums.Default;
        ArgumentOutOfRangeException.ThrowIfNegative(activityBarWidth);
        _activityBarWidth = activityBarWidth;
        // Whole pixels, so the edges stay sharp.
        _primary = new(Math.Round(width * DefaultSideBarShare), visible: true);
        _secondary = new(Math.Round(width * DefaultSideBarShare), visible: false);
        _panel = new(Math.Round(height * DefaultPanelShare), visible: true);
        Resize(width, height);
    }

    /// <summary>Raised after anything in the layout changed.</summary>
    public event EventHandler? Changed;

    /// <summary>The minimum sizes the layout keeps.</summary>
    public LayoutMinimums Minimums { get; }

    /// <summary>The width of the whole layout.</summary>
    public double Width { get; private set; }

    /// <summary>The height of the whole layout.</summary>
    public double Height { get; private set; }

    /// <summary>The activity bar's width. Setting it (for example on zooming) keeps the rules.</summary>
    public double ActivityBarWidth
    {
        get => _activityBarWidth;
        set
        {
            ArgumentOutOfRangeException.ThrowIfNegative(value);
            _activityBarWidth = value;
            Update();
        }
    }

    /// <summary>
    /// The side of the primary side bar. The activity bar is always on the same side, the secondary
    /// side bar on the other (rule L3).
    /// </summary>
    public Side PrimarySide
    {
        get => _primarySide;
        set
        {
            _primarySide = value;
            Update();
        }
    }

    /// <summary>The side of the secondary side bar: always opposite the primary one.</summary>
    public Side SecondarySide => _primarySide == Side.Left ? Side.Right : Side.Left;

    /// <summary>The side of the activity bar: always next to the primary side bar.</summary>
    public Side ActivityBarSide => _primarySide;

    /// <summary>Whether the panel is below or above the main content area (rule L9).</summary>
    public PanelPosition PanelPosition
    {
        get => _panelPosition;
        set
        {
            _panelPosition = value;
            Update();
        }
    }

    /// <summary>Whether the panel fills the middle column (rule L9).</summary>
    public bool IsPanelMaximized { get; private set; }

    /// <summary>The main content area's width, which is also the panel's.</summary>
    public double MainContentWidth =>
        Math.Max(0, Width - _activityBarWidth - ShownWidth(_primary) - ShownWidth(_secondary));

    /// <summary>The main content area's height: nothing while the panel is maximized.</summary>
    public double MainContentHeight => Math.Max(0, Height - PanelHeight);

    /// <summary>The height the panel is shown at: zero when hidden, everything when maximized.</summary>
    public double PanelHeight =>
        !_panel.Visible ? 0 : IsPanelMaximized ? Height : Math.Min(_panel.Size, Height);

    /// <summary>The shown columns from left to right, with their widths.</summary>
    public IReadOnlyList<LayoutColumn> Columns
    {
        get
        {
            var columns = new List<LayoutColumn> { new(ColumnKind.ActivityBar, _activityBarWidth) };
            if (_primary.Visible)
            {
                columns.Add(new(ColumnKind.PrimarySideBar, _primary.Size));
            }

            columns.Add(new(ColumnKind.Middle, MainContentWidth));
            if (_secondary.Visible)
            {
                columns.Add(new(ColumnKind.SecondarySideBar, _secondary.Size));
            }

            if (_primarySide == Side.Right)
            {
                columns.Reverse();
            }

            return columns;
        }
    }

    /// <summary>The shown rows of the middle column from top to bottom, with their heights.</summary>
    public IReadOnlyList<LayoutRow> Rows
    {
        get
        {
            var rows = new List<LayoutRow>();
            if (!IsPanelMaximized || !_panel.Visible)
            {
                rows.Add(new(RowKind.MainContent, MainContentHeight));
            }

            if (_panel.Visible)
            {
                rows.Add(new(RowKind.Panel, PanelHeight));
            }

            if (_panelPosition == PanelPosition.Above)
            {
                rows.Reverse();
            }

            return rows;
        }
    }

    /// <summary>Whether <paramref name="part"/> is shown.</summary>
    public bool IsVisible(LayoutPart part) => PartOf(part).Visible;

    /// <summary>
    /// The size of <paramref name="part"/> (a side bar's width, the panel's height), kept while it
    /// is hidden so that showing it brings it back at the same size.
    /// </summary>
    public double SizeOf(LayoutPart part) => PartOf(part).Size;

    /// <summary>The smallest size <paramref name="part"/> can have while shown (rule L5).</summary>
    public double MinimumOf(LayoutPart part) =>
        part == LayoutPart.Panel ? Minimums.PanelHeight : Minimums.SideBarWidth;

    /// <summary>
    /// The largest size <paramref name="part"/> can have: the main content area keeps its minimum,
    /// and the other parts keep their size.
    /// </summary>
    public double MaximumOf(LayoutPart part)
    {
        var maximum = part switch
        {
            LayoutPart.PrimarySideBar => Width - _activityBarWidth - ShownWidth(_secondary) - Minimums.MainContentWidth,
            LayoutPart.SecondarySideBar => Width - _activityBarWidth - ShownWidth(_primary) - Minimums.MainContentWidth,
            _ => Height - Minimums.MainContentHeight,
        };
        return Math.Max(MinimumOf(part), maximum);
    }

    /// <summary>Shows or hides <paramref name="part"/> (rule L8). Showing the panel keeps it maximized if it was.</summary>
    public void SetVisible(LayoutPart part, bool visible)
    {
        PartOf(part).Visible = visible;
        Update();
    }

    /// <summary>Shows <paramref name="part"/> if it is hidden, and hides it if it is shown (rule L8).</summary>
    public void Toggle(LayoutPart part) => SetVisible(part, !IsVisible(part));

    /// <summary>
    /// Moves the splitter of <paramref name="part"/> so that it would be <paramref name="size"/> big
    /// (rule L6). Below half of its minimum the part hides; up to its minimum it stops at the
    /// minimum, so dragging back out of a hidden part opens it at the minimum. It never grows past
    /// <see cref="MaximumOf"/>. Dragging the panel's splitter ends its maximized state.
    /// </summary>
    public void Drag(LayoutPart part, double size)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(size);
        var state = PartOf(part);
        if (part == LayoutPart.Panel)
        {
            IsPanelMaximized = false;
        }

        var minimum = MinimumOf(part);
        if (size < minimum / 2)
        {
            state.Visible = false;
        }
        else
        {
            state.Visible = true;
            state.Size = Math.Clamp(size, minimum, MaximumOf(part));
        }

        Update();
    }

    /// <summary>
    /// Gives the layout a new size (rule L7). On shrinking, the main content area gives up space
    /// first; past its minimum, the side bars and the panel shrink in proportion to what they have
    /// above their own minimum. On growing, the main content area takes the extra space.
    /// </summary>
    public void Resize(double width, double height)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(width);
        ArgumentOutOfRangeException.ThrowIfNegative(height);
        Width = width;
        Height = height;
        Update();
    }

    /// <summary>Makes the panel fill the middle column, showing it if needed (rule L9).</summary>
    public void MaximizePanel()
    {
        _panel.Visible = true;
        IsPanelMaximized = true;
        Update();
    }

    /// <summary>Brings a maximized panel back to its previous height (rule L9).</summary>
    public void RestorePanel()
    {
        IsPanelMaximized = false;
        Update();
    }

    /// <summary>Maximizes the panel, or restores it when it is maximized and shown.</summary>
    public void TogglePanelMaximized()
    {
        if (IsPanelMaximized && _panel.Visible)
        {
            RestorePanel();
        }
        else
        {
            MaximizePanel();
        }
    }

    /// <summary>The side bars and the panel as the settings save them (S1).</summary>
    public SavedLayoutParts Save() => new()
    {
        PrimarySideBar = Save(_primary),
        SecondarySideBar = Save(_secondary),
        Panel = Save(_panel),
        PanelPosition = _panelPosition,
        PrimarySide = _primarySide,
        IsPanelMaximized = IsPanelMaximized,
    };

    /// <summary>
    /// Brings back saved sizes and visibility (S1). Each size is kept at least its minimum; the
    /// next <see cref="Resize"/> fits them into the window as rule L7 says, so a layout saved in a
    /// larger window is not cut down to the size the model starts with.
    /// </summary>
    public void Restore(SavedLayoutParts saved)
    {
        ArgumentNullException.ThrowIfNull(saved);
        Restore(_primary, saved.PrimarySideBar, Minimums.SideBarWidth);
        Restore(_secondary, saved.SecondarySideBar, Minimums.SideBarWidth);
        Restore(_panel, saved.Panel, Minimums.PanelHeight);
        _panelPosition = Enum.IsDefined(saved.PanelPosition) ? saved.PanelPosition : PanelPosition.Below;
        _primarySide = Enum.IsDefined(saved.PrimarySide) ? saved.PrimarySide : Side.Left;
        IsPanelMaximized = saved.IsPanelMaximized && _panel.Visible;
        Changed?.Invoke(this, EventArgs.Empty);
    }

    private static SavedPart Save(Part part) => new() { Size = part.Size, IsVisible = part.Visible };

    private static void Restore(Part part, SavedPart saved, double minimum)
    {
        if (double.IsFinite(saved.Size))
        {
            part.Size = Math.Round(Math.Max(minimum, saved.Size));
        }

        part.Visible = saved.IsVisible;
    }

    private Part PartOf(LayoutPart part) => part switch
    {
        LayoutPart.PrimarySideBar => _primary,
        LayoutPart.SecondarySideBar => _secondary,
        LayoutPart.Panel => _panel,
        _ => throw new ArgumentOutOfRangeException(nameof(part)),
    };

    private static double ShownWidth(Part sideBar) => sideBar.Visible ? sideBar.Size : 0;

    /// <summary>Keeps rule L7 after a change, then tells the views.</summary>
    private void Update()
    {
        Part[] sideBars = [.. new[] { _primary, _secondary }.Where(s => s.Visible)];
        var widthNeeded = _activityBarWidth + sideBars.Sum(s => s.Size) + Minimums.MainContentWidth;
        Shrink(sideBars, widthNeeded - Width, Minimums.SideBarWidth);
        if (_panel.Visible)
        {
            // A maximized panel is shrunk too, so that restoring it fits.
            Shrink([_panel], _panel.Size + Minimums.MainContentHeight - Height, Minimums.PanelHeight);
        }

        Changed?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>
    /// Takes <paramref name="deficit"/> from <paramref name="parts"/>, each in proportion to what it
    /// has above <paramref name="minimum"/>, and none below it. Every part but the last gives whole
    /// pixels; the last gives the rest, so the parts stay whole when the space is.
    /// </summary>
    private static void Shrink(Part[] parts, double deficit, double minimum)
    {
        var spare = parts.Sum(p => Math.Max(0, p.Size - minimum));
        if (deficit <= 0 || spare <= 0)
        {
            return;
        }

        var toTake = Math.Min(deficit, spare);
        var taken = 0.0;
        for (var i = 0; i < parts.Length; i++)
        {
            var above = Math.Max(0, parts[i].Size - minimum);
            var take = i == parts.Length - 1 ? toTake - taken : Math.Round(above * toTake / spare);
            take = Math.Clamp(take, 0, above);
            parts[i].Size -= take;
            taken += take;
        }
    }

    private sealed class Part(double size, bool visible)
    {
        public double Size { get; set; } = size;

        public bool Visible { get; set; } = visible;
    }
}
