import { useSyncExternalStore } from "react";

/**
 * Tiny shared selection store for the homepage campus.
 *
 * The campus canvas is a fixed background layer while the selected
 * building card lives in the foreground workbench, so both subtrees read
 * the same selection without prop-drilling through HomePage.
 */

const listeners = new Set();
let snapshot = Object.freeze({ selectedId: null, hoveredId: null });

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return snapshot;
}

export function selectCampusBuilding(id) {
  const next = id || null;
  if (snapshot.selectedId === next) return;
  snapshot = Object.freeze({ ...snapshot, selectedId: next });
  emit();
}

export function hoverCampusBuilding(id) {
  const next = id || null;
  if (snapshot.hoveredId === next) return;
  snapshot = Object.freeze({ ...snapshot, hoveredId: next });
  emit();
}

// A spot only needs to wake up when its own highlight changes. Selectors
// must return a primitive or a stable reference between store updates.
export function useCampusSelection(select) {
  const read = select ? () => select(snapshot) : getSnapshot;
  return useSyncExternalStore(subscribe, read, read);
}
