// ==UserScript==
// @name         Pixiv: Extract Tags to info.json
// @namespace    pixiv-tags-extractor
// @version      1.0.0
// @description  Extract artwork metadata (title, artist, tags, date, counts) from pixiv.net artwork pages and download it as info.json
// @author       you
// @match        https://www.pixiv.net/*/artworks/*
// @match        https://www.pixiv.net/artworks/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  // ---------- Helpers ----------

  function artworkId() {
    const m = location.pathname.match(/artworks\/(\d+)/);
    return m ? m[1] : null;
  }

  function clean(text) {
    return (text || '').trim();
  }

  // ---------- Extraction ----------

  function extractInfo() {
    const info = {
      source: 'pixiv',
      artwork: artworkId(),
      url: location.href,
      title: null,
      artist: null,
      artist_id: null,
      tags: [],
      original_tags: [],   // translated tag names kept alongside
      published: null,
      views: null,
      likes: null,
      bookmarks: null,
      description: null,
      extracted_at: new Date().toISOString(),
    };

    // ----- Title -----
    const h1 = document.querySelector('h1');
    info.title = clean(h1?.textContent) || clean(document.title).replace(/ - pixiv$/, '');

    // ----- Artist -----
    const userLink = document.querySelector('a[href^="/users/"], a[href*="/users/"]');
    if (userLink) {
      info.artist = clean(userLink.textContent) || info.artist;
      const m = (userLink.getAttribute('href') || '').match(/users\/(\d+)/);
      if (m) info.artist_id = m[1];
    }

    // ----- Tags -----
    // Tags are links to tag search pages: /tags/<name>/artworks or ?s_tag=
    const seen = new Set();
    document.querySelectorAll('a[href]').forEach((a) => {
      const href = a.getAttribute('href') || '';
      const m =
        href.match(/\/tags\/([^/?#]+)\/artworks/) ||
        href.match(/s_tag=([^&#]+)/);
      if (!m) return;
      const name = clean(decodeURIComponent(m[1]));
      if (!name || seen.has(name)) return;
      seen.add(name);
      info.tags.push(name);
      // Keep the visible text too (may be a translated variant).
      const visible = clean(a.textContent);
      if (visible && visible !== name && !info.original_tags.includes(visible)) {
        info.original_tags.push(visible);
      }
    });
    if (!info.original_tags.length) info.original_tags = undefined;

    // ----- Date / counts -----
    // Pixiv renders metadata rows like "2024/01/01 12:00" with links to
    // date-filtered searches, and counts as "(1,234)" next to icons.
    document.querySelectorAll('a[href*="order="], li, span').forEach((el) => {
      const t = clean(el.textContent);
      if (!info.published && /^\d{4}\/\d{2}\/\d{2}/.test(t)) {
        info.published = t.slice(0, 16);
      }
    });

    // Counts: pixiv exposes some in gtm-classed elements or meta tags.
    const og = (prop) => clean(document.querySelector(`meta[property="og:${prop}"]`)?.content);
    if (!info.title && og('title')) info.title = og('title');

    // Common count pattern: element whose text ends with a number near known labels.
    const countFromText = (re) => {
      const el = Array.from(document.querySelectorAll('span, li, dd'))
        .find((e) => re.test(clean(e.textContent)));
      if (!el) return null;
      const m = clean(el.textContent).match(/[\d,]+/);
      return m ? parseInt(m[0].replace(/,/g, ''), 10) : null;
    };
    if (info.views === null) info.views = countFromText(/views|閲覧数|阅览数/i);
    if (info.likes === null) info.likes = countFromText(/likes?|いいね/i);
    if (info.bookmarks === null) info.bookmarks = countFromText(/bookmarks?|ブックマーク|收藏/i);

    // ----- Description -----
    const desc = document.querySelector('p, [class*="caption"]');
    if (desc) info.description = clean(desc.textContent).slice(0, 2000) || null;

    // Fallback: legacy global context (older pixiv pages)
    try {
      if (window.pixiv && window.pixiv.context) {
        const ctx = window.pixiv.context;
        if (!info.title && ctx.title) info.title = ctx.title;
        if (!info.tags.length && ctx.tags) info.tags = ctx.tags;
        if (!info.artist && ctx.userName) info.artist = ctx.userName;
        if (!info.artist_id && ctx.userId) info.artist_id = ctx.userId;
      }
    } catch (e) { /* ignore */ }

    console.log('[Pixiv extractor] info:', info);
    return info;
  }

  // ---------- Download ----------

  function downloadJson(obj) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'info.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ---------- UI ----------

  function addButton() {
    if (document.getElementById('pixiv-extract-btn')) return;
    const btn = document.createElement('button');
    btn.id = 'pixiv-extract-btn';
    btn.textContent = '\u2B07 info.json';
    Object.assign(btn.style, {
      position: 'fixed',
      right: '16px',
      bottom: '16px',
      zIndex: 2147483647,
      padding: '8px 14px',
      background: '#0096fa',
      color: '#fff',
      border: 'none',
      borderRadius: '6px',
      cursor: 'pointer',
      font: '600 13px sans-serif',
      boxShadow: '0 2px 8px rgba(0,0,0,.4)',
    });
    btn.addEventListener('click', () => {
      downloadJson(extractInfo());
    });
    document.body.appendChild(btn);
  }

  // Wait for the SPA to render before adding the button.
  const observer = new MutationObserver(() => addButton());
  observer.observe(document.body, { childList: true, subtree: true });
  addButton();

  const AUTO_DOWNLOAD = false; // set to true to download without clicking
  if (AUTO_DOWNLOAD) downloadJson(extractInfo());
})();