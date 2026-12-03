// Validação de integridade de uma pasta de dados candidata, antes de ela substituir public/data.
// Erros = falha (categoria C): a base candidata não é usada. Avisos entram no relatório.
// Complementa a verificação no motor (engine-check.ts), que carrega a base e calcula builds de verdade.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_FILES, COLLECTIONS, records } from './compare-data.mjs';

const RARITIES = new Set(['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic']);
const SKILL_SLOTS = new Set(['CORE', 'ENGINE', 'SPICE']);
/** queda máxima aceita no número de registros de uma coleção em relação à versão anterior */
export const MAX_DROP = 0.1;
/** mínimos absolutos (uma extração parcial nunca passa daqui) */
export const MIN_COUNTS = { equipamentos: 500, cartas: 50, habilidades: 200, gemas: 10, 'status de gema': 20, 'monstros e alvos': 10 };

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** percorre todos os números de um valor (NaN/Infinity viram null no JSON; strings numéricas não contam) */
function badNumbers(v, p, out) {
  if (typeof v === 'number' && !Number.isFinite(v)) out.push(p);
  else if (Array.isArray(v)) v.forEach((x, i) => badNumbers(x, `${p}[${i}]`, out));
  else if (isObj(v)) for (const [k, x] of Object.entries(v)) badNumbers(x, `${p}.${k}`, out);
}

/**
 * Valida a pasta `dir`. `prev` (opcional) = dados válidos anteriores, para a checagem de quantidade.
 * `assetsDir` = public/assets (referências de imagem). Devolve { erros, avisos, contagens }.
 */
