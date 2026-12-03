// Analisar Build: problemas (inválido/incompatível), oportunidades (válido, mas dá para melhorar
// de forma relevante) e pontos positivos. Só usa regras e números do motor; limites usados:
// teto de atributo (statCap), pontos de atributo e de habilidade do jogo, refino/despertar
// máximos, marcos válidos por peça, encaixe de cartas por categoria, teto de crítico
// (game.scalars.critCap) e as condições/mínimos de arquétipo do motor.
// Limiares de "oportunidade" (para não chamar de erro uma diferença pequena): equipamento ≥ 5%,
// habilidade ≥ 3%, carta ≥ 2%, gema ≥ 2% (casa vazia ≥ 1%), atributos/ordem das Core ≥ 1% de eficiência
// para o objetivo. Gemas sugeridas são a configuração IDEAL (valores no máximo da faixa).
import { gd } from './data';
import { baseHero, classOf, statBudget, toHero, type BuildState } from './build';
import { combatSheet, partyBuffs } from './calculator';
import {
  alternatives, cardAlternatives, gemAlternatives, classifyGemLines, gemContribution, gemFreeReason, gemLineAlternatives, relative, skillAlternatives, snapshot, type CompareCtx, type Snap,
} from './compare';
import { gemHasEffect, gemHasSumCap, gemLineText, gemName, gemOverCap, gemProblems, gemSockets, gemStatus, gemTypeOfItem } from './gems';
import { coreOrders, type GenLocks } from './optimizer';
import { FREE_REASON_TEXT } from './gemOpt';
import {
  canEquip, cardFits, equipped, foodBuffs, isTwoHanded, learnWithPrereqs, skillTotalCost, skillTree, STAT_KEYS, statCap, statSteps, totalSkillPoints, traitOptions,
} from './rules';
import type { EquipSlot, LoadoutKind, StatKey } from '../types/game';
import { AGI_MIN, agiOfBuild } from './agiRule';

export type DiagLevel = 'problema' | 'oportunidade' | 'positivo';
export interface Diag {
  level: DiagLevel;
  title: string;
  what: string;
  why: string;
  /** impacto calculado, quando dá para calcular */
  impact?: string;
  /** correção sugerida (só aplicada com confirmação) */
  fix?: { label: string; build: BuildState };
  /** não aplicável porque o elemento está travado */
  locked?: boolean;
  /** para ordenar: ganho de eficiência da correção */
  gain?: number;
}

const SLOT_PT: Record<string, string> = { headTop: 'Topo', headMid: 'Meio', headLow: 'Baixo', rightHand: 'Arma', leftHand: 'Escudo', armor: 'Armadura', garment: 'Capa', shoes: 'Botas', acc1: 'Acessório 1', acc2: 'Acessório 2' };
const pctTxt = (rel: number) => `${rel >= 1 ? '+' : ''}${((rel - 1) * 100).toFixed(1).replace('.', ',')}% de eficiência para o objetivo`;
const pctShort = (rel: number) => `${rel >= 1 ? "+" : ""}${((rel - 1) * 100).toFixed(1).replace(".", ",")}%`;
const name = (id: string) => gd().skillById[id]?.name ?? id;
const itemName = (a: string) => gd().items.equip[a]?.name ?? gd().items.cards[a]?.name ?? a;
const clone = (b: BuildState): BuildState => JSON.parse(JSON.stringify(b));

export interface DiagnoseOpts {
  locks?: GenLocks;
  progress?: (stage: string, pct: number) => void;
  cancelled?: () => boolean;
}

