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
import { compareData, readDataDir, RULE_LABELS, COLLECTIONS, records, leafDiff } from './compare-data.mjs';
// @ts-expect-error módulo .mjs sem tipos
import { upsert, readAll, writeAll } from './novidades-store.mjs';
import { classify, skillClass, itemClass } from './balance';

export type { Suporte, TipoItem, Medida, NotaItem, Novidade } from '../../src/types/novidades';
import type { Suporte, Medida, NotaItem, Novidade, Conteudo } from '../../src/types/novidades';
// @ts-expect-error módulo .mjs sem tipos
import { lerDescricao } from './descricoes.mjs';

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
/** sistemas que só contam como suportados quando o motor os declara modelados (SISTEMAS_MODELADOS) */
export const DOMINIOS_FORA = new Set(['pet']);
/** bônus que não fazem parte de uma build (grupo, economia): não decidem o suporte do simulador */
export const CAMPOS_FORA_DO_SIMULADOR = new Set(['xp', 'drop', 'zeny', 'mvpSpawn', 'bpXp', 'vigorS']);
/** o motor declara o sistema como modelado? (declaração explícita no código, coberta pelos testes do motor) */
export function engineModela(engineSrc: string, dominio: string): boolean {
  const m = /SISTEMAS_MODELADOS\s*=\s*\[([^\]]*)\]/.exec(engineSrc);
  return !!m && new RegExp(`['"]${dominio}['"]`).test(m[1]);
}
/** domínio de um item antigo pelo nome (anúncios gerados antes de o domínio ficar gravado na medida) */
const dominioPorNome = (nome?: string) => Object.entries(DOMAIN_LABELS).find(([, l]) => l === nome)?.[0];
/** título de registro novo por área */
const AREA_NOVO: Record<string, string> = {
  equipamentos: 'Novo equipamento', cartas: 'Nova carta', habilidades: 'Nova habilidade', gemas: 'Nova gema', 'status de gema': 'Novo status de gema',
  consumíveis: 'Novo consumível', 'monstros e alvos': 'Novo monstro', 'chefes mundiais': 'Novo chefe mundial', 'chefes de guilda': 'Novo chefe de guilda',
  classes: 'Nova tabela de classe', companheiros: 'Novo companheiro', ascensão: 'Novo nó de ascensão', autoconjurações: 'Nova autoconjuração',
  'habilidades de monstros': 'Nova habilidade de monstro', pets: 'Novo pet',
};
const CARD_SLOT: Record<string, string> = { weapon: 'arma', armor: 'armadura', shield: 'escudo', garment: 'capa', shoes: 'botas', headgear: 'cabeça', accessory: 'acessório' };
/** nome amigável quando conhecido; o nome interno só aparece quando não há outro */
const label = (f: string) => FIELD_LABELS[f] ?? `\`${f}\``;
export const fmtVal = (v: unknown): string => {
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
  if (area === 'habilidades') {
    if (r.base_mod_pct != null) out.push(`Multiplicador de dano: ${r.base_mod_pct}% + ${r.per_level_pct ?? 0}% por nível`);
    if (r.hits != null) out.push(`Golpes: ${r.hits}`);
    if (r.cooldown_s != null) out.push(`Recarga: ${r.cooldown_s} s`);
    if (r.sp_cost != null) out.push(`Consumo de SP: ${r.sp_cost}`);
    if (r.duration_s != null) out.push(`Duração: ${r.duration_s} s`);
  }
  return out;
}

interface CodeDiff { funcoes: Record<string, number>; mudancas: { dominio: string; tipo: string; campo: string; aplicadoEm?: string[] }[] }
interface Motor { verificados: { id: string }[]; naoRefletidos: { id: string }[] }
type Raw = Record<string, any>;
interface Col { file: string; path: string; key: string; area: string }

