import { collectQuizItems, uniqueCandidates } from "./demo-quiz.js?v=20260723g";
import { stripAnnotationMarkers } from "./annotation-markers.js?v=20260723g";
import {
  buildRuby,
  isNumberReadingTipSurface,
  isRegisterableSurface,
} from "./build-ruby.js?v=20260824a";
import {
  overlayNumberTokens,
  rebuildFullReading,
} from "./number-overlay.js?v=20260830a";
import {
  applyOccurrenceOverrides,
  expandOverrideSpan,
  fillUncoveredTokenGaps,
  shouldPinGlobally,
  spanFromTokenRange,
  upsertOccurrenceOverride,
} from "./demo-occurrence-overrides.js?v=20260810a";
import {
  applyKanjiReadings,
  getKanjiReadingCount,
  installKanjiReadings,
} from "./demo-kanji-readings.js?v=20260810a";
import {
  DEMO_MANUAL_PHRASES,
  applyDemoContextReadings,
} from "./context-reading-overlay.js?v=20260824d";
import {
  speakYomiScript,
  stopKokoro,
  isKokoroSpeaking,
  preloadKokoro,
} from "./kokoro-tts.js?v=20261225e";
import {
  speakWithChibi,
  stopChibi,
  isChibiSpeaking,
  preloadChibi,
  readingsToWords,
} from "./chibi-tts.js?v=20261225e";
import { tokensToYomiScript } from "./kana-to-yomiscript.js?v=20261225c";

const DEFAULT_API =
  (window.YT_FURIGANA_SITE && window.YT_FURIGANA_SITE.readingApiUrl) ||
  "http://127.0.0.1:8765";
const FALLBACK_API =
  (window.YT_FURIGANA_SITE && window.YT_FURIGANA_SITE.readingApiFallbackUrl) ||
  "https://yt-furigana-readings.onrender.com";
const LOCAL_FALLBACK = "http://127.0.0.1:8765";

const $ = (sel) => document.querySelector(sel);

const statusEl = $("#engine-status");
const inputEl = $("#input-text");
const apiEl = $("#api-url");
const errorEl = $("#error");
const resultBlock = $("#result-block");
const rubyOut = $("#ruby-out");
const fullReading = $("#full-reading");
const speakBtn = $("#speak-btn");
const speakStatus = $("#speak-status");
const copyKanaBtn = $("#copy-kana-btn");
const staleNote = $("#stale-note");
const errorRetryBtn = $("#error-retry");
const ttsEngineEl = $("#tts-engine");
let ttsEngine = "chibi";
try {
  if (localStorage.getItem("ytf_tts_engine") === "kokoro") ttsEngine = "kokoro";
} catch {
  // localStorage が使えない環境では既定の chibi のまま
}
if (ttsEngineEl) ttsEngineEl.value = ttsEngine;
const resultBody = $("#result-body");
const pinsEl = $("#reading-pins");
const quizEl = $("#demo-quiz");
const quizListEl = $("#demo-quiz-list");
const progressEl = $("#analyze-progress");
const progressFillEl = $("#analyze-progress-fill");
const progressLabelEl = $("#analyze-progress-label");

/** @type {{ text: string, tokens: any[] } | null} */
let lastResult = null;
let analyzedPins = "";
const PICKER_ID = "demo-reading-picker";
const PINS_STORAGE_KEY = "ytf_reading_pins";
const OCCURRENCE_STORAGE_KEY = "ytf_reading_occurrence_overrides";

/** @type {Record<string, { start: number, end: number, surface: string, reading: string }[]>} */
let occurrenceByText = {};
let personalNamePhrases = {};
let personalNamesPromise = null;
let placeNamePhrases = {};
let placeNamesPromise = null;
let stationPhrases = {};
let stationPromise = null;
let corporateNamePhrases = {};
let corporatePromise = null;
let wikidataKanaPhrases = {};
let wikidataPromise = null;
let sudachiFullPhrases = {};
let sudachiFullPromise = null;
let joyoJukujiPhrases = {};
let joyoPromise = null;
let jaFuriganaPhrases = {};
let jaFuriganaPromise = null;
let unidicPhrases = {};
let unidicPromise = null;
let kanjiReadingsPromise = null;

async function ensureKanjiReadings() {
  if (getKanjiReadingCount()) return getKanjiReadingCount();
  if (kanjiReadingsPromise) return kanjiReadingsPromise;
  kanjiReadingsPromise = (async () => {
    try {
      const res = await fetch("./kanji-readings.json", { cache: "force-cache" });
      if (!res.ok) {
        const fallback = await fetch(
          "https://raw.githubusercontent.com/Blackphi6/yt-furigana-extension/main/data/generated/kanji-readings.json"
        );
        if (!fallback.ok) return 0;
        const data = await fallback.json();
        if (data && typeof data === "object") installKanjiReadings(data);
        return getKanjiReadingCount();
      }
      const data = await res.json();
      if (data && typeof data === "object") installKanjiReadings(data);
    } catch {
      /* ignore */
    }
    return getKanjiReadingCount();
  })();
  return kanjiReadingsPromise;
}

async function ensurePersonalNamePhrases() {
  if (Object.keys(personalNamePhrases).length) return personalNamePhrases;
  if (personalNamesPromise) return personalNamesPromise;
  personalNamesPromise = (async () => {
    try {
      const res = await fetch("./personal-name-phrases.json", {
        cache: "force-cache"
      });
      if (!res.ok) {
        const fallback = await fetch(
          "https://raw.githubusercontent.com/Blackphi6/yt-furigana-extension/main/data/generated/personal-name-phrases.json"
        );
        if (!fallback.ok) return personalNamePhrases;
        const data = await fallback.json();
        if (data && typeof data === "object") personalNamePhrases = data;
        return personalNamePhrases;
      }
      const data = await res.json();
      if (data && typeof data === "object") {
        personalNamePhrases = data;
      }
    } catch {
      /* ignore */
    }
    return personalNamePhrases;
  })();
  return personalNamesPromise;
}

async function ensurePlaceNamePhrases() {
  if (Object.keys(placeNamePhrases).length) return placeNamePhrases;
  if (placeNamesPromise) return placeNamesPromise;
  placeNamesPromise = (async () => {
    try {
      const res = await fetch("./place-name-phrases.json", {
        cache: "force-cache"
      });
      if (!res.ok) {
        const fallback = await fetch(
          "https://raw.githubusercontent.com/Blackphi6/yt-furigana-extension/main/data/generated/place-name-phrases-site.json"
        );
        if (!fallback.ok) return placeNamePhrases;
        const data = await fallback.json();
        if (data && typeof data === "object") placeNamePhrases = data;
        return placeNamePhrases;
      }
      const data = await res.json();
      if (data && typeof data === "object") {
        placeNamePhrases = data;
      }
    } catch {
      /* ignore */
    }
    return placeNamePhrases;
  })();
  return placeNamesPromise;
}

async function ensureStationPhrases() {
  if (Object.keys(stationPhrases).length) return stationPhrases;
  if (stationPromise) return stationPromise;
  stationPromise = (async () => {
    try {
      const res = await fetch("./station-phrases.json", {
        cache: "force-cache"
      });
      if (!res.ok) {
        const fallback = await fetch(
          "https://raw.githubusercontent.com/Blackphi6/yt-furigana-extension/main/data/generated/station-phrases-site.json"
        );
        if (!fallback.ok) return stationPhrases;
        const data = await fallback.json();
        if (data && typeof data === "object") stationPhrases = data;
        return stationPhrases;
      }
      const data = await res.json();
      if (data && typeof data === "object") {
        stationPhrases = data;
      }
    } catch {
      /* ignore */
    }
    return stationPhrases;
  })();
  return stationPromise;
}

async function ensureCorporateNamePhrases() {
  if (Object.keys(corporateNamePhrases).length) return corporateNamePhrases;
  if (corporatePromise) return corporatePromise;
  corporatePromise = (async () => {
    try {
      const res = await fetch("./corporate-name-phrases.json", {
        cache: "force-cache"
      });
      if (!res.ok) {
        const fallback = await fetch(
          "https://raw.githubusercontent.com/Blackphi6/yt-furigana-extension/main/data/generated/corporate-name-phrases-site.json"
        );
        if (!fallback.ok) return corporateNamePhrases;
        const data = await fallback.json();
        if (data && typeof data === "object") corporateNamePhrases = data;
        return corporateNamePhrases;
      }
      const data = await res.json();
      if (data && typeof data === "object") corporateNamePhrases = data;
    } catch {
      /* ignore */
    }
    return corporateNamePhrases;
  })();
  return corporatePromise;
}

