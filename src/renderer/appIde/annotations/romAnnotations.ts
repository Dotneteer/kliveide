import { useSyncExternalStore } from "react";

import type { RomLayer, RomLayersOf } from "./romLayer";
import type { RomPartitionInfo } from "./romAnnotationLoader";

/*
 * The ROM layers of the machine running now, by ROM partition
 * (`dev/patterns/annotations.md`, "ROM Annotations").
 *
 * Filled by the ROM annotation loader whenever the machine's ROM sources change (a machine start,
 * a ROM property change) or a layer is edited; read by the shared resolver. A module singleton, like
 * the active annotation set, because one IDE window has one machine.
 */

type Listener = () => void;

let layers = new Map<number, readonly RomLayer[]>();
let partitions: RomPartitionInfo[] = [];
let layersOf: RomLayersOf | undefined;
const listeners = new Set<Listener>();

/** Replace every partition's layers. An empty map means no ROM annotations. */
export function setRomLayers(next: Map<number, readonly RomLayer[]>): void {
  layers = next;
  // --- A new function identity per change: it is what the resolver's memo keys on
  layersOf = next.size > 0 ? (partition) => layers.get(partition) ?? [] : undefined;
  listeners.forEach((listener) => listener());
}

/** Replace everything known about the ROM partitions: their sources, user paths and layers. */
export function setRomPartitions(next: RomPartitionInfo[]): void {
  partitions = next;
  setRomLayers(
    new Map(next.filter((info) => info.layers.length > 0).map((info) => [info.partition, info.layers]))
  );
}

/** What is known about each ROM partition. */
export function getRomPartitions(): readonly RomPartitionInfo[] {
  return partitions;
}

/** What is known about one ROM partition. */
export function getRomPartition(partition: number): RomPartitionInfo | undefined {
  return partitions.find((info) => info.partition === partition);
}

/** The layers of one partition, or none. */
export function getRomLayers(partition: number): readonly RomLayer[] {
  return layers.get(partition) ?? [];
}

/** Every partition with layers. */
export function getRomLayerPartitions(): number[] {
  return [...layers.keys()];
}

/** The lookup the resolver takes, or `undefined` when no ROM has annotations. */
export function getRomLayersOf(): RomLayersOf | undefined {
  return layersOf;
}

export function subscribeRomLayers(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The lookup, re-rendering when the layers change. */
export function useRomLayersOf(): RomLayersOf | undefined {
  return useSyncExternalStore(subscribeRomLayers, getRomLayersOf, getRomLayersOf);
}

// --- Another CPU's address space (the C64's drive 8): its own ROM partitions, apart from the machine's, so that
// --- nothing that walks the machine's ROM partitions (routine labels, `ROM:` conditions, `bp ROM:`) meets them
let otherSpaces = new Map<string, { partitions: RomPartitionInfo[]; layersOf?: RomLayersOf }>();

/** Replace the ROM partitions of every other CPU's address space, by address space (`drive8`). */
export function setAddressSpaceRomPartitions(next: Map<string, RomPartitionInfo[]>): void {
  otherSpaces = new Map(
    [...next].map(([space, infos]) => {
      const byPartition = new Map(
        infos.filter((info) => info.layers.length > 0).map((info) => [info.partition, info.layers] as const)
      );
      // --- A new function identity per change, as `setRomLayers`
      const layersOf: RomLayersOf | undefined =
        byPartition.size > 0 ? (partition) => byPartition.get(partition) ?? [] : undefined;
      return [space, { partitions: infos, layersOf }] as const;
    })
  );
  listeners.forEach((listener) => listener());
}

/** What is known about one ROM partition of another CPU's address space. */
export function getAddressSpaceRomPartition(addressSpace: string, partition: number): RomPartitionInfo | undefined {
  return otherSpaces.get(addressSpace)?.partitions.find((info) => info.partition === partition);
}

/** The resolver's lookup for another CPU's address space, or `undefined` when its ROMs have no annotations. */
export function getAddressSpaceRomLayersOf(addressSpace: string | undefined): RomLayersOf | undefined {
  return addressSpace ? otherSpaces.get(addressSpace)?.layersOf : undefined;
}

/** That lookup, re-rendering when the layers change. */
export function useAddressSpaceRomLayersOf(addressSpace: string | undefined): RomLayersOf | undefined {
  const get = () => getAddressSpaceRomLayersOf(addressSpace);
  return useSyncExternalStore(subscribeRomLayers, get, get);
}

// --- A working copy appeared or went (`rom-ann-new`, a hand copy, a delete): the host reloads
const reloadListeners = new Set<Listener>();

/** Ask the ROM annotation host to read every page's sidecar again. */
export function requestRomAnnotationsReload(): void {
  reloadListeners.forEach((listener) => listener());
}

export function subscribeRomAnnotationsReload(listener: Listener): () => void {
  reloadListeners.add(listener);
  return () => {
    reloadListeners.delete(listener);
  };
}

/** For tests, which must not leak state between cases. */
export function resetRomLayersForTests(): void {
  layers = new Map();
  partitions = [];
  layersOf = undefined;
  otherSpaces = new Map();
  listeners.clear();
  reloadListeners.clear();
}
