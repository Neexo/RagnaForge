// Comparação entre duas extrações dos dados (pasta antiga × pasta candidata), registro a registro.
//
// - Ordem e formatação não contam: registros são casados pela chave (aegis, skill_id, id...) e os objetos são
//   comparados campo a campo. Uma extração só com outra ordem dá zero mudanças.
// - O _meta (data da extração, nome do bundle) é ignorado.
// - "Propriedade desconhecida": um caminho de campo (ex.: fx.novoBonus, effects[].per_lv) que não existe em
//   NENHUM registro da versão anterior da mesma coleção; ou um valor novo num campo de vocabulário pequeno
//   (ex.: effects[].stat, scaling_stat, dmg_type, trigger) que o motor nunca viu.
// O resultado alimenta a classificação (classify.mjs) e o relatório.
import fs from 'node:fs';
import path from 'node:path';

export const DATA_FILES = ['items', 'skills', 'classes', 'game', 'ascension', 'foods', 'companions', 'targets', 'sprites', 'autocast', 'gems', 'endgame'];

/**
 * Coleções comparadas registro a registro. `key`: 'obj' (chave do objeto) ou o campo que identifica o
 * registro num array. `area`: categoria do relatório e do histórico.
 */
export const COLLECTIONS = [
  { file: 'items', path: 'equip', key: 'obj', area: 'equipamentos', nome: (r, k) => r.name ?? k },
  { file: 'items', path: 'cards', key: 'obj', area: 'cartas', nome: (r, k) => r.name ?? k },
  { file: 'skills', path: 'skills', key: 'skill_id', area: 'habilidades', nome: (r, k) => r.name ?? k },
  { file: 'gems', path: 'itens', key: 'obj', area: 'gemas', nome: (r, k) => r.nome ?? k },
  { file: 'gems', path: 'status', key: 's', area: 'status de gema', nome: (r, k) => r.nome ?? k },
  { file: 'foods', path: 'foods', key: 'obj', area: 'consumíveis', nome: (r, k) => r.name ?? r.nome ?? k },
  { file: 'targets', path: 'targets', key: 'id', area: 'monstros e alvos', nome: (r, k) => r.nome ?? k },
  { file: 'endgame', path: 'chefesMundiais', key: 'id', area: 'chefes mundiais', nome: (r, k) => r.nome ?? k },
  { file: 'endgame', path: 'chefesGuilda', key: 'id', area: 'chefes de guilda', nome: (r, k) => r.nome ?? k },
  { file: 'game', path: 'mobSkills', key: 'obj', area: 'habilidades de monstros', nome: (_r, k) => k },
  { file: 'ascension', path: 'nodes', key: 'id', area: 'ascensão', nome: (r, k) => r.name ?? k },
  { file: 'autocast', path: 'skills', key: 'obj', area: 'autoconjurações', nome: (r, k) => r.nome ?? r.name ?? k },
  { file: 'classes', path: 'baseStats', key: 'obj', area: 'classes', nome: (_r, k) => k },
  { file: 'classes', path: 'hpTables', key: 'obj', area: 'classes', nome: (_r, k) => `HP de ${k}` },
  { file: 'companions', path: 'homunculi', key: 'id', area: 'companheiros', nome: (r, k) => r.nome ?? k },
  { file: 'companions', path: 'turrets', key: 'tipo', area: 'companheiros', nome: (r, k) => r.nome ?? k },
  { file: 'companions', path: 'elementals', key: 'el', area: 'companheiros', nome: (r, k) => r.nome ?? k },
  // pets (mascotes que o herói carrega; não são os companheiros de classe)
  { file: 'companions', path: 'pets', key: 'obj', area: 'pets', nome: (r, k) => r.name ?? k },
];

/**
 * Tabelas de REGRAS: qualquer mudança aqui pode mudar fórmula, teto ou interpretação. Vão para revisão manual.
 * (Valores de tabela que o motor lê, como multiplicadores de habilidade e atributos de item, NÃO estão aqui.)
 */