async function ensureWikidataKanaPhrases() {
  if (Object.keys(wikidataKanaPhrases).length) return wikidataKanaPhrases;
  if (wikidataPromise) return wikidataPromise;
  wikidataPromise = (async () => {
    try {
      const res = await fetch("./wikidata-kana-phrases.json", {
        cache: "force-cache"
      });
      if (!res.ok) {
        const fallback = await fetch(
          "https://raw.githubusercontent.com/Blackphi6/yt-furigana-extension/main/data/generated/wikidata-kana-phrases-site.json"
        );
        if (!fallback.ok) return wikidataKanaPhrases;
        const data = await fallback.json();
        if (data && typeof data === "object") wikidataKanaPhrases = data;
        return wikidataKanaPhrases;
      }
      const data = await res.json();
      if (data && typeof data === "object") wikidataKanaPhrases = data;
    } catch {
      /* ignore */
    }
    return wikidataKanaPhrases;
  })();
  return wikidataPromise;
}

async function ensureSudachiFullPhrases() {
  if (Object.keys(sudachiFullPhrases).length) return sudachiFullPhrases;
  if (sudachiFullPromise) return sudachiFullPromise;
  sudachiFullPromise = (async () => {
    try {
      const res = await fetch("./sudachi-full-phrases.json", {
        cache: "force-cache"
      });
      if (!res.ok) {
        const fallback = await fetch(
          "https://raw.githubusercontent.com/Blackphi6/yt-furigana-extension/main/data/generated/sudachi-full-phrases-site.json"
        );
        if (!fallback.ok) return sudachiFullPhrases;
        const data = await fallback.json();
        if (data && typeof data === "object") sudachiFullPhrases = data;
        return sudachiFullPhrases;
      }
      const data = await res.json();
      if (data && typeof data === "object") sudachiFullPhrases = data;
    } catch {
      /* ignore */
    }
    return sudachiFullPhrases;
  })();
  return sudachiFullPromise;
}

async function ensureJoyoJukujiPhrases() {
  if (Object.keys(joyoJukujiPhrases).length) return joyoJukujiPhrases;
  if (joyoPromise) return joyoPromise;
  joyoPromise = (async () => {
    try {
      const res = await fetch("./joyo-jukuji-phrases.json", {
        cache: "force-cache"
      });
      if (!res.ok) {
        const fallback = await fetch(
          "https://raw.githubusercontent.com/Blackphi6/yt-furigana-extension/main/data/generated/joyo-jukuji-phrases-site.json"
        );
        if (!fallback.ok) return joyoJukujiPhrases;
        const data = await fallback.json();
        if (data && typeof data === "object") joyoJukujiPhrases = data;
        return joyoJukujiPhrases;
      }
      const data = await res.json();
      if (data && typeof data === "object") joyoJukujiPhrases = data;
    } catch {
      /* ignore */
    }
    return joyoJukujiPhrases;
  })();
  return joyoPromise;
}

async function ensureJaFuriganaPhrases() {
  if (Object.keys(jaFuriganaPhrases).length) return jaFuriganaPhrases;
  if (jaFuriganaPromise) return jaFuriganaPromise;
  jaFuriganaPromise = (async () => {
    try {
      const res = await fetch("./ja-furigana-phrases.json", {
        cache: "force-cache"
      });
      if (!res.ok) {
        const fallback = await fetch(
          "https://raw.githubusercontent.com/Blackphi6/yt-furigana-extension/main/data/generated/ja-furigana-phrases-site.json"
        );
        if (!fallback.ok) return jaFuriganaPhrases;
        const data = await fallback.json();
        if (data && typeof data === "object") jaFuriganaPhrases = data;
        return jaFuriganaPhrases;
      }
      const data = await res.json();
      if (data && typeof data === "object") jaFuriganaPhrases = data;
    } catch {
      /* ignore */
    }
    return jaFuriganaPhrases;
  })();
  return jaFuriganaPromise;
}

async function ensureUnidicPhrases() {
  if (Object.keys(unidicPhrases).length) return unidicPhrases;
  if (unidicPromise) return unidicPromise;
  unidicPromise = (async () => {
    try {
      const res = await fetch("./unidic-phrases.json", {
        cache: "force-cache"
      });
      if (!res.ok) {
        const fallback = await fetch(
          "https://raw.githubusercontent.com/Blackphi6/yt-furigana-extension/main/data/generated/unidic-phrases-site.json"
        );
        if (!fallback.ok) return unidicPhrases;
        const data = await fallback.json();
        if (data && typeof data === "object") unidicPhrases = data;
        return unidicPhrases;
      }
      const data = await res.json();
      if (data && typeof data === "object") {
        unidicPhrases = data;
      }
    } catch {
      /* ignore */
    }
    return unidicPhrases;
  })();
  return unidicPromise;
}

/**
 * 「中明かされた」空白無しで 中明=なかあ になった塊を割る（src/reading-guards.js と同期）。
 * @param {any[]} tokens
 */
function splitFalseNakaAkaTokens(tokens) {
  if (!Array.isArray(tokens) || tokens.length === 0) return tokens || [];
  const out = [];
  for (const token of tokens) {
    const surface = String(token?.surface || "");
    const reading = String(token?.reading || "")
      .normalize("NFKC")
      .replace(/[\u30a1-\u30f6]/g, (ch) =>
        String.fromCharCode(ch.charCodeAt(0) - 0x60)
      )
      .trim();
    if (
      surface.length >= 2 &&
      surface.startsWith("中明") &&
      (reading === "なかあ" || reading.startsWith("なかあ"))
    ) {
      const span = Array.isArray(token.span) ? token.span : null;
      const start =
        span && Number.isFinite(span[0]) ? Number(span[0]) : null;
      out.push({
        ...token,
        surface: "中",
        reading: "なか",
        span: start != null ? [start, start + 1] : token.span,
        source: token.source || "naka_aka_split"
      });
      out.push({
        ...token,
        surface: "明",
        reading: "あ",
        span: start != null ? [start + 1, start + 2] : token.span,
        source: token.source || "naka_aka_split"
      });
      const restSurf = surface.slice(2);
      if (restSurf) {
        out.push({
          ...token,
          surface: restSurf,
          reading: reading.slice("なかあ".length),
          span:
            start != null && span && Number.isFinite(span[1])
              ? [start + 2, Number(span[1])]
              : token.span
        });
      }
      continue;
    }
    out.push(token);
  }
  return out;
}

/**
 * フレーズ最長一致を API トークンに重ねる。
 * @param {string} text
 * @param {any[]} tokens
 * @param {Record<string, string>} phrases
 * @param {string} source
 * @param {number} [maxLen]
 */
function overlayPhraseTokens(text, tokens, phrases, source, maxLen = 16) {
  if (!text || !phrases || !Object.keys(phrases).length) return tokens || [];
  const hits = [];
  let i = 0;
  while (i < text.length) {
    let best = null;
    for (let len = 2; len <= Math.min(maxLen, text.length - i); len += 1) {
      const surface = text.slice(i, i + len);
      if (phrases[surface]) best = { surface, reading: phrases[surface], start: i, end: i + len };
    }
    if (best) {
      hits.push(best);
      i = best.end;
    } else {
      i += 1;
    }
  }
  if (!hits.length) return tokens || [];

  // API/既存トークンがより長い漢字まとまりを持っているとき、短いフレーズで食い荒らさない
  // 例: 一段落（いちだんらく）← UniDic「一段」（いちだん）
  const safeHits = hits.filter((h) => {
    const coveredByLonger = (tokens || []).some((t) => {
      const [a, b] = t.span || [0, 0];
      const surface = String(t.surface || "");
      const reading = String(t.reading || "");
      if (!reading || surface.length <= h.surface.length) return false;
      return a <= h.start && b >= h.end;
    });
    return !coveredByLonger;
  });
  if (!safeHits.length) return tokens || [];

  const kept = (tokens || []).filter((t) => {
    const [a, b] = t.span || [0, 0];
    return !safeHits.some((h) => a < h.end && b > h.start);
  });
  for (const h of safeHits) {
    kept.push({
      surface: h.surface,
      span: [h.start, h.end],
      reading: h.reading,
      confidence: 1,
      source,
      candidates: [h.reading]
    });
  }
  return kept.sort((a, b) => a.span[0] - b.span[0]);
}

