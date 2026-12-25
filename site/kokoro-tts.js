/**
 * Kokoro-82M によるブラウザ内読み上げ（yomiscript.pages.dev と同じ方式）。
 * 読みはこのデモが決めた「かな通し」をそのまま渡すので、TTS 側が漢字の
 * 読みを推測し直すことはない。モデルは初回だけ CDN から読み込む
 * （約90MB、ブラウザにキャッシュされる）。サーバーには何も送らない。
 */
const KOKORO_JS_CDN = "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm";
const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";
export const KOKORO_VOICE = "jf_alpha";

let ttsPromise = null;
let audioEl = null;
let pendingResolve = null;
let speaking = false;

export function isKokoroSpeaking() {
  return speaking;
}

export function stopKokoro() {
  if (audioEl) {
    audioEl.pause();
    audioEl = null;
  }
  speaking = false;
  if (pendingResolve) {
    const resolve = pendingResolve;
    pendingResolve = null;
    resolve();
  }
}

function loadTts(onStatus) {
  if (!ttsPromise) {
    ttsPromise = (async () => {
      onStatus("音声モデルを読み込み中…（初回は約90MB、ブラウザに保存されます）");
      const { KokoroTTS } = await import(KOKORO_JS_CDN);
      const tts = await KokoroTTS.from_pretrained(MODEL_ID, {
        dtype: "q8",
        device: "wasm"
      });
      onStatus("音声モデルの準備ができました");
      return tts;
    })();
    // 読み込みに失敗したら、次回クリックでやり直せるよう promise を捨てる
    ttsPromise.catch(() => {
      ttsPromise = null;
    });
  }
  return ttsPromise;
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
 * かな文字列を文ごとに生成して順に再生する。再生が終わるか停止されるまで
 * 解決しない。生成・再生に失敗したら例外を投げる。
 */
export async function speakWithKokoro(kanaText, { onStatus = () => {} } = {}) {
  const text = String(kanaText || "").trim();
  if (!text) throw new Error("読み上げる文がありません");
  stopKokoro();
  speaking = true;
  const tts = await loadTts(onStatus);
  if (!speaking) return;
  const parts = text.split(/(?<=[。！？!?])/).map((s) => s.trim()).filter(Boolean);
  const chunks = parts.length > 0 ? parts : [text];
  try {
    for (const chunk of chunks) {
      if (!speaking) return;
      onStatus("音声を生成中…");
      const audio = await tts.generate(chunk, { voice: KOKORO_VOICE });
      if (!speaking) return;
      onStatus("再生中…");
      await playBlob(await audio.toBlob());
    }
    onStatus("再生が終わりました");
  } finally {
    speaking = false;
    audioEl = null;
  }
}
