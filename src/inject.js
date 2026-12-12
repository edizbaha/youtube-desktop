(function () {
  "use strict";

  const host = location.hostname || "";
  if (!host.endsWith("youtube.com")) return;
  if (window.__YT_DESKTOP_ENHANCED__) return;
  window.__YT_DESKTOP_ENHANCED__ = true;

  // =========================================================================
  // 1. AdBlock CSS (hide banners, feed ads, overlays, promo slots)
  // =========================================================================
  const ADBLOCK_CSS = `
    #masthead-ad,
    #player-ads,
    #offer-module,
    ytd-ad-slot-renderer,
    ytd-banner-promo-renderer,
    ytd-statement-banner-renderer,
    ytd-in-feed-ad-layout-renderer,
    ytd-display-ad-renderer,
    ytd-promoted-sparkles-web-renderer,
    ytd-promoted-sparkles-text-search-renderer,
    ytd-promoted-video-renderer,
    ytd-companion-slot-renderer,
    ytd-action-companion-ad-renderer,
    ytd-player-legacy-desktop-watch-ads-renderer,
    ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"],
    ytd-rich-item-renderer:has(ytd-ad-slot-renderer),
    ytd-rich-section-renderer:has(ytd-statement-banner-renderer),
    ytd-rich-section-renderer:has(ytd-banner-promo-renderer),
    ytd-video-masthead-ad-v3-renderer,
    ytd-primetime-promo-renderer,
    ytd-mealbar-promo-renderer,
    yt-mealbar-promo-renderer,
    ytd-popup-container tp-yt-paper-dialog:has(ytd-enforcement-message-view-model),
    .ytp-ad-overlay-container,
    .ytp-ad-text-overlay,
    .ytp-ad-image-overlay,
    .ytp-ad-action-interstitial,
    .ytp-featured-product,
    .ytd-merch-shelf-renderer,
    ytd-merch-shelf-renderer,
    div#root.style-scope.ytd-display-ad-renderer {
      display: none !important;
      visibility: hidden !important;
      height: 0 !important;
      min-height: 0 !important;
      overflow: hidden !important;
      pointer-events: none !important;
    }

    /* SponsorBlock toast & progress markers */
    #ytd-sb-toast {
      position: fixed;
      right: 24px;
      bottom: 84px;
      z-index: 999999;
      background: rgba(18, 18, 18, 0.92);
      color: #fff;
      font-family: "Roboto", "Segoe UI", Arial, sans-serif;
      font-size: 13px;
      font-weight: 500;
      padding: 10px 14px;
      border-radius: 8px;
      border-left: 4px solid #00d400;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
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
      opacity: 0.78;
      pointer-events: none;
    }

    /* Premium logo alignment */
    ytd-topbar-logo-renderer a#logo,
    ytd-logo {
      display: inline-flex !important;
      align-items: center !important;
    }
    ytd-topbar-logo-renderer #country-code {
      display: none !important;
    }
    .ytd-premium-custom-logo {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 20px;
      padding: 18px 14px 18px 16px;
      user-select: none;
      text-decoration: none;
    }
    .ytd-premium-custom-logo .ytp-logo-text {
      font-family: "Roboto", "YouTube Sans", "Segoe UI", Arial, sans-serif;
      font-size: 19px;
      font-weight: 700;
      letter-spacing: -0.6px;
      line-height: 1;
      color: var(--yt-spec-text-primary, #0f0f0f);
    }
    html[dark] .ytd-premium-custom-logo .ytp-logo-text {
      color: #f1f1f1;
    }
  `;

  function injectStyles() {
    if (document.getElementById("yt-desktop-styles")) return;
    const target = document.head || document.documentElement;
    if (!target) return;
    const style = document.createElement("style");
    style.id = "yt-desktop-styles";
    style.textContent = ADBLOCK_CSS;
    target.appendChild(style);
  }

  // =========================================================================
  // 2. AdBlock Player JSON stripping (light & defensive)
  // =========================================================================
  function stripAdsFromJson(obj) {
    if (!obj || typeof obj !== "object") return obj;
    try {
      if ("adPlacements" in obj) obj.adPlacements = [];
      if ("playerAds" in obj) obj.playerAds = [];
      if ("adSlots" in obj) obj.adSlots = [];
      if ("adBreakHeartbeatParams" in obj) delete obj.adBreakHeartbeatParams;
    } catch (_) {}
    return obj;
  }

  try {
    const origFetch = window.fetch;
    if (typeof origFetch === "function") {
      window.fetch = async function (...args) {
        const res = await origFetch.apply(this, args);
        try {
          const url = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
          if (url.includes("/youtubei/v1/player")) {
            const clone = res.clone();
            const data = await clone.json();
            stripAdsFromJson(data);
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

  // Strip initial player response if present
  try {
    if (window.ytInitialPlayerResponse) {
      stripAdsFromJson(window.ytInitialPlayerResponse);
    }
  } catch (_) {}

  // =========================================================================
  // 3. AdBlock Skipper Loop
  // =========================================================================
  let savedMuted = null;
  let savedRate = null;
  let wasAdPlaying = false;

  const SKIP_SELECTORS = [
    ".ytp-skip-ad-button",
    ".ytp-ad-skip-button",
    ".ytp-ad-skip-button-modern",
    ".videoAdUiSkipButton",
    "button.ytp-ad-overlay-close-button",
  ];

  function handleAds() {
    try {
      // Click any visible skip / close buttons
      for (const sel of SKIP_SELECTORS) {
        const btn = document.querySelector(sel);
        if (btn && btn.offsetParent !== null) {
          btn.click();
        }
      }

      // Close anti-adblock dialog if shown
      const enforcement = document.querySelector("ytd-enforcement-message-view-model");
      if (enforcement) {
        const dialog = enforcement.closest("tp-yt-paper-dialog");
        if (dialog) {
          const closeBtn = dialog.querySelector("#dismiss-button button, button[aria-label]");
          if (closeBtn) closeBtn.click();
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
        player.classList.contains("ad-interrupting");

      if (adShowing) {
        if (!wasAdPlaying) {
          savedMuted = video.muted;
          savedRate = video.playbackRate;
          wasAdPlaying = true;
        }
        video.muted = true;
        if (Number.isFinite(video.duration) && video.duration > 0 && video.currentTime < video.duration - 0.1) {
          video.currentTime = video.duration;
        } else {
          video.playbackRate = 16;
        }
      } else if (wasAdPlaying) {
        wasAdPlaying = false;
        if (savedMuted !== null) video.muted = savedMuted;
        if (savedRate !== null && savedRate > 0 && savedRate <= 4) video.playbackRate = savedRate;
        savedMuted = null;
        savedRate = null;
      }
    } catch (_) {}
  }

  // =========================================================================
  // 4. SponsorBlock (https://sponsor.ajay.app)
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
  let sbToastTimer = null;

  function getVideoId() {
    const url = new URL(location.href);
    const v = url.searchParams.get("v");
    if (v) return v;
    const shorts = url.pathname.match(/^\/shorts\/([a-zA-Z0-9_-]{11})/);
    if (shorts) return shorts[1];
    return null;
  }

  function showToast(text, color) {
    let toast = document.getElementById("ytd-sb-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "ytd-sb-toast";
      (document.body || document.documentElement).appendChild(toast);
    }
    toast.style.borderLeftColor = color || "#00d400";
    toast.textContent = text;
    toast.classList.add("visible");
    if (sbToastTimer) clearTimeout(sbToastTimer);
    sbToastTimer = setTimeout(() => {
      toast.classList.remove("visible");
    }, 2600);
  }

  async function loadSponsorSegments(videoId) {
    if (!videoId) {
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
    document.querySelectorAll(".ytd-sb-segment-bar").forEach((el) => el.remove());
    if (!sbSegments.length) return;
    const video = document.querySelector("video.html5-main-video") || document.querySelector("video");
    const bar = document.querySelector(".ytp-progress-list");
    if (!video || !bar || !Number.isFinite(video.duration) || video.duration <= 0) return;

    for (const seg of sbSegments) {
      const startPct = Math.max(0, Math.min(100, (seg.start / video.duration) * 100));
      const endPct = Math.max(startPct, Math.min(100, (seg.end / video.duration) * 100));
      if (endPct - startPct < 0.2) continue;
      const el = document.createElement("div");
      el.className = "ytd-sb-segment-bar";
      el.style.left = `${startPct}%`;
      el.style.width = `${endPct - startPct}%`;
      el.style.backgroundColor = SB_COLORS[seg.category] || "#00d400";
      bar.appendChild(el);
    }
  }

  function checkSponsorSkip() {
    if (!sbSegments.length) return;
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
        const label = SB_LABELS[seg.category] || "Sponsor";
        showToast(`SponsorBlock: ${label} atlandı`, SB_COLORS[seg.category]);
        setTimeout(() => {
          if (sbLastSkipKey === key) sbLastSkipKey = "";
        }, 1500);
        break;
      }
    }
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
  }

  // =========================================================================
  // 5. YouTube Premium Logo Replacement
  // =========================================================================
  const PREMIUM_LOGO_HTML = `
    <span class="ytd-premium-custom-logo" aria-label="YouTube Premium">
      <svg viewBox="0 0 28 20" width="28" height="20" aria-hidden="true" style="display:block;flex-shrink:0;">
        <path fill="#FF0000" d="M27.4 3.1a3.5 3.5 0 0 0-2.5-2.5C22.7 0 14 0 14 0S5.3 0 3.1.6A3.5 3.5 0 0 0 .6 3.1C0 5.3 0 10 0 10s0 4.7.6 6.9a3.5 3.5 0 0 0 2.5 2.5C5.3 20 14 20 14 20s8.7 0 10.9-.6a3.5 3.5 0 0 0 2.5-2.5C28 14.7 28 10 28 10s0-4.7-.6-6.9z"/>
        <path fill="#FFFFFF" d="M11.2 14.3L18.4 10l-7.2-4.3v8.6z"/>
      </svg>
      <span class="ytp-logo-text">Premium</span>
    </span>
  `;

  function replaceWithPremiumLogo() {
    const logos = document.querySelectorAll("ytd-topbar-logo-renderer a#logo");
    logos.forEach((a) => {
      if (a.getAttribute("data-yt-premium-logo") === "1") return;
      a.setAttribute("data-yt-premium-logo", "1");
      a.setAttribute("title", "YouTube Premium");
      const inner = a.querySelector("ytd-logo");
      if (inner) {
        inner.innerHTML = PREMIUM_LOGO_HTML;
      } else {
        a.innerHTML = PREMIUM_LOGO_HTML;
      }
    });
  }

  // =========================================================================
  // Boot & Observers
  // =========================================================================
  function tick() {
    injectStyles();
    replaceWithPremiumLogo();
    handleAds();
    checkSponsorSkip();
    onVideoChanged();
  }

  injectStyles();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", tick, { once: true });
  } else {
    tick();
  }

  window.addEventListener("yt-navigate-finish", () => {
    setTimeout(tick, 150);
  });
  window.addEventListener("popstate", () => {
    setTimeout(tick, 150);
  });

  // Fast lightweight loop for ads & SponsorBlock
  setInterval(() => {
    handleAds();
    checkSponsorSkip();
  }, 350);

  // Slower check for logo / video id / progress markers
  setInterval(() => {
    injectStyles();
    replaceWithPremiumLogo();
    onVideoChanged();
  }, 1500);
})();
