import {
  DEFAULT_SETTINGS,
  ONBOARDING_ENGINE_ACCURACY,
  ONBOARDING_ENGINE_PRIVACY,
  PUBLIC_READING_API_URL,
  isLlmEngine,
  isReadingApiEngine,
  isRemoteEngine,
  listInstalledModelNames,
  needsEngineOnboarding,
  normalizeStoredEngine,
  pickPreferredOllamaModel,
  PRIMARY_READING_API_URL,
  resolveReadingApiBaseUrl,
  resolveReadingApiBaseUrls,
  shouldUseRemoteConversion
} from "../src/default-settings.js";

const sampleTags = {
  models: [{ name: "qwen2.5:14b" }, { name: "llama3.2:latest" }]
};

const installed = listInstalledModelNames(sampleTags);

if (!installed.includes("qwen2.5:14b")) {
  throw new Error("listInstalledModelNames failed");
}

if (pickPreferredOllamaModel(installed, "qwen2.5:1.5b") !== "qwen2.5:14b") {
  throw new Error("should pick installed qwen when configured model is missing");
}

if (pickPreferredOllamaModel(["gemma3:4b", "qwen2.5:14b"], "") !== "gemma3:4b") {
  throw new Error("should prefer gemma3:4b when installed");
}

if (pickPreferredOllamaModel(["gemma3:4b", "gemma3n:e4b"], "") !== "gemma3n:e4b") {
  throw new Error("should prefer gemma3n:e4b (lightest) when installed");
}

if (pickPreferredOllamaModel(installed, "qwen2.5:14b") !== "qwen2.5:14b") {
  throw new Error("should keep configured model when installed");
}

if (pickPreferredOllamaModel([], "qwen2.5:14b") !== null) {
  throw new Error("empty list should return null");
}

if (!isLlmEngine("ollama") || !isLlmEngine("gemini-nano") || isLlmEngine("hybrid")) {
  throw new Error("isLlmEngine mismatch");
}

if (!isReadingApiEngine("reading-api") || isReadingApiEngine("kuromoji")) {
  throw new Error("isReadingApiEngine mismatch");
}

if (
  !isRemoteEngine("reading-api") ||
  !isRemoteEngine("ollama") ||
  isRemoteEngine("kuromoji")
) {
  throw new Error("isRemoteEngine mismatch");
}

if (normalizeStoredEngine("reading-api") !== "reading-api") {
  throw new Error("reading-api must stay as opt-in engine");
}
if (normalizeStoredEngine("ollama") !== "ollama") {
  throw new Error("ollama must stay selectable (explicit opt-in)");
}
if (normalizeStoredEngine("gemini-nano") !== "gemini-nano") {
  throw new Error("gemini-nano must stay selectable (explicit opt-in)");
}
if (normalizeStoredEngine("sudachi") !== "hybrid") {
  throw new Error("sudachi must migrate to hybrid");
}
if (normalizeStoredEngine("hybrid") !== "hybrid") {
  throw new Error("hybrid must stay hybrid");
}

if (shouldUseRemoteConversion({ engine: "kuromoji" })) {
  throw new Error("kuromoji must stay local");
}
if (shouldUseRemoteConversion({ engine: "hybrid" })) {
  throw new Error("hybrid must stay local");
}
if (!shouldUseRemoteConversion({ engine: "ollama" })) {
  throw new Error("ollama selected explicitly must use remote conversion");
}
if (!shouldUseRemoteConversion({ engine: "gemini-nano" })) {
  throw new Error("gemini-nano selected explicitly must use remote conversion");
}
if (
  !shouldUseRemoteConversion({ engine: "reading-api" }) ||
  !shouldUseRemoteConversion({
    engine: "reading-api",
    readingApiUrl: "http://127.0.0.1:8765"
  })
) {
  throw new Error("reading-api opt-in must use remote conversion");
}

if (
  resolveReadingApiBaseUrl({ engine: "reading-api", readingApiUrl: "" }) !==
  PRIMARY_READING_API_URL.replace(/\/+$/, "")
) {
  throw new Error("reading-api with empty URL must fall back to the primary public API");
}
if (
  resolveReadingApiBaseUrl({
    engine: "reading-api",
    readingApiUrl: "http://127.0.0.1:8765/"
  }) !== "http://127.0.0.1:8765"
) {
  throw new Error("explicit readingApiUrl must win");
}
if (resolveReadingApiBaseUrl({ engine: "kuromoji", readingApiUrl: "" }) !== "") {
  throw new Error("local engines must not imply public API");
}

if (DEFAULT_SETTINGS.learningInboxEnabled !== true) {
  throw new Error("learningInboxEnabled should default to true (opt-out model)");
}

if (DEFAULT_SETTINGS.contributionEnabled !== false) {
  throw new Error("contributionEnabled should default to false (opt-in)");
}
if (DEFAULT_SETTINGS.contributionPromptSeen !== false) {
  throw new Error("contributionPromptSeen should default to false");
}

if (DEFAULT_SETTINGS.sharedPackEnabled !== true) {
  throw new Error("sharedPackEnabled should default to true");
}

if (DEFAULT_SETTINGS.engine !== "kuromoji") {
  throw new Error("default engine must remain kuromoji (local)");
}

if (DEFAULT_SETTINGS.engineOnboardingDone !== false) {
  throw new Error("engine onboarding must start incomplete");
}

if (!needsEngineOnboarding({}) || !needsEngineOnboarding({ engineOnboardingDone: false })) {
  throw new Error("needsEngineOnboarding should be true until done");
}

if (needsEngineOnboarding({ engineOnboardingDone: true })) {
  throw new Error("needsEngineOnboarding should be false after done");
}

if (ONBOARDING_ENGINE_ACCURACY !== "reading-api" || ONBOARDING_ENGINE_PRIVACY !== "kuromoji") {
  throw new Error("onboarding engines must map to reading-api / kuromoji");
}

// 読み API の候補順: 公開 API は本命（Pro 常時起動）→予備（Render）、
// ユーザー指定 URL があればそれだけを使う
{
  const bases = resolveReadingApiBaseUrls({ engine: "reading-api" });
  if (
    bases.length !== 2 ||
    bases[0] !== PRIMARY_READING_API_URL ||
    bases[1] !== PUBLIC_READING_API_URL
  ) {
    throw new Error(`public reading API bases out of order: ${bases}`);
  }
  if (resolveReadingApiBaseUrl({ engine: "reading-api" }) !== PRIMARY_READING_API_URL) {
    throw new Error("primary base should be the always-on Pro engine");
  }
  const custom = resolveReadingApiBaseUrls({
    engine: "reading-api",
    readingApiUrl: "https://example.com/"
  });
  if (custom.length !== 1 || custom[0] !== "https://example.com") {
    throw new Error(`custom URL should be the only base: ${custom}`);
  }
  if (resolveReadingApiBaseUrls({ engine: "kuromoji" }).length !== 0) {
    throw new Error("local engine should have no reading API bases");
  }
}

console.log("Default settings tests passed.");
