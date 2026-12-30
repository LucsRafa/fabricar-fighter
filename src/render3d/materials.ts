// Materiais PBR do render3d. Um MeshPhysicalMaterial com estes ajustes no shader:
// - parâmetros por instância (rugosidade, "emit" e opacidade) num atributo iParams;
// - luz de contorno (fogo atrás à direita, luz fria atrás à esquerda), como no FF.GL;
// - normais sem inverter na face de trás (as malhas do jogo não têm ordem de vértices garantida);
// - mapa de normais procedural (as formas não têm UV): ruído 3D com derivadas na posição do mundo,
//   que entorta a normal e varia a rugosidade (papel, tecido, piso, metal riscado);
// - camada de verniz (clearcoat) nas peças lisas, pela rugosidade de cada instância;
// - emissivo em HDR: com o pós-processamento ligado, o que é luz de verdade (emit ~1: LED, brasa, lâmpada)
//   passa de 1.0 e o bloom pega só isso; telas e janelas (emit menor) ficam como antes.
import * as THREE from 'three';

export type Kind = 'fighter' | 'arena';

export interface RimUniforms {
  uRimW: { value: THREE.Color };
  uRimC: { value: THREE.Color };
  uRimK: { value: number };
  /** força do mapa de normais procedural (0 desliga) */
  uRelevo?: { value: number };
  /** escala do ruído no mundo (1/unidade) */
  uRelFreq?: { value: number };
  /** força da camada de verniz (0 desliga) */
  uVerniz?: { value: number };
  /** multiplicador do emissivo (1 sem pós-processamento; >1 = HDR para o bloom) */
  uEmitBoost?: { value: number };
  /** 1 = relevo preso à peça (lutadores), 0 = preso ao mundo (arena) */
  uRelLocal?: { value: number };
  /** dispersão subsuperficial na pele (0 desliga; liga com o realismo) */
  uPele?: { value: number };
}

// ruído de valor 3D com derivadas analíticas (valor em x, gradiente em yzw)
const NOISE_FN = `
float ffHash( vec3 p ) {
  p = fract( p * 0.3183099 + 0.1 );
  p *= 17.0;
  return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}
vec4 ffNoised( vec3 x ) {
  vec3 i = floor( x );
  vec3 w = fract( x );
  vec3 u = w * w * w * ( w * ( w * 6.0 - 15.0 ) + 10.0 );
  vec3 du = 30.0 * w * w * ( w * ( w - 2.0 ) + 1.0 );
  float a = ffHash( i ), b = ffHash( i + vec3( 1, 0, 0 ) ), c = ffHash( i + vec3( 0, 1, 0 ) ), d = ffHash( i + vec3( 1, 1, 0 ) );
  float e = ffHash( i + vec3( 0, 0, 1 ) ), f = ffHash( i + vec3( 1, 0, 1 ) ), g = ffHash( i + vec3( 0, 1, 1 ) ), h = ffHash( i + vec3( 1, 1, 1 ) );
  float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + g, k6 = a - b - e + f, k7 = - a + b + c - d + e - f - g + h;
  return vec4( - 1.0 + 2.0 * ( a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z ),
    2.0 * du * vec3( k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y ) );
}
float ffH = 0.0;
// bump pelas derivadas da tela (como o bumpMap do Three): vale em qualquer espaço, inclusive com a view espelhada
vec3 ffBump( vec3 surf_pos, vec3 surf_norm, vec2 dHdxy ) {
  vec3 dX = dFdx( surf_pos );
  vec3 dY = dFdy( surf_pos );
  // derivada nula (pixel degenerado): normalize(0) daria NaN, que o bloom espalha pela tela
  if ( dot( dX, dX ) < 1e-12 || dot( dY, dY ) < 1e-12 ) return surf_norm;
  vec3 vSigmaX = normalize( dX );
  vec3 vSigmaY = normalize( dY );
  vec3 R1 = cross( vSigmaY, surf_norm );
  vec3 R2 = cross( surf_norm, vSigmaX );
  float fDet = dot( vSigmaX, R1 );
  if ( abs( fDet ) < 1e-6 ) return surf_norm;
  vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
  vec3 n = abs( fDet ) * surf_norm - vGrad;
  return dot( n, n ) > 1e-12 ? normalize( n ) : surf_norm;
}
`;
const NOISE =
  `
uniform float uRelevo;
uniform float uRelFreq;
uniform float uVerniz;
uniform float uEmitBoost;
uniform float uRelLocal;
varying vec3 vWPos;
varying vec3 vRelPos;
` + NOISE_FN;

