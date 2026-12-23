// Ported from the current Klive IDE's src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-beta128.c,
// commit 9189b86a72 (ZX Spectrum clones plan, D1). Its sources there are the FD179X data sheet and the
// Beta 128 documentation. The ROM's paging is the machine's, as in the C core.

using Klive.Emulation.Machines.Common;

namespace Klive.Emulation.Spectrum;

/// <summary>
/// The Beta 128 disk interface of the Pentagon and the Scorpion: a <see cref="Wd1793"/>, a system
/// register and two drives. It does not wire INTRQ to the Z80, so nothing outside its ports sees the
/// controller between two accesses.
/// </summary>
internal sealed class Beta128
{
    public const int DriveCount = 2;

    /* The system register (port $FF on write) */
    private const byte SystemDrive = 0x03;
    private const byte SystemReset = 0x04;
    private const byte SystemHlt = 0x08;
    private const byte SystemSide = 0x10;

    /* A TR-DOS disk: up to 86 cylinders, sixteen 256-byte sectors a track */
    public static readonly Wd1793Geometry Geometry = new(DriveCount, 86, 16, 256, 1, 384);

    private byte _systemRegister;

    public Beta128() => SetLines();

    /// <summary>The controller and its drives.</summary>
    public Wd1793 Controller { get; } = new(Geometry);

    /// <summary>The system register, as last written.</summary>
    public byte SystemRegister => _systemRegister;

    /// <summary>A machine's reset: the interface and the controller; the disks and the heads stay.</summary>
    public void Reset(long now, double tactsPerMillisecond)
    {
        Controller.SetTime(now, tactsPerMillisecond);
        _systemRegister = 0;
        SetLines();
        Controller.Restart();
    }

    /// <summary>Whether a port is the interface's: A0 to A4 are high, and A7 picks the system register.</summary>
    public static bool IsPort(int address) => (address & 0x1f) == 0x1f;

    /// <summary>Reads one of the interface's ports at a tact.</summary>
    public byte ReadPort(int address, long now, double tactsPerMillisecond)
    {
        Controller.SetTime(now, tactsPerMillisecond);
        if ((address & 0x80) != 0)
        {
            Controller.Advance();
            return (byte)((Controller.Intrq ? 0x80 : 0) | (Controller.Drq ? 0x40 : 0) | 0x3f);
        }
        return ((address >> 5) & 0x03) switch
        {
            0 => Controller.TakeStatus(),
            1 => Controller.Track,
            2 => Controller.Sector,
            _ => Controller.TakeData(),
        };
    }

    /// <summary>Writes one of the interface's ports at a tact.</summary>
    public void WritePort(int address, byte value, long now, double tactsPerMillisecond)
    {
        Controller.SetTime(now, tactsPerMillisecond);
        if ((address & 0x80) != 0)
        {
            Controller.Advance();
            var old = _systemRegister;
            _systemRegister = value;
            SetLines();
            if ((value & SystemReset) == 0)
            {
                /* Master reset held low */
                Controller.ResetController();
            }
            else if ((old & SystemReset) == 0)
            {
                /* Leaving reset runs a Restore */
                Controller.StartCommand(0x03);
            }
            return;
        }
        switch ((address >> 5) & 0x03)
        {
            case 0:
                Controller.Advance();
                Controller.StartCommand(value);
                break;
            case 1:
                Controller.WriteTrack(value);
                break;
            case 2:
                Controller.WriteSector(value);
                break;
            default:
                Controller.WriteData(value);
                break;
        }
    }

    /*
     * What the controller reads of the system register. The side bit is inverted: TR-DOS 5.03 selects
     * side 0 with it set (BETA128_SIDE1_WHEN_BIT_CLEAR).
     */
    private void SetLines()
    {
        Controller.DriveIndex = _systemRegister & SystemDrive;
        Controller.Side = (_systemRegister & SystemSide) != 0 ? 0 : 1;
        Controller.ResetReleased = (_systemRegister & SystemReset) != 0;
        Controller.HeadLoadTiming = (_systemRegister & SystemHlt) != 0;
    }
}
