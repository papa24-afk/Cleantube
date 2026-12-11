/**
 * CleanTube - Page Context (MAIN world) Script
 * Runs in YouTube's main window context with access to
 * the HTML5 movie_player API and native player methods.
 */

(function () {
  'use strict';

  const CLEAN_TUBE_BUILD = '1.1.33';
  if (window.__cleantube_injected === CLEAN_TUBE_BUILD) return;
  window.__cleantube_injected = CLEAN_TUBE_BUILD;

  let config = {
    enabled: true,
    autoSkip: true,
    fastForward: true
  };

  // ---------------------------------------------------------------------
  // Ad data pruning
  // YouTube ships its ads inside the player response (adPlacements,
  // playerAds, adSlots). Removing them before the player reads the
  // response means the ad is never scheduled, instead of being detected
  // and skipped once it is already playing. The response reaches the
  // player three ways: the inline ytInitialPlayerResponse on a full page
  // load, fetch() + Response.json() on in-app navigation, and JSON.parse.
  // ---------------------------------------------------------------------
  const AD_KEYS = ['adPlacements', 'playerAds', 'adSlots', 'adBreakHeartbeatParams'];
  window.__cleantube_pruned = window.__cleantube_pruned || 0;

  function pruneAdKeys(obj) {
    if (!obj || typeof obj !== 'object' || !config.enabled) return;
    let removed = false;
    for (const key of AD_KEYS) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        delete obj[key];
        removed = true;
      }
    }
    if (removed) window.__cleantube_pruned++;
  }

  function pruneAds(data) {
    try {
      if (!data || typeof data !== 'object') return data;
      pruneAdKeys(data);
      // /youtubei/v1/next and some page payloads nest the player response.
      if (data.playerResponse) pruneAdKeys(data.playerResponse);
      if (Array.isArray(data)) data.forEach((item) => item && item.playerResponse && pruneAdKeys(item.playerResponse));
    } catch (e) {}
    return data;
  }

  function disguise(wrapper, original) {
    try {
      Object.defineProperty(wrapper, 'toString', { value: () => original.toString(), configurable: true });
    } catch (e) {}
    return wrapper;
  }

  (function hookJsonParse() {
    const originalParse = JSON.parse;
    JSON.parse = disguise(function parse() {
      return pruneAds(originalParse.apply(this, arguments));
    }, originalParse);
  })();

  (function hookResponseJson() {
    if (typeof Response === 'undefined' || !Response.prototype.json) return;
    const originalJson = Response.prototype.json;
    Response.prototype.json = disguise(function json() {
      const promise = originalJson.apply(this, arguments);
      return (this.url && this.url.indexOf('/youtubei/') !== -1) ? promise.then(pruneAds) : promise;
    }, originalJson);
  })();

  (function hookInitialPlayerResponse() {
    // YouTube assigns `var ytInitialPlayerResponse = {...}` in an inline
    // script. A setter on window catches that assignment.
    let value = window.ytInitialPlayerResponse;
    pruneAds(value);
    try {
      Object.defineProperty(window, 'ytInitialPlayerResponse', {
        configurable: true,
        enumerable: true,
        get() { return value; },
        set(next) { value = pruneAds(next); }
      });
    } catch (e) {}
  })();

  let playbackState = null;
  let lastFallbackCheck = 0;
  let fallbackAdSeen = false;
  let playerObserver = null;
  let observedPlayer = null;

  function ensureAdShieldStyle() {
    if (document.getElementById('cleantube-ad-shield-style')) return;

    const style = document.createElement('style');
    style.id = 'cleantube-ad-shield-style';
    style.textContent = `
      #movie_player[data-cleantube-ad-active="true"] {
        visibility: visible !important;
        background: #000 !important;
        pointer-events: none !important;
      }
      #movie_player[data-cleantube-ad-active="true"] video,
      #movie_player[data-cleantube-ad-active="true"] .ytp-chrome-bottom,
      #movie_player[data-cleantube-ad-active="true"] .ytp-chrome-top {
        visibility: hidden !important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function getPlayer() {
    return document.getElementById('movie_player') || document.querySelector('.html5-video-player');
  }

  function getVideo() {
    return document.querySelector('#movie_player video.html5-main-video') ||
           document.querySelector('#movie_player video') ||
           document.querySelector('video');
  }

  function isAdActive() {
    const player = getPlayer();
    if (!player) return false;

    if (player.classList.contains('ad-showing') ||
           player.classList.contains('ad-interrupting') ||
           player.classList.contains('ytp-ad-overlay-open')) {
      return true;
    }

    // Fallback for player builds that expose ad UI before toggling the class.
    // It measures elements (forcing layout), so while no ad is found it runs
    // at most once a second; otherwise it would run up to ~10x/s during
    // normal playback and make page scrolling stutter.
    const now = Date.now();
    if (!fallbackAdSeen && now - lastFallbackCheck < 1000) return false;
    lastFallbackCheck = now;
    fallbackAdSeen = [
      '.ytp-ad-text',
      '.ytp-ad-badge',
      '.ytp-ad-preview-container',
      '.ytp-ad-persistent-progress-bar-container',
      '.ytp-ad-skip-button-modern',
      '.ytp-skip-ad-button'
    ].some((selector) => isVisible(player.querySelector(selector))) ||
      isVisible(player.querySelector('button[aria-label*="Skip" i], [role="button"][aria-label*="Skip" i]'));
    return fallbackAdSeen;
  }

  function isVisible(element) {
    if (!element) return false;
    const style = window.getComputedStyle(element);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function clickSkipButton() {
    if (!config.autoSkip) return;

    const selectors = [
      '.ytp-ad-skip-button-modern',
      '.ytp-skip-ad-button',
      '.ytp-ad-skip-button',
      '.ytp-ad-overlay-close-button',
      '[id^="skip-button:"] button'
    ];

    for (const selector of selectors) {
      const button = document.querySelector(selector);
      if (button && !button.disabled) {
        try { button.click(); } catch (e) {}
        return true;
      }
    }

    // YouTube occasionally renders the current skip control without one of
    // the stable class names. During a confirmed ad, use its user-facing
    // label as the final fallback.
    const player = getPlayer();
    if (player) {
      const controls = player.querySelectorAll('button, [role="button"], yt-button-renderer');
      for (const control of controls) {
        if (control.disabled) continue;
        const text = (control.textContent || '').trim().toLowerCase();
        const aria = (control.getAttribute('aria-label') || '').toLowerCase();
        if (text.includes('skip') || aria.includes('skip')) {
          try { control.click(); } catch (e) {}
          return true;
        }
      }
    }
    return false;
  }

  function tryNativeSkip() {
    if (!isAdActive()) return;

    const player = getPlayer();
    if (player && config.autoSkip && typeof player.skipAd === 'function') {
      try { player.skipAd(); } catch (e) {}
    }
    clickSkipButton();
  }

  function restorePlayback() {
    const video = playbackState && playbackState.video;
    if (video) {
      try {
        if (video.playbackRate > 4) {
          video.playbackRate = playbackState.rate || 1;
        }
        if (!playbackState.muted && video.muted) {
          video.muted = false;
        }
      } catch (e) {}
    }
    const player = getPlayer();
    if (player) player.removeAttribute('data-cleantube-ad-active');
    playbackState = null;
  }

  function processAd() {
    const active = isAdActive();
    if (!active || !config.enabled) {
      restorePlayback();
      return;
    }

    // Hide the player and attempt the native skip immediately when YouTube
    // announces the ad. The video element can arrive a turn later.
    ensureAdShieldStyle();
    const player = getPlayer();
    if (player) player.setAttribute('data-cleantube-ad-active', 'true');

    tryNativeSkip();
    if (!isAdActive()) {
      restorePlayback();
      return;
    }

    const video = getVideo();
    if (!video) return;

    if (!playbackState || playbackState.video !== video) {
      playbackState = {
        video,
        rate: Number.isFinite(video.playbackRate) && video.playbackRate <= 4 ? video.playbackRate : 1,
        muted: video.muted
      };
    }

    if (config.fastForward) {
      video.muted = true;
      if (video.playbackRate !== 16) video.playbackRate = 16;

      // Playback rate alone is not enough: YouTube can clamp or reset it, and
      // unskippable ads have no Skip button. Jump straight to the end of the
      // ad media so the player moves on to the real video.
      // Only on YouTube's own ad state, never on the looser fallback
      // signals, so a false positive can never skip the real video.
      const confirmedAd = player && (player.classList.contains('ad-showing') ||
        player.classList.contains('ad-interrupting'));
      const duration = video.duration;
      if (confirmedAd && Number.isFinite(duration) && duration > 0 && video.currentTime < duration - 0.3) {
        try { video.currentTime = Math.max(0, duration - 0.1); } catch (e) {}
      }
    }
  }

  function applyConfig(event) {
    const next = event && event.detail;
    if (!next) return;

    ['enabled', 'autoSkip', 'fastForward'].forEach((key) => {
      if (typeof next[key] === 'boolean') config[key] = next[key];
    });

    if (!config.enabled || !config.fastForward) restorePlayback();
  }

  function observePlayer() {
    const player = getPlayer();
    if (player === observedPlayer) return;

    if (playerObserver) playerObserver.disconnect();
    playerObserver = null;
    observedPlayer = player;

    if (player) {
      playerObserver = new MutationObserver(scheduleProcessAd);
      playerObserver.observe(player, {
        attributes: true,
        attributeFilter: ['class'],
        childList: true,
        subtree: true
      });
    }
  }

  let processScheduled = false;
  function scheduleProcessAd() {
    if (processScheduled) return;
    processScheduled = true;
    const run = () => {
      processScheduled = false;
      processAd();
    };
    if (typeof queueMicrotask === 'function') queueMicrotask(run);
    else Promise.resolve().then(run);
  }


  // Close YouTube's anti-adblock pop-up the way YouTube itself does, so its
  // overlay manager releases the page scroll lock it took when it opened.
  function closeEnforcementDialogs() {
    document.querySelectorAll('tp-yt-paper-dialog').forEach((dialog) => {
      if (!dialog.querySelector('ytd-enforcement-message-view-model')) return;
      try {
        if (typeof dialog.close === 'function') dialog.close();
        else if ('opened' in dialog) dialog.opened = false;
      } catch (e) {}
    });
  }

  window.addEventListener('cleantube-close-enforcement', closeEnforcementDialogs);
  window.addEventListener('cleantube-config', applyConfig);
  window.addEventListener('cleantube-skip-ad', tryNativeSkip);

  // MAIN world owns playback state, so YouTube's player API and video element
  // are handled directly even if the isolated content script misses a DOM turn.
  observePlayer();
  setInterval(observePlayer, 500);
  setInterval(processAd, 100);
})();
