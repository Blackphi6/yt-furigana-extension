/**
 * かな読み → chibi-tts の layer 1（ja-l1-1: {symbols, pitch}）変換と、
 * デモの結果トークンから layer 1 を組み立てる reader。
 *
 * YomiScript の分離そのままに、読みは呼び出し側（このデモの読みエンジン
 * と利用者の修正）が決め、chibi-tts は音にするだけの語り手として使う。
 * chibi-yomi には読ませない（Speaker の reader 差し替え口を使う）。
 *
 * 実測で確認した chibi-yomi の layer 1 の約束事（2026-12-25）:
 * - 記号はモデルの inventory のみ（ky・sh・ch・ts などの合字は1記号）
 * - ジ・ヂ = j、ヅ = z、フ = f、ヲ = o
 * - 「とう」のウは、同じ語の中でオ段の後なら オ（長音の表記）。
 *   語が変われば元のウに戻る（その｜うわさ のウは u のまま）ので、
 *   変換はトークン（語）単位で区切って行う
 * - 母音の無声化（I/U 化）は frontend 側が規則で付けるので、ここでは
 *   常に清音の a i u e o を出す
 * - 句読点: 、と 。 は "_"（ポーズ）、？ は "?"、！ は "!"、空白は <sp>
 * - pitch はモーラ単位: 1 = 低、2 = 高、3 = 下降核。ここではアクセント
 *   情報を持たないので、句の最初のモーラを低く、残りを高くする平板型で
 *   近似する（核の位置は付けない）。境界記号の pitch は 0
 */

const VOWELS = { ア: "a", イ: "i", ウ: "u", エ: "e", オ: "o" };

const ONSETS = {
  カ: "k", キ: "k", ク: "k", ケ: "k", コ: "k",
  ガ: "g", ギ: "g", グ: "g", ゲ: "g", ゴ: "g",
  サ: "s", シ: "sh", ス: "s", セ: "s", ソ: "s",
  ザ: "z", ジ: "j", ズ: "z", ゼ: "z", ゾ: "z",
  タ: "t", チ: "ch", ツ: "ts", テ: "t", ト: "t",
  ダ: "d", ヂ: "j", ヅ: "z", デ: "d", ド: "d",
  ナ: "n", ニ: "n", ヌ: "n", ネ: "n", ノ: "n",
  ハ: "h", ヒ: "h", フ: "f", ヘ: "h", ホ: "h",
  バ: "b", ビ: "b", ブ: "b", ベ: "b", ボ: "b",
  パ: "p", ピ: "p", プ: "p", ペ: "p", ポ: "p",
  マ: "m", ミ: "m", ム: "m", メ: "m", モ: "m",
  ヤ: "y", ユ: "y", ヨ: "y",
  ラ: "r", リ: "r", ル: "r", レ: "r", ロ: "r",
  ワ: "w", ヰ: "", ヱ: "", ヲ: "",
  ヴ: "v"
};

const KANA_VOWEL = {};
for (const [row, vowel] of [
  ["アカガサザタダナハバパマヤラワ", "a"],
  ["イキシジチヂニヒビピミリヰ", "i"],
  ["ウクスズツヅヌフブプムユルヴ", "u"],
  ["エケゲセゼテデネヘベペメレヱ", "e"],
  ["オコゴソゾトドノホボポモヨロヲ", "o"]
]) {
  for (const ch of row) KANA_VOWEL[ch] = vowel;
}

// 小さいャュョが付いた時の合字 onset（シ・チ・ジは元から合字なので不変）
const PALATAL = {
  k: "ky", g: "gy", n: "ny", h: "hy", b: "by", p: "py", m: "my", r: "ry",
  s: "sh", z: "j", t: "ch", d: "j", f: "fy"
};
const SMALL_Y = { ャ: "a", ュ: "u", ョ: "o" };
const SMALL_VOWEL = { ァ: "a", ィ: "i", ゥ: "u", ェ: "e", ォ: "o" };

const BOUNDARY = { "、": "_", "。": "_", "．": "_", "？": "?", "?": "?", "！": "!", "!": "!" };

function toKatakana(s) {
  return String(s || "").replace(/[ぁ-ん]/g, (c) =>
    String.fromCharCode(c.charCodeAt(0) + 0x60)
  );
}

/** かな文字列（1語分）をモーラ列へ: {onset, vowel} | {cl:true} | {n:true} */
function parseMorae(kana) {
  const morae = [];
  let prevVowel = "";
  for (const ch of toKatakana(kana)) {
    if (ch in SMALL_Y) {
      const last = morae[morae.length - 1];
      if (last && last.onset !== undefined) {
        last.onset = PALATAL[last.onset] || last.onset;
        last.vowel = SMALL_Y[ch];
        prevVowel = last.vowel;
      }
      continue;
    }
    if (ch in SMALL_VOWEL) {
      const last = morae[morae.length - 1];
      if (last && last.onset !== undefined && !last.merged) {
        last.vowel = SMALL_VOWEL[ch];
        last.merged = true;
        prevVowel = last.vowel;
      } else {
        morae.push({ onset: "", vowel: SMALL_VOWEL[ch] });
        prevVowel = SMALL_VOWEL[ch];
      }
      continue;
    }
    if (ch === "ッ") {
      morae.push({ cl: true });
      continue;
    }
    if (ch === "ン") {
      morae.push({ n: true });
      prevVowel = "";
      continue;
    }
    if (ch === "ー") {
      if (prevVowel) morae.push({ onset: "", vowel: prevVowel });
      continue;
    }
    if (ch in VOWELS) {
      // 「とう」のウはオ段の後ではオになる（長音の表記。実測で確認）
      const vowel = ch === "ウ" && prevVowel === "o" ? "o" : VOWELS[ch];
      morae.push({ onset: "", vowel });
      prevVowel = vowel;
      continue;
    }
    if (ch in ONSETS) {
      const vowel = KANA_VOWEL[ch];
      morae.push({ onset: ONSETS[ch], vowel });
      prevVowel = vowel;
      continue;
    }
    // 変換できない文字は飛ばす（読みは基本かなのみ）
  }
  return morae;
}

