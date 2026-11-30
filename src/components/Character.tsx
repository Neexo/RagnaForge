// Renderização do personagem com os sprites originais (PNG + JSON de quadros).
// Porte simplificado do renderizador do jogo: camadas na ordem
// chapéus de trás → corpo → arma → escudo → cabeça (âncora do corpo) → chapéus da frente.
import { useEffect, useRef, useState } from 'react';
import type { SpriteSet } from '../engine/sprites';

interface Frame { x: number; y: number; w: number; h: number }
interface Layer { frame: number; x: number; y: number; mirror?: boolean; c?: number[]; atras?: boolean }
interface Meta {
  name: string;
  frames: Frame[];
  actions: (Layer[][] | null)[];
  anchors?: ({ x: number; y: number } | null)[][];
  fps?: number;
  glow?: number[];
  veu?: boolean;
}
interface Sprite { img: HTMLImageElement; meta: Meta }

const cache = new Map<string, Promise<Sprite>>();
function loadSprite(dir: string, name: string): Promise<Sprite> {
  const key = `${dir}/${name}`;
  let p = cache.get(key);
  if (!p) {
    const base = `${import.meta.env.BASE_URL}assets/sprites/${dir}/${name}`;
    p = Promise.all([
      fetch(`${base}.json`).then((r) => {
        if (!r.ok) throw new Error('sem sprite ' + key);
        return r.json() as Promise<Meta>;
      }),
      new Promise<HTMLImageElement>((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = rej;
        i.src = `${base}.png`;
      }),
    ]).then(([meta, img]) => ({ meta, img }));
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

/** Xa: ação (com fallback para a direção). */
function action(m: Meta, a: number) {
  if (m.actions[a]) return { motions: m.actions[a]!, idx: a };
  const o = a % 8;
  return m.actions[o] ? { motions: m.actions[o]!, idx: o } : { motions: m.actions[0] ?? [], idx: 0 };
}
/** hr: âncora. */
function anchor(m: Meta, a: number, f: number) {
  const o = m.anchors?.[a];
  if (!o) return { x: 0, y: 0 };
  if (o[f]) return o[f]!;
  for (const r of o) if (r) return r;
  return { x: 0, y: 0 };
}
/** l3: tamanho máximo da ação (para enquadrar). */
function extent(m: Meta, a: number) {
  let w = 0, h = 0;
  for (const r of m.actions[a] ?? m.actions[0] ?? [])
    for (const i of r) {
      const s = m.frames[i.frame];
      if (!s?.w) continue;
      w = Math.max(w, s.w + Math.abs(i.x) * 2);
      h = Math.max(h, s.h + Math.abs(i.y) * 2);
    }
  return Math.max(w, h);
}
/** Ar: desenha um quadro (filtrando frente/trás para chapéus). */
function draw(ctx: CanvasRenderingContext2D, s: Sprite, layers: Layer[], ox: number, oy: number, scale: number, side?: 'atras' | 'frente') {
  for (const l of layers) {
    if (side && (side === 'atras') !== !!l.atras) continue;
    const c = s.meta.frames[l.frame];
    if (!c || c.w === 0 || s.meta.glow?.includes(l.frame)) continue;
    const alpha = l.c ? l.c[3] / 255 : 1;
    if (alpha <= 0.004) continue;
    const w = c.w * scale, h = c.h * scale;
    ctx.save();
    if (alpha < 1) ctx.globalAlpha *= alpha;
    ctx.translate(ox + l.x * scale, oy + l.y * scale);
    ctx.scale(l.mirror ? -1 : 1, 1);
    ctx.drawImage(s.img, c.x, c.y, c.w, c.h, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
}

const STANCE = 32; // ação "em guarda", a mesma usada pelo simulador oficial

export interface LoadedSet { body: Sprite; head: Sprite | null; hats: Sprite[]; weapon: Sprite | null; shield: Sprite | null }

/** Carrega todas as camadas do personagem (resolve só quando tudo está pronto). */
export async function loadSpriteSet(sprites: SpriteSet): Promise<LoadedSet | null> {
  if (!sprites.body) return null;
  const opt = (dir: string, n: string | null) => (n ? loadSprite(dir, n).catch(() => null) : Promise.resolve(null));
  try {
    const [body, head, hats, weapon, shield] = await Promise.all([
      loadSprite('job', sprites.body), opt('job', sprites.head), Promise.all(sprites.hats.map((h) => opt('acc', h))), opt('weapon', sprites.weapon), opt('weapon', sprites.shield),
    ]);
    return { body, head, hats: hats.filter((x): x is Sprite => !!x), weapon, shield };
  } catch {
    return null;
  }
}

/** Desenha um quadro do personagem com os pés em (ox, oy), cabendo em `size`. */
export function drawCharacter(ctx: CanvasRenderingContext2D, set: LoadedSet, ox: number, oy: number, size: number, scale: number, fi = 0, dir = 0) {
  const { body, head, hats, weapon, shield } = set;
  const act = STANCE + dir;
  const fit = Math.min(scale, (size * 0.86) / Math.max(1, extent(body.meta, action(body.meta, act).idx)));
  ctx.imageSmoothingEnabled = false;
  const { motions, idx } = action(body.meta, act);
  const n = Math.max(1, motions.length);
  const f = fi % n;
  const bodyAnchor = anchor(body.meta, idx, f);
  const drawHats = (side: 'atras' | 'frente') => {
    const order = side === 'frente' ? [...hats.filter((h) => !h.meta.veu), ...hats.filter((h) => h.meta.veu)] : hats;
    for (const h of order) {
      const a = action(h.meta, act);
      const ha = anchor(h.meta, a.idx, 0);
      draw(ctx, h, a.motions[0] ?? [], ox + (bodyAnchor.x - ha.x) * fit, oy + (bodyAnchor.y - ha.y) * fit, fit, side);
    }
  };
  drawHats('atras');
  draw(ctx, body, motions[f] ?? [], ox, oy, fit);
  for (const g of [weapon, shield]) {
    if (!g) continue;
    const a = action(g.meta, act);
    draw(ctx, g, a.motions[f % Math.max(1, a.motions.length)] ?? [], ox, oy, fit);
  }
  if (head) {
    const a = action(head.meta, act);
    const ha = anchor(head.meta, a.idx, 0);
    draw(ctx, head, a.motions[0] ?? [], ox + (bodyAnchor.x - ha.x) * fit, oy + (bodyAnchor.y - ha.y) * fit, fit);
  }
  drawHats('frente');
}

export function Character({ sprites, dir = 0, size = 200, scale = 1.6, onMissing }: { sprites: SpriteSet; dir?: number; size?: number; scale?: number; onMissing?: (missing: boolean) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const key = JSON.stringify(sprites);

  useEffect(() => {
    // "alive" descarta respostas de carregamentos anteriores (troca rápida de classe/peça);
    // o canvas mantém o último quadro até a nova aparência estar pronta
    let alive = true;
    let raf = 0;
    setFailed(false);
    setLoading(true);
    loadSpriteSet(sprites).then((set) => {
      if (!alive) return;
      setLoading(false);
      if (!set) {
        setFailed(true);
        onMissing?.(true);
        return;
      }
      onMissing?.(false);
      const t0 = performance.now();
      const fps = set.body.meta.fps && set.body.meta.fps > 0 ? set.body.meta.fps : 7;
      const tick = () => {
        const cv = ref.current;
        const ctx = cv?.getContext('2d');
        if (!cv || !ctx) return;
        ctx.clearRect(0, 0, cv.width, cv.height);
        drawCharacter(ctx, set, cv.width / 2, cv.height * 0.8, size, scale, Math.floor(((performance.now() - t0) / 1000) * fps), dir);
        raf = requestAnimationFrame(tick);
      };
      tick();
    });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, dir, size, scale]);

  if (failed) return <div className="char-missing" style={{ width: size, height: size }}>sprite indisponível<br /><small>rode npm run extract -- --sprites</small></div>;
  return (
    <span className="char-wrap" aria-busy={loading}>
      <canvas ref={ref} width={size} height={size} className="char-canvas" aria-label="personagem" />
      {loading && <span className="char-loading">carregando…</span>}
    </span>
  );
}
