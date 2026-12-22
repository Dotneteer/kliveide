using Klive.Emulation.Media;

namespace Klive.Shell.Machines;

/// <summary>
/// The DSK file of a disk in a drive (ZX Spectrum +2A/+3 plan, D5): it reads the disk, and writes
/// what the machine wrote on it, on a thread of the pool, one write at a time and in order.
/// </summary>
/// <remarks>
/// It keeps the file's bytes with every change, so a write that failed loses nothing: the next
/// change, or <see cref="Flush"/>, writes the whole file. Written sectors are patched at their place
/// in the file; a new layout, such as a FORMAT's, replaces it.
/// </remarks>
public sealed class DiskFile
{
    private readonly Lock _lock = new();
    private readonly Queue<DiskChanges> _queue = new();
    private Task _writer = Task.CompletedTask;

    /* The writer's own: one runs at a time */
    private byte[] _contents;
    private bool _wholeFileNeeded;
    private string? _layoutError;
    private volatile string? _error;

    private DiskFile(string path, byte[] contents)
    {
        FilePath = path;
        _contents = contents;
        Disk = DskFile.Read(contents);
    }

    /// <summary>
    /// Reads the disk of the DSK file at <paramref name="path"/>; a <see cref="DiskFormatException"/>
    /// if it is not one, or the file system's exception.
    /// </summary>
    public static DiskFile Open(string path) => new(Path.GetFullPath(path), File.ReadAllBytes(path));

    /// <summary>Where a new disk goes by default: <c>~/Klive/Disks</c>, as in the current Klive IDE.</summary>
    public static string DefaultFolder { get; } =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Klive", "Disks");

    /// <summary>The file's full path.</summary>
    public string FilePath { get; }

    /// <summary>The file's name.</summary>
    public string Name => Path.GetFileName(FilePath);

    /// <summary>The disk as the file held it when it was opened.</summary>
    public DiskImage Disk { get; }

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
        if (error is null)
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
                _contents = change.ApplyTo(_contents);
                _layoutError = null;
            }
            else if (_layoutError is null)
            {
                // Sectors of a layout the file cannot hold wait for the next layout, which has them.
                var writes = change.FileWrites(DskFile.Read(_contents));
                foreach (var (position, data) in writes)
                {
                    data.Span.CopyTo(_contents.AsSpan(position));
                }
                patches.AddRange(writes);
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
