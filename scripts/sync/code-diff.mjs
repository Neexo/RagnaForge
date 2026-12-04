// Diff SEMÂNTICO do código de cálculo do jogo entre dois bundles gamedata-*.js (para as notas de atualização).
//
// Os nomes de variáveis e funções são minificados (mudam a cada build), mas os nomes de PROPRIEDADES (maxHpPct,
// rangeLinha, element, dmgRed...) e os marcadores globais (globalThis.__GEMA_SOMA_LINHAS__) são estáveis: são
// eles que dizem o que mudou de verdade. Passos (nada é executado; tudo por AST):
//  1. funções mais externas de cada bundle, com assinatura sem identificadores (igual à impressão digital);
//  2. as que só existem de um lado são pareadas por semelhança (tokens normalizados);
//  3. em cada par, diff por INSTRUÇÃO (identificadores mascarados): só as instruções realmente diferentes contam;
//  4. das instruções novas/removidas saem as propriedades que passaram a ser usadas / deixaram de ser usadas e,
//     comparando com o bundle inteiro, quais são campos NOVOS; das funções sem par saem regras novas/removidas;
//  5. cada função recebe um domínio pelas propriedades que usa (ficha, combate, Core, pet, gemas, alcance);
//     código de interface (sprites, trajes, eventos) fica de fora.
import crypto from 'node:crypto';
import * as acorn from 'acorn';

const FN = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const SKIP = new Set(['start', 'end', 'loc', 'range', 'raw', 'name', 'type']);
/** nomes de métodos/propriedades da linguagem: não são campos do jogo */
const BUILTIN = new Set('length push map filter some every find findIndex includes has get set add delete forEach reduce slice splice concat join split keys values entries test replace startsWith endsWith toLowerCase toUpperCase trim floor ceil round min max abs pow sqrt log exp isFinite isNaN prototype call apply bind hasOwnProperty toString toFixed indexOf sort reverse fill from of assign freeze then catch size flat flatMap at charAt padStart parse stringify random'.split(' '));
/** campos auxiliares (identificadores, não grandezas) */
const AUX = new Set(['id', 'aegis', 'skill_id', 'name', 'nome', 'key', 'kind', 'type', 'lv']);

/** domínio da função pelas propriedades que ela usa (ordem = prioridade) */
export const DOMAINS = [
  ['combate', ['autocast_pct', 'sp_supply', 'finisher_dps', 'crit_dmg']],
  ['core', ['coreLv', 'coreNodeId', 'consumes_charges']],
  ['ficha', ['maxHp', 'maxSp', 'softDef', 'softMdef', 'hpLegado']],
  ['pet', ['regenHpS', 'mvpSpawn']],
  ['gemas', ['gemas', 'motor']],
  ['alcance', ['alcance']],
];
const INTERFACE = ['sprite', 'robe', 'hats', 'outfit', 'costume', 'recolor', 'animUntil', 'cena', 'enfeite', 'spr', 'clothColor', 'hairColor'];

function ser(node, out) {
  if (node == null) { out.push('~'); return; }
  if (Array.isArray(node)) { out.push('['); for (const n of node) ser(n, out); out.push(']'); return; }
  if (typeof node !== 'object') { out.push(String(node)); return; }
  out.push(node.type);
  if (node.type === 'Identifier' || node.type === 'PrivateIdentifier') { out.push('_'); return; }
  if (node.type === 'Literal') { out.push(typeof node.value === 'string' && node.value.length > 40 ? '#' : JSON.stringify(node.value ?? null)); return; }
  if (node.type === 'TemplateElement') { out.push(JSON.stringify(node.value.cooked ?? '').slice(0, 40)); return; }
  for (const k of Object.keys(node)) {
    if (SKIP.has(k)) continue;
    const v = node[k];
    if (v && typeof v === 'object') { out.push(k); ser(v, out); } else if (typeof v === 'boolean' || typeof v === 'string') out.push(`${k}=${v}`);
  }
}
const hash = (n) => { const o = []; ser(n, o); return crypto.createHash('sha1').update(o.join(' ')).digest('hex').slice(0, 12); };

/** propriedades (membro não computado e chaves de objeto) e marcadores globalThis.* usados num nó */
function propsOf(node) {
  const props = new Set(), markers = new Set();
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { for (const x of n) walk(x); return; }
    if (n.type === 'MemberExpression' && !n.computed && n.property.type === 'Identifier') {
      if (n.object.type === 'Identifier' && n.object.name === 'globalThis') markers.add(n.property.name);
      else props.add(n.property.name);
    }
    if (n.type === 'Property' && !n.computed) {
      if (n.key.type === 'Identifier') props.add(n.key.name);
      else if (n.key.type === 'Literal' && typeof n.key.value === 'string') props.add(n.key.value);
    }
    for (const k of Object.keys(n)) if (!SKIP.has(k) && n[k] && typeof n[k] === 'object') walk(n[k]);
  };
  walk(node);
  for (const b of BUILTIN) props.delete(b);
  return { props, markers };
}

