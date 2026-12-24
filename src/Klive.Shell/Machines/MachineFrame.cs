using Klive.Emulation;

namespace Klive.Shell.Machines;

/// <summary>A finished frame's picture, handed from the machine thread to the UI (ZX Spectrum 48K plan, R3).</summary>
public sealed class MachineFrame
{
    internal MachineFrame(int capacity) => Pixels = new uint[capacity];

    /// <summary>The picture as ARGB words, <see cref="Width"/> a line; only the first Width × Height count.</summary>
    public uint[] Pixels { get; private set; }

    /// <summary>The picture's width in pixels.</summary>
    public int Width { get; private set; }

    /// <summary>The picture's height in pixels.</summary>
    public int Height { get; private set; }

    /// <summary>A pixel's width against its height: <see cref="IMachine.PixelAspectRatio"/>.</summary>
    public double PixelAspectRatio { get; private set; } = 1;

    /// <summary>The machine's frame count when the picture was taken.</summary>
    public long Number { get; private set; }

    /// <summary>
    /// The handover's count of pictures, which never repeats: a reader that saw this sequence
    /// has this picture already, even when a restart makes the frame numbers count again.
    /// </summary>
    public long Sequence { get; internal set; }

    internal void CopyFrom(IMachine machine)
    {
        Width = machine.ScreenWidth;
        Height = machine.ScreenHeight;
        PixelAspectRatio = machine.PixelAspectRatio;
        Number = machine.Frames;
        var length = Width * Height;
        if (Pixels.Length < length)
        {
            Pixels = new uint[length];
        }
        machine.PixelBuffer.Slice(machine.PixelBufferStartOffset, length).CopyTo(Pixels);
    }
}

/// <summary>
/// Two frames, one the machine thread writes and one the UI reads, swapped under a lock when a
/// frame is finished (R3). The UI reads only the newer one, and only under the lock, so a slow UI
/// drops pictures and never slows the machine more than one copy's time.
/// </summary>
public sealed class MachineFrames
{
    private readonly Lock _lock = new();
    private MachineFrame _back = new(0);
    private MachineFrame _front = new(0);
    private bool _hasFrame;
    private long _published;

    /// <summary>Copies the machine's picture and makes it the newer frame: on the machine thread.</summary>
    internal void Publish(IMachine machine)
    {
        _back.CopyFrom(machine);
        _back.Sequence = ++_published;
        lock (_lock)
        {
            (_front, _back) = (_back, _front);
            _hasFrame = true;
        }
    }

    /// <summary>Forgets the frames, as for a new machine: <see cref="Read"/> is false until the next one.</summary>
    internal void Clear()
    {
        lock (_lock)
        {
            _hasFrame = false;
        }
    }

    /// <summary>
    /// Lets <paramref name="reader"/> read the newer frame, under the lock; keep it short. False
    /// before the first frame.
    /// </summary>
    public bool Read(Action<MachineFrame> reader)
    {
        ArgumentNullException.ThrowIfNull(reader);
        lock (_lock)
        {
            if (!_hasFrame)
            {
                return false;
            }
            reader(_front);
            return true;
        }
    }
}
