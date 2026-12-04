// Notas de atualização (Central de Novidades) geradas das DIFERENÇAS REAIS: nenhuma frase é escrita à mão para uma
// atualização específica. Fontes:
//  - dados: comparação registro a registro (compare-data.mjs) entre a versão anterior e a atual;
//  - código de cálculo do jogo: diff semântico (code-diff.mjs) dos bundles gamedata-*.js;
//  - aplicativo: as seções do CHANGELOG.md (novidades-app.mjs).
// O texto sai de vocabulários genéricos (nomes de campos, domínios, regras) e da formatação que a interface já usa
// (bonusLines, autoconjurações). O suporte de cada item é medido, não declarado: registro com propriedade
// desconhecida = não suportado; campo novo do jogo que o motor do RagnaForge não lê = não suportado; domínio que o
// RagnaForge não modela (pets) = não suportado; mudança ainda não revisada = em revisão.
import fs from 'node:fs';
import path from 'node:path';
import { buildGameData, setGameData, DATA_FILES } from '../../src/engine/data';
import { bonusLines, RARITY, SLOT_LABEL } from '../../src/utils/format';
import { autocastInfo, autocastPct } from '../../src/engine/rules';
import type { RawData } from '../../src/types/game';
// @ts-expect-error módulo .mjs sem tipos
import { compareData, readDataDir, RULE_LABELS } from './compare-data.mjs';

export type Suporte = 'suportado' | 'nao-suportado' | 'em-revisao';
export interface NotaItem {
  area: string;
  tipo: 'novo' | 'rebalanceado' | 'removido' | 'regra' | 'mecanica';
  titulo: string;
  detalhes: string[];
  suporte: Suporte;
  /** por que o suporte é esse (medido) */
  motivoSuporte?: string;
  ids?: string[];
}
export interface Novidade {
  id: string;
  tipo: 'dados' | 'aplicativo';
  data: string;
  titulo: string;
  resumo: string;
  itens: NotaItem[];
  versaoApp?: string;
  dados?: string;
  dadosAnteriores?: string | null;
  bundle?: string | null;
  origem: string;
}

/** vocabulário de campos do jogo (genérico; campo sem nome conhecido aparece como está, entre crases) */
export const FIELD_LABELS: Record<string, string> = {
  dmgRed: 'redução de dano', dmg_red: 'redução de dano', maxHpPct: 'HP máximo (%)', maxHp: 'HP máximo', maxSp: 'SP máximo',
  rangeLinha: 'alcance da linha (com habilidades à distância)', range: 'alcance', alcance: 'alcance por habilidade',
  element: 'elemento', crit: 'crítico', critDmg: 'dano crítico', aspdPct: 'velocidade de ataque (%)', luk: 'SOR',
  moveSpeed: 'velocidade de movimento', regenHpS: 'regeneração de HP', buffPotency: 'potência de buff', archetype: 'arquétipo',
  atk: 'ATK', matk: 'MATK', def: 'DEF', mdef: 'MDEF', hit: 'precisão', flee: 'esquiva', atkPct: 'ATK (%)', matkPct: 'MATK (%)',
  base_mod_pct: 'multiplicador base', per_level_pct: 'multiplicador por nível', cooldown_s: 'recarga', sp_cost: 'custo de SP',
  hits: 'golpes', duration_s: 'duração', reqLv: 'nível exigido', slots: 'encaixes', rarity: 'raridade', bossDmg: 'dano contra chefes',
};
export const DOMAIN_LABELS: Record<string, string> = {
  pet: 'Bônus de pet', core: 'Core principal', combate: 'Combate', ficha: 'Ficha do personagem', gemas: 'Gemas', alcance: 'Alcance',
};
/** marcadores de configuração do jogo (globalThis.__X__) com o mesmo nome da regra nos dados */
export const MARKER_RULES: Record<string, string> = {
  __GEMA_SOMA_LINHAS__: 'gems.somaLinhas', __GEMA_SOMA_FAMILIA__: 'gems.familias', __GEMA_TETO_EXTRA__: 'gems.tetoExtra',
};
/** domínios que o RagnaForge não modela (o motor não calcula nada deles) */
export const DOMINIOS_FORA = new Set(['pet']);
/** título de registro novo por área */
const AREA_NOVO: Record<string, string> = {
  equipamentos: 'Novo equipamento', cartas: 'Nova carta', habilidades: 'Nova habilidade', gemas: 'Nova gema', 'status de gema': 'Novo status de gema',
  consumíveis: 'Novo consumível', 'monstros e alvos': 'Novo monstro', 'chefes mundiais': 'Novo chefe mundial', 'chefes de guilda': 'Novo chefe de guilda',
  classes: 'Nova tabela de classe', companheiros: 'Novo companheiro', ascensão: 'Novo nó de ascensão', autoconjurações: 'Nova autoconjuração',
  'habilidades de monstros': 'Nova habilidade de monstro',
};
const CARD_SLOT: Record<string, string> = { weapon: 'arma', armor: 'armadura', shield: 'escudo', garment: 'capa', shoes: 'botas', headgear: 'cabeça', accessory: 'acessório' };
const label = (f: string) => (FIELD_LABELS[f] ? `${FIELD_LABELS[f]} (\`${f}\`)` : `\`${f}\``);
const fmtVal = (v: unknown): string => {
  if (v === null || v === undefined) return 'nenhum';
  if (Array.isArray(v)) return v.length ? `${v.length} item(ns)` : 'nenhum';
  if (typeof v === 'object') { const o = v as Record<string, unknown>; return typeof o.id === 'string' ? o.id : JSON.stringify(v).slice(0, 60); }
  return String(v);
};
/** o motor do RagnaForge LÊ este campo? (acesso .campo, chave campo: ou texto 'campo' no código, sem comentários) */
export function engineReads(engineSrc: string, campo: string): boolean {
  const code = engineSrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const e = campo.replace(/[$]/g, '\\$');
  return new RegExp(`\\.${e}\\b|['"\`]${e}['"\`]|\\b${e}\\s*[:?]`).test(code);
}
const ruleLabel = (k: string) => RULE_LABELS[k] ?? k;

