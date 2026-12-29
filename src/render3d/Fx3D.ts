// Partículas da luta em 3D (Fase 3): faíscas (`streak`) e poeira, fumaça, vapor e chamas (`dot`, `flame`)
// do FF.FX viram um InstancedMesh de quadriláteros no plano da luta, numa chamada de desenho só.
// Os outros efeitos (estrela de impacto, rastro do golpe, ondas, letras de código, textos) continuam
// no 2D, que é onde o traço estilizado deles fica bom.
import * as THREE from 'three';

const MAX = 720; // o FF.FX guarda no máximo 700 partículas
const FRENTE = 60; // um pouco para a frente do plano dos lutadores (para a câmera)

const VERT = /* glsl */ `
attribute vec4 aCor;   // rgb linear + alfa
attribute float aForma; // 0 = faísca (retângulo de pontas redondas), 1 = disco suave
varying vec4 vCor;
varying float vForma;
varying vec2 vUv;
varying float vRazao; // comprimento / largura da faísca (para arredondar as pontas)
void main() {
  vCor = aCor;
  vForma = aForma;
  vUv = uv;
  vec3 ex = vec3(instanceMatrix[0]);
  vec3 ey = vec3(instanceMatrix[1]);
  vRazao = length(ex) / max(1e-3, length(ey));
  gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
varying vec4 vCor;
varying float vForma;
varying vec2 vUv;
varying float vRazao;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float a;
  if (vForma > 0.5) {
    a = 1.0 - smoothstep(0.75, 1.0, length(p)); // disco com borda macia
  } else {
    // cápsula: distância ao segmento do meio, medida na escala da largura
    float x = abs(p.x) * vRazao;
    float dx = max(0.0, x - (vRazao - 1.0));
    a = 1.0 - smoothstep(0.7, 1.0, length(vec2(dx, p.y)));
  }
  a *= vCor.a;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vCor.rgb, a);
  #include <colorspace_fragment>
}`;

export class Fx3D {
  readonly mesh: THREE.InstancedMesh;
  private cor: THREE.InstancedBufferAttribute;
  private forma: THREE.InstancedBufferAttribute;
  private cache = new Map<string, number[]>();
  private m = new THREE.Matrix4();
  private c = new THREE.Color();

  constructor(layer: number) {
    const geo = new THREE.PlaneGeometry(1, 1);
    this.cor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.forma = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aCor', this.cor);
    geo.setAttribute('aForma', this.forma);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthTest: false, // como no 2D: por cima dos lutadores
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(layer);
    this.mesh.count = 0;
  }

  /** '#RRGGBB' ou 'rgba(r,g,b,a)' → [r, g, b (lineares), a] */
  private rgba(css: string): number[] {
    let v = this.cache.get(css);
    if (v) return v;
    let a = 1;
    const m = /rgba?\(([^)]+)\)/.exec(css);
    if (m) {
      const n = m[1].split(',').map(Number);
      this.c.setRGB(n[0] / 255, n[1] / 255, n[2] / 255, THREE.SRGBColorSpace);
      if (n.length > 3) a = n[3];
    } else this.c.set(css);
    v = [this.c.r, this.c.g, this.c.b, a];
    this.cache.set(css, v);
    return v;
  }

  /** monta as partículas do FF.FX (`fx.parts`) no mundo da arena; devolve quantas */
  fill(fx: any, arena: any): number {
    const dx = arena.d[0], dz = arena.d[1];
    const nx = dz, nz = -dx; // normal do plano da luta, para a câmera
    const E = this.m.elements;
    let n = 0;
    for (const p of fx.parts) {
      if (n >= MAX) break;
      const t = p.t;
      if (t !== 'streak' && t !== 'dot' && t !== 'flame') continue;
      const vida = p.life / p.max;
      let cx: number, cy: number, comp: number, larg: number, ang = 0;
      if (t === 'streak') {
        // de (x, y) até (x − vx·2,2, y − vy·2,2), largura w·vida + 1 (como no 2D)
        const ex = -p.vx * 2.2, ey = -p.vy * 2.2;
        larg = p.w * vida + 1;
        comp = Math.hypot(ex, ey) + larg;
        cx = p.x + ex / 2;
        cy = p.y + ey / 2;
        ang = Math.atan2(-ey, ex); // y do jogo cresce para baixo
      } else {
        const r = t === 'flame' ? p.r * vida : p.r;
        comp = larg = 2 * r;
        cx = p.x;
        cy = p.y;
      }
      const w = arena.world(cx, 0);
      const px = w[0] + nx * FRENTE, py = -cy, pz = w[1] + nz * FRENTE;
      const co = Math.cos(ang), si = Math.sin(ang);
      // colunas: eixo X da partícula (ao longo da luta, girado), eixo Y (para cima, girado), Z (normal)
      E[0] = dx * co * comp; E[1] = si * comp; E[2] = dz * co * comp; E[3] = 0;
      E[4] = -dx * si * larg; E[5] = co * larg; E[6] = -dz * si * larg; E[7] = 0;
      E[8] = nx; E[9] = 0; E[10] = nz; E[11] = 0;
      E[12] = px; E[13] = py; E[14] = pz; E[15] = 1;
      this.mesh.setMatrixAt(n, this.m);
      const c = this.rgba(p.color);
      this.cor.setXYZW(n, c[0], c[1], c[2], c[3] * Math.min(1, vida * 1.4));
      this.forma.setX(n, t === 'streak' ? 0 : 1);
      n++;
    }
    this.mesh.count = n;
    if (n) {
      this.mesh.instanceMatrix.needsUpdate = true;
      this.cor.needsUpdate = true;
      this.forma.needsUpdate = true;
    }
    return n;
  }
}
