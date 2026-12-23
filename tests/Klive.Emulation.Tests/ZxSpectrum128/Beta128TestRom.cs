// Ported from the current Klive IDE's test/sp128-hw/beta128/test-rom.ts, commit 9189b86a72 (ZX
// Spectrum clones plan, Q3): its source, assembled by hand, as there is no assembler here yet.

using Klive.Emulation.Machines.ZxSpectrum128;

namespace Klive.Emulation.Tests.ZxSpectrum128;

/// <summary>
/// A stand-in for the TR-DOS ROM, which Klive cannot ship: controller routines behind a jump table at
/// $3D00. A test enters them as a program enters TR-DOS, by a fetch from $3D00-$3DFF with 48 BASIC in,
/// and they leave by returning to RAM. They use the interface's ports with the CPU's timing, so DRQ,
/// Lost Data and INTRQ are what a program sees.
/// </summary>
internal static class Beta128TestRom
{
    /// <summary>A goes to the system register.</summary>
    public const int Sys = 0x3d00;

    /// <summary>A goes to the track register.</summary>
    public const int Track = 0x3d03;

    /// <summary>A goes to the sector register.</summary>
    public const int Sector = 0x3d06;

    /// <summary>A goes to the data register.</summary>
    public const int Data = 0x3d09;

    /// <summary>Runs command A and waits for INTRQ; A is the status.</summary>
    public const int Wait = 0x3d0c;

    /// <summary>Runs command A, and stores every byte from HL on; A is the status.</summary>
    public const int Read = 0x3d0f;

    /// <summary>Runs command A, and gives it every byte from HL on; A is the status.</summary>
    public const int Write = 0x3d12;

    /// <summary>A is the status.</summary>
    public const int Status = 0x3d15;

    /// <summary>As <see cref="Read"/>, with about 270 T a byte: slower than the disk.</summary>
    public const int SlowRead = 0x3d18;

    /// <summary>A, B, C and D are the status, track, sector and data registers.</summary>
    public const int Registers = 0x3d1b;

    /// <summary>Starts command A and returns at once.</summary>
    public const int Command = 0x3d1e;

    /// <summary>Waits for INTRQ; A is the status.</summary>
    public const int WaitIntrq = 0x3d21;

    /// <summary>Polls the status 65,536 times; A counts the Index bit's rising edges.</summary>
    public const int IndexCount = 0x3d24;

    /// <summary>Where a call's data goes.</summary>
    public const int Buffer = 0x9000;

    /* The routines in the table's order; their jumps are relative */
    private static readonly byte[][] _routines =
    [
        [0xd3, 0xff, 0xc9], // OUT ($FF),A; RET
        [0xd3, 0x3f, 0xc9],
        [0xd3, 0x5f, 0xc9],
        [0xd3, 0x7f, 0xc9],
        // OUT ($1F),A; w: IN A,($FF); AND $80; JR Z,w; IN A,($1F); RET
        [0xd3, 0x1f, 0xdb, 0xff, 0xe6, 0x80, 0x28, 0xfa, 0xdb, 0x1f, 0xc9],
        // OUT ($1F),A; l: IN A,($FF); BIT 6,A; JR NZ,d; AND $80; JR Z,l; IN A,($1F); RET
        // d: IN A,($7F); LD (HL),A; INC HL; JR l
        [
            0xd3, 0x1f, 0xdb, 0xff, 0xcb, 0x77, 0x20, 0x07, 0xe6, 0x80, 0x28, 0xf6, 0xdb, 0x1f, 0xc9,
            0xdb, 0x7f, 0x77, 0x23, 0x18, 0xed,
        ],
        // The same loop; d: LD A,(HL); OUT ($7F),A; INC HL; JR l
        [
            0xd3, 0x1f, 0xdb, 0xff, 0xcb, 0x77, 0x20, 0x07, 0xe6, 0x80, 0x28, 0xf6, 0xdb, 0x1f, 0xc9,
            0x7e, 0xd3, 0x7f, 0x23, 0x18, 0xed,
        ],
        [0xdb, 0x1f, 0xc9],
        // The same loop; d: LD B,20; x: DJNZ x; IN A,($7F); LD (HL),A; INC HL; JR l
        [
            0xd3, 0x1f, 0xdb, 0xff, 0xcb, 0x77, 0x20, 0x07, 0xe6, 0x80, 0x28, 0xf6, 0xdb, 0x1f, 0xc9,
            0x06, 0x14, 0x10, 0xfe, 0xdb, 0x7f, 0x77, 0x23, 0x18, 0xe9,
        ],
        // IN A,($3F); LD B,A; IN A,($5F); LD C,A; IN A,($7F); LD D,A; IN A,($1F); RET
        [0xdb, 0x3f, 0x47, 0xdb, 0x5f, 0x4f, 0xdb, 0x7f, 0x57, 0xdb, 0x1f, 0xc9],
        [0xd3, 0x1f, 0xc9],
        [0xdb, 0xff, 0xe6, 0x80, 0x28, 0xfa, 0xdb, 0x1f, 0xc9],
        // LD BC,0; LD DE,0; LD H,0; l: IN A,($1F); AND 2; CP H; JR Z,n; LD H,A; OR A; JR Z,n; INC BC
        // n: DEC DE; LD A,D; OR E; JR NZ,l; LD A,C; RET
        [
            0x01, 0x00, 0x00, 0x11, 0x00, 0x00, 0x26, 0x00,
            0xdb, 0x1f, 0xe6, 0x02, 0xbc, 0x28, 0x05, 0x67, 0xb7, 0x28, 0x01, 0x03,
            0x1b, 0x7a, 0xb3, 0x20, 0xef, 0x79, 0xc9,
        ],
    ];

