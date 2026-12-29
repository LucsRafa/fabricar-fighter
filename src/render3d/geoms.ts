// Formas do FF.GL (esfera, meia esfera, caixa, toro, anel, cilindros) como BufferGeometry do Three.
// Os vértices vêm do próprio FF.GL (mesh.raw), então o boneco fica com o mesmo formato.
// Cada lote recebe uma BufferGeometry própria, mas os atributos (e o buffer na placa) são compartilhados.
import * as THREE from 'three';
import { FF } from './ff';

export class GeomBank {
  private base = new Map<string, THREE.BufferGeometry>();

  private source(key: string): THREE.BufferGeometry {
    let g = this.base.get(key);
    if (g) return g;
    const mesh = FF().GL.mesh(key) || FF().GL.mesh('box');
    const r = mesh.raw;
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(r.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(r.nor, 3));
    g.setIndex(r.idx);
    g.computeBoundingSphere();
    this.base.set(key, g);
    return g;
  }

  get(key: string): THREE.BufferGeometry {
    const src = this.source(key);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', src.getAttribute('position'));
    g.setAttribute('normal', src.getAttribute('normal'));
    g.setIndex(src.getIndex());
    g.boundingSphere = src.boundingSphere;
    return g;
  }
}