/**
 * API トークンに人名最長一致を重ねる（サーバ未デプロイ時の保険）。
 * @param {string} text
 * @param {any[]} tokens
 */
function overlayPersonalNameTokens(text, tokens) {
  return overlayPhraseTokens(text, tokens, personalNamePhrases, "personal_name", 8);
}

/**
 * 地名フレーズ（Pages 用サブセット）。人名より先に当て、同表層は後段の人名が勝つ。
 * @param {string} text
 * @param {any[]} tokens
 */
function overlayPlaceNameTokens(text, tokens) {
  return overlayPhraseTokens(text, tokens, placeNamePhrases, "place_name", 20);
}

function overlayStationTokens(text, tokens) {
  return overlayPhraseTokens(text, tokens, stationPhrases, "station", 16);
}

function overlayCorporateNameTokens(text, tokens) {
  return overlayPhraseTokens(text, tokens, corporateNamePhrases, "corporate", 24);
}

function overlayWikidataKanaTokens(text, tokens) {
  return overlayPhraseTokens(text, tokens, wikidataKanaPhrases, "wikidata", 16);
}

function overlaySudachiFullTokens(text, tokens) {
  return overlayPhraseTokens(text, tokens, sudachiFullPhrases, "sudachi_full", 16);
}

function overlayJoyoJukujiTokens(text, tokens) {
  return overlayPhraseTokens(text, tokens, joyoJukujiPhrases, "joyo_jukuji", 12);
}

function overlayJaFuriganaTokens(text, tokens) {
  return overlayPhraseTokens(text, tokens, jaFuriganaPhrases, "ja_furigana", 16);
}

function overlayUnidicTokens(text, tokens) {
  return overlayPhraseTokens(text, tokens, unidicPhrases, "unidic", 8);
}

function loadPinsFromStorage() {
  if (!pinsEl) return;
  try {
    const saved = localStorage.getItem(PINS_STORAGE_KEY);
    if (saved != null && !String(pinsEl.value || "").trim()) {
      pinsEl.value = saved;
    }
  } catch {
    /* ignore */
  }
  try {
    const raw = localStorage.getItem(OCCURRENCE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") occurrenceByText = parsed;
    }
  } catch {
    occurrenceByText = {};
  }
}

function savePinsToStorage() {
  if (!pinsEl) return;
  try {
    localStorage.setItem(PINS_STORAGE_KEY, pinsEl.value || "");
  } catch {
    /* ignore */
  }
  try {
    localStorage.setItem(
      OCCURRENCE_STORAGE_KEY,
      JSON.stringify(occurrenceByText)
    );
  } catch {
    /* ignore */
  }
}

/**
 * 固定リストから表層行を除去（出現ごとに直すときグローバル固定を外す）。
 * @param {string} surface
 */
function removeGlobalPin(surface) {
  if (!pinsEl) return;
  const surf = String(surface || "").trim();
  if (!surf) return;
  const lines = String(pinsEl.value || "").split(/\n/);
  const next = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      next.push(line);
      continue;
    }
    let lineSurface = "";
    if (trimmed.includes("=")) {
      lineSurface = trimmed.slice(0, trimmed.indexOf("=")).trim();
    } else {
      const parts = trimmed.split(/[\s　]+/).filter(Boolean);
      if (parts.length >= 2) {
        parts.pop();
        lineSurface = parts.join("");
      }
    }
    if (lineSurface === surf) continue;
    next.push(line);
  }
  pinsEl.value = next.join("\n");
  savePinsToStorage();
  syncProposeButton();
}

/**
 * クリック／3択／表からの直しは常に「この出現だけ」。
 * グローバル固定リストには載せない（同表層の巻き添え防止）。
 * @param {string} text
 * @param {string} surface
 * @param {string} reading
 * @param {[number, number] | null | undefined} span
 */
function rememberReadingFix(text, surface, reading, span) {
  const displayText = stripAnnotationMarkers(text || "");
  let start = Array.isArray(span) ? span[0] : NaN;
  let end = Array.isArray(span) ? span[1] : NaN;
  let surf = String(surface || "").normalize("NFKC").trim();
  let read = String(reading || "").normalize("NFKC").trim();
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    // span 欠落時は、文中の単一出現だけ位置を推定（複数なら触らない）
    if (surf && shouldPinGlobally(displayText, surf)) {
      const i = displayText.indexOf(surf);
      if (i >= 0) {
        start = i;
        end = i + surf.length;
      }
    }
  }
  if (Number.isFinite(start) && Number.isFinite(end)) {
    ({ start, end, surface: surf, reading: read } = expandOverrideSpan(
      displayText,
      start,
      end,
      surf,
      read
    ));
    occurrenceByText[displayText] = upsertOccurrenceOverride(
      occurrenceByText[displayText] || [],
      { start, end, surface: surf, reading: read }
    );
  }
  // 既存の「角 かど」などが残ると API が全出現を同じ読みにする
  removeGlobalPin(surf);
  savePinsToStorage();
}
/** Cold start on free Render often takes ~30–60s; bar asymptotes toward this. */
const ANALYZE_EXPECTED_MS = 50000;
/** @type {ReturnType<typeof setInterval> | null} */
let analyzeProgressTimer = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let analyzeProgressHideTimer = null;

apiEl.value = DEFAULT_API;

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function isKanaReading(value) {
  const raw = String(value ?? "").normalize("NFKC").trim();
  return Boolean(raw) && /^[\u3040-\u309f\u30a0-\u30ffー・･]+$/.test(raw);
}

function closeDemoPicker() {
  document.getElementById(PICKER_ID)?.remove();
}

/** Parse "surface reading" / "surface=reading" / "surface　reading" lines. */
function collectUserDict() {
  const raw = pinsEl?.value || "";
  const out = [];
  for (const line of raw.split(/\n+/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    let surface = "";
    let reading = "";
    if (trimmed.includes("=")) {
      const i = trimmed.indexOf("=");
      surface = trimmed.slice(0, i).trim();
      reading = trimmed.slice(i + 1).trim();
    } else {
      const parts = trimmed.split(/[\s　]+/).filter(Boolean);
      if (parts.length < 2) continue;
      reading = parts.pop();
      surface = parts.join("");
    }
    surface = String(surface || "").normalize("NFKC").trim();
    reading = String(reading || "").normalize("NFKC").trim();
    // 共有キュー／user_dict ともかな読みのみ
    if (surface && isKanaReading(reading)) out.push({ surface, reading });
  }
  return out;
}

/**
 * Upsert one pin line (same surface replaced; others kept).
 * @param {string} surface
 * @param {string} reading
 */
function upsertPin(surface, reading) {
  if (!pinsEl) return;
  const surf = String(surface || "").trim();
  const read = String(reading || "").trim();
  if (!surf || !read) return;
  const lines = String(pinsEl.value || "")
    .split(/\n/)
    .map((l) => l.trimEnd());
  const next = [];
  let replaced = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (line === "") next.push(line);
      continue;
    }
    if (trimmed.startsWith("#")) {
      next.push(line);
      continue;
    }
    let lineSurface = "";
    if (trimmed.includes("=")) {
      lineSurface = trimmed.slice(0, trimmed.indexOf("=")).trim();
    } else {
      const parts = trimmed.split(/[\s　]+/).filter(Boolean);
      if (parts.length >= 2) {
        parts.pop();
        lineSurface = parts.join("");
      }
    }
    if (lineSurface === surf) {
      if (!replaced) {
        next.push(`${surf}　${read}`);
        replaced = true;
      }
      continue;
    }
    next.push(line);
  }
  if (!replaced) next.push(`${surf}　${read}`);
  pinsEl.value = next.filter((l, i, arr) => !(l === "" && arr[i - 1] === "")).join("\n");
  savePinsToStorage();
  syncProposeButton();
}

function sourceLabel(source) {
  const map = {
    trust_pattern: "信頼句",
    reranker: "再ランク",
    cue: "文脈キュー",
    user_dict: "固定",
    personal_name: "人名",
    unset: "未登録",
    base_engine: "形態素",
    creative_ruby: "創作",
    number_rule: "数字規則",
    occurrence: "この文だけ",
  };
  return map[source] || source || "—";
}

