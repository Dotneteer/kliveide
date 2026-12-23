using Avalonia.Controls;
using Klive.Emulation.Media;

namespace Klive.App;

/// <summary>
/// Asks for the type of a new disk (ZX Spectrum +2A/+3 plan, U3; the clones plan, U2), by the current Klive IDE's names.
/// It closes with the type, or <see langword="null"/> on Cancel.
/// </summary>
public partial class CreateDiskWindow : Window
{
    /// <summary>A type of blank disk: its name, and the contents of its file, whose name may label the disk.</summary>
    internal sealed record NewDisk(string Name, Func<string, byte[]> Create);

    /// <summary>The types the dialog offers for a machine's drives: the +3's own first, and TR-DOS's largest.</summary>
    internal static IReadOnlyList<NewDisk> TypesOf(DiskSystem system) => system == DiskSystem.TrDos ? _trdTypes : _plus3Types;

    private static readonly IReadOnlyList<NewDisk> _trdTypes =
    [
        Trd("Double-sided TR-DOS, 80 tracks (640K)", 80, 2),
        Trd("Double-sided TR-DOS, 40 tracks (320K)", 40, 2),
        Trd("Single-sided TR-DOS, 80 tracks (320K)", 80, 1),
        Trd("Single-sided TR-DOS, 40 tracks (160K)", 40, 1),
    ];

    private static NewDisk Trd(string name, int cylinders, int sides) =>
        new(name, file => TrdFile.CreateBlank(cylinders, sides, Path.GetFileNameWithoutExtension(file)));

    /// <summary>The +3's types.</summary>
    internal static IReadOnlyList<(BlankDiskType Type, string Name)> Types { get; } =
    [
        (BlankDiskType.SingleSided, "Single-sided CPC (180K)"),
        (BlankDiskType.DoubleSided, "Double-sided CPC (360K)"),
        (BlankDiskType.SingleSidedExtended, "Single-sided ECPC (180K)"),
        (BlankDiskType.DoubleSidedExtended, "Double-sided ECPC (360K)"),
        (BlankDiskType.DoubleSided80Extended, "Double-sided ECPC, 80 tracks (720K)"),
    ];

    private static readonly IReadOnlyList<NewDisk> _plus3Types =
        [.. Types.Select(t => new NewDisk(t.Name, _ => BlankDisk.Create(t.Type)))];

    /// <summary>For Avalonia's designer only.</summary>
    public CreateDiskWindow()
        : this(DiskSystem.Plus3)
    {
    }

    /// <summary>A dialog of the disks <paramref name="system"/> has.</summary>
    public CreateDiskWindow(DiskSystem system)
    {
        InitializeComponent();
        var types = TypesOf(system);
        TypeChoice.ItemsSource = types.Select(t => t.Name).ToList();
        TypeChoice.SelectedIndex = 0;
        CreateButton.Click += (_, _) => Close(types[TypeChoice.SelectedIndex]);
        CancelButton.Click += (_, _) => Close(null);
    }
}
