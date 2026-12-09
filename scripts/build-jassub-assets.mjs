import { copyFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'esbuild';

const packageRoot = path.resolve('node_modules/jassub');
const distributionRoot = path.join(packageRoot, 'dist');
const outputRoot = path.resolve('public/jassub');

const assets = [
  ['LICENSE', path.join(packageRoot, 'LICENSE')],
  ['default.woff2', path.join(distributionRoot, 'default.woff2')],
  ['wasm/jassub-worker.js', path.join(distributionRoot, 'wasm/jassub-worker.js')],
  ['wasm/jassub-worker.wasm', path.join(distributionRoot, 'wasm/jassub-worker.wasm')],
  ['wasm/jassub-worker-modern.js', path.join(distributionRoot, 'wasm/jassub-worker-modern.js')],
  ['wasm/jassub-worker-modern.wasm', path.join(distributionRoot, 'wasm/jassub-worker-modern.wasm')],
];

await mkdir(path.join(outputRoot, 'worker'), { recursive: true });
for (const [relativePath, sourcePath] of assets) {
  const destinationPath = path.join(outputRoot, relativePath);
  await mkdir(path.dirname(destinationPath), { recursive: true });
  await copyFile(sourcePath, destinationPath);
}

await Promise.all([
  build({
    entryPoints: ['scripts/jassub-entry.ts'],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: ['chrome100'],
    outfile: path.join(outputRoot, 'jassub.js'),
  }),
  build({
    entryPoints: [path.join(distributionRoot, 'worker', 'worker.js')],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: ['chrome100'],
    outfile: path.join(outputRoot, 'worker', 'worker.js'),
  }),
]);
