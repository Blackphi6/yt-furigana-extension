import { alignSegmentsToOriginal } from "./segment-html.js";

// YomiScript (v0.2 draft) の受け側（Katarite 側）。
// 仕様: https://github.com/receptron/yomiscript/tree/main/spec/yomiscript
//
// 役割分担がこのモジュールの前提:
// - 読み手（Yomite）= LLM が文脈で読みを決め、発音を IPA で書いた
//   YomiScript を返す。
// - 語り手（Katarite）= この拡張機能は読みを推測しない。書かれた IPA を
//   機械的にかなへ写し、<t:…> の原文どおりにルビを表示するだけ。
//
// そのため、ここには辞書も文脈判断もない。IPA→かなの写しに失敗した
// スパンが1つでもあれば全体を null にし、呼び出し側の予備経路
// （従来の JSON 形式）に倒す。

const KANJI_RE = /[\u3005\u3007\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]/;

const VOWELS = ["a", "i", "ɯ", "e", "o"];

// 子音 → [a, i, ɯ, e, o] のかな（仕様 §4.1 の表を逆向きに写したもの）
const ROWS = {
  "": ["あ", "い", "う", "え", "お"],
  k: ["か", "き", "く", "け", "こ"],
  g: ["が", "ぎ", "ぐ", "げ", "ご"],
  "ɡ": ["が", "ぎ", "ぐ", "げ", "ご"],
  s: ["さ", "し", "す", "せ", "そ"],
  z: ["ざ", "じ", "ず", "ぜ", "ぞ"],
  t: ["た", "ち", "つ", "て", "と"],
  d: ["だ", "ぢ", "づ", "で", "ど"],
  n: ["な", "に", "ぬ", "ね", "の"],
  "ɲ": ["にゃ", "に", "にゅ", "にぇ", "にょ"],
  h: ["は", "ひ", "ふ", "へ", "ほ"],
  b: ["ば", "び", "ぶ", "べ", "ぼ"],
  p: ["ぱ", "ぴ", "ぷ", "ぺ", "ぽ"],
  m: ["ま", "み", "む", "め", "も"],
  "ɸ": ["ふぁ", "ふぃ", "ふ", "ふぇ", "ふぉ"],
  "ç": ["ひゃ", "ひ", "ひゅ", "ひぇ", "ひょ"],
  "ɕ": ["しゃ", "し", "しゅ", "しぇ", "しょ"],
  "tɕ": ["ちゃ", "ち", "ちゅ", "ちぇ", "ちょ"],
  "dʑ": ["じゃ", "じ", "じゅ", "じぇ", "じょ"],
  ts: ["つぁ", "つぃ", "つ", "つぇ", "つぉ"],
  dz: ["ざ", "じ", "ず", "ぜ", "ぞ"],
  j: ["や", "い", "ゆ", "え", "よ"],
  w: ["わ", "うぃ", "う", "うぇ", "を"],
  "ɾ": ["ら", "り", "る", "れ", "ろ"],
  r: ["ら", "り", "る", "れ", "ろ"],
  l: ["ら", "り", "る", "れ", "ろ"],
  v: ["ゔぁ", "ゔぃ", "ゔ", "ゔぇ", "ゔぉ"]
};

const TWO_CHAR_ONSETS = ["tɕ", "dʑ", "ts", "dz"];

// 拗音の土台（i 段のかな）。Cʲ + 母音 → 土台 + 小書き
const PALATAL_BASE = {
  k: "き", g: "ぎ", "ɡ": "ぎ", s: "し", z: "じ", t: "ち", d: "ぢ",
  n: "に", h: "ひ", b: "び", p: "ぴ", m: "み", "ɸ": "ひ",
  "ɾ": "り", r: "り", l: "り"
};
const PALATAL_SMALL = { a: "ゃ", "ɯ": "ゅ", o: "ょ", e: "ぇ" };

const NASALS = new Set(["m", "n", "ɲ", "ŋ", "ɴ"]);

/**
 * 日本語の IPA（広い転写）をかなへ機械的に写す。
 * 写せない音が1つでもあれば null。
 */
