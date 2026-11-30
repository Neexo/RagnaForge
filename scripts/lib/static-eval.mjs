// Avaliador ESTÁTICO de literais de um bundle JS minificado.
//
// Nunca executa o código do bundle: só percorre a AST (acorn) e converte
// nós literais (objetos, arrays, números, strings, !0/!1, void 0, spreads e
// referências a outras declarações literais) em valores JSON. Qualquer nó
// que não seja dado puro (funções, chamadas, operadores) gera erro
// "NotStatic" — a declaração é então tratada como código, não como dado.
import * as acorn from 'acorn';

export class NotStatic extends Error {}

export function parseBundle(source) {
  const ast = acorn.parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
  const decls = new Map(); // nome -> nó init (VariableDeclarator)
  const statements = []; // statements top-level que não são declarações
  const imports = new Map(); // nome local -> { from, imported }
  for (const node of ast.body) {
    if (node.type === 'VariableDeclaration') {
      for (const d of node.declarations) if (d.id.type === 'Identifier') decls.set(d.id.name, d);
    } else if (node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') {
      decls.set(node.id.name, node);
    } else if (node.type === 'ImportDeclaration') {
      for (const s of node.specifiers) imports.set(s.local.name, { from: node.source.value, imported: s.imported?.name });
    } else if (node.type !== 'ExportNamedDeclaration') {
      statements.push(node);
    }
  }
  return { ast, decls, statements, imports, source };
}

/**
 * Cria um avaliador com memo: avaliar o mesmo nome duas vezes devolve o
 * MESMO objeto (preserva aliases do tipo `const S = RY`).
 * `identityCalls`: nomes de funções de tradução (ex.: o("texto")) que
 * devolvem o próprio argumento literal.
 */
export function createEvaluator(bundle, { identityCalls = [] } = {}) {
  const memo = new Map();
  const inProgress = new Set();
  const identity = new Set(identityCalls);

  function evalName(name) {
    if (memo.has(name)) return memo.get(name);
    const d = bundle.decls.get(name);
    if (!d || d.type !== 'VariableDeclarator' || !d.init) throw new NotStatic(`sem declaração literal: ${name}`);
    if (inProgress.has(name)) throw new NotStatic(`ciclo em ${name}`);
    inProgress.add(name);
    try {
      const v = evalNode(d.init);
      memo.set(name, v);
      return v;
    } finally {
      inProgress.delete(name);
    }
  }

  function keyOf(prop) {
    if (prop.computed) {
      const k = evalNode(prop.key);
      if (typeof k !== 'string' && typeof k !== 'number') throw new NotStatic('chave computada não literal');
      return String(k);
    }
    if (prop.key.type === 'Identifier') return prop.key.name;
    if (prop.key.type === 'Literal') return String(prop.key.value);
    throw new NotStatic('chave desconhecida');
  }

  // Escopo local mínimo para o padrão `[[...]].map(([a,b]) => ({...}))`.
  // Só identificadores dos parâmetros e .toLowerCase()/.toUpperCase() em
  // template — nada mais é interpretado.
  let scope = null;
  function evalMapCall(n) {
    const fn = n.arguments[0];
    if (n.arguments.length !== 1 || fn.type !== 'ArrowFunctionExpression' || fn.body.type !== 'ObjectExpression' || fn.params.length !== 1)
      throw new NotStatic('map não suportado');
    const list = evalNode(n.callee.object);
    if (!Array.isArray(list)) throw new NotStatic('map de não-array');
    const p = fn.params[0];
    return list.map((item) => {
      const local = new Map();
      if (p.type === 'Identifier') local.set(p.name, item);
      else if (p.type === 'ArrayPattern') p.elements.forEach((el, i) => el && local.set(el.name, item[i]));
      else throw new NotStatic('parâmetro não suportado');
      const prev = scope;
      scope = local;
      try {
        return evalNode(fn.body);
      } finally {
        scope = prev;
      }
    });
  }

  function evalNode(n) {
    if (scope && n.type === 'Identifier' && scope.has(n.name)) return scope.get(n.name);
    if (scope && n.type === 'TemplateLiteral') {
      let s = n.quasis[0].value.cooked;
      n.expressions.forEach((ex, i) => {
        let v;
        if (ex.type === 'Identifier') v = evalNode(ex);
        else if (ex.type === 'CallExpression' && ex.arguments.length === 0 && ex.callee.type === 'MemberExpression' &&
          ['toLowerCase', 'toUpperCase'].includes(ex.callee.property.name)) v = String(evalNode(ex.callee.object))[ex.callee.property.name]();
        else throw new NotStatic('expressão de template');
        s += String(v) + n.quasis[i + 1].value.cooked;
      });
      return s;
    }
    if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && !n.callee.computed && n.callee.property.name === 'map')
      return evalMapCall(n);
    switch (n.type) {
      case 'Literal':
        if (n.regex) return { __regex: n.regex.pattern, flags: n.regex.flags };
        return n.value;
      case 'TemplateLiteral':
        if (n.expressions.length) throw new NotStatic('template com expressão');
        return n.quasis.map((q) => q.value.cooked).join('');
      case 'ArrayExpression': {
        const out = [];
        for (const el of n.elements) {
          if (el === null) out.push(undefined);
          else if (el.type === 'SpreadElement') out.push(...evalNode(el.argument));
          else out.push(evalNode(el));
        }
        return out;
      }
      case 'ObjectExpression': {
        const out = {};
        for (const p of n.properties) {
          if (p.type === 'SpreadElement') Object.assign(out, evalNode(p.argument));
          else if (p.kind !== 'init' || p.method) throw new NotStatic('método em objeto');
          else if (p.value.type === 'ArrowFunctionExpression' || p.value.type === 'FunctionExpression') {
            out[keyOf(p)] = { __fn: true }; // marca, nunca executa
          } else out[keyOf(p)] = evalNode(p.value);
        }
        return out;
      }
      case 'Identifier':
        if (n.name === 'undefined') return undefined;
        return evalName(n.name);
      case 'UnaryExpression': {
        if (n.operator === 'void') return undefined;
        const v = evalNode(n.argument);
        if (n.operator === '!') return !v;
        if (n.operator === '-') return -v;
        if (n.operator === '+') return +v;
        throw new NotStatic('operador unário ' + n.operator);
      }
      case 'BinaryExpression': {
        // só aritmética entre literais numéricos (ex.: 1/0 = Infinity)
        const a = evalNode(n.left);
        const b = evalNode(n.right);
        if (typeof a !== 'number' || typeof b !== 'number') throw new NotStatic('binário não numérico');
        if (n.operator === '/') return a / b;
        if (n.operator === '*') return a * b;
        if (n.operator === '+') return a + b;
        if (n.operator === '-') return a - b;
        throw new NotStatic('operador ' + n.operator);
      }
      case 'MemberExpression': {
        const obj = evalNode(n.object);
        const key = n.computed ? evalNode(n.property) : n.property.name;
        if (obj == null) throw new NotStatic('membro de nulo');
        return obj[key];
      }
      case 'CallExpression':
        if (n.callee.type === 'Identifier' && identity.has(n.callee.name) && n.arguments[0]) return evalNode(n.arguments[0]);
        throw new NotStatic('chamada');
      default:
        throw new NotStatic(n.type);
    }
  }

  return { evalName, evalNode, has: (name) => bundle.decls.has(name) };
}

/** Texto-fonte de uma declaração/statement (para relatórios). */
export function sourceOf(bundle, node, max = 200) {
  return bundle.source.slice(node.start, Math.min(node.end, node.start + max));
}
