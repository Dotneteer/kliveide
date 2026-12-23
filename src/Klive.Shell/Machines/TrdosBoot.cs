// Ported from the current Klive IDE's src/emu/machines/zxSpectrum128/trdosFlows.ts, commit 9189b86a72 (ZX
// Spectrum clones plan, U2).

using Klive.Emulation;
using Klive.Emulation.Machines.ZxSpectrum128;
using static Klive.Emulation.Spectrum.SpectrumKey;

namespace Klive.Shell.Machines;

/// <summary>
/// What a Pentagon or a Scorpion types after a reset to boot the disk in drive A:: the start-up menu's 48
/// BASIC, <c>RANDOMIZE USR 15616</c> to enter TR-DOS, then <c>RUN</c>, which runs the disk's BASIC program
/// <c>boot</c>.
/// </summary>
/// <remarks>
/// The current Klive IDE runs to two addresses of the 128K's ROMs. Here the machine is looked at between
/// frames only, so the ROMs' return addresses on the stack tell that they wait for a key. TR-DOS's own
/// addresses are not known, as its ROM is the user's: it gets a time to start.
/// </remarks>
internal static class TrdosBoot
{
    /* A quarter of a second from key to key, five frames of them down */
    private const int Hold = 5;
    private const int Delay = 8;

    /* TR-DOS restores the drive and reads the catalogue: two and a half seconds */
    private const int TrdosStart = 125;

    /// <summary>The keys, from the reset on.</summary>
    public static IReadOnlyList<Keystroke> Keystrokes { get; } =
    [
        // The menu's fourth item.
        Key(Delay, N6, CShift) with { After = IsInMenu },
        Key(Delay, N6, CShift), Key(Delay, N6, CShift), Key(Delay, Enter),
        // T is RANDOMIZE, and L is USR in the extended mode.
        Key(Delay, T) with { After = IsIn48Basic },
        Key(Delay, CShift, SShift), Key(Delay, L),
        Key(Delay, N1), Key(Delay, N5), Key(Delay, N6), Key(Delay, N1), Key(Delay, N6), Key(Delay, Enter),
        // R is RUN.
        Key(TrdosStart, R), Key(Delay, Enter),
    ];

    /// <summary>
    /// Whether the machine can boot a disk so: it has the Beta 128 and the 128K's ROMs. The Scorpion's own
    /// ROM has another menu.
    /// </summary>
    public static bool CanBoot(IMachine machine) => machine is ZxSpectrum128Machine { HasBeta128: true, UsesScorpionRom: false };

    private static Keystroke Key(int delay, params Klive.Emulation.Spectrum.SpectrumKey[] keys) => new(delay, Hold, [.. keys.Select(k => (int)k)]);

    /* ROM 0's main loop ($2653) sets SP to $5BFF, and calls the routine that waits for a key at $2659 */
    private static bool IsInMenu(IMachine machine) => Word(machine, 0x5bfd) == 0x265c;

    /*
     * 48 BASIC's main loop ($12AC) called the editor at $12B1. The editor puts the old ERR_SP and its own
     * error address, $107F, on the stack, and has ERR_SP point there.
     */
    private static bool IsIn48Basic(IMachine machine)
    {
        var errSp = Word(machine, 0x5c3d);
        return Word(machine, errSp) == 0x107f && Word(machine, errSp + 4) == 0x12b4;
    }

    private static int Word(IMachine machine, int address) =>
        machine.ReadMemory(address & 0xffff) | (machine.ReadMemory((address + 1) & 0xffff) << 8);
}
