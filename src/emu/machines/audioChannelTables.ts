/*
 * The sound sources of the machines on `common/wasm/audio-channels.c` and of the HT-1080Z, for the
 * audio mixer. The slots are the cores': the Z88's
 * speaker and the TVC's sound generator are slot 0; the RC2014's AY 0-2; the Enterprise's DAVE channels 0-3 (tone 0-2,
 * noise); the HT-1080Z's 0 the beeper, 1-3 the AY; the C64's SID voices 1-3 are slots 0-2;
 * the VIC-20's low, middle and high voice and its noise 0-3.
 */

import { WasmAudioChannelMixer, type AudioMixerCore, type CoreAudioChannel } from "./wasmAudioChannelMixer";

export const Z88_AUDIO_CHANNELS: readonly CoreAudioChannel[] = [
  {
    id: "speaker",
    slot: 0,
    labelKey: "emu.audioMixer.channel.speaker",
    group: "blink",
    groupLabelKey: "emu.audioMixer.group.blink"
  }
];

/** The TEC-1 (`tec1-audio.c`): its speaker, port 1 bit 7 */
export const TEC1_AUDIO_CHANNELS: readonly CoreAudioChannel[] = [
  {
    id: "speaker",
    slot: 0,
    labelKey: "emu.audioMixer.channel.speaker",
    group: "port1",
    groupLabelKey: "emu.audioMixer.group.port1"
  }
];

/** The TEC-1G (`tec1g-audio.c`): its speaker, port 01h bit 7, the TEC-1's */
export const TEC1G_AUDIO_CHANNELS: readonly CoreAudioChannel[] = TEC1_AUDIO_CHANNELS;

/** The Southern Cross (`sc-audio.c`): its speaker, port 85h bit 7 */
export const SC_AUDIO_CHANNELS: readonly CoreAudioChannel[] = [
  {
    id: "speaker",
    slot: 0,
    labelKey: "emu.audioMixer.channel.speaker",
    group: "port85",
    groupLabelKey: "emu.audioMixer.group.port85h"
  }
];

export const TVC_AUDIO_CHANNELS: readonly CoreAudioChannel[] = [
  {
    id: "sound",
    slot: 0,
    labelKey: "emu.audioMixer.channel.sound",
    group: "sound",
    groupLabelKey: "emu.audioMixer.group.soundGenerator"
  }
];

export const EP_AUDIO_CHANNELS: readonly CoreAudioChannel[] = [
  { id: "tone0", slot: 0, labelKey: "emu.audioMixer.channel.tone0", group: "dave", groupLabelKey: "emu.audioMixer.group.dave" },
  { id: "tone1", slot: 1, labelKey: "emu.audioMixer.channel.tone1", group: "dave", groupLabelKey: "emu.audioMixer.group.dave" },
  { id: "tone2", slot: 2, labelKey: "emu.audioMixer.channel.tone2", group: "dave", groupLabelKey: "emu.audioMixer.group.dave" },
  { id: "noise", slot: 3, labelKey: "emu.audioMixer.channel.noise", group: "dave", groupLabelKey: "emu.audioMixer.group.dave" }
];

/** The SAM Coupé (`sam-audio.c`): the SAA 1099's two sides, the beeper (FEh bit 4) and the tape's EAR level */
export const SAM_AUDIO_CHANNELS: readonly CoreAudioChannel[] = [
  { id: "saaLeft", slot: 0, labelKey: "emu.audioMixer.channel.saaLeft", group: "saa", groupLabelKey: "emu.audioMixer.group.saa" },
  { id: "saaRight", slot: 1, labelKey: "emu.audioMixer.channel.saaRight", group: "saa", groupLabelKey: "emu.audioMixer.group.saa" },
  { id: "beeper", slot: 2, labelKey: "emu.audioMixer.channel.beeper", group: "asic", groupLabelKey: "emu.audioMixer.group.asic" },
  { id: "tape", slot: 3, labelKey: "emu.audioMixer.channel.tape", group: "asic", groupLabelKey: "emu.audioMixer.group.asic" }
];

export const HT1080Z_AUDIO_CHANNELS: readonly CoreAudioChannel[] = [
  {
    id: "beeper",
    slot: 0,
    labelKey: "emu.audioMixer.channel.beeper",
    group: "portFf",
    groupLabelKey: "emu.audioMixer.group.portFf"
  },
  { id: "ayA", slot: 1, labelKey: "emu.audioMixer.channel.ayA", group: "ay", groupLabelKey: "emu.audioMixer.group.ay8910" },
  { id: "ayB", slot: 2, labelKey: "emu.audioMixer.channel.ayB", group: "ay", groupLabelKey: "emu.audioMixer.group.ay8910" },
  { id: "ayC", slot: 3, labelKey: "emu.audioMixer.channel.ayC", group: "ay", groupLabelKey: "emu.audioMixer.group.ay8910" }
];

/** The RC2014's sound module (`rc2014-sound.c`), heard only while it is plugged in */
export const RC2014_AUDIO_CHANNELS: readonly CoreAudioChannel[] = [
  { id: "ayA", slot: 0, labelKey: "emu.audioMixer.channel.ayA", group: "ay", groupLabelKey: "emu.audioMixer.group.ym2149" },
  { id: "ayB", slot: 1, labelKey: "emu.audioMixer.channel.ayB", group: "ay", groupLabelKey: "emu.audioMixer.group.ym2149" },
  { id: "ayC", slot: 2, labelKey: "emu.audioMixer.channel.ayC", group: "ay", groupLabelKey: "emu.audioMixer.group.ym2149" }
];

/**
 * The audio mixer of a core whose sources do not follow the model
 * @param prefix The core's export prefix
 * @param channels The core's sources
 * @param getCore The live core, undefined before it is loaded
 */
export const C64_AUDIO_CHANNELS: readonly CoreAudioChannel[] = [
  { id: "voice1", slot: 0, labelKey: "emu.audioMixer.channel.voice1", group: "sid", groupLabelKey: "emu.audioMixer.group.sid" },
  { id: "voice2", slot: 1, labelKey: "emu.audioMixer.channel.voice2", group: "sid", groupLabelKey: "emu.audioMixer.group.sid" },
  { id: "voice3", slot: 2, labelKey: "emu.audioMixer.channel.voice3", group: "sid", groupLabelKey: "emu.audioMixer.group.sid" }
];

/** The VIC-20's VIC (`vic20-audio.c`) */
export const VIC20_AUDIO_CHANNELS: readonly CoreAudioChannel[] = [
  { id: "low", slot: 0, labelKey: "emu.audioMixer.channel.vicLow", group: "vic", groupLabelKey: "emu.audioMixer.group.vic" },
  { id: "middle", slot: 1, labelKey: "emu.audioMixer.channel.vicMiddle", group: "vic", groupLabelKey: "emu.audioMixer.group.vic" },
  { id: "high", slot: 2, labelKey: "emu.audioMixer.channel.vicHigh", group: "vic", groupLabelKey: "emu.audioMixer.group.vic" },
  { id: "noise", slot: 3, labelKey: "emu.audioMixer.channel.vicNoise", group: "vic", groupLabelKey: "emu.audioMixer.group.vic" }
];

export function createFixedAudioMixer(
  prefix: string,
  channels: readonly CoreAudioChannel[],
  getCore: () => AudioMixerCore | undefined
): WasmAudioChannelMixer {
  return new WasmAudioChannelMixer({
    prefix,
    getCore,
    channels: () => channels,
    sampleCountExport: `${prefix}GetAudioSampleCount`
  });
}
