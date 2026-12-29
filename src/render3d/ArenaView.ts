// Arena: as peças de FF.Arena.build() (já com matriz no mundo) entram nos lotes instanciados.
// Por quadro só se decide o que aparece (o que fica entre a câmera e a luta some, como no FF.GL),
// gira o que gira e pisca o que pisca. Nenhuma malha é criada depois do primeiro quadro.
import { FF, mul4, type Mat } from './ff';
import type { Batches } from './Batches';

const tmp = new Float32Array(16);

export function fillArena(batch: Batches, items: any[], V: Mat, time: number): void {
  const M = FF().GL.M;
  for (const it of items) {
    const p = it.pos;
    // profundidade do centro na câmera: o que está entre a câmera e a luta não é desenhado
    const dz = -(V[2] * p[0] + V[6] * p[1] + V[10] * p[2] + V[14]);
    if (dz < 760) continue;
    let base: Mat = it.base;
    if (it.pre) base = M.mul(M.mul(it.pre, M.Rz(time * 0.25)), it.sc);
    let emit = it.emit;
    if (it.blink && Math.floor(time / it.blink) % 3 === 0) emit *= 0.25;
    for (let k = 0; k < 16; k++) tmp[k] = base[k];
    batch.push(it.mesh, tmp, it.col, it.a, it.shine, emit);
  }
}

// a câmera do Three recebe exatamente as matrizes do jogo (enquadramento, zoom e tremida iguais)
export function viewProj(V: Mat, P: Mat, out: Float32Array): void {
  mul4(out, 0, P, V);
}
