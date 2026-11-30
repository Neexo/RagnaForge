// =============================================================================
// ESTIMATIVAS DO RAGNAFORGE: não são fórmulas do jogo.
// O motor exposto pelo simulador oficial não calcula cura por segundo. Esta conta
// combina valores REAIS do motor (MATK, recarga, intervalo, potência) com as
// hipóteses documentadas abaixo.
// =============================================================================
import { equipped, skillDef } from './rules';
import type { Hero } from '../types/game';


/**
 * Cura por segundo estimada: para cada Core de cura aliada equipada,
 * (% da skill no nível) × MATK da ficha × potência de buff ÷ recarga efetiva (com CDR,
 * nunca abaixo do intervalo de ataque), somada às curas de buff (heal_pct) que o motor
 * já aplica na ficha de combate (gear.hps).
 */
export function healPerSecond(hero: Hero, sheet: { matk: number; interval: number }, cdr: number, potency: number, gearHps: number): number {
  let heal = 0;
  for (const id of equipped(hero, 'core')) {
    const s = skillDef(id);
    if (s?.target !== 'ally' || !(s.base_mod_pct ?? 0)) continue;
    const lv = Math.max(1, hero.loadout.levels[id] ?? 1);
    const pctHeal = ((s.base_mod_pct ?? 0) + (s.per_level_pct ?? 0) * lv) / 100;
    const cd = Math.max(sheet.interval / 1000, (s.cooldown_s ?? 4) * (1 - cdr));
    heal += (pctHeal * sheet.matk * potency) / cd;
  }
  return heal + gearHps;
}

