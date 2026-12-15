import assert from "node:assert/strict";
import {
  buildReadingApiRequest,
  normalizeReadingApiUrl,
  parseReadingApiResponse,
  readingApiOriginPattern,
  readingApiSpansToHtml,
  readingApiTokensToHtml,
  validateReadingApiTokens,
  userDictToApiEntries,
  postReadingApiWithRetry
} from "furigana-ruby-engine/lib/reading-api.js";

assert.equal(normalizeReadingApiUrl(""), "");
assert.equal(
  normalizeReadingApiUrl("https://readings.example.com"),
  "https://readings.example.com/v1/readings"
);
assert.equal(
  normalizeReadingApiUrl("https://readings.example.com/"),
  "https://readings.example.com/v1/readings"
);
assert.equal(
  normalizeReadingApiUrl("https://readings.example.com/v1/readings"),
  "https://readings.example.com/v1/readings"
);
assert.equal(
  normalizeReadingApiUrl("http://127.0.0.1:8080/v1/readings/"),
  "http://127.0.0.1:8080/v1/readings"
);

assert.deepEqual(userDictToApiEntries({ 葛飾: "かつしか", 忙しい: "せわしい" }), [
  { surface: "葛飾", reading: "かつしか" },
  { surface: "忙しい", reading: "せわしい" }
]);

const request = buildReadingApiRequest("辛いラーメン", { 辛い: "からい" });
assert.equal(request.text, "辛いラーメン");
assert.equal(request.return_candidates, true);
assert.deepEqual(request.user_dict, [{ surface: "辛い", reading: "からい" }]);

const fullTokens = [
  { surface: "辛い", reading: "からい", confidence: 0.99, source: "reranker" },
  { surface: "ラーメン", reading: "らーめん", confidence: 1, source: "dict" }
];
assert.equal(validateReadingApiTokens("辛いラーメン", fullTokens), true);
assert.equal(validateReadingApiTokens("甘いラーメン", fullTokens), false);

const html = readingApiTokensToHtml(fullTokens);
assert.match(html, /yt-furigana-word/);
assert.match(html, /data-surface="辛い"/);
assert.match(html, /data-reading="からい"/);
assert.match(html, /<ruby>辛<rt>から<\/rt><\/ruby>い/);
assert.match(html, /ラーメン/);

// Span-only partial tokens (not full coverage)
const original = "葛飾で辛いラーメンを食べた。";
const spanTokens = [
  {
    surface: "葛飾",
    span: [0, 2],
    reading: "かつしか",
    source: "user_dict"
  },
  {
    surface: "辛い",
    span: [3, 5],
    reading: "からい",
    source: "reranker"
  },
  {
    surface: "食べ",
    span: [10, 12],
    reading: "たべ",
    source: "base_engine"
  }
];
assert.equal(validateReadingApiTokens(original, spanTokens), true);

const spanHtml = readingApiSpansToHtml(original, spanTokens);
assert.match(spanHtml, /data-surface="葛飾"/);
assert.match(spanHtml, /data-reading="かつしか"/);
assert.match(spanHtml, /で/);
assert.match(spanHtml, /ラーメンを/);
assert.match(spanHtml, /た。$/);

const parsed = parseReadingApiResponse({ tokens: spanTokens }, original);
assert.equal(parsed, spanHtml);

assert.equal(
  readingApiOriginPattern("https://readings.example.com/v1/readings"),
  "https://readings.example.com/*"
);
assert.equal(readingApiOriginPattern(""), null);

// 5xx のときだけ 1 回だけ再試行する（2026-12-15、単発 500 の実例を受けて）
{
  const fakeResponse = (status, payload) => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => (typeof payload === "string" ? payload : ""),
    json: async () => payload
  });
  const scriptedFetch = (responses) => {
    let calls = 0;
    return {
      fetchImpl: async () => responses[Math.min(calls++, responses.length - 1)],
      calls: () => calls
    };
  };
  const opts = (fetchImpl) => ({
    headers: {},
    body: "{}",
    timeoutMs: 5000,
    retryDelayMs: 0,
    fetchImpl
  });

  // 500 → 200: 再試行して成功する
  const flaky = scriptedFetch([
    fakeResponse(500, "Internal Server Error"),
    fakeResponse(200, { tokens: [] })
  ]);
  const payload = await postReadingApiWithRetry("https://example.invalid/v1/readings", opts(flaky.fetchImpl));
  assert.deepEqual(payload, { tokens: [] });
  assert.equal(flaky.calls(), 2);

  // 500 → 500: 2 回で打ち切り、status 付きで投げる
  const down = scriptedFetch([
    fakeResponse(500, "Internal Server Error"),
    fakeResponse(500, "Internal Server Error")
  ]);
  await assert.rejects(
    postReadingApiWithRetry("https://example.invalid/v1/readings", opts(down.fetchImpl)),
    (error) => error.status === 500 && /Reading API error \(500\)/.test(error.message)
  );
  assert.equal(down.calls(), 2);

  // 400: 再試行しない
  const bad = scriptedFetch([fakeResponse(400, "Bad Request")]);
  await assert.rejects(
    postReadingApiWithRetry("https://example.invalid/v1/readings", opts(bad.fetchImpl)),
    (error) => error.status === 400
  );
  assert.equal(bad.calls(), 1);

  // 通信エラー: 再試行しない
  let netCalls = 0;
  await assert.rejects(
    postReadingApiWithRetry("https://example.invalid/v1/readings", opts(async () => {
      netCalls++;
      throw new TypeError("fetch failed");
    })),
    TypeError
  );
  assert.equal(netCalls, 1);
}

console.log("Reading API tests passed.");