const ROUGH_VAR = `
if ( uRelevo > 0.0 ) {
  // lutadores: posição local da peça (o relevo anda junto com o corpo); arena: posição no mundo
  vec3 ffP = vRelPos * uRelFreq;
  // some com a distância do ringue: céu e paredões do fundo ficam lisos
  ffH = ( ffNoised( ffP ).x * 0.65 + ffNoised( ffP * 3.1 + 7.3 ).x * 0.35 ) * ( 1.0 - smoothstep( 2400.0, 3400.0, length( vWPos.xz ) ) );
  roughnessFactor = clamp( roughnessFactor * ( 0.88 + 0.24 * ffH ), 0.04, 1.0 );
}`;

const RELEVO = `
if ( uRelevo > 0.0 ) normal = ffBump( - vViewPosition, normal, vec2( dFdx( ffH ), dFdy( ffH ) ) * uRelevo );`;

const VERNIZ = `
#ifdef USE_CLEARCOAT
  material.clearcoat = uVerniz * ( 1.0 - smoothstep( 0.2, 0.6, roughnessFactor ) );
  material.clearcoatRoughness = 0.07;
#endif`;

const WPOS = `
{
  vec4 ffW = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  ffW = instanceMatrix * ffW;
#endif
  vWPos = ( modelMatrix * ffW ).xyz;
  vec3 ffS = vec3( 1.0 );
#ifdef USE_INSTANCING
  ffS = vec3( length( instanceMatrix[ 0 ].xyz ), length( instanceMatrix[ 1 ].xyz ), length( instanceMatrix[ 2 ].xyz ) );
#endif
  vRelPos = mix( vWPos, transformed * ffS, uRelLocal );
}`;

const NORMAL_BEGIN = THREE.ShaderChunk.normal_fragment_begin.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;');

const RIM_FRAG = `
  {
    vec3 Vd = normalize( vViewPosition );
    float nv = max( dot( normal, Vd ), 0.0 );
    float edge = pow( 1.0 - nv, 2.2 ) * uRimK;
    float warm = edge * smoothstep( -0.1, 0.7, dot( normal.xy, normalize( vec2( 0.8, 0.45 ) ) ) );
    float cool = edge * smoothstep( -0.1, 0.7, dot( normal.xy, normalize( vec2( -0.85, 0.3 ) ) ) );
    outgoingLight += warm * uRimW + cool * uRimC;
  }`;

// dispersão subsuperficial (pele): a luz principal entra além do terminador com tom de sangue
// (wrap lighting) e as bordas finas contra a luz brilham (orelha, nariz, dedos). Aproximação de
// shader, não transporte de luz de verdade. FFPELE: 1 na pele, 0 no resto.
const PELE_FRAG = `
#if NUM_DIR_LIGHTS > 0
  {
    float ffPl = ( FFPELE ) * uPele;
    if ( ffPl > 0.0 ) {
      vec3 ffL = directionalLights[ 0 ].direction;
      vec3 ffV = normalize( vViewPosition );
      float ffNdl = dot( normal, ffL );
      float ffWrap = clamp( ( ffNdl + 0.5 ) / 1.5, 0.0, 1.0 ) - clamp( ffNdl, 0.0, 1.0 );
      float ffTr = pow( clamp( dot( ffV, - ffL ), 0.0, 1.0 ), 3.0 ) * pow( 1.0 - abs( dot( normal, ffV ) ), 2.0 );
      outgoingLight += diffuseColor.rgb * vec3( 1.0, 0.36, 0.22 ) * directionalLights[ 0 ].color * ( ffWrap * 0.42 + ffTr * 0.5 ) * ffPl * RECIPROCAL_PI;
    }
  }
#endif`;

// skins: aBone = osso1 + 16·osso2 + 256·peso (0–255) do osso2. Dois ossos por vértice (corpo esculpido);
// as skins .glb de um osso só têm peso 0 e continuam iguais.
const SKIN_BM = 'float fa = aBone + 0.5; float fwq = floor(fa / 256.0); float fr = fa - fwq * 256.0; float fb2 = floor(fr / 16.0); float fb1 = floor(fr - fb2 * 16.0); float fw = fwq / 255.0; mat4 BM = uB[int(fb1)] * (1.0 - fw) + uB[int(fb2)] * fw;';

// patch: instanced = InstancedMesh com iParams; skinned = malha .glb presa a 14 ossos (uB)
/**
 * Shaders do realismo ligados. Uma placa/driver que não compila o shader completo deixa a luta sem
 * lutadores e sem erro (o Three só avisa no console): o Renderer3D então desliga isto e recompila
 * tudo na versão segura (sem relevo, verniz e variação de rugosidade).
 */