function buildRubyHtml(text, tokens) {
  if (!tokens?.length) return escapeHtml(text);
  const hits = [...tokens].sort((a, b) => a.span[0] - b.span[0]);
  let html = "";
  let cursor = 0;
  for (let i = 0; i < hits.length; i += 1) {
    const t = hits[i];
    const [start, end] = t.span;
    if (start < cursor) continue;
    html += escapeHtml(text.slice(cursor, start));
    const surface = text.slice(start, end);
    const reading = t.reading || "";
    // 漢字・欧文・数字を拡張と同じくクリック編集可能にする
    const editable = isRegisterableSurface(surface);
    const tip = Boolean(reading) && isNumberReadingTipSurface(surface);
    // 数字系はルビではなくチップ（横幅対策）。未読みは表層のみ。
    const rubyInner = tip
      ? escapeHtml(surface)
      : reading
        ? buildRuby(surface, reading)
        : escapeHtml(surface);
    if (editable) {
      const unsetClass = reading ? "" : " demo-ruby-word--unset";
      const tipClass = tip ? " demo-ruby-word--tip" : "";
      const title = !reading
        ? "クリックで読みを登録。ドラッグで複数語をまとめて指定"
        : tip
          ? reading
          : "クリックで読みを変更。ドラッグで複数語をまとめて指定";
      const tipAttr = tip ? ` data-tip="${escapeHtml(reading)}"` : "";
      html += `<span class="demo-ruby-word${unsetClass}${tipClass}" data-hit data-token-index="${i}" data-span-start="${start}" data-span-end="${end}" data-surface="${escapeHtml(surface)}" data-reading="${escapeHtml(reading)}" data-source="${escapeHtml(t.source || "")}"${tipAttr} role="button" tabindex="0" title="${escapeHtml(title)}">${rubyInner}</span>`;
    } else {
      html += `<span data-hit data-source="${escapeHtml(t.source || "")}">${rubyInner}</span>`;
    }
    cursor = end;
  }
  html += escapeHtml(text.slice(cursor));
  return html;
}

/**
 * Apply a reading without opening the picker (table / quiz buttons).
 * @param {string} surface
 * @param {string} reading
 */
async function applyReadingDirect(surface, reading, span = null) {
  const read = String(reading || "").normalize("NFKC").trim();
  if (!isKanaReading(read)) {
    showError("ひらがなまたはカタカナの読みを選んでください。");
    return;
  }
  const text = lastResult?.text || inputEl?.value || "";
  rememberReadingFix(text, surface, read, span);
  closeDemoPicker();
  await runAnalyze({ fromPicker: true });
  await maybeSubmitClickProposal(surface, read);
}

/**
 * After a click/table fix, optionally stage for LLM review.
 * @param {string} surface
 * @param {string} reading
 */
async function maybeSubmitClickProposal(surface, reading) {
  const share = $("#pin-share-proposal")?.checked !== false;
  if (!share) {
    showProposeStatus(
      "この文には反映しました（共有候補への送信はオフ）。",
      { ok: true }
    );
    return;
  }
  try {
    const prop = await submitProposals(
      [{ surface, reading }],
      { source: "demo-click" }
    );
    const sum = prop.summary || {};
    const llmNote = prop.llmQueued
      ? "LLM審査をキューに入れました。"
      : prop.llm
        ? "審査中です。"
        : "ヒューリスティック通過・審査待ち（LLMキー未設定時は管理者処理待ち）。";
    showProposeStatus(
      `共有候補へ送信（即公開なし）。待ち ${sum.pending || 0} / 承認 ${sum.accepted || 0} / 却下 ${sum.rejected || 0}。${llmNote}`,
      { ok: true }
    );
  } catch (err) {
    const msg = String(err.message || err);
    if (/cooldown|429|クールダウン|受け取り済み/i.test(msg)) {
      showProposeStatus(
        "この文には反映済み。共有キューへも直近で送済みです（約60秒のクールダウン）。",
        { ok: true, warn: true }
      );
      return;
    }
    if (/古い Render|\/v1\/proposals|Manual Deploy/i.test(msg)) {
      showProposeStatus(msg, { ok: false });
      return;
    }
    showProposeStatus(
      `この文には反映しましたが、審査キュー送信に失敗: ${msg}`,
      { ok: false }
    );
  }
}

/**
 * Open picker anchored to an arbitrary element (table 「直す」).
 * @param {HTMLElement} anchor
 * @param {string} surface
 * @param {string} current
 * @param {number} tokenIndex
 */
function openDemoPickerAt(anchor, surface, current, tokenIndex) {
  const fake = document.createElement("span");
  fake.className = "demo-ruby-word";
  fake.setAttribute("data-surface", surface);
  fake.setAttribute("data-reading", current);
  fake.setAttribute("data-token-index", String(tokenIndex));
  openDemoPicker(fake, anchor);
}

/**
 * ドラッグで結合した表層用ピッカー。
 * @param {{ start: number, end: number, surface: string }} merged
 * @param {HTMLElement} [anchorEl]
 */
function openMergedPicker(merged, anchorEl) {
  const fake = document.createElement("span");
  fake.className = "demo-ruby-word";
  fake.setAttribute("data-surface", merged.surface);
  fake.setAttribute("data-reading", "");
  openDemoPicker(fake, anchorEl, {
    surface: merged.surface,
    current: "",
    span: [merged.start, merged.end],
    merged: true,
  });
}

/**
 * @param {HTMLElement} wordEl
 * @param {HTMLElement} [anchorEl]
 * @param {{ surface?: string, current?: string, span?: [number, number], merged?: boolean }} [options]
 */
function openDemoPicker(wordEl, anchorEl, options = {}) {
  closeDemoPicker();
  const surface =
    options.surface != null
      ? String(options.surface)
      : wordEl.getAttribute("data-surface") || "";
  const current =
    options.current != null
      ? String(options.current)
      : wordEl.getAttribute("data-reading") || "";
  if (!surface) return;

  const idx = Number.parseInt(wordEl.getAttribute("data-token-index") || "", 10);
  const sorted =
    lastResult?.tokens
      ? [...lastResult.tokens].sort((a, b) => a.span[0] - b.span[0])
      : [];
  const token = Number.isFinite(idx) ? sorted[idx] : null;
  const candidates = options.merged
    ? uniqueCandidates(null, current)
    : uniqueCandidates(token, current);
  const isMerge = Boolean(options.merged);
  const actionLabel = isMerge
    ? "をまとめて読み登録"
    : current
      ? "の読みを直す"
      : "の読みを登録";

  const popup = document.createElement("div");
  popup.id = PICKER_ID;
  popup.className = "demo-reading-picker";
  popup.setAttribute("role", "dialog");
  popup.setAttribute("aria-label", `${surface}${actionLabel}`);

  const candHtml = candidates
    .map(
      (c) =>
        `<button type="button" class="demo-pick-cand${c === current ? " is-current" : ""}" data-reading="${escapeHtml(c)}">${escapeHtml(c)}</button>`
    )
    .join("");

  popup.innerHTML = `
    <div class="demo-pick-head">
      <strong>${escapeHtml(surface)}</strong>
      <span>${actionLabel}</span>
      <button type="button" class="demo-pick-close" aria-label="閉じる">×</button>
    </div>
    <div class="demo-pick-cands">${candHtml || "<span class='hint'>候補なし — 下に入力（例: おとなげ）</span>"}</div>
    <label class="demo-pick-custom">
      <span>${current || isMerge ? "読みを入力（ひらがな／カタカナ）" : "読みを入力（ひらがな／カタカナ）"}</span>
      <input type="text" inputmode="kana" autocomplete="off" spellcheck="false" placeholder="${isMerge ? "例: おとなげ" : "例: つねざわ"}" value="" />
    </label>
    <div class="demo-pick-actions">
      <button type="button" class="btn small" data-apply-custom>この読みにする</button>
    </div>
    <p class="hint demo-pick-msg" hidden></p>
  `;

  document.body.appendChild(popup);

  const anchor = anchorEl instanceof HTMLElement ? anchorEl : wordEl;
  const rect = anchor.getBoundingClientRect();
  const pad = 8;
  let left = rect.left + window.scrollX;
  let top = rect.bottom + window.scrollY + 6;
  popup.style.left = `${left}px`;
  popup.style.top = `${top}px`;
  const box = popup.getBoundingClientRect();
  if (box.right > window.innerWidth - pad) {
    left = Math.max(pad, window.innerWidth - box.width - pad) + window.scrollX;
    popup.style.left = `${left}px`;
  }
  if (box.bottom > window.innerHeight - pad) {
    top = Math.max(pad, rect.top + window.scrollY - box.height - 6);
    popup.style.top = `${top}px`;
  }

  const input = popup.querySelector("input");
  const msg = popup.querySelector(".demo-pick-msg");

  const applyReading = async (reading) => {
    const read = String(reading || "").normalize("NFKC").trim();
    if (!isKanaReading(read)) {
      if (msg) {
        msg.hidden = false;
        msg.textContent = "ひらがなまたはカタカナで入力してください。";
      }
      return;
    }
    const span = Array.isArray(options.span)
      ? options.span
      : token && Array.isArray(token.span)
        ? /** @type {[number, number]} */ (token.span)
        : null;
    const text = lastResult?.text || inputEl?.value || "";
    rememberReadingFix(text, surface, read, span);
    closeDemoPicker();
    await runAnalyze({ fromPicker: true });
    await maybeSubmitClickProposal(surface, read);
  };

  popup.querySelector(".demo-pick-close")?.addEventListener("click", () => closeDemoPicker());
  popup.querySelectorAll(".demo-pick-cand").forEach((btn) => {
    btn.addEventListener("click", () => {
      void applyReading(btn.getAttribute("data-reading") || "");
    });
  });
  popup.querySelector("[data-apply-custom]")?.addEventListener("click", () => {
    void applyReading(input?.value || "");
  });
  input?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      void applyReading(input.value || "");
    }
  });

  // 開いた直後の同じ pointerdown で閉じないよう次フレームから監視
  requestAnimationFrame(() => {
    const onDoc = (e) => {
      if (popup.contains(e.target)) return;
      closeDemoPicker();
      document.removeEventListener("pointerdown", onDoc, true);
    };
    document.addEventListener("pointerdown", onDoc, true);
  });
  const onKey = (e) => {
    if (e.key === "Escape") {
      closeDemoPicker();
      document.removeEventListener("keydown", onKey, true);
    }
  };
  document.addEventListener("keydown", onKey, true);
  input?.focus();
}

