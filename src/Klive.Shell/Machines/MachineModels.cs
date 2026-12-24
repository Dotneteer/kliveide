using Klive.Emulation;
using Klive.Emulation.Machines.Timex;
using Klive.Emulation.Machines.Zx8081;
using Klive.Emulation.Machines.ZxSpectrum128;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Emulation.Machines.ZxSpectrumP3;

namespace Klive.Shell.Machines;

/// <summary>
/// A model the host runs (ZX Spectrum 128K plan, R2): its id, the current Klive IDE's
/// <c>machineId/modelId</c>, its names, and how a machine becomes it.
/// </summary>
/// <param name="Id">The model's id, such as <c>sp48/pal</c> or <c>spp3e/plus3-fdd1</c>: the setting's value (U3).</param>
/// <param name="MachineId">The machine's id, <c>sp48</c>, <c>sp128</c>, <c>scorpion</c>, <c>timex</c>, <c>spp3e</c>, <c>zx81</c> or <c>zx80</c>: its models share a machine object.</param>
/// <param name="Name">The model's name, as the current Klive IDE gives it: Machine Type's item and the status's (U4).</param>
/// <param name="MachineName">The machine's name, which its own submenu has (U2).</param>
public sealed record MachineModel(string Id, string MachineId, string Name, string MachineName)
{
    /* Makes a machine of this model, powered on */
    internal Func<IMachine> Create { get; init; } = () => throw new InvalidOperationException();

    /* The 48K's model of the 48K's models */
    internal ZxSpectrum48Model? Model48 { get; init; }

    /* The 128K's model of the 128K's models */
    internal ZxSpectrum128Model? Model128 { get; init; }

    /* The +2A/+3's model of the +2A/+3's models */
    internal ZxSpectrumP3Model? ModelP3 { get; init; }

    /* The Timex's model of the Timex's models */
    internal TimexModel? ModelTimex { get; init; }

    /* The ZX80/ZX81's model of the ZX80's and the ZX81's models */
    internal Zx8081Model? ModelZx8081 { get; init; }

    /* Powers on a machine of this model's machine as this model, on the machine thread */
    internal Action<IMachine> Select { get; init; } = machine => machine.HardReset();

    /// <summary>
    /// Whether the machine has the ULA's options, the snow and the late timing: the +2A/+3's gate
    /// array has neither (ZX Spectrum +2A/+3 plan, N5, U2), and nor have the 128K's clones, the ZX80 and the ZX81. The Timex machines are
    /// not given them, as in the current Klive IDE.
    /// </summary>
    public bool HasUlaOptions => Model48 is not null || Model128 is ZxSpectrum128Model.Sinclair128;

    /// <summary>Whether the user's TR-DOS ROM connects the machine's disk drives (ZX Spectrum clones plan, R1).</summary>
    public bool UsesTrdosRom => Model128 is ZxSpectrum128Model.Pentagon128 or ZxSpectrum128Model.ScorpionZs256;

    /// <summary>Whether the machine boots the user's Scorpion ROM, if there is one (ZX Spectrum clones plan, R1).</summary>
    public bool UsesScorpionRom => Model128 is ZxSpectrum128Model.ScorpionZs256;

    /// <summary>Whether <paramref name="machine"/> is this model's machine, so a model change is a hard reset.</summary>
    public bool Runs(IMachine machine) => MachineModels.MachineIdOf(machine) == MachineId;

    /// <summary>A new machine of this model.</summary>
    public IMachine CreateMachine() => Create();
}

/// <summary>
/// The models the host runs, in Machine › Machine Type's order (ZX Spectrum 128K plan, R2, U1, U3):
/// the 48K's three, the 128K's two, the Scorpion, the Timex's three, the +2A/+3's eleven (ZX Spectrum +2A/+3 plan, U1),
/// then the ZX81's five and the ZX80's three (ZX80 and ZX81 plan, U1).
/// </summary>
public static class MachineModels
{
    /// <summary>The ZX Spectrum 48K's machine id.</summary>
    public const string Sp48 = "sp48";

