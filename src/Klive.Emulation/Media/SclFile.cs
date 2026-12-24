// Ported from the SCL part of the current Klive IDE's src/emu/machines/disk/trd/trdImage.ts, commit
// 9189b86a72 (ZX Spectrum clones plan, D3). Its source for the format is the Sinclair Wiki.

using System.Buffers.Binary;

namespace Klive.Emulation.Media;

/// <summary>What is wrong with an SCL file that can be read all the same.</summary>
public enum SclWarning
{
    /// <summary>Nothing.</summary>
    None,

    /// <summary>The checksum at its end is not its contents'.</summary>
    WrongChecksum,

    /// <summary>It ends without a checksum.</summary>
    NoChecksum,
}

/// <summary>
/// Reads <c>.scl</c> files: the files of a TR-DOS disk without the disk. After the signature come the
/// number of files, 14 bytes for each as in the catalogue, their sectors, and the sum of all of it.
/// </summary>
/// <remarks>
/// An SCL has no room for what else a disk holds, so a machine's changes cannot go back to one: the
/// disk made of it is a TRD file's.
/// </remarks>
public static class SclFile
{
    private const int HeaderSize = 14;

    private static ReadOnlySpan<byte> Signature => "SINCLAIR"u8;

    /// <summary>Whether a file's bytes start as an SCL's.</summary>
    public static bool IsScl(ReadOnlySpan<byte> contents) => contents.Length > Signature.Length && contents.StartsWith(Signature);

    /// <summary>
    /// The TRD file of a double-sided disk of 80 cylinders with an SCL's files, in their order. A file
    /// that is no SCL, ends early or holds too much is a <see cref="DiskFormatException"/>; the checksum
    /// is a convention, so without a right one there is a warning only.
    /// </summary>
    public static byte[] ToTrd(ReadOnlySpan<byte> contents, out SclWarning warning)
    {
        if (!IsScl(contents))
        {
            throw new DiskFormatException(DiskFormatError.NotScl, "The file is not an SCL file.");
        }
        int count = contents[Signature.Length];
        var firstHeader = Signature.Length + 1;
        var position = firstHeader + (count * HeaderSize);
        if (position > contents.Length)
        {
            throw new DiskFormatException(DiskFormatError.Truncated, "The SCL file ends in its list of files.");
        }
        var disk = TrdFile.CreateBlank(80, 2);
        for (var i = 0; i < count; i++)
        {
            var header = contents.Slice(firstHeader + (i * HeaderSize), HeaderSize);
            var length = header[13] * TrdFile.SectorSize;
            if (position + length > contents.Length)
            {
                throw new DiskFormatException(DiskFormatError.Truncated, $"The SCL file ends in its file {i + 1} of {count}.");
            }
            TrdFile.AddFile(disk, header, contents.Slice(position, length));
            position += length;
        }

        warning = SclWarning.NoChecksum;
        if (position + 4 <= contents.Length)
        {
            var sum = 0u;
            foreach (var b in contents[..position])
            {
                sum += b;
            }
            warning = BinaryPrimitives.ReadUInt32LittleEndian(contents[position..]) == sum ? SclWarning.None : SclWarning.WrongChecksum;
        }
        return disk;
    }
}