/**
 * Highlight ambiguous ruby words and render the 3-choice quiz panel.
 * @param {string} text
 * @param {object[]} tokens
 */
function renderQuiz(text, tokens) {
  const items = collectQuizItems(text, tokens);
  const quizIndexes = new Set(items.map((it) => it.index));
  rubyOut?.querySelectorAll?.(".demo-ruby-word")?.forEach((el) => {
    const idx = Number.parseInt(el.getAttribute("data-token-index") || "", 10);
    el.classList.toggle("is-ambiguous", quizIndexes.has(idx));
  });

  if (!quizEl || !quizListEl) return;
  if (!items.length) {
    quizEl.hidden = true;
    quizListEl.innerHTML = "";
    return;
  }
  const quizTitle = quizEl.querySelector(".demo-quiz-title");
  if (quizTitle) {
    quizTitle.textContent = `あいまいな読み（3択・${items.length}件）`;
  }
  quizListEl.innerHTML = items
    .map((it) => {
      const conf =
        typeof it.confidence === "number" ? it.confidence.toFixed(2) : "—";
      const buttons = it.choices
        .map(
          (c) =>
            `<button type="button" class="demo-quiz-choice${c === it.reading ? " is-current" : ""}" data-surface="${escapeHtml(it.surface)}" data-reading="${escapeHtml(c)}" data-span-start="${it.span[0]}" data-span-end="${it.span[1]}"${c === it.reading ? " disabled aria-current=\"true\"" : ""}>${escapeHtml(c)}</button>`
        )
        .join("");
      return `<article class="demo-quiz-item" data-token-index="${it.index}" data-span-start="${it.span[0]}" data-span-end="${it.span[1]}">
        <div class="demo-quiz-prompt">
          <strong>${escapeHtml(it.surface)}</strong>
          <span class="demo-quiz-meta">いま ${escapeHtml(it.reading)} · スコア ${conf}</span>
        </div>
        <div class="demo-quiz-choices" role="group" aria-label="${escapeHtml(it.surface)}の読み">${buttons}</div>
      </article>`;
    })
    .join("");
  quizEl.hidden = false;
}

function renderResult(text, data) {
  let tokens = data.tokens || [];
  // API は注釈マーカー除去後の span を返す。元テキストに重ねるとルビが右へズレる。
  const displayText = stripAnnotationMarkers(text);
  // 「中明かされた」空白無しの誤一塊（なかあ）をデモ側でも割る
  tokens = splitFalseNakaAkaTokens(tokens);
  tokens = overlayUnidicTokens(displayText, tokens);
  tokens = overlayJoyoJukujiTokens(displayText, tokens);
  tokens = overlayJaFuriganaTokens(displayText, tokens);
  tokens = overlayWikidataKanaTokens(displayText, tokens);
  tokens = overlaySudachiFullTokens(displayText, tokens);
  tokens = overlayPlaceNameTokens(displayText, tokens);
  tokens = overlayStationTokens(displayText, tokens);
  tokens = overlayCorporateNameTokens(displayText, tokens);
  tokens = overlayPersonalNameTokens(displayText, tokens);
  // Parakeet 補正の複合語（地名誤爆より後で勝たせる）
  tokens = overlayPhraseTokens(
    displayText,
    tokens,
    DEMO_MANUAL_PHRASES,
    "manual_phrase",
    24
  );
  // 公開 API が未デプロイでも数字を編集できるようクライアント側で載せる
  tokens = overlayNumberTokens(displayText, tokens);
  // 単漢字の文脈読み（公の場→おおやけ など）。Render 未更新でもデモで効く
  tokens = applyDemoContextReadings(displayText, tokens);
  // 同一文の同表層を出現位置ごとに上書き（グローバル固定の巻き添え防止）
  tokens = applyOccurrenceOverrides(
    displayText,
    tokens,
    occurrenceByText[displayText] || []
  );
  // API が漢字を落とす／上書きで隣が消えても、後から登録できる
  tokens = fillUncoveredTokenGaps(displayText, tokens, { kanjiOnly: true });
  // 切れ端の単漢字に Unihan 既定（読み無し放置が最悪）
  tokens = applyKanjiReadings(tokens);
  const strippedMarkers = displayText !== String(text ?? "");
  lastResult = { text: displayText, tokens };
  closeDemoPicker();
  rubyOut.innerHTML = buildRubyHtml(displayText, tokens);
  const rebuilt = rebuildFullReading(displayText, tokens);
  const readingLine = rebuilt
    ? `かな通し: ${rebuilt}`
    : data.reading
      ? `かな通し: ${data.reading}`
      : "";
  const stripNote = strippedMarkers
    ? "（注釈番号（①）などは表示から外しています — ルビ位置ずれ防止）"
    : "";
  fullReading.textContent = [readingLine, stripNote].filter(Boolean).join(" ");

  const sorted = [...tokens].sort((a, b) => a.span[0] - b.span[0]);
  resultBody.innerHTML = sorted
    .map((t, i) => {
      const surface = t.surface || displayText.slice(t.span[0], t.span[1]);
      const reading = t.reading || "";
      const editable = isRegisterableSurface(surface);
      const cands = uniqueCandidates(t, reading)
        .map((c) => {
          const current = c === reading;
          if (!editable) {
            return current ? `<b>${escapeHtml(c)}</b>` : escapeHtml(c);
          }
          return `<button type="button" class="demo-table-cand${current ? " is-current" : ""}" data-surface="${escapeHtml(surface)}" data-reading="${escapeHtml(c)}" title="この読みに直す">${escapeHtml(c)}</button>`;
        })
        .join(" ");
      const conf =
        typeof t.confidence === "number" ? t.confidence.toFixed(3) : "—";
      const fixBtn = editable
        ? `<button type="button" class="btn ghost small demo-table-fix" data-token-index="${i}" data-surface="${escapeHtml(surface)}" data-reading="${escapeHtml(reading)}">${reading ? "直す" : "登録"}</button>`
        : "—";
      return `<tr data-token-index="${i}">
        <td>${escapeHtml(surface)}</td>
        <td>${escapeHtml(reading)}</td>
        <td>${conf}</td>
        <td>${escapeHtml(sourceLabel(t.source))}</td>
        <td><span class="cand-list">${cands || "—"}</span></td>
        <td>${fixBtn}</td>
      </tr>`;
    })
    .join("");
  resultBlock.hidden = false;
  renderQuiz(displayText, tokens);
  analyzedPins = pinsEl?.value || "";
  syncStaleResult();
}

