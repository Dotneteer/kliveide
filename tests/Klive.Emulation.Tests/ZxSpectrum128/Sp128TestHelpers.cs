// Ported from the current Klive IDE's test/wasm/zxSpectrum/wasm-test-helpers.ts, commit f0f84414ca
// (ZX Spectrum 128K plan, Q1): the parts the 128K's tests use.

using System.Text;
using Klive.Emulation.Machines.ZxSpectrum128;

namespace Klive.Emulation.Tests.ZxSpectrum128;

internal static class Sp128TestHelpers
{
    private const int FontAddress = 0x3d00;

    /// <summary>A 16K ROM that starts with <paramref name="bytes"/>, zeros (NOPs) after them.</summary>
    public static byte[] TestRom(params byte[] bytes)
    {
        var rom = new byte[0x4000];
        bytes.AsSpan(0, Math.Min(bytes.Length, rom.Length)).CopyTo(rom);
        return rom;
    }

    /// <summary>A 128K with test ROMs, as createTestSp128WasmMachine makes it.</summary>
    public static ZxSpectrum128Machine Create(
        byte[]? rom0 = null, byte[]? rom1 = null, ZxSpectrum128Model model = ZxSpectrum128Model.Sinclair128) =>
        new(rom0 ?? TestRom(), rom1 ?? TestRom(), model);

    /// <summary>Writes code as the IDE does (initWasmCodeBytes).</summary>
    public static void InitCode(this ZxSpectrum128Machine machine, byte[] code, int startAddress)
    {
        for (var i = 0; i < code.Length; i++)
        {
            machine.WriteMemory((startAddress + i) & 0xffff, code[i]);
        }
    }

    /// <summary>Sets <paramref name="count"/> contention values from <paramref name="startTact"/> on.</summary>
    public static void SetContentionRange(this ZxSpectrum128Machine machine, int startTact, int count, byte value)
    {
        for (var i = 0; i < count; i++)
        {
            machine.SetContentionValue(startTact + i, value);
        }
    }

    /// <summary>
    /// A character row of the visible screen, decoded against 48 BASIC's font; © is the font's $7F,
    /// and an inverse cell reads as its character too.
    /// </summary>
    public static string ReadScreenLine(this ZxSpectrum128Machine machine, int row)
    {
        var text = new StringBuilder();
        for (var column = 0; column < 32; column++)
        {
            var cell = new byte[8];
            for (var line = 0; line < 8; line++)
            {
                var offset = ((row & 0x18) << 8) | (line << 8) | ((row & 0x07) << 5) | column;
                cell[line] = machine.ReadScreenMemory(offset);
            }
            text.Append(MatchGlyph(machine, cell));
        }
        return text.ToString();
    }

    private static char MatchGlyph(ZxSpectrum128Machine machine, byte[] cell)
    {
        for (var code = 32; code < 128; code++)
        {
            bool plain = true, inverse = true;
            for (var line = 0; line < 8; line++)
            {
                var glyph = machine.ReadRomBank(1, FontAddress + ((code - 32) * 8) + line);
                plain &= glyph == cell[line];
                inverse &= (byte)~glyph == cell[line];
            }
            if (plain || inverse)
            {
                return code == 0x7f ? '©' : (char)code;
            }
        }
        return '?';
    }
}
