import { useSyncExternalStore } from 'react';
import { loadGameHistory } from '../storage/storage';
import type { ActionInput } from '../net/remote-table';
import type { HumanActions } from './game-controller';

export const newHints = { enabled: true, turn: 0, claim: 0 };
type Hints = typeof newHints;
type Decision = 'turn' | 'claim';
const key = 'maciokyu.tableHints.v1';
const limit = 3;

export function hintsEnabled(hints: Hints) {
  return hints.enabled && (hints.turn < limit || hints.claim < limit);
}

type HintActions = Pick<HumanActions, 'canDiscard' | 'canSelfDrawHu' | 'canPaoChin' | 'ankongOptions' | 'kakanOptions'> & {
  claim?: { canHu: boolean } | null;
};

export function hintLine(hints: Hints, focus: Decision | null, actions: HintActions, selected: boolean) {
  if (!focus || !hints.enabled || hints[focus] >= limit) return null;
  if (focus === 'claim' ? actions.claim?.canHu : actions.canSelfDrawHu) return 'Ketuk Hu untuk menang';
  if (focus === 'claim') return 'Klaim atau Lew';
  if (actions.canPaoChin) return 'Pao Chin atau Buang';
  if (actions.ankongOptions.length || actions.kakanOptions.length) return 'Kong atau Buang';
  if (!actions.canDiscard) return null; // The online engine draws before publishing the turn.
  return selected ? 'Ketuk Buang' : 'Pilih tile → Buang';
}

export function afterAction(hints: Hints, action: ActionInput['type']): Hints {
  const kind = action === 'discard' ? 'turn' : action === 'claim' || action === 'pass' ? 'claim' : null;
  if (!kind || !hints.enabled || hints[kind] >= limit) return hints;
  return { ...hints, [kind]: hints[kind] + 1 };
}

function read(): Hints | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (typeof data?.enabled === 'boolean' && [data.turn, data.claim].every(n => Number.isInteger(n) && n >= 0)) return data;
  } catch { /* Storage may be disabled. */ }
}

function initialHints() {
  return loadGameHistory().length >= limit ? { ...newHints, enabled: false } : newHints;
}

let current = read() ?? initialHints();
let memoryOnly = false;
const listeners = new Set<() => void>();
function publish(next: Hints) {
  if (current.enabled === next.enabled && current.turn === next.turn && current.claim === next.claim) return;
  current = next;
  listeners.forEach(fn => fn());
}
function onStorage(event: StorageEvent) {
  if (event.key !== key && event.key !== null) return;
  memoryOnly = false;
  publish(read() ?? initialHints());
}
export function subscribeHints(listener: () => void) {
  if (!listeners.size) {
    window.addEventListener('storage', onStorage);
    if (!memoryOnly) publish(read() ?? current);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener('storage', onStorage);
  };
}
export function useHints() {
  return useSyncExternalStore(subscribeHints, () => current, () => current);
}
function save(next: Hints) {
  try {
    localStorage.setItem(key, JSON.stringify(next));
    memoryOnly = false;
  } catch { memoryOnly = true; }
  publish(next);
}
export function enableHints(enabled: boolean) { save({ ...newHints, enabled }); }
export function recordAction(action: ActionInput['type']) {
  const latest = memoryOnly ? current : read() ?? current;
  const next = afterAction(latest, action);
  if (next === latest) publish(latest);
  else save(next);
}
