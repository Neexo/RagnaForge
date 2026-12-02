// Exporta a build (ou a party) como PNG, desenhada num canvas a partir dos dados (nada de captura de tela),
// depois que logo, sprites, ícones e fontes terminaram de carregar.
//
// Layout (referência visual do autor, não publicada): cabeçalho com logo, classe e selos; três colunas
// (personagem/arquétipo/desempenho · equipamentos · atributos/habilidades/ficha) e rodapé. Toda altura vem
// do conteúdo medido (sem altura fixa): cada bloco mede suas linhas, a imagem tem a altura da coluna mais
// alta e o último bloco de cada coluna se estende até lá (sem buracos entre colunas). Textos longos quebram
// linha em vez de ganhar reticências.
// A imagem tem identidade própria (escura e dourada, como a referência) e NÃO depende do tema da interface.
import { gd } from '../engine/data';
import { classOf, type BuildState, type Evaluation } from '../engine/build';
import { equipped, STAT_KEYS } from '../engine/rules';
import { spriteSet, DEFAULT_LOOK } from '../engine/sprites';
import { loadSpriteSet, drawCharacter } from '../components/Character';
import type { IconManifest } from '../components/common';
import { compact, fmt, fmt1, mult, pct, RARITY, SLOT_LABEL, STAT_LABEL } from './format';
import type { EquipSlot, Gem } from '../types/game';
import { gemAegis, gemLineText, gemTypeOfItem } from '../engine/gems';
import { AGI_MIN, agiOfBuild } from '../engine/agiRule';

const BASE = import.meta.env.BASE_URL;
const C = {
  bg: '#0f0d0a', panel: '#17140f', panel2: '#1c1813', line: '#3a3226', frame: '#8a6a3f', gold: '#e2b25c', goldHi: '#f3d28c',
  goldDim: '#a5874f', text: '#ece2cc', muted: '#c2b69c', faint: '#9c917c', pill: '#221d16',
  r: { common: '#a8a090', uncommon: '#78c06f', rare: '#6ea2e0', epic: '#b98be6', legendary: '#f09a3e', mythic: '#ee6683' } as Record<string, string>,
};
const SERIF = "'Cinzel', Georgia, serif";
const SANS = "'Segoe UI', system-ui, -apple-system, Roboto, sans-serif";
const SLOTS: EquipSlot[] = ['rightHand', 'leftHand', 'headTop', 'headMid', 'headLow', 'armor', 'garment', 'shoes', 'acc1', 'acc2'];

const imgCache = new Map<string, Promise<HTMLImageElement | null>>();
function loadImg(url: string): Promise<HTMLImageElement | null> {
  let p = imgCache.get(url);
  if (!p) {
    p = new Promise((res) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => res(null);
      i.src = url;
    });
    imgCache.set(url, p);
  }
  return p;
}
const uiIcon = (name: string, icons: IconManifest) => (icons.ui.has(name) ? loadImg(`${BASE}assets/ui/${name}.png`) : Promise.resolve(null));

type Ctx = CanvasRenderingContext2D;
interface TOpts { size?: number; font?: string; weight?: number; color?: string; align?: CanvasTextAlign }
const setFont = (ctx: Ctx, o: TOpts) => { ctx.font = `${o.weight ?? 400} ${o.size ?? 18}px ${o.font ?? SANS}`; };
function text(ctx: Ctx, s: string, x: number, y: number, o: TOpts = {}) {
  setFont(ctx, o);
  ctx.fillStyle = o.color ?? C.text;
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(s, x, y);
  return ctx.measureText(s).width;
}
/** quebra em linhas que cabem em maxW (por palavra; palavra maior que a linha é quebrada por caractere) */
function wrap(ctx: Ctx, s: string, maxW: number, o: TOpts = {}): string[] {
  setFont(ctx, o);
  const out: string[] = [];
  let cur = '';
  for (const word of s.split(/\s+/).filter(Boolean)) {
    const t = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(t).width <= maxW) { cur = t; continue; }
    if (cur) out.push(cur);
    if (ctx.measureText(word).width <= maxW) { cur = word; continue; }
    let piece = '';
    for (const ch of word) {
      if (ctx.measureText(piece + ch).width > maxW && piece) { out.push(piece); piece = ch; } else piece += ch;
    }
    cur = piece;
  }
  if (cur) out.push(cur);
  return out.length ? out : [''];
}
function rrect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function panel(ctx: Ctx, x: number, y: number, w: number, h: number) {
  rrect(ctx, x, y, w, h, 12);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, C.panel2);
  g.addColorStop(1, C.panel);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}