function loadDir(dir: string) {
  const raw = Object.fromEntries(DATA_FILES.map((f) => [f, JSON.parse(fs.readFileSync(path.join(dir, `${f}.json`), 'utf8'))])) as unknown as RawData;
  return buildGameData(raw);
}

/** linhas de um registro novo (formatação da interface) */
function recordLines(area: string, r: Record<string, any>): string[] {
  const out: string[] = [];
  if (area === 'cartas') out.push(`${RARITY[r.rarity] ?? r.rarity} · encaixa em ${CARD_SLOT[r.cardSlot] ?? r.cardSlot ?? '-'}`);
  if (area === 'equipamentos') out.push(`${RARITY[r.rarity] ?? r.rarity} · ${(r.builderSlots ?? []).map((s: string) => SLOT_LABEL[s] ?? s).join('/')} · Nv ${r.reqLv}${r.slots ? ` · ${r.slots} encaixe(s)` : ''}`);
  out.push(...bonusLines(r.fx));
  for (const a of r.proc?.autocast ?? []) {
    const nome = autocastInfo(a.skill).nome ?? a.skill;
    const pct = autocastPct(a);
    out.push(`Autoconjura ${nome} Nv ${a.lv} · ${a.rate / 10}% ${a.whenHit ? 'ao ser atingido' : 'ao atacar'}${pct > 0 ? ` · +${(pct * 100).toFixed(1).replace('.', ',')}% no DPS (motor)` : ' · não entra no DPS'}`);
  }
  if (area === 'habilidades') out.push(...['base_mod_pct', 'per_level_pct', 'cooldown_s', 'sp_cost', 'hits'].filter((k) => r[k] != null).map((k) => `${FIELD_LABELS[k]}: ${r[k]}`));
  return out;
}

interface CodeDiff { funcoes: Record<string, number>; mudancas: { dominio: string; tipo: string; campo: string; aplicadoEm?: string[] }[] }
interface Motor { verificados: { id: string }[]; naoRefletidos: { id: string }[] }

/**
 * Gera a novidade de uma atualização de DADOS. `revisado` = a atualização já passou pela revisão (A publicada ou B
 * aprovada): o suporte das mudanças de código é medido no motor do RagnaForge; sem revisão, fica "em revisão".
 */