/** suporte medido a partir da medida (mesma regra na geração revisada e na revisão de uma B aprovada) */
export function medirSuporte(m: Medida, engineSrc: string): { suporte: Suporte; motivoSuporte: string } {
  const fora = m.dominio ? DOMINIOS_FORA.has(m.dominio) && !engineModela(engineSrc, m.dominio) : !!m.fora;
  if (fora) return { suporte: 'nao-suportado', motivoSuporte: 'o RagnaForge ainda não modela este sistema' };
  const faltam = [...(m.desconhecidos ?? []), ...(m.campos ?? [])].filter((c) => !CAMPOS_FORA_DO_SIMULADOR.has(c) && !engineReads(engineSrc, c));
  if (faltam.length) return { suporte: 'nao-suportado', motivoSuporte: `o motor ainda não lê: ${[...new Set(faltam)].map((c) => FIELD_LABELS[c] ?? c).join(', ')}` };
  if (m.naoRefletido) return { suporte: 'nao-suportado', motivoSuporte: 'o motor não refletiu a mudança no cálculo' };
  return { suporte: 'suportado', motivoSuporte: m.campos?.length || m.desconhecidos?.length ? 'conferido: o motor lê os valores novos' : 'valores lidos pelo motor' };
}

/** "Tempo de recarga…" → "tempo de recarga…" no meio do título; siglas ("ATK", "SP") ficam como estão */
const minusculaInicial = (t: string) => (/^\p{Lu}\p{Ll}/u.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);

const ORDEM: Record<string, number> = { novo: 0, alterado: 1, removido: 2, regra: 3, mecanica: 4 };
const MUD_ORDEM: Record<string, number> = { rework: 0, buff: 1, nerf: 2, misto: 3, ajuste: 4 };
/** ordem de exibição: novos; alterações agrupadas por classe (e área); remoções; regras; mecânica */
function ordenar(itens: NotaItem[]) {
  return itens.sort((a, b) => (ORDEM[a.tipo] ?? 9) - (ORDEM[b.tipo] ?? 9)
    || (a.classe ? 0 : 1) - (b.classe ? 0 : 1) || (a.classe ?? '').localeCompare(b.classe ?? '', 'pt-BR')
    || a.area.localeCompare(b.area, 'pt-BR') || (MUD_ORDEM[a.mudanca ?? ''] ?? 9) - (MUD_ORDEM[b.mudanca ?? ''] ?? 9)
    || (a.nome ?? a.titulo).localeCompare(b.nome ?? b.titulo, 'pt-BR'));
}

const plural = (n: number, s: string, p: string) => `${n} ${n === 1 ? s : p}`;
/** resumo da novidade a partir dos itens */
export function resumir(itens: NotaItem[]): string {
  const t = (k: string) => itens.filter((i) => i.tipo === k).length;
  const m = (k: string) => itens.filter((i) => i.mudanca === k).length;
  const partes = [
    t('novo') && plural(t('novo'), 'novidade de conteúdo', 'novidades de conteúdo'),
    m('buff') && plural(m('buff'), 'buff', 'buffs'), m('nerf') && plural(m('nerf'), 'nerf', 'nerfs'),
    m('misto') && plural(m('misto'), 'alteração mista', 'alterações mistas'), m('rework') && plural(m('rework'), 'rework', 'reworks'),
    m('ajuste') && plural(m('ajuste'), 'ajuste', 'ajustes'), t('removido') && plural(t('removido'), 'remoção', 'remoções'),
    t('regra') && plural(t('regra'), 'regra do jogo alterada', 'regras do jogo alteradas'), t('mecanica') && plural(t('mecanica'), 'mudança de mecânica', 'mudanças de mecânica'),
  ].filter(Boolean);
  const nao = itens.filter((i) => i.suporte === 'nao-suportado').length, rev = itens.filter((i) => i.suporte === 'em-revisao').length;
  return `${partes.join(' · ') || 'sem mudanças de conteúdo'}${nao ? ` · ${nao} ainda não suportado(s) pelo RagnaForge` : ''}${rev ? ` · ${rev} em revisão` : ''}`;
}

const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'item';
/** pasta de imagens por área (só as que o app tem) */
const IMG_DIR: Record<string, string> = { cartas: 'cards', equipamentos: 'items', gemas: 'gems' };
const AREA_TIPO: Record<string, string> = { cartas: 'carta', equipamentos: 'equipamento', habilidades: 'habilidade', gemas: 'gema', consumíveis: 'consumível', pets: 'pet' };
/**
 * Cartão de um conteúdo novo, a partir dos dados reais: raridade, encaixe, efeitos (texto oficial do jogo quando a
 * descrição existe; senão a formatação do RagnaForge), forma de obtenção e a imagem original que o jogo usa (inclusive
 * a imagem padrão de carta).
 */
