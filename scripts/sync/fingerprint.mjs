// Impressão digital do CÓDIGO de cálculo do jogo (fórmulas), separada das tabelas de dados.
//
// O motor do RagnaForge transcreve à mão as funções de cálculo do bundle `gamedata-*.js` (ficha, dano,
// recarga, tetos...). Os valores dessas funções que não são tabelas nomeadas (ex.: `luk * 0.34`) não podem ser
// extraídos como dados: se o jogo mudar uma fórmula, o motor precisa ser revisto por uma pessoa.
//
// Como funciona (sem executar nada): o bundle vira AST (acorn); cada função de nível mais externo é serializada
// com TODOS os identificadores trocados por "_" (os nomes minificados mudam a cada build) e os textos longos
// mascarados (descrições). Números, operadores e a estrutura ficam. O resultado é um multiconjunto ordenado de
// hashes: reordenar o bundle ou renomear variáveis não muda nada; mudar uma fórmula ou um coeficiente embutido,
// sim. Tabelas literais de nível superior (itens, habilidades...) ficam de fora: são comparadas como dados.
import crypto from 'node:crypto';
import fs from 'node:fs';
import * as acorn from 'acorn';

const FN = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const SKIP = new Set(['start', 'end', 'loc', 'range', 'raw', 'name', 'type']);

function ser(node, out) {
  if (node === null || node === undefined) { out.push('~'); return; }
  if (Array.isArray(node)) { out.push('['); for (const n of node) ser(n, out); out.push(']'); return; }
  if (typeof node !== 'object') { out.push(String(node)); return; }
  out.push(node.type);
  if (node.type === 'Identifier' || node.type === 'PrivateIdentifier') { out.push('_'); return; }
  if (node.type === 'Literal') {
    const v = node.value;
    if (typeof v === 'string') out.push(v.length > 40 ? `"#${v.length > 200 ? 'L' : 'M'}"` : JSON.stringify(v));
    else if (node.regex) out.push(`/${node.regex.pattern}/${node.regex.flags}`);
    else out.push(String(v));
    return;
  }
  if (node.type === 'TemplateElement') { out.push(node.value.cooked && node.value.cooked.length > 40 ? '#T' : JSON.stringify(node.value.cooked)); return; }
  for (const k of Object.keys(node)) {
    if (SKIP.has(k)) continue;
    const v = node[k];
    if (v && typeof v === 'object') { out.push(k); ser(v, out); }
    else if (typeof v === 'boolean' || typeof v === 'string') out.push(`${k}=${v}`);
  }
}

/** Hashes (12 hex) das funções mais externas do código-fonte, ordenados. */
export function functionHashes(src) {
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module' });
  const hashes = [];
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { for (const x of n) walk(x); return; }
    if (FN.has(n.type)) {
      const out = [];
      ser(n, out);
      hashes.push(crypto.createHash('sha256').update(out.join(' ')).digest('hex').slice(0, 12));
      return; // funções internas fazem parte da externa
    }
    for (const k of Object.keys(n)) if (!SKIP.has(k) && n[k] && typeof n[k] === 'object') walk(n[k]);
  };
  walk(ast);
  return hashes.sort();
}

export function fingerprintFile(file) {
  const hashes = functionHashes(fs.readFileSync(file, 'utf8'));
  return { funcoes: hashes.length, hash: crypto.createHash('sha256').update(hashes.join('\n')).digest('hex').slice(0, 16), hashes };
}

/** Diferença de multiconjuntos: funções que só existem de um lado. */
export function compareFingerprints(a, b) {
  const count = (l) => l.reduce((m, h) => m.set(h, (m.get(h) ?? 0) + 1), new Map());
  const ca = count(a.hashes), cb = count(b.hashes);
  let removidas = 0, novas = 0;
  for (const [h, n] of ca) removidas += Math.max(0, n - (cb.get(h) ?? 0));
  for (const [h, n] of cb) novas += Math.max(0, n - (ca.get(h) ?? 0));
  return { iguais: a.hash === b.hash, removidas, novas };
}
