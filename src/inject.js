(function () {
  "use strict";

  const host = location.hostname || "";
  if (!host.endsWith("youtube.com")) return;
  if (window.__YT_DESKTOP_ENHANCED__) return;
  window.__YT_DESKTOP_ENHANCED__ = true;

  const APP_VERSION = "1.2.1";
  const LOG_PREFIX = "[YT-Desktop]";
  function dbg(...args) {
    try {
      console.log(LOG_PREFIX, ...args);
    } catch (_) {}
  }

  // Safe DOM helper (NO innerHTML anywhere — YouTube enforces Trusted Types!)
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (k === "class") node.className = v;
        else if (k === "text") node.textContent = v;
        else if (k === "style" && typeof v === "string") node.style.cssText = v;
        else node.setAttribute(k, v);
      }
    }
    if (children) {
      for (const c of children) {
        if (c) node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
      }
    }
    return node;
  }

  function svgEl(tag, attrs, children) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        node.setAttribute(k, String(v));
      }
    }
    if (children) {
      for (const c of children) {
        if (c) node.appendChild(c);
      }
    }
    return node;
  }

  function createPlayIconSvg(width, height) {
    return svgEl(
      "svg",
      {
        viewBox: "0 0 28 20",
        width: width,
        height: height,
        "aria-hidden": "true",
        style: "display:block;flex-shrink:0;",
      },
      [
        svgEl("path", {
          fill: "#FF0000",
          d: "M27.4 3.1a3.5 3.5 0 0 0-2.5-2.5C22.7 0 14 0 14 0S5.3 0 3.1.6A3.5 3.5 0 0 0 .6 3.1C0 5.3 0 10 0 10s0 4.7.6 6.9a3.5 3.5 0 0 0 2.5 2.5C5.3 20 14 20 14 20s8.7 0 10.9-.6a3.5 3.5 0 0 0 2.5-2.5C28 14.7 28 10 28 10s0-4.7-.6-6.9z",
        }),
        svgEl("path", {
          fill: "#FFFFFF",
          d: "M11.2 14.3L18.4 10l-7.2-4.3v8.6z",
        }),
      ]
    );
  }

  // =========================================================================
  // 0. Settings (persisted in localStorage)
  // =========================================================================
  const SETTINGS_KEY = "yt_desktop_settings_v1";
  const DEFAULT_SETTINGS = {
    adblock: true,
    sponsorblock: true,
    returnDislike: true,
    premiumLogo: true,
  };

  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        return Object.assign({}, DEFAULT_SETTINGS, JSON.parse(raw));
      }
    } catch (_) {}
    return Object.assign({}, DEFAULT_SETTINGS);
  }

  function saveSettings(next) {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    } catch (_) {}
  }

  const settings = loadSettings();

  // =========================================================================
  // 1. CSS (Base UI + AdBlock)
  // =========================================================================
  const BASE_UI_CSS = `
    #ytd-sb-toast {
      position: fixed;
      right: 24px;
      bottom: 84px;
      z-index: 2147483645;
      background: rgba(18, 18, 18, 0.94);
      color: #fff;
      font-family: "Roboto", "Segoe UI", Arial, sans-serif;
      font-size: 13px;
      font-weight: 500;
      padding: 10px 14px;
      border-radius: 8px;
      border-left: 4px solid #00d400;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.5);
      opacity: 0;
      transform: translateY(8px);
      transition: opacity 0.2s ease, transform 0.2s ease;
      pointer-events: none;
    }
    #ytd-sb-toast.visible {
      opacity: 1;
      transform: translateY(0);
    }
    .ytd-sb-segment-bar {
      position: absolute;
      top: 0;
      height: 100%;
      z-index: 34;
      opacity: 0.8;
      pointer-events: none;
    }

    /* Premium logo */
    html.yt-desktop-premium-logo ytd-topbar-logo-renderer #country-code,
    html.yt-desktop-premium-logo ytd-masthead #country-code {
      display: none !important;
    }
    html.yt-desktop-premium-logo ytd-topbar-logo-renderer a#logo ytd-logo > *:not(.ytd-premium-custom-logo),
    html.yt-desktop-premium-logo ytd-topbar-logo-renderer a#logo yt-icon#logo-icon,
    html.yt-desktop-premium-logo ytd-topbar-logo-renderer a#logo #logo-icon,
    html.yt-desktop-premium-logo ytd-topbar-logo-renderer a#logo svg#yt-logo-svg {
      display: none !important;
    }
    .ytd-premium-custom-logo {
      display: inline-flex !important;
      align-items: center !important;
      gap: 4px !important;
      height: 20px !important;
      padding: 0 12px 0 0 !important;
      user-select: none !important;
      text-decoration: none !important;
      vertical-align: middle !important;
    }
    .ytd-premium-custom-logo .ytp-logo-text {
      font-family: "YouTube Sans", "Roboto", "Segoe UI", Arial, sans-serif !important;
      font-size: 19px !important;
      font-weight: 700 !important;
      letter-spacing: -0.6px !important;
      line-height: 1 !important;
      color: #0f0f0f !important;
      white-space: nowrap !important;
    }
    html[dark] .ytd-premium-custom-logo .ytp-logo-text {
      color: #f1f1f1 !important;
    }

    /* Return YouTube Dislike */
    #ytd-ryd-count {
      display: inline-block;
      margin-left: 6px;
      font-size: 14px;
      font-weight: 500;
      line-height: 1;
      vertical-align: middle;
      white-space: nowrap;
      color: inherit;
    }

    /* Right-click menu */
    #yt-desktop-ctx-menu {
      position: fixed;
      z-index: 2147483646;
      min-width: 190px;
      background: #212121;
      color: #f1f1f1;
      border: 1px solid rgba(255, 255, 255, 0.16);
      border-radius: 10px;
      padding: 6px;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.6);
      font-family: "Roboto", "Segoe UI", Arial, sans-serif;
      font-size: 13px;
      display: none;
      user-select: none;
    }
    #yt-desktop-ctx-menu.open {
      display: block;
    }
    #yt-desktop-ctx-menu .ctx-item {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 12px;
      border-radius: 6px;
      cursor: pointer;
      color: #f1f1f1;
    }
    #yt-desktop-ctx-menu .ctx-item:hover {
      background: rgba(255, 255, 255, 0.14);
    }
    #yt-desktop-ctx-menu .ctx-sep {
      height: 1px;
      background: rgba(255, 255, 255, 0.12);
      margin: 5px 6px;
    }

    /* Settings modal */
    #yt-desktop-settings-backdrop {
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      background: rgba(0, 0, 0, 0.65);
      display: none;
      align-items: center;
      justify-content: center;
      font-family: "Roboto", "Segoe UI", Arial, sans-serif;
      backdrop-filter: blur(2px);
    }
    #yt-desktop-settings-backdrop.open {
      display: flex;
    }
    #yt-desktop-settings-modal {
      width: 420px;
      max-width: calc(100vw - 32px);
      background: #1a1a1a;
      color: #f1f1f1;
      border: 1px solid rgba(255, 255, 255, 0.14);
      border-radius: 14px;
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.7);
      overflow: hidden;
    }
    #yt-desktop-settings-modal .ytds-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 16px 20px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    }
    #yt-desktop-settings-modal .ytds-title {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 16px;
      font-weight: 600;
    }
    #yt-desktop-settings-modal .ytds-close {
      background: transparent;
      border: none;
      color: #aaa;
      font-size: 22px;
      line-height: 1;
      cursor: pointer;
      padding: 2px 6px;
      border-radius: 6px;
    }
    #yt-desktop-settings-modal .ytds-close:hover {
      background: rgba(255, 255, 255, 0.1);
      color: #fff;
    }
    #yt-desktop-settings-modal .ytds-body {
      padding: 8px 20px 14px;
    }
    #yt-desktop-settings-modal .ytds-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 13px 0;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    }
    #yt-desktop-settings-modal .ytds-row:last-child {
      border-bottom: none;
    }
    #yt-desktop-settings-modal .ytds-label {
      font-size: 14px;
      font-weight: 500;
      color: #f1f1f1;
    }
    #yt-desktop-settings-modal .ytds-desc {
      font-size: 12px;
      color: #9aa0a6;
      margin-top: 3px;
    }
    #yt-desktop-settings-modal .ytds-switch {
      position: relative;
      display: inline-block;
      width: 42px;
      height: 24px;
      flex-shrink: 0;
      cursor: pointer;
    }
    #yt-desktop-settings-modal .ytds-switch input {
      opacity: 0;
      width: 0;
      height: 0;
    }
    #yt-desktop-settings-modal .ytds-slider {
      position: absolute;
      inset: 0;
      background-color: #444;
      border-radius: 24px;
      transition: background-color 0.18s ease;
    }
    #yt-desktop-settings-modal .ytds-slider::before {
      content: "";
      position: absolute;
      height: 18px;
      width: 18px;
      left: 3px;
      bottom: 3px;
      background-color: #fff;
      border-radius: 50%;
      transition: transform 0.18s ease;
    }
    #yt-desktop-settings-modal input:checked + .ytds-slider {
      background-color: #ff0000;
    }
    #yt-desktop-settings-modal input:checked + .ytds-slider::before {
      transform: translateX(18px);
    }
    #yt-desktop-settings-modal .ytds-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 12px 20px;
      background: rgba(255, 255, 255, 0.03);
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      font-size: 12px;
      color: #888;
    }
    #yt-desktop-settings-modal .ytds-btn {
      background: #ff0000;
      color: #fff;
      border: none;
      border-radius: 8px;
      padding: 7px 16px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
    }
    #yt-desktop-settings-modal .ytds-btn:hover {
      background: #cc0000;
    }
  `;

  const ADBLOCK_CSS = `
    #masthead-ad,
    #player-ads,
    #offer-module,
    #shorts-ad,
    ytd-ad-slot-renderer,
    ytd-banner-promo-renderer,
    ytd-statement-banner-renderer,
    ytd-in-feed-ad-layout-renderer,
    ytd-display-ad-renderer,
    ytd-promoted-sparkles-web-renderer,
    ytd-promoted-sparkles-text-search-renderer,
    ytd-promoted-video-renderer,
    ytd-compact-promoted-video-renderer,
    ytd-companion-slot-renderer,
    ytd-action-companion-ad-renderer,
    ytd-player-legacy-desktop-watch-ads-renderer,
    ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"],
    ytd-rich-item-renderer:has(ytd-ad-slot-renderer),
    ytd-rich-item-renderer:has(ytd-in-feed-ad-layout-renderer),
    ytd-rich-section-renderer:has(ytd-statement-banner-renderer),
    ytd-rich-section-renderer:has(ytd-banner-promo-renderer),
    ytd-video-masthead-ad-v3-renderer,
    ytd-primetime-promo-renderer,
    ytd-mealbar-promo-renderer,
    yt-mealbar-promo-renderer,
    ytd-merch-shelf-renderer,
    ytd-brand-video-shelf-renderer,
    ytd-popup-container tp-yt-paper-dialog:has(ytd-enforcement-message-view-model),
    .ytp-ad-overlay-container,
    .ytp-ad-text-overlay,
    .ytp-ad-image-overlay,
    .ytp-ad-action-interstitial,
    .ytp-ad-player-overlay-instream-info,
    .ytp-featured-product,
    div#root.style-scope.ytd-display-ad-renderer,
    ytd-reel-video-renderer:has(ytd-ad-slot-renderer) {
      display: none !important;
      visibility: hidden !important;
      height: 0 !important;
      min-height: 0 !important;
      overflow: hidden !important;
      pointer-events: none !important;
    }
  `;

  function ensureBaseStyles() {
    if (document.getElementById("yt-desktop-base-styles")) return;
    const target = document.head || document.documentElement;
    if (!target) return;
    const style = document.createElement("style");
    style.id = "yt-desktop-base-styles";
    style.textContent = BASE_UI_CSS;
    target.appendChild(style);
  }

  function syncAdBlockStyle() {
    const existing = document.getElementById("yt-desktop-adblock-styles");
    if (settings.adblock) {
      if (!existing) {
        const target = document.head || document.documentElement;
        if (!target) return;
        const style = document.createElement("style");
        style.id = "yt-desktop-adblock-styles";
        style.textContent = ADBLOCK_CSS;
        target.appendChild(style);
      }
    } else if (existing) {
      existing.remove();
    }
  }

  // =========================================================================
  // 2. AdBlock: strip player JSON (fetch + XHR + ytInitialPlayerResponse)
  // =========================================================================
  function stripAdsFromObject(obj) {
    if (!obj || typeof obj !== "object") return obj;
    try {
      if ("adPlacements" in obj) obj.adPlacements = [];
      if ("playerAds" in obj) obj.playerAds = [];
      if ("adSlots" in obj) obj.adSlots = [];
      if ("adBreakHeartbeatParams" in obj) delete obj.adBreakHeartbeatParams;
      if (obj.playerResponse && typeof obj.playerResponse === "object") {
        stripAdsFromObject(obj.playerResponse);
      }
    } catch (_) {}
    return obj;
  }

  // Hook ytInitialPlayerResponse assignment
  try {
    let _ytIPR = window.ytInitialPlayerResponse;
    if (_ytIPR) stripAdsFromObject(_ytIPR);
    Object.defineProperty(window, "ytInitialPlayerResponse", {
      configurable: true,
      get() {
        return _ytIPR;
      },
      set(val) {
        _ytIPR = settings.adblock ? stripAdsFromObject(val) : val;
      },
    });
  } catch (_) {}

  // Hook fetch
  try {
    const origFetch = window.fetch;
    if (typeof origFetch === "function") {
      window.fetch = async function (...args) {
        const res = await origFetch.apply(this, args);
        if (!settings.adblock) return res;
        try {
          const url = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
          if (url.includes("/youtubei/v1/player") || url.includes("/youtubei/v1/next")) {
            const clone = res.clone();
            const data = await clone.json();
            stripAdsFromObject(data);
            return new Response(JSON.stringify(data), {
              status: res.status,
              statusText: res.statusText,
              headers: res.headers,
            });
          }
        } catch (_) {}
        return res;
      };
    }
  } catch (_) {}

  // Hook XMLHttpRequest for player responses
  try {
    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url) {
      this.__ytd_url = typeof url === "string" ? url : "";
      return origOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function () {
      if (
        settings.adblock &&
        this.__ytd_url &&
        this.__ytd_url.includes("/youtubei/v1/player")
      ) {
        this.addEventListener("readystatechange", function () {
          if (this.readyState === 4 && this.responseText) {
            try {
              const data = JSON.parse(this.responseText);
              stripAdsFromObject(data);
              const cleaned = JSON.stringify(data);
              Object.defineProperty(this, "responseText", { value: cleaned });
              Object.defineProperty(this, "response", { value: cleaned });
            } catch (_) {}
          }
        });
      }
      return origSend.apply(this, arguments);
    };
  } catch (_) {}

  // Video ad skipper
  let savedMuted = null;
  let savedRate = null;
  let wasAdPlaying = false;

  const SKIP_SELECTORS = [
    ".ytp-skip-ad-button",
    ".ytp-ad-skip-button",
    ".ytp-ad-skip-button-modern",
    ".ytp-ad-skip-button-text",
    ".videoAdUiSkipButton",
    "button.ytp-ad-overlay-close-button",
    ".ytp-ad-skip-button-slot button",
  ];

  function forceClick(btn) {
    try {
      btn.click();
      btn.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      btn.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true }));
      btn.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    } catch (_) {}
  }

  function handleAds() {
    if (!settings.adblock) {
      if (wasAdPlaying) {
        const video = document.querySelector("video.html5-main-video") || document.querySelector("video");
        if (video) {
          if (savedMuted !== null) video.muted = savedMuted;
          if (savedRate !== null && savedRate > 0 && savedRate <= 4) video.playbackRate = savedRate;
        }
        wasAdPlaying = false;
        savedMuted = null;
        savedRate = null;
      }
      return;
    }

    for (const sel of SKIP_SELECTORS) {
      const btn = document.querySelector(sel);
      if (btn && btn.offsetParent !== null) {
        forceClick(btn);
      }
    }

    // Close anti-adblock popup if shown
    const enforcement = document.querySelector("ytd-enforcement-message-view-model");
    if (enforcement) {
      const dialog = enforcement.closest("tp-yt-paper-dialog");
      if (dialog) {
        const closeBtn = dialog.querySelector("#dismiss-button button, button[aria-label]");
        if (closeBtn) forceClick(closeBtn);
        else dialog.remove();
        document.querySelectorAll("tp-yt-iron-overlay-backdrop").forEach((b) => b.remove());
        const v = document.querySelector("video");
        if (v && v.paused) v.play().catch(() => {});
      }
    }

    const player = document.querySelector(".html5-video-player");
    const video = document.querySelector("video.html5-main-video") || document.querySelector("video");
    if (!player || !video) return;

    const adShowing =
      player.classList.contains("ad-showing") ||
      player.classList.contains("ad-interrupting") ||
      Boolean(document.querySelector(".ytp-ad-player-overlay, .ytp-ad-text"));

    if (adShowing) {
      if (!wasAdPlaying) {
        savedMuted = video.muted;
        savedRate = video.playbackRate;
        wasAdPlaying = true;
      }
      video.muted = true;
      video.playbackRate = 16;
      if (Number.isFinite(video.duration) && video.duration > 0 && video.currentTime < video.duration - 0.05) {
        video.currentTime = video.duration;
      }
    } else if (wasAdPlaying) {
      wasAdPlaying = false;
      if (savedMuted !== null) video.muted = savedMuted;
      if (savedRate !== null && savedRate > 0 && savedRate <= 4) video.playbackRate = savedRate;
      savedMuted = null;
      savedRate = null;
    }
  }

  // =========================================================================
  // 3. Shared Helpers
  // =========================================================================
  function getVideoId() {
    try {
      const url = new URL(location.href);
      const v = url.searchParams.get("v");
      if (v) return v;
      const shorts = url.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]{11})/);
      if (shorts) return shorts[1];
    } catch (_) {}
    return null;
  }

  let sbToastTimer = null;
  function showToast(text, color) {
    let toast = document.getElementById("ytd-sb-toast");
    if (!toast) {
      toast = el("div", { id: "ytd-sb-toast" });
      (document.body || document.documentElement).appendChild(toast);
    }
    toast.style.borderLeftColor = color || "#00d400";
    toast.textContent = text;
    toast.classList.add("visible");
    if (sbToastTimer) clearTimeout(sbToastTimer);
    sbToastTimer = setTimeout(() => toast.classList.remove("visible"), 2600);
  }

  // =========================================================================
  // 4. SponsorBlock
  // =========================================================================
  const SB_CATEGORIES = [
    "sponsor",
    "selfpromo",
    "interaction",
    "intro",
    "outro",
    "preview",
    "music_offtopic",
  ];
  const SB_COLORS = {
    sponsor: "#00d400",
    selfpromo: "#ffff00",
    interaction: "#cc00ff",
    intro: "#00ffff",
    outro: "#0202ed",
    preview: "#008fd6",
    music_offtopic: "#ff9900",
  };
  const SB_LABELS = {
    sponsor: "Sponsor",
    selfpromo: "Tanıtım",
    interaction: "Etkileşim hatırlatıcısı",
    intro: "İntro",
    outro: "Outro",
    preview: "Önizleme",
    music_offtopic: "Müzik dışı bölüm",
  };

  const sbCache = new Map();
  let sbCurrentVideoId = null;
  let sbSegments = [];
  let sbLastSkipKey = "";

  async function loadSponsorSegments(videoId) {
    if (!videoId || !settings.sponsorblock) {
      sbSegments = [];
      renderProgressMarkers();
      return;
    }
    if (sbCache.has(videoId)) {
      sbSegments = sbCache.get(videoId);
      renderProgressMarkers();
      return;
    }
    try {
      const cats = encodeURIComponent(JSON.stringify(SB_CATEGORIES));
      const apiUrl = `https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}&categories=${cats}`;
      const res = await fetch(apiUrl);
      if (res.status === 404) {
        sbCache.set(videoId, []);
        if (sbCurrentVideoId === videoId) sbSegments = [];
        renderProgressMarkers();
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      const segs = Array.isArray(data)
        ? data
            .filter((s) => Array.isArray(s.segment) && s.segment.length === 2)
            .map((s) => ({
              start: s.segment[0],
              end: s.segment[1],
              category: s.category || "sponsor",
              uuid: s.UUID || `${s.segment[0]}-${s.segment[1]}`,
            }))
        : [];
      sbCache.set(videoId, segs);
      if (sbCurrentVideoId === videoId) {
        sbSegments = segs;
        renderProgressMarkers();
      }
    } catch (_) {}
  }

  function renderProgressMarkers() {
    document.querySelectorAll(".ytd-sb-segment-bar").forEach((node) => node.remove());
    if (!settings.sponsorblock || !sbSegments.length) return;
    const video = document.querySelector("video.html5-main-video") || document.querySelector("video");
    const bar = document.querySelector(".ytp-progress-list");
    if (!video || !bar || !Number.isFinite(video.duration) || video.duration <= 0) return;

    for (const seg of sbSegments) {
      const startPct = Math.max(0, Math.min(100, (seg.start / video.duration) * 100));
      const endPct = Math.max(startPct, Math.min(100, (seg.end / video.duration) * 100));
      if (endPct - startPct < 0.2) continue;
      const marker = el("div", { class: "ytd-sb-segment-bar" });
      marker.style.left = `${startPct}%`;
      marker.style.width = `${endPct - startPct}%`;
      marker.style.backgroundColor = SB_COLORS[seg.category] || "#00d400";
      bar.appendChild(marker);
    }
  }

  function checkSponsorSkip() {
    if (!settings.sponsorblock || !sbSegments.length) return;
    const player = document.querySelector(".html5-video-player");
    if (player && (player.classList.contains("ad-showing") || player.classList.contains("ad-interrupting"))) {
      return;
    }
    const video = document.querySelector("video.html5-main-video") || document.querySelector("video");
    if (!video || video.paused || !Number.isFinite(video.currentTime)) return;

    const t = video.currentTime;
    for (const seg of sbSegments) {
      if (t >= seg.start && t < seg.end - 0.35) {
        const key = `${sbCurrentVideoId}:${seg.uuid}`;
        if (sbLastSkipKey === key) continue;
        sbLastSkipKey = key;
        video.currentTime = seg.end;
        showToast(`SponsorBlock: ${SB_LABELS[seg.category] || "Sponsor"} atlandı`, SB_COLORS[seg.category]);
        setTimeout(() => {
          if (sbLastSkipKey === key) sbLastSkipKey = "";
        }, 1500);
        break;
      }
    }
  }

  // =========================================================================
  // 5. Return YouTube Dislike
  // =========================================================================
  const rydCache = new Map();
  let rydCurrentVideoId = null;

  function formatCount(num) {
    if (!Number.isFinite(num) || num < 0) return "";
    if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1).replace(/\.0$/, "").replace(".", ",")} Mr`;
    if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, "").replace(".", ",")} Mn`;
    if (num >= 10_000) return `${Math.round(num / 1_000)} B`;
    if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, "").replace(".", ",")} B`;
    return String(num);
  }

  function findDislikeButton() {
    const selectors = [
      "ytd-watch-metadata dislike-button-view-model button",
      "dislike-button-view-model button",
      "#segmented-dislike-button button",
      "ytd-segmented-like-dislike-button-renderer button[aria-label*='dislike' i]",
      "ytd-segmented-like-dislike-button-renderer button[aria-label*='beğenme' i]",
    ];
    for (const sel of selectors) {
      const btn = document.querySelector(sel);
      if (btn) return btn;
    }
    return null;
  }

  function applyDislikeCount(count) {
    const existing = document.getElementById("ytd-ryd-count");
    if (!settings.returnDislike || count == null) {
      if (existing) existing.remove();
      return;
    }
    const btn = findDislikeButton();
    if (!btn) return;
    let span = btn.querySelector("#ytd-ryd-count");
    if (!span) {
      span = el("span", { id: "ytd-ryd-count" });
      btn.appendChild(span);
    }
    const formatted = formatCount(count);
    if (span.textContent !== formatted) {
      span.textContent = formatted;
    }
    btn.style.width = "auto";
    btn.style.paddingLeft = "12px";
    btn.style.paddingRight = "14px";
    btn.setAttribute("title", `Beğenmeme sayısı: ${count.toLocaleString("tr-TR")}`);
  }

  async function loadDislikes(videoId) {
    if (!videoId || !settings.returnDislike) {
      applyDislikeCount(null);
      return;
    }
    if (rydCache.has(videoId)) {
      applyDislikeCount(rydCache.get(videoId));
      return;
    }
    try {
      const res = await fetch(`https://returnyoutubedislikeapi.com/votes?videoId=${encodeURIComponent(videoId)}`);
      if (!res.ok) return;
      const data = await res.json();
      if (typeof data.dislikes === "number") {
        rydCache.set(videoId, data.dislikes);
        if (rydCurrentVideoId === videoId) {
          applyDislikeCount(data.dislikes);
        }
      }
    } catch (_) {}
  }

  function onVideoChanged() {
    const vid = getVideoId();
    if (vid !== sbCurrentVideoId) {
      sbCurrentVideoId = vid;
      sbSegments = [];
      sbLastSkipKey = "";
      renderProgressMarkers();
      loadSponsorSegments(vid);
    } else {
      renderProgressMarkers();
    }

    if (vid !== rydCurrentVideoId) {
      rydCurrentVideoId = vid;
      applyDislikeCount(null);
      loadDislikes(vid);
    } else if (vid && settings.returnDislike && rydCache.has(vid)) {
      applyDislikeCount(rydCache.get(vid));
    } else if (!settings.returnDislike) {
      applyDislikeCount(null);
    }
  }

  // =========================================================================
  // 6. YouTube Premium Logo (100% Trusted Types safe)
  // =========================================================================
  function syncPremiumLogo() {
    const html = document.documentElement;
    if (!html) return;

    if (settings.premiumLogo) {
      html.classList.add("yt-desktop-premium-logo");
      const anchors = document.querySelectorAll("ytd-topbar-logo-renderer a#logo, ytd-masthead a#logo");
      anchors.forEach((a) => {
        if (a.querySelector(".ytd-premium-custom-logo")) return;
        const logoNode = el(
          "span",
          { class: "ytd-premium-custom-logo", "aria-label": "YouTube Premium" },
          [createPlayIconSvg(28, 20), el("span", { class: "ytp-logo-text", text: "Premium" })]
        );
        const ytdLogo = a.querySelector("ytd-logo");
        if (ytdLogo) ytdLogo.appendChild(logoNode);
        else a.appendChild(logoNode);
        a.setAttribute("title", "YouTube Premium");
      });
    } else {
      html.classList.remove("yt-desktop-premium-logo");
      document.querySelectorAll(".ytd-premium-custom-logo").forEach((node) => node.remove());
    }
  }

  // =========================================================================
  // 7. Right-Click Context Menu & Settings Modal (100% Trusted Types safe)
  // =========================================================================
  const settingInputs = {};

  function applyAllSettings() {
    safeRun(syncAdBlockStyle);
    safeRun(syncPremiumLogo);
    safeRun(renderProgressMarkers);
    if (settings.sponsorblock && sbCurrentVideoId && !sbCache.has(sbCurrentVideoId)) {
      loadSponsorSegments(sbCurrentVideoId);
    }
    if (settings.returnDislike && rydCurrentVideoId) {
      if (rydCache.has(rydCurrentVideoId)) applyDislikeCount(rydCache.get(rydCurrentVideoId));
      else loadDislikes(rydCurrentVideoId);
    } else {
      applyDislikeCount(null);
    }
    safeRun(handleAds);
  }

  function createToggleRow(key, label, desc) {
    const input = el("input", { type: "checkbox", "data-setting": key });
    input.checked = Boolean(settings[key]);
    input.addEventListener("change", () => {
      settings[key] = input.checked;
      saveSettings(settings);
      applyAllSettings();
    });
    settingInputs[key] = input;

    return el("div", { class: "ytds-row" }, [
      el("div", null, [
        el("div", { class: "ytds-label", text: label }),
        el("div", { class: "ytds-desc", text: desc }),
      ]),
      el("label", { class: "ytds-switch" }, [input, el("span", { class: "ytds-slider" })]),
    ]);
  }

  function ensureSettingsModal() {
    let backdrop = document.getElementById("yt-desktop-settings-backdrop");
    if (backdrop) return backdrop;

    const closeBtn = el("button", { class: "ytds-close", title: "Kapat", text: "×" });
    const doneBtn = el("button", { class: "ytds-btn", text: "Tamam" });

    const modal = el(
      "div",
      { id: "yt-desktop-settings-modal", role: "dialog", "aria-modal": "true", "aria-label": "Youtube Ayarları" },
      [
        el("div", { class: "ytds-header" }, [
          el("div", { class: "ytds-title" }, [createPlayIconSvg(24, 17), el("span", { text: "Youtube Ayarları" })]),
          closeBtn,
        ]),
        el("div", { class: "ytds-body" }, [
          createToggleRow("adblock", "AdBlock (Reklam Engelleme)", "Banner, akış ve video içi reklamları gizler/atlar"),
          createToggleRow("sponsorblock", "SponsorBlock", "Sponsor, intro, outro ve tanıtım bölümlerini atlar"),
          createToggleRow("returnDislike", "Return YouTube Dislike", "Videolardaki beğenmeme sayısını geri getirir"),
          createToggleRow("premiumLogo", "YouTube Premium Logosu", "Üst sol köşedeki logoyu Premium logosuyla değiştirir"),
        ]),
        el("div", { class: "ytds-footer" }, [
          el("span", { text: `Youtube Desktop v${APP_VERSION}` }),
          doneBtn,
        ]),
      ]
    );

    backdrop = el("div", { id: "yt-desktop-settings-backdrop" }, [modal]);
    const close = () => backdrop.classList.remove("open");
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close();
    });
    closeBtn.addEventListener("click", close);
    doneBtn.addEventListener("click", close);

    (document.body || document.documentElement).appendChild(backdrop);
    return backdrop;
  }

  function openSettingsModal() {
    ensureBaseStyles();
    const backdrop = ensureSettingsModal();
    for (const key of Object.keys(settingInputs)) {
      settingInputs[key].checked = Boolean(settings[key]);
    }
    backdrop.classList.add("open");
  }

  window.__YT_DESKTOP_OPEN_SETTINGS__ = openSettingsModal;

  function ensureContextMenu() {
    let menu = document.getElementById("yt-desktop-ctx-menu");
    if (menu) return menu;

    const makeItem = (icon, label, onClick) => {
      const item = el("div", { class: "ctx-item" }, [el("span", { text: icon }), el("span", { text: label })]);
      item.addEventListener("click", () => {
        menu.classList.remove("open");
        onClick();
      });
      return item;
    };

    menu = el("div", { id: "yt-desktop-ctx-menu" }, [
      makeItem("⚙", "Ayarlar", openSettingsModal),
      el("div", { class: "ctx-sep" }),
      makeItem("←", "Geri", () => history.back()),
      makeItem("→", "İleri", () => history.forward()),
      makeItem("↻", "Yenile", () => location.reload()),
    ]);

    (document.body || document.documentElement).appendChild(menu);
    return menu;
  }

  function hideContextMenu() {
    const menu = document.getElementById("yt-desktop-ctx-menu");
    if (menu) menu.classList.remove("open");
  }

  // Capture phase so YouTube cannot swallow right-click
  window.addEventListener(
    "contextmenu",
    (e) => {
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || (e.target && e.target.isContentEditable)) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      ensureBaseStyles();
      const menu = ensureContextMenu();
      menu.classList.add("open");
      const rect = menu.getBoundingClientRect();
      const x = Math.min(e.clientX, window.innerWidth - rect.width - 8);
      const y = Math.min(e.clientY, window.innerHeight - rect.height - 8);
      menu.style.left = `${Math.max(8, x)}px`;
      menu.style.top = `${Math.max(8, y)}px`;
    },
    true
  );

  window.addEventListener("click", (e) => {
    const menu = document.getElementById("yt-desktop-ctx-menu");
    if (menu && !menu.contains(e.target)) {
      menu.classList.remove("open");
    }
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideContextMenu();
      const backdrop = document.getElementById("yt-desktop-settings-backdrop");
      if (backdrop) backdrop.classList.remove("open");
    } else if (e.ctrlKey && e.key === ",") {
      e.preventDefault();
      openSettingsModal();
    }
  });
  window.addEventListener("scroll", hideContextMenu, true);

  // =========================================================================
  // Boot & Fault-Isolated Loops
  // =========================================================================
  function safeRun(fn) {
    try {
      fn();
    } catch (err) {
      dbg("error:", err);
    }
  }

  function tick() {
    safeRun(ensureBaseStyles);
    safeRun(syncAdBlockStyle);
    safeRun(syncPremiumLogo);
    safeRun(handleAds);
    safeRun(checkSponsorSkip);
    safeRun(onVideoChanged);
  }

  safeRun(ensureBaseStyles);
  safeRun(syncAdBlockStyle);

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", tick, { once: true });
  } else {
    tick();
  }

  window.addEventListener("yt-navigate-finish", () => setTimeout(tick, 150));
  window.addEventListener("popstate", () => setTimeout(tick, 150));

  setInterval(() => {
    safeRun(handleAds);
    safeRun(checkSponsorSkip);
  }, 150);

  setInterval(() => {
    safeRun(ensureBaseStyles);
    safeRun(syncAdBlockStyle);
    safeRun(syncPremiumLogo);
    safeRun(onVideoChanged);
  }, 1000);

  dbg(`loaded v${APP_VERSION} (Trusted Types safe)`);
})();
