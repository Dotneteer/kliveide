import { useState } from "react";
import { HistoryPresentBanner } from "../debugger/history/HistoryPresentBanner";
import { useEmuStateListener } from "../useStateRefresh";
import { useEmuApi } from "@renderer/core/EmuApi";
import { useT } from "@common/i18n/useT";
import type { MessageKey } from "@common/i18n/keys.generated";
import { Bit8Value, FlagValue, SimpleValue } from "@renderer/controls/data/registers";
import { DataPanel, DataRow, EmptyState, SectionHeader } from "@renderer/controls/data";
import regStyles from "@renderer/controls/data/Registers.module.scss";
import { toHexa2, toHexa4 } from "@renderer/appIde/services/ide-commands";
import type { C64SidDebugState, C64SidEnvelopeState, C64SidVoice } from "@emu/machines/commodore/c64/C64DebugState";

/** The token every value in this panel is drawn with, as in the other converted state panels */
const VALUE_FILL = "--color-state-value";

/** The envelope's states */
const ENVELOPE_STATES: Record<C64SidEnvelopeState, MessageKey> = {
  attack: "panels.side.c64Sid.envelopeState.attack",
  decaySustain: "panels.side.c64Sid.envelopeState.decaySustain",
  release: "panels.side.c64Sid.envelopeState.release"
};

/** The selected waveforms' short names (the register's bit names), or "-" */
const waveforms = (v: C64SidVoice) =>
  [v.triangle && "TRI", v.sawtooth && "SAW", v.pulse && "PUL", v.noise && "NOI"].filter(Boolean).join("+") || "-";

