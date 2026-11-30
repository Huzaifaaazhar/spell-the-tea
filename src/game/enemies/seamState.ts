/** Shared state of the final battle (written by the Fractured Dimension, read by AI and damage rules). */
export const seamState = {
  /** Seam pylons still standing (stage one barrier). */
  pylons: 0,
  /** Teleport anchors for stage two (world positions). */
  anchors: [] as [number, number, number][],
};
