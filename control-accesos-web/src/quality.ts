import * as ort from 'onnxruntime-web/wasm';

const assets = new URL(import.meta.url.includes('/modules/react/') ? '/modules/react/quality/' : '/quality/', window.location.origin).href;
// One thread works without SharedArrayBuffer/cross-origin isolation. No CDN.
ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;
ort.env.wasm.wasmPaths = assets + 'runtime/';
let session: Promise<ort.InferenceSession> | undefined;
export const qualityThreshold = 0.5;

export function qualityPixels(image: ImageData): Float32Array {
  const { width, height, data } = image;
  const side = Math.min(width, height);
  const x0 = Math.floor((width - side) / 2), y0 = Math.floor((height - side) / 2);
  const result = new Float32Array(64 * 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const at = ((y0 + Math.floor(y * side / 64)) * width + x0 + Math.floor(x * side / 64)) * 4;
    result[y * 64 + x] = (data[at] + data[at + 1] + data[at + 2]) / 765;
  }
  return result;
}

export async function assessQrImage(image: ImageData): Promise<number> {
  session ??= ort.InferenceSession.create(assets + 'qr-quality.onnx', { executionProviders: ['wasm'] })
    .catch(error => { session = undefined; throw error; });
  const current = await session;
  const output = await current.run({ pixels: new ort.Tensor('float32', qualityPixels(image), [1, 64, 64, 1]) });
  const score = Number(output[current.outputNames[0]].data[0]);
  if (!Number.isFinite(score) || score < 0 || score > 1) throw new Error('Invalid quality score');
  return score;
}
