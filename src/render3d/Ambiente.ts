// Ambiente: grama, névoa e fogo da arena (só desenho; nada disso é lido pela lógica).
// Configurado por arena em FF.Arena.DEFS[id].look3d (só o Three.js lê):
// - grama: `grama: { tufos, r0, r1, cor, fora: [a0, a1] }`: lâminas num InstancedMesh (1 chamada),
//   balançando com vento no vertex shader, fora do ringue (r0 > raio da arena) e fora do setor `fora`;
// - névoa: `nevoa: { k, cor }`: três camadas horizontais com ruído animado (InstancedMesh, 1 chamada),
//   desenhada em L_FX para ficar na frente dos lutadores (depth test: atrás deles some);
//   reage aos feixes de luz (`beams`), que esquentam a névoa perto de cada um;
// - fogo: `fogo: [{ deg, r }]`: chamas em billboards cilíndricos com ruído e gradiente, aditivas, na
//   arena (atrás dos lutadores, como o resto do cenário). 1 chamada para todas as fogueiras.
// Tudo some quando o realismo está desligado ou SHADER.real é false (a placa não compilou o realismo).
import * as THREE from 'three';
import { FF } from './ff';
import { SHADER } from './materials';
import type { Camadas, Feixe } from './Realismo';

export interface Grama {
  tufos: number;
  r0: number;
  r1: number;
  cor?: string;
  fora?: [number, number];
}
export interface Nevoa {
  k: number;
  cor?: string;
}
export interface Fogo {
  deg: number;
  r: number;
  h?: number;
}

const NOISE = /* glsl */ `
float hash2( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float vnoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  float a = hash2( i ), b = hash2( i + vec2( 1.0, 0.0 ) ), c = hash2( i + vec2( 0.0, 1.0 ) ), d = hash2( i + vec2( 1.0, 1.0 ) );
  return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );
}
float fbm( vec2 p ) {
  float s = 0.0, a = 0.5;
  for ( int i = 0; i < 4; i++ ) { s += a * vnoise( p ); p = p * 2.03 + vec2( 17.0, 9.0 ); a *= 0.5; }
  return s;
}`;

// ---------------- grama ----------------
const GRAMA_VS = /* glsl */ `
uniform float uTime, uVento;
uniform vec3 uCor;
varying vec3 vCor;
varying float vH;
void main() {
  float h = uv.y;
  vec3 lp = vec3( position.x * ( 1.0 - 0.8 * h ), position.y, position.z );
  vec4 o4 = modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
  vec4 w = modelMatrix * instanceMatrix * vec4( lp, 1.0 );
  float ph = o4.x * 0.013 + o4.z * 0.017;
  float rajada = sin( uTime * 1.7 + ph ) + 0.5 * sin( uTime * 3.3 + ph * 2.1 );
  float curva = h * h * uVento;
  w.x += curva * ( 0.8 * rajada + 0.3 );
  w.z += curva * 0.6 * rajada;
  w.y -= curva * abs( rajada ) * 0.12;
  float tom = fract( o4.x * 0.0137 + o4.z * 0.0291 );
  vCor = uCor * mix( 0.42, 1.08, h ) * ( 0.86 + 0.28 * tom );
  vH = h;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const GRAMA_FS = /* glsl */ `
