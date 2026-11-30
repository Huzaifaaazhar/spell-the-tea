/** Set by the app shell: writes a save now (used for autosaves at story milestones). */
export const saveHooks = {
  persist: (() => Promise.resolve()) as () => Promise<void>,
};