export async function diagnose(b: BuildState, c: CompareCtx, opt: DiagnoseOpts = {}): Promise<Diag[] | null> {
  const out: Diag[] = [];
  const locks = opt.locks ?? {};
  const yieldNow = () => new Promise((r) => setTimeout(r, 0));
  const say = (s: string, p: number) => opt.progress?.(s, p);
  const base: Snap = snapshot(b, c);
  const ev = base.ev;
  const hero = ev.hero;
  const entry = classOf(b);
  const scoreOf = (x: BuildState) => snapshot(x, c).score;
  const lockedSlot = (s: EquipSlot) => (locks.slots ?? []).includes(s);
  const lockedCards = (s: EquipSlot) => (locks.cards ?? []).includes(s);
  const lockedGem = (s: EquipSlot, i: number) => (locks.gems ?? []).some((k) => k === `${s}:${i}` || k.startsWith(`${s}:${i}:`));
  const useGems = !!c.gemMax && c.gemMax !== 'none';
  let gemSlotsFree = 0, gemCount = 0;
  const emptyWhy: string[] = [];

  // ---------------------------------------------------------------- estrutura
  say('Conferindo equipamentos e cartas', 5);
  const ms = gd().game.awaken.milestones;
  for (const [slot, p] of Object.entries(b.eq) as [EquipSlot, NonNullable<BuildState['eq'][EquipSlot]>][]) {
    if (!p) continue;
    const it = gd().items.equip[p.aegis];
    if (!it) {
      out.push({ level: 'problema', title: `${SLOT_PT[slot]}: item que não existe mais`, what: `${p.aegis} não está nos dados atuais do jogo.`, why: 'O motor ignora a peça; a build não reflete o jogo.', fix: lockedSlot(slot) ? undefined : { label: 'Tirar a peça', build: { ...b, eq: { ...b.eq, [slot]: undefined } } }, locked: lockedSlot(slot) });
      continue;
    }
    const ok = canEquip(hero, p.aegis);
    if (!ok.ok) out.push({ level: 'problema', title: `${SLOT_PT[slot]}: ${it.name} não pode ser usado`, what: ok.reason ?? 'restrição de classe/nível', why: `${hero.job} nível ${hero.baseLevel} não equipa esta peça no jogo.`, fix: lockedSlot(slot) ? undefined : { label: 'Tirar a peça', build: { ...b, eq: { ...b.eq, [slot]: undefined } } }, locked: lockedSlot(slot) });
    const bad = p.cards.filter((cd) => !cardFits(cd, p.aegis));
    if (bad.length || p.cards.length > it.slots) {
      const keep = p.cards.filter((cd) => cardFits(cd, p.aegis)).slice(0, it.slots);
      out.push({ level: 'problema', title: `${SLOT_PT[slot]}: carta em lugar errado`, what: bad.length ? `${bad.map(itemName).join(', ')} não encaixa em ${it.name}.` : `${p.cards.length} cartas para ${it.slots} encaixe(s).`, why: 'O jogo não permite; o motor descarta o efeito.', fix: lockedCards(slot) ? undefined : { label: 'Tirar as cartas inválidas', build: { ...b, eq: { ...b.eq, [slot]: { ...p, cards: keep } } } }, locked: lockedCards(slot) });
    }
    const rMax = gd().game.refine.max, aMax = gd().game.awaken.max;
    if (p.refino < 0 || p.refino > rMax || p.estrelas < 0 || p.estrelas > aMax || !Number.isInteger(p.refino) || !Number.isInteger(p.estrelas))
      out.push({ level: 'problema', title: `${SLOT_PT[slot]}: refino/despertar fora do limite`, what: `+${p.refino} ★${p.estrelas} (máximo +${rMax} ★${aMax}).`, why: 'Valor impossível no jogo.', fix: { label: 'Ajustar ao limite', build: { ...b, eq: { ...b.eq, [slot]: { ...p, refino: Math.max(0, Math.min(rMax, Math.round(p.refino))), estrelas: Math.max(0, Math.min(aMax, Math.round(p.estrelas))) } } } } });
    const opts = new Set(traitOptions(p.aegis));
    const invalid = (p.marcos ?? []).filter((m) => m && !opts.has(m));
    if (invalid.length)
      out.push({ level: 'problema', title: `${SLOT_PT[slot]}: marco de despertar incompatível`, what: `${invalid.map((m) => gd().game.awaken.traits[m]?.label ?? m).join(', ')} não existe para este tipo de peça.`, why: 'O jogo só oferece traços do tipo da peça.', fix: { label: 'Limpar o marco', build: { ...b, eq: { ...b.eq, [slot]: { ...p, marcos: (p.marcos ?? []).map((m) => (m && opts.has(m) ? m : '')) } } } } });
    // marco atingido e vazio
    const empty = ms.map((m, i) => (p.estrelas >= m && !p.marcos?.[i] ? i : -1)).filter((i) => i >= 0);
    if (empty.length && opts.size && !lockedSlot(slot)) {
      let x = clone(b);
      for (const i of empty) {
        let bestK = '', bestS = -Infinity;
        for (const k of opts) {
          const y = clone(x);
          const m = Array.from({ length: ms.length }, (_, j) => y.eq[slot]!.marcos?.[j] ?? '');
          m[i] = k;
          y.eq[slot]!.marcos = m;
          const s = scoreOf(y);
          if (s > bestS) { bestS = s; bestK = k; }
        }
        const m = Array.from({ length: ms.length }, (_, j) => x.eq[slot]!.marcos?.[j] ?? '');
        m[i] = bestK;
        x.eq[slot]!.marcos = m;
      }
      const rel = relative(base.score, scoreOf(x));
      out.push({ level: 'oportunidade', title: `${SLOT_PT[slot]}: marco de despertar vazio`, what: `${it.name} está em ★${p.estrelas} e tem ${empty.length} marco(s) sem efeito escolhido.`, why: 'O marco atingido dá um traço de graça.', impact: pctTxt(rel), fix: { label: 'Escolher o melhor traço', build: x }, gain: rel });
    }
    // efeito de skill específica que nenhuma habilidade equipada usa
    const cores = new Set(ev.cores);
    const skillFx = [it.fx?.skillAtk, ...(p.cards.map((cd) => gd().items.cards[cd]?.fx?.skillAtk))].filter(Boolean) as Record<string, number>[];
    const unused = [...new Set(skillFx.flatMap((o) => Object.keys(o)))].filter((sid) => !cores.has(sid));
    if (unused.length && skillFx.flatMap((o) => Object.keys(o)).every((sid) => !cores.has(sid)))
      out.push({ level: 'oportunidade', title: `${SLOT_PT[slot]}: bônus para habilidade que não está equipada`, what: `${it.name}${p.cards.length ? ' / cartas' : ''} aumenta o dano de ${unused.map(name).join(', ')}, que não está nas Core.`, why: 'Esse bônus não entra no dano da rotação atual.' });
  }
  if (opt.cancelled?.()) return null;
  await yieldNow();

  // atributos
  say('Conferindo atributos e habilidades', 15);
  const bud = statBudget(b);
  const cap = statCap();
  const over = STAT_KEYS.filter((k) => bud.stats[k] > cap);
  if (over.length) out.push({ level: 'problema', title: 'Atributo acima do teto', what: `${over.map((k) => k.toUpperCase()).join(', ')} acima de ${cap}.`, why: 'O jogo não deixa passar do teto.' });
  if (bud.free < 0) out.push({ level: 'problema', title: 'Pontos de atributo além do que o herói tem', what: `${-bud.free} ponto(s) a mais que o total do nível ${hero.baseLevel}.`, why: 'Impossível no jogo; reduza algum atributo.' });
  const lockedStats = new Set<StatKey>((locks.stats ?? []) as StatKey[]);
  // regra global de AGI do RagnaForge (só informa: a build manual não é alterada nem bloqueada)
  {
    const r = agiOfBuild(b, true);
    const det = `AGI base ${r.base} + equipamentos até +15 ${r.equip} = AGI válida ${r.valid}/${AGI_MIN} · AGI total da ficha ${Math.round(r.total ?? 0)} · velocidade ${(r.speed ?? 0).toFixed(1).replace('.', ',')}.`;
    if (r.ok) out.push({ level: 'positivo', title: `AGI válida ${r.valid}/${AGI_MIN}: cumpre a regra do gerador`, what: det, why: 'Regra do RagnaForge para builds geradas (não é exigência do jogo).' });
    else out.push({ level: 'oportunidade', title: `AGI válida ${r.valid}/${AGI_MIN}: faltam ${r.short} para a regra do gerador`, what: det + ' Não contam para a regra: cartas, gemas, despertar, passivas, buffs, comidas e o refino acima de +15.', why: 'Regra do RagnaForge (não é exigência do jogo): toda build gerada automaticamente tem AGI válida ≥ 130. Esta build manual continua funcionando no simulador.' });
  }
  if (bud.free > 0) {
    const x = allocateFree(b, bud.free, lockedStats, scoreOf);
    const rel = relative(base.score, scoreOf(x));
    // só vale avisar se distribuir rende algo (sobra pequena pode não pagar o próximo ponto)
    if (rel > 1.0005) out.push({ level: 'oportunidade', title: 'Pontos de atributo livres', what: `${bud.free} ponto(s) sem uso.`, why: 'Pontos livres não fazem nada.', impact: pctTxt(rel), fix: { label: 'Distribuir onde rende mais', build: x }, gain: rel });
  }
  // atributo de baixa contribuição: mover 10 pontos para outro
  {
    const baseStats = baseHero(b).stats;
    let best: { from: StatKey; to: StatKey; build: BuildState; rel: number } | null = null;
    for (const from of STAT_KEYS) {
      if (lockedStats.has(from) || bud.stats[from] - baseStats[from] < 10) continue;
      for (const to of STAT_KEYS) {
        if (to === from || lockedStats.has(to)) continue;
        const s2 = { ...bud.stats, [from]: bud.stats[from] - 10 };
        const freed = statBudget({ ...b, stats: s2 }).free;
        const st = statSteps(s2[to], freed, 30).steps;
        if (!st) continue;
        const x = { ...b, stats: { ...s2, [to]: s2[to] + st } };
        const rel = relative(base.score, scoreOf(x));
        if (!best || rel > best.rel) best = { from, to, build: x, rel };
      }
    }
    if (best && best.rel >= 1.01)
      out.push({ level: 'oportunidade', title: `Atributo pouco aproveitado: ${best.from.toUpperCase()}`, what: `Tirar 10 pontos de ${best.from.toUpperCase()} e pôr em ${best.to.toUpperCase()} rende mais.`, why: 'Os últimos pontos em um atributo podem render menos que em outro para este objetivo.', impact: pctTxt(best.rel), fix: { label: `Mover para ${best.to.toUpperCase()}`, build: best.build }, gain: best.rel });
  }

  // habilidades: pontos, pré-requisitos
  const budget = totalSkillPoints(entry.fase);
  const spent = Object.entries(b.skillLv).reduce((t, [id, l]) => t + skillTotalCost(id, l), 0);
  if (spent > budget) out.push({ level: 'problema', title: 'Pontos de habilidade além do jogo', what: `A build usa ${spent} pontos e o herói teria ${budget}.`, why: 'O simulador oficial deixa livre, mas no jogo não dá; o DPS mostrado fica acima do real.', impact: `${spent - budget} ponto(s) a mais` });
  const tree = skillTree(hero);
  const tmap = new Map(tree.map((n) => [n.id, n]));
  const missing: string[] = [];
  let fixedLv = { ...b.skillLv };
  for (const [id, lv] of Object.entries(b.skillLv)) {
    if (!lv) continue;
    const node = tmap.get(id);
    if (!node) continue;
    for (const [r, rl] of node.requires) if ((b.skillLv[r] ?? 0) < rl) {
      missing.push(`${name(id)} pede ${name(r)} Nv ${rl}`);
      fixedLv = learnWithPrereqs(hero, id, lv, fixedLv);
    }
  }
  if (missing.length) out.push({ level: 'problema', title: 'Pré-requisito de habilidade não atendido', what: missing.slice(0, 4).join('; ') + (missing.length > 4 ? '…' : ''), why: 'No jogo a habilidade não pode ser aprendida sem o pré-requisito.', fix: { label: 'Aprender os pré-requisitos', build: { ...b, skillLv: fixedLv } } });
  if (spent < budget && !missing.length) {
    const x = spendSkillPoints(b, budget, tmap, scoreOf);
    const rel = relative(base.score, scoreOf(x));
    if (rel > 1.0005) out.push({ level: 'oportunidade', title: 'Pontos de habilidade livres', what: `${budget - spent} ponto(s) de habilidade sem uso.`, why: 'Subir níveis das habilidades equipadas aumenta o efeito.', impact: pctTxt(rel), fix: { label: 'Gastar onde rende mais', build: x }, gain: rel });
  }
  if (opt.cancelled?.()) return null;
  await yieldNow();

  // arquétipo
  say('Conferindo arquétipo e combate', 25);
  const valid = ev.arch.filter((a) => a.ok);
  if (b.arq && !valid.some((a) => a.key === b.arq)) {
    const row = ev.arch.find((a) => a.key === b.arq);
    out.push({ level: 'problema', title: `Arquétipo travado inativo: ${row?.nome ?? b.arq}`, what: row ? `${row.cond} ${row.condOk ? '✓' : '✗'} · ${row.attr} ${Math.round(row.attrVal)} (mín. ${row.attrMin})` : '', why: 'Arquétipo inativo não dá maestria; o motor usa outro válido no lugar.' });
  }
  const win = valid.sort((x, y) => y.valor - x.valor)[0];
  if (win) out.push({ level: 'positivo', title: `Arquétipo ${win.nome} ativo`, what: `${win.cond} e ${win.attr} ${Math.round(win.attrVal)} (mín. ${win.attrMin}); peças ${Math.round(win.gearFrac * 100)}%.`, why: `Multiplicador ×${win.mult.toFixed(2).replace('.', ',')} na rotação.` });
  else {
    const near = ev.arch.filter((a) => a.condOk && a.attrVal < a.attrMin).sort((x, y) => (x.attrMin - x.attrVal) - (y.attrMin - y.attrVal))[0];
    out.push({ level: 'oportunidade', title: 'Nenhum arquétipo ativo', what: near ? `${near.nome} já tem a condição (${near.cond}); faltam ${Math.ceil(near.attrMin - near.attrVal)} de ${near.attr}.` : 'Nenhuma condição de arquétipo atendida.', why: 'O arquétipo multiplica o dano; sem ele a build perde a maestria.' });
  }
  if (win && b.arq && win.key !== b.arq) {
    const lockedRow = ev.arch.find((a) => a.key === b.arq && a.ok);
    if (lockedRow && lockedRow.valor < Math.max(...valid.map((a) => a.valor)))
      out.push({ level: 'oportunidade', title: 'Arquétipo travado não é o mais forte', what: `Travado em ${lockedRow.nome}; outro válido daria mais maestria.`, why: 'Só um arquétipo vale; travar o menor desperdiça maestria.' });
  }
  // atributos acima do teto do jogo (bruto × efetivo) e quanto de cada fonte é desperdiçado
  out.push(...capWaste(b));
  // SP
  if (ev.fight.detail.sp_starved)
    out.push({ level: 'oportunidade', title: 'Falta SP para a rotação', what: `A rotação fica ativa ${(ev.fight.detail.sustain_gate * 100).toFixed(0)}% do tempo.`, why: 'Sem SP a rotação para; o DPS real cai nessa proporção.', impact: `DPS limitado a ${(ev.fight.detail.sustain_gate * 100).toFixed(0)}%` });
  else if (ev.cores.length) out.push({ level: 'positivo', title: 'SP sustenta a rotação', what: `Regeneração ${ev.extra.spSupply.toFixed(1).replace('.', ',')}/s.`, why: 'A rotação não para por falta de SP.' });
  if (ev.ind.com.cdr >= gd().game.combatCaps.HARD_CAPS.CDR_MAX - 1e-9)
    out.push({ level: 'positivo', title: 'Redução de recarga no teto', what: `${Math.round(gd().game.combatCaps.HARD_CAPS.CDR_MAX * 100)}% (teto do jogo).`, why: 'Mais redução de recarga não teria efeito.' });
  if (opt.cancelled?.()) return null;
  await yieldNow();

  // ordem das Core
  const cores = equipped(hero, 'core');
  if (cores.length > 1 && !(locks.skills ?? []).some((s) => cores.includes(s))) {
    const orders = coreOrders({ ...b, lo: { ...b.lo, cores } }, { objective: c.objective, alvo: b.alvo });
    const cur = orders.find((o) => o.cores.join() === cores.join());
    if (cur && orders[0] && orders[0].cores.join() !== cores.join()) {
      const rel = relative(cur.s, orders[0].s);
      if (rel >= 1.01) out.push({ level: 'oportunidade', title: 'Ordem das Core', what: `${orders[0].cores.map(name).join(' → ')} rende mais que a ordem atual.`, why: 'As posições valem 100%, 70% e 40% da força de cada Core.', impact: pctTxt(rel), fix: { label: 'Usar esta ordem', build: orders[0].build }, gain: rel });
    }
  }

  // habilidades com alternativa clara
  say('Comparando habilidades', 35);
  for (const kind of ['core', 'support', 'passive'] as LoadoutKind[]) {
    const list = equipped(hero, kind);
    for (let i = 0; i < list.length; i++) {
      if ((locks.skills ?? []).includes(list[i])) continue;
      const alt = skillAlternatives(b, kind, i, c).list.find((a) => a.feasible);
      if (alt && alt.rel >= 1.03)
        out.push({ level: 'oportunidade', title: `${kind === 'core' ? 'Core' : kind === 'support' ? 'Support' : 'Passiva'}: ${name(list[i])}`, what: `${name(alt.id)} (Nv ${alt.level}) no lugar rende mais.`, why: 'A habilidade atual contribui menos que uma alternativa disponível com os pontos do jogo.', impact: pctTxt(alt.rel), fix: { label: `Trocar por ${name(alt.id)}`, build: alt.build }, gain: alt.rel });
      if (opt.cancelled?.()) return null;
      await yieldNow();
    }
  }

  // equipamentos: slots vazios, encaixes livres, alternativas claramente melhores, cartas fracas
  const SL: EquipSlot[] = ['rightHand', 'leftHand', 'armor', 'garment', 'shoes', 'headTop', 'headMid', 'headLow', 'acc1', 'acc2'];
  let n = 0;
  let filled = 0, slotsFree = 0;
  for (const slot of SL) {
    say(`Comparando equipamentos (${SLOT_PT[slot]})`, 45 + Math.round((n++ / SL.length) * 50));
    if (slot === 'leftHand' && b.eq.rightHand && gd().items.equip[b.eq.rightHand.aegis] && isTwoHanded(b.eq.rightHand.aegis)) continue;
    const p = b.eq[slot];
    if (!lockedSlot(slot)) {
      // a análise sugere trocas DENTRO dos limites da forja (a janela de alternativas é que mostra todas)
      const alt = alternatives(b, slot, { ...c, party: undefined, altRarity: c.eqMax === 'legendary' ? 'upToLegendary' : 'all' }).list[0];
      if (!p && alt) out.push({ level: 'oportunidade', title: `${SLOT_PT[slot]} vazio`, what: `Há peças disponíveis; a melhor encontrada é ${itemName(alt.aegis)}.`, why: 'Slot vazio não dá nenhum atributo.', impact: pctTxt(alt.rel), fix: { label: `Equipar ${itemName(alt.aegis)}`, build: alt.build }, gain: alt.rel });
      else if (p && alt && alt.rel >= 1.05) out.push({ level: 'oportunidade', title: `${SLOT_PT[slot]}: alternativa melhor`, what: `${itemName(alt.aegis)} no lugar de ${itemName(p.aegis)} (mesmo refino/despertar, cartas compatíveis mantidas).`, why: 'Diferença acima de 5% na eficiência para o objetivo.', impact: pctTxt(alt.rel), fix: { label: `Equipar ${itemName(alt.aegis)}`, build: alt.build }, gain: alt.rel });
    }
    if (p) {
      filled++;
      const slots = gd().items.equip[p.aegis]?.slots ?? 0;
      if (slots > p.cards.length && c.cardMax !== 'none' && !lockedCards(slot)) {
        slotsFree += slots - p.cards.length;
        const best = cardAlternatives(b, slot, p.cards.length, c).list[0];
        if (best) out.push({ level: 'oportunidade', title: `${SLOT_PT[slot]}: encaixe de carta livre`, what: `${itemName(p.aegis)} tem ${slots - p.cards.length} encaixe(s) vazio(s); a melhor carta é ${itemName(best.card)}.`, why: 'Encaixe vazio é bônus que fica de fora.', impact: pctTxt(best.rel), fix: { label: `Encaixar ${itemName(best.card)}`, build: best.build }, gain: best.rel });
      }
      if (!lockedCards(slot)) for (let i = 0; i < p.cards.length; i++) {
        const best = cardAlternatives(b, slot, i, c).list[0];
        if (best && best.rel >= 1.02)
          out.push({ level: 'oportunidade', title: `${SLOT_PT[slot]}: carta pouco eficiente`, what: `${itemName(best.card)} no lugar de ${itemName(p.cards[i])}.`, why: 'Outra carta que encaixa rende mais para este objetivo.', impact: pctTxt(best.rel), fix: { label: `Trocar por ${itemName(best.card)}`, build: best.build }, gain: best.rel });
      }
      // ---- gemas da peça
      const gt = gemTypeOfItem(p.aegis);
      const nGem = gemSockets(p.aegis);
      const gemas = p.gemas ?? [];
      gemCount += gemas.length;
      if (gemas.length && (!gt || gemas.length > nGem)) {
        const keep = gt ? gemas.slice(0, nGem) : [];
        out.push({ level: 'problema', title: `${SLOT_PT[slot]}: gemas a mais`, what: `${itemName(p.aegis)} tem ${nGem} casa(s) de gema e a build tem ${gemas.length}.`, why: 'O jogo só engasta até o número de casas da peça (Épica 1, Lendária e Mítica 2).', fix: { label: 'Tirar as gemas a mais', build: { ...b, eq: { ...b.eq, [slot]: { ...p, gemas: keep } } } } });
      }
      if (gt) gemas.slice(0, nGem).forEach((g, i) => {
        const probs = gemProblems(g, gt, gemas.filter((_, k) => k !== i));
        if (probs.length) out.push({ level: 'problema', title: `${SLOT_PT[slot]}: gema ${i + 1} impossível no jogo`, what: probs.map((x) => x.msg).join('; ') + '.', why: 'A combinação não existe no jogo (posição, raridade, número de linhas, faixa ou status repetido).', locked: lockedGem(slot, i) });
      });
      if (gt && nGem > gemas.length && useGems) {
        await yieldNow();
        gemSlotsFree += nGem - gemas.length;
        const best = gemAlternatives(b, slot, gemas.length, c, 1).list[0];
        if (best && best.rel >= 1.01) out.push({ level: 'oportunidade', title: `${SLOT_PT[slot]}: casa de gema livre`, what: `${itemName(p.aegis)} tem ${nGem - gemas.length} casa(s) vazia(s). Gema ideal sugerida: ${gemName(gt, best.gem.r)} (${best.gem.l.map(gemLineText).join(', ')}).`, why: `Casa vazia é bônus que fica de fora. A sugestão usa o máximo de cada faixa${gemHasSumCap() ? ' (ou o menor valor que já chega ao teto da soma)' : ''}: no jogo os valores são sorteados (chance não publicada).`, impact: pctTxt(best.rel), fix: { label: 'Engastar a gema ideal', build: best.build }, gain: best.rel });
        else if (!best || best.rel < 1.0001) {
          await yieldNow();
          const why = gemFreeReason(b, slot, gemas.length, c);
          if (why) emptyWhy.push(`${SLOT_PT[slot]}: ${FREE_REASON_TEXT[why]}`);
        }
      }
      if (gt && useGems) for (const [i, g] of gemas.slice(0, nGem).entries()) {
        await yieldNow(); // uma gema por vez: a tela não trava (medido no Edge)
        if (lockedGem(slot, i)) continue;
        const best = gemAlternatives(b, slot, i, c, 1).list[0];
        if (best && best.rel >= 1.02) out.push({ level: 'oportunidade', title: `${SLOT_PT[slot]}: gema ${i + 1} pouco eficiente`, what: `Gema ideal com ${best.gem.l.map(gemLineText).join(', ')} no lugar de ${g.l.map(gemLineText).join(', ') || 'linhas vazias'}.`, why: 'Outras linhas para esta posição rendem mais para este objetivo (build inteira). Configuração ideal: no jogo é sorteada.', impact: pctTxt(best.rel), fix: { label: 'Usar a gema ideal', build: best.build }, gain: best.rel });
      }
    }
    if (opt.cancelled?.()) return null;
    await yieldNow();
  }
  // ---- gemas no herói: teto da soma, linhas sem efeito e aumento de teto não aproveitado
  const gemOver = gemOverCap(hero);
  // acima do teto: só é oportunidade quando trocar uma linha desse status por outra RENDE (senão é linha flexível)
  if (gemOver.length && useGems) {
    const better: string[] = [], flex: string[] = [];
    for (const o of gemOver) {
      await yieldNow();
      let found: { rel: number; txt: string; build: BuildState } | null = null;
      for (const [slot, p] of Object.entries(b.eq) as [EquipSlot, NonNullable<BuildState['eq'][EquipSlot]>][]) {
        (p?.gemas ?? []).forEach((g, i) => g.l.forEach((l, j) => {
          if (l.s !== o.s || found || lockedGem(slot, i)) return;
          const alt = gemLineAlternatives(b, slot, i, j, c, 1)[0];
          if (alt && alt.rel >= 1.001) found = { rel: alt.rel, txt: `${SLOT_PT[slot]} gema ${i + 1}: ${gemLineText(l)} → ${gemLineText(alt.line)}`, build: alt.build };
        }));
      }
      const t = `${gemStatus(o.s)?.nome}: soma ${o.soma}, rende ${Math.round(o.rende * 10) / 10}`;
      if (found) better.push(`${t} (${(found as { txt: string }).txt}, ${pctShort((found as { rel: number }).rel)})`); else flex.push(t);
    }
    if (better.length) out.push({ level: 'oportunidade', title: 'Gemas acima do teto da soma', what: better.join('; ') + '.', why: 'Regra do jogo: o mesmo status, somado em todas as gemas do herói, rende no máximo o topo de uma linha Mítica (os 6 atributos juntos, 2 linhas; HP, HP% e VIT juntos, 1). Aqui outra linha rende mais no lugar do excedente.', impact: `${better.length} status` });
    if (flex.length) out.push({ level: 'positivo', title: 'Excedente no teto em linhas flexíveis', what: flex.join('; ') + '.', why: 'O excedente não rende, mas nenhuma outra linha válida rende mais nesse lugar: são atributos flexíveis (podem ser trocados por qualquer outro válido sem mudar o resultado).' });
  } else if (gemOver.length) out.push({ level: 'oportunidade', title: 'Gemas acima do teto da soma', what: gemOver.map((o) => `${gemStatus(o.s)?.nome}: soma ${o.soma}, rende ${Math.round(o.rende * 10) / 10}`).join('; ') + '.', why: 'Regra do jogo: o mesmo status, somado em todas as gemas do herói, rende no máximo o topo de uma linha Mítica (os 6 atributos juntos, 2 linhas; HP, HP% e VIT juntos, 1). O excedente não rende.', impact: `${gemOver.length} status no teto` });
  const noFx = new Map<string, number>();
  for (const p of Object.values(b.eq)) for (const g of p?.gemas ?? []) for (const l of g.l) if (!gemHasEffect(l.s)) noFx.set(l.s, (noFx.get(l.s) ?? 0) + 1);
  if (noFx.size) out.push({ level: 'positivo', title: 'Linhas flexíveis sem efeito no combate', what: [...noFx].map(([sx, k]) => `${gemStatus(sx)?.nome} (${k}×)`).join(', ') + '.', why: 'Não mudam DPS, HP, defesa, cura nem potência no motor do jogo (PvP ou efeitos que o motor de combate não usa); podem valer em situações que o simulador não cobre. Se outra linha render mais no lugar, aparece em "gema pouco eficiente".' });
  // atributos das gemas: essenciais, complementares e flexíveis (build com × sem cada linha)
  if (gemCount) {
    await yieldNow();
    const kinds = classifyGemLines(b, c);
    const n = (k: string) => [...kinds.values()].filter((x) => x === k).length;
    if (kinds.size) out.push({ level: 'positivo', title: 'Atributos das gemas', what: `${n('essencial')} essencial(is), ${n('complementar')} complementar(es) e ${n('flexivel')} flexível(is), de ${kinds.size} linha(s).`, why: 'Essencial: tirar a linha reduz o objetivo. Complementar: não muda o objetivo, mas reduz sobrevivência, SP, velocidade, cura ou buffs. Flexível: pode ser substituído por outro atributo válido sem comprometer o objetivo atual da build (detalhe por linha no tooltip da gema).' });
  }
  {
    const raw = ev.fight.sheet.raw!;
    const gc = raw.gemCaps, bc = raw.baseCaps;
    const unused: string[] = [];
    if (gc.cdr > 0 && raw.cdr < bc.cdr) unused.push(`recarga: teto ${pc(bc.cdr)} → ${pc(raw.cdrCap)}, mas a recarga bruta é ${pc(raw.cdr)}`);
    if (gc.crit > 0 && raw.crit < bc.crit) unused.push(`crítico: teto ${pc(bc.crit)} → ${pc(raw.critCap)}, mas o crítico bruto é ${pc(raw.crit)}`);
    if ((gc.pierce > 0 || gc.pierceMag > 0) && raw.pierce.length && raw.pierce.every((x) => x.raw < bc.pierce)) unused.push(`penetração: teto ${pc(bc.pierce)} → ${pc(Math.max(...raw.pierce.map((x) => x.cap)))}, mas a penetração bruta é ${pc(Math.max(...raw.pierce.map((x) => x.raw)))}`);
    if (unused.length) out.push({ level: 'oportunidade', title: 'Aumento de teto das gemas não aproveitado', what: unused.join('; ') + '.', why: 'As linhas de recarga, crítico e perfuração das gemas sobem o teto do herói, mas só faz diferença quando o valor bruto passa do teto normal. A linha continua somando o próprio valor.' });
  }
  if (emptyWhy.length) out.push({ level: 'positivo', title: 'Casas de gema vazias com motivo', what: emptyWhy.join('; ') + '.', why: 'Nenhuma gema dessas posições melhora o objetivo nem a sobrevivência, SP, velocidade, cura ou buffs desta build (avaliado pelo motor com a build inteira).' });
  // contribuição: conjunta (todas as gemas × nenhuma) e individual (cada gema × sem ela, resto igual)
  if (gemCount) {
    const none = clone(b);
    for (const p of Object.values(none.eq)) if (p) delete p.gemas;
    const joint = relative(scoreOf(none), base.score);
    const each: { label: string; rel: number }[] = [];
    for (const [slot, p] of Object.entries(b.eq) as [EquipSlot, NonNullable<BuildState['eq'][EquipSlot]>][]) {
      await yieldNow();
      for (let i = 0; i < (p?.gemas?.length ?? 0); i++) { const r = gemContribution(b, slot, i, c); if (r) each.push({ label: `${SLOT_PT[slot]} gema ${i + 1}`, rel: r.rel }); }
    }
    each.sort((u, v) => v.rel - u.rel);
    const sum = each.reduce((a, x) => a + (x.rel - 1), 0);
    out.push({ level: 'positivo', title: 'Contribuição das gemas', what: `Todas juntas: ${pctTxt(joint)}. Maiores individuais: ${each.slice(0, 3).map((x) => `${x.label} ${pctShort(x.rel)}`).join('; ')}.`, why: `Individual = build com a gema × sem ela, todo o resto igual. A soma das individuais (${(sum * 100).toFixed(1).replace('.', ',')}%) difere do conjunto porque as gemas dividem tetos (${gemHasSumCap() ? 'teto da soma, famílias, ' : ''}recarga, crítico, penetração) e se multiplicam no dano.` });
  }
  if (useGems && gemCount && !gemSlotsFree && !gemOver.length) out.push({ level: 'positivo', title: 'Casas de gema usadas', what: gemHasSumCap() ? `${gemCount} gema(s), sem status passando do teto da soma.` : `${gemCount} gema(s) engastada(s).`, why: 'Nenhum bônus de gema ficando de fora ou desperdiçado.' });

  if (filled >= SL.length - (b.eq.rightHand && isTwoHanded(b.eq.rightHand.aegis) ? 1 : 0))
    out.push({ level: 'positivo', title: 'Todos os slots de equipamento preenchidos', what: `${filled} peças.`, why: 'Nenhum slot sem atributo.' });
  if (filled && !slotsFree) out.push({ level: 'positivo', title: 'Encaixes de carta usados', what: 'Todas as peças com encaixe têm carta.', why: 'Nenhum bônus de carta ficando de fora.' });
  if (spent <= budget && !missing.length) out.push({ level: 'positivo', title: 'Habilidades dentro dos pontos do jogo', what: `${spent} de ${budget} pontos.`, why: 'A build é possível no jogo.' });
  if (!out.some((d) => d.level === 'problema')) out.push({ level: 'positivo', title: 'Nenhuma incompatibilidade', what: 'Peças, cartas, marcos, atributos e pré-requisitos válidos.', why: 'A build pode ser montada no jogo.' });
  say('Pronto', 100);
  const order: Record<DiagLevel, number> = { problema: 0, oportunidade: 1, positivo: 2 };
  return out.sort((x, y) => order[x.level] - order[y.level] || (y.gain ?? 0) - (x.gain ?? 0));
}

