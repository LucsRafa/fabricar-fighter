// Lutadores, robô GLPI, Vitor e carro do Uber no mundo 3D da arena.
// A pose continua vindo do jogo (FF.Anim.pose → FF.GL.buildActor monta as peças no espaço do boneco).
// Aqui cada peça vai para um lote instanciado já na posição do mundo: o boneco fica no plano da luta,
// na mesma posição em que o 2D o desenharia (a tela do jogo é a projeção do plano z da arena).
import * as THREE from 'three';
import { FF, mul4, type Mat } from './ff';
import type { Batches } from './Batches';
import { patch, rimUniforms, skinnedDepth, standard } from './materials';

export interface Place {
  W: Float32Array; // boneco → mundo (posição, base do eixo da luta, achatamento)
  s: number; // pixels do canvas 2D por unidade do boneco (para as estampas)
}

const PW = new Float32Array(16);
const tmp = new Float32Array(16);

// Descobre onde o boneco está no mundo a partir da transformação do canvas 2D (a mesma que o
// desenho 2D usaria): x, altura, profundidade (pela escala k = CAM_D/(CAM_D+z)) e para onde olha.
export function place(ctx: CanvasRenderingContext2D, B: any, scale = 1): Place | null {
  const ff = FF();
  const m = ctx.getTransform();
  const q = ctx.canvas.width / ff.W;
  const a = m.a / q, d = m.d / q, e = m.e / q, fy = m.f / q;
  const cam = B.cam;
  const zoom = cam.zoom || 1;
  const k = Math.abs(a) / zoom;
  if (!(k > 0.05)) return null;
  const CD = ff.Arena.CAM_D, CH = ff.Arena.CAM_H;
  const z = CD / k - CD;
  const x = cam.x + (e - ff.W / 2 - cam.sx) / (zoom * k);
  const oy = -CH * (1 - k);
  const y = ((fy - ff.GROUND_Y - cam.sy) / zoom - oy) / k;
  const st = B.arena;
  const w = st.world(x, z);
  const dx = st.d[0], dz = st.d[1];
  const sq = Math.abs(d) / Math.abs(a); // achatamento (squash) só na altura
  // colunas: x do boneco → eixo da luta; y → cima; z do boneco (para a câmera) → -n
  PW.set([dx * scale, 0, dz * scale, 0, 0, sq * scale, 0, 0, dz * scale, 0, -dx * scale, 0, w[0], -y, w[1], 1]);
  return { W: PW, s: Math.abs(m.a) };
}

// peças montadas pelo FF.GL → lotes
export function pushItems(batch: Batches, W: Mat, items: any[], skins: SkinPool, owner: object): void {
  for (const it of items) {
    if (it.sk) {
      skins.show(owner, it, W);
      continue;
    }
    mul4(tmp, 0, W, it.m);
    batch.push(it.mesh.key, tmp, it.col, it.a, it.shine, it.emit, it.pele);
  }
}

// ---------------- skins .glb (14 ossos) ----------------
interface SkinMesh {
  mesh: THREE.Mesh;
  uB: { value: Float32Array };
  uEmit: { value: number };
  used: boolean;
}

export class SkinPool {
  private geo = new Map<object, THREE.BufferGeometry>();
  private pool = new Map<object, Map<object, SkinMesh>>();
  readonly rim = rimUniforms('fighter');
  private cast = true;

  constructor(private scene: THREE.Scene, private layer: number) {}

  private geometry(sk: any): THREE.BufferGeometry {
    let g = this.geo.get(sk);
    if (g) return g;
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(sk.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(sk.nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(sk.col, 3)); // cores do glTF já são lineares
    g.setAttribute('aBone', new THREE.BufferAttribute(sk.bone, 1));
    if (sk.pele) g.setAttribute('aPele', new THREE.BufferAttribute(sk.pele, 1)); // pele do corpo esculpido (dispersão)
    g.setIndex(new THREE.BufferAttribute(sk.idx, 1));
    this.geo.set(sk, g);
    return g;
  }

  // partida nova: libera as skins da partida anterior
  reset(): void {
    for (const byOwner of this.pool.values())
      for (const s of byOwner.values()) {
        this.scene.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        (s.mesh.customDepthMaterial as THREE.Material).dispose();
      }
    this.pool.clear();
  }

  begin(): void {
    for (const byOwner of this.pool.values()) for (const s of byOwner.values()) s.used = false;
  }

  show(owner: object, it: any, W: Mat): void {
    let byOwner = this.pool.get(owner);
    if (!byOwner) this.pool.set(owner, (byOwner = new Map()));
    let s = byOwner.get(it.sk);
    if (!s) {
      const uB = { value: new Float32Array(16 * 14) };
      const uEmit = { value: 0 };
      const mat = standard(false);
      mat.vertexColors = true;
      mat.roughness = 0.5;
      const rim = it.rim ? Object.assign({}, this.rim, { uRimW: { value: new THREE.Color(it.rim[0], it.rim[1], it.rim[2]).multiplyScalar(0.7) } }) : this.rim;
      patch(mat, rim, { skinned: { uB, uEmit }, key: 'skin' + (it.rim ? '-rim' : '') });
      const mesh = new THREE.Mesh(this.geometry(it.sk), mat);
      mesh.customDepthMaterial = skinnedDepth(uB);
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = this.cast;
      mesh.layers.set(this.layer);
      this.scene.add(mesh);
      s = { mesh, uB, uEmit, used: false };
      byOwner.set(it.sk, s);
    }
    s.used = true;
    s.uB.value.set(it.bones);
    s.uEmit.value = it.emit || 0;
    const mat = s.mesh.material as THREE.MeshStandardMaterial;
    mat.color.setRGB(it.col[0], it.col[1], it.col[2]);
    mat.opacity = it.a;
    mat.transparent = it.a < 1;
    mat.depthWrite = it.a >= 1;
    mul4(tmp, 0, W, it.m);
    s.mesh.matrix.fromArray(tmp);
    s.mesh.matrixWorld.copy(s.mesh.matrix);
  }

  end(): void {
    for (const byOwner of this.pool.values()) for (const s of byOwner.values()) s.mesh.visible = s.used;
  }

  setShadows(cast: boolean): void {
    this.cast = cast;
    for (const byOwner of this.pool.values()) for (const s of byOwner.values()) s.mesh.castShadow = cast;
  }
}
