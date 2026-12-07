namespace Klive.Layout;

/// <summary>Where a dragged document tab is dropped (rule M4).</summary>
/// <param name="Region">The region dropped on.</param>
public abstract record DocumentDrop(Region Region);

/// <summary>
/// Onto <paramref name="Region"/>'s tab row, before the tab at <paramref name="Index"/> (or at the
/// end): reorders the tabs of its own region, moves the document into another.
/// </summary>
public sealed record DropOnTabRow(Region Region, int Index) : DocumentDrop(Region);

/// <summary>Onto the middle of another region: moves the document there, at the end of its tabs.</summary>
public sealed record DropOnRegion(Region Region) : DocumentDrop(Region);

/// <summary>Onto an edge of a region: a new region on <paramref name="Side"/> of it (C1).</summary>
public sealed record DropOnEdge(Region Region, SplitSide Side) : DocumentDrop(Region);
