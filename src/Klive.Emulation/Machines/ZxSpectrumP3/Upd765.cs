// Ported from the current Klive IDE's src/emu/machines/zxSpectrumP3e/wasm/spp3e/spp3e.c, commit
// 9189b86a72 (ZX Spectrum +2A/+3 plan, D2): the spp3eFdc* functions, in their order.
//
// One difference: a disk taken out or changed under a running write or format ends the command as not
// ready. The C core goes on, and writes on the new disk, protected or not.

using Klive.Emulation.Media;

namespace Klive.Emulation.Machines.ZxSpectrumP3;

/// <summary>What the controller does now.</summary>
internal enum Upd765Phase : byte
{
    /// <summary>It takes a command's bytes.</summary>
    Command,

    /// <summary>It moves a command's data.</summary>
    Execution,

    /// <summary>It gives a command's result.</summary>
    Result,
}

/// <summary>The commands, with the C core's numbers.</summary>
internal enum Upd765Command : byte
{
    ReadData,
    WriteData,
    WriteId,
    Scan,
    ReadId,
    Recalibrate,
    SenseInterrupt,
    Specify,
    SenseDrive,
    Seek,
    Invalid,
    ReadTrack,
}

/// <summary>
/// The +3's floppy controller, a NEC uPD765A, and its two drives.
/// </summary>
/// <remarks>
/// <para>
/// Written from the NEC data sheet. A sector is found by comparing its ID with the command's C, H, R
/// and N, on the track under the head, from where the disk has turned to. No match in a turn is No
/// Data (ND), with Wrong Cylinder (WC), and Bad Cylinder (BC) for C = $FF, when a sector with that R
/// had another C. A track without IDs is a Missing Address Mark (MA).
/// </para>
/// <para>
/// A read runs from R to the end-of-track sector (EOT), and with MT goes on to side 1. The +3 does
/// not wire the controller's TC input, so a run always ends past EOT, with an abnormal termination
/// and End of Cylinder (EN), which +3DOS expects.
/// </para>
/// <para>
/// A sector whose data mark is not the one the command reads sets Control Mark (CM): with SK it is
/// skipped, else it is read and the command ends after it. One the dump read with a data CRC error
/// (DE and DD) is transferred, and ends the command with those bits; one without a data field ends
/// it with MA and MD. N = 0 moves DTL bytes, else 128 &lt;&lt; N. A write runs as a read does, and leaves
/// a good sector with the command's data mark.
/// </para>
/// </remarks>
internal sealed class Upd765
{
    public const int MaxDrives = 2;

    private const byte MsrBusy = 0x10;
    private const byte MsrExecution = 0x20;
    private const byte MsrDataOut = 0x40;
    private const byte MsrRequest = 0x80;

    private const byte Sr0NotReady = 0x08;
    private const byte Sr0SeekEnd = 0x20;
    private const byte Sr0Abnormal = 0x40;
    private const byte Sr0InvalidCommand = 0x80;

    private const byte Sr1MissingAddressMark = 0x01;
    private const byte Sr1NotWritable = 0x02;
    private const byte Sr1NoData = 0x04;
    private const byte Sr1DataError = 0x20;
    private const byte Sr1EndOfCylinder = 0x80;

    private const byte Sr2MissingDataMark = 0x01;
    private const byte Sr2BadCylinder = 0x02;
    private const byte Sr2ScanNotSatisfied = 0x04;
    private const byte Sr2ScanHit = 0x08;
    private const byte Sr2WrongCylinder = 0x10;
    private const byte Sr2DataError = 0x20;
    private const byte Sr2ControlMark = 0x40;

    private const byte Sr3Unit = 0x01;
    private const byte Sr3Head = 0x04;
    private const byte Sr3TwoSides = 0x08;
    private const byte Sr3Track0 = 0x10;
    private const byte Sr3Ready = 0x20;
    private const byte Sr3WriteProtected = 0x40;

    private readonly DiskDrive[] _drives = [new(), new()];

    /* The command's bytes after the first, which the run moves on: HD/US, C, H, R, N, EOT, GPL, DTL */
    private readonly byte[] _dataRegister = new byte[9];
    private readonly byte[] _resultRegister = new byte[9];

    /* The cylinder of each drive, as the controller knows it */
    private readonly byte[] _presentCylinder = new byte[4];

