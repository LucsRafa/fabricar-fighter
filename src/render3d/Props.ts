// Objetos de cena dos especiais que não são lutadores.
// - Carro do Uber (Marcelão): peças do FF.GL.carItems, rodas girando, no plano da luta.
// - Robô GLPI (Ed) e Vitor (Uber) são "lutadores" do jogo e passam pelo FighterView.
// - Raquete do tamboréu, Oreo, celular, notebook e caixa vêm dentro do boneco (FF.GL.buildActor).
import { FF } from './ff';
import { place, pushItems, type SkinPool } from './FighterView';
import type { Batches } from './Batches';

export function drawCar(ctx: CanvasRenderingContext2D, B: any, batch: Batches, skins: SkinPool, car: any): boolean {
  const mola = suspensao(car); // antes do retorno: fora da tela a mola continua acompanhando o carro
  const pl = place(ctx, B);
  if (!pl) return true;
  const G = FF().GL;
  const M = G.M;
  const facing = ctx.getTransform().a < 0 ? -1 : 1;
  const A = M.mul(M.Ry(-G.yaw * facing * 0.7), M.S(facing, 1, 1));
  pushItems(batch, pl.W, G.carItems(car, A, mola), skins, car);
  return true;
}

// suspensão do carro: mola amortecida movida pela aceleração (diferença de velocidade entre quadros
// desenhados). Só visual; a lógica do Uber não lê esses campos.
type Mola = { x: number; v: number; tilt: number; w: number; t: number; bob: number };
const MOLA = new WeakMap<object, Mola>();
function suspensao(car: any): Mola {
  let s = MOLA.get(car);
  if (!s) MOLA.set(car, (s = { x: car.x, v: 0, tilt: 0, w: 0, t: 0, bob: 0 }));
  const v = (car.x - s.x) * (car.facing || 1);
  const acel = Math.max(-40, Math.min(40, v - s.v));
  s.x = car.x;
  s.v = v;
  // acelerando, o nariz sobe (a traseira afunda); freando, mergulha
  s.w += acel * 0.0009 - s.tilt * 0.18 - s.w * 0.25;
  s.tilt = Math.max(-0.09, Math.min(0.09, s.tilt + s.w));
  s.t += Math.min(1, Math.abs(v) / 30);
  s.bob = Math.abs(v) > 1 ? Math.sin(s.t * 0.9) * 1.6 : 0;
  return s;
}