export const SHADER = { real: true };

export function patch(mat: THREE.MeshStandardMaterial, rim: RimUniforms, opts: { instanced?: boolean; skinned?: Record<string, { value: unknown }>; key: string }): void {
  mat.onBeforeCompile = (sh) => {
    const real = SHADER.real;
    Object.assign(sh.uniforms, rim);
    // uniformes do realismo: os da peça (rim) ou zerados
    for (const [k, v] of [['uRelevo', 0], ['uRelFreq', 0.05], ['uVerniz', 0], ['uEmitBoost', 1], ['uRelLocal', 1], ['uPele', 0]] as const) if (!sh.uniforms[k]) sh.uniforms[k] = { value: v };
    if (opts.skinned) Object.assign(sh.uniforms, opts.skinned);
    let vs = sh.vertexShader;
    let fs = sh.fragmentShader;
    if (opts.instanced) {
      vs = vs.replace('#include <color_pars_vertex>', '#include <color_pars_vertex>\nattribute vec3 iParams;\nvarying vec3 vParams;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvParams = iParams;');
      fs = fs
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vParams.z;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = abs( vParams.x );')
        .replace('#include <opaque_fragment>', 'outgoingLight = mix( outgoingLight, diffuseColor.rgb * mix( 1.0, uEmitBoost, smoothstep( 0.9, 0.99, vParams.y ) ), vParams.y );\n#include <opaque_fragment>');
      fs = 'varying vec3 vParams;\n' + fs;
    }
    if (opts.skinned) {
      vs = vs
        .replace('#include <color_pars_vertex>', '#include <color_pars_vertex>\nattribute float aBone;\nattribute float aPele;\nvarying float vPele;\nuniform mat4 uB[14];')
        .replace('#include <color_vertex>', '#include <color_vertex>\nvPele = aPele;')
        .replace('#include <beginnormal_vertex>', SKIN_BM + '\nvec3 objectNormal = ( BM * vec4( normal, 0.0 ) ).xyz;')
        .replace('#include <begin_vertex>', 'vec3 transformed = ( BM * vec4( position, 1.0 ) ).xyz;');
      fs = fs.replace('#include <opaque_fragment>', 'outgoingLight = mix( outgoingLight, diffuseColor.rgb * mix( 1.0, uEmitBoost, smoothstep( 0.9, 0.99, uEmit ) ), uEmit );\n#include <opaque_fragment>');
      fs = 'uniform float uEmit;\nvarying float vPele;\n' + fs;
    }
    // malha presa aos ossos: dobra forte (coxa no pulo) mostra o lado de dentro; o contorno usa |n·v|
    // para o avesso não acender laranja (a view tem determinante −1, gl_FrontFacing não ajuda)
    const rimFrag = opts.skinned ? RIM_FRAG.replace('max( dot( normal, Vd ), 0.0 )', 'abs( dot( normal, Vd ) )').replace('pow( 1.0 - nv, 2.2 )', 'pow( 1.0 - nv, 4.0 ) * smoothstep( 0.0, 0.35, abs( normal.x ) )') : RIM_FRAG;
    fs = fs.replace('#include <normal_fragment_begin>', NORMAL_BEGIN).replace('#include <opaque_fragment>', rimFrag + '\n#include <opaque_fragment>');
    if (real) {
      if (opts.instanced || opts.skinned) fs = fs.replace('#include <opaque_fragment>', PELE_FRAG.replace('FFPELE', opts.instanced ? 'step( vParams.x, -1e-4 )' : 'vPele') + '\n#include <opaque_fragment>');
      fs = fs
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + RELEVO)
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + VERNIZ);
      // a variação de rugosidade vem depois da rugosidade por instância (que também substitui roughnessmap_fragment)
      fs = fs.replace('#include <metalnessmap_fragment>', ROUGH_VAR + '\n#include <metalnessmap_fragment>');
      fs = 'uniform vec3 uRimW;\nuniform vec3 uRimC;\nuniform float uRimK;\nuniform float uPele;\n' + NOISE + fs;
      // peça presa aos ossos: o relevo segue a pose de repouso (position), não a posição já deformada
      const wpos = opts.skinned ? WPOS.replace('transformed * ffS', 'position') : WPOS;
      vs = vs.replace('#include <common>', '#include <common>\nuniform float uRelLocal;\nvarying vec3 vWPos;\nvarying vec3 vRelPos;').replace('#include <project_vertex>', '#include <project_vertex>\n' + wpos);
    } else {
      fs = 'uniform vec3 uRimW;\nuniform vec3 uRimC;\nuniform float uRimK;\nuniform float uEmitBoost;\n' + fs;
    }
    sh.vertexShader = vs;
    sh.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => 'ff-' + opts.key + (SHADER.real ? '' : '-seguro');
}