/** distribui pontos livres onde a nota mais sobe (blocos), sem mexer nos travados */
function allocateFree(b: BuildState, free: number, locked: Set<StatKey>, scoreOf: (x: BuildState) => number): BuildState {
  let x = clone(b);
  x.stats = { ...statBudget(b).stats };
  const chunk = Math.max(5, Math.ceil(free / 40));
  for (let guard = 0; guard < 120; guard++) {
    const left = statBudget(x).free;
    if (left <= 0) break;
    let best: BuildState | null = null, bestS = -Infinity;
    for (const k of STAT_KEYS) {
      if (locked.has(k)) continue;
      const st = statSteps(x.stats![k], left, chunk).steps;
      if (!st) continue;
      const y = { ...x, stats: { ...x.stats!, [k]: x.stats![k] + st } };
      const s = scoreOf(y);
      if (s > bestS) { bestS = s; best = y; }
    }
    if (!best) break;
    x = best;
  }
  return x;
}

/** sobe níveis das habilidades aprendidas enquanto couber e melhorar */
function spendSkillPoints(b: BuildState, budget: number, tmap: Map<string, { maxLv: number; requires: [string, number][] }>, scoreOf: (x: BuildState) => number): BuildState {
  let x = clone(b);
  let xs = scoreOf(x);
  const cost = (lv: Record<string, number>) => Object.entries(lv).reduce((t, [id, l]) => t + skillTotalCost(id, l), 0);
  for (let g = 0; g < 60; g++) {
    const free = budget - cost(x.skillLv);
    if (free <= 0) break;
    let best: BuildState | null = null, bestS = xs + 1e-9;
    for (const [id, lv] of Object.entries(x.skillLv)) {
      const node = tmap.get(id);
      if (!node || !lv || lv >= node.maxLv) continue;
      if (skillTotalCost(id, lv + 1) - skillTotalCost(id, lv) > free) continue;
      const y = clone(x);
      y.skillLv[id] = lv + 1;
      const s = scoreOf(y);
      if (s > bestS) { bestS = s; best = y; }
    }
    if (!best) break;
    x = best;
    xs = bestS;
  }
  return x;
}