const HEAD_H = 46;
/** título do bloco: ícone original + texto em dourado + linha */
function heading(ctx: Ctx, s: string, x: number, y: number, w: number, icon: HTMLImageElement | null, extra?: string) {
  let tx = x + 18;
  if (icon) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(icon, x + 16, y + 12, 24, 24);
    tx = x + 50;
  }
  const tw = text(ctx, s.toUpperCase(), tx, y + 32, { size: 21, weight: 700, color: C.gold });
  if (extra) text(ctx, extra, tx + tw + 10, y + 32, { size: 17, weight: 600, color: C.goldDim });
  ctx.strokeStyle = C.line;
  ctx.beginPath();
  ctx.moveTo(x + 14, y + HEAD_H);
  ctx.lineTo(x + w - 14, y + HEAD_H);
  ctx.stroke();
}
function sep(ctx: Ctx, x1: number, x2: number, y: number) {
  ctx.strokeStyle = 'rgba(90, 76, 54, 0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();
}
function background(ctx: Ctx, w: number, h: number) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w / 2, h * 0.3, 40, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, 'rgba(60, 46, 26, 0.35)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = C.frame;
  ctx.lineWidth = 2;
  ctx.strokeRect(8, 8, w - 16, h - 16);
  for (const [x, y] of [[8, 8], [w - 8, 8], [8, h - 8], [w - 8, h - 8]]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = C.gold;
    ctx.fillRect(-5, -5, 10, 10);
    ctx.restore();
  }
}
function pill(ctx: Ctx, s: string, x: number, y: number, h = 50) {
  setFont(ctx, { size: 24, weight: 600 });
  const w = ctx.measureText(s).width + 44;
  rrect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = C.pill;
  ctx.fill();
  ctx.strokeStyle = C.goldDim;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  text(ctx, s, x + 22, y + h / 2 + 9, { size: 24, weight: 600, color: C.text });
  return w;
}
const initials = (name: string) => name.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

async function iconFor(aegis: string, icons: IconManifest) {
  const it = gd().items.equip[aegis];
  const card = gd().items.cards[aegis];
  const icon = it?.icon ?? card?.icon;
  const has = icon && (card ? icons.cards : icons.items).has(icon);
  return has ? loadImg(`${BASE}assets/${card ? 'cards' : 'items'}/${icon}.png`) : null;
}
async function skillIcon(id: string, icons: IconManifest) {
  const f = gd().skills.iconFor[id];
  return f && icons.skills.has(f) ? loadImg(`${BASE}assets/skills/${f}.png`) : null;
}
function gemImgs(p: BuildState['eq'][EquipSlot]): Promise<(HTMLImageElement | null)[]> {
  const t = p ? gemTypeOfItem(p.aegis) : null;
  return Promise.all((p?.gemas ?? []).map((g) => (t ? loadImg(`${BASE}assets/gems/${gemAegis(t, g.r)}.png`) : Promise.resolve(null))));
}
function drawGem(ctx: Ctx, img: HTMLImageElement | null, x: number, y: number, s: number, rarity: string) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + s / 2, y + s / 2, s / 2, 0, Math.PI * 2);
  ctx.fillStyle = '#120f0b';
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, s / 11);
  ctx.strokeStyle = C.r[rarity] ?? C.line;
  ctx.stroke();
  if (img) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, x + s * 0.12, y + s * 0.12, s * 0.76, s * 0.76);
  }
  ctx.restore();
}
function drawGemBadges(ctx: Ctx, imgs: (HTMLImageElement | null)[], gems: Gem[] | undefined, x: number, y: number, size: number) {
  const g = gems ?? [];
  const d = Math.round(size * 0.38);
  g.forEach((gem, k) => drawGem(ctx, imgs[k] ?? null, x + size - d * (g.length - k) + 5, y - 5, d, gem.r));
}
function drawIcon(ctx: Ctx, img: HTMLImageElement | null, x: number, y: number, s: number, rarity: string, label: string) {
  rrect(ctx, x, y, s, s, 6);
  ctx.fillStyle = '#120f0b';
  ctx.fill();
  ctx.strokeStyle = C.r[rarity] ?? C.r.common;
  ctx.lineWidth = 2;
  ctx.stroke();
  if (img) {
    ctx.imageSmoothingEnabled = false;
    const k = Math.min((s - 8) / img.width, (s - 8) / img.height);
    ctx.drawImage(img, x + (s - img.width * k) / 2, y + (s - img.height * k) / 2, img.width * k, img.height * k);
  } else if (label) text(ctx, initials(label), x + s / 2, y + s / 2 + 7, { size: s * 0.32, align: 'center', color: C.muted, weight: 700 });
}

// ---------------------------------------------------------------------------
// Indicadores mostrados na imagem
// ---------------------------------------------------------------------------
export interface ImageIndicators {
  objective: string;
  rows: { label: string; value: string; est?: boolean }[];
}
export function indicatorsFor(ev: Evaluation, objective: string, m: { dpsBoss: number; ehp: number; ehpMag: number }): ImageIndicators['rows'] {
  const x = ev.extra;
  const all: Record<string, { label: string; value: string; est?: boolean }> = {
    dps: { label: 'DPS estimado', value: compact(ev.fight.dps) },
    boss: { label: 'DPS contra chefe', value: compact(m.dpsBoss) },
    hp: { label: 'HP máximo', value: compact(ev.layers.total.maxHp) },
    ehp: { label: 'Vida efetiva (físico)', value: compact(m.ehp) },
    ehpMag: { label: 'Vida efetiva (mágico)', value: compact(m.ehpMag) },
    pot: { label: 'Potência de buff', value: mult(x.potency) },
    heal: { label: 'Cura/s', value: compact(x.healEstimate), est: true },
    crit: { label: 'Crítico', value: pct(ev.ind.com.crit) },
    cdr: { label: 'Redução de recarga', value: pct(ev.ind.com.cdr) },
    red: { label: 'Redução de dano', value: pct(x.dmgRed) },
    speed: { label: 'Vel. de movimento', value: fmt1(ev.sheet.speed) },
  };
  const order: Record<string, string[]> = {
    dps: ['dps', 'boss', 'crit', 'cdr', 'hp', 'speed'],
    hibrido: ['dps', 'pot', 'boss', 'cdr', 'hp', 'speed'],
    suporte: ['pot', 'cdr', 'dps', 'ehp', 'hp', 'speed'],
    cura: ['heal', 'pot', 'cdr', 'ehp', 'hp', 'dps'],
    tanque: ['ehp', 'ehpMag', 'hp', 'red', 'dps', 'speed'],
  };
  return (order[objective] ?? order.dps).map((k) => all[k]);
}