    private byte _currentDrive;
    private byte _msr;
    private byte _sr3;
    private int _resultIndex;
    private int _commandLength;
    private int _commandResultLength;

    /* A seek or recalibrate ended, and SENSE INTERRUPT has not asked yet */
    private bool _seekInterrupt;
    private byte _senseSr0;
    private byte _senseCylinder;

    /* The running transfer: its sector in the drive's table, or -1, and where its bytes are */
    private int _sector;
    private int _sectorOffset;
    private int _transferOffset;
    private int _transferLength;

    /* The drive's DiskNumber when a write or a format started */
    private int _transferDisk;

    /* FORMAT's IDs: four bytes a sector */
    private readonly byte[] _formatIds = new byte[255 * 4];

    /* READ TRACK's place on the track */
    private int _trackPosition;

    /* What the command asked for */
    private byte _endSector;
    private bool _multiTrack;
    private bool _skip;
    private byte _scanType;

    private bool _scanEqual;
    private bool _scanNotMet;
    private byte _pendingSr1;
    private byte _pendingSr2;
    private bool _stopAfterSector;

    /// <summary>Creates the controller with 0, 1 or 2 drives, after a reset.</summary>
    public Upd765(int driveCount)
    {
        DriveCount = driveCount;
        Reset();
    }

    /// <summary>The drives. Without one, the machine has no controller: its ports read $FF.</summary>
    public int DriveCount { get; }

    private DiskDrive Current => _drives[_currentDrive];

    /// <summary>A drive's state, for the machine and the tests.</summary>
    public DiskDrive Drive(int drive) => _drives[drive];

    // ------------------------------------------------------------------------------------------
    // The controller's state, for the tests

    public byte MainStatus => ReadMainStatusRegister();

    public byte Sr0 { get; private set; }

    public byte Sr1 { get; private set; }

    public byte Sr2 { get; private set; }

    public byte Sr3
    {
        get
        {
            UpdateSr3();
            return _sr3;
        }
    }

    public Upd765Phase Phase { get; private set; }

    public Upd765Command Command { get; private set; }

    public byte CommandRegister { get; private set; }

    public int CommandBytesReceived { get; private set; }

    public int CurrentDrive => _currentDrive;

    public int ResultBytesLeft { get; private set; }

    /* What SPECIFY set: in the C core too, nothing uses them, as a seek and a load take no time */
    public byte StepRate { get; private set; }

    public byte HeadUnloadTime { get; private set; }

    public byte HeadLoadTime { get; private set; }

    public bool NonDmaMode { get; private set; }

    // ------------------------------------------------------------------------------------------

    /* spp3eFdcSelectDriveInternal, and SR3 after it (spp3eFdcSelectDrive) */
    public void SelectDrive(int driveIndex, int head)
    {
        _currentDrive = driveIndex < DriveCount ? (byte)driveIndex : (byte)0;
        for (var i = 0; i < MaxDrives; i++)
        {
            var drive = _drives[i];
            drive.Selected = i == _currentDrive && i < DriveCount;
            if (drive.Selected)
            {
                drive.HeadLoaded = drive.HasDisk;
                drive.CurrentHead = drive.HasTwoHeads ? (byte)(head & 0x01) : (byte)0;
            }
            else
            {
                drive.HeadLoaded = false;
            }
        }
        UpdateSr3();
    }

    private void UpdateSr3()
    {
        var drive = Current;
        _sr3 = (byte)(
            (_currentDrive != 0 ? Sr3Unit : 0)
            | (drive.CurrentHead != 0 ? Sr3Head : 0)
            | (drive.HasTwoHeads ? Sr3TwoSides : 0)
            | (drive.Track0 ? Sr3Track0 : 0)
            | (drive.Ready ? Sr3Ready : 0)
            | (!drive.HasDisk || drive.WriteProtected ? Sr3WriteProtected : 0));
    }

