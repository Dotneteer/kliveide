namespace Klive.Emulation.Media;

/// <summary>
/// A machine's tape deck (ZX Spectrum 48K plan, T1-T4): the tape in it and where it plays, fast
/// loading, and the blocks a SAVE wrote. The machine's thread uses it, as it uses the machine.
/// </summary>
public interface ITapeDeck
{
    /// <summary>The blocks of the tape in the deck; empty when there is none.</summary>
    IReadOnlyList<TapeDataBlock> TapeBlocks { get; }

    /// <summary>The block the tape plays or plays next; the block count at the end of the tape.</summary>
    int TapeBlockIndex { get; }

    /// <summary>Whether the tape has played to its end, or there is none.</summary>
    bool TapeAtEnd { get; }

    /// <summary>Fast loading (the ROM's trap) rather than in real time.</summary>
    bool FastLoad { get; set; }

    /// <summary>The blocks the last SAVE wrote.</summary>
    IReadOnlyList<byte[]> TapeSavedBlocks { get; }

    /// <summary>Counts the blocks the last SAVE completed; 0 before the first, and again when the next SAVE starts.</summary>
    int TapeSavedRevision { get; }

    /// <summary>Puts a tape in the deck, at its start.</summary>
    void InsertTape(IReadOnlyList<TapeDataBlock> blocks);

    /// <summary>Takes the tape out.</summary>
    void EjectTape();

    /// <summary>Starts the tape again from its first block.</summary>
    void RewindTape();
}
