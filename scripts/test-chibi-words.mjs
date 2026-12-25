import { readingsToWords } from "../site/chibi-tts.js";

const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ひらがな→カタカナ変換と、読みのある語だけが残る
if (!eq(readingsToWords([
  { surface: "春風", reading: "はるかぜ" },
  { surface: "が", reading: "が" },
  { surface: "、", reading: "" },
  { surface: "謎", reading: "abc" },
]), [["春風", "ハルカゼ"], ["が", "ガ"]])) throw new Error("basic conversion failed");

// 同じ表記は最初の読みが優先（出現ごとの読み分けは words の限界）
if (!eq(readingsToWords([
  { surface: "町中", reading: "まちなか" },
  { surface: "町中", reading: "ちょうちゅう" },
]), [["町中", "マチナカ"]])) throw new Error("first occurrence must win");

console.log("chibi words tests passed.");
