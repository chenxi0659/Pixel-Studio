/** Fabric resolves the hit; the shell handles the same native event after it bubbles. */
export const canvasContextTargets = new WeakMap<Event, string>()
