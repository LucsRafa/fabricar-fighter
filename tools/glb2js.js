// Converte o modelo GLB do robô do GLPI em um módulo JS compacto (src/04c-glpi-model.js).
// Uso: node tools/glb2js.js assets/GLPI_Robo_3D.glb
// O modelo é feito de peças com nome (L_upper_arm, R_palm, helmet...): agrupamos as peças
// em partes rígidas (corpo, cabeça, braço e antebraço de cada lado) para animar no jogo.
const fs = require('fs');
const path = require('path');
const b = fs.readFileSync(process.argv[2]);
let o = 12;
const ch = [];
while (o < b.length) {
  const L = b.readUInt32LE(o);
  ch.push({ o: o + 8, L });
  o += 8 + L;
}
const j = JSON.parse(b.toString('utf8', ch[0].o, ch[0].o + ch[0].L));
const bin = b.subarray(ch[1].o, ch[1].o + ch[1].L);
function acc(i) {
  const a = j.accessors[i];
  const bv = j.bufferViews[a.bufferView];
  const off = (bv.byteOffset || 0) + (a.byteOffset || 0);
  const n = a.count * (a.type === 'VEC3' ? 3 : 1);
  if (a.componentType === 5126) return Array.from(new Float32Array(bin.buffer.slice(bin.byteOffset + off, bin.byteOffset + off + n * 4)));
  if (a.componentType === 5125) return Array.from(new Uint32Array(bin.buffer.slice(bin.byteOffset + off, bin.byteOffset + off + n * 4)));
  if (a.componentType === 5123) return Array.from(new Uint16Array(bin.buffer.slice(bin.byteOffset + off, bin.byteOffset + off + n * 2)));
  throw new Error('tipo ' + a.componentType);
}
const group = (name) => {
  if (/^(helmet|visor|L_eye|R_eye|smile|L_earcup|R_earcup|L_ear_led|R_ear_led|microphone|antenna)/.test(name)) return 'head';
  if (/^L_upper_arm/.test(name)) return 'lu';
  if (/^L_(elbow|forearm|wrist|palm|finger|thumb)/.test(name)) return 'll';
  if (/^R_upper_arm/.test(name)) return 'ru';
  if (/^R_(elbow|forearm|wrist|palm|finger|thumb)/.test(name)) return 'rl';
  return 'body';
};
const toHex = (c) => '#' + c.slice(0, 3).map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('');
const mats = j.materials.map((m) => toHex(m.pbrMetallicRoughness.baseColorFactor));
const idxSets = [];
const idxKey = new Map();
const parts = [];
const pos = [];
for (const n of j.nodes) {
  if (n.mesh == null) continue;
  if (n.matrix || n.translation || n.rotation || n.scale) throw new Error('nó com transformação não suportada: ' + n.name);
  const p = j.meshes[n.mesh].primitives[0];
  const P = acc(p.attributes.POSITION);
  let set = idxKey.get(p.indices);
  if (set == null) {
    set = idxSets.length;
    idxSets.push(acc(p.indices));
    idxKey.set(p.indices, set);
  }
  parts.push({ g: group(n.name), m: p.material, o: pos.length / 3, n: P.length / 3, i: set });
  for (const v of P) pos.push(Math.round(v * 1000));
}
const b64 = (arr, T) => Buffer.from(new T(arr).buffer).toString('base64');
const idxFlat = [];
const idxOff = idxSets.map((s) => {
  const off = idxFlat.length;
  idxFlat.push(...s);
  return [off, s.length];
});
const out = `// ROBÔ DO GLPI — gerado por tools/glb2js.js a partir de assets/GLPI_Robo_3D.glb (não editar à mão)
// Eixos do modelo: X lateral, -Y frente, Z para cima; unidades × 1000.
FF.GLPIModel = {
  mats: ${JSON.stringify(mats)},
  parts: ${JSON.stringify(parts.map((p) => [p.g, p.m, p.o, p.n, p.i]))},
  idx: ${JSON.stringify(idxOff)},
  pos: '${b64(pos, Int16Array)}',
  ind: '${b64(idxFlat, Uint16Array)}',
};
`;
fs.writeFileSync(path.join(__dirname, '..', 'src', '04c-glpi-model.js'), out);
console.log('peças', parts.length, 'vértices', pos.length / 3, 'índices únicos', idxFlat.length, 'tamanho', (out.length / 1024).toFixed(1) + ' KB');
console.log('materiais', mats);
