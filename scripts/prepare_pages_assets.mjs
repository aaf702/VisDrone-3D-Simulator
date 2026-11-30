import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const site = path.resolve(process.argv[2] || '_site');
const modelsDir = path.join(site, 'assets/models');
const manifestText = (await readFile(path.join(modelsDir, 'PHASE19_ASSET_MANIFEST.json'), 'utf8')).replace(/^\uFEFF/, '');
const manifest = JSON.parse(manifestText);
await mkdir(modelsDir, { recursive: true });

for (const asset of manifest.sources) {
  let verified = false;
  let lastError;
  for (let attempt = 1; attempt <= 3 && !verified; attempt += 1) {
    try {
      const response = await fetch(asset.source, { signal: AbortSignal.timeout(120_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = new Uint8Array(await response.arrayBuffer());
      if (data.byteLength !== asset.bytes) throw new Error(`size ${data.byteLength}, expected ${asset.bytes}`);
      if (new TextDecoder().decode(data.subarray(0, 4)) !== 'glTF' || new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(8, true) !== data.byteLength) {
        throw new Error('invalid GLB container');
      }
      const sha256 = createHash('sha256').update(data).digest('hex');
      if (sha256.toLowerCase() !== asset.sha256.toLowerCase()) throw new Error(`SHA-256 mismatch for ${asset.file}`);
      await writeFile(path.join(modelsDir, asset.file), data);
      verified = true;
      console.log(`Pinned source verified: ${asset.file} (${asset.bytes} bytes)`);
    } catch (error) {
      lastError = error;
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
  if (!verified) throw new Error(`Could not prepare ${asset.file} after retries: ${lastError?.message || lastError}`);
}