varying vec3 vCor;
varying float vH;
void main() {
  gl_FragColor = vec4( vCor, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---------------- névoa ----------------
const NEVOA_VS = /* glsl */ `
varying vec3 vW;
varying float vPeso;
varying float vVel;
void main() {
  vec4 w = modelMatrix * instanceMatrix * vec4( position, 1.0 );
  vW = w.xyz;
  float camada = instanceMatrix[3].y; // altura da camada (ver arena())
  vPeso = camada < 20.0 ? 1.0 : ( camada < 50.0 ? 0.8 : 0.6 );
  vVel = camada < 20.0 ? 1.0 : 0.6;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const NEVOA_FS = /* glsl */ `
uniform float uTime, uK;
uniform vec3 uCor;
uniform vec2 uCentro;
uniform vec4 uFeixe[ 3 ];
uniform vec3 uFeixeCor[ 3 ];
varying vec3 vW;
varying float vPeso;
varying float vVel;
${NOISE}
void main() {
  vec2 p = vW.xz / 700.0;
  float n = fbm( p + vec2( uTime * 0.035 * vVel, uTime * 0.02 * vVel ) );
  float n2 = fbm( p * 1.7 - vec2( uTime * 0.05 * vVel, 0.0 ) );
  float dens = smoothstep( 0.42, 0.85, n * 0.7 + n2 * 0.5 );
  float dist = length( vW.xz - uCentro );
  float limpa = mix( 0.4, 1.0, smoothstep( 250.0, 900.0, dist ) ); // o centro da luta fica mais limpo
  float borda = 1.0 - smoothstep( 1200.0, 2400.0, dist );
  vec3 luz = vec3( 0.0 );
  for ( int i = 0; i < 3; i++ ) {
    vec2 d = vW.xz - uFeixe[ i ].xy;
    float g = exp( - dot( d, d ) / ( uFeixe[ i ].z * uFeixe[ i ].z ) );
    luz += uFeixeCor[ i ] * uFeixe[ i ].w * g;
  }
  float a = dens * uK * vPeso * limpa * borda;
  vec3 cor = uCor * ( 0.55 + 0.45 * n ) + luz * ( 0.5 + n );
  gl_FragColor = vec4( cor, a );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---------------- fogo ----------------
const FOGO_VS = /* glsl */ `
varying vec2 vUv;
varying float vFase;
void main() {
  vUv = uv;
  vec3 base = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz;
  float W = length( instanceMatrix[0].xyz );
  float H = length( instanceMatrix[1].xyz );
  vec3 dir = normalize( vec3( viewMatrix[0][0], 0.0, viewMatrix[2][0] ) ); // direita da câmera, sem inclinar
  vec3 wp = base + dir * ( position.x * W ) + vec3( 0.0, 1.0, 0.0 ) * ( position.y * H );
  vFase = fract( sin( instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.71 ) * 43.7 );
  gl_Position = projectionMatrix * viewMatrix * vec4( wp, 1.0 );
}`;
const FOGO_FS = /* glsl */ `
uniform float uTime, uK;
varying vec2 vUv;
varying float vFase;
${NOISE}
void main() {
  float y = vUv.y;
  float meia = mix( 0.36, 0.03, pow( y, 0.9 ) ); // o fogo afina para cima
  float x = vUv.x - 0.5;
  float n = fbm( vec2( x * 2.5 + vFase * 3.0, y * 3.0 - uTime * 2.6 + vFase * 7.0 ) );
  float borda = abs( x ) + ( n - 0.5 ) * 0.35 * ( 0.3 + y );
  float m = smoothstep( meia, meia * 0.55, borda ) * smoothstep( 0.0, 0.08, y ) * ( 1.0 - smoothstep( 0.7, 1.0, y ) );
  float tremor = 0.85 + 0.15 * sin( uTime * 11.0 + vFase * 20.0 );
  float a = m * uK * tremor;
  if ( a < 0.01 ) discard;
  vec3 cor = mix( vec3( 1.0, 0.9, 0.55 ), vec3( 1.0, 0.38, 0.08 ), smoothstep( 0.0, 0.55, y ) );
  cor = mix( cor, vec3( 0.6, 0.1, 0.04 ), smoothstep( 0.55, 1.0, y ) );
  gl_FragColor = vec4( cor * 1.6, a ); // aditivo: emissivo acima de 1 entra no bloom
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// névoa rasteira: três lâminas baixas (abaixo da câmera, então nunca cobrem a tela inteira)
const TRES_CAMADAS = [12, 40, 70];

export class Ambiente {
  private grupo = new THREE.Group();
  private id = '';
  private grama: THREE.InstancedMesh | null = null;
  private nevoa: THREE.InstancedMesh | null = null;
  private fogo: THREE.InstancedMesh | null = null;
  private uGrama: Record<string, THREE.IUniform> | null = null;
  private uNevoa: Record<string, THREE.IUniform> | null = null;
  private uFogo: Record<string, THREE.IUniform> | null = null;

  constructor(
    scene: THREE.Scene,
    private cam: Camadas,
  ) {
    scene.add(this.grupo);
  }

  /** troca de arena: descarta o que era da anterior e monta o que a nova pede */
  arena(id: string): void {
    if (id === this.id) return;
    this.id = id;
    this.limpa();
    const def = FF().Arena.DEFS[id] || {};
    const L = def.look3d || {};
    const R = FF().Arena.R as number;
    if (L.grama) this.montaGrama(L.grama as Grama, R);
    if (L.nevoa) this.montaNevoa(L.nevoa as Nevoa, (L.beams || []) as Feixe[]);
    if (L.fogo) this.montaFogo(L.fogo as Fogo[]);
  }

  /** a névoa fica na frente dos lutadores: o Renderer desenha a camada de frente se isto der true */
  frenteAtiva(on: boolean): boolean {
    return on && SHADER.real && !!this.nevoa && this.nevoa.parent !== null;
  }

  /** por quadro: liga/desliga e atualiza tempos e o centro da luta */
  quadro(on: boolean, centro: [number, number]): void {
    const vis = on && SHADER.real;
    this.grupo.visible = vis;
    if (!vis) return;
    const t = performance.now() / 1000;
    if (this.uGrama) this.uGrama.uTime.value = t;
    if (this.uNevoa) {
      this.uNevoa.uTime.value = t;
      (this.uNevoa.uCentro.value as THREE.Vector2).set(centro[0], centro[1]);
    }
    if (this.uFogo) this.uFogo.uTime.value = t;
  }

  private limpa(): void {
    for (const m of [this.grama, this.nevoa, this.fogo]) {
      if (!m) continue;
      this.grupo.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      m.dispose();
    }
    this.grama = this.nevoa = this.fogo = null;
    this.uGrama = this.uNevoa = this.uFogo = null;
  }

  private montaGrama(g: Grama, R: number): void {
    const geo = new THREE.PlaneGeometry(1, 1, 1, 4);
    geo.translate(0, 0.5, 0); // base no chão (y = 0), ponta em y = 1
    const uniforms = {
      uTime: { value: 0 },
      uVento: { value: 9 },
      uCor: { value: new THREE.Color(g.cor || '#4C7A2A') },
    };
    const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: GRAMA_VS, fragmentShader: GRAMA_FS, side: THREE.DoubleSide });
    // tufos (canteiros) espalhados na borda, fora do setor do mar (`fora`), com lâminas em volta de cada um
    const n = g.tufos * 35;
    const mesh = new THREE.InstancedMesh(geo, mat, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), eixo = new THREE.Vector3(0, 1, 0);
    let k = 0;
    while (k < n) {
      let deg = Math.random() * 360;
      if (g.fora && deg >= g.fora[0] && deg <= g.fora[1]) continue;
      const r = g.r0 + Math.random() * (g.r1 - g.r0);
      const a = deg * Math.PI / 180;
      const cx = Math.cos(a) * r, cz = Math.sin(a) * r;
      for (let j = 0; j < 35 && k < n; j++, k++) {
        const jit = 20 + Math.random() * 40;
        const ja = Math.random() * Math.PI * 2;
        p.set(cx + Math.cos(ja) * jit * Math.random(), 0, cz + Math.sin(ja) * jit * Math.random());
        q.setFromAxisAngle(eixo, Math.random() * Math.PI * 2);
        const w = 6 + Math.random() * 5;
        s.set(w, 55 + Math.random() * 70, w);
        m.compose(p, q, s);
        mesh.setMatrixAt(k, m);
      }
    }
    mesh.frustumCulled = false;
    mesh.layers.set(this.cam.arena);
    this.grupo.add(mesh);
    this.grama = mesh;
    this.uGrama = uniforms;
  }

  private montaNevoa(c: Nevoa, feixes: Feixe[]): void {
    const geo = new THREE.PlaneGeometry(9000, 9000, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const uFeixe: THREE.Vector4[] = [];
    const uFeixeCor: THREE.Vector3[] = [];
    for (let i = 0; i < 3; i++) {
      const f = feixes[i];
      if (!f) {
        uFeixe.push(new THREE.Vector4(0, 0, 1, 0));
        uFeixeCor.push(new THREE.Vector3());
        continue;
      }
      const a = f.deg * Math.PI / 180;
      uFeixe.push(new THREE.Vector4(Math.cos(a) * f.r, Math.sin(a) * f.r, f.rad, f.k));
      const col = new THREE.Color(f.col);
      uFeixeCor.push(new THREE.Vector3(col.r, col.g, col.b));
    }
    const uniforms = {
      uTime: { value: 0 },
      uK: { value: c.k },
      uCor: { value: new THREE.Color(c.cor || '#9AA8BE') },
      uCentro: { value: new THREE.Vector2() },
      uFeixe: { value: uFeixe },
      uFeixeCor: { value: uFeixeCor },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: NEVOA_VS,
      fragmentShader: NEVOA_FS,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, TRES_CAMADAS.length);
    const m = new THREE.Matrix4();
    TRES_CAMADAS.forEach((y, i) => {
      m.makeTranslation(0, y, 0);
      mesh.setMatrixAt(i, m);
    });
    mesh.frustumCulled = false;
    mesh.layers.set(this.cam.fx); // L_FX: depois dos lutadores, com o teste de profundidade (atrás deles some)
    this.grupo.add(mesh);
    this.nevoa = mesh;
    this.uNevoa = uniforms;
  }

  private montaFogo(fs: Fogo[]): void {
    const geo = new THREE.PlaneGeometry(1, 1, 1, 1);
    geo.translate(0, 0.5, 0);
    const uniforms = { uTime: { value: 0 }, uK: { value: 0.85 } };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: FOGO_VS,
      fragmentShader: FOGO_FS,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.InstancedMesh(geo, mat, fs.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3();
    fs.forEach((f, i) => {
      const a = f.deg * Math.PI / 180;
      p.set(Math.cos(a) * f.r, 0, Math.sin(a) * f.r);
      const h = f.h || 170;
      s.set(h * 0.5, h, 1);
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
    });
    mesh.frustumCulled = false;
    mesh.layers.set(this.cam.arena); // atrás dos lutadores, como o cenário
    this.grupo.add(mesh);
    this.fogo = mesh;
    this.uFogo = uniforms;
  }
}