    private void IdentifyCommand(byte command)
    {
        CommandRegister = command;
        (Command, _commandLength, _commandResultLength) = command switch
        {
            _ when (command & 0x1f) is 0x06 or 0x0c => (Upd765Command.ReadData, 8, 7),
            _ when (command & 0x9f) == 0x02 => (Upd765Command.ReadTrack, 8, 7),
            0x07 => (Upd765Command.Recalibrate, 1, 0),
            0x0f => (Upd765Command.Seek, 2, 0),
            _ when (command & 0x3f) is 0x05 or 0x09 => (Upd765Command.WriteData, 8, 7),
            _ when (command & 0x1f) is 0x11 or 0x19 or 0x1d => (Upd765Command.Scan, 8, 7),
            _ when (command & 0xbf) == 0x0a => (Upd765Command.ReadId, 1, 7),
            _ when (command & 0xbf) == 0x0d => (Upd765Command.WriteId, 5, 7),
            0x08 => (Upd765Command.SenseInterrupt, 0, 2),
            0x03 => (Upd765Command.Specify, 2, 0),
            0x04 => (Upd765Command.SenseDrive, 1, 1),
            _ => (Upd765Command.Invalid, 0, 1),
        };
    }

    /* spp3eFdcLoadResult and spp3eFdcCompleteCommand */
    private void CompleteCommand()
    {
        CommandBytesReceived = 0;
        ResultBytesLeft = _commandResultLength;
        _resultIndex = 0;
        if (ResultBytesLeft > 0)
        {
            Phase = Upd765Phase.Result;
            _msr = MsrRequest | MsrDataOut | MsrBusy;
        }
        else
        {
            Phase = Upd765Phase.Command;
            _msr = MsrRequest;
        }
    }

    /* The command's HD and US bits: US1 is not wired, so units 2 and 3 are 0 and 1 again */
    private void SelectFromHdUs(byte value) =>
        SelectDrive((value & 0x01) != 0 && DriveCount > 1 ? 1 : 0, (value >> 2) & 0x01);

    private int HeadAddress() => ((Current.CurrentHead & 0x01) << 2) | _currentDrive;

    /* The bytes one sector's transfer moves: 128 << N, or DTL when N = 0 */
    private int TransferSize()
    {
        var n = _dataRegister[4];
        if (n == 0)
        {
            var dtl = _dataRegister[7];
            return dtl is 0 or > 128 ? 128 : dtl;
        }
        return DskFile.NominalSectorLength(n);
    }

    /* Ends a read, write, scan or format with its result (spp3eFdcFinishRw, spp3eFdcBuildRwResult) */
    private void FinishRw(int interruptCode, int sr1, int sr2)
    {
        _sector = -1;
        Sr0 = (byte)(interruptCode | HeadAddress());
        Sr1 = (byte)sr1;
        Sr2 = (byte)sr2;
        _resultRegister[0] = Sr0;
        _resultRegister[1] = Sr1;
        _resultRegister[2] = Sr2;
        _dataRegister.AsSpan(1, 4).CopyTo(_resultRegister.AsSpan(3));
        CompleteCommand();
    }

    /* The table index of the sector the command's C, H, R, N name on the track, or -1 and the error bits */
    private int FindSector(out byte sr1, out byte sr2)
    {
        sr1 = 0;
        sr2 = 0;
        var drive = Current;
        if (!drive.TryGetCurrentTrack(out var track))
        {
            sr1 = Sr1MissingAddressMark;
            return -1;
        }
        var (c, h, r, n) = (_dataRegister[1], _dataRegister[2], _dataRegister[3], _dataRegister[4]);
        for (var k = 0; k < track.SectorCount; k++)
        {
            var position = (drive.Rotation + k) % track.SectorCount;
            var index = track.FirstSector + position;
            ref readonly var sector = ref drive.SectorAt(index);
            if (sector.C == c && sector.H == h && sector.R == r && sector.N == n)
            {
                drive.Rotation = (position + 1) % track.SectorCount;
                sr2 = 0;
                return index;
            }
            if (sector.R == r && sector.C != c)
            {
                sr2 |= Sr2WrongCylinder;
                if (sector.C == 0xff)
                {
                    sr2 |= Sr2BadCylinder;
                }
            }
        }
        sr1 = Sr1NoData;
        return -1;
    }

    /* Where a sector's transfer reads from: a weak sector gives another copy each time */
    private int CopyOffset(in DiskSectorEntry sector) =>
        sector.Copies <= 1 ? sector.Offset : sector.Offset + (Current.WeakCounter++ % sector.Copies * sector.Length);

    private bool IsReadDeleted => (CommandRegister & 0x1f) == 0x0c;

