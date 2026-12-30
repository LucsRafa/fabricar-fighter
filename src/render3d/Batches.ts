// Lotes instanciados: um InstancedMesh por forma (esfera, caixa, cilindro…) e por tipo
// (opaco/transparente). Nada é criado por quadro: a cada quadro só se reescrevem as
// matrizes, as cores e os parâmetros das instâncias. Centenas de peças viram ~20 chamadas de desenho.
import * as THREE from 'three';
import { linear, roughOf, type Mat } from './ff';
import { patch, rimUniforms, standard, type Kind, type RimUniforms } from './materials';
import type { GeomBank } from './geoms';

interface Slot {
  mesh: THREE.InstancedMesh;
  mat: Float32Array;
  col: Float32Array;
  par: Float32Array;
  n: number;
  cap: number;
}

export class Batches {
  readonly rim: RimUniforms;
  private slots = new Map<string, Slot>();
  private mats: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial];

  constructor(
    private scene: THREE.Scene,
    private geoms: GeomBank,
    private layer: number,
    private kind: Kind,
    private shadows: { cast: boolean; receive: boolean },
  ) {
    this.rim = rimUniforms(kind);
    this.mats = [standard(false), standard(true)];
    patch(this.mats[0], this.rim, { instanced: true, key: kind + '-op' });
    patch(this.mats[1], this.rim, { instanced: true, key: kind + '-tr' });
  }

  begin(): void {
    for (const s of this.slots.values()) s.n = 0;
  }

  private slot(key: string, transparent: boolean): Slot {
    const id = key + (transparent ? '|t' : '');
    let s = this.slots.get(id);
    if (s && s.n < s.cap) return s;
    const cap = s ? s.cap * 2 : 64;
    const geo = this.geoms.get(key); // geometria própria do lote (os vértices são compartilhados)
    const mesh = new THREE.InstancedMesh(geo, this.mats[transparent ? 1 : 0], cap);
    mesh.frustumCulled = false; // as instâncias andam pela arena inteira; o jogo já descarta o que não aparece
    mesh.layers.set(this.layer);
    mesh.castShadow = this.shadows.cast && !transparent;
    mesh.receiveShadow = this.shadows.receive;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const col = new Float32Array(cap * 3);
    const par = new Float32Array(cap * 3);
    mesh.instanceColor = new THREE.InstancedBufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    geo.setAttribute('iParams', new THREE.InstancedBufferAttribute(par, 3).setUsage(THREE.DynamicDrawUsage));
    if (transparent) mesh.renderOrder = 1;
    const ns: Slot = { mesh, mat: mesh.instanceMatrix.array as Float32Array, col, par, n: 0, cap };
    if (s) {
      // cresceu: copia o que já foi escrito neste quadro e troca a malha
      ns.mat.set(s.mat);
      col.set(s.col);
      par.set(s.par);
      ns.n = s.n;
      this.scene.remove(s.mesh);
      // a geometria antiga não recebe dispose(): ela compartilha posição/normal/índice com os outros lotes e o
      // dispose apagaria esses buffers na placa. Sobra só o iParams antigo, no máximo log2(instâncias) vezes.
      s.mesh.dispose();
    }
    this.scene.add(mesh);
    this.slots.set(id, ns);
    return ns;
  }

  // m: matriz final no mundo (coluna-maior), já calculada por quem chama em `tmp`
  // pele: rugosidade negativa no iParams (o shader usa o módulo e liga a dispersão subsuperficial)
  push(key: string, m: Mat, col: ArrayLike<number>, a: number, shine: number, emit: number, pele?: boolean): void {
    const s = this.slot(key, a < 1);
    const i = s.n++;
    for (let k = 0; k < 16; k++) s.mat[i * 16 + k] = m[k];
    const c = linear(col);
    s.col[i * 3] = c[0];
    s.col[i * 3 + 1] = c[1];
    s.col[i * 3 + 2] = c[2];
    s.par[i * 3] = pele ? -roughOf(shine) : roughOf(shine);
    s.par[i * 3 + 1] = Math.min(1, emit);
    s.par[i * 3 + 2] = a;
  }

  end(): void {
    for (const s of this.slots.values()) {
      s.mesh.count = s.n;
      s.mesh.visible = s.n > 0;
      if (!s.n) continue;
      s.mesh.instanceMatrix.clearUpdateRanges();
      s.mesh.instanceMatrix.addUpdateRange(0, s.n * 16);
      s.mesh.instanceMatrix.needsUpdate = true;
      const ic = s.mesh.instanceColor!;
      ic.clearUpdateRanges();
      ic.addUpdateRange(0, s.n * 3);
      ic.needsUpdate = true;
      const ip = s.mesh.geometry.getAttribute('iParams') as THREE.InstancedBufferAttribute;
      ip.clearUpdateRanges();
      ip.addUpdateRange(0, s.n * 3);
      ip.needsUpdate = true;
    }
  }

  setShadows(cast: boolean, receive: boolean): void {
    this.shadows = { cast, receive };
    for (const [id, s] of this.slots) {
      s.mesh.castShadow = cast && !id.includes('|t');
      s.mesh.receiveShadow = receive;
    }
  }
}
