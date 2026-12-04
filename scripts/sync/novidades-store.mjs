// Histórico da Central de Novidades, dividido para carregar sob demanda:
//   public/data/novidades/indice.json   índice compacto (todas as novidades, sem os itens; facetas para filtros e busca)
//   public/data/novidades/AAAA-MM.json  as novidades completas de cada mês (fuso de Brasília)
// O app carrega só o índice ao abrir; o mês de uma novidade é baixado quando ela é aberta (popup, link próprio,
// página de atualizações). Escrita: insere/substitui pelo id e reescreve só o necessário; nunca apaga histórico.
// Duplicatas: uma novidade com o MESMO conteúdo (assinatura dos itens) de outra já registrada não entra de novo
// (recompilação do jogo, nomes minificados novos ou metadados não geram anúncio repetido).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const INDICE = 'indice.json';
/** "2026-12" no fuso de Brasília */
export const periodoDe = (iso) => {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' }).formatToParts(new Date(iso));
  return `${p.find((x) => x.type === 'year').value}-${p.find((x) => x.type === 'month').value}`;
};
/** assinatura do CONTEÚDO (tipo + itens): igual para a mesma atualização gerada de novo */
export function assinatura(n) {
  const itens = (n.itens ?? []).map((i) => [i.tipo, i.mudanca ?? '', i.titulo, i.detalhes]);
  return crypto.createHash('sha256').update(JSON.stringify([n.tipo, n.versaoApp ?? '', itens])).digest('hex').slice(0, 16);
}
/** mais nova primeiro, pela data real (não pelo texto: fusos diferentes) */
const porData = (a, b) => Date.parse(b.data) - Date.parse(a.data);
const uniq = (a) => [...new Set(a.filter(Boolean))].sort((x, y) => String(x).localeCompare(String(y), 'pt-BR'));
/** entrada do índice: resumo + facetas (sem os itens) */
export function indexEntry(n) {
  const itens = n.itens ?? [];
  const sup = {};
  for (const i of itens) sup[i.suporte] = (sup[i.suporte] ?? 0) + 1;
  const termos = uniq([n.titulo, ...itens.flatMap((i) => [i.nome, i.classe, i.titulo])]).join(' | ');
  return {
    id: n.id, tipo: n.tipo, data: n.data, periodo: periodoDe(n.data), titulo: n.titulo, resumo: n.resumo,
    ...(n.versaoApp ? { versaoApp: n.versaoApp } : {}), ...(n.dados ? { dados: n.dados } : {}), ...(n.revisao ? { revisao: n.revisao } : {}),
    itens: itens.length, suportes: sup,
    categorias: uniq(itens.map((i) => i.area)), mudancas: uniq(itens.map((i) => i.mudanca ?? i.tipo)), classes: uniq(itens.map((i) => i.classe)),
    termos,
  };
}

export function readAll(dir) {
  let idx = null;
  try { idx = JSON.parse(fs.readFileSync(path.join(dir, INDICE), 'utf8')); } catch { return []; }
  const out = [];
  for (const p of idx.periodos ?? []) {
    const f = JSON.parse(fs.readFileSync(path.join(dir, p.arquivo), 'utf8'));
    out.push(...f.novidades);
  }
  return out.sort(porData);
}

/** grava o histórico inteiro (meses + índice); arquivos de meses que ficaram vazios são removidos */
export function writeAll(dir, list) {
  fs.mkdirSync(dir, { recursive: true });
  const sorted = [...list].map((n) => ({ ...n, assinatura: n.assinatura ?? assinatura(n) })).sort(porData);
  const byP = new Map();
  for (const n of sorted) { const p = periodoDe(n.data); if (!byP.has(p)) byP.set(p, []); byP.get(p).push(n); }
  const periodos = [...byP.keys()].sort().reverse().map((p) => ({ periodo: p, arquivo: `${p}.json`, total: byP.get(p).length }));
  for (const { periodo, arquivo } of periodos) fs.writeFileSync(path.join(dir, arquivo), JSON.stringify({ periodo, novidades: byP.get(periodo) }, null, 1));
  for (const f of fs.readdirSync(dir)) if (/^\d{4}-\d{2}\.json$/.test(f) && !byP.has(f.slice(0, 7))) fs.rmSync(path.join(dir, f));
  const indice = { versao: 1, total: sorted.length, periodos, novidades: sorted.map(indexEntry) };
  fs.writeFileSync(path.join(dir, INDICE), JSON.stringify(indice));
  return indice;
}

/** insere ou substitui (pelo id). Conteúdo idêntico a outra novidade já registrada = não entra (duplicada). */
export function upsert(dir, n) {
  const all = readAll(dir);
  const sig = assinatura(n);
  const dup = all.find((x) => x.id !== n.id && (x.assinatura ?? assinatura(x)) === sig);
  if (dup) return { gravada: false, duplicadaDe: dup.id };
  writeAll(dir, [{ ...n, assinatura: sig }, ...all.filter((x) => x.id !== n.id)]);
  return { gravada: true };
}
