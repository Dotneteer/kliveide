// Ported from the current Klive IDE's
// src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-keyboard.c, commit f0f84414ca (ZX Spectrum
// 48K plan, N2, N7): the keyboard matrix.

namespace Klive.Emulation.Spectrum;

public abstract partial class ZxSpectrumCore
{
    private void RebuildKeyboardSelectedLineValues()
    {
        for (var selectedLines = 0; selectedLines < 256; selectedLines++)
        {
            byte status = 0;
            for (var line = 0; line < 8; line++)
            {
                if ((selectedLines & (1 << line)) != 0)
                {
                    status |= _keyboardLines[line];
                }
            }
            _keyboardSelectedLineValue[selectedLines] = status;
        }
    }

    private protected void ResetKeyboard()
    {
        Array.Clear(_keyboardLines);
        RebuildKeyboardSelectedLineValues();
    }

    /// <summary>
    /// Presses or releases a key of the matrix: <paramref name="key"/> is its line times 5 plus
    /// its bit (0-39); others are ignored.
    /// </summary>
    public void SetKeyStatus(int key, bool down)
    {
        if ((uint)key >= 40)
        {
            return;
        }
        var line = key / 5;
        var mask = (byte)(1 << (key % 5));
        var oldValue = _keyboardLines[line];
        _keyboardLines[line] = down
            ? (byte)((_keyboardLines[line] | mask) & 0x1f)
            : (byte)(_keyboardLines[line] & ~mask & 0x1f);
        if (_keyboardLines[line] != oldValue)
        {
            RebuildKeyboardSelectedLineValues();
        }
    }

    /// <summary>The pressed keys of a matrix line, one bit a key.</summary>
    public byte GetKeyboardLine(int line) => _keyboardLines[line & 0x07];
}
