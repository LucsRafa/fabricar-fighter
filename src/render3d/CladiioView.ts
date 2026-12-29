// Cladiio (o "stand" do super do Andinho) em 3D, com as peças dos lotes (Fase 3). Segue o desenho 2D
// do FF.Anim.drawCladiio: tronco em V roxo, núcleo branco, circuitos, ombreiras, cabeça com visor e
// punhos (com os fantasmas de velocidade ao golpear). A aura e a cauda de código continuam no 2D,
// atrás; a expressão do visor (^ ^ / > <) também é 2D, por cima.
import { FF } from './ff';

type Item = { mesh: { key: string }; m: Float32Array | number[]; col: number[]; a: number; shine: number; emit: number };

const cor = (hex: string): number[] => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255];
const ROXO = cor('#9B6BFF'), CIANO = cor('#4DF3E8'), BRANCO = cor('#E9FFFD'), CABECA = cor('#1B1440'), LILAS = cor('#B9A6FF'), ROSA = cor('#FF5C8A');

/** peças do Cladiio no espaço do boneco (x para a frente, y para cima, z para a câmera) */
export function cladiioItems(e: any, time: number): Item[] {
  const M = FF().GL.M;
  const out: Item[] = [];
  const al = e.alpha == null ? 1 : e.alpha;
  const put = (key: string, m: any, col: number[], a = 1, emit = 0, shine = 40) => out.push({ mesh: { key }, m, col, a: a * al, shine, emit });
  const bob = -Math.sin(time * 0.15) * 6; // no 2D, +y é para baixo
  const T = (x: number, y: number, z: number) => M.T(x, y + bob, z);
  // tronco em V: cone de 34 (cintura) a 90 (ombros), achatado na profundidade
  put('c' + (90 / 34).toFixed(2), M.mul(T(0, 170, 0), M.S(34, 200, 34 * 0.55)), ROXO, 0.92, 0.35);
  // núcleo e circuitos
  put('sphere', M.mul(T(0, 200, 22), M.S(16, 16, 10)), BRANCO, 1, 1);
  put('box', M.mul(T(-20, 180, 20), M.S(3, 60, 3)), BRANCO, 0.8, 0.8);
  put('box', M.mul(T(18, 170, 20), M.S(3, 100, 3)), BRANCO, 0.8, 0.8);
  // ombreiras ({ e }): anéis virados para a câmera (o toro já nasce no plano xy)
  for (const s of [-1, 1]) put('torus', M.mul(T(s * 104, 262, 0), M.S(34, 34, 34)), CIANO, 1, 0.6);
  // cabeça e visor (que fica rosa ao golpear: "> <")
  put('sphere', M.mul(T(0, 330, 0), M.S(58, 54, 42)), CABECA, 1, 0.1, 60);
  put('ring', M.mul(T(0, 330, 8), M.S(58, 58, 58)), LILAS, 1, 0.5);
  put('box', M.mul(T(0, 330, 40), M.S(84, 20, 8)), e.striking ? ROSA : CIANO, 1, 1);
  // punhos
  const punho = (x: number, y: number, a: number) => {
    put('sphere', M.mul(T(x, y, 10), M.S(34, 30, 24)), ROXO, a, 0.45);
    put('ring', M.mul(T(x, y, 16), M.S(34, 34, 34)), BRANCO, a, 0.7);
  };
  if (e.striking) {
    const ext = e.punchExt || 0;
    for (let k = 3; k >= 0; k--) punho(80 + ext * 140 - k * 34, 230 - ((k * 23) % 40) + 20, 1 - k * 0.22);
    // linhas de velocidade
    const len = ext * 180;
    if (len > 1) for (let k = 0; k < 5; k++) put('box', M.mul(T(60 + len / 2, 280 - k * 22, 30), M.S(len, 3, 3)), BRANCO, 0.6, 1);
    punho(-70, 190, 0.8);
  } else {
    punho(-96, 190, 1);
    punho(96, 190, 1);
  }
  return out;
}