    private bool IsWriteDeleted => (CommandRegister & 0x3f) == 0x09;

    /* Moves a run to its next sector, on side 1 with MT; false past the end, when it names the next cylinder */
    private bool AdvanceRecord()
    {
        if (_dataRegister[3] != _endSector)
        {
            _dataRegister[3]++;
            return true;
        }
        var drive = Current;
        if (_multiTrack && drive.CurrentHead == 0 && drive.HasTwoHeads)
        {
            drive.CurrentHead = 1;
            _dataRegister[0] |= 0x04;
            _dataRegister[2] ^= 0x01;
            _dataRegister[3] = 1;
            return true;
        }
        if (_multiTrack && drive.CurrentHead != 0)
        {
            _dataRegister[2] ^= 0x01;
        }
        _dataRegister[1]++;
        _dataRegister[3] = 1;
        return false;
    }

    /* Starts the transfer of a run's next sector, or ends the command */
    private void StartSector()
    {
        while (true)
        {
            var index = FindSector(out var sr1, out var sr2);
            if (index < 0)
            {
                FinishRw(Sr0Abnormal, sr1 | _pendingSr1, sr2 | _pendingSr2);
                return;
            }
            ref readonly var sector = ref Current.SectorAt(index);
            if (Command == Upd765Command.WriteData)
            {
                _sector = index;
                _sectorOffset = 0;
                _transferOffset = sector.Offset;
                _transferLength = TransferSize();
                _msr = MsrRequest | MsrBusy | MsrExecution;
                return;
            }
            // No data field: the ID is there, the data mark is not.
            if ((sector.St2 & Sr2MissingDataMark) != 0)
            {
                FinishRw(Sr0Abnormal, Sr1MissingAddressMark, Sr2MissingDataMark);
                return;
            }
            var deleted = (sector.St2 & Sr2ControlMark) != 0;
            if (Command == Upd765Command.ReadData && deleted != IsReadDeleted)
            {
                _pendingSr2 |= Sr2ControlMark;
                if (_skip)
                {
                    if (!AdvanceRecord())
                    {
                        FinishRw(Sr0Abnormal, Sr1EndOfCylinder | _pendingSr1, _pendingSr2);
                        return;
                    }
                    continue;
                }
                _stopAfterSector = true;
            }
            _sector = index;
            _sectorOffset = 0;
            _transferOffset = CopyOffset(sector);
            _transferLength = TransferSize();
            _msr = (byte)(MsrRequest | MsrBusy | MsrExecution | (Command != Upd765Command.Scan ? MsrDataOut : 0));
            return;
        }
    }

    /* A sector's last byte went across: the command ends, or goes on with the next one */
    private void SectorDone()
    {
        if (Command == Upd765Command.WriteData)
        {
            SectorWritten();
            return;
        }
        ref readonly var sector = ref Current.SectorAt(_sector);
        if ((sector.St1 & Sr1DataError) != 0 && (sector.St2 & Sr2DataError) != 0)
        {
            FinishRw(Sr0Abnormal, Sr1DataError, Sr2DataError | _pendingSr2);
            return;
        }
        if (Command == Upd765Command.Scan && _scanEqual)
        {
            // A scan stops at the first sector that meets its condition.
            FinishRw(0, 0, _scanNotMet ? Sr2ScanNotSatisfied : Sr2ScanHit);
            return;
        }
        if (_stopAfterSector)
        {
            AdvanceRecord();
            FinishRw(0, _pendingSr1, _pendingSr2);
            return;
        }
        if (!AdvanceRecord())
        {
            FinishRw(
                Sr0Abnormal,
                Sr1EndOfCylinder | _pendingSr1,
                _pendingSr2 | (Command == Upd765Command.Scan ? Sr2ScanNotSatisfied : 0));
            return;
        }
        if (Command == Upd765Command.Scan)
        {
            _scanEqual = false;
            _scanNotMet = false;
        }
        StartSector();
    }

    private void SectorWritten()
    {
        if (Current.DiskNumber != _transferDisk)
        {
            FinishRw(Sr0Abnormal | Sr0NotReady, 0, 0);
            return;
        }
        Current.SectorWritten(_sector, IsWriteDeleted ? Sr2ControlMark : (byte)0);
        if (AdvanceRecord())
        {
            StartSector();
        }
        else
        {
            FinishRw(Sr0Abnormal, Sr1EndOfCylinder, 0);
        }
    }

