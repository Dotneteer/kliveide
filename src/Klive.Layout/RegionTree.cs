namespace Klive.Layout;

/// <summary>Where a split puts the new region, next to the region split (rule C1).</summary>
public enum SplitSide
{
    /// <summary>To the left.</summary>
    Left,

    /// <summary>To the right.</summary>
    Right,

    /// <summary>Above.</summary>
    Up,

    /// <summary>Below.</summary>
    Down,
}

/// <summary>
/// A node of the main content area's tree of regions (rule C1): a <see cref="Region"/>, or a
/// <see cref="RegionSplit"/> of nodes side by side or above each other.
/// </summary>
public abstract class RegionNode
{
    private protected RegionNode()
    {
    }

    /// <summary>The split the node is in; <see langword="null"/> for the tree's root.</summary>
    public RegionSplit? Parent { get; internal set; }

    /// <summary>The node's share of its split's size.</summary>
    public double Weight { get; internal set; } = 1;

    /// <summary>
    /// How many regions a straight line across the node crosses at most: a vertical line when
    /// <paramref name="vertical"/>, a horizontal one otherwise. <paramref name="extra"/>, if
    /// given, counts as split into two along <paramref name="extraVertical"/>, so a split can be
    /// tried before it is made. <paramref name="gone"/>, if given, counts as taken out, as a
    /// region that empties when its last document moves away (C7). The count holds wherever the
    /// splitters are.
    /// </summary>
    internal abstract int Crossed(bool vertical, Region? extra, bool extraVertical, Region? gone = null);
}

/// <summary>Nodes side by side (a row) or above each other (a column), each with its share.</summary>
public sealed class RegionSplit : RegionNode
{
    private readonly List<RegionNode> _children = [];

    internal RegionSplit(bool isRow) => IsRow = isRow;

    /// <summary>Whether the children are side by side; otherwise above each other.</summary>
    public bool IsRow { get; }

    /// <summary>The children, left to right or top to bottom.</summary>
    public IReadOnlyList<RegionNode> Children => _children;

    /// <summary>The split's size along its direction at the last arrangement, in pixels.</summary>
    internal double LastSize { get; set; }

    internal void Insert(int index, RegionNode node)
    {
        node.Parent = this;
        _children.Insert(index, node);
    }

    internal void RemoveAt(int index) => _children.RemoveAt(index);

    internal int IndexOf(RegionNode node) => _children.IndexOf(node);

    internal override int Crossed(bool vertical, Region? extra, bool extraVertical, Region? gone = null)
    {
        var counts = _children.Select(c => c.Crossed(vertical, extra, extraVertical, gone));
        // A vertical line crosses every child of a column, and one child of a row.
        return vertical == !IsRow ? counts.Sum() : counts.Max();
    }
}

/// <summary>Where a region goes, in whole pixels.</summary>
public sealed record RegionSlot(Region Region, double Left, double Top, double Width, double Height);

/// <summary>
/// The edge between the child at <paramref name="Index"/> of <paramref name="Split"/> and the next
/// one, where a splitter goes: vertical in a row, horizontal in a column.
/// </summary>
public sealed record RegionEdge(RegionSplit Split, int Index, double Left, double Top, double Length)
{
    /// <summary>Whether the edge lies horizontally, between regions above and below it.</summary>
    public bool IsHorizontal => !Split.IsRow;
}
