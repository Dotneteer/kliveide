using Klive.Emulation.Media;

namespace Klive.Shell.Machines;

/// <summary>
/// The file of a disk in a drive (ZX Spectrum +2A/+3 plan, D5): it reads the disk, and writes
/// what the machine wrote on it, on a thread of the pool, one write at a time and in order. It is a DSK
/// file for the +3, and a TRD or SCL file for the Beta 128 (ZX Spectrum clones plan, U2).
/// </summary>
/// <remarks>
/// It keeps the file's bytes with every change, so a write that failed loses nothing: the next
/// change, or <see cref="Flush"/>, writes the whole file. Written sectors are patched at their place
/// in the file; a new layout, such as a FORMAT's, replaces it.
/// <para>
/// An SCL file has no room for a disk's changes. It is opened as the TRD file it makes, which takes them
/// here only (<see cref="SavesChanges"/>), until <see cref="SaveAs"/> gives them a file.
/// </para>
/// </remarks>
public sealed class DiskFile
{
    private readonly Lock _lock = new();
    private readonly Queue<DiskChanges> _queue = new();
    private Task _writer = Task.CompletedTask;

    /* The writer's own: one runs at a time */
    private byte[] _contents;
    private DiskImage _layout;
    private bool _wholeFileNeeded;
    private string? _layoutError;
    private volatile string? _error;

    private DiskFile(string path, byte[] contents, DiskImage disk, bool savesChanges)
    {
        FilePath = path;
        _contents = contents;
        Disk = _layout = disk;
        SavesChanges = savesChanges;
    }

    /// <summary>
    /// Reads the disk of the file at <paramref name="path"/>; a <see cref="DiskFormatException"/>
    /// if it is none of <paramref name="system"/>'s, or the file system's exception.
    /// </summary>
    public static DiskFile Open(string path, DiskSystem system)
    {
        var fullPath = Path.GetFullPath(path);
        var contents = File.ReadAllBytes(fullPath);
        if (system == DiskSystem.Plus3)
        {
            return new DiskFile(fullPath, contents, DskFile.Read(contents), savesChanges: true);
        }
        if (SclFile.IsScl(contents))
        {
            var disk = SclFile.ToTrd(contents, out var warning);
            return new DiskFile(fullPath, disk, TrdFile.Read(disk), savesChanges: false)
            {
                Warning = warning == SclWarning.WrongChecksum ? "The checksum is wrong: files may be damaged." : null,
            };
        }
        // Nothing in a TRD file says it is one, and the machine may write on it: only its name can tell.
        return Path.GetExtension(fullPath).Equals(".trd", StringComparison.OrdinalIgnoreCase)
            ? new DiskFile(fullPath, contents, TrdFile.Read(contents), savesChanges: true)
            : throw new DiskFormatException(DiskFormatError.OtherSystem, "It is not a .trd or .scl file.");
    }

    /// <summary>Where a new disk goes by default: <c>~/Klive/Disks</c>, as in the current Klive IDE.</summary>
    public static string DefaultFolder { get; } =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Klive", "Disks");

    /// <summary>The file's full path.</summary>
    public string FilePath { get; private set; }

    /// <summary>The file's name.</summary>
    public string Name => Path.GetFileName(FilePath);

    /// <summary>The disk as the file held it when it was opened.</summary>
    public DiskImage Disk { get; }

    /// <summary>Whether the file gets the machine's changes: not an SCL.</summary>
    public bool SavesChanges { get; private set; }

    /// <summary>What is wrong with a file that could be read all the same, or <see langword="null"/>.</summary>
    public string? Warning { get; private init; }

    /// <summary>Why the last write failed; <see langword="null"/> when the file holds every change written so far.</summary>
    public string? Error => _error;

    /// <summary>Raised on the writer's thread when <see cref="Error"/> changed.</summary>
    public event EventHandler? ErrorChanged;

    /// <summary>Writes <paramref name="changes"/> to the file, later: any thread may call it, and it does not wait.</summary>
    public void Write(DiskChanges changes)
    {
        ArgumentNullException.ThrowIfNull(changes);
        lock (_lock)
        {
            _queue.Enqueue(changes);
            StartWriter();
        }
    }