// ---------------------------------------------------------------------------
// Desperdício por teto (valores brutos do motor: CombatSheet.raw)
// ---------------------------------------------------------------------------
type RawSheet = NonNullable<ReturnType<typeof combatSheet>['raw']>;
const pp = (x: number) => `${(x * 100).toFixed(1).replace('.', ',')} p.p.`;
const pc = (x: number) => `${(x * 100).toFixed(1).replace('.', ',')}%`;
const rawOf = (x: BuildState): RawSheet => evaluateRaw(x);
function evaluateRaw(x: BuildState): RawSheet {
  const h = toHero(x);
  return combatSheet(h, [...partyBuffs([h], h), ...foodBuffs(x.com)]).raw!;
}

export interface CapStat { key: string; label: string; get: (r: RawSheet) => number; cap: (r: RawSheet) => number }
export const CAP_STATS: CapStat[] = [
  { key: 'cdr', label: 'Redução de recarga', get: (r) => r.cdr, cap: (r) => r.cdrCap },
  { key: 'dmgRed', label: 'Redução de dano', get: (r) => r.dmgRed, cap: (r) => r.dmgRedCap },
  { key: 'crit', label: 'Chance de crítico', get: (r) => r.crit, cap: (r) => r.critCap },
];

/** Fontes da build que podem ser tiradas uma a uma para medir a contribuição bruta. */
function sources(b: BuildState): { label: string; without: BuildState }[] {
  const out: { label: string; without: BuildState }[] = [];
  for (const [slot, p] of Object.entries(b.eq) as [EquipSlot, NonNullable<BuildState['eq'][EquipSlot]>][]) {
    if (!p) continue;
    out.push({ label: `Peça ${itemName(p.aegis)} (${SLOT_PT[slot]})`, without: { ...b, eq: { ...b.eq, [slot]: undefined } } });
    p.cards.forEach((c, i) => out.push({ label: `Carta ${itemName(c)} (${SLOT_PT[slot]})`, without: { ...b, eq: { ...b.eq, [slot]: { ...p, cards: p.cards.filter((_, k) => k !== i) } } } }));
    (p.gemas ?? []).forEach((_, i) => out.push({ label: `Gema ${i + 1} (${SLOT_PT[slot]})`, without: { ...b, eq: { ...b.eq, [slot]: { ...p, gemas: (p.gemas ?? []).filter((__, k) => k !== i) } } } }));
  }
  const h = toHero(b);
  for (const k of ['support', 'passive'] as LoadoutKind[]) {
    const list = equipped(h, k);
    const key = k === 'support' ? 'supports' : 'passives';
    for (const id of list) out.push({ label: `${k === 'support' ? 'Support' : 'Passiva'} ${name(id)}`, without: { ...b, lo: { ...b.lo, [key]: list.filter((x) => x !== id) } } });
  }
  return out;
}

