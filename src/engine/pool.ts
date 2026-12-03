// Fila de Web Workers do gerador: várias gerações em paralelo, fora da thread
// da interface, com cancelamento (encerra todos os workers).
import type { GenOptions, GenResult } from './optimizer';
import { gd } from './data';

export interface GenPool {
  generate: (o: GenOptions) => Promise<GenResult>;
  cancel: () => void;
  readonly size: number;
}

export function createGenPool(size = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1))): GenPool {
  const idle: Worker[] = [];
  const all: Worker[] = [];
  const queue: { o: GenOptions; res: (r: GenResult) => void; rej: (e: Error) => void }[] = [];
  const running = new Map<Worker, { rej: (e: Error) => void }>();
  let dead = false;
  const spawn = () => {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    all.push(w);
    return w;
  };
  const next = (w: Worker) => {
    if (dead) return;
    const job = queue.shift();
    running.delete(w);
    if (!job) {
      idle.push(w);
      return;
    }
    running.set(w, job);
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'done') {
        job.res(m.res as GenResult);
        next(w);
      } else if (m.type === 'error') {
        job.rej(new Error(m.message));
        next(w);
      }
    };
    w.onerror = (e) => {
      job.rej(new Error(e.message || 'falha no gerador'));
      next(w);
    };
    w.postMessage({ ...job.o, dataId: gd().dataId });
  };
  return {
    size,
    generate(o) {
      return new Promise((res, rej) => {
        if (dead) return rej(new Error('cancelado'));
        queue.push({ o, res, rej });
        const w = idle.pop() ?? (all.length < size ? spawn() : null);
        if (w) next(w);
      });
    },
    cancel() {
      dead = true;
      for (const w of all) w.terminate();
      for (const j of [...queue.splice(0), ...running.values()]) j.rej(new Error('cancelado'));
      running.clear();
    },
  };
}
