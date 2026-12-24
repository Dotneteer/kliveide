using Klive.Emulation;
using Klive.Emulation.Media;
using Klive.Shell.Machines;
using Xunit;

namespace Klive.Shell.Tests;

/// <summary>The controller's tape deck (ZX Spectrum 48K plan, T2-T4).</summary>
public class MachineControllerTapeTests
{
    private static readonly TapeDataBlock[] _blocks = [new() { Data = [0, 1] }, new() { Data = [0xff, 2] }, new() { Data = [0xff, 3] }];

    [Fact]
    public void The_tape_commands_reach_the_deck_on_the_machine_thread()
    {
        var (controller, deck) = Create();
        var changes = 0;
        controller.TapeChanged += (_, _) => changes++;
        Assert.True(controller.HasTapeDeck);
        Assert.True(deck.FastLoad);

        controller.InsertTape("game.tzx", _blocks);
        Assert.Equal(("game.tzx", 3, 0), (controller.TapeName, controller.TapeBlockCount, controller.TapeBlockIndex));
        Assert.Empty(deck.Log);
        controller.RunIteration();
        Assert.Equal(["insert 3"], deck.Log);

        controller.FastLoad = false;
        controller.RewindTape();
        controller.EjectTape();
        controller.RunIteration();

        Assert.Equal(["insert 3", "rewind", "eject"], deck.Log);
        Assert.False(deck.FastLoad);
        Assert.Null(controller.TapeName);
        Assert.Equal(3, changes);
    }

    [Fact]
    public void Rewind_and_eject_need_a_tape()
    {
        var (controller, deck) = Create();

        controller.RewindTape();
        controller.EjectTape();
        controller.RunIteration();

        Assert.Empty(deck.Log);
    }

    [Fact]
    public void The_tapes_position_comes_back_with_the_frames()
    {
        var (controller, deck) = Create();
        controller.InsertTape("game.tap", _blocks);
        var changes = 0;
        controller.TapeChanged += (_, _) => changes++;
        controller.Start(debug: false);

        deck.TapeBlockIndex = 2;
        controller.RunIteration();
        controller.RunIteration();

        Assert.Equal(2, controller.TapeBlockIndex);
        Assert.Equal(1, changes);
    }

    [Fact]
    public void Each_block_a_SAVE_completes_comes_back_as_the_SAVE_so_far()
    {
        var (controller, deck) = Create();
        var saved = new List<TapeSavedEventArgs>();
        controller.TapeSaved += (_, e) => saved.Add(e);
        controller.Start(debug: false);
        var header = new byte[19];
        "prog      "u8.CopyTo(header.AsSpan(2));

        deck.Save(header);
        controller.RunIteration();
        controller.RunIteration();
        deck.Save([0xff, 1, 2]);
        controller.RunIteration();

        Assert.Equal(2, saved.Count);
        Assert.All(saved, e => Assert.Equal("prog.tzx", e.Name));
        Assert.Single(TapeFile.Read(saved[0].Contents.Span).Blocks);
        Assert.Equal(2, TapeFile.Read(saved[1].Contents.Span).Blocks.Count);
    }

    private static (MachineController Controller, DeckMachine Deck) Create()
    {
        var deck = new DeckMachine();
        return (new MachineController(deck, action => action(), new Clock(), startThread: false), deck);
    }

    /* A clock that is always at the next frame's time */
    private sealed class Clock : IFrameClock
    {
        public long Frequency => 1_000_000_000;

        public long Now { get; private set; }

        public void WaitUntil(long deadline, WaitHandle wake) => Now = Math.Max(Now, deadline);
    }

    /* A machine with a tape deck that logs what it was asked */
    private sealed class DeckMachine : IMachine, ITapeDeck
    {
        private readonly List<byte[]> _saved = [];

        public List<string> Log { get; } = [];

        public int BaseClockFrequency => 3_500_000;

        public ushort ProgramCounter { get; set; }

        public int TactsInFrame => 69_888;

        public int TargetClockMultiplier { get; set; } = 1;

        public long Frames { get; private set; }

        public int ScreenWidth => 4;

        public int ScreenHeight => 3;

        public ReadOnlySpan<uint> PixelBuffer => new uint[16];

        public int PixelBufferStartOffset => 4;

        public ReadOnlySpan<short> AudioSamples => [];

        public TapeSystem TapeSystem => TapeSystem.Spectrum;

        public IReadOnlyList<TapeDataBlock> TapeBlocks { get; private set; } = [];

        public int TapeBlockIndex { get; set; }

        public bool TapeAtEnd => TapeBlockIndex >= TapeBlocks.Count;

        public bool FastLoad { get; set; }

        public IReadOnlyList<byte[]> TapeSavedBlocks => _saved;

        public int TapeSavedRevision => _saved.Count;

        public void Save(byte[] block) => _saved.Add(block);

        public void SetAudioSampleRate(int rate)
        {
        }

        public void HardReset() => Frames = 0;

        public void ExecuteFrame() => Frames++;

        public byte ReadMemory(int address) => 0;

        public void SetKeyStatus(int key, bool down)
        {
        }

        public void InsertTape(IReadOnlyList<TapeDataBlock> blocks)
        {
            TapeBlocks = blocks;
            Log.Add($"insert {blocks.Count}");
        }

        public void EjectTape()
        {
            TapeBlocks = [];
            Log.Add("eject");
        }

        public void RewindTape() => Log.Add("rewind");
    }
}
