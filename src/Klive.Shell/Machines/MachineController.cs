using System.Collections.Concurrent;
using Avalonia;
using Klive.Emulation;
using Klive.Emulation.Machines.Zx8081;
using Klive.Emulation.Media;
using Klive.Shell.Audio;

namespace Klive.Shell.Machines;

/// <summary>
/// Runs a machine on a thread of its own (ZX Spectrum 48K plan, R1-R4) and keeps the states and
/// rules of the toolbar's controls (R2), as the current Klive IDE's <c>MachineController.ts</c> does.
/// </summary>
/// <remarks>
/// <para>
/// The UI thread calls the commands; each changes <see cref="State"/> at once, so the controls follow
/// without waiting, and queues the work for the machine thread, which takes the queue between
/// frames. The machine thread runs one frame, hands its picture over (<see cref="Frames"/>), and
/// waits until the next frame's time: <see cref="IMachine.TactsInFrame"/> clock periods after the
/// last one's. A frame with a clock multiplier holds that many times the tacts in the same time.
/// </para>
/// <para>
/// What the machine thread reports reaches the UI through the post delegate, so the events come on
/// the UI thread. A report of a run that has been stopped or restarted since is dropped. A frame's
/// report goes through one post at a time: while it waits, newer frames only update it, so a busy
/// UI thread never builds up a queue of frames (performance plan, step 3).
/// </para>
/// <para>
/// The machine's sound goes to the audio output, if there is one: the machine makes its samples
/// at the device's rate, and each frame's go into the output's ring. The ring's queue nudges the
/// frame timing (<see cref="AudioRing.PaceFactor"/>), so the machine keeps the device's pace.
/// </para>
/// <para>
/// The machine can type by itself (<see cref="Type"/>): around each frame, the machine thread
/// presses and releases the keys of the keystrokes queued, which a stop or a restart drops.
/// </para>
/// <para>
/// A machine with a tape deck (<see cref="ITapeDeck"/>) gets its tapes through the controller
/// (ZX Spectrum 48K plan, T4): a tape stays in the deck over restarts, and plays from its start
/// after each. The deck's position comes back with each frame; a block a SAVE completed comes back
/// as the whole SAVE so far, a <c>.tzx</c> file (<see cref="TapeSaved"/>); a ZX81's SAVE comes back as its <c>.p</c> file. The controller keeps the
/// tape and puts it in again after each reset, as the current Klive IDE does: the 128K's reset
/// takes it out (ZX Spectrum 128K plan, T1a). The Spectrum's tape, the ZX81's and the ZX80's are kept apart
/// (<see cref="Klive.Emulation.Media.TapeSystem"/>), so each machine finds its own again.
/// </para>
/// <para>
/// A machine with floppy drives (<see cref="IDiskDrives"/>) gets its disks the same way (ZX
/// Spectrum +2A/+3 plan, R1): they stay in their drives over resets and model changes, with what the
/// machine wrote on them. A model with fewer drives leaves the others out until one has them again. The
/// machine thread collects what was written after each frame, and gives it to the disk's owner (D5).
/// The +3's disks and the Beta 128's have drives of their own (<see cref="DiskSlot"/>).
/// </para>
/// <para>
/// A machine with a cartridge port (<see cref="ICartridgePort"/>) gets its cartridge the same way too (ZX
/// Spectrum clones plan, U3). Its ROM looks for one only when it starts, so a cartridge that goes in or out
/// restarts a machine that runs or is paused.
/// </para>
/// <para>
/// The machine can be swapped for another (<see cref="SwitchMachine"/>, ZX Spectrum 128K plan, R1):
/// between frames, on the machine thread, with the frame, the clock, the picture's size, the sound
/// ring and the tape deck following.
/// </para>
/// </remarks>
public sealed class MachineController : IDisposable
{
    /* How many frames late the machine may fall before it stops catching up and keeps the pace from now */
    private const int MaxLagFrames = 5;

    /* The machine thread's machine, its deck and the sound's ring: SwitchMachine changes them there */
    private IMachine _machine;
    private readonly IFrameClock _clock;
    private readonly Action<Action> _post;
    private readonly ConcurrentQueue<Action> _commands = new();
    private readonly AutoResetEvent _wake = new(false);
    private readonly Thread? _thread;
    private readonly IDisposable? _ownedClock;
    private readonly IAudioOutput? _audio;
    private volatile AudioRing? _ring;
    private ITapeDeck? _deck;
    private IDiskDrives? _drives;
    private ICartridgePort? _port;
    private volatile float _gain = (float)SoundLevels.High;

    /* The machine thread's own state: only it reads and writes these */
    private bool _running;
    private bool _exit;
    private int _threadRun;
    private long _nextFrameTime;
    private bool _paceFromNow;
    private readonly Queue<KeySequence> _sequences = new();
    private KeySequence? _sequence;
    private int _strokeIndex;
    private bool _strokeReady;
    private int _strokeWait;
    private int _strokeDelay;
    private int _strokeHold;
    private bool _strokeDown;
    private int _savedRevision;
    private long _threadMeasuredFrames;
    private double _threadAverageMilliseconds;
    private int _threadClockMultiplier = 1;
    private bool _threadFastLoad = true;
    private readonly IReadOnlyList<TapeDataBlock>?[] _threadTapes = new IReadOnlyList<TapeDataBlock>?[_tapeSystems];
    private readonly KeptDisk?[] _threadDisks = new KeptDisk?[DiskSlots];
    private DckBank? _threadCartridge;

    /* The tapes as the UI knows them, by system */
    private readonly KeptTape?[] _tapes = new KeptTape?[_tapeSystems];

    /* The disks as the UI knows them, by slot; a drive the model has not keeps its disk */
    private readonly MachineDisk?[] _disks = new MachineDisk?[DiskSlots];

