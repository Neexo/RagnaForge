// Remapeamento dos nomes minificados entre dois builds do simulador oficial, sem executar nada.
//
// O extrator lê tabelas pelo nome minificado (NAMES/SCALARS em extract-gamedata.mjs). A cada build novo do
// jogo os nomes mudam, mas a ORDEM das declarações no bundle quase não muda. Para cada tabela guardamos o
// CONTEXTO no build conhecido: a assinatura da própria declaração e das vizinhas (antes e depois). No build
// novo, procuramos a posição cujo contexto mais se parece. Assinaturas:
//   - função: estrutura com identificadores trocados por "_" (igual à impressão digital das fórmulas);
//   - objeto: tipo + quantidade aproximada + hash das primeiras chaves (ordenadas);
//   - array: tipo + tamanho aproximado + tipo do primeiro elemento;
//   - literal: tipo + valor (texto curto) ou só o tipo (número, que pode ser rebalanceado);
//   - resto: estrutura com identificadores mascarados.
// Só aceita um resultado ÚNICO e com contexto suficiente; senão a extração para e pede revisão.
import crypto from 'node:crypto';

const h = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 10);
const SKIP = new Set(['start', 'end', 'loc', 'range', 'raw']);
function masked(node, depth = 0, out = [], nums = false) {
  if (!node || typeof node !== 'object' || out.length > 4000) return out;
  if (Array.isArray(node)) { out.push('['); for (const n of node) masked(n, depth + 1, out, nums); out.push(']'); return out; }
  out.push(node.type);
  if (node.type === 'Identifier') { out.push('_'); return out; }
  if (node.type === 'Literal') { out.push(typeof node.value === 'string' && node.value.length <= 30 ? JSON.stringify(node.value) : nums && typeof node.value === 'number' ? String(node.value) : typeof node.value); return out; }
  for (const k of Object.keys(node)) {
    if (SKIP.has(k) || k === 'type' || k === 'name') continue;
    const v = node[k];
    if (v && typeof v === 'object') masked(v, depth + 1, out, nums);
    else if (typeof v === 'boolean' || typeof v === 'string') out.push(`${k}=${v}`);
  }
  return out;
}
const bucket = (n) => (n < 4 ? n : n < 16 ? 'p' : n < 64 ? 'm' : n < 512 ? 'g' : 'G');
const keyName = (p) => (p.type !== 'Property' ? '...' : p.key.type === 'Identifier' ? p.key.name : String(p.key.value));

/** assinatura de uma declaração de topo (VariableDeclarator, FunctionDeclaration ou ClassDeclaration) */
export function signature(d) {
  if (d.type === 'FunctionDeclaration' || d.type === 'ClassDeclaration') return `F:${h(masked(d).join(' '))}`;
  const i = d.init;
  if (!i) return 'U';
  // objetos pequenos (tabelas de regras): os valores entram na assinatura, para distinguir vizinhos com as mesmas chaves
  if (i.type === 'ObjectExpression') return `O:${bucket(i.properties.length)}:${h(i.properties.slice(0, 40).map(keyName).sort().join(','))}${i.properties.length <= 16 ? ':' + h(masked(i, 0, [], true).join(' ')) : ''}`;
  if (i.type === 'ArrayExpression') return `A:${bucket(i.elements.length)}:${i.elements[0]?.type ?? '-'}${i.elements.length <= 16 ? ':' + h(masked(i, 0, [], true).join(' ')) : ''}`;
  if (i.type === 'Literal') return typeof i.value === 'number' ? `L:n:${i.value}` : `L:${typeof i.value}:${typeof i.value === 'string' && i.value.length <= 30 ? i.value : ''}`;
  return `X:${i.type}:${h(masked(i).join(' '))}`;
}
/** tipo grosso (o que precisa bater no lugar da tabela) */
const kindOf = (sig) => sig.split(':').slice(0, sig.startsWith('O:') || sig.startsWith('A:') ? 1 : 2).join(':');

export function bundleSignatures(bundle) {
  const names = [...bundle.decls.keys()];
  const sigs = names.map((n) => signature(bundle.decls.get(n)));
  return { names, sigs, index: new Map(names.map((n, i) => [n, i])) };
}

export const CONTEXT = 8;
/** contexto da declaração `name` no build conhecido */
export function contextOf(bs, name, k = CONTEXT) {
  const i = bs.index.get(name);
  if (i === undefined) return null;
  return { self: bs.sigs[i], before: bs.sigs.slice(Math.max(0, i - k), i), after: bs.sigs.slice(i + 1, i + 1 + k) };
}

/**
 * Procura o contexto no build novo. Pontuação: vizinhos iguais (tolerando deslocamento de até 2 posições) e
 * assinatura própria igual (vale 2). Devolve { name, score, max } ou um motivo de falha.
 */
export function locate(ctx, bs, { minScore = 6 } = {}) {
  const kind = kindOf(ctx.self);
  const near = (list, j, sig) => list.slice(Math.max(0, j - 2), j + 3).includes(sig);
  let best = null, second = null;
  for (let j = 0; j < bs.sigs.length; j++) {
    if (kindOf(bs.sigs[j]) !== kind) continue;
    let s = bs.sigs[j] === ctx.self ? 2 : 0;
    let x = 0; // vizinhos na posição exata (desempate)
    ctx.before.forEach((sig, t) => { const off = ctx.before.length - t; if (near(bs.sigs, j - off, sig)) s++; if (bs.sigs[j - off] === sig) x++; });
    ctx.after.forEach((sig, t) => { if (near(bs.sigs, j + 1 + t, sig)) s++; if (bs.sigs[j + 1 + t] === sig) x++; });
    const c = { j, score: s, exact: x };
    const better = (a, b) => !b || a.score > b.score || (a.score === b.score && a.exact > b.exact);
    if (better(c, best)) { second = best; best = c; }
    else if (better(c, second)) second = c;
  }
  const max = ctx.before.length + ctx.after.length + 2;
  if (!best || best.score < minScore) return { erro: `contexto não encontrado (melhor pontuação ${best?.score ?? 0} de ${max})` };
  if (second && second.score === best.score && second.exact === best.exact) return { erro: `ambíguo (${bs.names[best.j]} e ${bs.names[second.j]} com pontuação ${best.score})` };
  return { name: bs.names[best.j], score: best.score, max };
}
