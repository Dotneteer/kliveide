import type { AudioSample } from "@emu/abstractions/IAudioDevice";

/** The DC filter's cut-off, as the other cores' (`AudioDeviceBase.DC_FILTER_CUTOFF_HZ`); the core has no `exp` */
export const DC_FILTER_CUTOFF_HZ = 1.4;

/**
 * A frame's samples from a core's buffer of left and right doubles, into objects used again in every frame
 * @returns `samples`
 */
export function readStereoSamples(values: Float64Array, count: number, samples: AudioSample[]): AudioSample[] {
  for (let i = 0; i < count; i++) {
    const sample = samples[i];
    if (sample) {
      sample.left = values[i * 2];
      sample.right = values[i * 2 + 1];
    } else {
      samples.push({ left: values[i * 2], right: values[i * 2 + 1] });
    }
  }
  samples.length = count;
  return samples;
}