// 入力文や固定リストが結果と食い違ったら、古い結果だと分かるようにする
function syncStaleResult() {
  const stale = Boolean(
    lastResult &&
      !resultBlock.hidden &&
      (inputEl.value !== lastResult.text ||
        (pinsEl?.value || "") !== analyzedPins)
  );
  resultBlock.classList.toggle("is-stale", stale);
  if (staleNote) staleNote.hidden = !stale;
}

function showError(msg, options = {}) {
  errorEl.hidden = !msg;
  errorEl.textContent = msg || "";
  if (errorRetryBtn) errorRetryBtn.hidden = !(msg && options.retry);
}

/**
 * Indeterminate-friendly progress: climbs toward ~92% by expectedMs, then creeps.
 * Completes to 100% when stopAnalyzeProgress({ done: true }) is called.
 */
function startAnalyzeProgress() {
  if (!progressEl || !progressFillEl || !progressLabelEl) return;
  if (analyzeProgressTimer) clearInterval(analyzeProgressTimer);
  if (analyzeProgressHideTimer) clearTimeout(analyzeProgressHideTimer);
  const started = Date.now();
  progressEl.hidden = false;
  progressFillEl.style.width = "2%";
  progressEl.setAttribute("aria-valuenow", "2");
  progressLabelEl.textContent = "ルビ付けを開始… 目安 最大約1分（スリープ解除時）";

  const tick = () => {
    const elapsed = Date.now() - started;
    // 1 - e^(-t/τ) → ~92% around expectedMs
    const tau = ANALYZE_EXPECTED_MS * 0.55;
    let pct = (1 - Math.exp(-elapsed / tau)) * 92;
    if (elapsed > ANALYZE_EXPECTED_MS) {
      pct = Math.min(97, 92 + ((elapsed - ANALYZE_EXPECTED_MS) / 40000) * 5);
    }
    pct = Math.max(2, Math.min(97, pct));
    progressFillEl.style.width = `${pct}%`;
    progressEl.setAttribute("aria-valuenow", String(Math.round(pct)));
    const remain = Math.max(0, Math.ceil((ANALYZE_EXPECTED_MS - elapsed) / 1000));
    if (remain > 0) {
      progressLabelEl.textContent = `進行中 ${Math.round(pct)}% · 目安あと約 ${remain} 秒（起動待ちならもう少し）`;
    } else {
      progressLabelEl.textContent = `進行中 ${Math.round(pct)}% · 起動に時間がかかっています（もう少し）`;
    }
  };
  tick();
  analyzeProgressTimer = setInterval(tick, 200);
}

/**
 * @param {{ done?: boolean, error?: boolean }} [opts]
 */
function stopAnalyzeProgress(opts = {}) {
  if (analyzeProgressTimer) {
    clearInterval(analyzeProgressTimer);
    analyzeProgressTimer = null;
  }
  if (!progressEl || !progressFillEl || !progressLabelEl) return;
  if (opts.error) {
    progressFillEl.style.width = `${progressEl.getAttribute("aria-valuenow") || 40}%`;
    progressLabelEl.textContent = "中断しました";
    analyzeProgressHideTimer = setTimeout(() => {
      progressEl.hidden = true;
    }, 900);
    return;
  }
  if (opts.done) {
    progressFillEl.style.width = "100%";
    progressEl.setAttribute("aria-valuenow", "100");
    progressLabelEl.textContent = "完了";
    analyzeProgressHideTimer = setTimeout(() => {
      progressEl.hidden = true;
      progressFillEl.style.width = "0%";
      progressEl.setAttribute("aria-valuenow", "0");
      progressLabelEl.textContent = "";
    }, 650);
    return;
  }
  progressEl.hidden = true;
}

async function checkHealth() {
  const tryBase = async (base, timeoutMs = 8000) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${base}/health`, { method: "GET", signal: controller.signal });
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    } finally {
      clearTimeout(timer);
    }
  };

  const preferred = apiEl.value.replace(/\/$/, "");
  const candidates = [preferred];
  // 本命が落ちていたら予備（Render）へ。予備は普段スリープしているので、
  // 下の「最大3回まで確かめる」が起きるまで待つ
  if (FALLBACK_API !== preferred && FALLBACK_API !== LOCAL_FALLBACK) {
    candidates.push(FALLBACK_API);
  }
  if (preferred !== LOCAL_FALLBACK) candidates.push(LOCAL_FALLBACK);

  for (const base of candidates) {
    const isLocal = base === LOCAL_FALLBACK;
    const timeoutMs = isLocal ? 3000 : 90000;
    // リモートは起動中だと入口が即座にエラーを返すことがあるので、
    // 1 回の失敗で「未接続」と決めず、間を置いて最大 3 回まで確かめる
    const rounds = isLocal ? 1 : 3;
    for (let round = 0; round < rounds; round += 1) {
      try {
        if (!isLocal) {
          statusEl.textContent =
            round === 0
              ? "エンジンを確認中…（無料枠は起動に時間がかかることがあります）"
              : `スリープ解除中…（確認 ${round + 1}/${rounds}）`;
        }
        const data = await tryBase(base, timeoutMs);
        apiEl.value = base;
        statusEl.dataset.state = "ok";
        statusEl.textContent = `エンジン稼働中（${base}）${data.readingsAuth ? " · APIキー要" : ""}`;
        return true;
      } catch {
        if (round < rounds - 1) {
          await new Promise((resolve) => setTimeout(resolve, 3000));
        }
      }
    }
  }

  statusEl.dataset.state = "down";
  statusEl.textContent =
    "エンジン未接続 — Render 未デプロイ（site/README.md）、スリープ中、または npm run reading-engine";
  return false;
}

function friendlyHttpError(status, body, { endpoint = "" } = {}) {
  const text = String(body || "");
  const looksMissingHost =
    /<html[\s>]/i.test(text) || /Sorry, we can't find the page/i.test(text);
  if (status === 404 && /\/v1\/proposals/i.test(endpoint) && !looksMissingHost) {
    return (
      `共有審査キューはまだ古い Render です（/v1/proposals なし）。` +
      `この文への反映はできています。` +
      ` https://dashboard.render.com/ で yt-furigana-readings → Manual Deploy → Deploy latest commit を1回実行してください。`
    );
  }
  if (status === 404 || looksMissingHost) {
    return (
      `${status}: 公開 API（Render）がまだありません。\n` +
      `Render で Blueprint（render.yaml）を適用してください。手順: site/README.md`
    );
  }
  if (status === 400 && /no_valid_entries/i.test(text)) {
    return (
      "共有候補として送れる形ではありません。" +
      "「語（空白）かな」で、かなはひらがな／カタカナにしてください（例: 21 にじゅういち）。"
    );
  }
  const clipped = text.replace(/\s+/g, " ").trim().slice(0, 180);
  return clipped ? `${status}: ${clipped}` : String(status);
}

async function fetchWithColdStart(url, options = {}, { attempts = 3, label = "接続" } = {}) {
  let lastErr;
  const started = Date.now();
  const tick = setInterval(() => {
    if (!statusEl) return;
    const sec = Math.max(1, Math.round((Date.now() - started) / 1000));
    statusEl.dataset.state = "waking";
    statusEl.textContent =
      sec < 8
        ? `${label}中…`
        : `スリープ解除中… ${sec}秒（無料枠の起動待ち・このあとすぐになります）`;
  }, 1000);
  try {
    for (let i = 0; i < attempts; i += 1) {
      if (i > 0 && statusEl) {
        statusEl.dataset.state = "waking";
        statusEl.textContent = `スリープ解除中…（${label} 再試行 ${i + 1}/${attempts}）`;
      }
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 90000);
        const res = await fetch(url, { ...options, signal: controller.signal });
        clearTimeout(timer);
        // 起動中・再デプロイ中は Render の入口が 502/503/504 を返すことがある。
        // アプリ側の応答ではないので、少し待って再試行する（最終試行はそのまま返す）
        if ([502, 503, 504].includes(res.status) && i < attempts - 1) {
          await res.text().catch(() => "");
          lastErr = new Error(`入口が ${res.status}（起動中）`);
          await new Promise((resolve) => setTimeout(resolve, 5000));
          continue;
        }
        return res;
      } catch (err) {
        lastErr = err;
        if (err?.name === "AbortError") {
          lastErr = new Error("タイムアウト（無料枠の起動待ち）。もう一度試してください。");
        }
        if (i < attempts - 1) {
          await new Promise((resolve) => setTimeout(resolve, 5000));
        }
      }
    }
    throw lastErr || new Error("接続失敗");
  } finally {
    clearInterval(tick);
  }
}