export function validateDataDir(dir, { prev = null, assetsDir = null } = {}) {
  const erros = [];
  const avisos = [];
  const data = {};
  for (const f of DATA_FILES) {
    const file = path.join(dir, `${f}.json`);
    if (!fs.existsSync(file)) { erros.push(`${f}.json ausente`); continue; }
    const raw = fs.readFileSync(file, 'utf8');
    if (raw.length < 20) { erros.push(`${f}.json vazio ou incompleto (${raw.length} bytes)`); continue; }
    try { data[f] = JSON.parse(raw); } catch (e) { erros.push(`${f}.json não é JSON válido: ${e.message}`); continue; }
    if (!isObj(data[f])) erros.push(`${f}.json não é um objeto`);
  }
  if (erros.length) return { erros, avisos, contagens: {} };

  // quantidades
  const contagens = {};
  for (const c of COLLECTIONS) {
    const n = records(data, c).size;
    contagens[c.area] = (contagens[c.area] ?? 0) + n;
  }
  for (const [area, min] of Object.entries(MIN_COUNTS)) if ((contagens[area] ?? 0) < min) erros.push(`${area}: só ${contagens[area] ?? 0} registro(s) (mínimo ${min}); extração incompleta`);
  if (prev) {
    const before = {};
    for (const c of COLLECTIONS) before[c.area] = (before[c.area] ?? 0) + records(prev, c).size;
    for (const [area, n0] of Object.entries(before)) {
      const n1 = contagens[area] ?? 0;
      if (n0 > 0 && n1 === 0) erros.push(`${area}: ${n0} → 0 registros`);
      else if (n0 >= 10 && n1 < n0 * (1 - MAX_DROP)) erros.push(`${area}: queda inesperada de ${n0} para ${n1} registros (mais de ${MAX_DROP * 100}%)`);
    }
  }

  // números inválidos em qualquer arquivo
  for (const f of DATA_FILES) {
    const bad = [];
    badNumbers(data[f], f, bad);
    if (bad.length) erros.push(`${f}.json: ${bad.length} número(s) inválido(s) (${bad.slice(0, 3).join(', ')})`);
  }

  // identificadores únicos nos arrays com chave
  for (const c of COLLECTIONS) {
    if (c.key === 'obj') continue;
    const arr = c.path.split('.').reduce((x, k) => x?.[k], data[c.file]);
    if (!Array.isArray(arr)) { erros.push(`${c.file}.${c.path} não é uma lista`); continue; }
    const seen = new Set();
    for (const r of arr) {
      const k = r?.[c.key];
      if (k == null) { erros.push(`${c.file}.${c.path}: registro sem ${c.key}`); continue; }
      if (seen.has(k)) erros.push(`${c.file}.${c.path}: ${c.key} repetido "${k}"`);
      seen.add(k);
    }
  }

  const slots = new Set(data.game.equipSlots ?? []);
  if (!slots.size) erros.push('game.equipSlots vazio');
  // equipamentos
  for (const [a, it] of Object.entries(data.items.equip ?? {})) {
    const p = `equipamento ${a}`;
    if (typeof it.name !== 'string' || !it.name) erros.push(`${p}: sem nome`);
    if (!RARITIES.has(it.rarity)) erros.push(`${p}: raridade "${it.rarity}" desconhecida`);
    if (!Array.isArray(it.builderSlots)) erros.push(`${p}: builderSlots ausente`);
    else for (const s of it.builderSlots) if (!slots.has(s)) erros.push(`${p}: slot "${s}" não existe`);
    if (!finite(it.reqLv) || it.reqLv < 0) erros.push(`${p}: nível exigido inválido`);
    if (!Number.isInteger(it.slots) || it.slots < 0 || it.slots > 4) erros.push(`${p}: encaixes inválidos (${it.slots})`);
    if (it.jobs != null && !Array.isArray(it.jobs)) erros.push(`${p}: restrição de classes inválida`);
    if (it.refine != null && (!Array.isArray(it.refine) || it.refine.length > 21)) erros.push(`${p}: trilha de refino inválida`);
    for (const [k, v] of Object.entries(it.fx ?? {})) if (!finite(v) && !isObj(v) && !Array.isArray(v)) erros.push(`${p}: fx.${k} não numérico`);
  }
  for (const [a, c] of Object.entries(data.items.cards ?? {})) {
    if (typeof c.name !== 'string' || !c.name) erros.push(`carta ${a}: sem nome`);
    if (!RARITIES.has(c.rarity)) erros.push(`carta ${a}: raridade "${c.rarity}" desconhecida`);
  }
  // habilidades
  const skills = data.skills.skills ?? [];
  const ids = new Set(skills.map((s) => s.skill_id));
  for (const s of skills) {
    const p = `habilidade ${s.skill_id}`;
    if (!SKILL_SLOTS.has(s.slot)) erros.push(`${p}: slot "${s.slot}" desconhecido`);
    if (!Number.isInteger(s.max_lv) || s.max_lv < 1) erros.push(`${p}: nível máximo inválido`);
    if (!Array.isArray(s.cost_per_lv) || s.cost_per_lv.length !== s.max_lv) erros.push(`${p}: custo por nível não bate com o nível máximo`);
    for (const k of ['base_mod_pct', 'per_level_pct', 'cooldown_s', 'sp_cost', 'hits', 'duration_s']) if (k in s && !finite(s[k])) erros.push(`${p}: ${k} inválido`);
    for (const [r] of s.requires ?? []) if (!ids.has(r)) erros.push(`${p}: pré-requisito ${r} não existe`);
  }
  for (const [k, id] of Object.entries(data.skills.iconFor ?? {})) if (!ids.has(k)) avisos.push(`ícone de habilidade para ${k}, que não está na lista`) ;
  // classes
  for (const [line, st] of Object.entries(data.classes.baseStats ?? {})) {
    for (const k of ['str', 'agi', 'vit', 'int', 'dex', 'luk']) if (!finite(st[k])) erros.push(`classe ${line}: atributo base ${k} inválido`);
  }
  for (const line of Object.keys(data.classes.lines ?? {})) {
    if (!data.classes.baseStats?.[line]) erros.push(`classe ${line}: sem atributos base`);
    if (!data.classes.lineSkillClass?.[line]) erros.push(`classe ${line}: sem árvore de habilidades`);
  }
  // gemas
  const tipos = new Set((data.gems.tipos ?? []).map((t) => t.id));
  const gemRar = new Set((data.gems.raridades ?? []).map((r) => r.id));
  for (const [a, g] of Object.entries(data.gems.itens ?? {})) {
    if (!tipos.has(g.tipo)) erros.push(`gema ${a}: tipo "${g.tipo}" não existe`);
    if (!gemRar.has(g.raridade)) erros.push(`gema ${a}: raridade "${g.raridade}" não existe`);
  }
  for (const st of data.gems.status ?? []) {
    for (const [r, f] of Object.entries(st.faixa ?? {})) {
      if (!gemRar.has(r)) erros.push(`status de gema ${st.s}: raridade ${r} não existe`);
      if (!Array.isArray(f) || f.length !== 2 || !finite(f[0]) || !finite(f[1]) || f[0] > f[1]) erros.push(`status de gema ${st.s}: faixa ${r} inválida`);
    }
    for (const t of st.tipos ?? []) if (!tipos.has(t)) erros.push(`status de gema ${st.s}: tipo ${t} não existe`);
  }
  // alvos
  for (const t of data.targets.targets ?? []) {
    if (!t.mob || !finite(t.mob.hp) || t.mob.hp <= 0) erros.push(`alvo ${t.id}: HP inválido`);
  }
  // referências de imagem já publicadas (chefes, gemas)
  if (assetsDir) {
    for (const b of [...(data.endgame.chefesMundiais ?? []), ...(data.endgame.chefesGuilda ?? [])])
      if (b.retrato && !fs.existsSync(path.join(assetsDir, 'bosses', b.retrato.arquivo))) erros.push(`retrato de ${b.nome} (${b.retrato.arquivo}) não existe`);
  }
  return { erros, avisos, contagens };
}
