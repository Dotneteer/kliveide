// ZX Spectrum 128K plan, Q3: a small reader of the SZX blocks the Butler Timing Tests 128K holds,
// for the test project only; the media plan's snapshot loader replaces it later. The format is
// Spectaculator's (https://www.spectaculator.com/docs/zx-state/intro.shtml).

using System.Buffers.Binary;
using System.IO.Compression;
using System.Text;
using Klive.Emulation.Machines.ZxSpectrum128;

namespace Klive.Emulation.Tests.ZxSpectrum128;

/// <summary>
/// Loads a ZX Spectrum 128K <c>.szx</c> snapshot into the 128K: the Z80's registers (<c>Z80R</c>),
/// the paging, the border and the last $FE (<c>SPCR</c>), the RAM pages, compressed or not
/// (<c>RAMP</c>) and the AY (<c>AY\0\0</c>). The creator (<c>CRTR</c>) and a Multiface that is not
/// paged in (<c>MFCE</c>) change nothing; any other block, or another machine, fails.
/// </summary>
internal static class SzxReader
{
    private const byte MachineId128K = 2;
    private const ushort RampCompressed = 1;
    private const byte MultifacePagedIn = 1;
    private const byte Z80Halted = 2;

    /// <summary>Puts the snapshot's state into <paramref name="machine"/>, after a hard reset.</summary>
    public static void Load(ZxSpectrum128Machine machine, ReadOnlySpan<byte> file)
    {
        if (file.Length < 8 || Encoding.ASCII.GetString(file[..4]) != "ZXST")
        {
            throw new InvalidDataException("The file is not an SZX snapshot.");
        }
        if (file[6] != MachineId128K)
        {
            throw new InvalidDataException($"The snapshot is of machine {file[6]}, not the 128K.");
        }

        machine.HardReset();
        byte? port7ffd = null;
        for (var offset = 8; offset < file.Length;)
        {
            var id = Encoding.ASCII.GetString(file.Slice(offset, 4));
            var size = BinaryPrimitives.ReadInt32LittleEndian(file[(offset + 4)..]);
            var body = file.Slice(offset + 8, size);
            switch (id)
            {
                case "CRTR":
                    break;
                case "Z80R":
                    LoadRegisters(machine, body);
                    break;
                case "SPCR":
                    // The border, then the last $FE with it: what the ULA shows and plays.
                    machine.WritePort(0x00fe, (byte)((body[3] & 0xf8) | (body[0] & 0x07)));
                    port7ffd = body[1];
                    break;
                case "RAMP":
                    LoadPage(machine, body);
                    break;
                case "AY\0\0":
                    for (var register = 0; register < 16; register++)
                    {
                        machine.SetAyRegisterIndex(register);
                        machine.WriteAyRegisterValue(body[2 + register]);
                    }
                    machine.SetAyRegisterIndex(body[1]);
                    break;
                case "MFCE" when (body[1] & MultifacePagedIn) == 0:
                    break;
                default:
                    throw new InvalidDataException($"The SZX reader does not know the block {id.TrimEnd('\0')}.");
            }
            offset += 8 + size;
        }
        // Last, as it may lock the paging.
        if (port7ffd is { } value)
        {
            machine.WritePort(0x7ffd, value);
        }
    }

    /* Z80R: the registers as words, I, R, the IFFs, IM, the T-state in the frame, the flags, WZ */
    private static void LoadRegisters(ZxSpectrum128Machine machine, ReadOnlySpan<byte> body)
    {
        var cpu = machine.Cpu;
        cpu.AF = Word(body, 0);
        cpu.BC = Word(body, 2);
        cpu.DE = Word(body, 4);
        cpu.HL = Word(body, 6);
        cpu.AFAlt = Word(body, 8);
        cpu.BCAlt = Word(body, 10);
        cpu.DEAlt = Word(body, 12);
        cpu.HLAlt = Word(body, 14);
        cpu.IX = Word(body, 16);
        cpu.IY = Word(body, 18);
        cpu.SP = Word(body, 20);
        cpu.PC = Word(body, 22);
        cpu.I = body[24];
        cpu.R = body[25];
        cpu.Iff1 = body[26] != 0;
        cpu.Iff2 = body[27] != 0;
        cpu.InterruptMode = body[28];
        machine.SetTacts(BinaryPrimitives.ReadInt32LittleEndian(body[29..]));
        cpu.Halted = (body[34] & Z80Halted) != 0;
        cpu.WZ = Word(body, 35);
    }

    private static ushort Word(ReadOnlySpan<byte> body, int at) => BinaryPrimitives.ReadUInt16LittleEndian(body[at..]);

    /* RAMP: the flags, the page, then 16K, zlib-compressed if the flags say so */
    private static void LoadPage(ZxSpectrum128Machine machine, ReadOnlySpan<byte> body)
    {
        var flags = BinaryPrimitives.ReadUInt16LittleEndian(body);
        var page = body[2];
        var data = body[3..].ToArray();
        if ((flags & RampCompressed) != 0)
        {
            using var zlib = new ZLibStream(new MemoryStream(data), CompressionMode.Decompress);
            using var bytes = new MemoryStream();
            zlib.CopyTo(bytes);
            data = bytes.ToArray();
        }
        if (data.Length != 0x4000)
        {
            throw new InvalidDataException($"RAM page {page} holds {data.Length} bytes, not 16K.");
        }
        for (var i = 0; i < data.Length; i++)
        {
            machine.WriteRamBank(page, i, data[i]);
        }
    }
}