async function submitProposals(entries, { source = "demo" } = {}) {
  const base = apiEl.value.replace(/\/$/, "");
  const res = await fetchWithColdStart(
    `${base}/v1/proposals`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entries,
        source,
        note: "",
      }),
    },
    { attempts: 2, label: "提案" }
  );
  const text = await res.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = {};
  }
  if (!res.ok) {
    const detail = data.detail || text || res.status;
    throw new Error(
      res.status === 429
        ? "すでに直近で受け取り済みです。同じ語の再送は約60秒空けてください（クールダウン）。クリック修正でも送っている場合は二重送信です。"
        : friendlyHttpError(res.status, String(detail), {
            endpoint: `${base}/v1/proposals`,
          })
    );
  }
  return data;
}

function showProposeStatus(msg, { ok = true, warn = false } = {}) {
  const el = $("#pin-propose-status");
  if (!el) return;
  el.hidden = !msg;
  el.textContent = msg || "";
  el.dataset.state = warn ? "warn" : ok ? "ok" : "err";
}

function syncProposeButton() {
  const btn = $("#pin-propose");
  if (!btn) return;
  btn.disabled = collectUserDict().length === 0;
}

async function runProposeOnly() {
  showError("");
  showProposeStatus("");
  const entries = collectUserDict();
  if (!entries.length) {
    showProposeStatus("固定リストに「語 かな」を1行以上書いてください。", {
      ok: false,
    });
    return;
  }
  const btn = $("#pin-propose");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "送信中…";
  }
  try {
    const data = await submitProposals(entries);
    const sum = data.summary || {};
    showProposeStatus(
      `受け取りました（公開なし）。審査待ち ${sum.pending || 0} / 承認 ${sum.accepted || 0} / 却下 ${sum.rejected || 0}`,
      { ok: true }
    );
  } catch (err) {
    const msg = String(err.message || err);
    if (/cooldown|429|クールダウン|受け取り済み/i.test(msg)) {
      showProposeStatus(msg, { ok: true, warn: true });
      return;
    }
    showProposeStatus(msg, { ok: false });
  } finally {
    if (btn) {
      btn.textContent = "候補だけ送る";
      syncProposeButton();
    }
  }
}

async function runAnalyze(options = {}) {
  showError("");
  if (!options.fromPicker) showProposeStatus("");
  const text = inputEl.value.trim();
  if (!text) {
    showError("文を入力してください。");
    return;
  }
  const base = apiEl.value.replace(/\/$/, "");
  const btn = $("#run-btn");
  btn.disabled = true;
  btn.textContent = "付けています…";
  btn.dataset.busy = "1";
  const showBar = !options.fromPicker;
  if (showBar) startAnalyzeProgress();
  const displayText = stripAnnotationMarkers(text);
  // 同一文に同表層が複数ある固定は API に送らない（出現上書きで付ける）
  const occurrenceOverrides = occurrenceByText[displayText] || [];
  // 同表層が複数、または出現上書きがある表層は user_dict に載せない
  const pins = collectUserDict().filter((e) => {
    if (!shouldPinGlobally(displayText, e.surface)) return false;
    if (occurrenceOverrides.some((o) => o.surface === e.surface)) return false;
    return true;
  });
  await Promise.all([
    ensurePersonalNamePhrases(),
    ensurePlaceNamePhrases(),
    ensureStationPhrases(),
    ensureCorporateNamePhrases(),
    ensureWikidataKanaPhrases(),
    ensureSudachiFullPhrases(),
    ensureJoyoJukujiPhrases(),
    ensureJaFuriganaPhrases(),
    ensureUnidicPhrases(),
    ensureKanjiReadings()
  ]);
  // ピッカーからの再実行では勝手に共有送信しない
  const share =
    !options.fromPicker && Boolean($("#pin-share-proposal")?.checked);
  let ok = false;
  try {
    const res = await fetchWithColdStart(
      `${base}/v1/readings`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          user_dict: pins,
          return_candidates: true,
        }),
      },
      { attempts: 3, label: "読み" }
    );
    if (!res.ok) {
      const detail = await res.text();
      throw new Error(friendlyHttpError(res.status, detail));
    }
    const data = await res.json();
    renderResult(text, data);
    if (!options.fromPicker) {
      resultBlock.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
    statusEl.dataset.state = "ok";
    statusEl.textContent = `エンジン稼働中（${base}）`;
    ok = true;
    scheduleAutoSpeak();

    if (share && pins.length) {
      try {
        const prop = await submitProposals(pins);
        const sum = prop.summary || {};
        showProposeStatus(
          `共有候補を受け取りました（即公開しません）。待ち ${sum.pending || 0} / 承認 ${sum.accepted || 0} / 却下 ${sum.rejected || 0}`,
          { ok: true }
        );
      } catch (err) {
        showProposeStatus(
          `ルビは表示できましたが、候補送信に失敗: ${err.message || err}`,
          { ok: false }
        );
      }
    } else if (options.fromPicker) {
      // status is set by maybeSubmitClickProposal
    }
  } catch (err) {
    const msg = String(err.message || err);
    const isNetwork = /Failed to fetch|NetworkError|Load failed|AbortError/i.test(msg);
    showError(
      isNetwork
        ? "リクエスト失敗: 接続できませんでした。本命・予備の両方のエンジンに届きませんでした。"
        : `リクエスト失敗: ${msg}`,
      { retry: true }
    );
    resultBlock.hidden = true;
    await checkHealth();
  } finally {
    btn.disabled = false;
    btn.textContent = "ルビを付ける";
    delete btn.dataset.busy;
    if (showBar) stopAnalyzeProgress(ok ? { done: true } : { error: true });
  }
}

const RUBY_DRAG_THRESHOLD_PX = 6;
/** @type {{ pointerId: number, startX: number, startY: number, startIndex: number, endIndex: number, moved: boolean, startEl: HTMLElement } | null} */
let rubyDragState = null;

function clearRubySpanHighlight() {
  rubyOut?.querySelectorAll?.(".is-span-selecting")?.forEach((el) => {
    el.classList.remove("is-span-selecting");
  });
  rubyOut?.classList.remove("is-dragging");
}

/**
 * @param {number} i0
 * @param {number} i1
 */
function highlightRubyTokenRange(i0, i1) {
  clearRubySpanHighlight();
  rubyOut?.classList.add("is-dragging");
  const lo = Math.min(i0, i1);
  const hi = Math.max(i0, i1);
  rubyOut?.querySelectorAll?.(".demo-ruby-word")?.forEach((el) => {
    const idx = Number.parseInt(el.getAttribute("data-token-index") || "", 10);
    if (idx >= lo && idx <= hi) el.classList.add("is-span-selecting");
  });
}

function sortedResultTokens() {
  return lastResult?.tokens
    ? [...lastResult.tokens].sort((a, b) => a.span[0] - b.span[0])
    : [];
}

rubyOut?.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  const word = e.target?.closest?.(".demo-ruby-word");
  if (!word || !rubyOut.contains(word)) return;
  const idx = Number.parseInt(word.getAttribute("data-token-index") || "", 10);
  if (!Number.isFinite(idx)) return;
  rubyDragState = {
    pointerId: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    startIndex: idx,
    endIndex: idx,
    moved: false,
    startEl: word,
  };
  try {
    word.setPointerCapture(e.pointerId);
  } catch {
    /* ignore */
  }
  e.preventDefault();
});

rubyOut?.addEventListener("pointermove", (e) => {
  if (!rubyDragState || e.pointerId !== rubyDragState.pointerId) return;
  const dx = e.clientX - rubyDragState.startX;
  const dy = e.clientY - rubyDragState.startY;
  if (Math.hypot(dx, dy) >= RUBY_DRAG_THRESHOLD_PX) {
    rubyDragState.moved = true;
  }
  const under = document
    .elementFromPoint(e.clientX, e.clientY)
    ?.closest?.(".demo-ruby-word");
  if (under && rubyOut.contains(under)) {
    const idx = Number.parseInt(under.getAttribute("data-token-index") || "", 10);
    if (Number.isFinite(idx) && idx !== rubyDragState.endIndex) {
      rubyDragState.endIndex = idx;
      rubyDragState.moved = true;
    }
  }
  if (rubyDragState.moved) {
    highlightRubyTokenRange(rubyDragState.startIndex, rubyDragState.endIndex);
  }
});

