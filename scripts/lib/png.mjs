// PNG mínimo (RGBA 8 bits, sem entrelaçamento) com o zlib do Node: ler, recortar e gravar.
// Usado só para recortar um quadro das folhas de sprite originais do jogo (sem dependência nova).
import zlib from 'node:zlib';

const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** decodifica um PNG RGBA 8 bits sem entrelaçamento → { width, height, data (RGBA) } */
export function decodePng(buf) {
  if (!buf.subarray(0, 8).equals(SIG)) throw new Error('png: assinatura inválida');
  let pos = 8, width = 0, height = 0, depth = 0, color = 0, interlace = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const body = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4);
      depth = body[8]; color = body[9]; interlace = body[12];
    } else if (type === 'IDAT') idat.push(body);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (depth !== 8 || color !== 6 || interlace !== 0) throw new Error(`png: formato não suportado (profundidade ${depth}, cor ${color}, entrelaçado ${interlace})`);
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = 4, stride = width * bpp;
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const prev = y ? out.subarray((y - 1) * stride, y * stride) : null;
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp] : 0;
      const b = prev ? prev[x] : 0;
      const c = prev && x >= bpp ? prev[x - bpp] : 0;
      let v = line[x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (f !== 0) throw new Error(`png: filtro ${f} desconhecido`);
      cur[x] = v & 0xff;
    }
  }
  return { width, height, data: out };
}

/** recorta um retângulo da imagem decodificada */
export function cropRgba(img, x, y, w, h) {
  const out = Buffer.alloc(w * h * 4);
  for (let j = 0; j < h; j++) img.data.copy(out, j * w * 4, ((y + j) * img.width + x) * 4, ((y + j) * img.width + x + w) * 4);
  return { width: w, height: h, data: out };
}

/** grava RGBA 8 bits (filtro 0 por linha), sem perda */
export function encodePng(img) {
  const stride = img.width * 4;
  const raw = Buffer.alloc((stride + 1) * img.height);
  for (let y = 0; y < img.height; y++) img.data.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  const chunk = (type, body) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(body.length);
    const tb = Buffer.concat([Buffer.from(type, 'latin1'), body]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(tb));
    return Buffer.concat([len, tb, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.width, 0); ihdr.writeUInt32BE(img.height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([SIG, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/**
 * Compõe as camadas de um quadro de sprite (formato ACT do jogo: cada camada é um quadro da folha com o
 * CENTRO em (x, y), espelhamento opcional e cor/alfa `c` = [r, g, b, a]) na ordem dada, com "source-over".
 * Devolve a imagem recortada no retângulo que contém todas as camadas.
 */
export function composeLayers(sheet, frames, layers) {
  const boxes = layers.map((l) => {
    const f = frames[l.frame];
    const left = Math.round(l.x - f.w / 2), top = Math.round(l.y - f.h / 2);
    return { l, f, left, top };
  });
  const x0 = Math.min(...boxes.map((b) => b.left)), y0 = Math.min(...boxes.map((b) => b.top));
  const x1 = Math.max(...boxes.map((b) => b.left + b.f.w)), y1 = Math.max(...boxes.map((b) => b.top + b.f.h));
  const W = x1 - x0, H = y1 - y0;
  const out = Buffer.alloc(W * H * 4);
  for (const { l, f, left, top } of boxes) {
    const tint = l.c ?? [255, 255, 255, 255];
    for (let j = 0; j < f.h; j++) for (let i = 0; i < f.w; i++) {
      const si = ((f.y + j) * sheet.width + (f.x + (l.mirror ? f.w - 1 - i : i))) * 4;
      const sa = (sheet.data[si + 3] / 255) * (tint[3] / 255);
      if (sa <= 0) continue;
      const di = ((top - y0 + j) * W + (left - x0 + i)) * 4;
      const da = out[di + 3] / 255;
      const oa = sa + da * (1 - sa);
      for (let k = 0; k < 3; k++) {
        const sc = (sheet.data[si + k] * tint[k]) / 255;
        out[di + k] = Math.round((sc * sa + out[di + k] * da * (1 - sa)) / oa);
      }
      out[di + 3] = Math.round(oa * 255);
    }
  }
  return { width: W, height: H, data: out };
}
