// Recursos visuais de uma atualização: baixa SÓ o que falta (ícones de itens, cartas, habilidades e gemas,
// sprites e retratos de chefes) para uma área de preparação. Nada que já existe é baixado de novo.
// Cada arquivo é validado (PNG completo e de tamanho razoável; JSON de sprite que é JSON): uma página HTML de
// erro servida como imagem é rejeitada. A aplicação dos arquivos (cópia para public/assets e manifestos) só
// acontece depois que a atualização inteira é aprovada (applyAssets).
//
// Gravidade: ícones de itens, cartas, habilidades e sprites têm alternativa na interface (iniciais/sem sprite,
// guiada pelos manifestos), então a falta vira aviso. Ícones de gema e retratos de chefe são referenciados
// direto: se faltarem, a atualização vai para revisão. Arquivo corrompido = falha.
import fs from 'node:fs';
import path from 'node:path';
import { safeGet, isValidPng } from '../lib/net.mjs';

const ORIGIN = 'https://www.ragnaidle.com.br';
const CDN = 'https://arquivos.ragnaidle-cdn.com';
const MAX_IMG = 4 << 20;
const safeName = (s) => typeof s === 'string' && /^[\w.'()+&-]{1,120}$/.test(s) && !s.includes('..');

/** lista o que falta para a base candidata `data` em relação aos assets publicados */
export function plannedAssets(data, assetsDir) {
  const manifest = JSON.parse(fs.readFileSync(path.join(assetsDir, 'manifest.json'), 'utf8'));
  const has = { items: new Set(manifest.items), cards: new Set(manifest.cards), skills: new Set(manifest.skills) };
  const jobs = [];
  const add = (url, rel, kind, required, label) => jobs.push({ url, rel, kind, required, label });
  const invalid = [];
  for (const [a, it] of Object.entries(data.items.equip)) {
    if (!it.icon) continue;
    if (!safeName(it.icon)) { invalid.push(`ícone de ${a}: nome inválido`); continue; }
    if (!has.items.has(it.icon)) add(`${ORIGIN}/item-icons/${encodeURIComponent(it.icon)}.png`, `items/${it.icon}.png`, 'png', false, it.name);
  }
  for (const [a, c] of Object.entries(data.items.cards)) {
    if (!c.icon) continue;
    if (!safeName(c.icon)) { invalid.push(`ícone de ${a}: nome inválido`); continue; }
    if (!has.cards.has(c.icon)) add(`${ORIGIN}/item-icons/${encodeURIComponent(c.icon)}.png`, `cards/${c.icon}.png`, 'png', false, c.name);
  }
  for (const id of new Set(Object.values(data.skills.iconFor ?? {}))) {
    if (!safeName(id)) { invalid.push(`ícone de habilidade ${id}: nome inválido`); continue; }
    if (!has.skills.has(id)) add(`${ORIGIN}/skill-icons/${encodeURIComponent(id)}.png`, `skills/${id}.png`, 'png', false, id);
  }
  for (const aegis of Object.keys(data.gems.itens ?? {})) {
    if (!safeName(aegis)) { invalid.push(`gema ${aegis}: nome inválido`); continue; }
    if (!fs.existsSync(path.join(assetsDir, 'gems', `${aegis}.png`))) add(`${ORIGIN}/item-icons/${aegis}.png`, `gems/${aegis}.png`, 'png', true, aegis);
  }
  for (const b of [...(data.endgame.chefesMundiais ?? []), ...(data.endgame.chefesGuilda ?? [])]) {
    if (!b.sprite) continue;
    if (!safeName(b.sprite)) { invalid.push(`chefe ${b.nome}: sprite inválido`); continue; }
    if (!fs.existsSync(path.join(assetsDir, 'bosses', `${b.sprite}.png`))) jobs.push({ kind: 'portrait', sprite: b.sprite, rel: `bosses/${b.sprite}.png`, required: true, label: b.nome });
  }
  // sprites do personagem (só os que não existem)
  const spm = JSON.parse(fs.readFileSync(path.join(assetsDir, 'sprites', 'manifest.json'), 'utf8'));
  const sp = { job: new Set(spm.job), acc: new Set(spm.acc), weapon: new Set(spm.weapon) };
  const sprite = (dir, name) => {
    if (!safeName(name)) { invalid.push(`sprite ${dir}/${name}: nome inválido`); return; }
    if (sp[dir].has(name)) return;
    add(`${CDN}/sprites/${dir}/${name}.json`, `sprites/${dir}/${name}.json`, 'json', false, `${dir}/${name}`);
    add(`${CDN}/sprites/${dir}/${name}.png`, `sprites/${dir}/${name}.png`, 'png', false, `${dir}/${name}`);
  };
  for (const b of Object.keys(data.sprites.bodies ?? {})) sprite('job', b);
  for (const w of data.sprites.weapons ?? []) sprite('weapon', String(w));
  for (const g of ['m', 'f']) for (const v of data.sprites.hatViews ?? []) sprite('acc', `${v}_${g}`);
  return { jobs, invalid };
}

/** baixa e valida para `stageDir`. Devolve { ok, faltando (404/rede), corrompidos, obrigatoriosFaltando } */
export async function fetchAssets(jobs, stageDir, { get = safeGet, portraitFn = null } = {}) {
  const ok = [], faltando = [], corrompidos = [], obrigatoriosFaltando = [];
  for (const j of jobs) {
    const dest = path.join(stageDir, j.rel);
    if (!path.resolve(dest).startsWith(path.resolve(stageDir) + path.sep)) { corrompidos.push(`${j.rel}: caminho fora da área de preparação`); continue; }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    try {
      if (j.kind === 'portrait') {
        if (!portraitFn) throw new Error('retrato não gerado');
        await portraitFn(j.sprite, dest);
        if (!isValidPng(fs.readFileSync(dest), 2048)) { corrompidos.push(`${j.rel}: retrato inválido`); fs.rmSync(dest, { force: true }); continue; }
      } else {
        const buf = await get(j.url, { maxBytes: MAX_IMG, timeoutMs: 30_000, tries: 2 });
        if (j.kind === 'png' && !isValidPng(buf)) { corrompidos.push(`${j.rel}: não é um PNG válido (${buf.length} bytes)`); continue; }
        if (j.kind === 'json') { try { JSON.parse(buf.toString('utf8')); } catch { corrompidos.push(`${j.rel}: JSON inválido`); continue; } }
        fs.writeFileSync(dest, buf);
      }
      ok.push(j.rel);
    } catch (e) {
      (j.required ? obrigatoriosFaltando : faltando).push(`${j.rel} (${j.label}): ${e.message}`);
    }
  }
  // sprite só conta com o par completo (json + png)
  return { ok, faltando, corrompidos, obrigatoriosFaltando };
}

/** copia a área de preparação para public/assets e regrava os manifestos a partir dos arquivos que existem */
export function applyAssets(stageDir, assetsDir) {
  const copy = (src, dst) => {
    for (const e of fs.readdirSync(src, { withFileTypes: true })) {
      const s = path.join(src, e.name), d = path.join(dst, e.name);
      if (e.isDirectory()) { fs.mkdirSync(d, { recursive: true }); copy(s, d); }
      else fs.copyFileSync(s, d);
    }
  };
  // nada baixado: os manifestos ficam como estão (sem regravar à toa)
  if (!fs.existsSync(stageDir) || !fs.readdirSync(stageDir).length) return false;
  copy(stageDir, assetsDir);
  // mesma listagem do extrator (ordem do sistema de arquivos)
  const listDir = (d, ext = '.png') => { try { return fs.readdirSync(path.join(assetsDir, d)).filter((f) => f.endsWith(ext)).map((f) => f.slice(0, -ext.length)); } catch { return []; } };
  const m = JSON.parse(fs.readFileSync(path.join(assetsDir, 'manifest.json'), 'utf8'));
  fs.writeFileSync(path.join(assetsDir, 'manifest.json'), JSON.stringify({ ...m, items: listDir('items'), cards: listDir('cards'), skills: listDir('skills'), ui: listDir('ui') }));
  const pair = (d) => listDir(`sprites/${d}`, '.json').filter((n) => fs.existsSync(path.join(assetsDir, 'sprites', d, `${n}.png`)));
  fs.writeFileSync(path.join(assetsDir, 'sprites', 'manifest.json'), JSON.stringify({ job: pair('job'), acc: pair('acc'), weapon: pair('weapon') }));
  return true;
}
