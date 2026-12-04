// Formatação e rótulos em português para bônus, skills e números.
import { gd } from '../engine/data';
import { ALCANCE_CORPO, ALCANCE_LONGO, skillRange } from '../engine/calculator';
import type { Bonus, Skill, SkillEffect } from '../types/game';

const nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2, minimumFractionDigits: 2 });
export const fmt = (n: number) => nf0.format(n);
export const fmt1 = (n: number) => nf1.format(n);
export const fmt2 = (n: number) => nf2.format(n);
export const pct = (n: number) => nf1.format(n * 100) + '%';
export const mult = (n: number) => '×' + nf2.format(n);

/** Números grandes compactos (o DPS do jogo chega a trilhões). */
export function compact(n: number): string {
  if (!Number.isFinite(n)) return '-';
  const a = Math.abs(n);
  if (a < 1e6) return nf0.format(n);
  const units: [number, string][] = [[1e15, ' qa'], [1e12, ' tri'], [1e9, ' bi'], [1e6, ' mi']];
  for (const [v, s] of units) if (a >= v) return nf2.format(n / v) + s;
  return nf0.format(n);
}

export const STAT_LABEL: Record<string, string> = { str: 'FOR', agi: 'AGI', vit: 'VIT', int: 'INT', dex: 'DES', luk: 'SOR' };
export const STAT_HELP: Record<string, string> = {
  str: 'dano físico (corpo a corpo)', agi: 'velocidade de ataque, esquiva e VELOCIDADE DE MOVIMENTO', vit: 'vida, defesa e redução de dano',
  int: 'dano mágico, recarga e MDEF', dex: 'acerto, dano à distância e velocidade', luk: 'crítico e dano crítico',
};

export const RACE: Record<string, string> = {
  FORMLESS: 'Sem Forma', UNDEAD: 'Morto-vivo', BRUTE: 'Bruto', PLANT: 'Planta', INSECT: 'Inseto', FISH: 'Peixe',
  DEMON: 'Demônio', DEMIHUMAN: 'Humano', ANGEL: 'Anjo', DRAGON: 'Dragão',
};
export const SIZE: Record<string, string> = { SMALL: 'Pequeno', MEDIUM: 'Médio', LARGE: 'Grande' };
export const ELEMENT: Record<string, string> = {
  NEUTRAL: 'Neutro', FIRE: 'Fogo', WATER: 'Água', WIND: 'Vento', EARTH: 'Terra', HOLY: 'Sagrado', SHADOW: 'Sombrio',
  POISON: 'Veneno', UNDEAD: 'Morto-vivo', GHOST: 'Fantasma', MULTI: 'Todos',
};
export const RARITY: Record<string, string> = { common: 'Comum', uncommon: 'Incomum', rare: 'Rara', epic: 'Épica', legendary: 'Lendária', mythic: 'Mítica' };
export const SLOT_LABEL: Record<string, string> = {
  headTop: 'Topo', headMid: 'Meio', headLow: 'Baixo', rightHand: 'Arma', leftHand: 'Escudo', armor: 'Armadura',
  garment: 'Capa', shoes: 'Botas', acc1: 'Acessório 1', acc2: 'Acessório 2',
};
export const KIND_LABEL: Record<string, string> = { CORE: 'Core', ENGINE: 'Support', SPICE: 'Passiva' };
export const ARCHETYPE_LABEL: Record<string, string> = {
  SPAMMER: 'Repetição', AOE: 'Área', NUKER: 'Explosão', DOT: 'Dano contínuo', CRIT: 'Crítico', PROC: 'Gatilho',
  REFLECT: 'Reflexão', ECONOMY: 'Economia', WILDCARD: 'Coringa',
};
export const PHASE_LABEL: Record<string, string> = { first: '1ª classe', trans1: 'Transclasse 1', second: '2ª classe', trans2: 'Transclasse', third: '3ª classe' };

