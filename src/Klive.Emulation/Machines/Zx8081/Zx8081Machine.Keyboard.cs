// The Sinclair keyboard matrix (the current Klive IDE's zx-spectrum-keyboard.c, which its zx8081.c
// includes too), commit 9189b86a72 (ZX80 and ZX81 plan, N1). The keys are numbered as the Spectrum's
// (SpectrumKey): SHIFT is Caps Shift's place, NEW LINE is ENTER's, and the full stop is Symbol Shift's.

namespace Klive.Emulation.Machines.Zx8081;

public sealed partial class Zx8081Machine
{
    private readonly byte[] _keyboardLines = new byte[8];

    /* The keys down on the lines a port read selects, for each selection */
    private readonly byte[] _keyboardSelectedLineValue = new byte[256];

    private void RebuildKeyboardSelectedLineValues()
    {
        for (var selected = 0; selected < 256; selected++)
        {
            byte status = 0;
            for (var line = 0; line < 8; line++)
            {
                if ((selected & (1 << line)) != 0)
                {
                    status |= _keyboardLines[line];
                }
            }
            _keyboardSelectedLineValue[selected] = status;
        }
    }

    private void ResetKeyboard()
    {
        Array.Clear(_keyboardLines);
        RebuildKeyboardSelectedLineValues();
    }

    /// <summary>Presses or releases a key: <paramref name="key"/> is its line times 5 plus its bit (0-39); others are ignored.</summary>
    public void SetKeyStatus(int key, bool down)
    {
        if ((uint)key >= 40)
        {
            return;
        }
        var mask = 1 << (key % 5);
        ref var line = ref _keyboardLines[key / 5];
        line = (byte)(down ? line | mask : line & ~mask);
        RebuildKeyboardSelectedLineValues();
    }

    /// <summary>The pressed keys of a matrix line, one bit a key.</summary>
    public byte GetKeyboardLine(int line) => _keyboardLines[line & 0x07];
}
