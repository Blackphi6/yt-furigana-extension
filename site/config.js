/* Public site config (GitHub Pages). */
window.YT_FURIGANA_SITE = {
  /**
   * 公開読み API の本命（自宅 Pro の常時起動エンジン、Cloudflare Tunnel 経由）。
   * 時間制限のある無料枠に依存しない。落ちている時は予備へ自動で切り替わる。
   */
  readingApiUrl: "https://furigana.maple-manga.com",
  /**
   * 予備の読み API（Render · free Web Service）。
   * 普段はスリープしていてよく、切り替わった時にクライアント側の
   * リトライが起こす。Render の月750時間の枠は予備の待機では消費しない。
   */
  readingApiFallbackUrl: "https://yt-furigana-readings.onrender.com",
  /**
   * 字幕書き出しが呼び出す拡張 ID の候補（先頭から順に試す）。
   * 1) Chrome Web Store 版  2) 開発者のローカル読み込み版（このマシンの既定）
   * ページ上の「拡張 ID」欄があればそちらを最優先する。
   */
  extensionId: "jpadpjpenggobbpdaclmlklajoihmgjh",
  extensionIds: [
    "jpadpjpenggobbpdaclmlklajoihmgjh",
    "eabmmgidjadifakdmjlcpapinmijeefb"
  ],
  /** Chrome Web Store 公開後に差し替え。空ならインストールページを使う */
  chromeStoreUrl: "",
  /** ライブチャット向け別拡張 */
  superchatChromeStoreUrl:
    "https://chromewebstore.google.com/detail/yt-live-chat-furigana/knhbpggekokgodfgbofpnppnjjmicami",
  superchatUrl: "https://blackphi6.github.io/yt-furigana-extension/superchat.html",
  installUrl: "https://blackphi6.github.io/yt-furigana-extension/install.html",
  siteUrl: "https://blackphi6.github.io/yt-furigana-extension",
  sponsorsUrl: "https://github.com/sponsors/Blackphi6",
  githubUrl: "https://github.com/Blackphi6/yt-furigana-extension",
  releaseZipUrl:
    "https://github.com/Blackphi6/yt-furigana-extension/releases/latest",
};