    /* READ TRACK: the sectors in their physical order from the index hole, whatever their IDs */
    private void StartTrackSector()
    {
        var drive = Current;
        if (!drive.TryGetCurrentTrack(out var track))
        {
            FinishRw(Sr0Abnormal, Sr1MissingAddressMark, 0);
            return;
        }
        if (_trackPosition >= track.SectorCount || _trackPosition >= _endSector)
        {
            FinishRw(Sr0Abnormal, Sr1EndOfCylinder | _pendingSr1, _pendingSr2);
            return;
        }
        var index = track.FirstSector + _trackPosition;
        ref readonly var sector = ref drive.SectorAt(index);
        if (sector.C != _dataRegister[1] || sector.H != _dataRegister[2] || sector.R != _dataRegister[3] || sector.N != _dataRegister[4])
        {
            _pendingSr1 |= Sr1NoData;
        }
        _sector = index;
        _sectorOffset = 0;
        _transferOffset = sector.Offset;
        _transferLength = TransferSize();
        _msr = MsrRequest | MsrDataOut | MsrBusy | MsrExecution;
    }

    /* A byte of the running sector: past what the dump stored, the disk gives 0 */
    private byte SectorByte(int position)
    {
        var drive = Current;
        return position < drive.SectorAt(_sector).Length ? drive.DataAt(_transferOffset + position) : (byte)0;
    }

    /* FORMAT A TRACK (WRITE ID): lays the received IDs on the track under the head */
    private void FormatTrack()
    {
        var drive = Current;
        if (drive.DiskNumber != _transferDisk)
        {
            FinishRw(Sr0Abnormal | Sr0NotReady, 0, 0);
            return;
        }
        var ids = _formatIds.AsSpan(0, _transferLength);
        if (!drive.FormatTrack(ids, _dataRegister[1], _dataRegister[3], _dataRegister[4]))
        {
            FinishRw(Sr0Abnormal, Sr1NoData, 0);
            return;
        }
        if (ids.Length > 0)
        {
            // The result's C, H, R, N are the last ID laid down.
            ids[^4..].CopyTo(_dataRegister.AsSpan(1));
        }
        FinishRw(0, 0, 0);
    }