const BONUS: Record<string, [string, string]> = {
  atk: ['ATK', ''], matk: ['MATK', ''], def: ['DEF', ''], mdef: ['MDEF', ''], hp: ['HP', ''], maxSp: ['SP', ''],
  str: ['FOR', ''], agi: ['AGI', ''], vit: ['VIT', ''], int: ['INT', ''], dex: ['DES', ''], luk: ['SOR', ''],
  atkPct: ['ATK', '%'], matkPct: ['MATK', '%'], hpPct: ['HP máximo', '%'], maxSpPct: ['SP máximo', '%'],
  crit: ['Crítico', ''], critDmg: ['Dano crítico', '%'], aspd: ['ASPD', ''], aspdPct: ['Vel. de ataque', '%'],
  cdr: ['Recarga', '%'], cast: ['Conjuração', '%'], flee: ['Esquiva', ''], dmgRed: ['Redução de dano', '%'],
  bossDmg: ['Dano vs Chefe', '%'], longAtk: ['Dano à distância', '%'], shortAtk: ['Dano corpo a corpo', '%'],
  defPierce: ['Perfuração de DEF', '%'], mdefPierce: ['Perfuração de MDEF', '%'], magicDmg: ['Dano mágico', '%'],
  hpDmg: ['Dano por HP', '%'], summonDmg: ['Maestria do Invocador', '%'], comboDmg: ['Dano de combo', '%'],
  buffPotency: ['Maestria da Regência', '%'], dotMastery: ['Maestria de Flagelo', '%'], comboMastery: ['Maestria de Combo', '%'],
  elemMastery: ['Maestria Elemental', '%'], guardMastery: ['Maestria do Guardião', '%'], healPower: ['Cura', '%'],
  reflect: ['Reflexão', '%'],
};

const sign = (v: number) => (v > 0 ? '+' : '−') + fmt1(Math.abs(v));

export function skillName(id: string): string {
  return gd().skillById[id]?.name ?? gd().skills.legacyAlias[id] ?? id.replace(/_/g, ' ');
}

/** Linhas legíveis de um bônus de item/carta/marco. */
export function bonusLines(b: Bonus | null | undefined): string[] {
  if (!b) return [];
  const out: string[] = [];
  for (const [k, v] of Object.entries(b)) {
    if (v == null) continue;
    if (typeof v === 'number') {
      const l = BONUS[k];
      out.push(l ? `${l[0]} ${sign(v)}${l[1]}` : `${k} ${sign(v)}`);
      continue;
    }
    for (const [s, n] of Object.entries(v)) {
      if (k === 'race') out.push(`Dano vs ${RACE[s] ?? s} ${sign(n)}%`);
      else if (k === 'size') out.push(`Dano vs ${SIZE[s] ?? s} ${sign(n)}%`);
      else if (k === 'vsEle') out.push(`Dano vs ${ELEMENT[s] ?? s} ${sign(n)}%`);
      else if (k === 'skillAtk') out.push(`Dano de ${skillName(s)} ${sign(n)}%`);
      else out.push(`${k}.${s} ${sign(n)}`);
    }
  }
  return out;
}