/** モーラ列と境界を layer 1 に組み立てる（句ごとに平板型の pitch） */
class Layer1Builder {
  constructor() {
    this.symbols = ["<bos>"];
    this.pitch = [0];
    this.moraInPhrase = 0;
  }
  mora(m) {
    const p = this.moraInPhrase === 0 ? 1 : 2;
    if (m.cl) {
      this.symbols.push("cl");
      this.pitch.push(p);
    } else if (m.n) {
      this.symbols.push("N");
      this.pitch.push(p);
    } else {
      if (m.onset) {
        this.symbols.push(m.onset);
        this.pitch.push(p);
      }
      this.symbols.push(m.vowel);
      this.pitch.push(p);
    }
    this.moraInPhrase++;
  }
  kana(kana) {
    for (const m of parseMorae(kana)) this.mora(m);
  }
  boundary(sym) {
    this.symbols.push(sym);
    this.pitch.push(0);
    if (sym === "_") this.moraInPhrase = 0;
  }
  space() {
    const last = this.symbols[this.symbols.length - 1];
    if (last !== "<bos>" && last !== "<sp>") {
      this.symbols.push("<sp>");
      this.pitch.push(0);
    }
  }
  /** 句読点・空白まじりの素の文字列（トークンの隙間など） */
  raw(text) {
    let buf = "";
    const flush = () => {
      if (buf) this.kana(buf);
      buf = "";
    };
    for (const ch of String(text || "")) {
      if (ch in BOUNDARY) {
        flush();
        this.boundary(BOUNDARY[ch]);
      } else if (/\s/.test(ch)) {
        flush();
        this.space();
      } else {
        buf += ch;
      }
    }
    flush();
  }
  build() {
    this.symbols.push("<eos>");
    this.pitch.push(0);
    return { symbols: this.symbols, pitch: this.pitch };
  }
}

/** かな＋句読点の文字列を layer 1 にする */
export function kanaToLayer1(text) {
  const b = new Layer1Builder();
  b.raw(text);
  return b.build();
}

/**
 * 結果トークンから layer 1 を組み立てる。トークンの読みは出現ごとに
 * そのまま使う（同じ表記が2通りの読みでも読み分けられる）。
 * span の無いトークンは表記の出現順に対応付ける。
 */
export function tokensToLayer1(text, tokens) {
  const b = new Layer1Builder();
  const src = String(text || "");
  const spans = (tokens || [])
    .filter((t) => t && Array.isArray(t.span))
    .slice()
    .sort((a, z) => a.span[0] - z.span[0]);
  let cursor = 0;
  for (const t of spans) {
    const [s, e] = t.span;
    if (s > cursor) b.raw(src.slice(cursor, s));
    if (t.reading) b.kana(t.reading);
    else b.raw(src.slice(s, e));
    cursor = Math.max(cursor, e);
  }
  if (cursor < src.length) b.raw(src.slice(cursor));
  return b.build();
}

/**
 * chibi-runtime の Speaker に渡す reader。state（{text, tokens}）を
 * 読み上げ直前に差し替えることで、その結果の読みで発話させる。
 * read_layer1 に来る文（speak が分割した断片）は、全体テキスト中の
 * 位置を特定してトークンを切り出し、特定できなければ文自体を
 * かなとして変換する。
 */
export function createDemoReader(state) {
  return {
    read_layer1(sentence) {
      const piece = String(sentence || "");
      try {
        const full = String(state.text || "");
        // frontend は文末の句読点が無い文に「。」を足して渡してくる。
        // そのままだと全体テキスト中で見つからず、漢字が読めない素の
        // 変換に落ちてしまう（「鉄穴流し」が「し」だけになる実例）。
        // 末尾の句読点を落とした形でも探す。
        let at = full.indexOf(piece);
        let matchLen = piece.length;
        if (at < 0) {
          const trimmed = piece.replace(/[。．、！？!?]+$/, "");
          if (trimmed && trimmed !== piece) {
            const tAt = full.indexOf(trimmed);
            if (tAt >= 0) {
              at = tAt;
              matchLen = trimmed.length;
            }
          }
        }
        if (at >= 0 && Array.isArray(state.tokens)) {
          const end = at + matchLen;
          const sliced = state.tokens
            .filter(
              (t) =>
                Array.isArray(t.span) && t.span[1] > at && t.span[0] < end
            )
            .map((t) => ({
              ...t,
              span: [
                Math.max(0, t.span[0] - at),
                Math.min(piece.length, t.span[1] - at)
              ]
            }));
          return JSON.stringify(tokensToLayer1(piece, sliced));
        }
      } catch {
        // 位置が特定できない場合は下の素変換に落とす
      }
      return JSON.stringify(kanaToLayer1(piece));
    }
  };
}
