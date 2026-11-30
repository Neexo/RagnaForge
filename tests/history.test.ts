import { describe, expect, it } from 'vitest';
import { HISTORY_LIMIT, initHistory, isTextTarget, record, redo, replacePresent, shortcut, undo } from '../src/utils/history';

describe('desfazer / refazer', () => {
  it('desfaz e refaz na ordem', () => {
    let h = initHistory('a');
    h = record(h, 'b');
    h = record(h, 'c');
    h = undo(h);
    expect(h.present).toBe('b');
    h = undo(h);
    expect(h.present).toBe('a');
    expect(undo(h)).toBe(h);
    h = redo(h);
    expect(h.present).toBe('b');
    h = redo(h);
    expect(h.present).toBe('c');
    expect(redo(h)).toBe(h);
  });
  it('nova alteração descarta o refazer', () => {
    let h = record(record(initHistory(1), 2), 3);
    h = undo(h);
    h = record(h, 9);
    expect(h.future).toEqual([]);
    expect(h.past).toEqual([1, 2]);
  });
  it('limite de 30 estados', () => {
    let h = initHistory(0);
    for (let i = 1; i <= 100; i++) h = record(h, i);
    expect(h.past.length).toBe(HISTORY_LIMIT);
    expect(h.past[0]).toBe(100 - HISTORY_LIMIT);
  });
  it('uma geração inteira é um único registro (um único record)', () => {
    let h = initHistory({ eq: 0, stats: 0, skills: 0 });
    h = record(h, { eq: 10, stats: 6, skills: 8 });
    h = undo(h);
    expect(h.present).toEqual({ eq: 0, stats: 0, skills: 0 });
  });
  it('mudança só visual não cria entrada', () => {
    const h = record(initHistory('a'), 'b');
    const v = replacePresent(h, 'b2');
    expect(v.past).toEqual(['a']);
    expect(undo(v).present).toBe('a');
  });
  it('atalhos: Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z', () => {
    const k = (key: string, o: Partial<{ ctrlKey: boolean; shiftKey: boolean; metaKey: boolean; altKey: boolean }> = {}) =>
      shortcut({ key, ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, ...o });
    expect(k('z')).toBe('undo');
    expect(k('Z', { shiftKey: true })).toBe('redo');
    expect(k('y')).toBe('redo');
    expect(k('z', { ctrlKey: false })).toBeNull();
    expect(k('z', { altKey: true })).toBeNull();
    expect(k('c')).toBeNull();
  });
  it('não intercepta campos de texto', () => {
    expect(isTextTarget({ tagName: 'TEXTAREA' } as unknown as EventTarget)).toBe(true);
    expect(isTextTarget({ tagName: 'INPUT', type: 'text' } as unknown as EventTarget)).toBe(true);
    expect(isTextTarget({ tagName: 'INPUT', type: 'number' } as unknown as EventTarget)).toBe(true);
    expect(isTextTarget({ tagName: 'INPUT', type: 'range' } as unknown as EventTarget)).toBe(false);
    expect(isTextTarget({ tagName: 'BUTTON' } as unknown as EventTarget)).toBe(false);
  });
});
