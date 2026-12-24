namespace Klive.Emulation.Media;

/// <summary>
/// A machine's tape deck (ZX Spectrum 48K plan, T1-T4): the tape in it and where it plays, fast
/// loading, and the blocks a SAVE wrote. The machine's thread uses it, as it uses the machine.
/// </summary>
public interface ITapeDeck
{
    /// <summary>The tapes the deck plays: a tape of another system is not for it.</summary>
    TapeSystem TapeSystem { get; }

    /// <summary>The blocks of the tape in the deck; empty when there is none.</summary>
    IReadOnlyList<TapeDataBlock> TapeBlocks { get; }

    /// <summary>The block the tape plays or plays next; the block count at the end of the tape.</summary>
    int TapeBlockIndex { get; }

    /// <summary>Whether the tape has played to its end, or there is none.</summary>
    bool TapeAtEnd { get; }

    /// <summary>Fast loading (the ROM's trap) rather than in real time.</summary>
    bool FastLoad { get; set; }

    /// <summary>
    /// The blocks the last SAVE wrote. A ZX81's are the program's name, in the machine's characters, and the
    /// bytes of its <c>.p</c> file.
    /// </summary>
    IReadOnlyList<byte[]> TapeSavedBlocks { get; }

    /// <summary>
    /// A number that changes when a SAVE has written something, 0 before the first. The Spectrum's counts the
    /// blocks of the last SAVE and starts from 0 with the next; the ZX81's counts the SAVEs.
    /// </summary>
    int TapeSavedRevision { get; }

    /// <summary>Puts a tape in the deck, at its start.</summary>
    void InsertTape(IReadOnlyList<TapeDataBlock> blocks);

    /// <summary>Takes the tape out.</summary>
    void EjectTape();

    /// <summary>Starts the tape again from its first block.</summary>
    void RewindTape();
}
