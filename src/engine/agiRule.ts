// =============================================================================
// Regra global de AGI mínima do RagnaForge (regra de GERAÇÃO, não do jogo).
//
// Toda build gerada automaticamente (gerador individual, gerador de party, Gerador Inteligente) precisa de
//   AGI válida = AGI base + AGI dos equipamentos (bônus natural + trilha de refino limitada a +15) ≥ 130.
// Não contam: cartas, gemas, marcos e multiplicador de despertar, autobônus condicional, passivas, buffs
// (próprios ou de aliados), comidas e o refino acima de +15. A AGI total da ficha continua sendo calculada
// normalmente pelo motor (computeSheet); este módulo NÃO muda nenhum cálculo de combate.
// Builds manuais, importadas ou mantidas não são alteradas: a análise só informa.
// =============================================================================
import { equipItem, itemBaseFx, itemRefineFx } from './data';
import { computeSheet } from './calculator';
import { baseHero, toHero, type BuildState } from './build';
import { heroRamo } from './rules';
import type { EquipSlot, Hero, Ramo } from '../types/game';

/** AGI válida mínima de toda build gerada automaticamente (regra do RagnaForge). */
export const AGI_MIN = 130;
/** refino máximo contado para a AGI válida (o refino real continua valendo na ficha) */
export const AGI_REFINE_CAP = 15;

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export interface AgiPiece { slot: EquipSlot; aegis: string; refine: number; natural: number; refino: number; total: number }
export interface AgiBreakdown {
  /** AGI distribuída nos atributos (base da classe + pontos) */
  base: number;
  /** AGI dos equipamentos que conta: natural + refino até +15 */
  equip: number;
  /** base + equip */
  valid: number;
  min: number;
  ok: boolean;
  /** quanto falta (0 = cumpre) */
  short: number;
  pieces: AgiPiece[];
  /** AGI total da ficha do motor (com tudo), quando pedida */
  total?: number;
  /** velocidade de movimento da ficha, quando pedida */
  speed?: number;
}

type EqLike = Partial<Record<EquipSlot, { aegis: string; refine?: number; refino?: number } | undefined>>;

/** AGI de um equipamento que conta para a regra: natural + trilha de refino no refino real, limitada a +15. */
export function pieceEligibleAgi(aegis: string, refine: number, ramo: Ramo | null): { natural: number; refino: number } {
  if (!equipItem(aegis)) return { natural: 0, refino: 0 };
  const natural = num(itemBaseFx(aegis, ramo)?.agi);
  const r = Math.max(0, Math.min(AGI_REFINE_CAP, Math.floor(refine || 0)));
  // a trilha é acumulada: o valor no nível r já é o total até r (um +10 nunca recebe o bônus do +15)
  const refino = r ? num(itemRefineFx(aegis, r, ramo)?.agi) : 0;
  return { natural, refino };
}

/** AGI elegível dos equipamentos (soma das peças). */
export function equipEligibleAgi(eq: EqLike, ramo: Ramo | null): { total: number; pieces: AgiPiece[] } {
  const pieces: AgiPiece[] = [];
  for (const [slot, p] of Object.entries(eq) as [EquipSlot, EqLike[EquipSlot]][]) {
    if (!p) continue;
    const refine = p.refine ?? p.refino ?? 0;
    const { natural, refino } = pieceEligibleAgi(p.aegis, refine, ramo);
    if (natural || refino) pieces.push({ slot, aegis: p.aegis, refine, natural, refino, total: natural + refino });
  }
  return { total: pieces.reduce((s, x) => s + x.total, 0), pieces };
}

/** Regra sobre um herói do motor. `withSheet` também traz a AGI total e a velocidade da ficha. */
export function agiOfHero(hero: Hero, withSheet = false): AgiBreakdown {
  const base = hero.stats.agi;
  const eq = equipEligibleAgi(hero.equip as EqLike, heroRamo(hero));
  const valid = base + eq.total;
  const out: AgiBreakdown = { base, equip: eq.total, valid, min: AGI_MIN, ok: valid >= AGI_MIN, short: Math.max(0, AGI_MIN - valid), pieces: eq.pieces };
  if (withSheet) {
    const s = computeSheet(hero);
    out.total = s.totalStats.agi;
    out.speed = s.speed;
  }
  return out;
}

/** Regra sobre uma build (a forma que o resto do app usa). */
export function agiOfBuild(b: BuildState, withSheet = false): AgiBreakdown {
  return agiOfHero(toHero(b), withSheet);
}

/**
 * Versão rápida para o gerador (sem montar o herói): AGI base da build (ou da classe, se ainda não há
 * atributos) + AGI elegível das peças.
 */
export function agiValidFast(b: BuildState, baseAgi: number, ramo: Ramo | null): number {
  return (b.stats?.agi ?? baseAgi) + equipEligibleAgi(b.eq as EqLike, ramo).total;
}

/** Motivo quando a regra não pode ser cumprida (impossibilidade comprovada × busca que não achou). */
export function agiImpossibleReason(b: BuildState, lockedAgi: boolean, statCap: number): string | null {
  const base = baseHero(b);
  const eq = equipEligibleAgi(b.eq as EqLike, heroRamo(toHero(b))).total;
  const agiNow = b.stats?.agi ?? base.stats.agi;
  if (lockedAgi && agiNow + eq < AGI_MIN) return `AGI travada em ${agiNow}: com os equipamentos (${eq} válidos) a AGI válida fica em ${agiNow + eq}, abaixo de ${AGI_MIN}. Destrave a AGI ou troque os equipamentos.`;
  // todos os pontos do nível em AGI (respeitando o teto do atributo)
  let pts = base.statPoints, v = base.stats.agi;
  while (v < statCap && pts >= Math.floor((v - 1) / 10) + 2) { pts -= Math.floor((v - 1) / 10) + 2; v++; }
  if (v + eq < AGI_MIN) return `Mesmo com todos os pontos do nível ${base.baseLevel} em AGI (${v}) e os equipamentos (${eq}), a AGI válida não chega a ${AGI_MIN}.`;
  return null;
}
