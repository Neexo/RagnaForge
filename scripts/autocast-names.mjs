// Nomes das habilidades autoconjuradas por itens/cartas (public/data/autocast.json).
//
// Muitas autoconjurações usam ids de habilidades clássicas que não estão na árvore do
// RagnaIdle (ex.: WZ_FROSTNOVA). O próprio bundle do simulador oficial traz uma tabela
// clássica { name, desc, maxLevel, type, element, … } e um mapa de categoria das
// habilidades de monstro (ex.: NPC_HELLJUDGEMENT: "fisico"). Este script lê esses
// literais pela AST (acorn), SEM executar o código, e guarda só os ids que algum
// item/carta autoconjura. Ids sem associação confiável ficam sem nome (a tela mostra
// uma descrição neutra). Roda no fim de `npm run extract`; à mão: node scripts/autocast-names.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, '.cache', 'official');
const OUT = path.join(ROOT, 'public', 'data');

const keyOf = (p) => (p.key.type === 'Identifier' ? p.key.name : p.key.type === 'Literal' ? String(p.key.value) : null);
const lit = (n) => (n && n.type === 'Literal' && (typeof n.value === 'string' || typeof n.value === 'number') ? n.value : undefined);

/** percorre a AST sem executar nada */
function walk(node, fn) {
  if (!node || typeof node.type !== 'string') return;
  fn(node);
  for (const k of Object.keys(node)) {
    const v = node[k];
    if (Array.isArray(v)) for (const c of v) walk(c, fn);
    else if (v && typeof v.type === 'string') walk(v, fn);
  }
}

export function writeAutocastNames() {
  const manifest = JSON.parse(fs.readFileSync(path.join(CACHE, 'manifest.json'), 'utf8'));
  const files = [manifest.gamedata, ...fs.readdirSync(CACHE).filter((f) => f.startsWith('jogo') && f.endsWith('.js'))];
  const items = JSON.parse(fs.readFileSync(path.join(OUT, 'items.json'), 'utf8'));
  const wanted = new Set();
  for (const src of [items.equip, items.cards]) for (const it of Object.values(src)) for (const ac of it.proc?.autocast ?? []) wanted.add(ac.skill);
  const classic = new Map();
  const category = new Map();
  const namePt = new Map();
  const CATS = new Set(['fisico', 'magico', 'buff', 'debuff', 'cura', 'fogo', 'agua', 'vento', 'terra', 'sagrado', 'sombrio', 'veneno', 'fantasma', 'neutro', 'maldito']);
  for (const f of files) {
    const src = fs.readFileSync(path.join(CACHE, f), 'utf8');
    const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module' });
    // literais de texto declarados no topo (ex.: qZr = "Julgamento Infernal")
    const strings = new Map();
    for (const node of ast.body) if (node.type === 'VariableDeclaration') for (const d of node.declarations)
      if (d.id.type === 'Identifier' && d.init?.type === 'Literal' && typeof d.init.value === 'string') strings.set(d.id.name, d.init.value);
    walk(ast, (n) => {
      // mapa de nomes em português do RagnaIdle: { NPC_HELLJUDGEMENT: qZr, … } com qZr = "Julgamento Infernal"
      if (n.type === 'ObjectExpression' && n.properties.length > 20) {
        const props = n.properties.filter((p) => p.type === 'Property');
        const viaVar = props.filter((p) => p.value.type === 'Identifier' && strings.has(p.value.name) && /^[A-Z0-9]+_[A-Z0-9_]+$/.test(keyOf(p) ?? ''));
        if (viaVar.length > props.length * 0.8)
          for (const p of viaVar) { const k = keyOf(p); if (wanted.has(k) && !namePt.has(k)) namePt.set(k, strings.get(p.value.name)); }
      }
      if (n.type !== 'ObjectExpression') return;
      const props = n.properties.filter((p) => p.type === 'Property');
      const map = new Map(props.map((p) => [keyOf(p), p.value]));
      // tabela clássica: { name:"WZ_FROSTNOVA", desc:"Frost Nova", maxLevel, type, element }
      const name = lit(map.get('name'));
      const desc = lit(map.get('desc'));
      if (typeof name === 'string' && typeof desc === 'string' && map.has('maxLevel') && wanted.has(name) && !classic.has(name))
        classic.set(name, { nome: desc, tipo: lit(map.get('type')) ?? null, elemento: lit(map.get('element')) ?? null });
      // mapa de categoria: { NPC_HELLJUDGEMENT:"fisico", … }
      if (props.length > 5) for (const p of props) {
        const k = keyOf(p);
        const v = lit(p.value);
        if (k && wanted.has(k) && typeof v === 'string' && CATS.has(v) && !category.has(k)) category.set(k, v);
      }
    });
  }
  const out = {};
  for (const id of [...wanted].sort()) {
    const c = classic.get(id);
    const cat = category.get(id);
    const pt = namePt.get(id);
    if (c || cat || pt) out[id] = { ...(pt ? { nomePt: pt } : {}), ...(c ?? {}), ...(cat ? { categoria: cat } : {}) };
  }
  const comNome = Object.values(out).filter((x) => x.nomePt || x.nome).length;
  fs.writeFileSync(path.join(OUT, 'autocast.json'), JSON.stringify({ _meta: { fonte: 'bundle do simulador oficial (literais): nomes PT do RagnaIdle e tabela clássica', total: wanted.size, comNome, comNomePt: namePt.size }, skills: out }));
  return { total: wanted.size, named: comNome, namedPt: namePt.size, categorized: category.size };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = writeAutocastNames();
  console.log(`✓ public/data/autocast.json · ${r.named} de ${r.total} ids com nome (${r.namedPt} em português do RagnaIdle) · ${r.categorized} com categoria`);
}