function conteudoDe(area: string, r: Raw, col: Map<string, Raw>, descricoes?: Map<string, string> | null, assetsDir?: string | null): Conteudo {
  const desc = descricoes?.get(r.name ?? r.nome) ?? null;
  // pets trazem a descrição oficial como lista de efeitos no próprio registro
  const lida = (area === 'pets' && Array.isArray(r.desc) ? { efeitos: r.desc as string[] } : lerDescricao(desc)) as { efeitos: string[]; obtencao?: string } | null;
  let imagem: string | null = null;
  const dir = IMG_DIR[area];
  if (dir && r.icon && assetsDir) {
    // o ícone que o próprio jogo usa (inclusive a imagem padrão de carta); a interface usa os mesmos manifestos
    const arq = path.join(assetsDir, dir, `${r.icon}.png`);
    if (fs.existsSync(arq)) imagem = `assets/${dir}/${r.icon}.png`;
  }
  const slot = area === 'cartas' ? CARD_SLOT[r.cardSlot] ?? r.cardSlot : area === 'equipamentos' ? (r.builderSlots ?? []).map((s: string) => SLOT_LABEL[s] ?? s).join(' / ') : undefined;
  const dadosLinhas = recordLines(area, r).filter((l) => !/ · encaixa em | · Nv \d/.test(l));
  const calculo: string[] = [];
  for (const a of r.proc?.autocast ?? []) {
    // nome oficial em português: o efeito da descrição com a mesma chance e o mesmo nível
    const chance = String(a.rate / 10).replace('.', ',');
    const oficial = lida?.efeitos.map((e) => new RegExp(`^${chance}% de chance de lançar (.+?) nível ${a.lv}\\b`).exec(e)?.[1]).find(Boolean);
    const nome = oficial ?? autocastInfo(a.skill).nome ?? a.skill;
    const pct = autocastPct(a);
    const quando = a.whenHit ? 'ao ser atingido' : 'ao atacar';
    calculo.push(pct > 0 ? `${nome} (${quando}) entra no DPS calculado pelo RagnaForge: +${(pct * 100).toFixed(1).replace('.', ',')}%` : `${nome} (${quando}) não entra no DPS calculado pelo RagnaForge`);
  }
  return {
    tipo: AREA_TIPO[area] ?? area,
    ...(r.rarity ? { raridade: r.rarity } : {}),
    ...(slot ? { slot: slot.charAt(0).toUpperCase() + slot.slice(1) } : {}),
    imagem,
    efeitos: lida?.efeitos.length ? lida.efeitos : dadosLinhas,
    ...(lida?.obtencao ? { obtencao: lida.obtencao } : {}),
    ...(calculo.length ? { calculo } : {}),
    fonteEfeitos: lida?.efeitos.length ? 'descricao-do-jogo' : 'dados',
  };
}
/** frase para leigos de uma mudança de mecânica ("passou a considerar o elemento; ganhou alcance da linha") */
function explicarMecanica(dom: string, list: CodeDiff['mudancas']): string {
  const nome = (c: string) => FIELD_LABELS[c] ?? `um valor ainda sem descrição (${c})`;
  const usa = list.filter((x) => x.tipo === 'passa-a-usar').map((x) => nome(x.campo));
  const novo = list.filter((x) => x.tipo === 'campo-novo').map((x) => nome(x.campo));
  const sai = list.filter((x) => x.tipo === 'campo-removido' || x.tipo === 'regra-removida').map((x) => nome(x.campo));
  const e = (a: string[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} e ${a.at(-1)}` : a[0]);
  const partes = [usa.length && `passou a considerar ${e(usa)}`, novo.length && `ganhou ${e(novo)}`, sai.length && `deixou de usar ${e(sai)}`].filter(Boolean);
  return `O cálculo do jogo ${partes.join('; ') || 'mudou'}.`;
}

/**
 * Gera a novidade de uma atualização de DADOS. \`revisado\` = a atualização já passou pela revisão (A publicada ou B
 * aprovada): o suporte é medido no motor do RagnaForge; sem revisão, o que depende de conferência fica "em revisão".
 * Devolve null quando não há nada a anunciar (ex.: só metadados ou recompilação sem mudança semântica).
 */
export function buildDataNote(opts: { oldDir: string; newDir: string; data: string; dados: string; dadosAnteriores?: string | null; bundle?: string | null; code?: CodeDiff | null; codigoMudou?: boolean; motor?: Motor | null; revisado: boolean; engineSrc?: string; origem: string;
  /** descrições oficiais (nome → texto do jogo), lidas do bundle de dados novo */
  descricoes?: Map<string, string> | null;
  /** pasta public/assets (para saber se o conteúdo tem imagem própria) */
  assetsDir?: string | null }): Novidade | null {
  const oldD = readDataDir(opts.oldDir) as Raw, newD = readDataDir(opts.newDir) as Raw;
  const cmp = compareData(oldD, newD);
  setGameData(loadDir(opts.newDir));
  const engine = opts.engineSrc ?? '';
  const lineOf: Record<string, string> = Object.fromEntries(Object.entries((newD.classes?.lineSkillClass ?? {}) as Record<string, string>).map(([k, v]) => [v, k]));
  const itens: NotaItem[] = [];
  const unknownBy = new Map<string, string[]>();
  for (const u of cmp.desconhecidas as { id: string; campo: string }[]) unknownBy.set(u.id, [...(unknownBy.get(u.id) ?? []), u.campo.split('.').pop()!.replace('[]', '')]);
  const naoRefl = new Set((opts.motor?.naoRefletidos ?? []).map((x) => x.id));
  /** suporte final: medido (revisado) ou "em revisão" quando depende de conferência */
  const sup = (m: Medida, precisaRevisao: boolean, motivoRevisao: string) => (!opts.revisado && precisaRevisao
    ? { suporte: 'em-revisao' as Suporte, motivoSuporte: motivoRevisao } : medirSuporte(m, engine));
  const colByArea = (c: Col) => (COLLECTIONS as Col[]).find((x) => x.file === c.file && x.path === c.path)!;
  for (const c of cmp.colecoes as (Col & { adicionados: any[]; modificados: any[]; removidos: any[] })[]) {
    const A = records(oldD, colByArea(c)) as Map<string, Raw>, B = records(newD, colByArea(c)) as Map<string, Raw>;
    const clsOf = (r: Raw | undefined) => (!r ? undefined : c.area === 'habilidades' ? skillClass(r, lineOf) : c.area === 'equipamentos' ? itemClass(r) : undefined);
    for (const a of c.adicionados) {
      const rec = B.get(a.id);
      const desc = unknownBy.get(a.id) ?? [];
      const medida: Medida = desc.length ? { desconhecidos: desc } : {};
      const classe = clsOf(rec);
      itens.push({
        area: c.area, tipo: 'novo', nome: a.nome, ...(classe ? { classe } : {}),
        titulo: `${AREA_NOVO[c.area] ?? `Novo registro (${c.area})`}: ${classe && c.area === 'habilidades' ? `${classe} — ` : ''}${a.nome}`,
        detalhes: rec ? recordLines(c.area, rec) : [], medida,
        ...(rec ? { conteudo: conteudoDe(c.area, rec, B, opts.descricoes, opts.assetsDir) } : {}),
        ...sup(medida, desc.length > 0 || c.area === 'habilidades', desc.length ? 'usa propriedade que o RagnaForge ainda não conhece: aguarda revisão' : 'habilidade nova aguarda conferência da mecânica'),
        ids: [a.id],
      });
    }
    for (const m of c.modificados) {
      if (m.texto) continue;
      const antes = A.get(m.id) ?? {}, depois = B.get(m.id) ?? {};
      const { mudanca, linhas } = classify(c.area, m.campos, antes, depois);
      if (!linhas.length) continue;
      const classe = clsOf(depois) ?? clsOf(antes);
      const desc = unknownBy.get(m.id) ?? [];
      const medida: Medida = { ...(desc.length ? { desconhecidos: desc } : {}), ...(naoRefl.has(m.id) ? { naoRefletido: true } : {}) };
      const base = `${classe ? `${classe} — ` : ''}${m.nome}`;
      const unica = linhas.length === 1;
      itens.push({
        area: c.area, tipo: 'alterado', mudanca, nome: m.nome, ...(classe ? { classe } : {}),
        titulo: unica ? `${base}: ${minusculaInicial(linhas[0].texto)}` : base,
        detalhes: unica ? [] : linhas.map((l) => l.texto), medida,
        valores: linhas.map((l) => ({ nome: l.nome ? l.nome.charAt(0).toUpperCase() + l.nome.slice(1) : l.texto, ...(l.de !== undefined ? { de: l.de, para: l.para } : {}), texto: l.texto, dir: l.dir })),
        ...sup(medida, desc.length > 0 || naoRefl.has(m.id) || mudanca === 'rework', mudanca === 'rework' ? 'mudança de mecânica aguarda conferência' : 'aguarda revisão'),
        ids: [m.id],
      });
    }
    for (const r of c.removidos) {
      const classe = clsOf(A.get(r.id));
      itens.push({ area: c.area, tipo: 'removido', nome: r.nome, ...(classe ? { classe } : {}), titulo: `Removido(a) do jogo: ${classe ? `${classe} — ` : ''}${r.nome}`, detalhes: ['builds salvas com este conteúdo abrem sem ele, com aviso'], suporte: 'suportado', motivoSuporte: 'o RagnaForge avisa e remove das builds', ids: [r.id] });
    }
  }
  const regrasVistas = new Set<string>();
  for (const g of cmp.regras as { arquivo: string; chave: string }[]) {
    const k = `${g.arquivo}.${g.chave}`;
    regrasVistas.add(k);
    // todas as diferenças (sem o corte do relatório técnico)
    const campos = leafDiff(oldD[g.arquivo]?.[g.chave], newD[g.arquivo]?.[g.chave], '') as { campo: string; antes: unknown; depois: unknown }[];
    const removida = campos.every((f) => f.depois === undefined || f.depois === null);
    const marcador = Object.entries(MARKER_RULES).find(([, r]) => r === k)?.[0];
    const confirmada = marcador && opts.code?.mudancas.some((x) => x.tipo === 'regra-removida' && x.campo === marcador);
    const nome = ruleLabel(k);
    const medida: Medida = { campos: [g.chave] };
    itens.push({
      area: 'regras', tipo: 'regra', nome, titulo: `${nome.charAt(0).toUpperCase() + nome.slice(1)}: ${removida ? 'removido pelo jogo' : 'alterado'}`,
      explicacao: removida ? `O jogo removeu o ${nome}.` : `O jogo alterou o ${nome}.`,
      detalhes: [
        ...campos.map((f) => `${f.campo ? `${f.campo.replace(/^\./, '')}: ` : ''}${fmtVal(f.antes)} → ${fmtVal(f.depois)}`),
        ...(confirmada ? ['confirmado no código do jogo'] : []),
      ],
      medida, ...sup(medida, true, 'regra do jogo alterada: aguarda revisão'),
    });
  }
  // mudanças de código (mecânica) por domínio
  const porDominio = new Map<string, CodeDiff['mudancas']>();
  for (const x of opts.code?.mudancas ?? []) {
    if (x.tipo === 'regra-removida' || x.tipo === 'regra-nova') { const r = MARKER_RULES[x.campo]; if (r && regrasVistas.has(r)) continue; }
    porDominio.set(x.dominio, [...(porDominio.get(x.dominio) ?? []), x]);
  }
  for (const [dom, list] of porDominio) {
    const fora = DOMINIOS_FORA.has(dom) && !engineModela(engine, dom);
    const det = list.map((x) => {
      const onde = x.aplicadoEm?.length ? `, aplicado em: ${x.aplicadoEm.map((d) => (DOMAIN_LABELS[d] ?? d).toLowerCase()).join(', ')}` : '';
      if (x.tipo === 'campo-novo') return `campo novo: ${label(x.campo)}${onde}`;
      if (x.tipo === 'passa-a-usar') return `passa a considerar: ${label(x.campo)}${onde}`;
      if (x.tipo === 'campo-removido') return `deixa de existir: ${label(x.campo)}`;
      if (x.tipo === 'regra-removida') return `regra removida: ${label(x.campo)}`;
      return `regra nova: ${label(x.campo)}`;
    });
    // o domínio fica gravado: quando o RagnaForge passar a modelar o sistema, o suporte é medido de novo
    const medida: Medida = { dominio: dom, campos: list.filter((x) => x.tipo === 'campo-novo' || x.tipo === 'passa-a-usar').map((x) => x.campo) };
    itens.push({
      area: 'mecânica', tipo: 'mecanica', nome: DOMAIN_LABELS[dom] ?? dom, titulo: `${DOMAIN_LABELS[dom] ?? dom}: mudança no cálculo do jogo`, detalhes: det,
      explicacao: explicarMecanica(dom, list),
      medida, ...sup(medida, !fora, 'mudança de fórmula aguarda revisão'),
    });
  }
  if (opts.codigoMudou && !opts.code) itens.push({ area: 'mecânica', tipo: 'mecanica', titulo: 'Código de cálculo do jogo alterado', detalhes: ['detalhes indisponíveis (bundle anterior não guardado)'], suporte: 'em-revisao', motivoSuporte: 'aguarda revisão', medida: {} });
  if (!itens.length) return null;
  ordenar(itens);
  // chave única de cada item (endereço próprio do item)
  const usadas = new Set<string>();
  for (const it of itens) {
    const base = `${it.tipo}-${slug(it.ids?.[0] ?? it.nome ?? it.titulo)}`;
    let k = base, n = 2;
    while (usadas.has(k)) k = `${base}-${n++}`;
    usadas.add(k);
    it.chave = k;
  }
  const dia = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(opts.data));
  return {
    id: `dados-${opts.dados}`, tipo: 'dados', data: opts.data, titulo: `Atualização do RagnaIdle de ${dia}`, resumo: resumir(itens),
    itens, dados: opts.dados, dadosAnteriores: opts.dadosAnteriores ?? null, bundle: opts.bundle ?? null, origem: opts.origem,
    revisao: opts.revisado ? 'revisada' : 'pendente',
  };
}

/**
 * Revisão de uma atualização B APROVADA (merge na main): mede de novo o suporte de cada item no motor atual (o que
 * foi validado e publicado). Só itens "em revisão"; o resto já foi medido. Devolve a novidade revisada.
 */
export function revisarNovidade(n: Novidade, engineSrc: string): Novidade {
  if (n.revisao !== 'pendente') return n;
  const itens = n.itens.map((i) => (i.suporte === 'em-revisao' ? { ...i, ...medirSuporte(i.medida ?? {}, engineSrc) } : i));
  return { ...n, itens, resumo: resumir(itens), revisao: 'revisada', origem: `${n.origem.replace(/ \(aguardando revisão\)$/, '')} · revisada e aprovada` };
}

/**
 * Mecânica antes "ainda não calculada" que o RagnaForge passou a calcular (motor validado): o item muda para
 * "calculado", com a versão do RagnaForge em que isso aconteceu. Data, título e textos do anúncio ficam como
 * estavam; nenhum anúncio novo do jogo é criado (a implementação é melhoria do RagnaForge, no changelog dele).
 */
export function atualizarSuporte(n: Novidade, engineSrc: string, versao: string, agora: string): Novidade {
  let mudou = false;
  const itens = n.itens.map((i) => {
    if (i.suporte !== 'nao-suportado' || !i.medida) return i;
    const m: Medida = { ...i.medida, dominio: i.medida.dominio ?? (i.medida.fora ? dominioPorNome(i.nome) : undefined) };
    if (medirSuporte(m, engineSrc).suporte !== 'suportado') return i;
    mudou = true;
    return { ...i, suporte: 'suportado' as Suporte, motivoSuporte: `agora calculado pelo RagnaForge (v${versao})`, suportadoDesde: { versao, data: agora } };
  });
  return mudou ? { ...n, itens, resumo: resumir(itens) } : n;
}

/** acrescenta (ou substitui pelo id) a novidade no histórico; conteúdo repetido não entra */
export function addNovidade(dir: string, n: Novidade): { gravada: boolean; duplicadaDe?: string } {
  return upsert(dir, n);
}
/** revisa todas as novidades pendentes do histórico (usado na publicação da main) */
export function revisarHistorico(dir: string, engineSrc: string, versao?: string, agora = new Date().toISOString()): string[] {
  const all = readAll(dir) as Novidade[];
  const ids: string[] = [];
  const novo = all.map((n) => {
    let x = revisarNovidade(n, engineSrc);
    // mecânicas antes não calculadas que o motor validado passou a calcular
    if (versao && x.tipo === 'dados') x = atualizarSuporte(x, engineSrc, versao, agora);
    if (x !== n) ids.push(n.id);
    return x;
  });
  if (ids.length) writeAll(dir, novo);
  return ids;
}