/** unidades de instrução de uma função (declaradores, instruções; entra em blocos, for e if sem else) */
function units(fn) {
  const out = [];
  const body = fn.body?.type === 'BlockStatement' ? fn.body.body : [fn.body];
  const walk = (stmts) => { for (const s of stmts) {
    if (!s) continue;
    if (s.type === 'VariableDeclaration') for (const d of s.declarations) out.push({ h: hash(d), ...propsOf(d) });
    else if (s.type === 'BlockStatement') walk(s.body);
    else if (/^For/.test(s.type) && s.body?.type === 'BlockStatement') { const head = { ...s, body: null }; out.push({ h: hash(head), ...propsOf(head) }); walk(s.body.body); }
    else if (s.type === 'IfStatement' && s.consequent.type === 'BlockStatement' && !s.alternate) { out.push({ h: hash(s.test), ...propsOf(s.test) }); walk(s.consequent.body); }
    else out.push({ h: hash(s), ...propsOf(s) });
  } };
  walk(body);
  return out;
}

function topFunctions(src) {
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module' });
  const list = [];
  const all = propsOf(ast);
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { for (const x of n) walk(x); return; }
    if (FN.has(n.type)) {
      const o = []; ser(n, o);
      list.push({ node: n, h: crypto.createHash('sha1').update(o.join(' ')).digest('hex').slice(0, 12), toks: o, ...propsOf(n) });
      return;
    }
    for (const k of Object.keys(n)) if (!SKIP.has(k) && n[k] && typeof n[k] === 'object') walk(n[k]);
  };
  walk(ast);
  return { list, allProps: all.props };
}

export function domainOf(props) {
  for (const [d, keys] of DOMAINS) if (keys.some((k) => props.has(k))) return d;
  if (INTERFACE.some((k) => props.has(k))) return 'interface';
  return null;
}
const jaccard = (x, y) => { const a = new Set(x), b = new Set(y); let i = 0; for (const t of a) if (b.has(t)) i++; return i / (a.size + b.size - i || 1); };

function lcsOps(a, b) {
  const n = a.length, m = b.length, dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i].h === b[j].h ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const added = [], removed = []; let i = 0, j = 0;
  while (i < n && j < m) { if (a[i].h === b[j].h) { i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) removed.push(a[i++]); else added.push(b[j++]); }
  while (i < n) removed.push(a[i++]); while (j < m) added.push(b[j++]);
  return { added, removed };
}

/**
 * Compara dois bundles. Devolve { funcoes: { iguais, alteradas, novas, removidas, ignoradas }, mudancas: [...] } com
 * mudancas = [{ dominio, tipo, campo }] e tipo ∈ campo-novo | passa-a-usar | deixa-de-usar | campo-removido |
 * regra-nova | regra-removida.
 */
