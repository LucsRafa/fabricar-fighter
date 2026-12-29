// Acesso tipado (frouxo) ao objeto global do jogo. Os módulos legados (src/*.js) põem tudo em window.FF.
// O render3d só LÊ o estado do jogo; nunca muda lutador, golpe ou colisão.
/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    FF: any;
  }
}

export const FF = (): any => window.FF;

// matriz 4x4 coluna-maior (mesmo formato do FF.GL.M e do Three)
export type Mat = ArrayLike<number>;

// out = a · b (coluna-maior), sem alocar
export function mul4(out: Float32Array | number[], o: number, a: Mat, b: Mat): void {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    out[o + c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[o + c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[o + c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[o + c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
}

// cor sRGB (0–1, como o FF.GL guarda) → linear, com cache por array (o FF.GL reaproveita os arrays por cor)
const linCache = new WeakMap<object, Float32Array>();
const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export function linear(col: ArrayLike<number>): Float32Array {
  const k = col as unknown as object;
  let v = linCache.get(k);
  if (!v) {
    v = new Float32Array([toLin(col[0]), toLin(col[1]), toLin(col[2])]);
    linCache.set(k, v);
  }
  return v;
}

// brilho do FF.GL (expoente especular 1–90) → rugosidade PBR
export const roughOf = (shine: number) => Math.min(0.95, Math.max(0.18, 1 - Math.log(Math.max(1, shine)) / Math.log(140)));
