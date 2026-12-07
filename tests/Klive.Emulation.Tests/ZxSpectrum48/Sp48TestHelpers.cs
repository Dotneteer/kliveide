// Ported from the current Klive IDE's test/wasm/zxSpectrum/wasm-test-helpers.ts, commit f0f84414ca
// (ZX Spectrum 48K plan, Q2): the parts the 48K's tests use.

using Klive.Emulation.Machines.ZxSpectrum48;

namespace Klive.Emulation.Tests.ZxSpectrum48;

internal static class Sp48TestHelpers
{
    /// <summary>A 16K ROM that starts with <paramref name="bytes"/>, zeros (NOPs) after them.</summary>
    public static byte[] TestRom(params byte[] bytes)
    {
        var rom = new byte[0x4000];
        bytes.AsSpan(0, Math.Min(bytes.Length, rom.Length)).CopyTo(rom);
        return rom;
    }

    /// <summary>A 48K with a test ROM, as createTestSp48WasmMachine makes it.</summary>
    public static ZxSpectrum48Machine Create(byte[]? rom = null) => new(rom ?? TestRom());

    /// <summary>Writes code as the IDE does (initWasmCodeBytes).</summary>
    public static void InitCode(this ZxSpectrum48Machine machine, byte[] code, int startAddress)
    {
        for (var i = 0; i < code.Length; i++)
        {
            machine.WriteMemory((startAddress + i) & 0xffff, code[i]);
        }
    }

    /// <summary>Sets <paramref name="count"/> contention values from <paramref name="startTact"/> on.</summary>
    public static void SetContentionRange(this ZxSpectrum48Machine machine, int startTact, int count, byte value)
    {
        for (var i = 0; i < count; i++)
        {
            machine.SetContentionValue(startTact + i, value);
        }
    }
}