    private void ExecuteCommand()
    {
        Phase = Upd765Phase.Execution;
        _msr = (byte)((_msr & ~MsrRequest) | (NonDmaMode ? MsrExecution : 0));
        if (Command is not (Upd765Command.SenseInterrupt or Upd765Command.Specify or Upd765Command.Invalid))
        {
            SelectFromHdUs(_dataRegister[0]);
        }

        var drive = Current;
        _pendingSr1 = 0;
        _pendingSr2 = 0;
        _stopAfterSector = false;
        switch (Command)
        {
            case Upd765Command.Specify:
                StepRate = (byte)(16 - (_dataRegister[0] >> 4));
                HeadUnloadTime = (byte)((_dataRegister[0] & 0x0f) * 16);
                HeadLoadTime = (byte)(_dataRegister[1] >> 1);
                NonDmaMode = (_dataRegister[1] & 0x01) != 0;
                CompleteCommand();
                break;
            case Upd765Command.SenseDrive:
                _resultRegister[0] = (_dataRegister[0] & 0x01) != 0 && DriveCount < 2 ? (byte)0 : _sr3;
                CompleteCommand();
                break;
            case Upd765Command.SenseInterrupt:
                if (!_seekInterrupt)
                {
                    _senseSr0 = Sr0InvalidCommand;
                    _senseCylinder = _presentCylinder[_currentDrive];
                }
                _resultRegister[0] = _senseSr0;
                _resultRegister[1] = _senseCylinder;
                _seekInterrupt = false;
                CompleteCommand();
                break;
            case Upd765Command.Seek:
            case Upd765Command.Recalibrate:
                drive.StepTo(Command == Upd765Command.Seek ? _dataRegister[1] : 0);
                _presentCylinder[_currentDrive] = drive.CurrentCylinder;
                Sr0 = (byte)(Sr0SeekEnd | _currentDrive);
                _senseSr0 = Sr0;
                _senseCylinder = drive.CurrentCylinder;
                _seekInterrupt = true;
                CompleteCommand();
                break;
            case Upd765Command.ReadId:
                ReadId(drive);
                break;
            case Upd765Command.ReadData:
            case Upd765Command.WriteData:
            case Upd765Command.Scan:
            case Upd765Command.ReadTrack:
                _multiTrack = (CommandRegister & 0x80) != 0 && Command != Upd765Command.ReadTrack;
                _skip = (CommandRegister & 0x20) != 0;
                _endSector = _dataRegister[5];
                _scanType = (byte)(CommandRegister & 0x1f);
                _scanEqual = false;
                _scanNotMet = false;
                if (!drive.Ready)
                {
                    FinishRw(Sr0Abnormal | Sr0NotReady, 0, 0);
                }
                else if (Command == Upd765Command.WriteData && drive.WriteProtected)
                {
                    FinishRw(Sr0Abnormal, Sr1NotWritable, 0);
                }
                else if (Command == Upd765Command.ReadTrack)
                {
                    _trackPosition = 0;
                    StartTrackSector();
                }
                else
                {
                    _transferDisk = drive.DiskNumber;
                    StartSector();
                }
                break;
            case Upd765Command.WriteId:
                if (!drive.Ready)
                {
                    FinishRw(Sr0Abnormal | Sr0NotReady, 0, 0);
                }
                else if (drive.WriteProtected)
                {
                    FinishRw(Sr0Abnormal, Sr1NotWritable, 0);
                }
                else
                {
                    // The IDs come next, four bytes a sector.
                    _transferDisk = drive.DiskNumber;
                    _sectorOffset = 0;
                    _transferLength = _dataRegister[2] * 4;
                    _msr = MsrRequest | MsrBusy | MsrExecution;
                    if (_transferLength == 0)
                    {
                        FormatTrack();
                    }
                }
                break;
            default:
                _resultRegister[0] = Sr0InvalidCommand;
                CompleteCommand();
                break;
        }
        UpdateSr3();
    }

    /* The next ID to pass under the head */
    private void ReadId(DiskDrive drive)
    {
        if (!drive.Ready)
        {
            FinishRw(Sr0Abnormal | Sr0NotReady, 0, 0);
            return;
        }
        if (!drive.TryGetCurrentTrack(out var track))
        {
            FinishRw(Sr0Abnormal, Sr1MissingAddressMark, 0);
            return;
        }
        var position = drive.Rotation % track.SectorCount;
        ref readonly var sector = ref drive.SectorAt(track.FirstSector + position);
        drive.Rotation = (position + 1) % track.SectorCount;
        _dataRegister[1] = sector.C;
        _dataRegister[2] = sector.H;
        _dataRegister[3] = sector.R;
        _dataRegister[4] = sector.N;
        FinishRw(0, 0, 0);
    }

    /// <summary>The machine's reset: the controller starts again, and the drives are empty.</summary>
    public void Reset()
    {
        _currentDrive = 0;
        _msr = MsrRequest;
        Sr0 = 0;
        Sr1 = 0;
        Sr2 = 0;
        Phase = Upd765Phase.Command;
        ResultBytesLeft = 0;
        _resultIndex = 0;
        Command = Upd765Command.Invalid;
        CommandRegister = 0;
        _commandLength = 0;
        CommandBytesReceived = 0;
        _commandResultLength = 0;
        _seekInterrupt = false;
        StepRate = 16;
        HeadUnloadTime = 240;
        HeadLoadTime = 254;
        NonDmaMode = true;
        _sector = -1;
        _sectorOffset = 0;
        _transferOffset = 0;
        _transferLength = 0;
        _trackPosition = 0;
        _endSector = 0;
        _multiTrack = false;
        _skip = false;
        _scanType = 0;
        _scanEqual = false;
        _scanNotMet = false;
        _pendingSr1 = 0;
        _pendingSr2 = 0;
        _stopAfterSector = false;
        Array.Clear(_dataRegister);
        Array.Clear(_resultRegister);
        Array.Clear(_presentCylinder);
        foreach (var drive in _drives)
        {
            drive.Reset();
        }
        SelectDrive(0, 0);
    }

    /// <summary>Port $2FFD.</summary>
    public byte ReadMainStatusRegister() => DriveCount == 0 ? (byte)0xff : _msr;