    /// <summary>The ZX Spectrum 128K's machine id.</summary>
    public const string Sp128 = "sp128";

    /// <summary>The Scorpion ZS-256's machine id: to the host it is a machine of its own (ZX Spectrum clones plan, N2).</summary>
    public const string Scorpion = "scorpion";

    /// <summary>The Timex machines' id.</summary>
    public const string Timex = "timex";

    /// <summary>The ZX Spectrum +2A/+3's machine id, with the +2E and the +3E.</summary>
    public const string SpP3 = "spp3e";

    /// <summary>The Sinclair ZX81's machine id.</summary>
    public const string Zx81 = "zx81";

    /// <summary>The Sinclair ZX80's machine id: to the host it is a machine of its own (ZX80 and ZX81 plan, N2).</summary>
    public const string Zx80 = "zx80";

    /// <summary>The ZX Spectrum 48K, PAL: the default model.</summary>
    public static MachineModel Sp48Pal { get; } = Sp48Model("pal", "ZX Spectrum 48K", ZxSpectrum48Model.Pal48);

    /// <summary>The ZX Spectrum 48K, NTSC.</summary>
    public static MachineModel Sp48Ntsc { get; } = Sp48Model("ntsc", "ZX Spectrum 48K (NTSC)", ZxSpectrum48Model.Ntsc48);

    /// <summary>The ZX Spectrum 16K.</summary>
    public static MachineModel Sp48Pal16K { get; } = Sp48Model("pal-16k", "ZX Spectrum 16K", ZxSpectrum48Model.Pal16);

    /// <summary>The ZX Spectrum 128K.</summary>
    public static MachineModel Sp128Model { get; } = Sp128ModelOf("sp128", "ZX Spectrum 128K", ZxSpectrum128Model.Sinclair128);

    /// <summary>The Pentagon 128, a clone of the 128K (ZX Spectrum clones plan, U1).</summary>
    public static MachineModel Pentagon128 { get; } = Sp128ModelOf("pentagon", "Pentagon 128", ZxSpectrum128Model.Pentagon128);

    /// <summary>The Scorpion ZS-256, a clone of the 128K with 256K of RAM (ZX Spectrum clones plan, U1).</summary>
    public static MachineModel ScorpionZs256 { get; } =
        Sp128ModelOf("zs256", "Scorpion ZS-256", ZxSpectrum128Model.ScorpionZs256, Scorpion, "Scorpion ZS-256");

    /// <summary>
    /// The Timex machines, clones of the 48K (ZX Spectrum clones plan, U1), in the current Klive IDE's order
    /// (<c>TIMEX_MODELS</c> of <c>timexModels.ts</c>).
    /// </summary>
    public static IReadOnlyList<MachineModel> TimexModels { get; } =
    [
        TimexModelOf("tc2048", "Timex Computer 2048", TimexModel.Tc2048),
        TimexModelOf("tc2068", "Timex Computer 2068", TimexModel.Tc2068),
        TimexModelOf("ts2068", "Timex Sinclair 2068", TimexModel.Ts2068),
    ];

    /// <summary>
    /// The ZX Spectrum +2A/+3's models, in the current Klive IDE's order (<c>P3_MODELS</c> of
    /// <c>p3RomSets.ts</c>): the +2E and +3E, then Amstrad's machines.
    /// </summary>
    public static IReadOnlyList<MachineModel> SpP3Models { get; } =
    [
        SpP3Model("nofdd", "ZX Spectrum +2E", ZxSpectrumP3RomSet.Plus3E, 0),
        SpP3Model("fdd1", "ZX Spectrum +3E (1 FDD)", ZxSpectrumP3RomSet.Plus3E, 1),
        SpP3Model("fdd2", "ZX Spectrum +3E (2 FDDs)", ZxSpectrumP3RomSet.Plus3E, 2),
        SpP3Model("plus2a", "ZX Spectrum +2A", ZxSpectrumP3RomSet.Amstrad41, 0),
        SpP3Model("plus2a-es", "ZX Spectrum +2A (Spanish)", ZxSpectrumP3RomSet.Amstrad41Spanish, 0),
        SpP3Model("plus3-fdd1", "ZX Spectrum +3 (1 FDD)", ZxSpectrumP3RomSet.Amstrad41, 1),
        SpP3Model("plus3-fdd2", "ZX Spectrum +3 (2 FDDs)", ZxSpectrumP3RomSet.Amstrad41, 2),
        SpP3Model("plus3-v40-fdd1", "ZX Spectrum +3 v4.0 (1 FDD)", ZxSpectrumP3RomSet.Amstrad40, 1),
        SpP3Model("plus3-v40-fdd2", "ZX Spectrum +3 v4.0 (2 FDDs)", ZxSpectrumP3RomSet.Amstrad40, 2),
        SpP3Model("plus3-es-fdd1", "ZX Spectrum +3 (Spanish, 1 FDD)", ZxSpectrumP3RomSet.Amstrad41Spanish, 1),
        SpP3Model("plus3-es-fdd2", "ZX Spectrum +3 (Spanish, 2 FDDs)", ZxSpectrumP3RomSet.Amstrad41Spanish, 2),
    ];

