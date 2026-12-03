// Download seguro para os extratores e a sincronização: só origens autorizadas do RagnaIdle, tempo limite,
// tamanho máximo, poucas tentativas e nenhum cookie/credencial. O conteúdo baixado é tratado como DADO:
// nunca é executado (os bundles são lidos por AST, ver static-eval.mjs).
export const ALLOWED_HOSTS = new Set(['www.ragnaidle.com.br', 'ragnaidle.com.br', 'arquivos.ragnaidle-cdn.com']);
const UA = { 'User-Agent': 'RagnaForge-data-sync (open source, non-commercial; github.com/Neexo/RagnaForge)' };

export class NetError extends Error {
  constructor(msg, kind) { super(msg); this.kind = kind; }
}

/**
 * GET com limites. `maxBytes` aborta downloads grandes demais; `timeoutMs` por tentativa; `tries` tentativas
 * para falhas de rede e 5xx (4xx não repete). Devolve Buffer.
 */
export async function safeGet(url, { maxBytes = 64 << 20, timeoutMs = 60_000, tries = 3, fetchImpl = globalThis.fetch } = {}) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !ALLOWED_HOSTS.has(u.hostname)) throw new NetError(`origem não autorizada: ${u.origin}`, 'origin');
  let last;
  for (let i = 0; i < tries; i++) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetchImpl(url, { headers: UA, signal: ctl.signal, redirect: 'follow', credentials: 'omit' });
      if (r.url && r.url !== url) {
        const ru = new URL(r.url);
        if (ru.protocol !== 'https:' || !ALLOWED_HOSTS.has(ru.hostname)) throw new NetError(`redirecionado para origem não autorizada: ${ru.origin}`, 'origin');
      }
      if (!r.ok) {
        const e = new NetError(`${r.status} ao baixar ${url}`, r.status >= 500 ? 'http5xx' : 'http4xx');
        if (r.status < 500) throw e;
        last = e;
        continue;
      }
      const len = Number(r.headers?.get?.('content-length') ?? 0);
      if (len > maxBytes) throw new NetError(`${url}: ${len} bytes passa do limite de ${maxBytes}`, 'size');
      // leitura em fluxo: o limite vale DURANTE a transferência (nada além de maxBytes fica na memória)
      if (r.body && typeof r.body.getReader === 'function') {
        const reader = r.body.getReader();
        const parts = [];
        let total = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => {});
            ctl.abort();
            throw new NetError(`${url}: passou de ${maxBytes} bytes durante o download`, 'size');
          }
          parts.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
        }
        return Buffer.concat(parts, total);
      }
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > maxBytes) throw new NetError(`${url}: ${buf.length} bytes passa do limite de ${maxBytes}`, 'size');
      return buf;
    } catch (e) {
      if (e instanceof NetError && e.kind !== 'http5xx') throw e;
      last = e instanceof NetError ? e : new NetError(`falha de rede em ${url}: ${e.name === 'AbortError' ? 'tempo esgotado' : e.message}`, 'network');
    } finally {
      clearTimeout(t);
    }
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
  throw last;
}

/** PNG válido: assinatura, IHDR e dimensões razoáveis (rejeita páginas HTML de erro servidas como imagem). */
export function isValidPng(buf, maxSide = 4096) {
  if (!buf || buf.length < 33) return false;
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (!sig.every((b, i) => buf[i] === b)) return false;
  if (buf.toString('ascii', 12, 16) !== 'IHDR') return false;
  const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20);
  if (!w || !h || w > maxSide || h > maxSide) return false;
  // termina em IEND (arquivo completo)
  return buf.toString('ascii', buf.length - 8, buf.length - 4) === 'IEND';
}
