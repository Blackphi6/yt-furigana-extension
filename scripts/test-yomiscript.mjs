import assert from "node:assert/strict";
import {
  ipaToKana,
  parseYomiScript,
  segmentsFromYomiScript
} from "../src/yomiscript.js";

// --- ipaToKana: 仕様 §4 の変換規則 ---
assert.equal(ipaToKana("tsɯitatɕi"), "ついたち");
assert.equal(ipaToKana("mikka"), "みっか"); // 促音は子音の重なり
assert.equal(ipaToKana("kitte"), "きって");
assert.equal(ipaToKana("mattɕi"), "まっち"); // tɕ の前は t を重ねる
assert.equal(ipaToKana("toːkʲoː"), "とうきょう"); // 長音 ː は前の母音を重ねる
assert.equal(ipaToKana("seɴseː"), "せんせい"); // eː → えい
assert.equal(ipaToKana("teŋki"), "てんき"); // ŋ → ん
assert.equal(ipaToKana("sampo"), "さんぽ"); // パ行の前の m → ん
assert.equal(ipaToKana("hoɴja"), "ほんや"); // ɴ → ん
assert.equal(ipaToKana("koɲɲitɕiwa"), "こんにちわ"); // ɲɲ → ん+に（音の写しなので「は」は「わ」になる）
assert.equal(ipaToKana("desɯ̥"), "です"); // 無声化記号は落とす
assert.equal(ipaToKana("aʔ"), "あっ"); // 文末の ʔ → っ
assert.equal(ipaToKana("kʲoꜜːwa"), "きょうわ"); // アクセント記号は落とす（音の写し。助詞の表記寄せはセグメント側）
assert.equal(ipaToKana("ɸɯɾɯ"), "ふる");
assert.equal(ipaToKana("dʑiɕo"), "じしょ");
assert.equal(ipaToKana("θa"), null); // 日本語にない音は失敗
assert.equal(ipaToKana(""), "");

// --- parseYomiScript ---
const parsed = parseYomiScript(
  "ja /tsɯitatɕi<t:一日> kaɾa<t:から> mikka<t:三日> made<t:まで> jasɯmi<t:休み> desɯ<t:です。> ↘/"
);
assert.equal(parsed.length, 1);
assert.equal(parsed[0].lang, "ja");
assert.deepEqual(
  parsed[0].spans.map((span) => span.t),
  ["一日", "から", "三日", "まで", "休み", "です。"]
);
assert.equal(parseYomiScript("ただの文章"), null);
// <t:…> に対応しない音が残ったら失敗
assert.equal(parseYomiScript("ja /kaɾa/"), null);

// --- segmentsFromYomiScript ---
// 仕様の例文そのまま
assert.deepEqual(
  segmentsFromYomiScript(
    "一日から三日まで休みです。",
    "ja /tsɯitatɕi<t:一日> kaɾa<t:から> mikka<t:三日> made<t:まで> jasɯmi<t:休み> desɯ<t:です。> ↘/"
  ),
  [
    { t: "一日", r: "ついたち" },
    { t: "から" },
    { t: "三日", r: "みっか" },
    { t: "まで" },
    { t: "休み", r: "やすみ" },
    { t: "です。" }
  ]
);

// 読まない文字は発音なしのスパン
assert.deepEqual(
  segmentsFromYomiScript(
    "雨です、今日は。",
    "ja /ame<t:雨> desɯ<t:です> <t:、> kʲoːwa<t:今日は> <t:。> ↘/"
  ),
  [
    { t: "雨", r: "あめ" },
    { t: "です" },
    { t: "、" },
    { t: "今日は", r: "きょうは" },
    { t: "。" }
  ]
);

// 原文と一致しなければ null（呼び出し側が予備経路へ倒す）
assert.equal(
  segmentsFromYomiScript(
    "一日です。",
    "ja /tsɯitatɕi<t:一日> desɯ<t:です> ↘/"
  ),
  null
);

// 字幕側の空白（単語間の空き）は YomiScript の区切りと重なるため出力に
// 現れない。空白だけの差なら、原文の空白を残して組み直して採用する
// （2026-12-15、空白入り字幕行が常に予備経路へ落ちていた実例を受けて）
assert.deepEqual(
  segmentsFromYomiScript(
    "一日から 三日まで休みです。",
    "ja /tsɯitatɕi<t:一日> kaɾa<t:から> mikka<t:三日> made<t:まで> jasɯmi<t:休み> desɯ<t:です。> ↘/"
  ),
  [
    { t: "一日", r: "ついたち" },
    { t: "から" },
    { t: " " },
    { t: "三日", r: "みっか" },
    { t: "まで" },
    { t: "休み", r: "やすみ" },
    { t: "です。" }
  ]
);

// 空白以外の差があれば、空白があっても null のまま
assert.equal(
  segmentsFromYomiScript(
    "一日 です。",
    "ja /tsɯitatɕi<t:一日> desɯ<t:です> ↘/"
  ),
  null
);

// 日本語以外の区間は読みを付けず原文だけ通す
assert.deepEqual(
  segmentsFromYomiScript(
    "Hello世界",
    "en-US /hɛloʊ<t:Hello> ↘/ ja /sekai<t:世界> ↘/"
  ),
  [{ t: "Hello" }, { t: "世界", r: "せかい" }]
);

console.log("test-yomiscript: OK");