export function codeDiff(oldSrc, newSrc) {
  const A = topFunctions(oldSrc), B = topFunctions(newSrc);
  const count = new Map();
  for (const f of A.list) count.set(f.h, (count.get(f.h) ?? 0) + 1);
  const onlyB = [];
  for (const f of B.list) { const c = count.get(f.h) ?? 0; if (c > 0) count.set(f.h, c - 1); else onlyB.push(f); }
  const countB = new Map();
  for (const f of B.list) countB.set(f.h, (countB.get(f.h) ?? 0) + 1);
  const onlyA = [];
  for (const f of A.list) { const c = countB.get(f.h) ?? 0; if (c > 0) countB.set(f.h, c - 1); else onlyA.push(f); }
  // pareamento: fração de INSTRUÇÕES idênticas (identificadores mascarados); funções curtas (menos de 3
  // instruções) por semelhança alta de tokens. Os pares mais fortes primeiro.
  for (const f of [...onlyA, ...onlyB]) f.units = units(f.node);
  const sim = (g, f) => {
    if (g.units.length >= 3 && f.units.length >= 3) { const { added, removed } = lcsOps(g.units, f.units); const same = (g.units.length + f.units.length - added.length - removed.length) / 2; return { s: (2 * same) / (g.units.length + f.units.length), min: 0.4 }; }
    return { s: jaccard(f.toks, g.toks), min: 0.8 };
  };
  const cands = [];
  for (const f of onlyB) for (const g of onlyA) { const r = sim(g, f); if (r.s >= r.min) cands.push({ g, f, s: r.s }); }
  cands.sort((x, y) => y.s - x.s);
  const used = new Set(), usedB = new Set(), pairs = [];
  for (const c of cands) if (!used.has(c.g) && !usedB.has(c.f)) { used.add(c.g); usedB.add(c.f); pairs.push([c.g, c.f]); }
  const novas = onlyB.filter((f) => !usedB.has(f));
  const removidas = onlyA.filter((g) => !used.has(g));
  const mudancas = [];
  const coUnits = []; // propriedades das instruções novas (para atribuir campos que entram juntos)
  let ignoradas = 0;
  const push = (dominio, tipo, campo) => { if (!mudancas.some((x) => x.dominio === dominio && x.tipo === tipo && x.campo === campo)) mudancas.push({ dominio, tipo, campo }); };
  for (const [a, b] of pairs) {
    const dominio = domainOf(b.props) ?? domainOf(a.props);
    if (!dominio || dominio === 'interface') { ignoradas++; continue; }
    const { added, removed } = lcsOps(a.units, b.units);
    const pa = new Set(added.flatMap((u) => [...u.props])), pr = new Set(removed.flatMap((u) => [...u.props]));
    for (const u of added) coUnits.push({ dominio, props: u.props });
    for (const p of pa) if (!pr.has(p) && !AUX.has(p)) push(dominio, A.allProps.has(p) ? 'passa-a-usar' : 'campo-novo', p);
    // "deixou de usar" um campo que continua existindo é reorganização, não mudança: só conta o campo que sumiu
    for (const p of pr) if (!pa.has(p) && !AUX.has(p) && !B.allProps.has(p)) push(dominio, 'campo-removido', p);
    for (const m of b.markers) if (!a.markers.has(m)) push(dominio, 'regra-nova', m);
    for (const m of a.markers) if (!b.markers.has(m)) push(dominio, 'regra-removida', m);
  }
  for (const g of removidas) {
    const dominio = domainOf(g.props);
    if (!dominio || dominio === 'interface') { ignoradas++; continue; }
    for (const m of g.markers) if (!B.list.some((f) => f.markers.has(m))) push(dominio, 'regra-removida', m);
  }
  for (const f of novas) {
    const dominio = domainOf(f.props);
    if (!dominio || dominio === 'interface') { ignoradas++; continue; }
    for (const m of f.markers) if (!A.list.some((g) => g.markers.has(m))) push(dominio, 'regra-nova', m);
    for (const p of f.props) if (!A.allProps.has(p) && !AUX.has(p)) push(dominio, 'campo-novo', p);
  }
  // campos novos de pet usados em outros domínios (ficha, combate) são atribuídos ao pet
  const petNovos = new Set(mudancas.filter((x) => x.dominio === 'pet' && (x.tipo === 'campo-novo' || x.tipo === 'passa-a-usar')).map((x) => x.campo));
  for (const x of mudancas) if (x.dominio !== 'pet' && petNovos.has(x.campo) && (x.tipo === 'campo-novo' || x.tipo === 'passa-a-usar')) { x.aplicadoEm = x.dominio; x.dominio = 'pet'; }
  // campos que entram na MESMA instrução que um campo novo de pet fazem parte da aplicação desse bônus
  const viaPet = new Set();
  for (const u of coUnits) if (u.dominio !== 'pet' && [...u.props].some((p) => petNovos.has(p))) for (const p of u.props) if (!petNovos.has(p)) viaPet.add(`${u.dominio}|${p}`);
  for (let i = mudancas.length - 1; i >= 0; i--) { const x = mudancas[i]; if (x.tipo === 'passa-a-usar' && viaPet.has(`${x.dominio}|${x.campo}`)) mudancas.splice(i, 1); }
  const dedup = [];
  for (const x of mudancas) {
    const k = `${x.dominio}|${x.campo}`;
    const prev = dedup.find((y) => `${y.dominio}|${y.campo}` === k);
    if (prev) { if (x.aplicadoEm) prev.aplicadoEm = [...new Set([...(prev.aplicadoEm ? [prev.aplicadoEm].flat() : []), x.aplicadoEm])]; if (x.tipo === 'campo-novo') prev.tipo = 'campo-novo'; }
    else dedup.push({ ...x, ...(x.aplicadoEm ? { aplicadoEm: [x.aplicadoEm] } : {}) });
  }
  return { funcoes: { alteradas: pairs.length, novas: novas.length, removidas: removidas.length, ignoradas }, mudancas: dedup };
}