    /* The cartridge's name as the UI knows it; a model without the port keeps it */
    private string? _cartridge;

    private static readonly int _tapeSystems = Enum.GetValues<TapeSystem>().Length;

    /// <summary>The most floppy drives a machine has: A: and B:.</summary>
    public const int MaxDrives = 2;

    /// <summary>The frames a keystroke waits for the machine to come to <see cref="Keystroke.After"/>: ten seconds.</summary>
    public const int MaxKeystrokeWait = 500;

    /// <summary>The slots of <see cref="DiskSlot"/>: the drives of every disk system.</summary>
    public const int DiskSlots = 2 * MaxDrives;

    /// <summary>
    /// The place of a drive's disk among all the disks kept: the +3's and the Beta 128's are apart, so
    /// a machine of one system finds its own disks after one of the other (ZX Spectrum clones plan, U2).
    /// </summary>
    public static int DiskSlot(DiskSystem system, int drive) => ((int)system * MaxDrives) + drive;

    /*
     * The newest frame's report (performance plan, step 3). The machine thread writes it under the
     * lock after each frame and posts `_applyReport` only when no post is pending, so a busy UI
     * thread gets one post, which reads the newest report, instead of a queue of them. Nothing
     * here allocates per frame.
     */
    private readonly Lock _reportLock = new();
    private readonly Action _applyReport;
    private FrameReport _report;
    private int _reportPending;

    /* The UI's run: a report of an older one is dropped */
    private int _run;
    private bool _disposed;

    /// <summary>Creates the controller of <paramref name="machine"/> and starts its thread.</summary>
    /// <param name="machine">The machine; from now on only the machine thread touches it.</param>
    /// <param name="post">Runs an action on the UI thread, later.</param>
    /// <param name="clock">The clock; the real one if omitted.</param>
    /// <param name="audio">Where the sound goes; none if omitted.</param>
    public MachineController(IMachine machine, Action<Action> post, IFrameClock? clock = null, IAudioOutput? audio = null)
        : this(machine, post, clock ?? new SystemFrameClock(), startThread: true, audio)
    {
        // The controller frees a clock it made: the Windows clock holds a timer.
        _ownedClock = clock is null ? _clock as IDisposable : null;
    }

    /* Without a thread, the tests turn the machine thread's loop by hand (RunIteration) */
    internal MachineController(IMachine machine, Action<Action> post, IFrameClock clock, bool startThread, IAudioOutput? audio = null)
    {
        _machine = machine ?? throw new ArgumentNullException(nameof(machine));
        _post = post ?? throw new ArgumentNullException(nameof(post));
        _clock = clock ?? throw new ArgumentNullException(nameof(clock));
        _applyReport = ApplyReport;
        Machine = machine;
        BaseClockFrequency = machine.BaseClockFrequency;
        TactsInFrame = machine.TactsInFrame;
        ScreenWidth = machine.ScreenWidth;
        ScreenHeight = machine.ScreenHeight;
        PixelAspectRatio = machine.PixelAspectRatio;
        _deck = machine as ITapeDeck;
        TapeSystem = _deck?.TapeSystem;
        _drives = machine as IDiskDrives;
        DriveCount = _drives?.DriveCount ?? 0;
        CanBootDisk = TrdosBoot.CanBoot(machine);
        _port = machine as ICartridgePort;
        HasCartridgePort = _port?.HasCartridgePort == true;
        if (_deck is not null)
        {
            _deck.FastLoad = true;
        }
        if (audio is not null)
        {
            _audio = audio;
            machine.SetAudioSampleRate(audio.SampleRate);
            _ring = audio.CreateRing((double)audio.SampleRate * TactsInFrame / BaseClockFrequency);
        }
        if (startThread)
        {
            _thread = new Thread(ThreadLoop) { IsBackground = true, Name = "Klive machine" };
            _thread.Start();
        }
    }

    /// <summary>Raised on the UI thread after the state changed.</summary>
    public event EventHandler? StateChanged;

    /// <summary>
    /// Raised on the UI thread after the machine completed one or more frames: while the UI
    /// thread is busy, the frames it missed come as one report (performance plan, step 3).
    /// </summary>
    public event EventHandler? FrameCompleted;

    /// <summary>
    /// Raised on the UI thread when a SAVE completed a block: the SAVE's blocks so far as a
    /// <c>.tzx</c> file, named after its header (T3).
    /// </summary>
    public event EventHandler<TapeSavedEventArgs>? TapeSaved;

    /// <summary>Raised on the UI thread when the tape, or where it plays, changed.</summary>
    public event EventHandler? TapeChanged;

    /// <summary>Raised on the UI thread when a drive's disk, its protection or the number of drives changed.</summary>
    public event EventHandler? DisksChanged;

    /// <summary>Raised on the UI thread when the cartridge changed, or whether the machine has a port for one.</summary>
    public event EventHandler? CartridgeChanged;

    /// <summary>
    /// Raised on the UI thread after <see cref="Configure"/> changed the machine, or the clock
    /// multiplier changed: the clock, the frame and the picture's size may differ now.
    /// </summary>
    public event EventHandler? Configured;

    /// <summary>Raised on the UI thread when <see cref="ProgramCounter"/> was read: at a pause and at a stop.</summary>
    public event EventHandler? ProgramCounterChanged;

    /// <summary>The machine's state.</summary>
    public MachineState State { get; private set; }

    /// <summary>
    /// The machine, as the UI knows it: <see cref="SwitchMachine"/> changes it at once, the machine
    /// thread at its next turn. Only the machine thread touches the machine; the UI may ask what it is.
    /// </summary>
    public IMachine Machine { get; private set; }

    /// <summary>Whether the machine has a tape deck.</summary>
    public bool HasTapeDeck => Machine is ITapeDeck;

