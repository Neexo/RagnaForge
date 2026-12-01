// Exporta a build (ou a party) como PNG com composição própria, no navegador.
// Nada de captura de tela: tudo é desenhado num canvas a partir dos dados, depois
// que logo, ícones e sprites terminaram de carregar.
import { gd } from '../engine/data';
import { classOf, type BuildState, type Evaluation } from '../engine/build';
import { equipped, STAT_KEYS } from '../engine/rules';
import { spriteSet, DEFAULT_LOOK } from '../engine/sprites';
import { loadSpriteSet, drawCharacter } from '../components/Character';
import type { IconManifest } from '../components/common';
import { compact, fmt, fmt1, mult, pct, RARITY, SLOT_LABEL, STAT_LABEL } from './format';
import type { EquipSlot, Gem } from '../types/game';
import { gemAegis, gemLineText, gemTypeOfItem } from '../engine/gems';

const BASE = import.meta.env.BASE_URL;
const C = {
  bg: '#0d0b09', stone: '#1a1712', stone2: '#221e17', line: '#3b3326', lineHi: '#54472f', bronze: '#8a6a3f',
  gold: '#d6b06a', goldHi: '#ecd29a', goldDim: '#9c8150', text: '#e8ddc6', muted: '#bcb19a', faint: '#a09582',
  r: { common: '#9a9384', uncommon: '#6fae6a', rare: '#5e93cf', epic: '#a979d6', legendary: '#e0913f', mythic: '#e0566f' } as Record<string, string>,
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

type Ctx = CanvasRenderingContext2D;
function text(ctx: Ctx, s: string, x: number, y: number, o: { size?: number; font?: string; weight?: number; color?: string; align?: CanvasTextAlign; max?: number } = {}) {
  ctx.font = `${o.weight ?? 400} ${o.size ?? 18}px ${o.font ?? SANS}`;
  ctx.fillStyle = o.color ?? C.text;
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = 'alphabetic';
  let t = s;
  if (o.max && ctx.measureText(t).width > o.max) {
    while (t.length > 1 && ctx.measureText(t + '…').width > o.max) t = t.slice(0, -1);
    t += '…';
  }
  ctx.fillText(t, x, y);
  return ctx.measureText(t).width;
}
function box(ctx: Ctx, x: number, y: number, w: number, h: number, fill = C.stone, stroke = C.lineHi) {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, fill);
  g.addColorStop(1, '#100e0b');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}
function heading(ctx: Ctx, s: string, x: number, y: number, w: number) {
  text(ctx, s.toUpperCase(), x, y, { size: 17, font: SERIF, weight: 700, color: C.gold });
  ctx.strokeStyle = C.line;
  ctx.beginPath();
  ctx.moveTo(x, y + 9);
  ctx.lineTo(x + w, y + 9);
  ctx.stroke();
}
function frame(ctx: Ctx, w: number, h: number) {
  const g = ctx.createRadialGradient(w / 2, h * 0.35, 50, w / 2, h / 2, Math.max(w, h) * 0.8);
  g.addColorStop(0, '#1d1913');
  g.addColorStop(1, C.bg);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = C.bronze;
  ctx.lineWidth = 3;
  ctx.strokeRect(12, 12, w - 24, h - 24);
  ctx.strokeStyle = C.goldDim;
  ctx.lineWidth = 1;
  ctx.strokeRect(20, 20, w - 40, h - 40);
  for (const [x, y] of [[20, 20], [w - 20, 20], [20, h - 20], [w - 20, h - 20]]) {
    ctx.fillStyle = C.gold;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-6, -6, 12, 12);
    ctx.restore();
  }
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
/** ícones originais das gemas de uma peça (carregados antes de desenhar) */
function gemImgs(p: BuildState['eq'][EquipSlot]): Promise<(HTMLImageElement | null)[]> {
  const t = p ? gemTypeOfItem(p.aegis) : null;
  return Promise.all((p?.gemas ?? []).map((g) => (t ? loadImg(`${BASE}assets/gems/${gemAegis(t, g.r)}.png`) : Promise.resolve(null))));
}
/** gema: moldura redonda na cor da raridade (como na interface) */
function drawGem(ctx: Ctx, img: HTMLImageElement | null, x: number, y: number, s: number, rarity: string) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + s / 2, y + s / 2, s / 2, 0, Math.PI * 2);
  ctx.fillStyle = '#15120e';
  ctx.fill();
  ctx.lineWidth = Math.max(1, s / 12);
  ctx.strokeStyle = C.r[rarity] ?? C.lineHi;
  ctx.stroke();
  if (img) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, x + s * 0.1, y + s * 0.1, s * 0.8, s * 0.8);
  }
  ctx.restore();
}
/** selos das gemas no canto do ícone da peça */
function drawGemBadges(ctx: Ctx, imgs: (HTMLImageElement | null)[], gems: Gem[] | undefined, x: number, y: number, size: number) {
  const g = gems ?? [];
  const d = Math.round(size * 0.36);
  g.forEach((gem, k) => drawGem(ctx, imgs[k] ?? null, x + size - d * (g.length - k) + 4, y - 4, d, gem.r));
}

