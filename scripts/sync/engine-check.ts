// Verificação NO MOTOR de uma atualização de dados: não basta extrair, os valores novos precisam ser usados.
//
// Para cada registro alterado ou novo que o motor deveria ler (equipamento, carta, habilidade, atributos de
// classe), monta uma build que o usa e calcula com a base ANTIGA e com a CANDIDATA (o mesmo código do app,
// trocando só os dados; os caches são limpos a cada troca). Se um valor numérico mudou e nenhum resultado do
// motor mudou, a atualização vai para revisão manual: o motor pode estar ignorando o campo ou usando um valor
// fixo no código. Também confere que toda classe calcula números finitos com a base candidata.
//
// Uso (CLI): npx vite-node scripts/sync/engine-check-cli.ts -- <pasta antiga> <pasta candidata> <diff.json> <saída.json>
import fs from 'node:fs';
import path from 'node:path';
import { buildGameData, setGameData, DATA_FILES, gd } from '../../src/engine/data';
import { emptyBuild, evaluate, toHero, type BuildState } from '../../src/engine/build';
import { measure } from '../../src/engine/optimizer';
import { canEquip, classList, skillTree } from '../../src/engine/rules';
import { swapSkill } from '../../src/engine/compare';
import type { RawData, EquipSlot, LoadoutKind } from '../../src/types/game';

export function loadDir(dir: string) {
  const raw = Object.fromEntries(DATA_FILES.map((f) => [f, JSON.parse(fs.readFileSync(path.join(dir, `${f}.json`), 'utf8'))])) as unknown as RawData;
  return buildGameData(raw);
}

/** resultados do motor que uma mudança de dado pode afetar */
export function engineVector(b: BuildState): number[] {
  const ev = evaluate(b);
  const out: number[] = [ev.fight.dps, ev.solo.dps, ev.sheet.speed, ev.extra.potency, ev.extra.healEstimate, ev.extra.spSupply, ev.extra.dmgRed, ev.extra.pierceDef, ev.extra.pierceMag];
  for (const v of Object.values(ev.layers.total)) if (typeof v === 'number') out.push(v);
  for (const o of ['dps', 'suporte', 'tanque'] as const) {
    const m = measure(b, { objective: o, alvo: b.alvo });
    out.push(m.dps, m.dpsBoss, m.ehp, m.ehpMag, m.heal, m.potency, m.partyBuffs, m.sustain);
  }
  out.push(...ev.perSkill.map((p) => p.preview?.porSegundo ?? 0));
  return out;
}
const same = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= 1e-9 * Math.max(1, Math.abs(x)));
const allFinite = (v: number[]) => v.every((x) => Number.isFinite(x));