export const RULES = {
  game: ['conjuntos', 'scalars', 'combatCaps', 'statDivisors', 'elementTable', 'elementOrder', 'allElements', 'equipSlots', 'awaken', 'refine', 'archetype', 'rotationPower', 'tierWeight', 'baseCritDmg', 'partyMods', 'gemCaps', 'castToCdr', 'mobAtkMult', 'mobBuffs'],
  classes: ['lines', 'loadoutSlots', 'jobCap', 'baseCap', 'secondJobMinBase', 'rebirthBonusPoints', 'lineSkillClass', 'jobAlias'],
  gems: ['tipos', 'locParaTipo', 'raridades', 'casasPorRaridadeDaPeca', 'somaLinhas', 'familias', 'tetoExtra'],
  endgame: ['arena', 'torre'],
  foods: ['maxFoods'],
  companions: ['roles', 'roleDefault', 'petVitals', 'petVitalsDefault'],
};
/** Tabelas auxiliares conhecidas (mudança segura de valores; estrutura nova = revisão). */
export const AUX = {
  items: ['nonStacking', 'awakenMultOverride', 'mythicRefineFloor', 'itemHealProcs'],
  skills: ['iconFor', 'iconAlias', 'iconList', 'legacyAlias', 'selfAliasIds', 'autocastSkills', 'autocastExcluded'],
  classes: ['lineNamesPt'],
  sprites: ['bodies', 'weapons', 'hatViews', 'transAlias', 'weaponType', 'mounts', 'jobAlias', 'hairMax', 'hairDefault', 'hairColors'],
  gems: ['fonte', 'probabilidades'],
};
/**
 * Metadados por arquivo (nomes dos arquivos de origem que mudam a CADA build do jogo): não são dados e não contam
 * como mudança, como o _meta. Sem isso, um build novo sem nenhuma mudança de conteúdo viraria "atualização".
 */
export const META = { gems: ['fonte'] };
/** campos de texto livre (nome/descrição): mudança é só de texto */
const TEXT_FIELDS = new Set(['name', 'nome', 'desc', 'descricao', 'apelido', 'nomeCatalogo', 'icon']);
/** limite de valores distintos para tratar um campo de texto como vocabulário (enum) */
const ENUM_MAX = 80;

export function readDataDir(dir) {
  const out = {};
  for (const f of DATA_FILES) {
    const file = path.join(dir, `${f}.json`);
    out[f] = JSON.parse(fs.readFileSync(file, 'utf8'));
  }
  return out;
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
export const get = (o, p) => p.split('.').reduce((x, k) => (x == null ? undefined : x[k]), o);

/** registros de uma coleção como Map chave → registro */
export function records(data, c) {
  const v = get(data[c.file], c.path);
  const m = new Map();
  if (c.key === 'obj') { if (isObj(v)) for (const [k, r] of Object.entries(v)) m.set(k, r); }
  else if (Array.isArray(v)) for (const r of v) if (r && r[c.key] != null) m.set(String(r[c.key]), r);
  return m;
}

/** caminhos "esquemáticos" (índices de array viram []) e vocabulário dos campos de texto */
function schemaOf(recs) {
  const paths = new Map(); // caminho → conjunto de tipos
  const vocab = new Map(); // caminho → Set de valores de texto
  const visit = (v, p) => {
    const t = typeOf(v);
    if (p) { if (!paths.has(p)) paths.set(p, new Set()); paths.get(p).add(t); }
    if (t === 'array') for (const x of v) visit(x, `${p}[]`);
    else if (t === 'object') for (const [k, x] of Object.entries(v)) visit(x, p ? `${p}.${k}` : k);
    else if (t === 'string' && p && !TEXT_FIELDS.has(p.split('.').pop().replace('[]', ''))) {
      if (!vocab.has(p)) vocab.set(p, new Set());
      vocab.get(p).add(v);
    }
  };
  for (const r of recs) visit(r, '');
  return { paths, vocab };
}

/** diferenças folha a folha entre dois valores: [{ campo, antes, depois }] */
export function leafDiff(a, b, p = '', out = []) {
  if (a === b) return out;
  const ta = typeOf(a), tb = typeOf(b);
  if (ta === 'object' && tb === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) leafDiff(a[k], b[k], p ? `${p}.${k}` : k, out);
    return out;
  }
  if (ta === 'array' && tb === 'array') {
    // arrays de primitivos curtos (custos por nível, faixas): compara como valor inteiro
    const prim = (x) => x.every((y) => y === null || typeof y !== 'object');
    if (prim(a) && prim(b)) { if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ campo: p, antes: a, depois: b }); return out; }
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) leafDiff(a[i], b[i], `${p}[${i}]`, out);
    return out;
  }
  if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ campo: p, antes: a, depois: b });
  return out;
}
const schemaPath = (campo) => campo.replace(/\[\d+\]/g, '[]');
const isNum = (v) => typeof v === 'number' || v === undefined || v === null;

