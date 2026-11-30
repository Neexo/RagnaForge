import fs from 'node:fs';
import path from 'node:path';
import { buildGameData, setGameData, DATA_FILES, type GameData } from '../src/engine/data';
import type { RawData } from '../src/types/game';

let cached: GameData | null = null;
export function loadData(): GameData {
  if (cached) return cached;
  const dir = path.resolve(__dirname, '../public/data');
  const raw = Object.fromEntries(DATA_FILES.map((f) => [f, JSON.parse(fs.readFileSync(path.join(dir, `${f}.json`), 'utf8'))])) as unknown as RawData;
  cached = buildGameData(raw);
  setGameData(cached);
  return cached;
}

/** Itens raspados do simulador oficial (tests/fixtures/ragnaidle-itens/). */
export function loadScraped() {
  const dir = path.resolve(__dirname, 'fixtures/ragnaidle-itens');
  const equip: Record<string, any> = {};
  const cards: Record<string, any> = {};
  for (const f of fs.readdirSync(dir)) {
    if (!f.endsWith('.json') || f === '_index.json') continue;
    const j = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    for (const it of j.itens) (f.startsWith('Cartas') ? cards : equip)[it.aegis] = it;
  }
  return { equip, cards };
}