export function ipaToKana(ipa) {
  if (!ipa) return "";
  const s = String(ipa)
    .replace(/[ꜛꜜ]/g, "") // アクセント記号は表示に使わない
    .replace(/̥/g, "") // 無声化のダイアクリティック
    .replace(/[ˈˌ]/g, "") // 強勢
    .replace(/\./g, "") // モーラ区切り
    .replace(/\s+/g, "");
  let out = "";
  let i = 0;
  let lastVowel = "";
  const isVowel = (c) => VOWELS.includes(c);

  while (i < s.length) {
    const ch = s[i];
    if (ch === "ː") {
      // 長音は、かな表記では前の母音を重ねる（toː → とう、seː → せい）
      const echo = { a: "あ", i: "い", "ɯ": "う", e: "い", o: "う" }[lastVowel];
      if (!echo) return null;
      out += echo;
      i += 1;
      continue;
    }
    if (ch === "ʔ") {
      out += "っ";
      i += 1;
      continue;
    }
    // 同じ子音が重なれば促音（鼻音なら撥音）: kitte → きって、ɲɲ → ん+に
    if (i + 1 < s.length && s[i + 1] === ch && !isVowel(ch) && ch !== "ʲ") {
      out += NASALS.has(ch) ? "ん" : "っ";
      i += 1;
      continue;
    }
    // ŋ / ɴ は常にはねる音
    if (ch === "ŋ" || ch === "ɴ") {
      out += "ん";
      i += 1;
      continue;
    }
    // 子音（または母音単独）の読み取り
    let onset = "";
    const two = s.slice(i, i + 2);
    if (TWO_CHAR_ONSETS.includes(two)) {
      onset = two;
    } else if (Object.hasOwn(ROWS, ch)) {
      onset = ch;
    } else if (!isVowel(ch)) {
      return null;
    }
    let j = i + onset.length;
    // m / n / ɲ は、母音（または ʲ+母音）の前でだけ子音として立つ。
    // それ以外は撥音「ん」。
    if (onset === "m" || onset === "n" || onset === "ɲ") {
      const next = s[j];
      const afterPalatal = s[j + 1];
      if (!(isVowel(next) || (next === "ʲ" && isVowel(afterPalatal)))) {
        out += "ん";
        i += 1;
        continue;
      }
    }
    let palatal = false;
    if (s[j] === "ʲ") {
      palatal = true;
      j += 1;
    }
    const v = s[j];
    if (!isVowel(v)) return null;
    if (palatal) {
      if (v === "i") {
        out += ROWS[onset][1];
      } else {
        const base = PALATAL_BASE[onset];
        const small = PALATAL_SMALL[v];
        if (!base || !small) return null;
        out += base + small;
      }
    } else {
      out += ROWS[onset][VOWELS.indexOf(v)];
    }
    lastVowel = v;
    i = j + 1;
  }
  return out;
}

/**
 * LLM の応答から YomiScript の発話（<言語タグ> /…/ ）を取り出す。
 * 返り値: [{ lang, spans: [{ t, ipa }] }] / 解釈できなければ null。
 */
export function parseYomiScript(raw) {
  if (!raw) return null;
  const utterances = [];
  const utteranceRe = /([A-Za-z]{2,3}(?:-[A-Za-z0-9]+)*)\s*\/([^/]+)\//g;
  let match;
  while ((match = utteranceRe.exec(String(raw))) !== null) {
    const [, lang, body] = match;
    const spans = [];
    let buffer = "";
    let rest = body;
    const tagRe = /<(t|p|f0|pause):([^>]*)>/;
    let tag;
    while ((tag = tagRe.exec(rest)) !== null) {
      buffer += rest.slice(0, tag.index);
      rest = rest.slice(tag.index + tag[0].length);
      if (tag[1] === "t" || tag[1] === "p") {
        spans.push({ t: tag[2], ipa: buffer });
        buffer = "";
      }
      // <f0:…> と <pause:…> は発音にも原文にも影響しないので捨てる
    }
    // 最後の <t:…> より後ろに残るのは文末記号（↘ ↗）や区切りだけのはず。
    // 音そのものが残っていたら、原文との対応が取れないので失敗扱い。
    const leftover = rest.replace(/[↘↗|‖\s]/g, "");
    if (leftover) return null;
    if (spans.length === 0) return null;
    utterances.push({ lang: lang.toLowerCase(), spans });
  }
  return utterances.length > 0 ? utterances : null;
}

/**
 * YomiScript を拡張機能のセグメント列へ変換する。
 * 全スパンの原文を連結すると元テキストと完全一致すること、
 * 日本語スパンの IPA がすべてかなへ写せることを合格条件にする。
 * 1つでも崩れたら null（呼び出し側が予備経路へ倒す）。
 */
export function segmentsFromYomiScript(originalText, raw) {
  const utterances = parseYomiScript(raw);
  if (!utterances) return null;
  const segments = [];
  for (const utterance of utterances) {
    const isJapanese = utterance.lang === "ja" || utterance.lang.startsWith("ja-");
    for (const span of utterance.spans) {
      if (!span.t) continue;
      let reading;
      if (isJapanese && span.ipa) {
        let kana = ipaToKana(span.ipa.replace(/[|‖]/g, " "));
        if (kana === null) return null;
        // 助詞の「は・へ・を」は音（わ・え・お）ではなく原文の字で表示する。
        // 読み自体は変えず、最後の1文字の表記を原文に合わせるだけ。
        if (span.t.endsWith("は") && kana.endsWith("わ")) {
          kana = kana.slice(0, -1) + "は";
        } else if (span.t.endsWith("へ") && kana.endsWith("え")) {
          kana = kana.slice(0, -1) + "へ";
        } else if (span.t.endsWith("を") && kana.endsWith("お")) {
          kana = kana.slice(0, -1) + "を";
        }
        if (kana && kana !== span.t && KANJI_RE.test(span.t)) {
          reading = kana;
        }
      }
      segments.push(reading ? { t: span.t, r: reading } : { t: span.t });
    }
  }
  if (segments.map((segment) => segment.t).join("") === originalText) {
    return segments;
  }
  // YomiScript の空白は句の区切りなので、字幕側の空白（単語間の空き）は
  // モデルの出力に現れない。空白だけの差なら、原文の空白を残して組み直す。
  return alignSegmentsToOriginal(originalText, segments);
}
