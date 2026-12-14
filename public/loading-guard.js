/*
 * Route fallback guard.
 *
 * Two jobs, both of them plain same-origin JavaScript so they keep working when
 * React does not:
 *
 * 1. Finish a streamed Suspense swap ourselves. React streams the real content
 *    into a hidden <div id="S:n"> and expects its own inline script to move it
 *    into place. When that script never runs - a cached document, a blocked
 *    chunk, a truncated stream, a stalled hydration - the page keeps showing the
 *    loading fallback forever. This script performs the same move as soon as the
 *    content exists, so the page no longer depends on that script.
 *
 * 2. If a fallback is still on screen after a full document load, reload once
 *    (which clears the stale state); if it is still there after that reload,
 *    replace the spinner with a real retry instead of spinning forever.
 */
(function () {
  var STAMP = 'zikr:route-fallback-reload-at';
  // Storage is the cross-document memory, and it is not always there: blocked site data, a
  // partitioned context, a private window with storage denied. When it is missing the stamp
  // cannot be read back, so a guard that relies on it alone reloads on every load and turns one
  // stuck fallback into thousands of requests. This flag caps a document at one reload whatever
  // storage does, and the guard refuses to reload at all when it cannot record that it did.
  var reloadedThisDocument = false;
  var RELOAD_GUARD_MS = 120000;
  var FIRST_CHECK_MS = 3000;
  var RECHECK_MS = 1500;
  var MAX_RECHECKS = 10;

  var LOADING_TEXT = /جاري التحميل|جاري تحميل المحتوى|loading/i;

  // Proof for monitoring that the guard actually ran: the production CSP authorises
  // this file by hash, and a blocked script leaves this marker absent.
  try {
    document.documentElement.dataset.routeFallbackGuard = '1';
  } catch (_error) {
    /* ignore */
  }

  function resolveBoundary(template) {
    var segment = document.getElementById('S:' + template.id.slice(2));
    if (!segment || !segment.firstChild) return false;
    var parent = template.parentNode;
    if (!parent) return false;

    // Drop the fallback that sits between the boundary template and its closing
    // marker, the same region React replaces.
    var remove = [];
    var closeMarker = null;
    var node = template.nextSibling;
    while (node) {
      if (node.nodeType === 8 && node.data === '/$') {
        closeMarker = node;
        break;
      }
      if (node.nodeType === 8 && node.data === '$?') break;
      remove.push(node);
      node = node.nextSibling;
    }
    for (var i = 0; i < remove.length; i++) {
      if (remove[i].parentNode) remove[i].parentNode.removeChild(remove[i]);
    }

    while (segment.firstChild) parent.insertBefore(segment.firstChild, template);
    parent.removeChild(template);
    if (closeMarker && closeMarker.parentNode) closeMarker.parentNode.removeChild(closeMarker);
    if (segment.parentNode) segment.parentNode.removeChild(segment);
    return true;
  }

  function resolveSegments() {
    var moved = false;
    // Boundaries can nest, so keep going while progress is being made.
    for (var pass = 0; pass < 40; pass++) {
      var templates = document.querySelectorAll('template[id^="B:"]');
      var progressed = false;
      for (var i = 0; i < templates.length; i++) {
        if (resolveBoundary(templates[i])) progressed = true;
      }
      if (!progressed) break;
      moved = true;
    }
    return moved;
  }

  function fallback(resolved) {
    var marked = document.querySelector('[data-route-fallback]');
    if (marked) return marked;
    var main = document.querySelector('main');
    if (!main) return null;
    var text = (main.textContent || '').replace(/\s+/g, ' ').trim();
    if (LOADING_TEXT.test(text) && text.length < 400) return main;
    // A boundary that still has no content behind it after we tried to resolve it: the stream
    // never delivered, so the skeleton will never be replaced. Only a boundary the guard could
    // not resolve counts - a template it did resolve is gone, and one that survives for another
    // reason must not be read as a stalled stream.
    if (!resolved && main.querySelector('template[id^="B:"]')) return main;
    return null;
  }

  function lastReloadAt() {
    try {
      return Number(window.sessionStorage.getItem(STAMP)) || 0;
    } catch (_error) {
      return 0;
    }
  }

  function markReload() {
    try {
      window.sessionStorage.setItem(STAMP, String(Date.now()));
      return true;
    } catch (_error) {
      // Storage unavailable: there is no way to remember the reload, so there is no way to
      // bound it. Fall through to the retry state instead of reloading without a memory.
      return false;
    }
  }

  function showRetry(node) {
    if (!node || node.getAttribute('data-route-fallback-state') === 'retry') return;
    node.setAttribute('data-route-fallback-state', 'retry');
    var isEnglish = (document.documentElement.lang || 'ar').toLowerCase().indexOf('en') === 0;
    var message = node.querySelector('[data-route-fallback-text]');
    if (message) {
      message.textContent = isEnglish
        ? 'The page did not finish loading.'
        : 'الصفحة لم تكتمل في التحميل.';
    } else {
      var status = document.createElement('p');
      status.setAttribute('data-route-fallback-text', '');
      status.style.cssText = 'margin:0 0 8px;font-weight:600';
      status.textContent = isEnglish
        ? 'The page did not finish loading.'
        : 'الصفحة لم تكتمل في التحميل.';
      node.appendChild(status);
    }
    var spinner = node.querySelector('[data-route-fallback-spinner]');
    if (spinner) spinner.style.display = 'none';
    if (node.querySelector('[data-route-fallback-retry]')) return;
    var actions = document.createElement('div');
    actions.setAttribute('data-route-fallback-retry', '');
    actions.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;margin-top:4px';
    var button = document.createElement('button');
    button.type = 'button';
    button.textContent = isEnglish ? 'Reload' : 'إعادة المحاولة';
    button.style.cssText = 'border:0;border-radius:12px;padding:10px 20px;font:inherit;font-weight:600;cursor:pointer;background:#d4af37;color:#061322';
    button.addEventListener('click', function () {
      try {
        window.sessionStorage.removeItem(STAMP);
      } catch (_error) {
        /* ignore */
      }
      window.location.reload();
    });
    var link = document.createElement('a');
    link.href = isEnglish ? '/en/sections' : '/sections';
    link.textContent = isEnglish ? 'All sections' : 'كل الأقسام';
    link.style.cssText = 'border:1px solid rgba(212,175,55,0.35);border-radius:12px;padding:10px 20px;font-weight:600;text-decoration:none;color:rgba(248,241,227,0.85)';
    actions.appendChild(button);
    actions.appendChild(link);
    node.appendChild(actions);
  }

  function check(attempt) {
    // Resolve only once we know React's own swap did not happen.
    var resolved = resolveSegments();
    var node = fallback(resolved);
    if (!node) return;
    if (document.visibilityState === 'hidden') return;
    if (document.readyState !== 'complete' && attempt < MAX_RECHECKS) {
      window.setTimeout(function () {
        check(attempt + 1);
      }, RECHECK_MS);
      return;
    }
    if (
      reloadedThisDocument ||
      navigator.onLine === false ||
      Date.now() - lastReloadAt() < RELOAD_GUARD_MS
    ) {
      showRetry(node);
      return;
    }
    if (!markReload()) {
      showRetry(node);
      return;
    }
    reloadedThisDocument = true;
    window.location.reload();
  }



  function start() {
    // Never touch the DOM while React may still be hydrating: moving a streamed
    // segment before hydration makes the client tree disagree with the server HTML
    // (React #418). The guard only steps in when the swap still has not happened
    // after a full document load, which is exactly the stuck-fallback case.
    window.setTimeout(function () {
      check(0);
    }, FIRST_CHECK_MS);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
