#!/usr/bin/env node
// Gera public/assets/bg/midgard.svg — paisagem de Midgard desenhada à mão em SVG
// (sem imagem de terceiros e sem IA): céu escuro, sol rompendo as nuvens sobre
// montanhas nevadas, lago com reflexo, pinheiros nas encostas, tudo em sépia.
// Uso: node scripts/make-background.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const W = 1920, H = 1080;
const SUN = { x: 980, y: 560 };
const HORIZON = 690;

// gerador pseudoaleatório determinístico (a imagem sai sempre igual)
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const f = (n) => Math.round(n * 10) / 10;

/** Cordilheira: pontos com ruído, subindo até os picos dados. */
function ridge(peaks, base, jitter, step = 14) {
  const pts = [];
  for (let x = -40; x <= W + 40; x += step) {
    let y = base;
    for (const p of peaks) {
      const d = Math.abs(x - p.x) / p.w;
      if (d < 1) y = Math.min(y, p.y + (base - p.y) * Math.pow(d, p.sharp ?? 1.25));
    }
    y += (rnd() - 0.5) * jitter;
    pts.push([x, y]);
  }
  return pts;
}
const toPath = (pts, bottom) => `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L')} L${W + 40} ${bottom} L-40 ${bottom}Z`;

/** Neve: só o alto das montanhas, mais forte no lado virado para o sol. */
function snowCaps(peaks) {
  let d = '';
  for (const p of peaks) {
    const cap = p.cap ?? 70;
    const side = p.x < SUN.x ? 1 : -1; // face iluminada aponta para o sol
    const pts = [[p.x, p.y]];
    const n = 9;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      pts.push([p.x + side * p.w * 0.42 * t, p.y + cap * t + (rnd() - 0.3) * 14]);
    }
    for (let i = n; i >= 1; i--) {
      const t = i / n;
      pts.push([p.x - side * p.w * 0.2 * t, p.y + cap * 0.75 * t + (rnd() - 0.3) * 12]);
    }
    d += `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L')}Z `;
  }
  return d;
}

/** Pinheiro em silhueta. */
function pine(x, yBase, h) {
  const w = h * 0.34;
  const tiers = 5;
  let d = `M${f(x)} ${f(yBase - h)}`;
  for (let i = 1; i <= tiers; i++) {
    const t = i / tiers;
    const y = yBase - h + h * t * 0.92;
    const ww = w * t;
    d += ` L${f(x + ww)} ${f(y)} L${f(x + ww * 0.45)} ${f(y - h * 0.05)}`;
  }
  d += ` L${f(x + w * 0.12)} ${f(yBase)} L${f(x - w * 0.12)} ${f(yBase)}`;
  for (let i = tiers; i >= 1; i--) {
    const t = i / tiers;
    const y = yBase - h + h * t * 0.92;
    const ww = w * t;
    d += ` L${f(x - ww * 0.45)} ${f(y - h * 0.05)} L${f(x - ww)} ${f(y)}`;
  }
  return d + 'Z';
}

/** Floresta sobre uma encosta definida por y(x). */
function forest(x0, x1, slope, minH, maxH, density) {
  let d = '';
  for (let x = x0; x < x1; x += density * (0.6 + rnd() * 0.8)) {
    const yb = slope(x) + rnd() * 10;
    d += pine(x, yb, minH + rnd() * (maxH - minH)) + ' ';
  }
  return d;
}

