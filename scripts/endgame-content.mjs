// Conteúdos endgame do RagnaIdle → public/data/endgame.json (+ retratos em public/assets/bosses/).
//
// Fontes (lidas como texto/AST; o JavaScript oficial nunca é executado):
//  - gamedata-*.js: Chefes Mundiais (morocc, freyja) e Chefes de Guilda (pyuriel, daehyun, kades,
//    gioia) com mobId, nome, kit de habilidades, lacaios e status de arena (nível, ATK, MATK, DEF,
//    MDEF, ASPD); catálogo de monstros (raça, tamanho, elemento, HP); mapa id → sprite.
//  - jogo-*.js (motor do jogo): duração da luta de chefe (endsAt), marcos de dano (F … SSS),
//    janela de ruína (duração, multiplicador, marco mínimo, recarga) e conjurações da Ruína.
//  - Game-*.js (telas): regras da Torre exibidas ao jogador (tempo padrão do andar, Guardião e
//    Thanatos a cada N andares). Os valores reais de cada andar vêm do servidor (contrato).
// Cada tabela é localizada pela FORMA do código, não pelo nome minificado.
//
// Uso: node scripts/endgame-content.mjs            (usa .cache/official)
//      node scripts/endgame-content.mjs --sprites  (também baixa e recorta os retratos)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseBundle, createEvaluator } from './lib/static-eval.mjs';
import { decodePng, composeLayers, encodePng } from './lib/png.mjs';

import { ROOT, CACHE, DATA_OUT } from './lib/paths.mjs';
import { safeGet } from './lib/net.mjs';
const ASSET_CDN = 'https://arquivos.ragnaidle-cdn.com';
const ORIGIN = 'https://www.ragnaidle.com.br';

const must = (m, what) => {
  if (!m) throw new Error(`endgame: não achei ${what} no bundle (o código mudou?)`);
  return m;
};
/** nome da declaração `NOME=<literal>` que começa no índice dado */
function declNameAt(src, idx, what) {
  const head = src.slice(Math.max(0, idx - 80), idx);
  return must(head.match(/([\w$]+)=$/), what)[1];
}
const num = (s) => Number(s);

/** regras da arena dos chefes (duração, marcos, janela de ruína e conjurações da Ruína) no motor jogo-*.js */
export function extractArena(jogo) {
  const constVal = (name, what) => num(must(jogo.match(new RegExp(`[,;\\s]${name.replace(/\$/g, '\\$')}=([\\d.e+]+)[,;]`)), what)[1]);
  const durName = must(jogo.match(/fase:"luta",startedAt:t,endsAt:t\+([\w$]+),lutaMs:0/), 'a duração da luta de chefe')[1];
  const marcos = must(jogo.match(/=(\["F","E","D","C","B","A","S","SS","SSS"\]),[\w$]+=(\[[\d.e,]+\])/), 'os marcos de dano');
  // os nomes minificados mudam a cada build do jogo: as regex usam só a FORMA do código (grupos [\w$]+);
  // o nome do estado da janela vem da própria declaração e é reaproveitado nas outras buscas
  const janela = must(jogo.match(/([\w$]+)=\{fase:"janela",ate:t\+([\w$]+),quebra:0,alvo:0,danoNoInicio:0\},[\w$]+\.anim="die"[^;]*?push\(\{kind:"def",mult:([\w$]+),until:t\+\2\}\)/), 'a janela de ruína');
  const est = janela[1].replace(/\$/g, '\\$');
  const marcoMin = must(jogo.match(new RegExp('[\\w$]+>=([\\w$]+)&&t>=[\\w$]+&&' + est + '\\.fase!=="janela"')), 'o marco mínimo da janela')[1];
  const recJan = must(jogo.match(new RegExp('\\{[\\w$]+=t\\+([\\w$]+);const [\\w$]+=' + est + '\\.fase==="cast"')), 'a recarga da janela')[1];
  const ruina = must(jogo.match(new RegExp(est + '\\.fase==="padrao"&&[\\w$]+<([\\w$]+)\\.length&&([\\w$]+)<=\\1\\[[\\w$]+\\]&&\\2>([\\w$]+)\\+2e3')), 'as conjurações da Ruína');
  return {
    duracaoS: constVal(durName, 'a duração da luta') / 1000,
    marcos: JSON.parse(marcos[1]).map((nome, i) => ({ nome, danoMin: JSON.parse(marcos[2])[i] })),
    janelaRuina: {
      duracaoS: constVal(janela[2], 'a duração da janela') / 1000,
      multDefChefe: constVal(janela[3], 'o multiplicador da janela'),
      marcoMinimo: JSON.parse(marcos[1])[constVal(marcoMin, 'o marco mínimo')],
      recargaS: constVal(recJan, 'a recarga da janela') / 1000,
    },
    ruina: {
      restanteS: JSON.parse(must(jogo.match(new RegExp(`[,;\\s]${ruina[1].replace(/\$/g, '\\$')}=(\\[[\\d.e,]+\\])`)), 'os tempos da Ruína')[1]).map((x) => x / 1000),
      conjuracaoS: constVal(ruina[3], 'a conjuração da Ruína') / 1000,
    },
  };
}

