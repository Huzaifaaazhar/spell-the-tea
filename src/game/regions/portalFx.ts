import { create } from 'zustand';

/** Drives the DOM swirl played when the player steps through a portal. */
export const usePortalFx = create<{ n: number }>(() => ({ n: 0 }));
export const portalFx = {
  pulse: () => usePortalFx.setState({ n: usePortalFx.getState().n + 1 }),
};