// ---- camadas -----------------------------------------------------------
const farPeaks = [
  { x: 360, y: 470, w: 330 }, { x: 640, y: 520, w: 260 }, { x: 1270, y: 495, w: 300 }, { x: 1560, y: 455, w: 340 }, { x: 1800, y: 520, w: 260 },
];
const midPeaks = [
  { x: 520, y: 430, w: 380, cap: 95 }, { x: 760, y: 500, w: 220, cap: 60 }, { x: 1180, y: 520, w: 240, cap: 55 }, { x: 1380, y: 450, w: 330, cap: 90 },
];
const far = ridge(farPeaks, HORIZON - 40, 16, 8);
const mid = ridge(midPeaks, HORIZON - 4, 18, 8);
const leftSlope = (x) => 560 + Math.pow(Math.max(0, x) / 760, 1.6) * 480;
const rightSlope = (x) => 600 + Math.pow(Math.max(0, W - x) / 700, 1.6) * 470;
const leftHill = `M-40 1080 L-40 ${leftSlope(0)} ${Array.from({ length: 40 }, (_, i) => { const x = i * 20; return `L${x} ${f(leftSlope(x))}`; }).join(' ')} L800 1080Z`;
const rightHill = `M${W + 40} 1080 L${W + 40} ${rightSlope(W)} ${Array.from({ length: 40 }, (_, i) => { const x = W - i * 18; return `L${x} ${f(rightSlope(x))}`; }).join(' ')} L${W - 760} 1080Z`;
const treesLeft = forest(-20, 700, leftSlope, 70, 170, 24);
const treesRight = forest(W - 640, W + 20, rightSlope, 70, 160, 24);
const treesFar = forest(820, 1120, () => HORIZON + 4, 12, 26, 9) + forest(1400, 1600, () => HORIZON + 6, 12, 24, 9);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice">
<defs>
  <radialGradient id="sky" cx="${SUN.x / W}" cy="${SUN.y / H}" r="0.95">
    <stop offset="0" stop-color="#f3dfae"/>
    <stop offset="0.08" stop-color="#c9a266"/>
    <stop offset="0.25" stop-color="#6e5333"/>
    <stop offset="0.5" stop-color="#2a1f14"/>
    <stop offset="1" stop-color="#0a0806"/>
  </radialGradient>
  <radialGradient id="sun" cx="0.5" cy="0.5" r="0.5">
    <stop offset="0" stop-color="#fff6dc" stop-opacity="1"/>
    <stop offset="0.25" stop-color="#f2d9a0" stop-opacity="0.75"/>
    <stop offset="1" stop-color="#c79a55" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="farFill" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#8f7550"/><stop offset="1" stop-color="#5a4630"/>
  </linearGradient>
  <linearGradient id="midFill" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#2c2117"/><stop offset="0.45" stop-color="#6d553a"/><stop offset="0.6" stop-color="#6a5238"/><stop offset="1" stop-color="#2a2016"/>
  </linearGradient>
  <linearGradient id="snow" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fbeccb"/><stop offset="1" stop-color="#c8a777" stop-opacity="0.2"/>
  </linearGradient>
  <linearGradient id="lake" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#b8935a"/><stop offset="0.35" stop-color="#5b4529"/><stop offset="1" stop-color="#140f0a"/>
  </linearGradient>
  <linearGradient id="streak" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fff2cf" stop-opacity="0.85"/><stop offset="1" stop-color="#f0d29a" stop-opacity="0"/>
  </linearGradient>
  <radialGradient id="vignette" cx="0.5" cy="0.55" r="0.75">
    <stop offset="0.45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.85"/>
  </radialGradient>
  <filter id="clouds" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="0.0022 0.008" numOctaves="5" seed="11"/>
    <feColorMatrix type="matrix" values="0 0 0 0 0.95  0 0 0 0 0.82  0 0 0 0 0.58  0 0 0 1.6 -0.62"/>
  </filter>
  <filter id="soft"><feGaussianBlur stdDeviation="6"/></filter>
  <filter id="rock" x="-5%" y="-5%" width="110%" height="110%">
    <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="4" seed="3" result="n"/>
    <feDisplacementMap in="SourceGraphic" in2="n" scale="26" xChannelSelector="R" yChannelSelector="G"/>
  </filter>
  <filter id="rays"><feGaussianBlur stdDeviation="14"/></filter>
  <filter id="grain" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="5"/>
    <feColorMatrix type="matrix" values="0 0 0 0 0.5  0 0 0 0 0.4  0 0 0 0 0.3  0 0 0 0.08 0"/>
  </filter>
  <filter id="cloudsDark" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency="0.0016 0.006" numOctaves="5" seed="23"/>
    <feColorMatrix type="matrix" values="0 0 0 0 0.08  0 0 0 0 0.06  0 0 0 0 0.04  0 0 0 2 -0.75"/>
  </filter>
  <filter id="haze"><feGaussianBlur stdDeviation="22"/></filter>
  <mask id="cloudBand">
    <rect width="${W}" height="${H}" fill="#000"/>
    <ellipse cx="${SUN.x}" cy="${SUN.y - 40}" rx="900" ry="190" fill="#fff" filter="url(#haze)"/>
  </mask>
  <linearGradient id="fadeTop" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#fff"/><stop offset="0.55" stop-color="#fff" stop-opacity="0.6"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
  </linearGradient>
  <mask id="topFade"><rect width="${W}" height="${HORIZON}" fill="url(#fadeTop)"/></mask>
  <radialGradient id="hazeGlow"><stop offset="0" stop-color="#e7c995" stop-opacity="0.32"/><stop offset="1" stop-color="#e7c995" stop-opacity="0"/></radialGradient>
  <mask id="lakeMask">
    <rect width="${W}" height="${H}" fill="#000"/>
    <path d="M480 ${HORIZON} Q980 ${HORIZON - 6} 1500 ${HORIZON} L1400 1080 L600 1080Z" fill="#fff" filter="url(#soft)"/>
  </mask>