    /// <summary>A read of port $3FFD: a byte of the disk, or of a command's result.</summary>
    public byte ReadDataRegister()
    {
        if (DriveCount == 0 || (_msr & (MsrRequest | MsrDataOut)) != (MsrRequest | MsrDataOut))
        {
            return 0xff;
        }
        if (Phase == Upd765Phase.Execution && Command is Upd765Command.ReadData or Upd765Command.ReadTrack && _sector >= 0)
        {
            var data = SectorByte(_sectorOffset);
            if (++_sectorOffset >= _transferLength)
            {
                if (Command == Upd765Command.ReadTrack)
                {
                    _trackPosition++;
                    _dataRegister[3]++;
                    StartTrackSector();
                }
                else
                {
                    SectorDone();
                }
            }
            return data;
        }
        var result = _resultRegister[_resultIndex % 9];
        if (Phase == Upd765Phase.Result && ResultBytesLeft > 0)
        {
            _resultIndex++;
            if (--ResultBytesLeft == 0)
            {
                Phase = Upd765Phase.Command;
                _msr = MsrRequest;
            }
        }
        return result;
    }

    /// <summary>A write to port $3FFD: a byte of a command, or of the data it writes or compares.</summary>
    public void WriteDataRegister(byte value)
    {
        if (DriveCount == 0 || (_msr & (MsrRequest | MsrDataOut)) != MsrRequest)
        {
            return;
        }
        if (Phase == Upd765Phase.Execution)
        {
            switch (Command)
            {
                case Upd765Command.WriteData:
                    WriteByte(value);
                    break;
                case Upd765Command.Scan:
                    ScanByte(value);
                    break;
                case Upd765Command.WriteId:
                    _formatIds[_sectorOffset] = value;
                    if (++_sectorOffset >= _transferLength)
                    {
                        FormatTrack();
                    }
                    break;
            }
            return;
        }
        if (CommandBytesReceived == 0)
        {
            IdentifyCommand(value);
            _msr = MsrRequest | MsrBusy;
            if (_commandLength == 0)
            {
                ExecuteCommand();
                return;
            }
            CommandBytesReceived = 1;
        }
        else
        {
            _dataRegister[CommandBytesReceived - 1] = value;
            if (CommandBytesReceived >= _commandLength)
            {
                ExecuteCommand();
                return;
            }
            CommandBytesReceived++;
        }
    }

    /* WRITE DATA: what is past the bytes the dump stored has no place in the image */
    private void WriteByte(byte value)
    {
        var drive = Current;
        if (drive.DiskNumber == _transferDisk && _sectorOffset < drive.SectorAt(_sector).Length)
        {
            drive.SetDataAt(_transferOffset + _sectorOffset, value);
        }
        if (++_sectorOffset >= _transferLength)
        {
            SectorDone();
        }
    }

    /* SCAN: the machine's byte against the disk's; $FF from either side always matches */
    private void ScanByte(byte host)
    {
        var disk = SectorByte(_sectorOffset);
        if (disk != 0xff && host != 0xff && !_scanNotMet && !_scanEqual)
        {
            _scanNotMet = _scanType switch
            {
                0x11 => disk != host,
                0x19 => disk > host,
                _ => disk < host,
            };
        }
        if (++_sectorOffset >= _transferLength)
        {
            // The sector met the condition unless a byte said otherwise.
            _scanEqual = !_scanNotMet;
            _scanNotMet = false;
            SectorDone();
        }
    }

    /// <summary>$1FFD's bit 3: the motor of the selected drive.</summary>
    public void SetMotor(bool on)
    {
        if (DriveCount == 0)
        {
            return;
        }
        Current.SetMotor(on);
        UpdateSr3();
    }

    /// <summary>
    /// The end of a frame: the motors speed up or slow down. A frame at a higher clock is as many
    /// steps as its multiplier: +3DOS waits for the motor by the CPU's time, and would give up before
    /// a disk that keeps the frames' time is ready. The C core has no multiplier (plan, N4a).
    /// </summary>
    public void OnFrameCompleted(int clockMultiplier)
    {
        foreach (var drive in _drives)
        {
            for (var i = 0; i < clockMultiplier; i++)
            {
                drive.StepMotor();
            }
        }
        UpdateSr3();
    }
}
