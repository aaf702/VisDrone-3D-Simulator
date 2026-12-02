import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.resolve(process.argv[2] || path.join(repo, '_site'));
const modelJs = await readFile(path.join(repo, 'js/modelAssets.js'), 'utf8');
const manifestText = (await readFile(path.join(site, 'assets/models/PHASE19_ASSET_MANIFEST.json'), 'utf8')).replace(/^\uFEFF/, '');
const manifest = JSON.parse(manifestText);
const references = [...modelJs.matchAll(/\b\w+:\s*'\.\/assets\/models\/([^']+\.glb)'/g)].map((match) => match[1]);

async function requireFile(relative, minBytes = 1) {
  const absolute = path.join(site, relative);
  const info = await stat(absolute).catch(() => null);
  if (!info?.isFile() || info.size < minBytes) throw new Error(`Missing or too-small deployed file: ${relative}`);
  return absolute;
}

const html = await readFile(await requireFile('index.html'), 'utf8');
await requireFile('css/style.css');
await requireFile('js/main.js');
await requireFile('js/inference.js');
await requireFile('js/browserYolo.js');
await requireFile('models/best.onnx', 1_000_000);
if (/app-download-link|VisDrone3D-Setup\.exe|تحميل التطبيق لويندوز/i.test(html)) {
  throw new Error('The public website must not expose the retired desktop installer.');
}
if (references.length !== 9 || new Set(references).size !== 9) {
  throw new Error(`Expected nine unique GLB references; found ${new Set(references).size}`);
}

const declared = new Map(manifest.sources.map((item) => [item.file, item]));
if (declared.size !== references.length || references.some((name) => !declared.has(name))) {
  throw new Error('GLB paths in js/modelAssets.js do not match the Phase 19 source manifest');
}

for (const name of references) {
  const relative = `assets/models/${name}`;
  const data = await readFile(await requireFile(relative));
  const source = declared.get(name);
  if (data.length < 12 || data.toString('ascii', 0, 4) !== 'glTF' || data.readUInt32LE(8) !== data.length) {
    throw new Error(`Invalid GLB container: ${name}`);
  }
  if (data.length !== source.bytes) throw new Error(`GLB size differs from source manifest: ${name}`);
  const sha256 = createHash('sha256').update(data).digest('hex');
  if (sha256.toLowerCase() !== source.sha256.toLowerCase()) throw new Error(`GLB SHA-256 differs from source manifest: ${name}`);
  if (!source.source.startsWith('https://') || !source.license.includes('CC0')) {
    throw new Error(`Missing HTTPS provenance or CC0 license record: ${name}`);
  }
}

if (!modelJs.includes('three@0.160.0/examples/jsm/libs/basis/')) {
  throw new Error('Pinned Basis transcoder path is missing from the model loader');
}
console.log(`Verified Pages artifact: ${references.length} original CC0 GLBs, source sizes and SHA-256 hashes; browser model and runtime paths exist.`);

