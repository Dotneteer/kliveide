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
    /// <paramref name="trdosRom"/> is the user's TR-DOS ROM, if there is one (ZX Spectrum clones plan, R1): another
    /// one makes another machine of a model that uses it.
    /// </summary>
    public static void Apply(MachineController machine, UserSettings? applied, UserSettings settings, byte[]? trdosRom = null)
    {
        ArgumentNullException.ThrowIfNull(machine);
        ArgumentNullException.ThrowIfNull(settings);
        var switched = false;
        var model = MachineModels.Of(settings.MachineModel);
        if (applied?.MachineModel != settings.MachineModel)
        {
            if (model.Runs(machine.Machine))
            {
                machine.Configure(m => SelectWithRom(m, model, trdosRom), newMachine: applied is not null);
            }
            else
            {
                var made = model.CreateMachine();
                if (trdosRom is not null)
                {
                    SelectWithRom(made, model, trdosRom);
                }
                machine.SwitchMachine(made);
                switched = true;
            }
        }
        else if (applied.TrdosRomFile != settings.TrdosRomFile && machine.Machine is ZxSpectrum128Machine)
        {
            // The Pentagon starts anew with it, as in the current Klive IDE; the 128K keeps it for the Pentagon.
            machine.Configure(
                m =>
                {
                    if (model.UsesTrdosRom)
                    {
                        SelectWithRom(m, model, trdosRom);
                    }
                    else
                    {
                        ((ZxSpectrum128Machine)m).SetTrdosRom(trdosRom);
                    }
                },
                newMachine: model.UsesTrdosRom);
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

    /* The ROM first: the hard reset connects what it brings */
    private static void SelectWithRom(IMachine machine, MachineModel model, byte[]? trdosRom)
    {
        (machine as ZxSpectrum128Machine)?.SetTrdosRom(trdosRom);
        model.Select(machine);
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
