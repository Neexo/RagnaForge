// Histórico de alterações da build (desfazer/refazer). Funções puras: o App guarda
// o estado e decide quando registrar (alterações seguidas e rápidas viram uma só).
export const HISTORY_LIMIT = 30;

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

export const initHistory = <T,>(present: T): History<T> => ({ past: [], present, future: [] });

/** Registra um novo estado (descarta o "refazer"). */
export function record<T>(h: History<T>, next: T, limit = HISTORY_LIMIT): History<T> {
  if (next === h.present) return h;
  const past = [...h.past, h.present];
  return { past: past.length > limit ? past.slice(past.length - limit) : past, present: next, future: [] };
}

/** Troca o estado atual sem criar entrada (ex.: mudança só visual). */
export const replacePresent = <T,>(h: History<T>, present: T): History<T> => ({ ...h, present });

export function undo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  const prev = h.past[h.past.length - 1];
  return { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] };
}

export function redo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  const [next, ...rest] = h.future;
  return { past: [...h.past, h.present], present: next, future: rest };
}

/** Atalho de teclado que não deve ser interceptado (campos de texto têm o próprio desfazer). */
export function isTextTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'textarea' || tag === 'select' || el.isContentEditable) return true;
  if (tag !== 'input') return false;
  const type = ((el as HTMLInputElement).type || 'text').toLowerCase();
  return !['checkbox', 'radio', 'range', 'button', 'submit', 'color', 'file'].includes(type);
}

/** Qual comando o atalho pede: Ctrl+Z desfaz; Ctrl+Y e Ctrl+Shift+Z refazem. */
export function shortcut(e: { key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }): 'undo' | 'redo' | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return null;
  const k = e.key.toLowerCase();
  if (k === 'z') return e.shiftKey ? 'redo' : 'undo';
  if (k === 'y' && !e.shiftKey) return 'redo';
  return null;
}

// ---------------------------------------------------------------------------
// Hook genérico (usado pela party): mesmo comportamento do histórico da build —
// alterações seguidas em menos de `debounceMs` viram uma só entrada.
// ---------------------------------------------------------------------------
import { useCallback, useRef, useState } from 'react';

export function useUndoable<T>(initial: T, debounceMs = 450) {
  const [state, setState] = useState<T>(initial);
  const hist = useRef<History<T>>(initHistory(initial));
  const pending = useRef<T | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [, bump] = useState(0);
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (pending.current !== null) {
      hist.current = record(hist.current, pending.current);
      pending.current = null;
      bump((v) => v + 1);
    }
  }, []);
  /** muda o estado; `track: false` = não entra no histórico (ex.: sincronização) */
  const set = useCallback((fn: (s: T) => T, track = true) => {
    setState((prev) => {
      const next = fn(prev);
      if (next === prev) return prev;
      if (!track) {
        if (pending.current !== null) pending.current = next;
        else hist.current = replacePresent(hist.current, next);
        return next;
      }
      pending.current = next;
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, debounceMs);
      return next;
    });
    bump((v) => v + 1);
  }, [debounceMs, flush]);
  const travel = useCallback((dir: 'undo' | 'redo') => {
    flush();
    const next = dir === 'undo' ? undo(hist.current) : redo(hist.current);
    if (next === hist.current) return;
    hist.current = next;
    setState(next.present);
    bump((v) => v + 1);
  }, [flush]);
  return {
    state, set, undo: () => travel('undo'), redo: () => travel('redo'), travel,
    canUndo: pending.current !== null || hist.current.past.length > 0,
    canRedo: pending.current === null && hist.current.future.length > 0,
  };
}