// sombra das skins: a mesma deformação pelos ossos no material de profundidade
export function skinnedDepth(uB: { value: unknown }): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uB = uB as THREE.IUniform;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aBone;\nuniform mat4 uB[14];')
      .replace('#include <begin_vertex>', SKIN_BM + '\nvec3 transformed = ( BM * vec4( position, 1.0 ) ).xyz;');
  };
  m.customProgramCacheKey = () => 'ff-skin-depth2';
  return m;
}

// força padrão do realismo por tipo (o Renderer3D zera tudo com o realismo desligado)
export const REAL = {
  fighter: { relevo: 0.22, freq: 0.13, verniz: 0.55 },
  arena: { relevo: 0.45, freq: 0.03, verniz: 0.5 },
};

export function rimUniforms(kind: Kind): RimUniforms {
  const r = REAL[kind];
  const extra = { uRelevo: { value: r.relevo }, uRelFreq: { value: r.freq }, uVerniz: { value: r.verniz }, uEmitBoost: { value: 1 }, uRelLocal: { value: kind === 'fighter' ? 1 : 0 }, uPele: { value: 0 } };
  if (kind === 'fighter') return Object.assign({ uRimW: { value: new THREE.Color(1.0, 0.34, 0.07).multiplyScalar(0.9) }, uRimC: { value: new THREE.Color(0.07, 0.17, 0.69).multiplyScalar(0.55) }, uRimK: { value: 1 } }, extra);
  return Object.assign({ uRimW: { value: new THREE.Color(0.012, 0.009, 0.04) }, uRimC: { value: new THREE.Color(0.012, 0.009, 0.04) }, uRimK: { value: 0.65 } }, extra);
}

// PBR com verniz: o clearcoat fica ligado no material (define USE_CLEARCOAT) e a força vem por peça
export function standard(transparent: boolean): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.6,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.07,
    side: THREE.DoubleSide,
    transparent,
    depthWrite: !transparent,
  });
}

// corpos animados (.glb): materiais do glTF, sem instâncias. Recebem o mesmo rim das primitivas (sempre,
// também sem o realismo: é o que separa roupa escura do fundo escuro) e, com o realismo, o relevo (preso
// à pose de repouso, em unidades do jogo pela escala `esc`) e a variação de rugosidade.
export interface RelevoUniforms {
  uRelevo: { value: number };
  uRelFreq: { value: number };
}
// rim dos corpos animados: a malha é DoubleSide e a view do jogo é espelhada, então a normal pode vir
// invertida; o abs() evita que o corpo inteiro acenda
const RIM_MODELO = RIM_FRAG.replace('max( dot( normal, Vd ), 0.0 )', 'abs( dot( normal, Vd ) )');

export function patchModelo(mat: THREE.MeshStandardMaterial, u: RelevoUniforms, esc: number, rim?: RimUniforms): void {
  mat.onBeforeCompile = (sh) => {
    if (rim) {
      sh.uniforms.uRimW = rim.uRimW;
      sh.uniforms.uRimC = rim.uRimC;
      sh.uniforms.uRimK = rim.uRimK;
      sh.fragmentShader = 'uniform vec3 uRimW;\nuniform vec3 uRimC;\nuniform float uRimK;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', RIM_MODELO + '\n#include <opaque_fragment>');
    }
    if (!SHADER.real) return;
    sh.uniforms.uRelevo = u.uRelevo;
    sh.uniforms.uRelFreq = u.uRelFreq;
    sh.uniforms.uRelEsc = { value: esc };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uRelEsc;\nvarying vec3 vRelPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRelPos = position * uRelEsc;');
    sh.fragmentShader =
      'uniform float uRelevo;\nuniform float uRelFreq;\nvarying vec3 vRelPos;\n' +
      NOISE_FN +
      sh.fragmentShader
        .replace(
          '#include <metalnessmap_fragment>',
          `if ( uRelevo > 0.0 ) {
  vec3 ffP = vRelPos * uRelFreq;
  ffH = ffNoised( ffP ).x * 0.65 + ffNoised( ffP * 3.1 + 7.3 ).x * 0.35;
  roughnessFactor = clamp( roughnessFactor * ( 0.88 + 0.24 * ffH ), 0.04, 1.0 );
}
#include <metalnessmap_fragment>`,
        )
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + RELEVO);
  };
  mat.customProgramCacheKey = () => (SHADER.real ? 'ff-modelo' : 'ff-modelo-seguro') + (rim ? '-rim' : '');
}
