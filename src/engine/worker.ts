// Web Worker do gerador: roda a busca fora da thread da interface.
import { loadGameData } from './data';
import { generate, type GenOptions } from './optimizer';

const ready = loadGameData(`${import.meta.env.BASE_URL}data/`);

self.onmessage = async (e: MessageEvent<GenOptions>) => {
  try {
    await ready;
    const res = await generate(e.data, (p) => self.postMessage({ type: 'progress', ...p }));
    self.postMessage({ type: 'done', res });
  } catch (err) {
    self.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
