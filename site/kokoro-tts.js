/**
 * YomiScript + Kokoro-82M によるブラウザ内読み上げ。
 * yomiscript.pages.dev と同じ構成（@yomiscript/kokoro + onnxruntime-web）。
 * 読みはデモが決めた読みから組み立てた YomiScript をそのまま渡すので、
 * TTS 側が漢字の読みを推測し直すことはない。サーバーには何も送らない。
 *
 * モデルの置き場は Hugging Face で、そこのリダイレクトは署名つきURLが
 * 毎回変わり no-store が付くため、ブラウザの HTTP キャッシュが効かない。
 * 本家デモ（demo/ys_web/web/model_cache.js）と同じく、コミットで固定した
 * URL をキーに Cache Storage へ保存し、2回目以降はそこから読む。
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

const MODEL_CACHE = "yt-furigana-models";

// 初回に取るファイル一式（エンジンの init と声）。進捗の合計は、
// ファイルが増えるたびに合計し直すと「39 MB の次に 56 MB」と増えて
// 見えるので、リポジトリの一覧から最初に全部のサイズを引いて固定する
const NEEDED_FILES = [
  "models/enc_w16.onnx",
  "models/f0n_w16.onnx",
  "models/dec_w16.onnx",
  "voices/jf_alpha.bin"
];

/** HF のベース URL から、コミット固定した取得関数と合計サイズを作る */
async function createModelFetcher(base) {
  const plain = { fetchModel: (path) => fetch(base + path), totalBytes: null };
  try {
    const at = base.indexOf("/resolve/");
    if (!base.startsWith("https://huggingface.co/") || at < 0) return plain;
    const repo = base.slice("https://huggingface.co/".length, at);
    const rest = base.slice(at + "/resolve/".length);
    const revision = rest.slice(0, rest.indexOf("/"));
    const api = `https://huggingface.co/api/models/${repo}/revision/${revision}`;
    const res = await fetch(api, { cache: "no-cache" });
    const sha = res.ok ? (await res.json()).sha : null;
    if (!/^[0-9a-f]{40}$/.test(sha || "")) return plain;
    // 必要ファイルのサイズ一覧（進捗の合計を最初から正しく出すため）
    let totalBytes = null;
    try {
      const tree = await fetch(
        `https://huggingface.co/api/models/${repo}/tree/${sha}?recursive=true`,
        { cache: "no-cache" }
      );
      if (tree.ok) {
        const sizes = new Map(
          (await tree.json())
            .filter((f) => f.type === "file")
            .map((f) => [f.path, f.size || 0])
        );
        if (NEEDED_FILES.every((p) => sizes.has(p))) {
          totalBytes = NEEDED_FILES.reduce((a, p) => a + sizes.get(p), 0);
        }
      }
    } catch {
      // サイズが引けなくても取得自体は続ける（合計なし表示に落とす）
    }
    const cache = await caches.open(MODEL_CACHE);
    const pinned = base.replace(/\/resolve\/[^/]+\//, `/resolve/${sha}/`);
    // 同じリポジトリの古いコミットの残骸は消す（他のリポジトリは残す）
    const repository = base.slice(0, at + "/resolve/".length);
    const keys = await cache.keys();
    await Promise.all(
      keys
        .filter((q) => q.url.startsWith(repository) && !q.url.startsWith(pinned))
        .map((q) => cache.delete(q))
    );
    const fetchModel = async (path) => {
      const url = pinned + path;
      const hit = await cache.match(url).catch(() => undefined);
      if (hit) return hit;
      const r = await fetch(url);
      if (r.ok) cache.put(url, r.clone()).catch(() => {});
      return r;
    };
    return { fetchModel, totalBytes };
  } catch {
    return plain;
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
      const { fetchModel, totalBytes } = await createModelFetcher(
        K.KOKORO_MODELS_URL
      );
      const gots = {};
      let lastShown = -1;
      const load = async (path) => {
        const res = await fetchModel(path);
        if (!res.ok) throw new Error(`${path}: ${res.status}`);
        const reader = res.body.getReader();
        const parts = [];
        gots[path] = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          parts.push(value);
          gots[path] += value.length;
          const gotMb = Object.values(gots).reduce((a, b) => a + b, 0) / 1e6;
          if (Math.floor(gotMb) !== lastShown) {
            lastShown = Math.floor(gotMb);
            onStatus(
              totalBytes
                ? `音声モデルを読み込み中… ${gotMb.toFixed(0)} / ${(totalBytes / 1e6).toFixed(0)} MB（初回だけです）`
                : `音声モデルを読み込み中… ${gotMb.toFixed(0)} MB 取得済み（初回だけです）`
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
