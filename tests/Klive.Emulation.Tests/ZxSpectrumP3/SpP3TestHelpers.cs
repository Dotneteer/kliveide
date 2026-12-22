// Ported from the current Klive IDE's test/wasm/zxSpectrum/wasm-test-helpers.ts, commit 9189b86a72
// (ZX Spectrum +2A/+3 plan, Q1): the parts the +2A/+3's tests use.

using Klive.Emulation.Machines.ZxSpectrumP3;

namespace Klive.Emulation.Tests.ZxSpectrumP3;

internal static class SpP3TestHelpers
{
    /// <summary>A 16K ROM that starts with <paramref name="bytes"/>, zeros (NOPs) after them.</summary>
    public static byte[] TestRom(params byte[] bytes)
    {
        var rom = new byte[0x4000];
        bytes.CopyTo(rom, 0);
        return rom;
    }

    /// <summary>A machine with test ROMs, as createTestSpp3eWasmMachine makes it.</summary>
    public static ZxSpectrumP3Machine Create(byte[]? rom0 = null, byte[]? rom1 = null, byte[]? rom2 = null, byte[]? rom3 = null) =>
        new(rom0 ?? TestRom(), rom1 ?? TestRom(), rom2 ?? TestRom(), rom3 ?? TestRom());

    /// <summary>Writes code as the IDE does (initWasmCodeBytes).</summary>
    public static void InitCode(this ZxSpectrumP3Machine machine, byte[] code, int startAddress)
    {
        for (var i = 0; i < code.Length; i++)
        {
            machine.WriteMemory((startAddress + i) & 0xffff, code[i]);
        }
    }
}
