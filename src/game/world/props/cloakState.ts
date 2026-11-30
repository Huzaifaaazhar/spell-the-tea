/** Shared state for the Cloak of Levitation prop (it flies to the player in chapter one). */
export const cloakState = {
  /** The cloak cinematic is running (keep the cloak visible on its stand until launch). */
  flying: false,
  /** It has left the stand. */
  launched: false,
  /** 0..1 progress of the flight from the stand to the player. */
  flight: 0,
};
