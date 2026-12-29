// Junta os módulos de src/ em um único index.html autocontido (versão sem Vite).
// Fica em dist-legacy/: é o que os testes (tests/*.js) carregam. O jogo publicado sai do Vite (npm run build).
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, 'src');
const OUT = path.join(__dirname, 'dist-legacy');
// Módulos em .ts (Fase 4): os tipos são apagados pelo próprio Node (trocados por espaços: linhas e colunas
// ficam iguais) e o resto do código vai igual. Só sintaxe que se apaga: nada de enum, namespace etc.
const { stripTypeScriptTypes } = require('node:module');
if (typeof stripTypeScriptTypes !== 'function') {
  console.error(`build.js precisa do Node 22.13 ou mais novo (stripTypeScriptTypes); este é o ${process.version}.`);
  process.exit(1);
}
const avisar = process.emitWarning;
process.emitWarning = (w, ...r) => (/stripTypeScriptTypes/.test(String(w)) ? undefined : avisar.call(process, w, ...r));
const ehModulo = (f) => (f.endsWith('.js') || f.endsWith('.ts')) && !f.endsWith('.d.ts') && f !== 'main.ts'; // main.ts: entrada do Vite
const files = fs.readdirSync(dir).filter(ehModulo).sort();
const ler = (f) => {
  const s = fs.readFileSync(path.join(dir, f), 'utf8');
  return f.endsWith('.ts') ? stripTypeScriptTypes(s) : s;
};
// PeerJS (modo online) vai como texto e só roda quando o jogador abre o Online
const peer = fs.readFileSync(path.join(__dirname, 'vendor', 'peerjs.min.js'), 'utf8');
const vendor = `window.FF_PEERJS = ${JSON.stringify(peer).replace(/<\//g, '<\\/')};\n`;
const code = vendor + files.map((f) => `// ---------- ${f} ----------\n` + ler(f)).join('\n');
const tpl = fs.readFileSync(path.join(__dirname, 'template.html'), 'utf8');
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), tpl.replace('/*__GAME__*/', () => code));
// skins 3D (.glb) vão junto, servidas ao lado do index.html
const skinDir = path.join(__dirname, 'assets', 'skins');
if (fs.existsSync(skinDir)) {
  fs.mkdirSync(path.join(OUT, 'skins'), { recursive: true });
  for (const f of fs.readdirSync(skinDir).filter((f) => f.endsWith('.glb'))) fs.copyFileSync(path.join(skinDir, f), path.join(OUT, 'skins', f));
}
console.log('ok', files.length, 'módulos', (code.length / 1024).toFixed(1) + ' KB');