    /// <summary>The tape's name in the deck, its file's name; <see langword="null"/> when there is none.</summary>
    public string? TapeName => Tape?.Name;

    /// <summary>The tape's blocks; 0 when there is no tape.</summary>
    public int TapeBlockCount => Tape?.BlockCount ?? 0;

    /// <summary>The tapes the machine's deck plays; <see langword="null"/> for a machine without one.</summary>
    public TapeSystem? TapeSystem { get; private set; }

    /// <summary>
    /// Whether the machine loads and runs the program in its deck by itself (<see cref="LoadAndRunTape"/>): a
    /// ZX80 or a ZX81.
    /// </summary>
    public bool CanLoadAndRunTape => Machine is Zx8081Machine;

    /// <summary>The block the tape plays or plays next, as last reported; <see cref="TapeBlockCount"/> at its end.</summary>
    public int TapeBlockIndex { get; private set; }

    /// <summary>The machine's floppy drives; 0 for a machine or a model without.</summary>
    public int DriveCount { get; private set; }

    /// <summary>The disks the machine's drives take; the +3's for a machine without drives, which has none.</summary>
    public DiskSystem DiskSystem => (Machine as IDiskDrives)?.DiskSystem ?? default;

    /// <summary>The disk in a drive, 0 for A:; <see langword="null"/> for an empty drive, or one the model has not.</summary>
    public MachineDisk? DiskIn(int drive) => drive >= 0 && drive < DriveCount ? _disks[DiskSlot(DiskSystem, drive)] : null;

    /// <summary>
    /// Whether the machine can boot a disk by itself (<see cref="BootDisk"/>): a Pentagon or a Scorpion with
    /// TR-DOS and the 128K's ROMs.
    /// </summary>
    public bool CanBootDisk { get; private set; }

    /// <summary>Whether the machine's model has a port for a cartridge.</summary>
    public bool HasCartridgePort { get; private set; }

    /// <summary>The cartridge's name, its file's; <see langword="null"/> for an empty port, or for a model without one.</summary>
    public string? CartridgeName => HasCartridgePort ? _cartridge : null;

    /// <summary>Fast loading (T2), on by default; it takes effect between frames.</summary>
    public bool FastLoad
    {
        get;
        set
        {
            field = value;
            Send(() =>
            {
                _threadFastLoad = value;
                _deck?.FastLoad = value;
            });
        }
    } = true;

    /// <summary>
    /// Whether the machine was started since it was made, or since <see cref="Configure"/> made it
    /// another machine; a stopped machine that was not shows "Not yet started".
    /// </summary>
    public bool HasStarted { get; private set; }

    /// <summary>The CPU's program counter, as read at the last pause or stop.</summary>
    public ushort ProgramCounter { get; private set; }

    /// <summary>Whether it was started with Debug rather than Run.</summary>
    public bool IsDebugging { get; private set; }

    /// <summary>The frames completed since the machine started, as last reported.</summary>
    public long FrameCount { get; private set; }

    /// <summary>The machine's time for the last frame, in milliseconds.</summary>
    public double LastFrameCpuMilliseconds { get; private set; }

    /// <summary>The machine's average time for a frame since it started, in milliseconds.</summary>
    public double AverageFrameCpuMilliseconds { get; private set; }

    /// <summary>
    /// The clock multiplier (ZX Spectrum 48K plan, U1): a frame holds this many times the tacts in
    /// the same time. It takes effect at the next frame.
    /// </summary>
    public int ClockMultiplier
    {
        get;
        set
        {
            field = value;
            Send(() =>
            {
                _threadClockMultiplier = value;
                _machine.TargetClockMultiplier = value;
            });
            Configured?.Invoke(this, EventArgs.Empty);
        }
    } = 1;

    /// <summary>The clock frequency with the multiplier, in Hz.</summary>
    public long ClockFrequency => (long)BaseClockFrequency * ClockMultiplier;

    /// <summary>
    /// The frame diagnostic (performance plan, step 1), or <see langword="null"/> while it is off:
    /// the machine thread records each frame into it, and the frame's report records its wait in
    /// the UI thread's queue.
    /// </summary>
    public FrameStatistics? Statistics { get; init; }

    /// <summary>The finished frames' pictures.</summary>
    public MachineFrames Frames { get; } = new();

    /// <summary>The machine's base clock frequency in Hz.</summary>
    public int BaseClockFrequency { get; private set; }

    /// <summary>The tacts of a frame at the base clock.</summary>
    public int TactsInFrame { get; private set; }

    /// <summary>The machine's picture's width in pixels.</summary>
    public int ScreenWidth { get; private set; }

    /// <summary>The machine's picture's height in pixels.</summary>
    public int ScreenHeight { get; private set; }

    /// <summary>A pixel's width against its height: <see cref="IMachine.PixelAspectRatio"/>.</summary>
    public double PixelAspectRatio { get; private set; }

    /// <summary>The machine's picture's size as it shows at the scale 1, with a unit for a pixel's height.</summary>
    public Size PictureSize => new(ScreenWidth * PixelAspectRatio, ScreenHeight);

    /// <summary>The ring the sound goes through; <see langword="null"/> without an audio output.</summary>
    public AudioRing? AudioRing => _ring;

    /// <summary>The sound level, from 0 (mute) to 1 (<see cref="SoundLevels"/>); it takes effect at the next frame.</summary>
    public double SoundLevel
    {
        get => _gain;
        set => _gain = (float)Math.Clamp(value, 0, 1);
    }

    /// <summary>A frame's time, in milliseconds.</summary>
    public double FrameMilliseconds => TactsInFrame * 1000.0 / BaseClockFrequency;

    /// <summary>
    /// Whether the machine is typing keystrokes by itself (<see cref="Type"/>): the sequences it
    /// was given and has not finished.
    /// </summary>
    public bool IsTyping => PendingSequences > 0;

