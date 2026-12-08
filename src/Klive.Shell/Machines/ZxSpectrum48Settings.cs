using Klive.Emulation.Machines.ZxSpectrum48;
using Klive.Shell.Settings;

namespace Klive.Shell.Machines;

/// <summary>
/// The ZX Spectrum 48K's settings of the Machine menu (ZX Spectrum 48K plan, U1, U2): the model's
/// names, and how the user settings reach the machine.
/// </summary>
public static class ZxSpectrum48Settings
{
    /// <summary>The model's name, as the current Klive IDE gives it.</summary>
    public static string ModelName(ZxSpectrum48Model model) => model switch
    {
        ZxSpectrum48Model.Ntsc48 => "ZX Spectrum 48K (NTSC)",
        ZxSpectrum48Model.Pal16 => "ZX Spectrum 16K",
        _ => "ZX Spectrum 48K",
    };

    /// <summary>
    /// Gives <paramref name="machine"/> the machine settings of <paramref name="settings"/> that
    /// differ from <paramref name="applied"/>, or all of them when it is <see langword="null"/>.
    /// The clock multiplier, the sound level, fast loading, the snow and the late timing take
    /// effect as the machine runs, as in the current Klive IDE; another model is another machine,
    /// as there: one that runs or is paused stops, and waits to be started.
    /// </summary>
    public static void Apply(MachineController machine, UserSettings? applied, UserSettings settings)
    {
        ArgumentNullException.ThrowIfNull(machine);
        ArgumentNullException.ThrowIfNull(settings);
        if (applied?.MachineModel != settings.MachineModel)
        {
            var model = settings.MachineModel;
            machine.Configure(m => (m as ZxSpectrum48Machine)?.HardReset(model), newMachine: applied is not null);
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

        if (applied?.SnowEffect != settings.SnowEffect || applied?.LateUlaTiming != settings.LateUlaTiming)
        {
            var (snow, late) = (settings.SnowEffect, settings.LateUlaTiming);
            machine.Configure(m =>
            {
                if (m is ZxSpectrum48Machine spectrum)
                {
                    spectrum.SnowEffect = snow;
                    spectrum.LateTiming = late;
                }
            });
        }
    }
}