/** Compara a pasta antiga com a candidata. */
export function compareData(oldD, newD) {
  const colecoes = [];
  const desconhecidas = [];
  const estrutura = [];
  // vocabulário compartilhado: um valor que já existe no mesmo campo de OUTRA coleção é conhecido
  // (ex.: uma carta nova que autoconjura uma habilidade que equipamentos já autoconjuravam)
  const global = new Map();
  for (const c of COLLECTIONS) for (const [p, set] of schemaOf(records(oldD, c).values()).vocab) {
    if (!global.has(p)) global.set(p, new Set());
    for (const v of set) global.get(p).add(v);
  }
  const knownIds = new Set([...(oldD.skills?.skills ?? []).map((x) => x.skill_id), ...Object.keys(oldD.autocast?.skills ?? {})]);
  for (const c of COLLECTIONS) {
    const A = records(oldD, c), B = records(newD, c);
    const sch = schemaOf(A.values());
    const vocabOk = (p) => sch.vocab.has(p) && sch.vocab.get(p).size <= ENUM_MAX;
    const knownValue = (p, v) => sch.vocab.get(p).has(v) || global.get(p)?.has(v) || (/skill/.test(p) && knownIds.has(v));
    const res = { ...c, nome: undefined, adicionados: [], removidos: [], modificados: [] };
    const nome = (r, k) => c.nome(r, k);
    const checkUnknown = (k, r, campos) => {
      const found = [];
      const visit = (v, p) => {
        const t = typeOf(v);
        if (p && !sch.paths.has(p)) { found.push({ campo: p, motivo: 'campo novo' }); return; }
        if (p && sch.paths.has(p) && !sch.paths.get(p).has(t) && t !== 'null' && !sch.paths.get(p).has('null')) found.push({ campo: p, motivo: `tipo ${[...sch.paths.get(p)].join('/')} → ${t}` });
        if (t === 'string' && p && vocabOk(p) && !knownValue(p, v)) found.push({ campo: p, motivo: `valor novo "${v}"` });
        if (t === 'array') for (const x of v) visit(x, `${p}[]`);
        else if (t === 'object') for (const [kk, x] of Object.entries(v)) visit(x, p ? `${p}.${kk}` : kk);
      };
      if (campos) for (const d of campos) visit(d.depois, schemaPath(d.campo));
      else visit(r, '');
      for (const f of found) desconhecidas.push({ area: c.area, id: k, nome: nome(r, k), ...f });
      return found.length;
    };
    for (const [k, r] of B) {
      if (!A.has(k)) { res.adicionados.push({ id: k, nome: nome(r, k), raridade: r.rarity }); checkUnknown(k, r); }
      else {
        const campos = leafDiff(A.get(k), r);
        if (campos.length) {
          const unknown = checkUnknown(k, r, campos.filter((d) => d.depois !== undefined));
          const texto = campos.every((d) => TEXT_FIELDS.has(schemaPath(d.campo).split('.').pop().replace('[]', '')));
          const numerico = campos.every((d) => isNum(d.antes) && isNum(d.depois) || (Array.isArray(d.antes) && Array.isArray(d.depois) && [...d.antes, ...d.depois].every(isNum)));
          res.modificados.push({ id: k, nome: nome(r, k), campos, texto, numerico, desconhecido: unknown > 0, raridade: r.rarity, raridadeAntes: A.get(k).rarity });
        }
      }
    }
    for (const [k, r] of A) if (!B.has(k)) res.removidos.push({ id: k, nome: nome(r, k) });
    colecoes.push(res);
  }
  // regras e tabelas auxiliares (comparação inteira por chave de topo)
  const regras = [];
  const aux = [];
  for (const f of DATA_FILES) {
    const a = oldD[f], b = newD[f];
    const covered = new Set(COLLECTIONS.filter((c) => c.file === f).map((c) => c.path.split('.')[0]));
    const keys = new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})].filter((k) => k !== '_meta' && !(META[f] ?? []).includes(k) && !covered.has(k)));
    for (const k of keys) {
      const campos = leafDiff(a?.[k], b?.[k], `${f}.${k}`);
      if (!campos.length) continue;
      const known = (RULES[f] ?? []).includes(k) ? 'regra' : (AUX[f] ?? []).includes(k) ? 'aux' : null;
      if (!known || !(k in (a ?? {})) || !(k in (b ?? {}))) estrutura.push({ arquivo: f, chave: k, motivo: !(k in (a ?? {})) ? 'tabela nova' : !(k in (b ?? {})) ? 'tabela removida' : 'tabela não reconhecida' });
      (known === 'aux' ? aux : regras).push({ arquivo: f, chave: k, campos: campos.slice(0, 40), total: campos.length });
    }
  }
  // mudança em massa (muitos registros de uma coleção ao mesmo tempo): pode ser leitura da tabela errada
  const massa = colecoes.filter((c) => { const n = records(oldD, c).size; return n >= 50 && c.modificados.filter((m) => !m.texto).length > n * 0.3; }).map((c) => c.area);
  const total = (sel) => colecoes.reduce((s, c) => s + c[sel].length, 0);
  const mudou = total('adicionados') + total('removidos') + total('modificados') + regras.length + aux.length + estrutura.length > 0;
  return { mudou, colecoes, regras, aux, estrutura, desconhecidas, massa, totais: { adicionados: total('adicionados'), removidos: total('removidos'), modificados: total('modificados') } };
}

