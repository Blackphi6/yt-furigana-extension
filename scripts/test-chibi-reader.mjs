import {
  createDemoReader,
  kanaToLayer1,
  tokensToLayer1
} from "../site/chibi-reader.js";

const sym = (layer) => layer.symbols.join(" ");

if (!sym(kanaToLayer1("とうきょう。")).includes("t o o ky o o"))
  throw new Error("long vowel rule failed");
if (!sym(kanaToLayer1("がっこう。")).includes("g a cl k o o"))
  throw new Error("geminate/nasal failed");
if (!sym(kanaToLayer1("ちぢむ、つづく。")).includes("ch i j i m u"))
  throw new Error("ぢ failed");
if (!sym(kanaToLayer1("ちぢむ、つづく。")).includes("ts u z u k u"))
  throw new Error("づ failed");

{
  const text = "その噂。";
  const layer = tokensToLayer1(text, [
    { surface: "その", reading: "その", span: [0, 2] },
    { surface: "噂", reading: "うわさ", span: [2, 3] }
  ]);
  if (!sym(layer).includes("s o n o u w a s a"))
    throw new Error("word-boundary ウ rule failed");
}

{
  const text = "町中と町中。";
  const layer = tokensToLayer1(text, [
    { surface: "町中", reading: "まちなか", span: [0, 2] },
    { surface: "と", reading: "と", span: [2, 3] },
    { surface: "町中", reading: "まちじゅう", span: [3, 5] }
  ]);
  const s = sym(layer);
  if (!s.includes("m a ch i n a k a") || !s.includes("m a ch i j u u"))
    throw new Error("per-occurrence readings failed");
}

{
  const layer = kanaToLayer1("かぜ、はな。");
  if (layer.symbols.length !== layer.pitch.length)
    throw new Error("pitch length mismatch");
  if (layer.symbols[0] !== "<bos>" || layer.symbols.at(-1) !== "<eos>")
    throw new Error("bos/eos missing");
}

{
  // frontend が文末に「。」を足して渡す場合でも、トークンの読みで
  // 発話できること（「鉄穴流し」が「し」だけになった実例の回帰防止）
  const state = {
    text: "鉄穴流し",
    tokens: [
      { surface: "鉄穴流し", reading: "かんなながし", span: [0, 4] }
    ]
  };
  const reader = createDemoReader(state);
  const layer = JSON.parse(reader.read_layer1("鉄穴流し。"));
  if (!layer.symbols.join(" ").includes("k a N n a n a g a sh i"))
    throw new Error("appended-period sentence lookup failed");
}

// 以下は frontend の変換（空白潰し・NFKC・「。」追加）を経た断片が
// 来る前提のケース。断片は発話順に届き、発話の頭で beginSpeak() を
// 呼ぶ。位置特定が外れると漢字の読みが黙って欠ける（実例あり）。
{
  // 全角スペース（断片では半角スペース1つに潰れている）
  const state = {
    text: "その頃にはきっと　春風が吹くだろう",
    tokens: [{ surface: "春風", reading: "はるかぜ", span: [8, 10] }]
  };
  const reader = createDemoReader(state);
  reader.beginSpeak();
  const layer = JSON.parse(
    reader.read_layer1("その頃にはきっと 春風が吹くだろう。")
  );
  if (!layer.symbols.join(" ").includes("h a r u k a z e"))
    throw new Error("fullwidth-space lookup failed");
}

{
  // 全角数字（断片では NFKC で半角になっている）
  const state = {
    text: "３人が来る",
    tokens: [{ surface: "３人", reading: "さんにん", span: [0, 2] }]
  };
  const reader = createDemoReader(state);
  reader.beginSpeak();
  const layer = JSON.parse(reader.read_layer1("3人が来る。"));
  if (!layer.symbols.join(" ").includes("s a N n i N"))
    throw new Error("fullwidth-digit lookup failed");
}

{
  // 半角カナ（断片では NFKC で全角になっている）
  const state = {
    text: "ｶﾝﾅ流し",
    tokens: [
      { surface: "ｶﾝﾅ流し", reading: "かんなながし", span: [0, 5] }
    ]
  };
  const reader = createDemoReader(state);
  reader.beginSpeak();
  const layer = JSON.parse(reader.read_layer1("カンナ流し。"));
  if (!layer.symbols.join(" ").includes("k a N n a n a g a sh i"))
    throw new Error("halfwidth-kana lookup failed");
}

{
  // 同じ文の繰り返しは、出現ごとに読み分けられること
  const state = {
    text: "町中へ行く。町中へ行く。",
    tokens: [
      { surface: "町中", reading: "まちなか", span: [0, 2] },
      { surface: "町中", reading: "まちじゅう", span: [6, 8] }
    ]
  };
  const reader = createDemoReader(state);
  reader.beginSpeak();
  const first = JSON.parse(reader.read_layer1("町中へ行く。"));
  const second = JSON.parse(reader.read_layer1("町中へ行く。"));
  if (!first.symbols.join(" ").includes("m a ch i n a k a"))
    throw new Error("repeated sentence: first reading failed");
  if (!second.symbols.join(" ").includes("m a ch i j u u"))
    throw new Error("repeated sentence: second reading failed");
}

{
  // 展開する互換文字（㈱ → (株)）でもトークンの読みが付くこと
  const state = {
    text: "㈱テストが来る",
    tokens: [
      { surface: "㈱テスト", reading: "かぶしきがいしゃてすと", span: [0, 4] }
    ]
  };
  const reader = createDemoReader(state);
  reader.beginSpeak();
  const layer = JSON.parse(reader.read_layer1("(株)テストが来る。"));
  if (!layer.symbols.join(" ").includes("k a b u sh i k i g a i sh a"))
    throw new Error("expanding-char lookup failed");
}

console.log("chibi reader tests passed.");
