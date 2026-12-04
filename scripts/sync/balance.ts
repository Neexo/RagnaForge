// Buffs e nerfs automáticos: cada campo alterado de um registro vira uma frase com nome amigável, valores reais e
// unidade, e o registro é classificado pela DIREÇÃO das mudanças (não é tudo "rebalanceamento"):
//   buff   = só melhorias para o jogador        nerf   = só pioras
//   misto  = melhorias e pioras                 rework = mudança de mecânica (elemento, tipo de dano, efeito trocado...)
//   ajuste = mudanças sem direção conhecida (ex.: monstros, valores sem significado claro)
// O sentido de cada campo vem de um vocabulário genérico (quanto maior, melhor ou pior); nenhum texto é escrito para
// uma atualização específica. Todas as diferenças aparecem: nada é cortado.
import { EFFECT, ELEMENT, bonusLines } from '../../src/utils/format';

import type { Mudanca } from '../../src/types/novidades';
export type { Mudanca };
export interface Campo { campo: string; antes: unknown; depois: unknown }
/** texto da frase; nome/de/para = o mesmo valor em partes (a interface mostra "antes → depois") */
export interface Linha { texto: string; dir: 1 | -1 | 0; estrutura?: boolean; nome?: string; de?: string; para?: string }

type Gen = 'm' | 'f' | 'mp' | 'fp';
interface Spec { nome: string; dir: 1 | -1 | 0; un?: 's' | '%' | 'x100%'; g?: Gen }

