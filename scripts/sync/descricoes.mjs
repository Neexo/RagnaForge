// Descrições oficiais dos itens e cartas do RagnaIdle, lidas do bundle de dados do jogo por ANÁLISE ESTÁTICA
// (acorn; o código do jogo nunca é executado). Servem às notas de atualização: o texto em português que o próprio
// jogo mostra (efeitos com os nomes das habilidades em português e a forma de obtenção), sem nada escrito à mão.
//   { name: "Carta Hatii de Inverno", desc: `Dano contra chefes +10%. Ao atacar: ... Carta do Natal: ... Tipo: Carta ...` }
import * as acorn from 'acorn';

const texto = (n) => (n?.type === 'Literal' && typeof n.value === 'string' ? n.value
  : n?.type === 'TemplateLiteral' && n.expressions.length === 0 ? n.quasis.map((q) => q.value.cooked).join('') : null);
const chave = (p) => (p.key?.type === 'Identifier' ? p.key.name : p.key?.type === 'Literal' ? String(p.key.value) : null);

/** nome → descrição, de todo objeto literal { name, desc } do bundle */
export function descricoesDoBundle(source) {
  const out = new Map();
  let ast;
  try { ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module' }); } catch { return out; }
  const stack = [ast];
  while (stack.length) {
    const n = stack.pop();
    if (!n || typeof n.type !== 'string') continue;
    if (n.type === 'ObjectExpression') {
      let name = null, desc = null;
      for (const p of n.properties) {
        if (p.type !== 'Property') continue;
        const k = chave(p);
        if (k === 'name') name = texto(p.value);
        else if (k === 'desc') desc = texto(p.value);
      }
      if (name && desc && !out.has(name)) out.set(name, desc);
    }
    for (const k in n) {
      if (k === 'loc' || k === 'start' || k === 'end') continue;
      const v = n[k];
      if (Array.isArray(v)) { for (const x of v) if (x && typeof x.type === 'string') stack.push(x); }
      else if (v && typeof v.type === 'string') stack.push(v);
    }
  }
  return out;
}

/** frases que dizem como conseguir o item (e não um efeito) */
const OBTENCAO = /\b(sortead|obtid|dropad|derrubad|derruba|recompensa|loja|trocad|vendid|fabricad|crafta|ba[uú]\b|caixa de|evento|conquist)/i;
/** gatilho no começo ("Ao atacar: 5% de chance...") vai para o fim: "5% de chance ... ao atacar" */
const GATILHO = /^(Ao [^:]{3,40}):\s*(.+)$/;

/**
 * Divide a descrição oficial em efeitos e forma de obtenção. O rodapé técnico ("Tipo: ... Equipa em: ... Peso: ...")
 * fica de fora. Frases com dois bônus ("ATQ +15% e ATQM +15%") viram dois efeitos.
 */
export function lerDescricao(desc) {
  if (!desc) return null;
  const corpo = desc.replace(/\s+/g, ' ').replace(/\s*(Tipo|Classe|Peso):\s.*$/, '').trim();
  const frases = corpo.split(/(?<=\.)\s+(?=\S)/).map((f) => f.trim().replace(/\.$/, '')).filter(Boolean);
  const efeitos = [], obtencao = [];
  for (const f of frases) {
    // "Carta do Natal: sorteada ..." → obtenção (o rótulo antes dos dois-pontos é contexto)
    if (OBTENCAO.test(f) && !/%/.test(f.split(':').pop())) { obtencao.push(f); continue; }
    const g = GATILHO.exec(f);
    const base = g ? `${g[2].charAt(0).toUpperCase()}${g[2].slice(1)} ${g[1].toLowerCase()}` : f;
    for (const parte of base.split(/\s+e\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕ][^,]*?[+\-−]\s?\d)/)) efeitos.push(parte.replace(/(\s)-(\d)/g, '$1−$2'));
  }
  return { efeitos, ...(obtencao.length ? { obtencao: obtencao.join(' ') } : {}) };
}
