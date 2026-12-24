// Ported from the current Klive IDE's getTapeLoadFlow of src/emu/machines/zx8081/Zx8081WasmHost.ts, commit
// 9189b86a72 (ZX80 and ZX81 plan, U2).

using Klive.Emulation;
using Klive.Emulation.Machines.Zx8081;
using static Klive.Emulation.Spectrum.SpectrumKey;

namespace Klive.Shell.Machines;

/// <summary>
/// What a ZX80 or a ZX81 types after a reset to load the program in its deck and run it: the ROM's LOAD, and
/// RUN once the ROM has loaded it. A program saved to run itself gets no RUN.
/// </summary>
/// <remarks>
/// The current Klive IDE runs to the ROMs' addresses where they wait for a key. Here the machine is looked at
/// between frames only, so the K cursor in the display file tells that the ROM takes a command.
/// </remarks>
internal static class ZxProgramLoad
{
    /* The ROM's debounce ignores a key that comes before four frames without one */
    private const int Hold = 4;
    private const int Delay = 6;

    /* The ROM prints its report after the load, then waits for a key again: half a second */
    private const int RunDelay = 25;

    /* A load is over when the tape did not run for this many frames: a second */
    private const int IdleFrames = 50;

    private const int DisplayFile = 0x400c;
    private const byte InverseK = 0xb0;
    private const byte NewLine = 0x76;

    /* The display file: 24 lines of 32 characters, each with a NEWLINE, and the one before them */
    private const int MaxDisplayLength = (24 * 33) + 1;
    private const int DisplayNewLines = 25;

    /// <summary>
    /// The keys that load the program: <c>LOAD ""</c> on the ZX81's ROM (J is LOAD), <c>LOAD</c> on the ZX80's
    /// (W). The machine is asked to tell when the ROM has loaded it, which <see cref="Run"/> waits for.
    /// </summary>
    public static IReadOnlyList<Keystroke> Load(bool hasZx81Rom) => hasZx81Rom
        ? [Key(Delay, J) with { After = TakesACommand }, Key(Delay, P, CShift), Key(Delay, P, CShift), Key(Delay, Enter)]
        : [Key(Delay, W) with { After = TakesACommand }, Key(Delay, Enter)];

    /// <summary>
    /// The keys that run it (R is RUN), once the ROM has loaded it. They are dropped when the load ends in
    /// another way: the program runs itself, or the user broke in. The keys are for one load: they count its frames.
    /// </summary>
    public static IReadOnlyList<Keystroke> Run()
    {
        var idle = 0;
        return
        [
            Key(RunDelay, R) with
            {
                After = machine => machine is Zx8081Machine zx && zx.TakeAutoRunHit(),
                GivesUp = machine =>
                {
                    idle = machine is Zx8081Machine { TapeMotor: true } ? 0 : idle + 1;
                    return idle >= IdleFrames;
                },
                MaxWait = int.MaxValue,
            },
            Key(Delay, Enter),
        ];
    }

    private static Keystroke Key(int delay, params Klive.Emulation.Spectrum.SpectrumKey[] keys) => new(delay, Hold, [.. keys.Select(k => (int)k)]);

    /* Whether the display file has the K cursor, which the ROM puts there when it takes a command */
    private static bool TakesACommand(IMachine machine)
    {
        var address = machine.ReadMemory(DisplayFile) | (machine.ReadMemory(DisplayFile + 1) << 8);
        if (machine is not Zx8081Machine zx || address < 0x4000)
        {
            return false;
        }
        var newLines = 0;
        for (var i = 0; i < MaxDisplayLength && newLines < DisplayNewLines; i++)
        {
            var value = machine.ReadMemory((address + i) & 0xffff);
            if (value == InverseK)
            {
                zx.ArmAutoRun();
                return true;
            }
            if (value == NewLine)
            {
                newLines++;
            }
        }
        return false;
    }
}