function finishRubyPointer(e) {
  if (!rubyDragState || e.pointerId !== rubyDragState.pointerId) return;
  const state = rubyDragState;
  rubyDragState = null;
  clearRubySpanHighlight();
  const text = lastResult?.text || stripAnnotationMarkers(inputEl?.value || "");
  const tokens = sortedResultTokens();
  if (state.moved && state.startIndex !== state.endIndex) {
    const merged = spanFromTokenRange(
      text,
      tokens,
      state.startIndex,
      state.endIndex
    );
    if (merged && isRegisterableSurface(merged.surface)) {
      openMergedPicker(merged, state.startEl);
      return;
    }
  }
  const word =
    rubyOut.querySelector(
      `.demo-ruby-word[data-token-index="${state.startIndex}"]`
    ) || state.startEl;
  if (word) openDemoPicker(word);
}

rubyOut?.addEventListener("pointerup", finishRubyPointer);
rubyOut?.addEventListener("pointercancel", (e) => {
  if (!rubyDragState || e.pointerId !== rubyDragState.pointerId) return;
  rubyDragState = null;
  clearRubySpanHighlight();
});

rubyOut?.addEventListener("keydown", (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  const word = e.target?.closest?.(".demo-ruby-word");
  if (!word || !rubyOut.contains(word)) return;
  e.preventDefault();
  openDemoPicker(word);
});

resultBody?.addEventListener("click", (e) => {
  const cand = e.target?.closest?.(".demo-table-cand");
  if (cand && resultBody.contains(cand)) {
    e.preventDefault();
    const row = cand.closest("tr");
    const idx = Number.parseInt(row?.querySelector?.(".demo-table-fix")?.getAttribute("data-token-index") || "", 10);
    const sorted = lastResult?.tokens
      ? [...lastResult.tokens].sort((a, b) => a.span[0] - b.span[0])
      : [];
    const tok = Number.isFinite(idx) ? sorted[idx] : null;
    void applyReadingDirect(
      cand.getAttribute("data-surface") || "",
      cand.getAttribute("data-reading") || "",
      tok && Array.isArray(tok.span) ? tok.span : null
    );
    return;
  }
  const fix = e.target?.closest?.(".demo-table-fix");
  if (fix && resultBody.contains(fix)) {
    e.preventDefault();
    const idx = Number.parseInt(fix.getAttribute("data-token-index") || "", 10);
    openDemoPickerAt(
      fix,
      fix.getAttribute("data-surface") || "",
      fix.getAttribute("data-reading") || "",
      idx
    );
  }
});

quizListEl?.addEventListener("click", (e) => {
  const btn = e.target?.closest?.(".demo-quiz-choice");
  if (!btn || !quizListEl.contains(btn) || btn.disabled) return;
  e.preventDefault();
  const start = Number.parseInt(btn.getAttribute("data-span-start") || "", 10);
  const end = Number.parseInt(btn.getAttribute("data-span-end") || "", 10);
  const span =
    Number.isFinite(start) && Number.isFinite(end) ? [start, end] : null;
  void applyReadingDirect(
    btn.getAttribute("data-surface") || "",
    btn.getAttribute("data-reading") || "",
    span
  );
});

$("#pin-clear")?.addEventListener("click", () => {
  pinsEl.value = "";
  occurrenceByText = {};
  savePinsToStorage();
  syncProposeButton();
  syncStaleResult();
  showProposeStatus("");
});
$("#pin-propose")?.addEventListener("click", () => {
  void runProposeOnly();
});
pinsEl?.addEventListener("input", () => {
  savePinsToStorage();
  syncProposeButton();
});
$("#run-btn").addEventListener("click", () => {
  void runAnalyze();
});
apiEl.addEventListener("change", checkHealth);

document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    document.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", "false"));
    chip.setAttribute("aria-pressed", "true");
    inputEl.value = chip.dataset.sample || "";
    void runAnalyze();
  });
});

inputEl.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
    e.preventDefault();
    void runAnalyze();
  }
});

// 読み上げ（Kokoro、ブラウザ内生成）。読みは表示中の結果から組み立てる。
// ルビを付けたら自動で読み上げ、候補を変えた時も新しい読みで読み直す
let speakBusy = false;
let speakGen = 0;

async function startSpeak() {
  if (!lastResult) {
    if (speakStatus) {
      speakStatus.textContent = "まず「ルビを付ける」で読みを決めてください";
    }
    return;
  }
  const onStatus = (s) => {
    if (speakStatus) speakStatus.textContent = s;
  };
  const gen = ++speakGen;
  speakBusy = true;
  if (speakBtn) speakBtn.textContent = "止める";
  try {
    if (ttsEngine === "chibi") {
      // 読みは結果トークンの読みを words で固定して渡す（エンジン側の
      // 推測より優先される）。アクセントは chibi-yomi が付ける
      await speakWithChibi(lastResult.text, readingsToWords(lastResult.tokens), {
        onStatus
      });
    } else {
      const ys = tokensToYomiScript(lastResult.text, lastResult.tokens);
      if (!ys) throw new Error("読み上げる文がありません");
      await speakYomiScript(ys, { onStatus });
    }
  } catch (err) {
    if (speakStatus) {
      speakStatus.textContent =
        err?.name === "NotAllowedError"
          ? "自動再生がブラウザに止められました。「読み上げる」ボタンで聞けます"
          : `読み上げに失敗: ${err?.message || err}`;
    }
  } finally {
    if (gen === speakGen) {
      speakBusy = false;
      if (speakBtn) speakBtn.textContent = "読み上げる";
    }
  }
}

// 連続した変更では、最後の状態だけを1回読み上げる
let autoSpeakTimer = 0;
function scheduleAutoSpeak() {
  clearTimeout(autoSpeakTimer);
  autoSpeakTimer = setTimeout(() => {
    void startSpeak();
  }, 500);
}

speakBtn?.addEventListener("click", () => {
  if (speakBusy || isKokoroSpeaking() || isChibiSpeaking()) {
    stopKokoro();
    stopChibi();
    speakGen++;
    speakBusy = false;
    if (speakBtn) speakBtn.textContent = "読み上げる";
    if (speakStatus) speakStatus.textContent = "止めました";
    return;
  }
  clearTimeout(autoSpeakTimer);
  void startSpeak();
});

// ページを開いた時点で、選ばれている音声エンジンを読み込み始める
// （本家デモと同じく、使う頃には準備ができている状態にする）
function preloadSelectedTts() {
  if (ttsEngine === "chibi") preloadChibi();
  else preloadKokoro();
}
preloadSelectedTts();
ttsEngineEl?.addEventListener("change", () => {
  ttsEngine = ttsEngineEl.value === "kokoro" ? "kokoro" : "chibi";
  try {
    localStorage.setItem("ytf_tts_engine", ttsEngine);
  } catch {
    // 保存できなくても切り替え自体は効く
  }
  preloadSelectedTts();
});

// 入力や固定リストが変わったら、表示中の結果が古いことを示す
inputEl.addEventListener("input", syncStaleResult);
pinsEl?.addEventListener("input", syncStaleResult);

// 変換に失敗した時は、その場でもう一度試せる
errorRetryBtn?.addEventListener("click", () => {
  showError("");
  void runAnalyze();
});

// かな通しをワンクリックでコピーする
copyKanaBtn?.addEventListener("click", async () => {
  const kana = fullReading?.textContent?.trim();
  if (!kana) return;
  try {
    await navigator.clipboard.writeText(kana);
    copyKanaBtn.textContent = "コピーしました";
  } catch {
    copyKanaBtn.textContent = "コピーできませんでした";
  }
  setTimeout(() => {
    copyKanaBtn.textContent = "かなをコピー";
  }, 1400);
});

loadPinsFromStorage();
void ensurePersonalNamePhrases();
void ensurePlaceNamePhrases();
void ensureStationPhrases();
void ensureCorporateNamePhrases();
void ensureWikidataKanaPhrases();
void ensureSudachiFullPhrases();
void ensureJoyoJukujiPhrases();
void ensureJaFuriganaPhrases();
void ensureUnidicPhrases();
void ensureKanjiReadings();

const params = new URLSearchParams(location.search);
const qText = params.get("text");
if (qText) {
  inputEl.value = qText;
}

checkHealth().then((ok) => {
  syncProposeButton();
  if (ok) void runAnalyze();
});