export const EFFECT: Record<string, [string, boolean]> = {
  atk_pct: ['ATK', true], matk_pct: ['MATK', true], flat_atk: ['ATK', false], flat_matk: ['MATK', false], aspd: ['ASPD', false],
  aspd_pct: ['Vel. de ataque', true], crit: ['Crítico', false], crit_dmg: ['Dano crítico', true], def: ['DEF', false],
  def_pct: ['DEF', true], mdef: ['MDEF', false], mdef_pct: ['MDEF', true], dmg_red: ['Redução de dano', true],
  max_hp_pct: ['HP máximo', true], max_sp_pct: ['SP máximo', true], sp_regen: ['SP/s', false], heal_power: ['Cura', true],
  heal_pct: ['Cura (% do HP)', true], boss_dmg: ['Dano vs Chefe', true], cdr_pct: ['Recarga', true], move_spd: ['Vel. de movimento', true],
  buff_potency: ['Potência de buff', true], def_pierce_buff: ['Perfuração de DEF', true], mdef_pierce_buff: ['Perfuração de MDEF', true],
  long_atk: ['Dano à distância', true], hit: ['Acerto', false], flee: ['Esquiva', false], leech_hp: ['Roubo de HP', true],
  reflect_pct: ['Reflexão', true], summon_dmg: ['Dano de invocação', true], combo_dmg: ['Dano de combo', true], dot_dmg: ['Dano contínuo', true],
  all_elem_dmg: ['Dano elemental', true], elem_dmg_magico: ['Dano elemental mágico', true], autocast_pct: ['Autoconjuração', true],
  str: ['FOR', false], agi: ['AGI', false], vit: ['VIT', false], int: ['INT', false], dex: ['DES', false], luk: ['SOR', false],
  str_to_int: ['FOR conta como INT', true], int_to_str: ['INT conta como FOR', true], reproduce_flag: ['Dano elemental', true],
  boss_dmg_por_membro: ['Dano vs Chefe por membro', true], dano_magico_recebido: ['Dano mágico recebido pelo alvo', true],
};

/**
 * Bônus de um pet em texto, separados entre os que o RagnaForge calcula (combate de quem carrega; a velocidade de
 * movimento aparece na ficha) e os que ficam fora do simulador (grupo, economia, regeneração fora de combate).
 */
export function petLinhas(b: Record<string, number | undefined>): { calculo: string[]; fora: string[] } {
  const pc = (v: number) => `${fmt(v * 100)}%`;
  const calculo: string[] = [], fora: string[] = [];
  if (b.luk) calculo.push(`SOR +${fmt(b.luk)}`);
  if (b.crit) calculo.push(`Crítico +${fmt(b.crit)} (inteiro nas classes de crítico, metade nas outras)`);
  if (b.critDmg) calculo.push(`Dano crítico +${pc(b.critDmg)}`);
  if (b.aspdPct) calculo.push(`Velocidade de ataque +${pc(b.aspdPct)}`);
  if (b.dmgRed) calculo.push(`Dano recebido −${pc(b.dmgRed)}`);
  if (b.maxHpPct) calculo.push(`HP máximo +${pc(b.maxHpPct)}`);
  if (b.buffPotency) calculo.push(`Potência dos buffs que ele lança +${pc(b.buffPotency)}`);
  if (b.archetype) calculo.push(`Maestria em todos os arquétipos +${pc(b.archetype)}`);
  if (b.moveSpeed) calculo.push(`Velocidade de movimento +${pc(b.moveSpeed)} (ficha)`);
  if (b.regenHpS) fora.push(`Regeneração fora de combate +${fmt(b.regenHpS)} HP/s`);
  if (b.xp) fora.push(`XP do grupo +${pc(b.xp)}`);
  if (b.drop) fora.push(`Chance de drop do grupo +${pc(b.drop)}`);
  if (b.zeny) fora.push(`Zeny do grupo +${pc(b.zeny)}`);
  if (b.mvpSpawn) fora.push(`Chance de MVP do grupo +${pc(b.mvpSpawn)}`);
  if (b.bpXp) fora.push(`XP do Passe de Batalha +${pc(b.bpXp)}`);
  if (b.vigorS) fora.push(`Vigor +${fmt(b.vigorS / 60)} min`);
  return { calculo, fora };
}

/** alcance de uma habilidade em texto (com o alcance da ficha, quando conhecido) */
export function skillRangeText(id: string, fichaRange?: number): string | null {
  const s = gd().skillById[id];
  if (!s) return null;
  const r = skillRange(id, fichaRange ?? ALCANCE_CORPO);
  if (r === Infinity) return 'Alcance: aliados ou a si mesmo (sem limite)';
  if (r >= ALCANCE_LONGO) return `Alcance: ${fmtAlc(r)} (longo alcance)`;
  return fichaRange === undefined ? 'Alcance: o da arma e da classe' : `Alcance: ${fmtAlc(r)} (o da arma e da classe)`;
}
const fmtAlc = (n: number) => String(Math.round(n));

