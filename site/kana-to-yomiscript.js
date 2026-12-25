/**
 * デモの読み（かな）から YomiScript を組み立てる。
 * かな→IPA の変換表は、拡張の src/yomiscript.js（ipaToKana）の逆向き。
 * IPA は @yomiscript/kokoro の plan() が想定する canonical な形で出す
 * （例: き=ki、しゃ=ɕa、きゃ=kʲa、ん=ɴ、っ=子音の重なり、ー=ː）。
 */

const VOWELS = ["a", "i", "ɯ", "e", "o"];

// [onset, [a段, i段, u段, e段, o段]]（ひらがな）
const ROWS = [
  ["", ["あ", "い", "う", "え", "お"]],
  ["k", ["か", "き", "く", "け", "こ"]],
  ["g", ["が", "ぎ", "ぐ", "げ", "ご"]],
  ["s", ["さ", "し", "す", "せ", "そ"]],
  ["z", ["ざ", "じ", "ず", "ぜ", "ぞ"]],
  ["t", ["た", "ち", "つ", "て", "と"]],
  ["d", ["だ", "ぢ", "づ", "で", "ど"]],
  ["n", ["な", "に", "ぬ", "ね", "の"]],
  ["h", ["は", "ひ", "ふ", "へ", "ほ"]],
  ["b", ["ば", "び", "ぶ", "べ", "ぼ"]],
  ["p", ["ぱ", "ぴ", "ぷ", "ぺ", "ぽ"]],
  ["m", ["ま", "み", "む", "め", "も"]],
  ["ɾ", ["ら", "り", "る", "れ", "ろ"]],
  ["j", ["や", "い", "ゆ", "え", "よ"]],
  ["w", ["わ", "ゐ", "う", "ゑ", "を"]]
];

// 行の規則と違う onset（し=ɕ など）
const SPECIAL_ONSET = {
  "し": "ɕ",
  "ち": "tɕ",
  "つ": "ts",
  "じ": "dʑ",
  "ぢ": "dʑ",
  "づ": "dz",
  "に": "ɲ",
  "ひ": "ç",
  "ふ": "ɸ"
};

// 拗音で onset が専用の音になるもの（残りは onset+ʲ）
const PALATAL_ONSET = {
  "し": "ɕ",
  "ち": "tɕ",
  "じ": "dʑ",
  "ぢ": "dʑ",
  "に": "ɲ",
  "ひ": "ç"
};

// 外来音（小さいァィゥェォ）で onset が専用の音になるもの
const FOREIGN_ONSET = {
  "ふ": "ɸ",
  "つ": "ts",
  "し": "ɕ",
  "ち": "tɕ",
  "じ": "dʑ",
  "う": "w",
  "ゔ": "v"
};

const MORA = new Map(); // かな -> [onset, vowel]
for (const [onset, kanas] of ROWS) {
  kanas.forEach((kana, i) => {
    if (!MORA.has(kana)) MORA.set(kana, [onset, VOWELS[i]]);
  });
}
for (const [kana, onset] of Object.entries(SPECIAL_ONSET)) {
  MORA.set(kana, [onset, MORA.get(kana)[1]]);
}
MORA.set("ゔ", ["v", "ɯ"]);

const SMALL_Y = { "ゃ": "a", "ゅ": "ɯ", "ょ": "o", "ぇ": "e" };
const SMALL_VOWEL = { "ぁ": "a", "ぃ": "i", "ぅ": "ɯ", "ぇ": "e", "ぉ": "o" };