// ---------------------------------------------------------------------------
// Blocos medidos: cada bloco sabe a própria altura e desenha a partir de (x, y)
// ---------------------------------------------------------------------------
interface Block { h: number; draw: (x: number, y: number, h: number) => void }
const PAD = 18;
const GAP = 16;
const ROW = 36; // linha de tabela

/** blocos de uma coluna, um embaixo do outro; o último cresce até a altura total */
function column(ctx: Ctx, blocks: Block[], x: number, y: number, total: number) {
  let yy = y;
  blocks.forEach((b, i) => {
    const h = i === blocks.length - 1 ? Math.max(b.h, y + total - yy) : b.h;
    b.draw(x, yy, h);
    yy += h + GAP;
  });
}
const colHeight = (blocks: Block[]) => blocks.reduce((s, b) => s + b.h, 0) + GAP * Math.max(0, blocks.length - 1);

/** tabela chave → valor (1 ou 2 colunas) */
function kvBlock(ctx: Ctx, w: number, title: string, icon: HTMLImageElement | null, rows: { label: string; value: string; strong?: boolean }[], cols: 1 | 2, extra?: string): Block {
  const per = Math.ceil(rows.length / cols);
  const h = HEAD_H + 10 + per * ROW + 8;
  return {
    h,
    draw: (x, y, hh) => {
      panel(ctx, x, y, w, hh);
      heading(ctx, title, x, y, w, icon, extra);
      const cw = (w - PAD * 2 - (cols - 1) * 28) / cols;
      rows.forEach((r, i) => {
        const c = Math.floor(i / per), k = i % per;
        const cx = x + PAD + c * (cw + 28);
        const yy = y + HEAD_H + 10 + k * ROW + 25;
        text(ctx, r.label, cx, yy, { size: 19, color: C.muted });
        text(ctx, r.value, cx + cw, yy, { size: r.strong ? 21 : 19, weight: 700, color: r.strong ? C.goldHi : C.text, align: 'right' });
        if (k < per - 1) sep(ctx, cx, cx + cw, yy + 11);
      });
      if (cols === 2) {
        ctx.strokeStyle = C.line;
        ctx.beginPath();
        ctx.moveTo(x + PAD + cw + 14, y + HEAD_H + 14);
        ctx.lineTo(x + PAD + cw + 14, y + HEAD_H + 10 + per * ROW);
        ctx.stroke();
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------
export interface BuildImageOpts {
  b: BuildState;
  ev: Evaluation;
  mode: 'resumo' | 'completa';
  objectiveName: string;
  indicators: ImageIndicators['rows'];
  icons: IconManifest;
}

const shortCard = (c: string) => (gd().items.cards[c]?.name ?? c).replace(/^Carta (d[aoe]s? )?/i, '');

export async function renderBuildImage(o: BuildImageOpts): Promise<HTMLCanvasElement> {
  const { b, ev, mode, icons } = o;
  const full = mode === 'completa';
  const hero = ev.hero;
  const skills = { core: equipped(hero, 'core'), support: equipped(hero, 'support'), passive: equipped(hero, 'passive') };
  const skList = [...skills.core, ...skills.support, ...skills.passive];
  // carrega tudo antes de desenhar
  const [logo, set, eqIcons, skIcons, cardIcons, gemIcons, ui] = await Promise.all([
    loadImg(`${BASE}brand/logo-export.png`),
    icons.sprites ? loadSpriteSet(spriteSet(hero, b.look ?? DEFAULT_LOOK)) : Promise.resolve(null),
    Promise.all(SLOTS.map((s) => (b.eq[s] ? iconFor(b.eq[s]!.aegis, icons) : Promise.resolve(null)))),
    Promise.all(skList.map((id) => skillIcon(id, icons))),
    Promise.all(SLOTS.map((s) => Promise.all((b.eq[s]?.cards ?? []).map((c) => iconFor(c, icons))))),
    Promise.all(SLOTS.map((s) => gemImgs(b.eq[s]))),
    Promise.all(['espadas-cruzadas', 'pergaminho', 'livro', 'nota', 'estrela', 'grafico-alta', 'raio', 'comida'].map((n) => uiIcon(n, icons))),
  ]);
  await (document.fonts?.ready ?? Promise.resolve());
  const [icEq, icAttr, icSk, icSheet, icArq, icPerf, icAgi, icExtra] = ui;
  const skIcon = new Map(skList.map((id, i) => [id, skIcons[i]]));

  const W = full ? 1840 : 1536;
  const M = 30; // margem externa
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d')!;
  const wL = full ? 360 : 340;
  const wR = full ? 540 : 560;
  const wM = W - M * 2 - wL - wR - GAP * 2;

  // ---- coluna esquerda: personagem, arquétipo, desempenho (+ AGI e extras na completa)
  const valid = ev.arch.filter((a) => a.ok);
  const win = (b.arq ? valid.find((a) => a.key === b.arq) : undefined) ?? [...valid].sort((p, q) => q.valor - p.valor)[0];
  const left: Block[] = [];
  const spriteH = full ? 330 : 310;
  left.push({
    h: spriteH,
    draw: (x, y, h) => {
      panel(ctx, x, y, wL, h);
      if (set) drawCharacter(ctx, set, x + wL / 2, y + h - 34, Math.min(wL, h) * 1.2, 3.4, 0);
      else text(ctx, 'sprite indisponível', x + wL / 2, y + h / 2, { align: 'center', color: C.faint });
    },
  });
  const arqRows = full ? ev.arch.filter((a) => a.ok && a !== win).slice(0, 4) : [];
  left.push({
    h: HEAD_H + 54 + arqRows.length * 30,
    draw: (x, y, h) => {
      panel(ctx, x, y, wL, h);
      heading(ctx, 'Arquétipo', x, y, wL, icArq);
      if (win) {
        text(ctx, win.nome, x + PAD, y + HEAD_H + 38, { size: 24, weight: 700, color: C.text });
        text(ctx, mult(win.mult), x + wL - PAD, y + HEAD_H + 38, { size: 24, weight: 700, color: C.goldHi, align: 'right' });
      } else text(ctx, 'nenhum ativo', x + PAD, y + HEAD_H + 38, { size: 22, color: C.faint });
      arqRows.forEach((a, i) => {
        const yy = y + HEAD_H + 70 + i * 30;
        text(ctx, `${a.nome} (válido)`, x + PAD, yy, { size: 17, color: C.muted });
        text(ctx, mult(a.mult), x + wL - PAD, yy, { size: 17, weight: 600, color: C.text, align: 'right' });
      });
    },
  });
  left.push(kvBlock(ctx, wL, 'Desempenho', icPerf, o.indicators.map((r, i) => ({ label: r.label + (r.est ? ' (est.)' : ''), value: r.value, strong: i === 0 })), 1));
  if (full) {
    const a = agiOfBuild(b, true);
    left.push(kvBlock(ctx, wL, 'AGI', icAgi, [
      { label: 'AGI base', value: fmt(a.base) },
      { label: 'Equip. até +15', value: fmt(a.equip) },
      { label: 'AGI válida (regra)', value: `${fmt(a.valid)} / ${AGI_MIN}`, strong: true },
      { label: 'AGI total (ficha)', value: fmt(Math.round(a.total ?? 0)) },
      { label: 'Vel. de movimento', value: fmt1(a.speed ?? 0) },
    ], 1));
    const extras: string[] = [];
    if (b.com.length) extras.push(`Comidas: ${b.com.map((c) => gd().foods.foods[c]?.desc?.split(':')[0] ?? c).join(', ')}`);
    const ascN = Object.values(b.asc ?? {}).filter((v) => v > 0).length;
    if (ascN) extras.push(`Ascensão: ${ascN} nó(s) de combate`);
    if (b.cia?.homun) extras.push(`Homúnculo: ${b.cia.homun.species} Nv ${b.cia.homun.lv}`);
    if (b.cia?.elem) extras.push(`Elemental: ${b.cia.elem}`);
    if (b.cia?.turret) extras.push(`Torreta: ${b.cia.turret}`);
    if (b.ramo) extras.push(`Ramo: ${b.ramo}`);
    extras.push(`Gênero: ${b.gender === 'f' ? 'Feminino' : 'Masculino'}`);
    const lines = extras.flatMap((e) => wrap(ctx, e, wL - PAD * 2, { size: 17 }));
    left.push({
      h: HEAD_H + 16 + lines.length * 26,
      draw: (x, y, h) => {
        panel(ctx, x, y, wL, h);
        heading(ctx, 'Configuração', x, y, wL, icExtra);
        lines.forEach((l, i) => text(ctx, l, x + PAD, y + HEAD_H + 30 + i * 26, { size: 17, color: C.muted }));
      },
    });
  }

  // ---- coluna do meio: equipamentos (uma linha por peça; completa: cartas, marcos e todas as linhas das gemas)
  const pieces = SLOTS.map((s) => b.eq[s]);
  const refs = new Set(pieces.filter(Boolean).map((p) => `${p!.refino}|${p!.estrelas}`));
  const uniform = refs.size === 1 ? [...refs][0].split('|') : null;
  const ICON = full ? 58 : 54;
  // coluna do nome: depois do rótulo do slot mais largo (medido)
  setFont(ctx, { size: 18 });
  const labW = Math.max(...SLOTS.map((s) => ctx.measureText(SLOT_LABEL[s]).width));
  const tx = ICON + 16 + Math.ceil(labW) + 16;
  const nameW = wM - PAD * 2 - tx - (uniform ? 0 : 96);
  interface EqRow { h: number; lines: { s: string; size: number; color: string; weight?: number; kind?: 'gem'; gem?: Gem; gi?: number; cards?: boolean }[] }
  const eqRows: EqRow[] = SLOTS.map((s, i) => {
    const p = pieces[i];
    const it = p ? gd().items.equip[p.aegis] : undefined;
    const lines: EqRow['lines'] = [];
    if (!p || !it) {
      const twoHand = s === 'leftHand' && b.eq.rightHand && gd().items.equip[b.eq.rightHand.aegis]?.loc === 'Both_Hand';
      lines.push({ s: twoHand ? 'duas mãos' : 'vazio', size: 20, color: C.faint });
      return { h: Math.max(ICON, 34) + 14, lines };
    }
    for (const l of wrap(ctx, it.name, nameW, { size: 22, weight: 700 })) lines.push({ s: l, size: 22, color: C.r[it.rarity] ?? C.text, weight: 700 });
    if (full) {
      const cardTxt = p.cards.length ? p.cards.map((c) => gd().items.cards[c]?.name ?? c).join(', ') : it.slots ? `${it.slots} encaixe(s) vazio(s)` : 'sem encaixe de carta';
      for (const l of wrap(ctx, cardTxt, nameW - p.cards.length * 30, { size: 17 })) lines.push({ s: l, size: 17, color: C.muted, cards: true });
      const marks = (p.marcos ?? []).filter(Boolean).map((m) => gd().game.awaken.traits[m]?.label ?? m);
      const meta = `${RARITY[it.rarity] ?? it.rarity}${uniform ? '' : ` · +${p.refino} ★${p.estrelas}`}${marks.length ? ` · Marcos: ${marks.join(' · ')}` : ''}`;
      for (const l of wrap(ctx, meta, nameW, { size: 16 })) lines.push({ s: l, size: 16, color: C.goldDim });
      (p.gemas ?? []).forEach((g, k) => {
        const t = `${RARITY[g.r]}: ${g.l.map(gemLineText).join(' · ') || 'sem linhas'}`;
        wrap(ctx, t, nameW - 30, { size: 16 }).forEach((l, j) => lines.push({ s: l, size: 16, color: C.r[g.r] ?? C.muted, kind: 'gem', gem: j === 0 ? g : undefined, gi: k }));
      });
    } else {
      const sub: string[] = [];
      if (p.cards.length) sub.push(p.cards.map(shortCard).join(' • '));
      if (p.gemas?.length) {
        const byR = new Map<string, number>();
        for (const g of p.gemas) byR.set(g.r, (byR.get(g.r) ?? 0) + 1);
        sub.push([...byR].map(([r, k]) => `${k} gema${k > 1 ? 's' : ''} ${(RARITY[r] ?? r).toLowerCase()}${k > 1 ? 's' : ''}`).join(', '));
      }
      if (!uniform) sub.push(`+${p.refino} ★${p.estrelas}`);
      for (const l of wrap(ctx, sub.join(' · ') || RARITY[it.rarity] || '', nameW, { size: 17 })) lines.push({ s: l, size: 17, color: C.muted });
    }
    const h = lines.reduce((sum, l) => sum + (l.size >= 22 ? 28 : 23), 0) + 16;
    return { h: Math.max(ICON + 14, h), lines };
  });
  const middle: Block[] = [{
    h: HEAD_H + 8 + eqRows.reduce((s, r) => s + r.h, 0) + 6,
    draw: (x, y, h) => {
      panel(ctx, x, y, wM, h);
      heading(ctx, 'Equipamentos', x, y, wM, icEq, uniform ? `(+${uniform[0]} ★${uniform[1]})` : undefined);
      let yy = y + HEAD_H + 8;
      eqRows.forEach((r, i) => {
        const p = pieces[i];
        const it = p ? gd().items.equip[p.aegis] : undefined;
        const ix = x + PAD, iy = yy + 7;
        if (p && it) {
          drawIcon(ctx, eqIcons[i], ix, iy, ICON, it.rarity, it.name);
          if (p.gemas?.length) drawGemBadges(ctx, gemIcons[i], p.gemas, ix, iy, ICON);
        } else {
          rrect(ctx, ix, iy, ICON, ICON, 6);
          ctx.strokeStyle = C.line;
          ctx.setLineDash([4, 4]);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        text(ctx, SLOT_LABEL[SLOTS[i]], ix + ICON + 16, yy + 32, { size: 18, color: C.muted });
        let ly = yy + 4;
        let cardDrawn = false;
        for (const l of r.lines) {
          const step = l.size >= 22 ? 28 : 23;
          ly += step;
          let lx = x + PAD + tx;
          if (l.cards && !cardDrawn && p) {
            cardDrawn = true;
            (cardIcons[i] ?? []).forEach((img, k) => {
              drawIcon(ctx, img, lx, ly - 18, 24, gd().items.cards[p.cards[k]]?.rarity ?? 'common', '');
              lx += 30;
            });
          } else if (l.cards) lx += (p?.cards.length ?? 0) * 30;
          if (l.kind === 'gem') {
            if (l.gem) drawGem(ctx, gemIcons[i][l.gi!] ?? null, lx, ly - 18, 22, l.gem.r);
            lx += 30;
          }
          text(ctx, l.s, lx, ly, { size: l.size, color: l.color, weight: l.weight });
        }
        if (p && !uniform) text(ctx, `+${p.refino} ★${p.estrelas}`, x + wM - PAD, yy + 32, { size: 19, weight: 700, color: C.gold, align: 'right' });
        yy += r.h;
        if (i < eqRows.length - 1) sep(ctx, x + PAD + ICON + 12, x + wM - PAD, yy);
      });
    },
  }];

  // ---- coluna direita: atributos, habilidades, ficha
  const st = ev.budget.stats;
  const right: Block[] = [];
  right.push({
    h: HEAD_H + 10 + 2 * 40 + 6,
    draw: (x, y, h) => {
      panel(ctx, x, y, wR, h);
      heading(ctx, 'Atributos', x, y, wR, icAttr);
      const cw = (wR - PAD * 2) / 3;
      STAT_KEYS.forEach((k, i) => {
        const c = i % 3, r = Math.floor(i / 3);
        const xx = x + PAD + c * cw;
        const yy = y + HEAD_H + 38 + r * 40;
        text(ctx, STAT_LABEL[k] ?? k.toUpperCase(), xx + 4, yy, { size: 20, color: C.muted });
        text(ctx, fmt(st[k]), xx + cw - 18, yy, { size: 22, weight: 700, align: 'right' });
      });
    },
  });
  // habilidades: 3 por linha, nome quebrando em até 2 linhas (sem reticências)
  const skW = (wR - PAD * 2) / 3;
  const groups = ([['core', 'Core'], ['support', 'Suporte'], ['passive', 'Passivas']] as const).map(([k, label]) => {
    const list = skills[k];
    const cells = list.map((id) => ({ id, name: wrap(ctx, gd().skillById[id]?.name ?? id, skW - 60, { size: 17, weight: 600 }) }));
    const rows = Math.max(1, Math.ceil(cells.length / 3));
    const cellH = Math.max(52, ...cells.map((c) => c.name.length * 20 + 24));
    return { label, cells, h: 30 + rows * cellH + 8, cellH };
  });
  right.push({
    h: HEAD_H + 6 + groups.reduce((s, g) => s + g.h, 0),
    draw: (x, y, h) => {
      panel(ctx, x, y, wR, h);
      heading(ctx, 'Habilidades', x, y, wR, icSk);
      let yy = y + HEAD_H + 6;
      groups.forEach((g, gi) => {
        text(ctx, g.label, x + PAD, yy + 24, { size: 19, weight: 700, color: C.gold });
        if (!g.cells.length) text(ctx, 'nenhuma', x + PAD + 120, yy + 24, { size: 17, color: C.faint });
        g.cells.forEach((c, i) => {
          const cx = x + PAD + (i % 3) * skW, cy = yy + 32 + Math.floor(i / 3) * g.cellH;
          drawIcon(ctx, skIcon.get(c.id) ?? null, cx, cy, 46, 'common', c.name.join(' '));
          c.name.forEach((l, k) => text(ctx, l, cx + 54, cy + 18 + k * 20, { size: 17, weight: 600 }));
          text(ctx, `Nv ${hero.loadout.levels[c.id] ?? 0}`, cx + 54, cy + 18 + c.name.length * 20, { size: 15, color: C.faint });
        });
        yy += g.h;
        if (gi < groups.length - 1) sep(ctx, x + PAD, x + wR - PAD, yy - 4);
      });
    },
  });
  const T = ev.layers.total;
  const x = ev.extra;
  const sheetMain: { label: string; value: string }[] = [
    { label: 'HP', value: fmt(T.maxHp) }, { label: 'SP', value: fmt(T.maxSp) }, { label: 'ATK', value: fmt(T.atk) }, { label: 'MATK', value: fmt(T.matk) },
    { label: 'DEF', value: fmt(T.def) }, { label: 'MDEF', value: fmt(T.mdef) },
    { label: 'Acerto / Esq.', value: `${fmt(T.hit)} / ${fmt(T.flee)}` }, { label: 'Int. de ataque', value: `${fmt(ev.sheet.interval)} ms` },
    { label: 'Red. de recarga', value: pct(ev.ind.com.cdr) }, { label: 'Pen. DEF / MDEF', value: `${pct(x.pierceDef)} / ${pct(x.pierceMag)}` },
    { label: 'Potência de buff', value: mult(x.potency) }, { label: 'Regen. de SP', value: `${fmt1(x.spSupply)}/s` },
  ];
  const sheetFull = full ? [
    ...sheetMain,
    { label: 'Crítico', value: `${pct(ev.ind.com.crit)} ${mult(ev.ind.com.critDmg)}` }, { label: 'Red. de dano', value: pct(x.dmgRed) },
    { label: 'Cura/s (est.)', value: compact(x.healEstimate) }, { label: 'Vel. de movimento', value: fmt1(ev.sheet.speed) },
  ] : sheetMain;
  right.push(kvBlock(ctx, wR, 'Ficha', icSheet, sheetFull, 2, full ? undefined : '(principais)'));
  if (full && ev.perSkill.length) {
    right.push(kvBlock(ctx, wR, 'DPS por habilidade', icPerf, ev.perSkill.map((p) => ({ label: gd().skillById[p.id]?.name ?? p.id, value: p.preview ? compact(p.preview.porSegundo) : '-' })), 1));
  }

  // ---- dimensões pelo conteúdo
  const headH = 122;
  const top = M + headH;
  const bodyH = Math.max(colHeight(left), colHeight(middle), colHeight(right));
  const footH = 62;
  const H = top + bodyH + GAP + footH + M;
  cv.width = W;
  cv.height = H;
  background(ctx, W, H);

  // cabeçalho: logo · classe · selos
  let hx = M + 8;
  if (logo) {
    const lh = 84;
    const lw = (logo.width / logo.height) * lh;
    ctx.drawImage(logo, hx, M + 12, lw, lh);
    hx += lw + 26;
  } else hx += text(ctx, 'RagnaForge', hx, M + 74, { size: 52, font: SERIF, weight: 700, color: C.gold }) + 26;
  ctx.strokeStyle = C.line;
  ctx.beginPath();
  ctx.moveTo(hx, M + 22);
  ctx.lineTo(hx, M + 92);
  ctx.stroke();
  hx += 30;
  hx += text(ctx, hero.job, hx, M + 76, { size: 50, font: SERIF, weight: 700, color: C.goldHi }) + 34;
  hx += pill(ctx, `Nv. ${hero.baseLevel}`, hx, M + 32) + 14;
  hx += pill(ctx, `Objetivo: ${o.objectiveName}`, hx, M + 32) + 14;
  const cls = classOf(b);
  if (full && cls.nome !== hero.job) pill(ctx, cls.nome, hx, M + 32);
  sep(ctx, M, W - M, M + headH - 12);

  column(ctx, left, M, top, bodyH);
  column(ctx, middle, M + wL + GAP, top, bodyH);
  column(ctx, right, M + wL + GAP + wM + GAP, top, bodyH);

  // rodapé
  const fy = top + bodyH + GAP;
  panel(ctx, M, fy, W - M * 2, footH);
  text(ctx, 'ⓘ', M + 22, fy + 40, { size: 22, color: C.muted });
  text(ctx, 'RagnaForge · ferramenta não oficial para RagnaIdle · valores "est." são estimativas', M + 56, fy + 39, { size: 19, color: C.muted });
  text(ctx, full ? 'build completa' : 'build resumida', W - M - 22, fy + 39, { size: 17, color: C.faint, align: 'right' });
  return cv;
}

// ---------------------------------------------------------------------------
// Party (1 a 4 integrantes): mesmo estilo, cartões com altura do conteúdo
// ---------------------------------------------------------------------------
export interface PartyImageMember {
  b: BuildState;
  ev: Evaluation;
  role: string;
  lines: { label: string; value: string }[];
  gives: string[];
}
export async function renderPartyImage(o: { members: PartyImageMember[]; objectiveName: string; team: { label: string; value: string }[]; synergies: string[]; icons: IconManifest }): Promise<HTMLCanvasElement> {
  const n = o.members.length;
  const W = n === 1 ? 900 : n === 2 ? 1200 : 1600;
  const M = 30;
  const colW = (W - M * 2 - (n - 1) * GAP) / n;
  const [logo, sets, eqIcons, skIcons, ui] = await Promise.all([
    loadImg(`${BASE}brand/logo-export.png`),
    Promise.all(o.members.map((m) => (o.icons.sprites ? loadSpriteSet(spriteSet(m.ev.hero, m.b.look ?? DEFAULT_LOOK)) : Promise.resolve(null)))),
    Promise.all(o.members.map((m) => Promise.all(SLOTS.map((s) => (m.b.eq[s] ? iconFor(m.b.eq[s]!.aegis, o.icons) : Promise.resolve(null)))))),
    Promise.all(o.members.map((m) => Promise.all([...equipped(m.ev.hero, 'core'), ...equipped(m.ev.hero, 'support')].map((id) => skillIcon(id, o.icons))))),
    Promise.all(['grupo', 'trofeu', 'orbe'].map((nm) => uiIcon(nm, o.icons))),
  ]);
  const gemIcons = await Promise.all(o.members.map((m) => Promise.all(SLOTS.map((s) => gemImgs(m.b.eq[s])))));
  await (document.fonts?.ready ?? Promise.resolve());
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d')!;
  const [icParty, icTeam, icSyn] = ui;

  // medidas de cada cartão
  const inner = colW - PAD * 2;
  const eqCell = Math.min(54, (inner - 4 * 6) / 5);
  const cards = o.members.map((m, i) => {
    const job = wrap(ctx, m.ev.hero.job, inner, { size: 28, font: SERIF, weight: 700 });
    const sk = [...equipped(m.ev.hero, 'core'), ...equipped(m.ev.hero, 'support')];
    const skPer = Math.max(1, Math.floor(inner / 46));
    const gives = m.gives.length ? wrap(ctx, `Para a equipe: ${m.gives.join(', ')}`, inner, { size: 16 }) : [];
    const h = 190 + job.length * 34 + 26 + m.lines.length * 30 + 12 + 2 * (eqCell + 8) + 12 + Math.ceil(sk.length / skPer) * 46 + gives.length * 22 + 18;
    return { m, i, job, sk, skPer, gives, h };
  });
  const cardH = Math.max(...cards.map((c) => c.h));
  const teamCols = n <= 2 ? 2 : 4;
  const teamRows = Math.ceil(o.team.length / teamCols);
  const syn = o.synergies.flatMap((s) => wrap(ctx, '• ' + s, W - M * 2 - PAD * 2, { size: 17 }));
  const headH = 112;
  const teamH = HEAD_H + 10 + teamRows * ROW + 8;
  const synH = syn.length ? HEAD_H + 14 + syn.length * 25 : 0;
  const footH = 62;
  const H = M + headH + cardH + GAP + teamH + (synH ? GAP + synH : 0) + GAP + footH + M;
  cv.width = W;
  cv.height = H;
  background(ctx, W, H);

  let hx = M + 8;
  if (logo) {
    const lh = 78;
    const lw = (logo.width / logo.height) * lh;
    ctx.drawImage(logo, hx, M + 10, lw, lh);
    hx += lw + 26;
  }
  ctx.strokeStyle = C.line;
  ctx.beginPath();
  ctx.moveTo(hx, M + 18);
  ctx.lineTo(hx, M + 86);
  ctx.stroke();
  hx += 28;
  if (icParty) { ctx.imageSmoothingEnabled = false; ctx.drawImage(icParty, hx, M + 30, 36, 36); hx += 46; }
  hx += text(ctx, 'Party', hx, M + 68, { size: 46, font: SERIF, weight: 700, color: C.goldHi }) + 30;
  hx += pill(ctx, `${n} integrante${n > 1 ? 's' : ''}`, hx, M + 28, 46) + 12;
  // objetivo inteiro: no selo se couber; senão, em texto abaixo do título (nunca cortado)
  setFont(ctx, { size: 24, weight: 600 });
  const objTxt = `Objetivo: ${o.objectiveName}`;
  if (ctx.measureText(objTxt).width + 44 <= W - M - hx - 20) pill(ctx, objTxt, hx, M + 28, 46);
  else wrap(ctx, objTxt, W - M * 2 - 40, { size: 18 }).forEach((l, k) => text(ctx, l, W - M - 10, M + 18 + k * 22, { size: 18, color: C.muted, align: 'right' }));
  sep(ctx, M, W - M, M + headH - 12);

  const top = M + headH;
  for (const c of cards) {
    const x = M + c.i * (colW + GAP);
    panel(ctx, x, top, colW, cardH);
    const set = sets[c.i];
    if (set) drawCharacter(ctx, set, x + colW / 2, top + 172, Math.min(colW, 230), 2.4, 0);
    let y = top + 190;
    c.job.forEach((l, k) => text(ctx, l, x + colW / 2, y + 28 + k * 34, { size: 28, font: SERIF, weight: 700, color: C.goldHi, align: 'center' }));
    y += c.job.length * 34;
    text(ctx, `${c.m.role} · Nível ${c.m.ev.hero.baseLevel}`, x + colW / 2, y + 22, { size: 18, color: C.muted, align: 'center' });
    y += 26;
    c.m.lines.forEach((l, k) => {
      const yy = y + 26 + k * 30;
      text(ctx, l.label, x + PAD, yy, { size: 17, color: C.muted });
      text(ctx, l.value, x + colW - PAD, yy, { size: 18, weight: 700, align: 'right' });
      if (k < c.m.lines.length - 1) sep(ctx, x + PAD, x + colW - PAD, yy + 10);
    });
    y += c.m.lines.length * 30 + 12;
    SLOTS.forEach((s, k) => {
      const col = k % 5, row = Math.floor(k / 5);
      const p = c.m.b.eq[s];
      const it = p ? gd().items.equip[p.aegis] : undefined;
      const ex = x + PAD + col * (eqCell + 6), ey = y + row * (eqCell + 8);
      if (it) {
        drawIcon(ctx, eqIcons[c.i][k], ex, ey, eqCell, it.rarity, it.name);
        if (p?.gemas?.length) drawGemBadges(ctx, gemIcons[c.i][k], p.gemas, ex, ey, eqCell);
      } else {
        rrect(ctx, ex, ey, eqCell, eqCell, 6);
        ctx.strokeStyle = C.line;
        ctx.stroke();
      }
    });
    y += 2 * (eqCell + 8) + 12;
    c.sk.forEach((id, k) => {
      drawIcon(ctx, skIcons[c.i][k], x + PAD + (k % c.skPer) * 46, y + Math.floor(k / c.skPer) * 46, 40, 'common', gd().skillById[id]?.name ?? id);
    });
    y += Math.ceil(c.sk.length / c.skPer) * 46;
    c.gives.forEach((l, k) => text(ctx, l, x + PAD, y + 18 + k * 22, { size: 16, color: C.gold }));
  }

  let y = top + cardH + GAP;
  panel(ctx, M, y, W - M * 2, teamH);
  heading(ctx, 'Equipe', M, y, W - M * 2, icTeam);
  const tw = (W - M * 2 - PAD * 2) / teamCols;
  o.team.forEach((t, i) => {
    const xx = M + PAD + (i % teamCols) * tw;
    const yy = y + HEAD_H + 35 + Math.floor(i / teamCols) * ROW;
    text(ctx, t.label, xx, yy, { size: 18, color: C.muted });
    text(ctx, t.value, xx + tw - 24, yy, { size: 20, weight: 700, align: 'right' });
  });
  y += teamH + GAP;
  if (synH) {
    panel(ctx, M, y, W - M * 2, synH);
    heading(ctx, 'Sinergias', M, y, W - M * 2, icSyn);
    syn.forEach((s, i) => text(ctx, s, M + PAD, y + HEAD_H + 32 + i * 25, { size: 17, color: C.text }));
    y += synH + GAP;
  }
  panel(ctx, M, y, W - M * 2, footH);
  text(ctx, 'ⓘ', M + 22, y + 40, { size: 22, color: C.muted });
  text(ctx, 'RagnaForge · ferramenta não oficial para RagnaIdle · totais da equipe e cura são estimativas', M + 56, y + 39, { size: 19, color: C.muted });
  return cv;
}

export function downloadCanvas(cv: HTMLCanvasElement, name: string) {
  cv.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'image/png');
}
