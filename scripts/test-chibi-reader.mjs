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

console.log("chibi reader tests passed.");