/** "(60% do jogo + 3 p.p. das gemas)" quando as gemas sobem o teto */
function capNote(key: string, raw: RawSheet): string {
  const extra = key === 'cdr' ? raw.gemCaps.cdr : key === 'crit' ? raw.gemCaps.crit : 0;
  if (!extra) return '';
  const base = key === 'cdr' ? raw.baseCaps.cdr : raw.baseCaps.crit;
  return ` (${pc(base)} do jogo + ${pp(extra)} das gemas)`;
}

export function capWaste(b: BuildState): Diag[] {
  const out: Diag[] = [];
  const raw = rawOf(b);
  const src = sources(b);
  let rawsWithout: RawSheet[] | null = null;
  const withoutAll = () => (rawsWithout ??= src.map((x) => rawOf(x.without)));
  for (const st of CAP_STATS) {
    const v = st.get(raw), cap = st.cap(raw);
    if (v <= cap + 0.0005) continue;
    const lines: string[] = [];
    let fully = 0;
    withoutAll().forEach((r, i) => {
      const contrib = v - st.get(r);
      if (contrib <= 0.0005) return;
      const wasted = Math.min(contrib, v - cap);
      const total = st.get(r) >= cap - 1e-9;
      if (total) fully++;
      lines.push(`${src[i].label}: +${pp(contrib)}, ${total ? 'totalmente desperdiçado (sem ela ainda fica no teto)' : `${pp(wasted)} desperdiçado`}`);
    });
    out.push({
      level: 'oportunidade', title: `${st.label} acima do teto`,
      what: `Bruto ${pc(v)} · teto ${pc(cap)}${capNote(st.key, raw)} · usado ${pc(cap)} · excesso ${pp(v - cap)}.${lines.length ? ' Fontes: ' + lines.join('; ') + '.' : ''}`,
      why: `O que passa do teto não conta no combate. Isso não quer dizer trocar a peça: ela pode dar outros bônus importantes. Só vale trocar se uma alternativa simulada render mais (aparece em "alternativa melhor", quando houver).${fully ? ` ${fully} fonte(s) estão inteiramente acima do teto.` : ''}`,
      impact: `excesso de ${pp(v - cap)}`,
    });
  }
  // penetração por Core (teto de combate do jogo: 70%)
  for (const p of raw.pierce) if (p.raw > p.cap + 0.0005)
    out.push({
      level: 'oportunidade', title: `Penetração de ${p.magic ? 'MDEF' : 'DEF'} acima do teto: ${name(p.skill)}`,
      what: `Bruta ${pc(p.raw)} · teto ${pc(p.cap)} · excesso ${pp(p.raw - p.cap)}.`,
      why: 'Penetração acima do teto não reduz mais a defesa do alvo.', impact: `excesso de ${pp(p.raw - p.cap)}`,
    });
  return out;
}