/** campos que o motor lê (mudança só em outros campos, como nome e ícone, não é conferida no cálculo) */
const ITEM_FIELDS = /^(atk|matk|def|fx|fxNin|refine|refineNin|proc|weaponLevel|element|rarity|subType)(\.|\[|$)/;
const SKILL_FIELDS = /^(base_mod_pct|per_level_pct|cooldown_s|cooldown_s_engine|sp_cost|hits|hits_per_lv|duration_s|duration_s_per_lv|effects|dot_|def_pierce|dmg_per_charge_pct|max_charges|charge_per_cast|proc_chance_pct|hp_dmg|scaling_stat|dmg_type|element)/;
const KIND: Record<string, LoadoutKind> = { CORE: 'core', ENGINE: 'support', SPICE: 'passive' };

interface Diff { colecoes: { area: string; adicionados: { id: string; nome: string }[]; modificados: { id: string; nome: string; campos: { campo: string }[]; texto: boolean }[] }[] }
export interface EngineCheck {
  erros: string[];
  naoRefletidos: { area: string; id: string; nome: string; campos: string[] }[];
  verificados: { area: string; id: string; nome: string; antes?: number; depois?: number }[];
  classes: number;
}

type Ctx = { old: ReturnType<typeof loadDir>; neu: ReturnType<typeof loadDir> };
function withData<T>(d: ReturnType<typeof loadDir>, fn: () => T): T {
  setGameData(d);
  return fn();
}

/** build da primeira classe (3ª, masculino) que pode usar a peça, com a peça +20 ★10 */
function itemBuild(aegis: string): BuildState | null {
  const it = gd().items.equip[aegis];
  if (!it) return null;
  const slot = it.builderSlots[0] as EquipSlot | undefined;
  if (!slot) return null;
  for (const c of classList('m').filter((x) => x.fase === 'third')) {
    const b = emptyBuild(c.chave, 'm');
    if (!canEquip(toHero(b), aegis).ok) continue;
    return { ...b, eq: { [slot]: { aegis, refino: 20, estrelas: 10, cards: [] } } };
  }
  return null;
}
/** build da primeira classe que tem a habilidade na árvore, com a habilidade equipada no slot do tipo dela */
function skillBuild(id: string): BuildState | null {
  const s = gd().skillById[id];
  if (!s) return null;
  const kind = KIND[s.slot as string];
  for (const c of classList('m')) {
    const b = emptyBuild(c.chave, 'm');
    if (!skillTree(toHero(b)).some((n) => n.id === id)) continue;
    return kind ? swapSkill(b, kind, 0, id).build : b;
  }
  return null;
}
/** build com a carta num equipamento que a aceita */
/** bônus de combate de um pet (os de grupo e economia não mudam o cálculo) */
const PET_COMBATE = /^buffs\.(luk|crit|critDmg|aspdPct|dmgRed|maxHpPct|buffPotency|archetype|moveSpeed)$/;
/** build de referência carregando o pet (classe de crítico, para o crítico do pet contar inteiro) */
function petBuild(id: string): BuildState | null {
  const b = emptyBuild('Swordman|A|third', 'm');
  b.stats = { str: 90, agi: 60, vit: 60, int: 1, dex: 60, luk: 30 };
  b.pet = id;
  return b;
}
function cardBuild(card: string): BuildState | null {
  const c = gd().items.cards[card];
  if (!c) return null;
  for (const [a, it] of Object.entries(gd().items.equip)) {
    if ((it.slots ?? 0) < 1) continue;
    const b0 = itemBuild(a);
    if (!b0) continue;
    const slot = Object.keys(b0.eq)[0] as EquipSlot;
    const fits = (gd().items.cards[card].cardSlot ?? null);
    const want: Record<string, EquipSlot[]> = { weapon: ['rightHand'], shield: ['leftHand'], armor: ['armor'], garment: ['garment'], shoes: ['shoes'], headgear: ['headTop', 'headMid', 'headLow'], accessory: ['acc1', 'acc2'] };
    if (fits && want[fits] && !want[fits].includes(slot)) continue;
    return { ...b0, eq: { [slot]: { ...b0.eq[slot]!, cards: [card] } } };
  }
  return null;
}

export function checkEngine(oldDir: string, newDir: string, diff: Diff, limit = 400): EngineCheck {
  const ctx: Ctx = { old: loadDir(oldDir), neu: loadDir(newDir) };
  const erros: string[] = [];
  const naoRefletidos: EngineCheck['naoRefletidos'] = [];
  const verificados: EngineCheck['verificados'] = [];
  // 1) toda classe calcula com a base candidata
  const chaves = withData(ctx.neu, () => classList('m').map((c) => c.chave));
  for (const chave of chaves) {
    try {
      const v = withData(ctx.neu, () => engineVector(emptyBuild(chave, 'm')));
      if (!allFinite(v)) erros.push(`${chave}: o motor devolveu número inválido com os dados novos`);
    } catch (e) {
      erros.push(`${chave}: o motor falhou com os dados novos (${(e as Error).message})`);
    }
  }
  // 2) registros alterados e novos
  let n = 0;
  const run = (area: string, id: string, nome: string, campos: string[], make: () => BuildState | null, isNew: boolean) => {
    if (n++ >= limit) return;
    try {
      const nb = withData(ctx.neu, make);
      if (!nb) return;
      const vNew = withData(ctx.neu, () => engineVector(nb));
      if (!allFinite(vNew)) { erros.push(`${area} ${nome}: número inválido no motor`); return; }
      let vOld: number[];
      if (isNew) {
        // novo: comparado com a mesma build sem ele (precisa render algo)
        const bare: BuildState = { ...nb, eq: {}, lo: area === 'habilidades' ? {} : nb.lo, skillLv: area === 'habilidades' ? {} : nb.skillLv };
        vOld = withData(ctx.neu, () => engineVector(bare));
      } else {
        const ob = withData(ctx.old, make);
        if (!ob) return;
        vOld = withData(ctx.old, () => engineVector(ob));
      }
      if (same(vOld, vNew)) naoRefletidos.push({ area, id, nome, campos });
      else verificados.push({ area, id, nome, antes: vOld[0], depois: vNew[0] });
    } catch (e) {
      erros.push(`${area} ${nome}: falha no motor (${(e as Error).message})`);
    }
  };
  for (const c of diff.colecoes) {
    for (const m of c.modificados) {
      if (m.texto) continue;
      const campos = m.campos.map((x) => x.campo);
      if (c.area === 'equipamentos' && campos.some((f) => ITEM_FIELDS.test(f))) run(c.area, m.id, m.nome, campos, () => itemBuild(m.id), false);
      else if (c.area === 'cartas' && campos.some((f) => /^(fx|proc)/.test(f))) run(c.area, m.id, m.nome, campos, () => cardBuild(m.id), false);
      else if (c.area === 'habilidades' && campos.some((f) => SKILL_FIELDS.test(f))) run(c.area, m.id, m.nome, campos, () => skillBuild(m.id), false);
      else if (c.area === 'pets' && campos.some((f) => PET_COMBATE.test(f))) run(c.area, m.id, m.nome, campos.filter((f) => PET_COMBATE.test(f)), () => petBuild(m.id), false);
      else if (c.area === 'classes' && !m.id.startsWith('HP de')) {
        const chave = withData(ctx.neu, () => classList('m').find((x) => x.line === m.id)?.chave);
        if (chave) run(c.area, m.id, m.nome, campos, () => emptyBuild(chave, 'm'), false);
      }
    }
    for (const a of c.adicionados) {
      if (c.area === 'equipamentos') run(c.area, a.id, a.nome, ['(novo)'], () => itemBuild(a.id), true);
      else if (c.area === 'cartas') run(c.area, a.id, a.nome, ['(nova)'], () => cardBuild(a.id), true);
      // pet novo: só os que têm bônus de combate mudam o cálculo (os de grupo/economia não são verificados no motor)
      else if (c.area === 'pets' && withData(ctx.neu, () => Object.keys(gd().companions.pets?.[a.id]?.buffs ?? {}).some((k) => PET_COMBATE.test(`buffs.${k}`)))) run(c.area, a.id, a.nome, ['(novo)'], () => petBuild(a.id), true);
    }
  }
  return { erros, naoRefletidos, verificados, classes: chaves.length };
}