/** campos de habilidade: nome amigável, sentido para o jogador e unidade */
export const SKILL_FIELDS: Record<string, Spec> = {
  base_mod_pct: { nome: 'multiplicador de dano base', dir: 1, un: '%' },
  per_level_pct: { nome: 'multiplicador de dano por nível', dir: 1, un: '%' },
  hits: { nome: 'quantidade de golpes', dir: 1, g: 'f' },
  hits_per_lv: { nome: 'golpes por nível', dir: 1, g: 'mp' },
  cooldown_s: { nome: 'tempo de recarga', dir: -1, un: 's' },
  cooldown_s_engine: { nome: 'tempo de recarga usado no cálculo', dir: -1, un: 's' },
  finisher_cooldown_s: { nome: 'recarga do finalizador', dir: -1, un: 's', g: 'f' },
  cast_s: { nome: 'tempo de conjuração', dir: -1, un: 's' },
  cast_time_s: { nome: 'tempo de conjuração', dir: -1, un: 's' },
  sp_cost: { nome: 'consumo de SP', dir: -1 },
  sp_custo_pct: { nome: 'consumo de SP (% do SP máximo)', dir: -1, un: '%' },
  cost_per_lv: { nome: 'custo em pontos por nível', dir: -1 },
  duration_s: { nome: 'duração', dir: 1, un: 's', g: 'f' },
  duration_s_per_lv: { nome: 'duração por nível', dir: 1, un: 's', g: 'f' },
  max_lv: { nome: 'nível máximo', dir: 1 },
  proc_chance_pct: { nome: 'chance de ativação', dir: 1, un: '%', g: 'f' },
  def_pierce: { nome: 'perfuração de DEF', dir: 1, g: 'f' },
  dot_dmg_pct: { nome: 'dano contínuo', dir: 1, un: '%' },
  dot_duration_s: { nome: 'duração do dano contínuo', dir: 1, un: 's', g: 'f' },
  dot_tick_s: { nome: 'intervalo do dano contínuo', dir: -1, un: 's' },
  dot_max_stacks: { nome: 'acúmulo máximo do dano contínuo', dir: 1 },
  max_charges: { nome: 'limite de cargas', dir: 1 },
  max_charges_per_lv: { nome: 'limite de cargas por nível', dir: 1 },
  charge_per_cast: { nome: 'cargas geradas por uso', dir: 1, g: 'fp' },
  dmg_per_charge_pct: { nome: 'dano por carga', dir: 1, un: '%' },
  atk_pct_por_carga: { nome: 'ATK por carga', dir: 1, un: '%' },
  matk_pct_por_carga: { nome: 'MATK por carga', dir: 1, un: '%' },
  zeny_por_carga: { nome: 'zeny por carga', dir: 1 },
  exige_cargas: { nome: 'cargas exigidas', dir: -1, g: 'fp' },
  cargas_por_uso: { nome: 'cargas gastas por uso', dir: -1, g: 'fp' },
  gera_carga_s_base: { nome: 'tempo para gerar uma carga', dir: -1, un: 's' },
  alvos_max: { nome: 'número máximo de alvos', dir: 1 },
  invuln_s: { nome: 'invulnerabilidade', dir: 1, un: 's', g: 'f' },
  invuln_per_lv_s: { nome: 'invulnerabilidade por nível', dir: 1, un: 's', g: 'f' },
  taunt_s: { nome: 'provocação', dir: 1, un: 's', g: 'f' },
  alvo_atk_red: { nome: 'redução de ATK do alvo', dir: 1, g: 'f' },
  alvo_def_red: { nome: 'redução de DEF do alvo', dir: 1, g: 'f' },
  alvo_matk_red: { nome: 'redução de MATK do alvo', dir: 1, g: 'f' },
  alvo_debuff_s: { nome: 'duração do efeito no alvo', dir: 1, un: 's', g: 'f' },
  inimigo_def_red_per_lv: { nome: 'redução de DEF do inimigo por nível', dir: 1, g: 'f' },
  dreno_pct: { nome: 'dreno', dir: 1, un: '%' },
  cura_recebida_pct: { nome: 'cura recebida', dir: 1, un: '%', g: 'f' },
  perde_hp_pct_s: { nome: 'perda de HP por segundo', dir: -1, un: '%', g: 'f' },
  atordoa_chance_per_lv: { nome: 'chance de atordoar por nível', dir: 1, g: 'f' },
  atordoa_s: { nome: 'duração do atordoamento', dir: 1, un: 's', g: 'f' },
  bloqueia_golpes_per_lv: { nome: 'golpes bloqueados por nível', dir: 1, g: 'mp' },
  revive_heal_pct_per_lv: { nome: 'cura ao reviver por nível', dir: 1, g: 'f' },
  reviver_hp_pct_per_lv: { nome: 'HP ao reviver por nível', dir: 1 },
  teto_almas_extra_per_lv: { nome: 'limite extra de almas por nível', dir: 1 },
  hp_dmg: { nome: 'dano baseado em HP', dir: 1 },
  alvo_hp_pct_per_lv: { nome: 'dano por % de HP do alvo por nível', dir: 1 },
};
/** campos que mudam a MECÂNICA da habilidade (mudança aqui = rework) */
const SKILL_REWORK: Record<string, string> = {
  element: 'elemento', dmg_type: 'tipo de dano', scaling_stat: 'atributo de escala', archetype: 'arquétipo', trigger: 'forma de ativação',
  scope: 'alvo do efeito', target: 'alvo', slot: 'tipo de habilidade', summon: 'invocação', area: 'área',
};
/** campos de estrutura sem direção (mudança de classe, ramo, requisitos) */
const SKILL_NEUTRO: Record<string, string> = {
  base_class: 'classe-base', class3: 'classe', classT: 'classe transcendental', branch: 'ramo', requires: 'pré-requisitos', tier: 'tier', icon: 'ícone',
};
const VAL: Record<string, Record<string, string>> = {
  dmg_type: { PHYS: 'físico', MAGIC: 'mágico' }, scaling_stat: { STR: 'FOR', DEX: 'DES', INT: 'INT', AGI: 'AGI', VIT: 'VIT', LUK: 'SOR' },
  slot: { CORE: 'principal', ENGINE: 'suporte' },
};
/** campos de equipamento fora do fx */
const ITEM_FIELDS: Record<string, Spec> = {
  atk: { nome: 'ATK base', dir: 1 }, matk: { nome: 'MATK base', dir: 1 }, def: { nome: 'DEF base', dir: 1, g: 'f' },
  slots: { nome: 'encaixes', dir: 1, g: 'mp' }, weaponLevel: { nome: 'nível da arma', dir: 1 }, reqLv: { nome: 'nível exigido', dir: -1 },
};
const ITEM_NEUTRO: Record<string, string> = {
  rarity: 'raridade', type: 'tipo', subType: 'subtipo', loc: 'posição', builderSlots: 'espaços', jobs: 'classes permitidas', onlyClass: 'classe exclusiva',
  onlyLine: 'linha exclusiva', cardSlot: 'encaixe da carta', view: 'visual', icon: 'ícone',
};
/** bônus de pet (frações em %, exceto SOR, crítico e regeneração) */
const PET_FIELDS: Record<string, Spec> = {
  'buffs.luk': { nome: 'SOR', dir: 1, g: 'f' }, 'buffs.crit': { nome: 'crítico', dir: 1 }, 'buffs.critDmg': { nome: 'dano crítico', dir: 1, un: 'x100%' },
  'buffs.aspdPct': { nome: 'velocidade de ataque', dir: 1, un: 'x100%', g: 'f' }, 'buffs.dmgRed': { nome: 'redução de dano recebido', dir: 1, un: 'x100%', g: 'f' },
  'buffs.maxHpPct': { nome: 'HP máximo', dir: 1, un: 'x100%' }, 'buffs.buffPotency': { nome: 'potência dos buffs', dir: 1, un: 'x100%', g: 'f' },
  'buffs.archetype': { nome: 'maestria em todos os arquétipos', dir: 1, un: 'x100%', g: 'f' }, 'buffs.moveSpeed': { nome: 'velocidade de movimento', dir: 1, un: 'x100%', g: 'f' },
  'buffs.regenHpS': { nome: 'regeneração fora de combate (HP/s)', dir: 1, g: 'f' }, 'buffs.xp': { nome: 'XP do grupo', dir: 1, un: 'x100%' },
  'buffs.drop': { nome: 'chance de drop do grupo', dir: 1, un: 'x100%', g: 'f' }, 'buffs.zeny': { nome: 'zeny do grupo', dir: 1, un: 'x100%' },
  'buffs.mvpSpawn': { nome: 'chance de MVP do grupo', dir: 1, un: 'x100%', g: 'f' }, 'buffs.bpXp': { nome: 'XP do Passe de Batalha', dir: 1, un: 'x100%' },
  'buffs.vigorS': { nome: 'vigor (segundos)', dir: 1 },
};
/** áreas em que "maior" não é bom nem ruim para o jogador (monstros e chefes): mudanças viram "ajuste" */
const AREAS_SEM_DIRECAO = new Set(['monstros e alvos', 'chefes mundiais', 'chefes de guilda', 'habilidades de monstros']);
/** nomes que indicam "quanto menor, melhor" em campos sem vocabulário */
const MENOR_MELHOR = /cooldown|recarga|cast|conjur|_cost|custo|reqLv|tick|perde|exige|penal/i;

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const fmtN = (v: number) => (Math.round(v * 100) / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
function withUnit(v: number, un?: Spec['un']): string {
  if (un === 's') return `${fmtN(v)} ${Math.abs(v) === 1 ? 'segundo' : 'segundos'}`;
  if (un === '%') return `${fmtN(v)}%`;
  if (un === 'x100%') return `${fmtN(v * 100)}%`;
  return fmtN(v);
}
const verbo = (up: boolean, g: Gen = 'm') => (up ? 'aumentad' : 'reduzid') + ({ m: 'o', f: 'a', mp: 'os', fp: 'as' } as const)[g];
/** frase de um valor numérico alterado: "tempo de recarga aumentado de 8 para 10 segundos (+25%)" */
export function frase(spec: Spec, a: number, b: number): string {
  const up = b > a;
  const de = spec.un === 's' ? fmtN(a) : withUnit(a, spec.un);
  let extra = '';
  if (spec.un === '%') extra = ` (${up ? '+' : '−'}${fmtN(Math.abs(b - a))} p.p.)`;
  else if (spec.un === 'x100%') extra = ` (${up ? '+' : '−'}${fmtN(Math.abs(b - a) * 100)} p.p.)`;
  else if (a !== 0) extra = ` (${up ? '+' : '−'}${fmtN(Math.abs((b - a) / a) * 100)}%)`;
  return `${spec.nome} ${verbo(up, spec.g)} de ${de} para ${withUnit(b, spec.un)}${extra}`;
}
/** partes de um valor (nome, antes, depois) com a unidade */
const partes = (spec: Spec, a: number, b: number) => ({ nome: cap(spec.nome), de: withUnit(a, spec.un), para: withUnit(b, spec.un) });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const show = (k: string, v: unknown): string => {
  if (v === undefined || v === null) return 'nenhum';
  if (typeof v === 'string') return (k === 'element' ? ELEMENT[v] : VAL[k]?.[v]) ?? v;
  if (typeof v === 'boolean') return v ? 'sim' : 'não';
  if (Array.isArray(v)) return v.length ? v.map((x) => show(k, x)).join(', ') : 'nenhum';
  if (typeof v === 'object') return JSON.stringify(v);
  return fmtN(v as number);
};
/** array numérico por nível: direção pela soma, frase com os valores reais */
function arrayLine(spec: Spec, a: number[], b: number[]): Linha {
  const sa = a.reduce((x, y) => x + y, 0), sb = b.reduce((x, y) => x + y, 0);
  const all = a.length === b.length && a.every((x, i) => (b[i] - x) * Math.sign(sb - sa) >= 0);
  const d = (sb === sa || !all) ? 0 : ((sb > sa ? 1 : -1) * spec.dir) as Linha['dir'];
  return { texto: `${spec.nome}: ${a.map(fmtN).join('/')} → ${b.map(fmtN).join('/')}`, dir: d, nome: spec.nome, de: a.map(fmtN).join('/'), para: b.map(fmtN).join('/') };
}
/** genérico: campo numérico sem vocabulário, nome interno só quando não há nome amigável */
function generic(area: string, campo: string, a: unknown, b: unknown, nome?: string): Linha {
  const leaf = campo.split('.').pop()!.replace(/\[\d+\]/g, '');
  const n = nome ?? `\`${campo}\``;
  if (num(a) && num(b)) {
    const dir = AREAS_SEM_DIRECAO.has(area) ? 0 : MENOR_MELHOR.test(leaf) ? -1 : 1;
    const up = b > a;
    return { texto: `${n}: ${fmtN(a)} → ${fmtN(b)}`, dir: (dir * (up ? 1 : -1)) as Linha['dir'], nome: n, de: fmtN(a), para: fmtN(b) };
  }
  if (Array.isArray(a) && Array.isArray(b) && [...a, ...b].every(num)) return arrayLine({ nome: n, dir: AREAS_SEM_DIRECAO.has(area) ? 0 : 1 }, a as number[], b as number[]);
  return { texto: `${n}: ${show(leaf, a)} → ${show(leaf, b)}`, dir: 0 };
}

/** linha de um campo de habilidade */
function skillLine(campo: string, a: unknown, b: unknown, depois: Record<string, any>, antes: Record<string, any>): Linha | null {
  const ef = /^effects\[(\d+)\]\.(\w+)$/.exec(campo);
  if (ef) {
    const i = Number(ef[1]);
    const stat = depois.effects?.[i]?.stat ?? antes.effects?.[i]?.stat;
    const [lab, pct] = EFFECT[stat] ?? [stat, false];
    const vs = (depois.effects?.[i] ?? antes.effects?.[i])?.vs;
    const alvo = vs ? ` contra ${vs}` : '';
    if (ef[2] === 'per_lv' && num(a) && num(b)) {
      const spec: Spec = { nome: `potência de ${lab}${alvo} por nível`, dir: 1, un: pct ? 'x100%' : undefined, g: 'f' };
      // efeito negativo (penalidade): mais negativo = pior
      return { texto: frase(spec, a, b), dir: b > a ? 1 : -1, ...partes(spec, a, b) };
    }
    if (ef[2] === 'stat') return { texto: `efeito trocado: ${EFFECT[a as string]?.[0] ?? a} → ${EFFECT[b as string]?.[0] ?? b}`, dir: 0, estrutura: true };
    return { texto: `${lab}: ${show(ef[2], a)} → ${show(ef[2], b)}`, dir: 0, estrutura: true };
  }
  const efAll = /^effects\[(\d+)\]$/.exec(campo);
  if (efAll || campo === 'effects') {
    const fx = (v: unknown) => (Array.isArray(v) ? v : v ? [v] : []).map((e: any) => `${EFFECT[e.stat]?.[0] ?? e.stat} ${fmtN((EFFECT[e.stat]?.[1] ? 100 : 1) * e.per_lv)}${EFFECT[e.stat]?.[1] ? '%' : ''}/nível`).join(', ') || 'nenhum';
    if (a === undefined) return { texto: `efeito novo: ${fx(b)}`, dir: 1, estrutura: true };
    if (b === undefined) return { texto: `efeito removido: ${fx(a)}`, dir: -1, estrutura: true };
    return { texto: `efeitos: ${fx(a)} → ${fx(b)}`, dir: 0, estrutura: true };
  }
  const spec = SKILL_FIELDS[campo];
  if (spec) {
    if (num(a) && num(b)) return { texto: frase(spec, a, b), dir: ((b > a ? 1 : -1) * spec.dir) as Linha['dir'], ...partes(spec, a, b) };
    if (Array.isArray(a) && Array.isArray(b)) return arrayLine(spec, a as number[], b as number[]);
    if (a === undefined && num(b)) return { texto: `${spec.nome}: passa a ser ${withUnit(b, spec.un)}`, dir: spec.dir, estrutura: false };
    if (b === undefined && num(a)) return { texto: `${spec.nome}: deixa de existir (era ${withUnit(a, spec.un)})`, dir: (-spec.dir) as Linha['dir'] };
  }
  if (SKILL_REWORK[campo]) return { texto: `${SKILL_REWORK[campo]}: ${show(campo, a)} → ${show(campo, b)}`, dir: 0, estrutura: true };
  if (SKILL_NEUTRO[campo]) return campo === 'icon' ? null : { texto: `${SKILL_NEUTRO[campo]}: ${show(campo, a)} → ${show(campo, b)}`, dir: 0 };
  if (campo === 'name') return null;
  // flags e campos novos/removidos sem vocabulário: mudança de mecânica
  if (typeof a === 'boolean' || typeof b === 'boolean' || a === undefined || b === undefined) return { texto: `\`${campo}\`: ${show(campo, a)} → ${show(campo, b)}`, dir: 0, estrutura: true };
  return generic('habilidades', campo, a, b);
}

/** linha de um campo de equipamento ou carta */
function itemLine(area: string, campo: string, a: unknown, b: unknown): Linha | null {
  const fx = /^(fx|fxNin)\.(\w+)$/.exec(campo);
  if (fx) {
    const k = fx[2];
    const la = num(a) ? bonusLines({ [k]: a } as never)[0] : null, lb = num(b) ? bonusLines({ [k]: b } as never)[0] : null;
    if (la || lb) {
      const dir = (num(a) ? a : 0) < (num(b) ? b : 0) ? 1 : -1;
      if (!la) return { texto: `bônus novo: ${lb}`, dir: 1 };
      if (!lb) return { texto: `bônus removido: ${la}`, dir: -1 };
      // "ATK +10" → nome "ATK", valor "+10"
      const corta = (l: string) => { const i = l.lastIndexOf(' '); return i > 0 ? [l.slice(0, i), l.slice(i + 1)] : [l, '']; };
      const [na, va] = corta(la), [nb, vb] = corta(lb);
      return { texto: `${la} → ${lb}`, dir: (MENOR_MELHOR.test(k) ? -dir : dir) as Linha['dir'], ...(na === nb ? { nome: na, de: va, para: vb } : {}) };
    }
  }
  if (/^refine/.test(campo)) {
    const r = generic(area, campo, a, b, `bônus de refino (${campo.replace(/^refine\w*/, '').replace(/^\[(\d+)\]/, (_m, n) => `+${n}`).replace(/^\./, '') || 'tabela'})`);
    return r;
  }
  if (/^proc\./.test(campo)) {
    const leaf = campo.split('.').pop()!;
    const nome = leaf === 'rate' ? 'chance de autoconjuração' : leaf === 'lv' ? 'nível da autoconjuração' : `autoconjuração (${leaf})`;
    if (num(a) && num(b)) return { texto: `${nome}: ${leaf === 'rate' ? `${fmtN(a / 10)}% → ${fmtN(b / 10)}%` : `${fmtN(a)} → ${fmtN(b)}`}`, dir: b > a ? 1 : -1 };
    return { texto: `${nome}: ${show(leaf, a)} → ${show(leaf, b)}`, dir: 0, estrutura: true };
  }
  const spec = ITEM_FIELDS[campo];
  if (spec && num(a) && num(b)) return { texto: frase(spec, a, b), dir: ((b > a ? 1 : -1) * spec.dir) as Linha['dir'], ...partes(spec, a, b) };
  if (ITEM_NEUTRO[campo]) return campo === 'icon' || campo === 'view' ? null : { texto: `${ITEM_NEUTRO[campo]}: ${show(campo, a)} → ${show(campo, b)}`, dir: 0 };
  if (campo === 'name' || campo === 'desc') return null;
  return generic(area, campo, a, b);
}

/** classifica um registro alterado: frases de todas as diferenças e a direção geral */
export function classify(area: string, campos: Campo[], antes: Record<string, any>, depois: Record<string, any>): { mudanca: Mudanca; linhas: Linha[] } {
  const linhas: Linha[] = [];
  const temCd = campos.some((c) => c.campo === 'cooldown_s');
  for (const c of campos) {
    if (area === 'habilidades' && c.campo === 'cooldown_s_engine' && temCd) continue; // mesma recarga, duplicada para o motor
    const l = area === 'habilidades' ? skillLine(c.campo, c.antes, c.depois, depois, antes)
      : area === 'equipamentos' || area === 'cartas' ? itemLine(area, c.campo, c.antes, c.depois)
        : area === 'pets' && PET_FIELDS[c.campo] && num(c.antes) && num(c.depois) ? { texto: frase(PET_FIELDS[c.campo], c.antes, c.depois), dir: ((c.depois > c.antes ? 1 : -1) * PET_FIELDS[c.campo].dir) as Linha['dir'], ...partes(PET_FIELDS[c.campo], c.antes, c.depois) }
        : area === 'pets' && (c.campo === 'desc' || c.campo.startsWith('desc[')) ? null
        : generic(area, c.campo, c.antes, c.depois, undefined);
    if (l) linhas.push({ ...l, texto: cap(l.texto) });
  }
  const pos = linhas.filter((l) => l.dir > 0).length, neg = linhas.filter((l) => l.dir < 0).length;
  const mudanca: Mudanca = linhas.some((l) => l.estrutura) ? 'rework' : pos && neg ? 'misto' : pos ? 'buff' : neg ? 'nerf' : 'ajuste';
  return { mudanca, linhas };
}

export const MUDANCA_TAG: Record<Mudanca, string> = { buff: 'BUFF', nerf: 'NERF', misto: 'MISTO', rework: 'REWORK', ajuste: 'AJUSTE' };

const titleCase = (s: string) => s.toLowerCase().split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
/** classe de uma habilidade ("Rune Knight"; sem classe de 3ª/transcendental, a linha base: "Swordman") */
export function skillClass(s: Record<string, any>, lineOf: Record<string, string>): string | undefined {
  if (s.class3) return titleCase(s.class3);
  if (s.classT) return titleCase(s.classT);
  return s.base_class ? lineOf[s.base_class] ?? titleCase(s.base_class) : undefined;
}
/** classe de um equipamento exclusivo (onlyClass / onlyLine) */
export const itemClass = (r: Record<string, any>): string | undefined => r.onlyClass ?? r.onlyLine ?? undefined;
