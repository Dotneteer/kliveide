using Avalonia.Controls;
using Klive.Emulation.Media;

namespace Klive.App;

/// <summary>
/// Asks for the type of a new disk (ZX Spectrum +2A/+3 plan, U3), by the current Klive IDE's names.
/// It closes with the type, or <see langword="null"/> on Cancel.
/// </summary>
public partial class CreateDiskWindow : Window
{
    /// <summary>The types the dialog offers, the +3's own first.</summary>
    internal static IReadOnlyList<(BlankDiskType Type, string Name)> Types { get; } =
    [
        (BlankDiskType.SingleSided, "Single-sided CPC (180K)"),
        (BlankDiskType.DoubleSided, "Double-sided CPC (360K)"),
        (BlankDiskType.SingleSidedExtended, "Single-sided ECPC (180K)"),
        (BlankDiskType.DoubleSidedExtended, "Double-sided ECPC (360K)"),
        (BlankDiskType.DoubleSided80Extended, "Double-sided ECPC, 80 tracks (720K)"),
    ];

    public CreateDiskWindow()
    {
        InitializeComponent();
        TypeChoice.ItemsSource = Types.Select(t => t.Name).ToList();
        TypeChoice.SelectedIndex = 0;
        CreateButton.Click += (_, _) => Close(Types[TypeChoice.SelectedIndex].Type);
        CancelButton.Click += (_, _) => Close(null);
    }
}
