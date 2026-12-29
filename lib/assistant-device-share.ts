export const snapshotKinds = ['crop', 'journal', 'handover', 'forecast', 'finance'] as const;
export type SnapshotKind = typeof snapshotKinds[number];

// A reviewed table can be read on a phone and by an assistant. Keep the saved
// book, raw storage keys and links to other gardens on the device.
export type DeviceSnapshot = {
  sections: {
    title: string;
    columns: string[];
    rows: (string | number | null)[][];
  }[];
  limits: string[];
};