</defs>
<rect width="${W}" height="${H}" fill="url(#sky)"/>
<circle cx="${SUN.x}" cy="${SUN.y}" r="320" fill="url(#sun)" opacity="0.9"/>
<circle cx="${SUN.x}" cy="${SUN.y + 10}" r="46" fill="#fff8e4" opacity="0.75" filter="url(#soft)"/>
<g filter="url(#rays)" opacity="0.13">${Array.from({ length: 7 }, (_, i) => { const a = (-135 + i * 15) * Math.PI / 180; const a2 = a + 0.05; const L = 520; return `<path d="M${SUN.x} ${SUN.y} L${f(SUN.x + Math.cos(a) * L)} ${f(SUN.y + Math.sin(a) * L)} L${f(SUN.x + Math.cos(a2) * L)} ${f(SUN.y + Math.sin(a2) * L)}Z" fill="#f6e2b0"/>`; }).join('')}</g>
<rect width="${W}" height="${H}" filter="url(#clouds)" mask="url(#cloudBand)" opacity="0.95"/>
<rect width="${W}" height="${HORIZON}" filter="url(#cloudsDark)" mask="url(#topFade)" opacity="0.95"/>
<g filter="url(#rock)">
  <path d="${toPath(far, HORIZON + 60)}" fill="url(#farFill)" opacity="0.7"/>
  <path d="${snowCaps(farPeaks.map((p) => ({ ...p, cap: 40 })))}" fill="url(#snow)" opacity="0.4"/>
  <path d="${toPath(mid, HORIZON + 60)}" fill="url(#midFill)"/>
  <path d="${snowCaps(midPeaks)}" fill="url(#snow)" opacity="0.8"/>
</g>
<ellipse cx="${SUN.x}" cy="${HORIZON - 20}" rx="1100" ry="60" fill="url(#hazeGlow)"/>
<g mask="url(#lakeMask)">
  <rect y="${HORIZON}" width="${W}" height="${H - HORIZON}" fill="url(#lake)"/>
  <path d="M${SUN.x - 70} ${HORIZON} L${SUN.x + 70} ${HORIZON} L${SUN.x + 30} 900 L${SUN.x - 30} 900Z" fill="url(#streak)" filter="url(#soft)"/>
  ${Array.from({ length: 14 }, (_, i) => `<rect x="${f(SUN.x - 120 + rnd() * 60)}" y="${HORIZON + 14 + i * 13}" width="${f(140 + rnd() * 120)}" height="1.6" fill="#fff0cc" opacity="${f(0.35 - i * 0.02)}"/>`).join('')}
</g>
<path d="${treesFar}" fill="#1d150e" opacity="0.8"/>
<path d="${leftHill}" fill="#0e0b08"/>
<path d="${rightHill}" fill="#0e0b08"/>
<path d="${treesLeft}" fill="#0b0806"/>
<path d="${treesRight}" fill="#0b0806"/>
<rect width="${W}" height="${H}" filter="url(#grain)"/>
<rect width="${W}" height="${H}" fill="url(#vignette)"/>
</svg>`;

const out = path.join(ROOT, 'public', 'assets', 'bg', 'midgard.svg');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, svg);
console.log(`✓ ${path.relative(ROOT, out)} (${(svg.length / 1024).toFixed(0)} KB)`);