export function extractEndgame({ gamedataFile, jogoFile, gameFile }) {
  const src = fs.readFileSync(gamedataFile, 'utf8');
  const bundle = parseBundle(src);
  const ev = createEvaluator(bundle, { identityCalls: ['o'] });
  const val = (name) => ev.evalName(name);

  // Chefes Mundiais: X={morocc:{mobId:1916,nome:"SATAN MOROCC",kit:[...],lacaios:[...],stats:{...}},freyja:{...}}
  const wbIdx = must(src.search(/\{morocc:\{mobId:\d+,nome:"/), 'a tabela dos Chefes Mundiais');
  const wb = val(declNameAt(src, wbIdx, 'a tabela dos Chefes Mundiais'));
  // Chefes de Guilda: Y={pyuriel:{mobId:2249,nome:"...",elemento:"Fire",apelido:"...",kit,...}}
  const gbIdx = must(src.search(/\{pyuriel:\{mobId:\d+,nome:"/), 'a tabela dos Chefes de Guilda');
  const gb = val(declNameAt(src, gbIdx, 'a tabela dos Chefes de Guilda'));
  for (const t of [wb, gb]) for (const [k, b] of Object.entries(t)) if (!b?.mobId || !b?.stats?.level || !Array.isArray(b?.kit)) throw new Error(`endgame: chefe ${k} com forma inesperada`);

  // catálogo de monstros: Z=[{id:1002,aegis:"PORING",name:"Poring",level:...}, ...]
  const mobIdx = must(src.search(/=\[\{id:1002,aegis:"PORING",name:"Poring",level/), 'o catálogo de monstros') + 1;
  const mobs = val(declNameAt(src, mobIdx, 'o catálogo de monstros'));
  if (!Array.isArray(mobs) || mobs.length < 1000) throw new Error('endgame: catálogo de monstros com forma inesperada');
  const byId = new Map(mobs.map((m) => [m.id, m]));

  // id → sprite: W={...,1916:"morocc",1917:"morocc",1918:"morocc_1",...} (o primeiro mapa; os outros são _die/_attack)
  const sprIdx = must(src.search(/1916:"morocc",1917:"morocc",1918:"morocc_1"/), 'o mapa de sprites dos monstros');
  const sprStart = src.lastIndexOf('{', sprIdx);
  const sprites = val(declNameAt(src, sprStart, 'o mapa de sprites dos monstros'));

  const boss = (key, b, tipo) => {
    const m = byId.get(b.mobId);
    if (!m) throw new Error(`endgame: mob ${b.mobId} (${key}) fora do catálogo`);
    // mesma composição do jogo (K9l): catálogo + status da arena, MATK em atk2, nome da arena
    const mob = {
      id: m.id, aegis: m.aegis, name: b.nome, level: b.stats.level, hp: m.hp, atk: b.stats.atk, atk2: b.stats.matk,
      def: b.stats.def, mdef: b.stats.mdef, dex: m.dex, element: m.element, race: m.race, size: m.size,
      boss: !!m.boss, mvp: !!m.mvp, aspd: b.stats.aspd,
    };
    return {
      id: key, tipo, nome: b.nome, apelido: b.apelido ?? null, mobId: b.mobId, nomeCatalogo: m.name,
      sprite: sprites[b.mobId] ?? null,
      elementoMob: m.element, elementoNivel: m.elementLv ?? null, elementoArena: b.elemento ?? null,
      raca: m.race, tamanho: m.size, hpCatalogo: m.hp,
      stats: b.stats,
      kit: b.kit.map((s) => ({ key: s.key, elemento: s.element, conjuracaoMs: s.castMs, recargaMs: s.cdMs })),
      lacaios: (b.lacaios ?? []).map((l) => ({ mobId: l.mobId, nome: l.nome, sprite: sprites[l.mobId] ?? null })),
      mob,
    };
  };

  // ---- motor da arena (jogo-*.js) -----------------------------------------
  const arena = extractArena(fs.readFileSync(jogoFile, 'utf8'));

  // ---- Torre (Game-*.js: regras exibidas; os andares vêm do servidor) ------
  const game = fs.readFileSync(gameFile, 'utf8');
  const torre = {
    tempoPadraoS: num(must(game.match(/timer_s\?\?(\d+)/), 'o tempo padrão do andar')[1]),
    guardiaoACada: num(must(game.match(/boss_every\?\?(\d+)/), 'o intervalo do Guardião')[1]),
    thanatosACada: num(must(game.match(/thanatos_every\?\?(\d+)/), 'o intervalo de Thanatos')[1]),
    vitoria: 'matar a quota de monstros comuns E derrubar o chefe do andar dentro do tempo',
    falhas: {
      quota: must(game.match(/s\.motivo==="quota"\?a\("([^"]+)"\)/), 'a explicação de falta de abates')[1],
      tempo: must(game.match(/s\.motivo==="tempo"\?a\("([^"]+)"\)/), 'a explicação de tempo esgotado')[1],
      wipe: must(game.match(/s\.motivo==="wipe"\?a\("([^"]+)"\)/), 'a explicação de derrota')[1],
    },
    thanatos: must(game.match(/nome:a\("Thanatos a cada \{n\} andares",\{n:[\w$]+\}\),detalhe:a\("([^"]+)"\)/), 'a descrição de Thanatos')[1],
  };

  return {
    chefesMundiais: Object.entries(wb).map(([k, b]) => boss(k, b, 'mundial')),
    chefesGuilda: Object.entries(gb).map(([k, b]) => boss(k, b, 'guilda')),
    arena,
    torre,
  };
}

const download = (url) => safeGet(url, { maxBytes: 16 << 20 });

/** retrato: primeiro quadro da ação 0 (parado, de frente), com todas as camadas do quadro compostas como o
 *  jogo desenha (centro de cada camada em x, y; espelho; cor/alfa), sem perda e sem reescala */
export async function portrait(sprite, dest) {
  const meta = JSON.parse((await download(`${ASSET_CDN}/sprites/mob/${sprite}.json`)).toString('utf8'));
  const sheet = decodePng(await download(`${ASSET_CDN}/sprites/mob/${sprite}.png`));
  const layers = meta.actions?.[0]?.[0]?.length ? meta.actions[0][0] : [{ frame: 0, x: 0, y: 0, mirror: 0 }];
  const img = composeLayers(sheet, meta.frames, layers);
  fs.writeFileSync(dest, encodePng(img));
  return { arquivo: path.basename(dest), largura: img.width, altura: img.height, camadas: layers.length };
}

/** extrai e grava public/data/endgame.json; com sprites=true baixa e recorta os retratos dos chefes */
export async function writeEndgame({ sprites = false } = {}) {
  const man = JSON.parse(fs.readFileSync(path.join(CACHE, 'manifest.json'), 'utf8'));
  const out = extractEndgame({
    gamedataFile: path.join(CACHE, man.gamedata),
    jogoFile: path.join(CACHE, man.entry),
    gameFile: path.join(CACHE, man.game ?? fs.readdirSync(CACHE).find((f) => /^Game-.*\.js$/.test(f))),
  });
  const imgDir = path.join(ROOT, 'public', 'assets', 'bosses');
  if (sprites) {
    fs.mkdirSync(imgDir, { recursive: true });
    for (const b of [...out.chefesMundiais, ...out.chefesGuilda]) {
      if (!b.sprite) continue;
      b.retrato = await portrait(b.sprite, path.join(imgDir, `${b.sprite}.png`));
      console.log(`  retrato ${b.nome}: ${b.retrato.largura}×${b.retrato.altura}`);
    }
    fs.writeFileSync(path.join(imgDir, 'tower.png'), await download(`${ORIGIN}/icons/tower.png`));
  } else {
    // mantém os retratos já baixados (e os metadados do recorte gravados quando foram gerados)
    let prev = {};
    try {
      const old = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'data', 'endgame.json'), 'utf8'));
      for (const x of [...(old.chefesMundiais ?? []), ...(old.chefesGuilda ?? [])]) if (x.sprite && x.retrato) prev[x.sprite] = x.retrato;
    } catch { prev = {}; }
    for (const b of [...out.chefesMundiais, ...out.chefesGuilda]) {
      const f = path.join(imgDir, `${b.sprite}.png`);
      if (b.sprite && fs.existsSync(f)) {
        const img = decodePng(fs.readFileSync(f));
        const p0 = prev[b.sprite];
        b.retrato = p0 && p0.largura === img.width && p0.altura === img.height ? p0 : { arquivo: `${b.sprite}.png`, largura: img.width, altura: img.height };
      }
    }
  }
  const data = {
    _meta: { fonte: ORIGIN, gamedata: man.gamedata, jogo: man.entry, game: man.game ?? null, extraidoEm: new Date().toISOString() },
    ...out,
  };
  fs.writeFileSync(path.join(DATA_OUT, 'endgame.json'), JSON.stringify(data, null, 1));
  return out;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const out = await writeEndgame({ sprites: process.argv.includes('--sprites') });
  console.log(`✓ endgame.json: ${out.chefesMundiais.length} chefes mundiais, ${out.chefesGuilda.length} de guilda, luta de ${out.arena.duracaoS}s`);
}