/** One voice: frequency, pulse width, the control register, ADSR and the envelope */
const VoiceSection = ({ voice, n }: { voice: C64SidVoice; n: number }) => {
  const t = useT();
  return (
    <>
      <SectionHeader title={t("panels.side.c64Sid.voice", { n })} />
      <DataRow dense>
        <SimpleValue
          label="FREQ"
          value={`$${toHexa4(voice.freq)}`}
          tooltip={t("panels.side.c64Sid.freq")}
          valueXclass={regStyles.stateValue}
          fullWidth
        />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="HZ"
          value={t("panels.side.c64Sid.hzValue", { hz: voice.frequencyHz.toFixed(1) })}
          tooltip={t("panels.side.c64Sid.hz")}
          valueXclass={regStyles.stateValue}
          fullWidth
        />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="PW"
          value={t("panels.side.c64Sid.pwValue", { pw: `$${toHexa4(voice.pw).slice(1)}`, percent: voice.pulsePercent.toFixed(1) })}
          tooltip={t("panels.side.c64Sid.pw")}
          valueXclass={regStyles.stateValue}
          fullWidth
        />
      </DataRow>
      <DataRow dense>
        <Bit8Value label="CTRL" value={voice.control} tooltip={t("panels.side.c64Sid.control")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="WAVE" value={waveforms(voice)} tooltip={t("panels.side.c64Sid.wave")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <FlagValue label="GATE" value={voice.gate} tooltip={t("panels.side.c64Sid.gate")} iconFill={VALUE_FILL} />
        <FlagValue label="SYNC" value={voice.sync} tooltip={t("panels.side.c64Sid.sync")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <FlagValue label="RING" value={voice.ring} tooltip={t("panels.side.c64Sid.ring")} iconFill={VALUE_FILL} />
        <FlagValue label="TEST" value={voice.test} tooltip={t("panels.side.c64Sid.test")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="A" value={voice.attack} tooltip={t("panels.side.c64Sid.attack")} valueXclass={regStyles.stateValue} />
        <SimpleValue label="D" value={voice.decay} tooltip={t("panels.side.c64Sid.decay")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="S" value={voice.sustain} tooltip={t("panels.side.c64Sid.sustain")} valueXclass={regStyles.stateValue} />
        <SimpleValue label="R" value={voice.release} tooltip={t("panels.side.c64Sid.release")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <SimpleValue
          label="ENV"
          value={t("panels.side.c64Sid.envValue", { level: toHexa2(voice.envelope), state: t(ENVELOPE_STATES[voice.envelopeState]) })}
          tooltip={t("panels.side.c64Sid.env")}
          valueXclass={regStyles.stateValue}
          fullWidth
        />
      </DataRow>
    </>
  );
};

/**
 * The C64's SID (`dev/plans/commodore/IDE_INTEGRATION.md` §6, step 7j): the chip model and the volume, each
 * voice's frequency (in Hz too), pulse width, waveforms and control bits, ADSR with the envelope's level and
 * phase, the filter (cutoff, resonance, routing, mode, 3OFF), and what OSC3 and ENV3 read.
 */
export const C64SidPanel = () => {
  const t = useT();
  const emuApi = useEmuApi();
  const [state, setState] = useState<C64SidDebugState>(null);

  useEmuStateListener(emuApi, async () => setState(await emuApi.getC64SidState()));

  if (!state) {
    return (
      <DataPanel autoHeight>
        <EmptyState message={t("panels.side.c64Sid.notAvailable")} />
      </DataPanel>
    );
  }

  return (
    <DataPanel autoHeight>
      <HistoryPresentBanner subject="c64Sid" />
      <DataRow dense>
        <SimpleValue label="CHIP" value={state.model} tooltip={t("panels.side.c64Sid.chip")} valueXclass={regStyles.stateValue} fullWidth />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="VOL" value={state.volume} tooltip={t("panels.side.c64Sid.volume")} valueXclass={regStyles.stateValue} />
      </DataRow>

      {state.voices.map((voice, i) => (
        <VoiceSection key={i} voice={voice} n={i + 1} />
      ))}

      <SectionHeader title={t("panels.side.c64Sid.filter")} />
      <DataRow dense>
        <SimpleValue
          label="FC"
          value={`$${toHexa4(state.cutoff).slice(1)}`}
          tooltip={t("panels.side.c64Sid.cutoff")}
          valueXclass={regStyles.stateValue}
          fullWidth
        />
      </DataRow>
      <DataRow dense>
        <SimpleValue label="RES" value={state.resonance} tooltip={t("panels.side.c64Sid.resonance")} valueXclass={regStyles.stateValue} />
      </DataRow>
      <DataRow dense>
        <FlagValue label="FLT1" value={(state.filterRouting & 1) !== 0} tooltip={t("panels.side.c64Sid.filt", { n: 1 })} iconFill={VALUE_FILL} />
        <FlagValue label="FLT2" value={(state.filterRouting & 2) !== 0} tooltip={t("panels.side.c64Sid.filt", { n: 2 })} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <FlagValue label="FLT3" value={(state.filterRouting & 4) !== 0} tooltip={t("panels.side.c64Sid.filt", { n: 3 })} iconFill={VALUE_FILL} />
        <FlagValue label="FLTX" value={(state.filterRouting & 8) !== 0} tooltip={t("panels.side.c64Sid.filtExt")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <FlagValue label="LP" value={state.lowPass} tooltip={t("panels.side.c64Sid.lowPass")} iconFill={VALUE_FILL} />
        <FlagValue label="BP" value={state.bandPass} tooltip={t("panels.side.c64Sid.bandPass")} iconFill={VALUE_FILL} />
      </DataRow>
      <DataRow dense>
        <FlagValue label="HP" value={state.highPass} tooltip={t("panels.side.c64Sid.highPass")} iconFill={VALUE_FILL} />
        <FlagValue label="3OFF" value={state.voice3Off} tooltip={t("panels.side.c64Sid.voice3Off")} iconFill={VALUE_FILL} />
      </DataRow>

      <SectionHeader title={t("panels.side.c64Sid.readBack")} />
      <DataRow dense>
        <SimpleValue label="OSC3" value={toHexa2(state.osc3)} tooltip={t("panels.side.c64Sid.osc3")} valueXclass={regStyles.stateValue} />
        <SimpleValue label="ENV3" value={toHexa2(state.env3)} tooltip={t("panels.side.c64Sid.env3")} valueXclass={regStyles.stateValue} />
      </DataRow>
    </DataPanel>
  );
};
