/**
 * CleanTube - Enhanced Content Script
 * Fast, reliable ad detection, auto-skip, and 16x acceleration for YouTube™
 */

(function () {
  'use strict';

  const CLEAN_TUBE_BUILD = '1.1.34';

  let config = {
    enabled: true,
    autoSkip: true,
    fastForward: true,
    hideBanners: true,
    bypassPopup: true
  };

  let isHandlingAd = false;
  let lastReportedTime = 0;
  let lastDialogCheck = 0;
  let lastFallbackCheck = 0;
  let fallbackAdSeen = false;




  // 1. Load stored settings and sync changes
  function initConfig() {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(
        ['enabled', 'autoSkip', 'fastForward', 'hideBanners', 'bypassPopup'],
        (res) => {
          if (res) {
            config = {
              enabled: res.enabled !== undefined ? res.enabled : true,
              autoSkip: res.autoSkip !== undefined ? res.autoSkip : true,
              fastForward: res.fastForward !== undefined ? res.fastForward : true,
              hideBanners: res.hideBanners !== undefined ? res.hideBanners : true,
              bypassPopup: res.bypassPopup !== undefined ? res.bypassPopup : true
            };
          }
          applyConfig();
        }
      );

      if (chrome.storage.onChanged && chrome.storage.onChanged.addListener) {
        chrome.storage.onChanged.addListener((changes, area) => {
          if (area === 'local') {
            for (const key in changes) {
              if (key in config) {
                config[key] = changes[key].newValue;
              }
            }
            applyConfig();
          }
        });
      }

      // The popup sends this message immediately after saving settings. The
      // storage listener remains the source of truth, while this path makes
      // the UI react without waiting for a storage event in older Chromium.
      if (chrome.runtime && chrome.runtime.onMessage && chrome.runtime.onMessage.addListener) {
        chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
          if (message && message.action === 'PING') {
            sendResponse({ ready: true, version: CLEAN_TUBE_BUILD });
            return;
          }

          if (!message || message.action !== 'SETTINGS_UPDATED' || !message.config) return;

          const nextConfig = message.config;
          ['enabled', 'autoSkip', 'fastForward', 'hideBanners', 'bypassPopup'].forEach((key) => {
            if (typeof nextConfig[key] === 'boolean') {
              config[key] = nextConfig[key];
            }
          });
          applyConfig();
        });
      }
    }
  }

  function applyConfig() {
    window.dispatchEvent(new CustomEvent('cleantube-config', {
      detail: {
        enabled: config.enabled,
        autoSkip: config.autoSkip,
        fastForward: config.fastForward
      }
    }));

    const styleId = 'cleantube-custom-styles';
    let styleTag = document.getElementById(styleId);

    if (config.enabled && config.hideBanners) {
      if (!styleTag) {
        styleTag = document.createElement('style');
        styleTag.id = styleId;
        styleTag.textContent = `
          #masthead-ad, ytd-ad-slot-renderer,
          ytd-in-feed-ad-layout-renderer, ytd-promoted-sparkles-web-renderer,
          ytd-promoted-video-renderer, ytd-compact-promoted-video-renderer,
          .ytp-ad-message-container, ytd-action-companion-ad-renderer,
          #panels > ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"] {
            display: none !important;
          }
        `;
        (document.head || document.documentElement).appendChild(styleTag);
      }
    } else if (styleTag) {
      styleTag.remove();
    }
  }

  // Helper to find video element
  function getVideo() {
    return document.querySelector('#movie_player video.html5-main-video') ||
           document.querySelector('#movie_player video') ||
           document.querySelector('.html5-video-player video') ||
           document.querySelector('video');
  }

  // Dispatch full event sequence to guarantee YouTube recognizes the click
  function simulateClick(element) {
    if (!element) return;
    try {
      const rect = element.getBoundingClientRect();
      const clientX = rect.left + rect.width / 2;
      const clientY = rect.top + rect.height / 2;

      const eventInit = {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
        clientX: clientX || 0,
        clientY: clientY || 0,
        button: 0,
        buttons: 1
      };

      ['pointerover', 'mouseover', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'].forEach((eventType) => {
        element.dispatchEvent(new MouseEvent(eventType, eventInit));
      });

      if (typeof element.click === 'function') {
        element.click();
      }
    } catch (e) {}
  }

  // Check if an element is visible in the viewport
  function isVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  // Search for ANY skip button and click it immediately
  function findAndClickSkipButton() {
    const selectors = [
      '.ytp-ad-skip-button-modern',
      '.ytp-skip-ad-button',
      '.ytp-ad-skip-button',
      '.ytp-ad-skip-button-text',
      'button.ytp-ad-skip-button-modern',
      'button.ytp-skip-ad-button',
      '.ytp-ad-skip-button-slot button',
      '.ytp-ad-skip-button-container button',
      '[id^="skip-button:"] button',
      'button[class*="skip-button"]',
      'button[class*="skip-ad"]',
      '.ytp-ad-overlay-close-button',
      'button.ytp-ad-overlay-close-button'
    ];

    for (const sel of selectors) {
      const elements = document.querySelectorAll(sel);
      for (const el of elements) {
        if (isVisible(el)) {
          simulateClick(el);
          window.dispatchEvent(new CustomEvent('cleantube-skip-ad'));
          return true;
        }
      }
    }

    // Text-based fallback: find any button containing "Skip" inside the player
    const player = document.querySelector('#movie_player') ||
                   document.querySelector('.html5-video-player');

    if (player) {
      const candidates = player.querySelectorAll('button, div[role="button"]');
      for (const btn of candidates) {
        const text = (btn.textContent || '').trim().toLowerCase();
        const aria = (btn.getAttribute('aria-label') || '').toLowerCase();
        if ((text.includes('skip') || aria.includes('skip')) && isVisible(btn)) {
          simulateClick(btn);
          window.dispatchEvent(new CustomEvent('cleantube-skip-ad'));
          return true;
        }
      }
    }

    return false;
  }

  // Accurate ad detection without false positives
  function isAdPresent() {
    const player = document.querySelector('#movie_player') || document.querySelector('.html5-video-player');
    if (!player) return false;

    // Signal A: YouTube's player state and player classes.
    if (player.classList.contains('ad-showing') ||
        player.classList.contains('ad-interrupting') ||
        player.classList.contains('ytp-ad-overlay-open')) {
      return true;
    }

    // Signals B and C measure elements, which forces a layout. While no ad
    // has been found, run them at most once a second so normal playback
    // doesn't trigger layout work several times a second during scrolling.
    const now = Date.now();
    if (!fallbackAdSeen && now - lastFallbackCheck < 1000) return false;
    lastFallbackCheck = now;
    fallbackAdSeen = detectAdByElements(player);
    return fallbackAdSeen;
  }

  function detectAdByElements(player) {
    // Signal B: Skip button is present and visible
    const skipSelectors = [
      '.ytp-ad-skip-button-modern',
      '.ytp-skip-ad-button',
      '.ytp-ad-skip-button',
      '.ytp-ad-skip-button-text',
      'button.ytp-ad-skip-button-modern',
      'button.ytp-skip-ad-button',
      '[id^="skip-button:"] button'
    ];
    for (const sel of skipSelectors) {
      const el = player.querySelector(sel);
      if (el && isVisible(el)) return true;
    }

    // Signal C: visible ad-specific controls used by current YouTube builds.
    const adSignals = [
      '.video-ads',
      '.ytp-ad-module',
      '.ytp-ad-player-overlay-layout',
      '.ytp-ad-persistent-progress-bar-container',
      '.ytp-ad-badge',
      '.ytp-ad-simple-ad-badge',
      '.ytp-ad-preview-container',
      '.ytp-ad-button',
      '.ytp-ad-text',
      '.ytp-ad-duration-remaining'
    ];
    for (const sel of adSignals) {
      const el = player.querySelector(sel);
      if (el && isVisible(el)) return true;
    }

    return false;
  }

  // Report blocked ad (strictly once per ad session)
  function reportAdBlocked() {
    const now = Date.now();
    if (now - lastReportedTime < 2000) return;
    lastReportedTime = now;

    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      try {
        chrome.runtime.sendMessage({ action: 'AD_BLOCKED' });
      } catch (e) {}
    }
  }

  function isDialogOpen(dialog) {
    // The isolated world cannot read Polymer's `opened` property, but
    // YouTube's overlay sets aria-hidden and display:none when it closes.
    if (dialog.getAttribute('aria-hidden') === 'true') return false;
    return dialog.getClientRects().length > 0;
  }

  // Dismiss anti-adblock dialogs
  function bypassAntiAdblockDialog() {
    if (!config.enabled || !config.bypassPopup) return;

    const now = Date.now();
    if (now - lastDialogCheck < 1000) return;
    lastDialogCheck = now;

    // Keep selectors simple and inspect nested nodes separately. A single
    // unsupported :has() selector used to throw and stop processAds entirely.
    // Only act on a pop-up that is actually OPEN. Once closed, YouTube keeps
    // the dialog in the page (hidden); treating that as a live pop-up used to
    // re-run the bypass every second, and its video.play() then undid every
    // pause the user made.
    const dialogs = new Set();

    document.querySelectorAll('tp-yt-paper-dialog').forEach((dialog) => {
      if (dialog.querySelector('ytd-enforcement-message-view-model') && isDialogOpen(dialog)) {
        dialogs.add(dialog);
      }
    });

    document.querySelectorAll('yt-playability-error-supported-renderers').forEach((renderer) => {
      if (renderer.querySelector('ytd-enforcement-message-view-model, #container.ytd-enforcement-message-view-model')) {
        dialogs.add(renderer);
      }
    });

    if (dialogs.size > 0) {
      // Never delete the pop-up or its backdrop. While YouTube's overlay is
      // open it holds a page-wide scroll lock, released only when the overlay
      // closes. Deleting it skipped that, leaving scrolling blocked for the
      // life of the tab. The MAIN-world script closes it through YouTube's
      // own API; here we only press the pop-up's own close button.
      window.dispatchEvent(new CustomEvent('cleantube-close-enforcement'));
      dialogs.forEach((dialog) => {
        if (dialog.tagName === 'YT-PLAYABILITY-ERROR-SUPPORTED-RENDERERS') {
          // In-player error panel, not an overlay: no scroll lock involved.
          dialog.remove();
          return;
        }
        const dismissBtn = dialog.querySelector('#dismiss-button button, #dismiss-button, button[aria-label="Close"]');
        if (dismissBtn) dismissBtn.click();
      });

      const video = getVideo();
      if (video && video.paused) {
        video.play().catch(() => {});
      }
      reportAdBlocked();
    }
  }

  // Process YouTube Shorts ads
  function handleShortsAds() {
    if (!config.enabled || !window.location.pathname.startsWith('/shorts/')) return;

    const currentShort = document.querySelector('ytd-reel-video-renderer[is-active]');
    if (currentShort) {
      const isAd = currentShort.querySelector('ytd-ad-slot-renderer') ||
                   currentShort.querySelector('.ytd-in-feed-ad-layout-renderer') ||
                   currentShort.hasAttribute('is-ad');
      if (isAd) {
        const nextButton = document.querySelector('#navigation-button-down button');
        if (nextButton) {
          nextButton.click();
        } else {
          window.scrollBy({ top: window.innerHeight, behavior: 'smooth' });
        }
        reportAdBlocked();
      }
    }
  }

  // Main ad handling loop
  function processAds() {
    if (!config.enabled) {
      isHandlingAd = false;
      return;
    }

    bypassAntiAdblockDialog();
    handleShortsAds();

    const video = getVideo();
    const adActive = isAdPresent();

    if (adActive && video) {
      if (!isHandlingAd) {
        isHandlingAd = true;
        reportAdBlocked();
      }

      // Trigger MAIN world native skip
      window.dispatchEvent(new CustomEvent('cleantube-skip-ad'));

      // Always try clicking skip button
      if (config.autoSkip) {
        findAndClickSkipButton();
      }

    } else if (isHandlingAd) {
      isHandlingAd = false;
    }
  }

  // Setup listeners and high-speed interval loop
  function setup() {
    initConfig();

    let processScheduled = false;
    const scheduleProcessAds = () => {
      if (processScheduled) return;
      processScheduled = true;
      setTimeout(() => {
        processScheduled = false;
        processAds();
      }, 0);
    };

    // Keep the fallback responsive without observing YouTube's entire page.
    // The player is the only subtree whose mutations affect ad playback.
    let playerObserver = null;
    let observedPlayer = null;
    function observePlayer() {
      const player = document.querySelector('#movie_player') ||
                     document.querySelector('.html5-video-player');
      if (player === observedPlayer) return;

      if (playerObserver) playerObserver.disconnect();
      playerObserver = null;
      observedPlayer = player;

      if (player) {
        playerObserver = new MutationObserver(scheduleProcessAds);
        playerObserver.observe(player, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['class', 'src']
        });
      }
    }

    observePlayer();
    setInterval(() => {
      observePlayer();
      scheduleProcessAds();
    }, 250);

    // YouTube is a single-page app. Re-check the new player after internal
    // navigation so replaced video elements cannot retain stale state.
    window.addEventListener('yt-navigate-finish', () => {
      isHandlingAd = false;
      lastReportedTime = 0;
      observePlayer();
      attachVideoListeners();
      scheduleProcessAds();
    });

    // Attach to video element events
    function attachVideoListeners() {
      const video = getVideo();
      if (video && !video.__cleantube_attached) {
        video.__cleantube_attached = true;
        video.addEventListener('timeupdate', scheduleProcessAds);
      }
    }

    attachVideoListeners();
    setInterval(attachVideoListeners, 1000);
  }

  // Initialize as soon as DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setup);
  } else {
    setup();
  }
})();
