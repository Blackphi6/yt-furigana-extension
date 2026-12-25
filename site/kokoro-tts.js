/**
 * YomiScript + Kokoro-82M によるブラウザ内読み上げ。
 * yomiscript.pages.dev と同じ構成（@yomiscript/kokoro + onnxruntime-web）。
 * 読みはデモが決めた読みから組み立てた YomiScript をそのまま渡すので、
 * TTS 側が漢字の読みを推測し直すことはない。モデルは初回だけ
 * Hugging Face から読み込む（ブラウザにキャッシュされる）。
 * サーバーには何も送らない。
 */
const ORT_BASE = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/";
const KOKORO_URL =
  "https://cdn.jsdelivr.net/npm/@yomiscript/kokoro@0.1.3/dist/index.js";

let enginePromise = null;
let audioEl = null;
let pendingResolve = null;
let session = 0;
let busy = false;

/** 入力し始めた時点で音声モデルを裏で読み込んでおく（初回の読み上げを速くする） */
export function preloadKokoro() {
  void getEngine().catch(() => {});
}

export function isKokoroSpeaking() {
  return busy;
}

export function stopKokoro() {
  session++;
  busy = false;
  if (audioEl) {
    audioEl.pause();
    audioEl = null;
  }
  if (pendingResolve) {
    const resolve = pendingResolve;
    pendingResolve = null;
    resolve();
  }
}

function loadEngine(onStatus) {
  if (!enginePromise) {
    enginePromise = (async () => {
      const K = await import(KOKORO_URL);
      const ort = await import(`${ORT_BASE}ort.min.mjs`);
      ort.env.wasm.wasmPaths = ORT_BASE;
      ort.env.wasm.numThreads = crossOriginIsolated
        ? Math.min(4, navigator.hardwareConcurrency || 1)
        : 1;

      // モデルの読み込み（進捗つき）。 .bin（声）は ArrayBuffer、
      // それ以外は Uint8Array で渡す（本家デモの load と同じ）
      const totals = {};
      const gots = {};
      let lastShown = -1;
      const load = async (path) => {
        const res = await fetch(K.KOKORO_MODELS_URL + path);
        if (!res.ok) throw new Error(`${path}: ${res.status}`);
        totals[path] = +res.headers.get("content-length") || 0;
        const reader = res.body.getReader();
        const parts = [];
        gots[path] = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          parts.push(value);
          gots[path] += value.length;
          const totalMb = Object.values(totals).reduce((a, b) => a + b, 0) / 1e6;
          const gotMb = Object.values(gots).reduce((a, b) => a + b, 0) / 1e6;
          if (totalMb > 0 && Math.floor(gotMb) !== lastShown) {
            lastShown = Math.floor(gotMb);
            onStatus(
              `音声モデルを読み込み中… ${gotMb.toFixed(0)} / ${totalMb.toFixed(0)} MB（初回だけです）`
            );
          }
        }
        const bytes = new Uint8Array(gots[path]);
        parts.reduce((o, v) => (bytes.set(v, o), o + v.length), 0);
        return path.endsWith(".bin") ? bytes.buffer : bytes;
      };

      const engine = new K.Engine(ort, load);
      await engine.init({ suffix: K.W16, executionProviders: ["wasm"] });
      await engine.synth("ja /a ↘/"); // 初回のセッション準備
      onStatus("音声モデルの準備ができました");
      return { K, engine };
    })();
    // 失敗したら次回クリックでやり直せるよう promise を捨てる
    enginePromise.catch(() => {
      enginePromise = null;
    });
  }
  return enginePromise;
}

function playBlob(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const el = new Audio(url);
    audioEl = el;
    pendingResolve = resolve;
    const finish = (fn) => (value) => {
      if (audioEl === el) audioEl = null;
      if (pendingResolve === resolve) pendingResolve = null;
      URL.revokeObjectURL(url);
      fn(value);
    };
    el.onended = finish(resolve);
    el.onerror = finish(() => reject(new Error("音声の再生に失敗しました")));
    el.play().catch(finish(reject));
  });
}

/**
 * YomiScript を読み上げる。生成→再生まで面倒を見て、終わるか
 * 停止されるまで解決しない。
 */
export async function speakYomiScript(yomiScript, { onStatus = () => {} } = {}) {
  const ys = String(yomiScript || "").trim();
  if (!ys) throw new Error("読み上げる文がありません");
  stopKokoro();
  const my = session;
  busy = true;
  try {
    const { K, engine } = await loadEngine(onStatus);
    if (my !== session) return;
    onStatus("音声を生成中…");
    const { audio } = await engine.synth(ys);
    if (my !== session) return;
    onStatus("再生中…");
    await playBlob(new Blob([K.wav(audio)], { type: "audio/wav" }));
    if (my === session) onStatus("再生が終わりました");
  } finally {
    if (my === session) busy = false;
  }
}
