using Avalonia;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.VisualTree;

namespace Klive.Layout.Views;

/// <summary>
/// Makes a control a place to start dragging a pane or an activity icon from (M4, P2): the
/// <see cref="LayoutHost"/> the control is in runs the drag. A press that does not move past the
/// threshold stays a click.
/// </summary>
internal static class PaneDrag
{
    /// <summary>
    /// Lets <paramref name="source"/> drag what <paramref name="item"/> gives when pressed: a
    /// <see cref="Pane"/>, an <see cref="Activity"/>, or <see langword="null"/> for nothing.
    /// </summary>
    public static void Attach(Control source, Func<object?> item)
    {
        // A button handles the press and its own capture, so listen to handled events too; the
        // release is marked handled in the tunnel phase when a drag ended, so it is no click.
        source.AddHandler(InputElement.PointerPressedEvent, (_, e) =>
        {
            if (!e.GetCurrentPoint(source).Properties.IsLeftButtonPressed
                || source.FindAncestorOfType<LayoutHost>() is not { } host
                || item() is not { } dragged
                || PressedOnAnotherButton(source, e.Source))
            {
                return;
            }

            host.Press(dragged, e.GetPosition(host));
            if (source is not Button)
            {
                e.Pointer.Capture(source);
            }
        }, RoutingStrategies.Tunnel, handledEventsToo: true);
        source.AddHandler(InputElement.PointerMovedEvent, (_, e) =>
        {
            if (source.FindAncestorOfType<LayoutHost>() is { } host)
            {
                host.Move(e.GetPosition(host));
            }
        }, handledEventsToo: true);
        source.AddHandler(InputElement.PointerReleasedEvent, (_, e) =>
        {
            if (source.FindAncestorOfType<LayoutHost>() is { } host)
            {
                e.Handled |= host.Release(e.GetPosition(host));
            }
        }, RoutingStrategies.Tunnel, handledEventsToo: true);
        source.AddHandler(InputElement.PointerCaptureLostEvent, (_, _) => source.FindAncestorOfType<LayoutHost>()?.EndDrag(), handledEventsToo: true);
    }

    // A command button inside a pane header is pressed for itself, not for a drag.
    private static bool PressedOnAnotherButton(Control source, object? pressed) =>
        pressed is Visual visual && visual.FindAncestorOfType<Button>(includeSelf: true) is { } button && button != source;
}