function drawIcon(ctx: Ctx, img: HTMLImageElement | null, x: number, y: number, s: number, rarity: string, label: string) {
  ctx.fillStyle = '#15120e';
  ctx.fillRect(x, y, s, s);
  ctx.strokeStyle = C.r[rarity] ?? C.r.common;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, s - 2, s - 2);
  if (img) {
    ctx.imageSmoothingEnabled = false;
    const k = Math.min((s - 8) / img.width, (s - 8) / img.height);
    ctx.drawImage(img, x + (s - img.width * k) / 2, y + (s - img.height * k) / 2, img.width * k, img.height * k);
  } else text(ctx, initials(label), x + s / 2, y + s / 2 + 6, { size: s * 0.32, align: 'center', color: C.muted, weight: 700 });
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

export async function renderBuildImage(o: BuildImageOpts): Promise<HTMLCanvasElement> {
  const { b, ev, mode, icons } = o;
  const full = mode === 'completa';
  const hero = ev.hero;
  const skills = { core: equipped(hero, 'core'), support: equipped(hero, 'support'), passive: equipped(hero, 'passive') };
  // carrega tudo antes de desenhar
  const [logo, set, eqIcons, skIcons, cardIcons] = await Promise.all([
    loadImg(`${BASE}brand/logo-export.png`),
    icons.sprites ? loadSpriteSet(spriteSet(hero, b.look ?? DEFAULT_LOOK)) : Promise.resolve(null),
    Promise.all(SLOTS.map((s) => (b.eq[s] ? iconFor(b.eq[s]!.aegis, icons) : Promise.resolve(null)))),
    Promise.all([...skills.core, ...skills.support, ...skills.passive].map((id) => skillIcon(id, icons))),
    full ? Promise.all(SLOTS.map((s) => Promise.all((b.eq[s]?.cards ?? []).map((c) => iconFor(c, icons))))) : Promise.resolve([] as (HTMLImageElement | null)[][]),
  ]);
  const gemIcons = await Promise.all(SLOTS.map((s) => gemImgs(b.eq[s])));
  const maxGems = Math.max(0, ...SLOTS.map((s) => b.eq[s]?.gemas?.length ?? 0));
  await (document.fonts?.ready ?? Promise.resolve());

  const W = 1600;
  // completa: uma linha por gema (imagem, raridade, linhas e valores)
  const rowH = full ? 92 + maxGems * 24 : 62;
  const eqH = 44 + SLOTS.length * rowH;
  const stats = sheetRows(ev);
  const rightH = 54 + 3 * 34 + 20 + 3 * 92 + (full ? 44 + stats.length * 28 : 0);
  const leftH = 440 + 80 + 14 + 28 + 6 * 34;
  const H = 172 + Math.max(eqH, rightH, leftH) + 80;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  frame(ctx, W, H);

  // cabeçalho
  if (logo) {
    const lh = 92;
    ctx.drawImage(logo, 44, 34, (logo.width / logo.height) * lh, lh);
  } else text(ctx, 'RagnaForge', 48, 100, { size: 52, font: SERIF, weight: 700, color: C.gold });
  const cls = classOf(b);
  text(ctx, hero.job, W - 48, 78, { size: 42, font: SERIF, weight: 700, color: C.goldHi, align: 'right' });
  text(ctx, `Nível ${hero.baseLevel} · ${cls.nome !== hero.job ? cls.nome + ' · ' : ''}Objetivo: ${o.objectiveName}`, W - 48, 112, { size: 20, color: C.muted, align: 'right' });
  ctx.strokeStyle = C.lineHi;
  ctx.beginPath();
  ctx.moveTo(40, 146);
  ctx.lineTo(W - 40, 146);
  ctx.stroke();

  const top = 172;
  // coluna 1: personagem + arquétipo + indicadores
  const c1 = 44, w1 = 430;
  box(ctx, c1, top, w1, 400);
  if (set) drawCharacter(ctx, set, c1 + w1 / 2, top + 345, 560, 4.2, 0);
  else text(ctx, 'sprite indisponível', c1 + w1 / 2, top + 200, { align: 'center', color: C.faint });
  const valid = ev.arch.filter((a) => a.ok);
  const win = (b.arq ? valid.find((a) => a.key === b.arq) : undefined) ?? valid.sort((p, q) => q.valor - p.valor)[0];
  let y = top + 440;
  heading(ctx, 'Arquétipo', c1, y, w1);
  text(ctx, win ? `${win.nome}  ${mult(win.mult)}` : 'nenhum ativo', c1, y + 38, { size: 22, weight: 600, color: win ? C.text : C.faint });
  y += 80;
  heading(ctx, 'Indicadores', c1, y, w1);
  y += 14;
  o.indicators.forEach((r, i) => {
    const yy = y + 28 + i * 34;
    text(ctx, r.label + (r.est ? ' (est.)' : ''), c1, yy, { size: 18, color: C.muted, max: 260 });
    text(ctx, r.value, c1 + w1, yy, { size: i === 0 ? 22 : 19, weight: 700, color: i === 0 ? C.goldHi : C.text, align: 'right' });
  });

  // coluna 2: equipamentos
  const c2 = 510, w2 = 560;
  heading(ctx, 'Equipamentos', c2, top + 18, w2);
  SLOTS.forEach((s, i) => {
    const p = b.eq[s];
    const yy = top + 44 + i * rowH;
    const it = p ? gd().items.equip[p.aegis] : undefined;
    const sz = full ? 56 : 48;
    drawIcon(ctx, eqIcons[i], c2, yy, sz, it?.rarity ?? 'common', it?.name ?? '');
    if (p?.gemas?.length) drawGemBadges(ctx, gemIcons[i], p.gemas, c2, yy, sz);
    text(ctx, SLOT_LABEL[s], c2 + sz + 14, yy + 16, { size: 14, color: C.faint });
    if (!p || !it) {
      text(ctx, 'vazio', c2 + sz + 14, yy + 40, { size: 19, color: C.faint });
      return;
    }
    const nameW = text(ctx, it.name, c2 + sz + 14, yy + 40, { size: 20, weight: 600, color: C.r[it.rarity] ?? C.text, max: w2 - sz - 150 });
    text(ctx, `${p.refino ? '+' + p.refino : ''}${p.estrelas ? '  ★' + p.estrelas : ''}`, c2 + w2, yy + 40, { size: 19, weight: 700, color: C.gold, align: 'right' });
    void nameW;
    if (!full && p.cards.length) text(ctx, `${p.cards.length} carta(s)`, c2 + w2, yy + 16, { size: 14, color: C.muted, align: 'right' });
    if (full) {
      const cards = p.cards.map((c) => gd().items.cards[c]?.name ?? c);
      const marks = (p.marcos ?? []).filter(Boolean).map((m) => gd().game.awaken.traits[m]?.label ?? m);
      let xx = c2 + sz + 14;
      (cardIcons[i] ?? []).forEach((img, k) => {
        drawIcon(ctx, img, xx, yy + 50, 24, gd().items.cards[p.cards[k]]?.rarity ?? 'common', cards[k]);
        xx += 28;
      });
      text(ctx, cards.length ? cards.join(', ') : `${it.slots ? 'encaixes vazios' : 'sem encaixe'}`, xx + 4, yy + 68, { size: 15, color: C.muted, max: c2 + w2 - xx - 4 });
      if (marks.length) text(ctx, `Marcos: ${marks.join(' · ')}`, c2 + sz + 14, yy + 88, { size: 14, color: C.goldDim, max: w2 - sz - 14 });
      else text(ctx, `${RARITY[it.rarity]}`, c2 + sz + 14, yy + 88, { size: 14, color: C.faint });
      (p.gemas ?? []).forEach((g, k) => {
        const gy = yy + 96 + k * 24;
        drawGem(ctx, gemIcons[i][k] ?? null, c2 + sz + 14, gy, 20, g.r);
        text(ctx, `${RARITY[g.r]}: ${g.l.map(gemLineText).join(' · ') || 'sem linhas'}`, c2 + sz + 40, gy + 15, { size: 14, color: C.r[g.r] ?? C.muted, max: w2 - sz - 40 });
      });
    }
  });

  // coluna 3: atributos, habilidades, ficha
  const c3 = 1110, w3 = W - 44 - c3;
  heading(ctx, 'Atributos', c3, top + 18, w3);
  const st = ev.budget.stats;
  STAT_KEYS.forEach((k, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const xx = c3 + col * (w3 / 2);
    const yy = top + 54 + row * 34;
    text(ctx, STAT_LABEL[k] ?? k.toUpperCase(), xx, yy, { size: 18, color: C.muted });
    text(ctx, fmt(st[k]), xx + w3 / 2 - 20, yy, { size: 20, weight: 700, align: 'right' });
  });
  y = top + 54 + 3 * 34 + 20;
  let iconIdx = 0;
  for (const [k, label] of [['core', 'Core'], ['support', 'Support'], ['passive', 'Passivas']] as const) {
    heading(ctx, label, c3, y, w3);
    const list = skills[k];
    if (!list.length) text(ctx, 'nenhuma', c3, y + 40, { size: 17, color: C.faint });
    list.forEach((id, i) => {
      const xx = c3 + i * (w3 / 3);
      drawIcon(ctx, skIcons[iconIdx++], xx, y + 18, 40, 'common', gd().skillById[id]?.name ?? id);
      text(ctx, gd().skillById[id]?.name ?? id, xx + 46, y + 36, { size: 15, weight: 600, max: w3 / 3 - 52 });
      text(ctx, `Nv ${hero.loadout.levels[id] ?? 0}`, xx + 46, y + 56, { size: 14, color: C.faint });
    });
    y += 92;
  }
  if (full) {
    y += 10;
    heading(ctx, 'Ficha', c3, y, w3);
    stats.forEach(([k, v], i) => {
      const yy = y + 34 + i * 28;
      text(ctx, k, c3, yy, { size: 16, color: C.muted, max: w3 - 140 });
      text(ctx, v, c3 + w3, yy, { size: 16, weight: 600, align: 'right' });
    });
  }

  // rodapé
  text(ctx, 'RagnaForge · ferramenta não oficial para RagnaIdle · valores "est." são estimativas', W / 2, H - 40, { size: 15, color: C.faint, align: 'center' });
  text(ctx, 'ᚱᚨᚷᚾᚨᚠᛟᚱᚷᛖ', W - 48, H - 40, { size: 16, color: C.goldDim, align: 'right' });
  return cv;
}

