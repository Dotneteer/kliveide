// Ported from the current Klive IDE's src/emu/machines/zx8081/ZxPFile.ts and
// src/common/zx8081/charset.ts, commit 9189b86a72 (ZX80 and ZX81 plan, T4). The recognition comes from
// Clock Signal (CLK) by Thomas Harte, Storage/Data/ZX8081.cpp (MIT; Copyright (c) 2015 Thomas Harte; the
// full notice is in Machines/Zx8081/Zx8081Machine.cs). The character sets are not CLK's: they were read
// off the glyphs in the ROMs.

namespace Klive.Emulation.Media;

/// <summary>
/// A ZX80 <c>.o</c>/<c>.80</c> or ZX81 <c>.p</c>/<c>.81</c> program file: the memory from the program's start, as
/// the ROM's LOAD reads it.
/// </summary>
public sealed class ZxProgramFile
{
    /* The characters $00-$3F; bit 7 makes them inverse */
    private const string Zx81Characters =
        " ▘▝▀▖▌▞▛▒▄▀\"£$:?()><=+-*/;,.0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

    private const string Zx80Characters =
        " \"▌▄▘▝▖▗▞▒▄▀£$:?()-+*/=><;,.0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

    /* Where the 1K machine's RAM ends */
    private const int EndOf1K = 0x4400;

    private ZxProgramFile(TapeSystem system, byte[] data, byte[] tapeBytes, int ramKb)
    {
        System = system;
        Data = data;
        TapeBytes = tapeBytes;
        RamKb = ramKb;
    }

    /// <summary>The computer the program is for: <see cref="TapeSystem.Zx80"/> or <see cref="TapeSystem.Zx81"/>.</summary>
    public TapeSystem System { get; }

    /// <summary>The file's bytes: the memory from $4009 on the ZX81, from $4000 on the ZX80.</summary>
    public byte[] Data { get; }

    /// <summary>The bytes on tape: a ZX81 program's come after its name, here the empty one ($80).</summary>
    public byte[] TapeBytes { get; }

    /// <summary>The RAM the program needs: 1, or 16 when it ends past the 1K machine's RAM.</summary>
    public int RamKb { get; }

    /// <summary>The program as a tape for the deck: one block.</summary>
    public IReadOnlyList<TapeDataBlock> ToTape() => [new TapeDataBlock { Data = TapeBytes }];

    /// <summary>
    /// The system whose tapes have <paramref name="fileName"/>'s extension; null when it says nothing.
    /// </summary>
    public static TapeSystem? SystemOf(string fileName) => Path.GetExtension(fileName).ToUpperInvariant() switch
    {
        ".P" or ".81" => TapeSystem.Zx81,
        ".O" or ".80" => TapeSystem.Zx80,
        ".TAP" or ".TZX" => TapeSystem.Spectrum,
        _ => null,
    };

    /// <summary>
    /// Reads a program file. The extension decides the computer, as in CLK; with no telling one, the ZX81's
    /// form is tried first. A file that is neither throws <see cref="TapeFormatException"/>.
    /// </summary>
    public static ZxProgramFile Read(ReadOnlySpan<byte> contents, string fileName = "")
    {
        var system = SystemOf(fileName);
        return system switch
        {
            TapeSystem.Zx81 => ReadZx81(contents) ?? throw new TapeFormatException("The file is not a ZX81 program"),
            TapeSystem.Zx80 => ReadZx80(contents) ?? throw new TapeFormatException("The file is not a ZX80 program"),
            _ => ReadZx81(contents) ?? ReadZx80(contents)
                ?? throw new TapeFormatException("The file is not a ZX80 or ZX81 program"),
        };
    }

    /// <summary>The text of characters of the ZX81's set, or the ZX80's; inverse ones as plain ones.</summary>
    public static string Text(ReadOnlySpan<byte> characters, bool isZx81)
    {
        var set = isZx81 ? Zx81Characters : Zx80Characters;
        var text = new char[characters.Length];
        for (var i = 0; i < text.Length; i++)
        {
            text[i] = set[characters[i] & 0x3f];
        }
        return new string(text);
    }

    /// <summary>
    /// The file name of a program the ZX81 saved, from its name on tape: what a file name cannot hold becomes an
    /// underscore, and a name with nothing left <c>export.p</c>.
    /// </summary>
    public static string SavedFileName(ReadOnlySpan<byte> nameOnTape)
    {
        var name = string.Concat(Text(nameOnTape, isZx81: true)
            .Select(c => c is '\\' or '/' or ':' or '*' or '?' or '"' or '<' or '>' or '|' or '£' or (>= '▀' and <= '▟')
                ? '_'
                : c))
            .Trim();
        return $"{(name.Any(c => c is not ('_' or '.')) ? name : "export")}.p";
    }

    private static int Word(ReadOnlySpan<byte> data, int offset) => data[offset] | (data[offset + 1] << 8);

    /*
     * The memory from VERSN ($4009) on; E_LINE ($4014) says where the program and its variables end. Only that
     * is checked: 1K programs keep code in the other system variables, and files may have bytes after the end.
     */
    private static ZxProgramFile? ReadZx81(ReadOnlySpan<byte> data)
    {
        if (data.Length < 0x405e - 0x4009)
        {
            return null;
        }
        var end = Word(data, 0x4014 - 0x4009);
        if (end < 0x4009 || end - 0x4009 > data.Length)
        {
            return null;
        }
        return new ZxProgramFile(TapeSystem.Zx81, data.ToArray(), [0x80, .. data], end > EndOf1K ? 16 : 1);
    }

    /* The memory from $4000 on: VARS ($4008), E_LINE ($400A) and D_FILE ($400C) are in order, the end in the file */
    private static ZxProgramFile? ReadZx80(ReadOnlySpan<byte> data)
    {
        if (data.Length < 0x28)
        {
            return null;
        }
        var variables = Word(data, 0x08);
        var end = Word(data, 0x0a);
        var display = Word(data, 0x0c);
        if (end < 0x4000 || end - 0x4000 > data.Length || variables > end || end > display)
        {
            return null;
        }
        var bytes = data.ToArray();
        return new ZxProgramFile(TapeSystem.Zx80, bytes, bytes, end > EndOf1K ? 16 : 1);
    }
}
