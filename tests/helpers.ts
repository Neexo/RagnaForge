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

/**
 * Regra das gemas ATÉ o build de 30/11/2026 (gamedata-31piAdbb.js): teto da soma por status (1 linha Mítica) e por
 * família. O jogo removeu essa regra no build de 03/12/2026; os testes históricos do mecanismo usam estes dados.
 */
export const LEGACY_GEM_CAP = {
  somaLinhas: 1,
  familias: [{ id: 'atributo', membros: ['str', 'agi', 'vit', 'int', 'dex', 'luk'], linhas: 2 }, { id: 'vida', membros: ['hp', 'hp_pct', 'vit'], linhas: 1 }],
};
/** dados atuais com a regra antiga do teto da soma (para os testes históricos); devolve a função que restaura */
export function useLegacyGemCap(): () => void {
  const cur = loadData();
  setGameData({ ...cur, gems: { ...cur.gems, ...LEGACY_GEM_CAP } });
  return () => setGameData(cur);
}
