// --- The keys of the changed sectors
export type ChangedSectors = Set<number>;

// --- The contents of the changed sectors, by sector key
export type SectorChanges = Map<number, Uint8Array>;