    /// <summary>The 16K ROM.</summary>
    public static byte[] Build()
    {
        var rom = new byte[0x4000];
        var address = Sys + (3 * _routines.Length);
        for (var i = 0; i < _routines.Length; i++)
        {
            rom[Sys + (3 * i)] = 0xc3;
            rom[Sys + (3 * i) + 1] = (byte)address;
            rom[Sys + (3 * i) + 2] = (byte)(address >> 8);
            _routines[i].CopyTo(rom, address);
            address += _routines[i].Length;
        }
        return rom;
    }

    /// <summary>
    /// Calls a routine from RAM as a program does, with interrupts off and 48 BASIC paged in, which
    /// arms the trap. The tacts are from the CALL to the return.
    /// </summary>
    public static CallResult Call(this ZxSpectrum128Machine machine, int entry, byte a = 0)
    {
        const int Stub = 0x8000;
        machine.InitCode(
            [
                0xf3, // DI
                0x01, 0xfd, 0x7f, 0x3e, 0x10, 0xed, 0x79, // LD BC,$7FFD; LD A,$10; OUT (C),A
                0x21, Buffer & 0xff, Buffer >> 8, // LD HL,Buffer
                0x3e, a, // LD A,a
                0xcd, (byte)entry, (byte)(entry >> 8), // CALL entry
                0x00, // NOP: its fetch pages the ROM out
                0x18, 0xfe, // JR $
            ],
            Stub);
        machine.Cpu.SP = 0x7ff0;
        machine.Cpu.PC = Stub;
        RunTo(machine, Stub + 13);
        var start = machine.Tacts;
        RunTo(machine, Stub + 16);
        var tacts = machine.Tacts - start;
        RunTo(machine, Stub + 17);
        return new CallResult((byte)(machine.Cpu.AF >> 8), machine.Cpu.BC, machine.Cpu.DE, machine.Cpu.HL, tacts);
    }

    /// <summary>Runs instructions until the PC is at an address; an exception after 400 frames' time.</summary>
    public static void RunTo(this ZxSpectrum128Machine machine, int address)
    {
        var limit = machine.Tacts + (400L * machine.TactsInFrame);
        do
        {
            machine.ExecuteInstruction();
            if (machine.Tacts > limit)
            {
                throw new TimeoutException($"The PC is ${machine.Cpu.PC:X4}, and did not come to ${address:X4}.");
            }
        }
        while (machine.Cpu.PC != address);
    }
}

/// <summary>What a routine left: the registers, and the tacts it took.</summary>
internal readonly record struct CallResult(byte A, int BC, int DE, int HL, long Tacts)
{
    /// <summary>The bytes a reading routine stored.</summary>
    public int Stored => HL - Beta128TestRom.Buffer;
}
