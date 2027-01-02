/**
 * chibi-tts（Simulacra、Apache-2.0）を「語り手」として使う読み上げ。
 * YomiScript の分離と同じく、読みはデモ側が決めて layer 1（音素と
 * 高さの列）で渡し、chibi-tts は音にするだけ。読みを決める
 * chibi-yomi は読み込まないので、モデルは声の 3.1 MB だけになる。
 * 読みの変換は chibi-reader.js（出現ごとの読み分けもそのまま効く）。
 *
 * npm の chibi-runtime を CDN から読み込む。モデルは Hugging Face
 * から取得し、ランタイム自身が検証（SHA-256）して Cache Storage に
 * 保存する（2回目以降は取得なし）。サーバーには何も送らない。
 *
 * アクセントは、変換側が核の情報を持たないため句ごとの平板型で
 * 近似している（音素そのものは読みどおり）。
 */
import { createDemoReader } from "./chibi-reader.js?v=20270102b";

const RUNTIME_URL = "https://cdn.jsdelivr.net/npm/chibi-runtime@0.6.0/js/tts.mjs";
const VOICE = "mio";

// 読み上げ直前に、その結果の {text, tokens} をここへ差し替える
const readerState = { text: "", tokens: [] };
const demoReader = createDemoReader(readerState);

let speakerPromise = null;
let speakerReady = false;
let audioEl = null;
let pendingResolve = null;
let session = 0;
let busy = false;

export function preloadChibi() {
  void getSpeaker().catch(() => {});
}

export function isChibiSpeaking() {
  return busy;
}

export function stopChibi() {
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

function getSpeaker() {
  if (!speakerPromise) {
    speakerPromise = (async () => {
      const { load } = await import(RUNTIME_URL);
      // reader を渡すと chibi-yomi は取得されない（声のモデルだけ）
      const speaker = await load("chibi-tts", { reader: demoReader });
      speakerReady = true;
      return speaker;
    })();
    speakerPromise.catch(() => {
      speakerPromise = null;
    });
  }
  return speakerPromise;
}

/** Float32 サンプルを 16bit PCM の WAV Blob にする */
function floatToWavBlob(samples, sampleRate) {
  const n = samples.length;
  const buffer = new ArrayBuffer(44 + n * 2);
  const view = new DataView(buffer);
  const writeStr = (off, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + n * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(v * 32767), true);
  }
  return new Blob([buffer], { type: "audio/wav" });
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
 * 結果（原文とトークン）を、その読みのまま読み上げる。生成→再生まで
 * 面倒を見て、終わるか停止されるまで解決しない。
 */
export async function speakWithChibi(text, tokens, { onStatus = () => {} } = {}) {
  const sentence = String(text || "").trim();
  if (!sentence) throw new Error("読み上げる文がありません");
  stopChibi();
  const my = session;
  busy = true;
  try {
    if (!speakerReady) onStatus("音声モデルを読み込み中…（約3 MB・初回だけです）");
    const speaker = await getSpeaker();
    if (my !== session) return;
    readerState.text = sentence;
    readerState.tokens = tokens || [];
    demoReader.beginSpeak();
    onStatus("音声を生成中…");
    const { audio, sampleRate } = speaker.speak(sentence, { voice: VOICE });
    if (my !== session) return;
    onStatus("再生中…");
    await playBlob(floatToWavBlob(audio, sampleRate));
    if (my === session) onStatus("再生が終わりました");
  } finally {
    if (my === session) busy = false;
  }
}