function sheetRows(ev: Evaluation): [string, string][] {
  const T = ev.layers.total;
  const x = ev.extra;
  return [
    ['HP máximo', fmt(T.maxHp)], ['SP máximo', fmt(T.maxSp)], ['ATK', fmt(T.atk)], ['MATK', fmt(T.matk)], ['DEF', fmt(T.def)], ['MDEF', fmt(T.mdef)],
    ['Acerto / Esquiva', `${fmt(T.hit)} / ${fmt(T.flee)}`], ['Intervalo de ataque', `${fmt(ev.sheet.interval)} ms`],
    ['Redução de recarga', pct(ev.ind.com.cdr)], ['Crítico', `${pct(ev.ind.com.crit)} ${mult(ev.ind.com.critDmg)}`],
    ['Penetração DEF / MDEF', `${pct(x.pierceDef)} / ${pct(x.pierceMag)}`], ['Redução de dano', pct(x.dmgRed)],
    ['Potência de buff', mult(x.potency)], ['Regeneração de SP', `${fmt1(x.spSupply)}/s`], ['Cura/s (est.)', compact(x.healEstimate)],
    ...ev.perSkill.map((p) => [`DPS ${gd().skillById[p.id]?.name ?? p.id}`, p.preview ? compact(p.preview.porSegundo) : '-'] as [string, string]),
  ];
}

