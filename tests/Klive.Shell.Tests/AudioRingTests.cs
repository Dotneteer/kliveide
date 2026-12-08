using Klive.Shell.Audio;
using Xunit;

namespace Klive.Shell.Tests;

/// <summary>The ring between the machine and the audio device (ZX Spectrum 48K plan, step 8: A2).</summary>
public class AudioRingTests
{
    /* 48 kHz at the 48K PAL's 50.08 frames a second */
    private const int Rate = 48_000;
    private const double FramesPerSecond = 3_500_000.0 / 69_888;
    private static readonly double _samplesPerFrame = Rate / FramesPerSecond;

    [Fact]
    public void Playback_waits_for_three_frames_then_fades_in()
    {
        var ring = new AudioRing(_samplesPerFrame);
        var frame = Frame(16384);
        var output = new float[64];

        ring.Write(frame, 1f);
        ring.Write(frame, 1f);
        ring.Read(output);
        Assert.All(output, v => Assert.Equal(0f, v));
        Assert.True(ring.IsPriming);

        ring.Write(frame, 1f);
        Assert.False(ring.IsPriming);
        ring.Read(output);
        // 16384 is half the scale: the fade-in rises to it over 96 samples, never stepping.
        Assert.Equal(0.5f / 96, output[0], 5);
        Assert.True(output[62] > output[0] && output[62] < 0.5f);
        output = new float[400];
        ring.Read(output);
        Assert.Equal(0.5f, output[^1], 5);
    }

    [Fact]
    public void The_sound_level_scales_the_samples()
    {
        var ring = new AudioRing(_samplesPerFrame);
        for (var i = 0; i < 3; i++)
        {
            ring.Write(Frame(32767), 0.4f);
        }
        var output = new float[1000];
        ring.Read(output);
        Assert.Equal(0.4f, output[^1], 3);
    }

    [Fact]
    public void Beyond_five_frames_the_oldest_are_dropped()
    {
        var ring = new AudioRing(_samplesPerFrame);
        for (var i = 0; i < 7; i++)
        {
            ring.Write(Frame(100), 1f);
        }

        Assert.True(ring.QueuedFrames <= AudioRing.MaxLagFrames);
        Assert.True(ring.Trims >= 1);
    }

    [Fact]
    public void Running_dry_fades_out_and_primes_again()
    {
        var ring = new AudioRing(_samplesPerFrame);
        for (var i = 0; i < 3; i++)
        {
            ring.Write(Frame(16384), 1f);
        }
        var output = new float[(int)(_samplesPerFrame * 3 * 2) + 200];
        ring.Read(output);

        Assert.Equal(1, ring.DryRuns);
        Assert.True(ring.IsPriming);
        var last = output[^1];
        Assert.True(last is > 0f and < 0.5f, $"{last}: faded, not cut");
    }

    [Fact]
    public void A_lone_frame_plays_after_two_frames_time()
    {
        var ring = new AudioRing(_samplesPerFrame);
        ring.Write(Frame(16384), 1f);
        var output = new float[(int)_samplesPerFrame * 2 * 2];
        ring.Read(output);
        Assert.True(ring.IsPriming);

        ring.Read(new float[256]);
        Assert.False(ring.IsPriming);
    }

    [Fact]
    public void A_reset_empties_the_ring()
    {
        var ring = new AudioRing(_samplesPerFrame);
        for (var i = 0; i < 4; i++)
        {
            ring.Write(Frame(100), 1f);
        }
        ring.Reset();

        Assert.Equal(0, ring.QueuedFrames);
        Assert.True(ring.IsPriming);
        Assert.Equal(1.0, ring.PaceFactor);
    }

    [Theory]
    [InlineData(1.005)]
    [InlineData(0.995)]
    [InlineData(1.0)]
    public void The_pace_nudge_keeps_a_drifting_device_fed_without_gaps_or_skips(double deviceSpeed)
    {
        // Ten minutes of a device whose clock runs 0.5% fast or slow against the machine's.
        var nudged = Simulate(deviceSpeed, nudge: true, seconds: 600);
        Assert.Equal(0, nudged.DryRuns);
        Assert.Equal(0, nudged.Trims);
        Assert.InRange(nudged.Level, AudioRing.TargetFrames - 1, AudioRing.TargetFrames + 1);
        Assert.InRange(nudged.Pace, 1 - AudioRing.MaxNudge, 1 + AudioRing.MaxNudge);

        // Without the nudge, the same drift runs the ring dry or over within the minute.
        if (deviceSpeed != 1.0)
        {
            var plain = Simulate(deviceSpeed, nudge: false, seconds: 60);
            Assert.True(plain.DryRuns + plain.Trims > 0);
        }
    }

    /*
     * The machine writes a frame each frame time, lengthened by the ring's pace factor; the device
     * reads 512 sample pairs each callback, at its own clock. Counts the gaps and skips after the
     * first ten seconds, when the queue has settled; the level is the queue after each write,
     * averaged over the last minute.
     */
    private static (int DryRuns, int Trims, double Level, double Pace) Simulate(double deviceSpeed, bool nudge, int seconds)
    {
        var ring = new AudioRing(_samplesPerFrame);
        var frameSeconds = 1 / FramesPerSecond;
        var callbackSeconds = 512 / (Rate * deviceSpeed);
        var output = new float[1024];
        double machineTime = 0, deviceTime = 3 * frameSeconds, owed = 0;
        int dryAtSettle = 0, trimsAtSettle = 0;
        var settled = false;
        double levelSum = 0;
        var levelCount = 0;
        while (machineTime < seconds || deviceTime < seconds)
        {
            if (!settled && Math.Min(machineTime, deviceTime) >= 10)
            {
                settled = true;
                dryAtSettle = ring.DryRuns;
                trimsAtSettle = ring.Trims;
            }
            if (machineTime <= deviceTime)
            {
                // The core's fractional samples a frame: 958 or 959 pairs.
                owed += _samplesPerFrame;
                var pairs = (int)owed;
                owed -= pairs;
                ring.Write(Frame(1000, pairs), 1f);
                if (machineTime >= seconds - 60)
                {
                    levelSum += ring.QueuedFrames;
                    levelCount++;
                }
                machineTime += frameSeconds * (nudge ? ring.PaceFactor : 1);
            }
            else
            {
                ring.Read(output);
                deviceTime += callbackSeconds;
            }
        }
        return (ring.DryRuns - dryAtSettle, ring.Trims - trimsAtSettle, levelSum / levelCount, ring.PaceFactor);
    }

    private static short[] Frame(short value, int pairs = 0)
    {
        var samples = new short[(pairs == 0 ? (int)_samplesPerFrame : pairs) * 2];
        Array.Fill(samples, value);
        return samples;
    }
}
