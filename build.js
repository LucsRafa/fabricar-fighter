// Junta os módulos de src/ em um único index.html autocontido
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, 'src');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort();
const code = files.map((f) => `// ---------- ${f} ----------\n` + fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
const tpl = fs.readFileSync(path.join(__dirname, 'template.html'), 'utf8');
fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'dist', 'index.html'), tpl.replace('/*__GAME__*/', () => code));
// skins 3D (.glb) vão junto, servidas ao lado do index.html
const skinDir = path.join(__dirname, 'assets', 'skins');
if (fs.existsSync(skinDir)) {
  fs.mkdirSync(path.join(__dirname, 'dist', 'skins'), { recursive: true });
  for (const f of fs.readdirSync(skinDir).filter((f) => f.endsWith('.glb'))) fs.copyFileSync(path.join(skinDir, f), path.join(__dirname, 'dist', 'skins', f));
}
console.log('ok', files.length, 'módulos', (code.length / 1024).toFixed(1) + ' KB');