    /// <summary>
    /// Waits until every change is in the file, and tries a failed write once more. False if the
    /// file still does not hold them.
    /// </summary>
    public bool Flush(TimeSpan timeout)
    {
        Task writer;
        lock (_lock)
        {
            if (_writer.IsCompleted && Error is null)
            {
                return true;
            }
            StartWriter();
            writer = _writer;
        }
        return writer.Wait(timeout) && Error is null;
    }

    /// <summary>
    /// Writes the disk with its changes so far as a new file, which gets the later ones. It waits, and
    /// throws the file system's exception; then the disk keeps the file it had.
    /// </summary>
    public void SaveAs(string path)
    {
        var fullPath = Path.GetFullPath(path);
        Task save;
        lock (_lock)
        {
            // In the writers' line, so the kept bytes are this one's alone. A change still queued follows it.
            save = _writer.ContinueWith(
                _ =>
                {
                    File.WriteAllBytes(fullPath, _contents);
                    FilePath = fullPath;
                    SavesChanges = true;
                },
                CancellationToken.None, TaskContinuationOptions.None, TaskScheduler.Default);
            _writer = save;
        }
        save.GetAwaiter().GetResult();
    }

    /// <summary>Whether <paramref name="path"/> names this file; Windows and macOS do not tell the case of letters apart.</summary>
    public bool IsAt(string path) => string.Equals(
        FilePath, Path.GetFullPath(path),
        OperatingSystem.IsWindows() || OperatingSystem.IsMacOS() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal);

    /* Under the lock: each writer starts after the one before it */
    private void StartWriter() =>
        _writer = _writer.ContinueWith(_ => WriteQueued(), CancellationToken.None, TaskContinuationOptions.None, TaskScheduler.Default);

    private void WriteQueued()
    {
        List<DiskChanges> changes;
        lock (_lock)
        {
            changes = [.. _queue];
            _queue.Clear();
        }
        // An earlier writer took this one's changes.
        if (changes.Count == 0 && Error is null)
        {
            return;
        }
        var patches = new List<DiskFileWrite>();
        foreach (var change in changes)
        {
            Apply(change, patches);
        }
        var error = _layoutError;
        if (error is null && SavesChanges)
        {
            try
            {
                Save(patches);
                _wholeFileNeeded = false;
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                _wholeFileNeeded = true;
                error = e.Message;
            }
        }
        if (error != Error)
        {
            _error = error;
            ErrorChanged?.Invoke(this, EventArgs.Empty);
        }
    }

    /* Changes the kept bytes, and notes where, unless the whole file changes */
    private void Apply(DiskChanges change, List<DiskFileWrite> patches)
    {
        try
        {
            if (change.NewLayout is not null)
            {
                // A new layout holds the whole disk, whatever could not be written before it.
                _wholeFileNeeded = true;
                _contents = change.ApplyTo(_contents, change.NewLayout);
                // A DSK's sectors get their places in the file as it is read; a TRD's have them.
                _layout = change.NewLayout.Format == DiskFormat.Trd ? change.NewLayout : DskFile.Read(_contents);
                _layoutError = null;
            }
            else if (_layoutError is null)
            {
                // Sectors of a layout the file cannot hold wait for the next layout, which has them.
                // Not the file read again: a TRD's shape is in a sector the machine may have just written.
                patches.AddRange(change.FileWrites(_layout));
                _contents = change.ApplyTo(_contents, _layout);
            }
        }
        catch (DiskFormatException e)
        {
            _layoutError = e.Message;
        }
    }

    private void Save(List<DiskFileWrite> patches)
    {
        using var file = new FileStream(FilePath, FileMode.OpenOrCreate, FileAccess.Write, FileShare.Read);
        // A file someone else changed or deleted gets the whole disk.
        if (_wholeFileNeeded || file.Length != _contents.Length)
        {
            // Over the old bytes, and cut after them: the file is never empty on the way.
            file.Write(_contents);
            file.SetLength(_contents.Length);
            return;
        }
        foreach (var (position, data) in patches)
        {
            file.Position = position;
            file.Write(data.Span);
        }
    }
}