    /// <summary>The ZX81's models, in the current Klive IDE's order (<c>ZX81_MODELS</c> of <c>zx8081MachineInfo.ts</c>).</summary>
    public static IReadOnlyList<MachineModel> Zx81Models { get; } =
    [
        Zx8081ModelOf("zx81-16k", "Sinclair ZX81 (16K)", Zx8081Model.Zx81(16)),
        Zx8081ModelOf("zx81-1k", "Sinclair ZX81 (1K)", Zx8081Model.Zx81(1)),
        Zx8081ModelOf("zx81-64k", "Sinclair ZX81 (64K)", Zx8081Model.Zx81(64)),
        Zx8081ModelOf("zx81-16k-us", "Timex Sinclair 1000 / ZX81 US (16K, NTSC)", Zx8081Model.Zx81(16, isNtsc: true)),
        Zx8081ModelOf("zx81-1k-us", "ZX81 US (1K, NTSC)", Zx8081Model.Zx81(1, isNtsc: true)),
    ];

    /// <summary>The ZX80's models, in the current Klive IDE's order (<c>ZX80_MODELS</c>).</summary>
    public static IReadOnlyList<MachineModel> Zx80Models { get; } =
    [
        Zx8081ModelOf("zx80-16k", "Sinclair ZX80 (16K)", Zx8081Model.Zx80(16)),
        Zx8081ModelOf("zx80-1k", "Sinclair ZX80 (1K)", Zx8081Model.Zx80(1)),
        Zx8081ModelOf("zx80-8krom-16k", "Sinclair ZX80 with the 8K ROM (16K)", Zx8081Model.Zx80(16, hasZx81Rom: true)),
    ];

    /// <summary>Every model, in the menu's order.</summary>
    public static IReadOnlyList<MachineModel> All { get; } =
    [
        Sp48Pal, Sp48Ntsc, Sp48Pal16K, Sp128Model, Pentagon128, ScorpionZs256, .. TimexModels, .. SpP3Models,
        .. Zx81Models, .. Zx80Models,
    ];

    /// <summary>The model of <paramref name="id"/>, or <see langword="null"/> for an id no model has.</summary>
    public static MachineModel? Find(string? id) => All.FirstOrDefault(m => m.Id == id);

    /// <summary>The model of <paramref name="id"/>, or the default model, the 48K, for an id no model has.</summary>
    public static MachineModel Of(string? id) => Find(id) ?? Sp48Pal;

    /// <summary>
    /// The model id of a setting's value (U3): a model id, or one of the values the 48K's setting
    /// held (<c>pal48</c>, <c>ntsc48</c>, <c>pal16</c>, in any case); <see langword="null"/> for
    /// anything else.
    /// </summary>
    public static string? IdOfSetting(string? value) => value?.ToLowerInvariant() switch
    {
        "pal48" => Sp48Pal.Id,
        "ntsc48" => Sp48Ntsc.Id,
        "pal16" => Sp48Pal16K.Id,
        _ => Find(value)?.Id,
    };

