import assert from "node:assert/strict";
import { kanaToIpa, tokensToYomiScript } from "../site/kana-to-yomiscript.js";

// かな→IPA の期待値（@yomiscript/kokoro の plan が受ける canonical な形）
const cases = [
  ["あいうえお", "aiɯeo"],
  ["かきくけこ", "kakikɯkeko"],
  ["さしすせそ", "saɕisɯseso"],
  ["たちつてと", "tatɕitsɯteto"],
  ["なにぬねの", "naɲinɯneno"],
  ["はひふへほ", "haçiɸɯheho"],
  ["まみむめも", "mamimɯmemo"],
  ["やゆよ", "jajɯjo"],
  ["らりるれろ", "ɾaɾiɾɯɾeɾo"],
  ["わを", "wawo"],
  ["がぎぐげご", "gagigɯgego"],
  ["ざじずぜぞ", "zadʑizɯzezo"],
  ["だぢづでど", "dadʑidzɯdedo"],
  ["ばびぶべぼ", "babibɯbebo"],
  ["ぱぴぷぺぽ", "papipɯpepo"],
  ["きゃきゅきょ", "kʲakʲɯkʲo"],
  ["しゃしゅしょ", "ɕaɕɯɕo"],
  ["ちゃちゅちょ", "tɕatɕɯtɕo"],
  ["にゃにゅにょ", "ɲaɲɯɲo"],
  ["ひゃひゅひょ", "çaçɯço"],
  ["みゃみゅみょ", "mʲamʲɯmʲo"],
  ["りゃりゅりょ", "ɾʲaɾʲɯɾʲo"],
  ["ぎゃぎゅぎょ", "gʲagʲɯgʲo"],
  ["じゃじゅじょ", "dʑadʑɯdʑo"],
  ["びゃびゅびょ", "bʲabʲɯbʲo"],
  ["ぴゃぴゅぴょ", "pʲapʲɯpʲo"],
  ["きっと", "kitto"],
  ["がっこう", "gakkoɯ"],
  ["しんぶん", "ɕiɴbɯɴ"],
  ["しゅんぷう", "ɕɯɴpɯɯ"],
  ["ずっと", "zɯtto"],
  ["でんしゃ", "deɴɕa"],
  ["りょこう", "ɾʲokoɯ"],
  ["とうきょう", "toɯkʲoɯ"],
  ["おおきい", "ookii"],
  ["ふぁいる", "ɸaiɾɯ"],
  ["けーき", "keːki"],
  ["カタカナ", "katakana"]
];
for (const [kana, ipa] of cases) {
  assert.equal(kanaToIpa(kana), ipa, `${kana} -> ${kanaToIpa(kana)} (expected ${ipa})`);
}
assert.equal(kanaToIpa("を"), "wo");
assert.equal(kanaToIpa("ん"), "ɴ");

// tokens → YomiScript
const ys = tokensToYomiScript("春風が吹く。", [
  { surface: "春風", span: [0, 2], reading: "はるかぜ" },
  { surface: "が", span: [2, 3] },
  { surface: "吹く", span: [3, 5], reading: "ふく" }
]);
assert.equal(
  ys,
  "ja /haɾɯkaze<t:春風> ga<t:が> ɸɯkɯ<t:吹く> <t:。> ↘/"
);

// 助詞のは は音（わ）で写す
const ys2 = tokensToYomiScript("今日は晴れ。", [
  { surface: "今日は", span: [0, 3], reading: "きょうは" },
  { surface: "晴れ", span: [3, 5], reading: "はれ" }
]);
assert.equal(
  ys2,
  "ja /kʲoɯwa<t:今日は> haɾe<t:晴れ> <t:。> ↘/"
);

// 2文は分かれる
const ys3 = tokensToYomiScript("行く。来る。", [
  { surface: "行く", span: [0, 2], reading: "いく" },
  { surface: "来る", span: [3, 5], reading: "くる" }
]);
assert.equal(
  ys3,
  "ja /ikɯ<t:行く> <t:。> ↘/ ja /kɯɾɯ<t:来る> <t:。> ↘/"
);

console.log("kana-to-yomiscript tests passed.");
