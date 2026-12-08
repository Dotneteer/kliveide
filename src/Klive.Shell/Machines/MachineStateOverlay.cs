using System.Globalization;
using Avalonia.Controls;
using Avalonia.Input;

namespace Klive.Shell.Machines;

/// <summary>
/// The machine's state over its picture, as the current Klive IDE's execution state overlay shows
/// it: not yet started, paused or stopped with the program counter, or debugging; nothing while it
/// simply runs. A click on it hides it until <see cref="Show"/>, which a click on the picture calls.
/// </summary>
public sealed class MachineStateOverlay : Border
{
    /// <summary>The tooltip, the current Klive IDE's.</summary>
    public const string HideTip = "Hide overlay (click to show again)";

    private readonly TextBlock _text = new();
    private bool _dismissed;

    /// <summary>Creates the overlay; <see cref="Update"/> gives it its text.</summary>
    public MachineStateOverlay()
    {
        Classes.Add("machineStateOverlay");
        Child = _text;
        ToolTip.SetTip(this, HideTip);
        IsVisible = false;
    }

    /// <summary>The text shown; empty when there is none.</summary>
    public string Text => _text.Text ?? "";

    /// <summary>Whether a click hid it.</summary>
    public bool IsDismissed => _dismissed;

    /// <summary>The text for <paramref name="machine"/>'s state, the current Klive IDE's.</summary>
    public static string TextFor(MachineController machine)
    {
        ArgumentNullException.ThrowIfNull(machine);
        return machine.State switch
        {
            MachineState.Running => machine.IsDebugging ? "Debug mode" : "",
            MachineState.Paused => string.Create(CultureInfo.InvariantCulture, $"Paused (PC: ${machine.ProgramCounter:X4})"),
            _ when !machine.HasStarted => "Not yet started. Press F5 to start or Ctrl+F5 to debug machine.",
            _ => string.Create(CultureInfo.InvariantCulture, $"Stopped (PC: ${machine.ProgramCounter:X4})"),
        };
    }

    /// <summary>Shows the text for <paramref name="machine"/>'s state.</summary>
    public void Update(MachineController machine)
    {
        _text.Text = TextFor(machine);
        ShowIfAny();
    }

    /// <summary>Shows it again after a click hid it.</summary>
    public void Show()
    {
        _dismissed = false;
        ShowIfAny();
    }

    /// <inheritdoc/>
    /// <remarks>Styled as a <see cref="Border"/>: a style's type matches only its own type.</remarks>
    protected override Type StyleKeyOverride => typeof(Border);

    /// <inheritdoc/>
    protected override void OnPointerPressed(PointerPressedEventArgs e)
    {
        base.OnPointerPressed(e);
        _dismissed = true;
        ShowIfAny();
        e.Handled = true;
    }

    private void ShowIfAny() => IsVisible = !_dismissed && Text.Length > 0;
}