    /// <summary>The machine id of <paramref name="machine"/>; <see langword="null"/> for a machine no model has.</summary>
    public static string? MachineIdOf(IMachine machine) => machine switch
    {
        ZxSpectrum48Machine => Sp48,
        ZxSpectrum128Machine { Model: ZxSpectrum128Model.ScorpionZs256 } => Scorpion,
        ZxSpectrum128Machine => Sp128,
        TimexMachine => Timex,
        ZxSpectrumP3Machine => SpP3,
        Zx8081Machine { Model.IsZx81: true } => Zx81,
        Zx8081Machine => Zx80,
        _ => null,
    };

    /// <summary>The model <paramref name="machine"/> runs; <see langword="null"/> for a machine no model has.</summary>
    public static MachineModel? ModelOf(IMachine machine) => machine switch
    {
        ZxSpectrum48Machine { Model: var model } => All.First(m => m.MachineId == Sp48 && m.Model48 == model),
        ZxSpectrum128Machine { Model: var model } => All.First(m => m.Model128 == model),
        TimexMachine { Model: var model } => TimexModels.First(m => m.ModelTimex == model),
        ZxSpectrumP3Machine { Model: var model } => SpP3Models.First(m => m.ModelP3 == model),
        Zx8081Machine { Model: var model } => All.First(m => m.ModelZx8081 == model),
        _ => null,
    };

    /* The 48K's models are one machine, which a hard reset makes another model (48K plan, U1) */
    private static MachineModel Sp48Model(string modelId, string name, ZxSpectrum48Model model) =>
        new($"{Sp48}/{modelId}", Sp48, name, "ZX Spectrum 48K")
        {
            Model48 = model,
            Create = () => new ZxSpectrum48Machine(model),
            Select = machine => ((ZxSpectrum48Machine)machine).HardReset(model),
        };

    /* So are the 128K's: the Pentagon is a 128K with other timing (ZX Spectrum clones plan, N1). The Scorpion has a machine to itself (N2) */
    private static MachineModel Sp128ModelOf(string modelId, string name, ZxSpectrum128Model model,
        string machineId = Sp128, string machineName = "ZX Spectrum 128K") =>
        new($"{machineId}/{modelId}", machineId, name, machineName)
        {
            Model128 = model,
            Create = () => new ZxSpectrum128Machine(model),
            Select = machine => ((ZxSpectrum128Machine)machine).HardReset(model),
        };

    /* So are the Timex's (ZX Spectrum clones plan, N3) */
    private static MachineModel TimexModelOf(string modelId, string name, TimexModel model) =>
        new($"{Timex}/{modelId}", Timex, name, "Timex TC2048/TC2068/TS2068")
        {
            ModelTimex = model,
            Create = () => new TimexMachine(model),
            Select = machine => ((TimexMachine)machine).HardReset(model),
        };

    /* So are the +2A/+3's: the same hardware with other ROMs and drives (ZX Spectrum +2A/+3 plan, N6) */
    private static MachineModel SpP3Model(string modelId, string name, ZxSpectrumP3RomSet romSet, int drives)
    {
        var model = new ZxSpectrumP3Model(romSet, drives);
        return new($"{SpP3}/{modelId}", SpP3, name, "ZX Spectrum +2A/+3/+2E/+3E")
        {
            ModelP3 = model,
            Create = () => new ZxSpectrumP3Machine(model),
            Select = machine => ((ZxSpectrumP3Machine)machine).HardReset(model),
        };
    }

    /* The ZX81 and the ZX80 are one core, and two machines to the host, each with its own files (ZX80 and ZX81 plan, N2) */
    private static MachineModel Zx8081ModelOf(string modelId, string name, Zx8081Model model)
    {
        var (machineId, machineName) = model.IsZx81 ? (Zx81, "Sinclair ZX81") : (Zx80, "Sinclair ZX80");
        return new($"{machineId}/{modelId}", machineId, name, machineName)
        {
            ModelZx8081 = model,
            Create = () => new Zx8081Machine(model),
            Select = machine => ((Zx8081Machine)machine).HardReset(model),
        };
    }
}