    /* The tape in the machine's deck, as the UI knows it */
    private KeptTape? Tape => TapeSystem is { } system ? _tapes[(int)system] : null;

    /* The sequences typed and not finished yet, as the UI knows them */
    private int PendingSequences { get; set; }

    /// <summary>Whether Run and Debug can start it.</summary>
    public bool CanStart => State == MachineState.Stopped;

    /// <summary>Whether Pause can pause it.</summary>
    public bool CanPause => State == MachineState.Running;

    /// <summary>Whether Continue can go on.</summary>
    public bool IsPaused => State == MachineState.Paused;

    /// <summary>Whether Stop and Restart act.</summary>
    public bool CanStopOrRestart => State != MachineState.Stopped;

    /// <summary>Whether Step Into, Step Over and Step Out can step: not until the debugging plan (R2).</summary>
    public static bool CanStep => false;

    /// <summary>A line about the state, for the status bar: "Machine: running".</summary>
    public string StateText => State switch
    {
        MachineState.Running => IsDebugging ? "Machine: debugging" : "Machine: running",
        MachineState.Paused => "Machine: paused",
        _ => "Machine: stopped",
    };

    /// <summary>Starts the stopped machine from a hard reset; Debug runs as Run until the debugging plan (R2).</summary>
    public void Start(bool debug)
    {
        if (CanStart)
        {
            IsDebugging = debug;
            StartRun();
        }
    }

    /// <summary>Pauses the running machine after its current frame.</summary>
    public void Pause()
    {
        if (CanPause)
        {
            Send(() =>
            {
                _running = false;
                // The device's pause empties the ring at once; a frame finished after it is
                // dropped here, where no frame follows.
                _ring?.Reset();
                ReportProgramCounter();
            });
            Set(MachineState.Paused);
        }
    }

    /// <summary>Goes on from a pause, debugging or not.</summary>
    public void Continue(bool debug)
    {
        if (IsPaused)
        {
            IsDebugging = debug;
            Send(() =>
            {
                _running = true;
                _paceFromNow = true;
            });
            Set(MachineState.Running);
        }
    }

    /// <summary>Stops the machine; the next start is a hard reset.</summary>
    public void Stop()
    {
        if (CanStopOrRestart)
        {
            _run++;
            var run = _run;
            PendingSequences = 0;
            Send(() =>
            {
                _running = false;
                _threadRun = run;
                _ring?.Reset();
                ClearKeystrokes();
                ReportProgramCounter();
            });
            IsDebugging = false;
            Set(MachineState.Stopped);
        }
    }

    /// <summary>Stop, then Start: the machine runs again from a hard reset.</summary>
    public void Restart()
    {
        if (CanStopOrRestart)
        {
            StartRun();
        }
    }

    /// <summary>
    /// Starts the machine from a hard reset, whatever it does, and has it type what boots the disk in drive
    /// A: (ZX Spectrum clones plan, U2). Nothing without <see cref="CanBootDisk"/> or a disk.
    /// </summary>
    public void BootDisk()
    {
        if (CanBootDisk && DiskIn(0) is not null)
        {
            IsDebugging = false;
            StartRun();
            Type(TrdosBoot.Keystrokes);
        }
    }

    /// <summary>
    /// Starts the machine from a hard reset, whatever it does, and has it type what loads the program in its
    /// deck, and RUN once the ROM has loaded it (ZX80 and ZX81 plan, U2). Nothing without
    /// <see cref="CanLoadAndRunTape"/> or a tape.
    /// </summary>
    public void LoadAndRunTape()
    {
        if (CanLoadAndRunTape && TapeName is not null)
        {
            IsDebugging = false;
            StartRun();
            var hasZx81Rom = TapeSystem == Klive.Emulation.Media.TapeSystem.Zx81;
            Type(ZxProgramLoad.Load(hasZx81Rom));
            // A real-time load takes minutes: the user may type while RUN waits for its end.
            TypeSequence(ZxProgramLoad.Run(), when: null, inBackground: true);
        }
    }

    /// <summary>Presses or releases a key of the machine, between frames.</summary>
    public void SetKeyStatus(int key, bool down) => Send(() => _machine.SetKeyStatus(key, down));

    /// <summary>
    /// Has the running machine type <paramref name="keystrokes"/> by itself, frame by frame (K3),
    /// after the sequences given before. <paramref name="when"/>, if given, decides on the machine
    /// thread, as the sequence starts, whether it is typed at all: it may read the machine.
    /// </summary>
    public void Type(IReadOnlyList<Keystroke> keystrokes, Func<IMachine, bool>? when = null) =>
        TypeSequence(keystrokes, when, inBackground: false);

    /* A sequence in the background is not one the machine is typing (IsTyping), so the user's clicks go on */
    private void TypeSequence(IReadOnlyList<Keystroke> keystrokes, Func<IMachine, bool>? when, bool inBackground)
    {
        ArgumentNullException.ThrowIfNull(keystrokes);
        if (State != MachineState.Running || keystrokes.Count == 0)
        {
            return;
        }
        if (!inBackground)
        {
            PendingSequences++;
        }
        var sequence = new KeySequence(keystrokes, when, _run, inBackground);
        Send(() => _sequences.Enqueue(sequence));
    }

