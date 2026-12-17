const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const target = path.join(root, 'public/quality/runtime');
fs.mkdirSync(target, { recursive: true });
for (const file of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) {
  fs.copyFileSync(path.join(root, 'node_modules/onnxruntime-web/dist', file), path.join(target, file));
}