function toHiragana(text) {
  return String(text || "").replace(/[ァ-ヶ]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}

/**
 * かな文字列を IPA へ。写せない文字があれば null。
 * ぢ・づは じ・ず と同音として写す（IPA 側では区別しない）。
 */
export function kanaToIpa(kana) {
  const s = toHiragana(kana);
  let out = "";
  let geminate = false;
  const chars = [...s];
  for (let idx = 0; idx < chars.length; idx++) {
    const ch = chars[idx];
    if (ch === "っ") {
      geminate = true;
      continue;
    }
    if (ch === "ん") {
      if (geminate) {
        out += "ʔ";
        geminate = false;
      }
      out += "ɴ";
      continue;
    }
    if (ch === "ー") {
      if (geminate) {
        out += "ʔ";
        geminate = false;
      }
      out += "ː";
      continue;
    }
    const base = MORA.get(ch);
    if (!base) return null;
    let [onset, vowel] = base;
    const next = chars[idx + 1];
    if (next && SMALL_VOWEL[next] && FOREIGN_ONSET[ch]) {
      // 外来音（ふぁ・つぁ・しぇ・うぃ・ゔぁ…）
      onset = FOREIGN_ONSET[ch];
      vowel = SMALL_VOWEL[next];
      idx++;
    } else if (next && SMALL_Y[next]) {
      // 拗音（きゃ・しゃ・ちゃ…）
      onset = PALATAL_ONSET[ch] ?? `${onset}ʲ`;
      vowel = SMALL_Y[next];
      idx++;
    } else if (next && SMALL_VOWEL[next]) {
      // ティ・ディなど（onset はそのまま）
      vowel = SMALL_VOWEL[next];
      idx++;
    }
    if (geminate) {
      out += onset || "ʔ";
      geminate = false;
    }
    out += onset + vowel;
  }
  if (geminate) out += "ʔ";
  return out;
}

const SENTENCE_END = new Set(["。", "！", "？", "!", "?"]);
const KANA_RE = /[ぁ-ゖァ-ヶー]/;

function isKanaText(text) {
  return [...text].every((ch) => KANA_RE.test(ch));
}

/** 助詞の は・へ は音で写す（表示かなは原文の字のまま） */
function spokenReading(surface, reading) {
  if (!reading) return reading;
  if (surface === "は" && reading === "は") return "わ";
  if (surface === "へ" && reading === "へ") return "え";
  if (
    surface.length >= 2 &&
    surface.endsWith("は") &&
    reading.endsWith("は")
  ) {
    return reading.slice(0, -1) + "わ";
  }
  return reading;
}

/**
 * デモの tokens（surface/span/reading）から YomiScript を作る。
 * 読みのある語は IPA 付きスパン、句読点などは無音スパンにする。
 * 文（。！？）ごとに `ja /… ↘/` を分ける。作れなければ null。
 */
export function tokensToYomiScript(text, tokens) {
  const source = String(text || "");
  if (!source || !Array.isArray(tokens)) return null;
  const sorted = [...tokens]
    .filter((t) => Array.isArray(t?.span))
    .sort((a, b) => a.span[0] - b.span[0]);

  const spans = []; // { t, ipa|null }
  const pushGap = (gap) => {
    // かなの並びは発音あり、それ以外（句読点・記号）は無音スパン。
    // 文末記号は1文字ずつのスパンにして文の区切りに使う
    let run = "";
    let runKana = null;
    const flush = () => {
      if (run) spans.push({ t: run, ipa: runKana ? kanaToIpa(run) : null });
      run = "";
      runKana = null;
    };
    for (const ch of gap) {
      if (SENTENCE_END.has(ch)) {
        flush();
        spans.push({ t: ch, ipa: null });
        continue;
      }
      const kana = KANA_RE.test(ch);
      if (runKana !== null && runKana !== kana) flush();
      run += ch;
      runKana = kana;
    }
    flush();
  };

  let pos = 0;
  for (const token of sorted) {
    const [start, end] = token.span;
    if (start < pos || start > source.length) continue;
    if (start > pos) pushGap(source.slice(pos, start));
    const surface = source.slice(start, end);
    const reading = spokenReading(surface, token.reading || "");
    let ipa = null;
    if (reading) {
      ipa = kanaToIpa(reading);
    } else if (surface && isKanaText(surface)) {
      ipa = kanaToIpa(surface);
    }
    spans.push({ t: surface, ipa });
    pos = end;
  }
  if (pos < source.length) pushGap(source.slice(pos));

  const utterances = [];
  let current = [];
  for (const span of spans) {
    current.push(span);
    if (span.t.length === 1 && SENTENCE_END.has(span.t)) {
      utterances.push(current);
      current = [];
    }
  }
  if (current.length) utterances.push(current);

  const body = utterances
    .filter((u) => u.some((s) => s.ipa))
    .map((u) => {
      const parts = u.map((s) => {
        const t = s.t.replace(/</g, "").replace(/>/g, "");
        return s.ipa ? `${s.ipa}<t:${t}>` : `<t:${t}>`;
      });
      return `ja /${parts.join(" ")} ↘/`;
    })
    .join(" ");
  return body || null;
}
