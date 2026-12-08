// Ported from the current Klive IDE's src/emu/machines/zxSpectrum/wasm/common/zx-spectrum-frame.c,
// commit f0f84414ca (ZX Spectrum 48K plan, N2, N7): the frame loop. The RZX playback steps and the
// tact rebase are not ported (N5, N7).

namespace Klive.Emulation.Spectrum;

public abstract partial class ZxSpectrumCore
{
    /* The current frame's length in T-states, the clock multiplier included (ZXS_FRAME_LENGTH) */
    private protected abstract int FrameLength { get; }

    /// <summary>
    /// Runs the machine to the end of its frame, or on from where a frame stopped mid-way. A fast
    /// frame records no bus events.
    /// </summary>
    public void ExecuteFrame()
    {
        /* A frame a stop target or the debug loop left mid-way goes on where it stopped */
        if (_frameCompleted || !_frameBegun)
        {
            BeginMachineFrame();
        }
        _captureBusEvents = false;
        Cpu.ClearBusEvents();

        var frameEndTact = _nextFrameStartTact + FrameLength;
        while (_tacts < frameEndTact)
        {
            ExecuteInstruction();
            // History: z80HistoryStopNow() ends the frame at a history stop target.
            if (_frameCompleted)
            {
                break;
            }
        }
        _captureBusEvents = true;
    }
}