// ---------------------------------------------------------------------------
// Party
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
  const W = 1600;
  const colW = (W - 88 - (n - 1) * 24) / n;
  const [logo, sets, eqIcons] = await Promise.all([
    loadImg(`${BASE}brand/logo-export.png`),
    Promise.all(o.members.map((m) => (o.icons.sprites ? loadSpriteSet(spriteSet(m.ev.hero, m.b.look ?? DEFAULT_LOOK)) : Promise.resolve(null)))),
    Promise.all(o.members.map((m) => Promise.all(SLOTS.map((s) => (m.b.eq[s] ? iconFor(m.b.eq[s]!.aegis, o.icons) : Promise.resolve(null)))))),
  ]);
  const gemIcons = await Promise.all(o.members.map((m) => Promise.all(SLOTS.map((s) => gemImgs(m.b.eq[s])))));
  await (document.fonts?.ready ?? Promise.resolve());
  const lines = Math.max(...o.members.map((m) => m.lines.length));
  const cardH = 372 + lines * 28 + 10 + 2 * 58 + 80;
  const teamRows = Math.ceil(o.team.length / 4);
  const H = 150 + cardH + 40 + 40 + teamRows * 34 + 20 + 36 + o.synergies.length * 26 + 80;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext('2d')!;
  frame(ctx, W, H);
  if (logo) ctx.drawImage(logo, 44, 34, (logo.width / logo.height) * 80, 80);
  text(ctx, 'Party', W - 48, 74, { size: 40, font: SERIF, weight: 700, color: C.goldHi, align: 'right' });
  text(ctx, `Objetivo: ${o.objectiveName}`, W - 48, 106, { size: 20, color: C.muted, align: 'right' });
  const top = 150;
  o.members.forEach((m, i) => {
    const x = 44 + i * (colW + 24);
    box(ctx, x, top, colW, cardH);
    const set = sets[i];
    if (set) drawCharacter(ctx, set, x + colW / 2, top + 250, 260, 2.6, 0);
    text(ctx, m.ev.hero.job, x + colW / 2, top + 300, { size: 28, font: SERIF, weight: 700, color: C.goldHi, align: 'center', max: colW - 20 });
    text(ctx, `${m.role} · Nível ${m.ev.hero.baseLevel}`, x + colW / 2, top + 330, { size: 18, color: C.muted, align: 'center' });
    m.lines.forEach((l, k) => {
      const yy = top + 372 + k * 28;
      text(ctx, l.label, x + 18, yy, { size: 16, color: C.muted });
      text(ctx, l.value, x + colW - 18, yy, { size: 17, weight: 700, align: 'right' });
    });
    const eqTop = top + 372 + m.lines.length * 28 + 10;
    SLOTS.forEach((s, k) => {
      const col = k % 5, row = Math.floor(k / 5);
      const it = m.b.eq[s] ? gd().items.equip[m.b.eq[s]!.aegis] : undefined;
      drawIcon(ctx, eqIcons[i][k], x + 18 + col * ((colW - 36) / 5), eqTop + row * 58, 48, it?.rarity ?? 'common', it?.name ?? '');
      if (m.b.eq[s]?.gemas?.length) drawGemBadges(ctx, gemIcons[i][k], m.b.eq[s]!.gemas, x + 18 + col * ((colW - 36) / 5), eqTop + row * 58, 48);
    });
    const sk = [...equipped(m.ev.hero, 'core'), ...equipped(m.ev.hero, 'support')].map((id) => gd().skillById[id]?.name ?? id);
    text(ctx, sk.join(' · '), x + 18, eqTop + 140, { size: 15, color: C.text, max: colW - 36 });
    if (m.gives.length) text(ctx, `Para a equipe: ${m.gives.join(', ')}`, x + 18, eqTop + 168, { size: 14, color: C.gold, max: colW - 36 });
  });
  let y = top + cardH + 40;
  heading(ctx, 'Equipe', 44, y, W - 88);
  o.team.forEach((t, i) => {
    const xx = 44 + (i % 4) * ((W - 88) / 4);
    const yy = y + 40 + Math.floor(i / 4) * 34;
    text(ctx, t.label, xx, yy, { size: 17, color: C.muted });
    text(ctx, t.value, xx + (W - 88) / 4 - 30, yy, { size: 19, weight: 700, align: 'right' });
  });
  y += 40 + Math.ceil(o.team.length / 4) * 34 + 20;
  heading(ctx, 'Sinergias', 44, y, W - 88);
  o.synergies.forEach((s, i) => text(ctx, '• ' + s, 44, y + 36 + i * 26, { size: 16, color: C.text, max: W - 88 }));
  text(ctx, 'RagnaForge · ferramenta não oficial para RagnaIdle · totais da equipe e cura são estimativas', W / 2, H - 40, { size: 15, color: C.faint, align: 'center' });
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
