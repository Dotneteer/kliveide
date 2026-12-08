using Klive.Emulation;
using Klive.Emulation.Machines.ZxSpectrum128;
using Klive.Emulation.Machines.ZxSpectrum48;

namespace Klive.Shell.Machines;

/// <summary>
/// A model the host runs (ZX Spectrum 128K plan, R2): its id, the current Klive IDE's
/// <c>machineId/modelId</c>, its names, and how a machine becomes it.
/// </summary>
/// <param name="Id">The model's id, <c>sp48/pal</c> or <c>sp128/sp128</c>: the setting's value (U3).</param>
/// <param name="MachineId">The machine's id, <c>sp48</c> or <c>sp128</c>: its models share a machine object.</param>
/// <param name="Name">The model's name, as the current Klive IDE gives it: Machine Type's item and the status's (U4).</param>
/// <param name="MachineName">The machine's name, which its own submenu has (U2).</param>
public sealed record MachineModel(string Id, string MachineId, string Name, string MachineName)
{
    /* Makes a machine of this model, powered on */
    internal Func<IMachine> Create { get; init; } = () => throw new InvalidOperationException();

    /* The 48K's model of the 48K's models */
    internal ZxSpectrum48Model? Model48 { get; init; }

    /* Powers on a machine of this model's machine as this model, on the machine thread */
    internal Action<IMachine> Select { get; init; } = machine => machine.HardReset();

    /// <summary>Whether <paramref name="machine"/> is this model's machine, so a model change is a hard reset.</summary>
    public bool Runs(IMachine machine) => MachineModels.MachineIdOf(machine) == MachineId;

    /// <summary>A new machine of this model.</summary>
    public IMachine CreateMachine() => Create();
}

/// <summary>
/// The models the host runs, in Machine › Machine Type's order (ZX Spectrum 128K plan, R2, U1, U3):
/// the 48K's three, then the 128K.
/// </summary>
public static class MachineModels
{
    /// <summary>The ZX Spectrum 48K's machine id.</summary>
    public const string Sp48 = "sp48";

    /// <summary>The ZX Spectrum 128K's machine id.</summary>
    public const string Sp128 = "sp128";

    /// <summary>The ZX Spectrum 48K, PAL: the default model.</summary>
    public static MachineModel Sp48Pal { get; } = Sp48Model("pal", "ZX Spectrum 48K", ZxSpectrum48Model.Pal48);

    /// <summary>The ZX Spectrum 48K, NTSC.</summary>
    public static MachineModel Sp48Ntsc { get; } = Sp48Model("ntsc", "ZX Spectrum 48K (NTSC)", ZxSpectrum48Model.Ntsc48);

    /// <summary>The ZX Spectrum 16K.</summary>
    public static MachineModel Sp48Pal16K { get; } = Sp48Model("pal-16k", "ZX Spectrum 16K", ZxSpectrum48Model.Pal16);

    /// <summary>The ZX Spectrum 128K.</summary>
    public static MachineModel Sp128Model { get; } = new($"{Sp128}/sp128", Sp128, "ZX Spectrum 128K", "ZX Spectrum 128K")
    {
        Create = () => new ZxSpectrum128Machine(),
    };

    /// <summary>Every model, in the menu's order.</summary>
    public static IReadOnlyList<MachineModel> All { get; } = [Sp48Pal, Sp48Ntsc, Sp48Pal16K, Sp128Model];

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
        ZxSpectrum128Machine => Sp128,
        _ => null,
    };

    /// <summary>The model <paramref name="machine"/> runs; <see langword="null"/> for a machine no model has.</summary>
    public static MachineModel? ModelOf(IMachine machine) => machine switch
    {
        ZxSpectrum48Machine { Model: var model } => All.First(m => m.MachineId == Sp48 && m.Model48 == model),
        ZxSpectrum128Machine => Sp128Model,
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
}