    /// <summary>
    /// Puts a tape of the machine's <see cref="TapeSystem"/> in the deck, at its start: <paramref name="name"/> is
    /// its file's name.
    /// </summary>
    public void InsertTape(string name, IReadOnlyList<TapeDataBlock> blocks)
    {
        ArgumentNullException.ThrowIfNull(name);
        ArgumentNullException.ThrowIfNull(blocks);
        if (TapeSystem is not { } system)
        {
            return;
        }
        _tapes[(int)system] = new KeptTape(name, blocks.Count);
        TapeBlockIndex = 0;
        Send(() =>
        {
            _threadTapes[(int)system] = blocks;
            if (_deck is { } deck && deck.TapeSystem == system)
            {
                deck.InsertTape(blocks);
            }
        });
        TapeChanged?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>Starts the tape again from its first block.</summary>
    public void RewindTape()
    {
        if (TapeName is not null)
        {
            TapeBlockIndex = 0;
            Send(() => _deck?.RewindTape());
            TapeChanged?.Invoke(this, EventArgs.Empty);
        }
    }

    /// <summary>Takes the tape out of the deck.</summary>
    public void EjectTape()
    {
        if (TapeName is not null && TapeSystem is { } system)
        {
            _tapes[(int)system] = null;
            TapeBlockIndex = 0;
            Send(() =>
            {
                _threadTapes[(int)system] = null;
                if (_deck is { } deck && deck.TapeSystem == system)
                {
                    deck.EjectTape();
                }
            });
            TapeChanged?.Invoke(this, EventArgs.Empty);
        }
    }

    /// <summary>
    /// Puts a disk in a drive, in place of the one in it (ZX Spectrum +2A/+3 plan, R1). A disk the
    /// drive cannot hold is a <see cref="DiskFormatException"/>, and the drive keeps its own.
    /// </summary>
    /// <param name="drive">The drive: 0 for A:.</param>
    /// <param name="name">Its file's name.</param>
    /// <param name="disk">The disk.</param>
    /// <param name="writeProtected">Whether it is write-protected.</param>
    /// <param name="written">Gets what the machine writes on it, on the machine thread, frame by frame (D5): it must not wait.</param>
    /// <param name="savesChanges">Whether its file gets them, for <see cref="MachineDisk.SavesChanges"/>.</param>
    public void InsertDisk(
        int drive, string name, DiskImage disk, bool writeProtected, Action<DiskChanges>? written = null, bool savesChanges = true)
    {
        ArgumentNullException.ThrowIfNull(name);
        ArgumentNullException.ThrowIfNull(disk);
        ArgumentOutOfRangeException.ThrowIfNegative(drive);
        ArgumentOutOfRangeException.ThrowIfGreaterThanOrEqual(drive, DriveCount);
        (Machine as IDiskDrives)?.CheckDisk(disk);
        var (system, slot) = (DiskSystem, DiskSlot(DiskSystem, drive));
        _disks[slot] = new MachineDisk(name, writeProtected, savesChanges);
        Send(() =>
        {
            CollectDiskChanges();
            _threadDisks[slot] = new KeptDisk(disk, writeProtected, written);
            if (HasDrive(system, drive))
            {
                InsertKeptDisk(drive);
            }
        });
        DisksChanged?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>Takes the disk out of a drive.</summary>
    public void EjectDisk(int drive)
    {
        if (DiskIn(drive) is null)
        {
            return;
        }
        var (system, slot) = (DiskSystem, DiskSlot(DiskSystem, drive));
        _disks[slot] = null;
        Send(() =>
        {
            CollectDiskChanges();
            _threadDisks[slot] = null;
            if (HasDrive(system, drive))
            {
                _drives!.EjectDisk(drive);
            }
        });
        DisksChanged?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>Sets or clears the write protection of the disk in a drive.</summary>
    public void SetDiskWriteProtected(int drive, bool value)
    {
        if (DiskIn(drive) is not { } disk || disk.WriteProtected == value)
        {
            return;
        }
        var (system, slot) = (DiskSystem, DiskSlot(DiskSystem, drive));
        _disks[slot] = disk with { WriteProtected = value };
        Send(() =>
        {
            if (_threadDisks[slot] is { } kept)
            {
                _threadDisks[slot] = kept with { WriteProtected = value };
            }
            if (HasDrive(system, drive))
            {
                _drives!.SetDiskWriteProtected(drive, value);
            }
        });
        DisksChanged?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>The disk in a drive has another file now, which gets its changes; the machine sees nothing of it.</summary>
    public void SetDiskFile(int drive, string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        if (DiskIn(drive) is { } disk)
        {
            _disks[DiskSlot(DiskSystem, drive)] = disk with { Name = name, SavesChanges = true };
            DisksChanged?.Invoke(this, EventArgs.Empty);
        }
    }

    /// <summary>
    /// Puts a cartridge in the machine's port, in place of the one in it (ZX Spectrum clones plan, U3). A
    /// machine that runs or is paused restarts, so its ROM finds it.
    /// </summary>
    /// <param name="name">Its file's name.</param>
    /// <param name="cartridge">The cartridge.</param>
    public void InsertCartridge(string name, DckBank cartridge)
    {
        ArgumentNullException.ThrowIfNull(name);
        ArgumentNullException.ThrowIfNull(cartridge);
        if (HasCartridgePort)
        {
            ChangeCartridge(name, cartridge);
        }
    }

    /// <summary>Takes the cartridge out of the port; a machine that runs or is paused restarts without it.</summary>
    public void EjectCartridge()
    {
        if (CartridgeName is not null)
        {
            ChangeCartridge(null, null);
        }
    }

    private void ChangeCartridge(string? name, DckBank? cartridge)
    {
        _cartridge = name;
        Send(() =>
        {
            _threadCartridge = cartridge;
            _port?.InsertCartridge(cartridge);
        });
        Restart();
        CartridgeChanged?.Invoke(this, EventArgs.Empty);
    }

    /// <summary>
    /// Waits until the machine thread did what was asked of it so far, so a disk taken out has given
    /// its last changes: a frame's time at most. False if it did not within <paramref name="timeout"/>.
    /// </summary>
    public bool WaitForCommands(TimeSpan timeout)
    {
        if (_disposed)
        {
            return true;
        }
        // Not disposed: after a timeout the machine thread still sets it.
        var done = new ManualResetEventSlim();
        Send(done.Set);
        return done.Wait(timeout);
    }

    /// <summary>
    /// Changes the machine on the machine thread, between frames: <paramref name="change"/> may set
    /// its options or power it on as another model (U1). With <paramref name="newMachine"/>, the
    /// change makes it another machine, as the current Klive IDE makes a new one for another model:
    /// a machine that runs or is paused stops, its picture goes, and it waits to be started
    /// (<see cref="HasStarted"/>). The clock, the frame and the picture's size are read again
    /// afterwards (<see cref="Configured"/>).
    /// </summary>
    public void Configure(Action<IMachine> change, bool newMachine = false)
    {
        ArgumentNullException.ThrowIfNull(change);
        if (newMachine)
        {
            HasStarted = false;
            Stop();
        }
        Send(() =>
        {
            if (newMachine)
            {
                KeepDisks();
            }
            change(_machine);
            if (newMachine)
            {
                // The 128K's and the +2A/+3's power-on sets the multiplier back to 1 and takes the
                // tape out (R1, T1a).
                _machine.TargetClockMultiplier = _threadClockMultiplier;
                InsertKeptTape();
                InsertKeptDisks();
                _port?.InsertCartridge(_threadCartridge);
                Frames.Clear();
            }
            var (clock, tacts) = (_machine.BaseClockFrequency, _machine.TactsInFrame);
            var (width, height, aspect) = (_machine.ScreenWidth, _machine.ScreenHeight, _machine.PixelAspectRatio);
            var driveCount = _drives?.DriveCount ?? 0;
            var tapeSystem = _deck?.TapeSystem;
            var canBoot = TrdosBoot.CanBoot(_machine);
            var hasPort = _port?.HasCartridgePort == true;
            _post(() =>
            {
                (BaseClockFrequency, TactsInFrame) = (clock, tacts);
                (ScreenWidth, ScreenHeight, PixelAspectRatio) = (width, height, aspect);
                if (driveCount != DriveCount || canBoot != CanBootDisk)
                {
                    DriveCount = driveCount;
                    CanBootDisk = canBoot;
                    DisksChanged?.Invoke(this, EventArgs.Empty);
                }
                SetTapeSystem(tapeSystem);
                SetHasCartridgePort(hasPort);
                Configured?.Invoke(this, EventArgs.Empty);
            });
        });
    }

    /// <summary>
    /// Runs <paramref name="machine"/> from now on, in place of the machine (ZX Spectrum 128K plan,
    /// R1, U1): as a change to another model, the machine that runs or is paused stops, its picture
    /// goes, and the new one waits to be started (<see cref="HasStarted"/>). It gets the sound's
    /// rate, the clock multiplier, fast loading, the tape, the disks and the cartridge; the sound's ring is made for its frame,
    /// and the clock, the frame and the picture's size are read again (<see cref="Configured"/>).
    /// </summary>
    /// <param name="machine">The machine, powered on; from now on only the machine thread touches it.</param>
    public void SwitchMachine(IMachine machine)
    {
        ArgumentNullException.ThrowIfNull(machine);
        HasStarted = false;
        Stop();
        var system = DiskSystem;
        Machine = machine;
        // At once, so no disk of the old machine's system shows in, or goes into, the new one's drives.
        var driveCount = (machine as IDiskDrives)?.DriveCount ?? 0;
        var canBoot = TrdosBoot.CanBoot(machine);
        if (driveCount != DriveCount || DiskSystem != system || canBoot != CanBootDisk)
        {
            DriveCount = driveCount;
            CanBootDisk = canBoot;
            DisksChanged?.Invoke(this, EventArgs.Empty);
        }
        SetHasCartridgePort((machine as ICartridgePort)?.HasCartridgePort == true);
        SetTapeSystem((machine as ITapeDeck)?.TapeSystem);
        Configure(_ =>
        {
            _machine = machine;
            _deck = machine as ITapeDeck;
            _drives = machine as IDiskDrives;
            _port = machine as ICartridgePort;
            _savedRevision = 0;
            if (_deck is { } deck)
            {
                deck.FastLoad = _threadFastLoad;
            }
            if (_audio is { } audio)
            {
                machine.SetAudioSampleRate(audio.SampleRate);
                // A new ring, as the frame may differ; the device reads the newest one.
                _ring = audio.CreateRing((double)audio.SampleRate * machine.TactsInFrame / machine.BaseClockFrequency);
            }
        }, newMachine: true);
    }

    /* Another system's machine, or another ROM of the ZX80, has its own tape in the deck */
    private void SetTapeSystem(TapeSystem? system)
    {
        if (TapeSystem != system)
        {
            TapeSystem = system;
            TapeBlockIndex = 0;
            TapeChanged?.Invoke(this, EventArgs.Empty);
        }
    }

    private void SetHasCartridgePort(bool value)
    {
        if (HasCartridgePort != value)
        {
            HasCartridgePort = value;
            CartridgeChanged?.Invoke(this, EventArgs.Empty);
        }
    }

    /// <summary>Ends the machine thread; the machine stops where it is.</summary>
    public void Dispose()
    {
        if (_disposed)
        {
            return;
        }
        _disposed = true;
        _commands.Enqueue(() => _exit = true);
        _wake.Set();
        _thread?.Join();
        _wake.Dispose();
        _ownedClock?.Dispose();
    }

    /* On the machine thread: where the machine stopped, for the UI */
    private void ReportProgramCounter()
    {
        var pc = _machine.ProgramCounter;
        _post(() =>
        {
            ProgramCounter = pc;
            ProgramCounterChanged?.Invoke(this, EventArgs.Empty);
        });
    }

    /* A start from Stopped and a restart both begin with a hard reset, as in the current Klive IDE */
    private void StartRun()
    {
        HasStarted = true;
        _run++;
        var run = _run;
        FrameCount = 0;
        LastFrameCpuMilliseconds = 0;
        AverageFrameCpuMilliseconds = 0;
        PendingSequences = 0;
        Send(() =>
        {
            ClearKeystrokes();
            KeepDisks();
            _machine.HardReset();
            // As in Configure: a reset may set the multiplier back, and take the tape and the disks out.
            _machine.TargetClockMultiplier = _threadClockMultiplier;
            InsertKeptTape();
            InsertKeptDisks();
            _threadRun = run;
            _threadMeasuredFrames = 0;
            _threadAverageMilliseconds = 0;
            _running = true;
            _paceFromNow = true;
        });
        Set(MachineState.Running);
    }

    /*
     * On the machine thread: the tape the user put in goes into the deck again, at its start. A tape in it of
     * another system goes: the ZX80's, when it gets the ZX81's ROM.
     */
    private void InsertKeptTape()
    {
        if (_deck is not { } deck)
        {
            return;
        }
        if (_threadTapes[(int)deck.TapeSystem] is { } tape)
        {
            deck.InsertTape(tape);
        }
        else if (deck.TapeBlocks.Count > 0)
        {
            deck.EjectTape();
        }
    }

    /* On the machine thread, before a reset: the disks with what the machine wrote on them */
    private void KeepDisks()
    {
        CollectDiskChanges();
        for (var drive = 0; drive < _drives?.DriveCount; drive++)
        {
            var slot = DiskSlot(_drives.DiskSystem, drive);
            if (_threadDisks[slot] is { } kept && _drives.GetDisk(drive) is { } disk)
            {
                _threadDisks[slot] = kept with { Disk = disk };
            }
        }
    }

    /* ... and after it: they go into their drives again (R1) */
    private void InsertKeptDisks()
    {
        for (var drive = 0; drive < _drives?.DriveCount; drive++)
        {
            InsertKeptDisk(drive);
        }
    }

    private void InsertKeptDisk(int drive)
    {
        if (_threadDisks[DiskSlot(_drives!.DiskSystem, drive)] is { } kept)
        {
            _drives.InsertDisk(drive, kept.Disk, kept.WriteProtected);
        }
    }

    /* Whether the machine thread's machine has the drive a command was for: it may be another by now */
    private bool HasDrive(DiskSystem system, int drive) => _drives?.DiskSystem == system && drive < _drives.DriveCount;

    /* On the machine thread, after each frame: allocates only when something was written (F3) */
    private void CollectDiskChanges()
    {
        for (var drive = 0; drive < _drives?.DriveCount; drive++)
        {
            if (_drives.TakeDiskChanges(drive) is { } changes)
            {
                _threadDisks[DiskSlot(_drives.DiskSystem, drive)]?.Written?.Invoke(changes);
            }
        }
    }

    /* Queues work for the machine thread; after Dispose there is none to do it */
    private void Send(Action command)
    {
        if (_disposed)
        {
            return;
        }
        _commands.Enqueue(command);
        _wake.Set();
    }

    private void Set(MachineState state)
    {
        // The device asks for samples only while the machine makes them; a pause empties the ring.
        if (state == MachineState.Running)
        {
            _audio?.Play();
        }
        else
        {
            _audio?.Pause();
        }
        State = state;
        StateChanged?.Invoke(this, EventArgs.Empty);
    }

    private void ThreadLoop()
    {
        while (!_exit)
        {
            if (!RunIteration() && !_exit)
            {
                _wake.WaitOne();
            }
        }
    }

    /*
     * One turn of the machine thread: the queued commands, then a frame if one is due, or a wait
     * until it is. False when there is nothing to do until the next command.
     */
    internal bool RunIteration()
    {
        while (_commands.TryDequeue(out var command))
        {
            command();
        }
        if (_exit || !_running)
        {
            return false;
        }

        var now = _clock.Now;
        // The machine's own values: a model's frame and clock may differ (U1).
        var frameTicks = _machine.TactsInFrame * _clock.Frequency / _machine.BaseClockFrequency;
        if (_paceFromNow || now - _nextFrameTime > MaxLagFrames * frameTicks)
        {
            _paceFromNow = false;
            _nextFrameTime = now;
        }
        if (now < _nextFrameTime)
        {
            _clock.WaitUntil(_nextFrameTime, _wake);
            return true;
        }

        BeforeFrameKeystroke();
        RunFrame(now - _nextFrameTime);
        AfterFrameKeystroke();
        // A2: the sound's queue lengthens or shortens the next frame a little.
        _nextFrameTime += _ring is null ? frameTicks : (long)(frameTicks * _ring.PaceFactor);
        return true;
    }

    /* The typed keystroke's keys go down before a frame, once its delay passed */
    private void BeforeFrameKeystroke()
    {
        while (_sequence is null && _sequences.TryDequeue(out var next))
        {
            if (next.When is { } when && !when(_machine))
            {
                Finished(next);
                continue;
            }
            _sequence = next;
            _strokeIndex = 0;
            BeginKeystroke();
        }
        if (_sequence is null || _strokeDown)
        {
            return;
        }
        if (!_strokeReady)
        {
            var keystroke = _sequence.Keystrokes[_strokeIndex];
            if (keystroke.After is { } after && !after(_machine))
            {
                if (--_strokeWait <= 0 || keystroke.GivesUp?.Invoke(_machine) == true)
                {
                    Finished(_sequence);
                    _sequence = null;
                }
                return;
            }
            _strokeReady = true;
        }
        if (_strokeDelay > 0)
        {
            _strokeDelay--;
            return;
        }
        SetKeys(_sequence.Keystrokes[_strokeIndex], true);
        _strokeDown = true;
    }

    /* ... and go up after its last frame; then the next keystroke begins */
    private void AfterFrameKeystroke()
    {
        if (_sequence is null || !_strokeDown || --_strokeHold > 0)
        {
            return;
        }
        SetKeys(_sequence.Keystrokes[_strokeIndex], false);
        _strokeDown = false;
        if (++_strokeIndex < _sequence.Keystrokes.Count)
        {
            BeginKeystroke();
            return;
        }
        Finished(_sequence);
        _sequence = null;
    }

    private void BeginKeystroke()
    {
        var keystroke = _sequence!.Keystrokes[_strokeIndex];
        _strokeReady = false;
        _strokeWait = keystroke.MaxWait;
        _strokeDelay = Math.Max(0, keystroke.Delay);
        _strokeHold = Math.Max(1, keystroke.Hold);
    }

    private void SetKeys(Keystroke keystroke, bool down)
    {
        foreach (var key in keystroke.Keys)
        {
            _machine.SetKeyStatus(key, down);
        }
    }

    /* A stop or a restart drops what is left to type, and lets go of its keys */
    private void ClearKeystrokes()
    {
        if (_sequence is not null && _strokeDown)
        {
            SetKeys(_sequence.Keystrokes[_strokeIndex], false);
        }
        _sequence = null;
        _strokeDown = false;
        _sequences.Clear();
    }

    private void Finished(KeySequence sequence) => _post(() =>
    {
        if (sequence.Run == _run && !sequence.InBackground && PendingSequences > 0)
        {
            PendingSequences--;
        }
    });

    /* `lateTicks`: how long after its time the frame starts */
    private void RunFrame(long lateTicks)
    {
        var statistics = Statistics;
        var allocated = statistics is null ? 0 : GC.GetAllocatedBytesForCurrentThread();
        var start = _clock.Now;
        _machine.ExecuteFrame();
        var ran = _clock.Now;
        var cpuMilliseconds = Milliseconds(ran - start);
        CollectDiskChanges();
        _ring?.Write(_machine.AudioSamples, _gain);
        var publishStart = _clock.Now;
        Frames.Publish(_machine);
        var publishMilliseconds = Milliseconds(_clock.Now - publishStart);
        _threadMeasuredFrames++;
        _threadAverageMilliseconds += (cpuMilliseconds - _threadAverageMilliseconds) / _threadMeasuredFrames;
        if (SavedTape() is { } saved)
        {
            PostSavedTape(saved.Name, saved.Contents);
        }
        bool post;
        lock (_reportLock)
        {
            post = _reportPending == 0;
            _reportPending = 1;
            _report = new FrameReport(
                _threadRun, _machine.Frames, cpuMilliseconds, _threadAverageMilliseconds,
                _deck?.TapeBlockIndex ?? 0, post ? _clock.Now : _report.PostedAt);
        }
        // Outside the lock: a post may run at once, as the tests' does.
        if (post)
        {
            _post(_applyReport);
        }
        statistics?.RecordMachineFrame(
            Milliseconds(lateTicks), cpuMilliseconds, publishMilliseconds,
            GC.GetAllocatedBytesForCurrentThread() - allocated);
    }

    /*
     * A file a SAVE wrote is the user's even after a stop. Rare, so it has a post of its own, in a
     * method of its own: a lambda in RunFrame would make its closure on every frame.
     */
    private void PostSavedTape(string name, byte[] contents) =>
        _post(() => TapeSaved?.Invoke(this, new TapeSavedEventArgs(name, contents)));

    /* On the UI thread: the newest frame's report, however many frames ran since the last one */
    private void ApplyReport()
    {
        FrameReport report;
        lock (_reportLock)
        {
            report = _report;
            _reportPending = 0;
        }
        Statistics?.RecordPostDelay(Milliseconds(_clock.Now - report.PostedAt));
        // A report of a run that has been stopped or restarted since is dropped.
        if (report.Run != _run)
        {
            return;
        }
        FrameCount = report.Frames;
        LastFrameCpuMilliseconds = report.LastMilliseconds;
        AverageFrameCpuMilliseconds = report.AverageMilliseconds;
        if (TapeName is not null && report.TapeBlock != TapeBlockIndex)
        {
            TapeBlockIndex = Math.Min(report.TapeBlock, TapeBlockCount);
            TapeChanged?.Invoke(this, EventArgs.Empty);
        }
        FrameCompleted?.Invoke(this, EventArgs.Empty);
    }

    private double Milliseconds(long ticks) => ticks * 1000.0 / _clock.Frequency;

    /* The SAVE's blocks so far as a .tzx file, or a ZX81's SAVE as a .p file, when it wrote more since the last frame */
    private (string Name, byte[] Contents)? SavedTape()
    {
        if (_deck is not { } deck)
        {
            return null;
        }
        var revision = deck.TapeSavedRevision;
        if (revision == _savedRevision || revision == 0)
        {
            _savedRevision = revision;
            return null;
        }
        _savedRevision = revision;
        var blocks = deck.TapeSavedBlocks;
        return deck.TapeSystem == Klive.Emulation.Media.TapeSystem.Zx81
            ? (ZxProgramFile.SavedFileName(blocks[0]), blocks[1])
            : Klive.Emulation.Media.SavedTape.ToTzx(blocks);
    }

    /* What the UI learns of the newest frame; PostedAt is when its post went, for the diagnostic */
    private readonly record struct FrameReport(
        int Run, long Frames, double LastMilliseconds, double AverageMilliseconds, int TapeBlock, long PostedAt);

    /* A disk the user put in: as it goes into the drive again after a reset, and who writes its file */
    private sealed record KeptDisk(DiskImage Disk, bool WriteProtected, Action<DiskChanges>? Written);

    private sealed record KeySequence(
        IReadOnlyList<Keystroke> Keystrokes, Func<IMachine, bool>? When, int Run, bool InBackground);

    /* A tape the user put in: its file's name, and its blocks' number */
    private sealed record KeptTape(string Name, int BlockCount);
}
