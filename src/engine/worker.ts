// Web Worker do gerador: roda a busca fora da thread da interface.
import { gd, loadGameData } from './data';
import { generate, type GenOptions } from './optimizer';

const ready = loadGameData(`${import.meta.env.BASE_URL}data/`);

self.onmessage = async (e: MessageEvent<GenOptions>) => {
  try {
    await ready;
    const mine = gd().dataId;
    if (e.data.dataId && mine && e.data.dataId !== mine)
      throw new Error(`Os dados do jogo foram atualizados enquanto a página estava aberta (página: ${e.data.dataId}, gerador: ${mine}). Recarregue a página para usar os dados novos.`);
    const res = await generate(e.data, (p) => self.postMessage({ type: 'progress', ...p }));
    self.postMessage({ type: 'done', res });
  } catch (err) {
    self.postMessage({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