export function effectLine(e: SkillEffect, lv = 1, pot = 1): string {
  const elem = /^(\w+)_dmg$/.exec(e.stat);
  const v = e.per_lv * lv * pot;
  const [label, isPct] = EFFECT[e.stat] ?? (elem && ELEMENT[elem[1].toUpperCase()] ? [`Dano ${ELEMENT[elem[1].toUpperCase()]}`, true] : [e.stat, false]);
  const vs = e.vs ? ` vs ${RACE[e.vs] ?? SIZE[e.vs] ?? e.vs}` : '';
  return `${label}${vs} ${sign(isPct ? v * 100 : v)}${isPct ? '%' : ''}`;
}

/** Linhas do tooltip de uma skill (a partir dos dados do jogo). */
export function skillLines(s: Skill, lv: number): string[] {
  const out: string[] = [];
  if (s.slot === 'CORE') {
    const L = Math.max(1, lv);
    if ((s.base_mod_pct ?? 0) > 0) {
      const stat = s.dmg_type === 'MAGIC' ? 'MATK' : 'ATK';
      out.push(`Dano: ${fmt(s.base_mod_pct! + (s.per_level_pct ?? 0) * L)}% ${stat} no Nv ${L} (${s.base_mod_pct}% + ${s.per_level_pct ?? 0}%/nível)`);
      const hits = s.hits_per_lv?.[L - 1] ?? s.hits ?? 1;
      if (hits > 1) out.push(`Golpes: ${hits}`);
    }
    if (s.scaling_stat) out.push(`Escala com ${s.scaling_stat === 'DEX' ? 'DES' : s.scaling_stat === 'STR' ? 'FOR' : s.scaling_stat}`);
    out.push(`Recarga ${fmt1(s.cooldown_s ?? 4)}s · ${fmt(s.sp_cost ?? 0)} SP`);
    if (s.hp_dmg) out.push(`+${fmt1((s.hp_dmg as number) * 100)}% do HP máximo como dano`);
    if (s.dot_dmg_pct) out.push(`Dano contínuo ${s.dot_dmg_pct}% por ${s.dot_tick_s ?? 1}s, até ${s.dot_max_stacks ?? 1} acúmulos`);
    if (s.summon) out.push(`Invocação: ${(s.summon as any).count}× ${(s.summon as any).dmg_pct}% a cada ${(s.summon as any).attack_interval_s}s`);
    if (s.consumes_charges) out.push(`Finalizador: ${s.dmg_per_charge_pct ?? 20}% por carga`);
    if (s.builds_charges) out.push(`Gera ${s.charge_per_cast ?? 1} carga por uso (máx. ${s.max_charges ?? '-'})`);
    if (s.def_pierce) out.push(`Perfura ${fmt((s.def_pierce as number) * 100)}% da defesa`);
    if (s.requer_buff) out.push(`Requer o buff ${skillName(s.requer_buff as string)} equipado`);
    if (s.target === 'ally') out.push('Alvo: aliado');
  } else {
    if (s.slot === 'ENGINE') {
      const dur = (s.duration_s ?? 30) + (s.duration_s_per_lv ?? 0) * lv;
      out.push(`${s.scope === 'self' ? 'Buff próprio' : 'Buff de grupo'} · ${fmt1(dur)}s a cada ${fmt1(s.cooldown_s_engine ?? s.cooldown_s ?? 30)}s`);
    }
    for (const e of s.effects ?? []) out.push(`${effectLine(e, Math.max(1, lv))}${lv ? '' : ' (por nível)'}`);
    if (s.requer_arma) out.push(`Só com ${s.requer_arma}`);
  }
  return out;
}
