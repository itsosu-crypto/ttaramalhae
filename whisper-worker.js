// 브라우저 안에서 Whisper로 받아쓰기 (서버 없음)
import { pipeline } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.0.2';

let asr = null, loaded = null;
async function getAsr(model) {
  if (asr && loaded === model) return asr;
  const webgpu = !!(self.navigator && navigator.gpu && await navigator.gpu.requestAdapter().catch(() => null));
  asr = await pipeline('automatic-speech-recognition', model, {
    device: webgpu ? 'webgpu' : 'wasm',
    dtype: webgpu ? 'fp32' : 'q8',
    progress_callback: p => { if (p.status === 'progress') postMessage({ type: 'progress', file: p.file, loaded: p.loaded, total: p.total }); }
  });
  loaded = model;
  return asr;
}

onmessage = async ({ data }) => {
  try {
    const run = await getAsr(data.model);
    postMessage({ type: 'ready' });
    const out = await run(data.audio, { chunk_length_s: 30, stride_length_s: 5, return_timestamps: true });
    const chunks = (out.chunks || [{ timestamp: [0, data.audio.length / 16000], text: out.text }])
      .map(c => ({ s: c.timestamp[0] ?? 0, e: c.timestamp[1] ?? (c.timestamp[0] ?? 0) + 3, t: (c.text || '').trim() }))
      .filter(c => c.t && !/^\[.*\]$|^\(.*\)$/.test(c.t));
    postMessage({ type: 'done', chunks });
  } catch (e) {
    postMessage({ type: 'error', message: e.message || String(e) });
  }
};