export function buildDataNote(opts: { oldDir: string; newDir: string; data: string; dados: string; dadosAnteriores?: string | null; bundle?: string | null; code?: CodeDiff | null; codigoMudou?: boolean; motor?: Motor | null; revisado: boolean; engineSrc?: string; origem: string }): Novidade {
  const cmp = compareData(readDataDir(opts.oldDir), readDataDir(opts.newDir));
  setGameData(loadDir(opts.newDir));
  const newD = readDataDir(opts.newDir);
  const itens: NotaItem[] = [];
  const unknownIds = new Set(cmp.desconhecidas.map((u: { id: string }) => u.id));
  const naoRefl = new Set((opts.motor?.naoRefletidos ?? []).map((x) => x.id));
  for (const c of cmp.colecoes) {
    for (const a of c.adicionados) {
      const rec = c.key === 'obj' ? newD[c.file][c.path][a.id] : newD[c.file][c.path].find((r: any) => String(r[c.key]) === a.id);
      const desconhecido = unknownIds.has(a.id);
      itens.push({
        area: c.area, tipo: 'novo', titulo: `${AREA_NOVO[c.area] ?? `Novo registro (${c.area})`}: ${a.nome}`,
        detalhes: rec ? recordLines(c.area, rec) : [],
        suporte: desconhecido ? 'nao-suportado' : c.area === 'habilidades' && !opts.revisado ? 'em-revisao' : 'suportado',
        motivoSuporte: desconhecido ? 'usa propriedade que o RagnaForge ainda não conhece' : c.area === 'habilidades' && !opts.revisado ? 'habilidade nova aguarda conferência da mecânica' : 'estrutura e efeitos conhecidos pelo motor',
        ids: [a.id],
      });
    }
    for (const m of c.modificados) {
      if (m.texto) continue;
      itens.push({
        area: c.area, tipo: 'rebalanceado', titulo: `Rebalanceamento (${c.area}): ${m.nome}`,
        detalhes: m.campos.slice(0, 8).map((f: { campo: string; antes: unknown; depois: unknown }) => `${label(f.campo.split('.').pop()!.replace(/\[\d+\]/g, ''))} ${fmtVal(f.antes)} → ${fmtVal(f.depois)}`),
        suporte: unknownIds.has(m.id) ? 'nao-suportado' : naoRefl.has(m.id) ? 'em-revisao' : 'suportado',
        motivoSuporte: naoRefl.has(m.id) ? 'o motor não refletiu a mudança no cálculo' : 'valores lidos pelo motor', ids: [m.id],
      });
    }
    for (const r of c.removidos) itens.push({ area: c.area, tipo: 'removido', titulo: `Removido(a) do jogo: ${r.nome}`, detalhes: ['builds salvas com este conteúdo abrem sem ele, com aviso'], suporte: 'suportado', ids: [r.id] });
  }
  const regrasVistas = new Set<string>();
  const engine = opts.engineSrc ?? '';
  for (const g of cmp.regras) {
    const k = `${g.arquivo}.${g.chave}`;
    regrasVistas.add(k);
    const removida = g.campos.every((f: { depois: unknown }) => f.depois === undefined || f.depois === null);
    const marcador = Object.entries(MARKER_RULES).find(([, r]) => r === k)?.[0];
    const confirmada = marcador && opts.code?.mudancas.some((x) => x.tipo === 'regra-removida' && x.campo === marcador);
    itens.push({
      area: 'regras', tipo: 'regra', titulo: `${ruleLabel(k).charAt(0).toUpperCase() + ruleLabel(k).slice(1)}: ${removida ? 'removido pelo jogo' : 'alterado'}`,
      detalhes: [
        ...g.campos.slice(0, 4).map((f: { campo: string; antes: unknown; depois: unknown }) => `\`${f.campo}\`: ${fmtVal(f.antes)} → ${fmtVal(f.depois)}`),
        ...(confirmada ? [`confirmado no código do jogo (regra \`${marcador}\` removida)`] : []),
      ],
      suporte: !opts.revisado ? 'em-revisao' : engineReads(engine, g.chave) ? 'suportado' : 'nao-suportado',
      motivoSuporte: !opts.revisado ? 'regra do jogo alterada: aguarda revisão' : engineReads(engine, g.chave) ? 'regra lida dos dados pelo motor' : `o motor não lê \`${g.chave}\``,
    });
  }
  // mudanças de código (mecânica) por domínio
  const porDominio = new Map<string, CodeDiff['mudancas']>();
  for (const x of opts.code?.mudancas ?? []) {
    if (x.tipo === 'regra-removida' || x.tipo === 'regra-nova') { const r = MARKER_RULES[x.campo]; if (r && regrasVistas.has(r)) continue; }
    porDominio.set(x.dominio, [...(porDominio.get(x.dominio) ?? []), x]);
  }
  for (const [dom, list] of porDominio) {
    const fora = DOMINIOS_FORA.has(dom);
    const det = list.map((x) => {
      const onde = x.aplicadoEm?.length ? `, aplicado em: ${x.aplicadoEm.map((d) => (DOMAIN_LABELS[d] ?? d).toLowerCase()).join(', ')}` : '';
      if (x.tipo === 'campo-novo') return `campo novo ${label(x.campo)}${onde}`;
      if (x.tipo === 'passa-a-usar') return `passa a considerar ${label(x.campo)}${onde}`;
      if (x.tipo === 'campo-removido') return `campo removido ${label(x.campo)}`;
      if (x.tipo === 'regra-removida') return `regra removida \`${x.campo}\``;
      return `regra nova \`${x.campo}\``;
    });
    // suporte medido: domínio fora do RagnaForge; senão, todo campo novo/usado precisa ser lido pelo motor
    const semLeitura = list.filter((x) => (x.tipo === 'campo-novo' || x.tipo === 'passa-a-usar') && !engineReads(engine, x.campo)).map((x) => x.campo);
    const suporte: Suporte = fora ? 'nao-suportado' : !opts.revisado ? 'em-revisao' : semLeitura.length ? 'nao-suportado' : 'suportado';
    itens.push({
      area: 'mecânica', tipo: 'mecanica', titulo: `${DOMAIN_LABELS[dom] ?? dom}: mudança no cálculo do jogo`, detalhes: det, suporte,
      motivoSuporte: fora ? 'o RagnaForge ainda não modela este sistema' : !opts.revisado ? 'mudança de fórmula aguarda revisão' : semLeitura.length ? `o motor ainda não lê: ${semLeitura.join(', ')}` : 'conferido e portado no motor',
    });
  }
  if (opts.codigoMudou && !opts.code) itens.push({ area: 'mecânica', tipo: 'mecanica', titulo: 'Código de cálculo do jogo alterado', detalhes: ['detalhes indisponíveis (bundle anterior não guardado)'], suporte: 'em-revisao' });

  const conta = (t: NotaItem['tipo']) => itens.filter((i) => i.tipo === t).length;
  const partes = [
    conta('novo') && `${conta('novo')} novo(s)`, conta('rebalanceado') && `${conta('rebalanceado')} rebalanceamento(s)`, conta('removido') && `${conta('removido')} remoção(ões)`,
    conta('regra') && `${conta('regra')} regra(s) do jogo alterada(s)`, conta('mecanica') && `${conta('mecanica')} mudança(s) de mecânica`,
  ].filter(Boolean);
  const naoSup = itens.filter((i) => i.suporte === 'nao-suportado').length;
  const dia = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(opts.data));
  return {
    id: `dados-${opts.dados}`, tipo: 'dados', data: opts.data, titulo: `Atualização do RagnaIdle de ${dia}`,
    resumo: `${partes.join(' · ') || 'sem mudanças de conteúdo'}${naoSup ? ` · ${naoSup} ainda não suportado(s) pelo RagnaForge` : ''}`,
    itens, dados: opts.dados, dadosAnteriores: opts.dadosAnteriores ?? null, bundle: opts.bundle ?? null, origem: opts.origem,
  };
}

/** acrescenta (ou substitui pelo id) a novidade no arquivo do histórico completo, mais nova primeiro */
export function addNovidade(file: string, n: Novidade) {
  let h: { novidades: Novidade[] } = { novidades: [] };
  try { h = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* arquivo novo */ }
  h.novidades = [n, ...h.novidades.filter((x) => x.id !== n.id)].sort((a, b) => b.data.localeCompare(a.data));
  fs.writeFileSync(file, JSON.stringify(h, null, 1));
  return h;
}