/** nomes legíveis das tabelas de regras (resumo da janela Sobre) */
export const RULE_LABELS = {
  'gems.somaLinhas': 'teto da soma por status das gemas', 'gems.familias': 'teto por família das gemas', 'gems.tetoExtra': 'aumento de teto das gemas',
  'gems.raridades': 'raridades e linhas das gemas', 'gems.casasPorRaridadeDaPeca': 'casas de gema por raridade', 'game.scalars': 'constantes de fórmula',
  'game.combatCaps': 'tetos de combate', 'game.archetype': 'arquétipos', 'game.awaken': 'despertar', 'game.refine': 'refino', 'game.conjuntos': 'conjuntos fixos do cálculo',
  'classes.lines': 'classes e evoluções', 'classes.loadoutSlots': 'slots de habilidade', 'endgame.arena': 'arena dos chefes', 'endgame.torre': 'Torre',
};
/** Resumo curto em português (uma linha por categoria com mudança). */
export function summarize(cmp) {
  const out = [];
  const byArea = new Map();
  for (const c of cmp.colecoes) {
    const a = byArea.get(c.area) ?? { add: 0, mod: 0, rem: 0 };
    a.add += c.adicionados.length; a.mod += c.modificados.filter((m) => !m.texto).length; a.rem += c.removidos.length;
    a.txt = (a.txt ?? 0) + c.modificados.filter((m) => m.texto).length;
    byArea.set(c.area, a);
  }
  for (const [area, a] of byArea) {
    const p = [];
    if (a.add) p.push(`${a.add} adicionado(s)`);
    if (a.mod) p.push(`${a.mod} rebalanceado(s)/modificado(s)`);
    if (a.rem) p.push(`${a.rem} removido(s)`);
    if (a.txt) p.push(`${a.txt} só com texto alterado`);
    if (p.length) out.push(`${area}: ${p.join(', ')}`);
  }
  if (cmp.regras.length) out.push(`regras do jogo alteradas: ${cmp.regras.map((r) => RULE_LABELS[`${r.arquivo}.${r.chave}`] ?? `${r.arquivo}.${r.chave}`).join(', ')}`);
  // tabelas auxiliares (nomes de arquivo de origem, ícones, sprites) ficam só no relatório técnico
  const aux = cmp.aux.filter((r) => r.chave !== 'fonte');
  if (aux.length) out.push(`tabelas auxiliares: ${aux.map((r) => `${r.arquivo}.${r.chave}`).join(', ')}`);
  if (cmp.desconhecidas.length) out.push(`${cmp.desconhecidas.length} propriedade(s) ou valor(es) desconhecido(s)`);
  if (cmp.estrutura.length) out.push(`${cmp.estrutura.length} mudança(s) estrutural(is)`);
  return out;
}
