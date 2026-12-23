using Klive.Emulation;
using Klive.Emulation.Machines.ZxSpectrum128;
using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Shell.Settings;

namespace Klive.Shell.Machines;

/// <summary>
/// The settings of the Machine menu (ZX Spectrum 48K plan, U1, U2; ZX Spectrum 128K plan, U1-U3):
/// how the user settings reach the machine.
/// </summary>
public static class MachineSettings
{
    /// <summary>
    /// Gives <paramref name="machine"/> the machine settings of <paramref name="settings"/> that
    /// differ from <paramref name="applied"/>, or all of them when it is <see langword="null"/>.
    /// The clock multiplier, the sound level, fast loading, the snow and the late timing take
    /// effect as the machine runs, as in the current Klive IDE; another model is another machine,
    /// as there: one that runs or is paused stops, and waits to be started. A model of the same
    /// machine is a hard reset (the 48K's models, the 128K's, or the +2A/+3's); a model of another machine replaces it.
    /// <paramref name="trdosRom"/> and <paramref name="scorpionRom"/> are the user's own ROMs, if there are
    /// any (ZX Spectrum clones plan, R1): another one makes another machine of a model that uses it.
    /// </summary>
    public static void Apply(
        MachineController machine, UserSettings? applied, UserSettings settings, byte[]? trdosRom = null, byte[]? scorpionRom = null)
    {
        ArgumentNullException.ThrowIfNull(machine);
        ArgumentNullException.ThrowIfNull(settings);
        var switched = false;
        var model = MachineModels.Of(settings.MachineModel);
        if (applied?.MachineModel != settings.MachineModel)
        {
            if (model.Runs(machine.Machine))
            {
                machine.Configure(m => SelectWithRoms(m, model, trdosRom, scorpionRom), newMachine: applied is not null);
            }
            else
            {
                var made = model.CreateMachine();
                if (trdosRom is not null || scorpionRom is not null)
                {
                    SelectWithRoms(made, model, trdosRom, scorpionRom);
                }
                machine.SwitchMachine(made);
                switched = true;
            }
        }
        else if (machine.Machine is ZxSpectrum128Machine
            && (applied.TrdosRomFile != settings.TrdosRomFile || applied.ScorpionRomFile != settings.ScorpionRomFile))
        {
            // A clone starts anew with a ROM it uses, as in the current Klive IDE; else it is kept for a
            // later hard reset. The Scorpion's own ROM has its TR-DOS in it, so it needs no other.
            var restarts = (model.UsesScorpionRom && applied.ScorpionRomFile != settings.ScorpionRomFile)
                || (model.UsesTrdosRom && !(model.UsesScorpionRom && scorpionRom is not null)
                    && applied.TrdosRomFile != settings.TrdosRomFile);
            machine.Configure(
                m =>
                {
                    if (restarts)
                    {
                        SelectWithRoms(m, model, trdosRom, scorpionRom);
                    }
                    else
                    {
                        SetRoms(m, trdosRom, scorpionRom);
                    }
                },
                newMachine: restarts);
        }

        if (applied?.ClockMultiplier != settings.ClockMultiplier)
        {
            machine.ClockMultiplier = settings.ClockMultiplier;
        }

        if (applied?.SoundLevel.Equals(settings.SoundLevel) != true)
        {
            machine.SoundLevel = settings.SoundLevel;
        }

        if (applied?.FastLoad != settings.FastLoad)
        {
            machine.FastLoad = settings.FastLoad;
        }

        // A new machine gets them too: they are the machine's own options.
        if (switched || applied?.SnowEffect != settings.SnowEffect || applied?.LateUlaTiming != settings.LateUlaTiming)
        {
            var (snow, late) = (settings.SnowEffect, settings.LateUlaTiming);
            machine.Configure(m => SetUlaOptions(m, snow, late));
        }
    }

    /* The ROMs first: the hard reset boots or connects what they bring */
    private static void SelectWithRoms(IMachine machine, MachineModel model, byte[]? trdosRom, byte[]? scorpionRom)
    {
        SetRoms(machine, trdosRom, scorpionRom);
        model.Select(machine);
    }

    private static void SetRoms(IMachine machine, byte[]? trdosRom, byte[]? scorpionRom)
    {
        if (machine is ZxSpectrum128Machine spectrum)
        {
            spectrum.SetTrdosRom(trdosRom);
            spectrum.SetScorpionRom(scorpionRom);
        }
    }

    /* The snow and the late ULA timing, of the machines that have them (MachineModel.HasUlaOptions) */
    private static void SetUlaOptions(IMachine machine, bool snow, bool late)
    {
        switch (machine)
        {
            case ZxSpectrum48Machine spectrum:
                spectrum.SnowEffect = snow;
                spectrum.LateTiming = late;
                break;
            case ZxSpectrum128Machine spectrum:
                spectrum.SnowEffect = snow;
                spectrum.LateTiming = late;
                break;
        }
    }
}
