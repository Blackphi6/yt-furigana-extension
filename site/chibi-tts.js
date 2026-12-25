/**
 * chibi-tts（Simulacra、Apache-2.0）によるブラウザ内読み上げ。
 * npm の chibi-runtime を CDN から読み込む。モデルは読み（chibi-yomi
 * 6.8 MB）と声（chibi-tts 3.1 MB）で約10 MB、Hugging Face から取得して
 * ランタイム自身が Cache Storage に保存する（2回目以降は取得なし）。
 * 合成は RTFx 57〜61（公表値）と非常に速い。
 *
 * 読みの決め方はデモ側が主導する: speak へ原文と一緒に、結果トークンの
 * 読みを words（[[表記, カタカナ読み], ...]）として渡すと、その語は
 * chibi-yomi の推測より優先される（実測: 春風 は素ではシュンプウ、
 * words で ハルカゼ を渡すとハルカゼになる）。同じ表記が2通りの読みで
 * 出る文では、先に出た方の読みが全体に効く（words の仕様上の限界）。
 * サーバーには何も送らない。
 */
const RUNTIME_URL = "https://cdn.jsdelivr.net/npm/chibi-runtime@0.6.0/js/tts.mjs";
const VOICE = "mio";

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
      const speaker = await load("chibi-tts");
      speakerReady = true;
      return speaker;
    })();
    speakerPromise.catch(() => {
      speakerPromise = null;
    });
  }
  return speakerPromise;
}

/** ひらがな読みをカタカナへ（chibi-yomi の words はカタカナで受ける） */
function toKatakana(reading) {
  return String(reading || "").replace(/[ぁ-ん]/g, (c) =>
    String.fromCharCode(c.charCodeAt(0) + 0x60)
  );
}

/**
 * 結果トークンから chibi-tts の words を作る。読みのある語だけ、
 * 同じ表記は最初の出現を優先（出現ごとの読み分けは words ではできない）。
 */
export function readingsToWords(tokens) {
  const seen = new Set();
  const words = [];
  for (const t of tokens || []) {
    const surface = String(t?.surface || "").trim();
    const reading = toKatakana(t?.reading);
    if (!surface || !/^[ァ-ヶー]+$/.test(reading)) continue;
    if (seen.has(surface)) continue;
    seen.add(surface);
    words.push([surface, reading]);
    if (words.length >= 64) break;
  }
  return words;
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
 * 原文を、words で固定した読みで読み上げる。生成→再生まで面倒を見て、
 * 終わるか停止されるまで解決しない。
 */
export async function speakWithChibi(text, words, { onStatus = () => {} } = {}) {
  const sentence = String(text || "").trim();
  if (!sentence) throw new Error("読み上げる文がありません");
  stopChibi();
  const my = session;
  busy = true;
  try {
    if (!speakerReady) onStatus("音声モデルを読み込み中…（約10 MB・初回だけです）");
    const speaker = await getSpeaker();
    if (my !== session) return;
    onStatus("音声を生成中…");
    const { audio, sampleRate } = speaker.speak(sentence, {
      voice: VOICE,
      words
    });
    if (my !== session) return;
    onStatus("再生中…");
    await playBlob(floatToWavBlob(audio, sampleRate));
    if (my === session) onStatus("再生が終わりました");
  } finally {
    if (my === session) busy = false;
  }
}
