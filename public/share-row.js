/* NEATLABS share row. One file, no dependencies, no trackers from the networks themselves.
   The same row that sits under the Spot Reports, for any page:
     <div data-share-row></div>                          shares the current page
     <div data-share-row data-url="..." data-title="...">shares something else
   From a script: nlShareRow(element, { url: '...', title: '...', label: 'Share' })
   Colors come from the text around it, so it fits dark and light pages. */
(function () {
  'use strict';
  if (window.nlShareRow) return;
  var CSS = '.nl-share{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:14.5px;line-height:1.2;text-align:left}.nl-share b{margin-right:5px;font-weight:700}.nl-share a,.nl-share button{display:inline-flex;align-items:center;font:inherit;font-weight:500;color:inherit;background:none;border:1px solid color-mix(in srgb,currentColor 38%,transparent);border-radius:8px;padding:9px 13px;min-height:38px;text-decoration:none;cursor:pointer;letter-spacing:0;text-transform:none}.nl-share a:hover,.nl-share button:hover{background:#ef6c2d;border-color:#ef6c2d;color:#10100f}.nl-share a:focus-visible,.nl-share button:focus-visible{outline:2px solid #ef6c2d;outline-offset:2px}.nl-share-bar .nl-share{font-family:Inter,"Segoe UI",system-ui,sans-serif}.nl-share-bar{max-width:1200px;margin:0 auto;padding:22px clamp(16px,4vw,40px)}@media print{.nl-share{display:none}}';
  function style() { if (document.getElementById('nl-share-css')) return; var s = document.createElement('style'); s.id = 'nl-share-css'; s.textContent = CSS; document.head.appendChild(s); }
  function nets(u, t) {
    var q = encodeURIComponent;
    return [['LinkedIn', 'https://www.linkedin.com/sharing/share-offsite/?url=' + q(u)], ['X', 'https://x.com/intent/post?text=' + q(t) + '&url=' + q(u)], ['Bluesky', 'https://bsky.app/intent/compose?text=' + q(t + ' ' + u)],
      ['Facebook', 'https://www.facebook.com/sharer/sharer.php?u=' + q(u)], ['Reddit', 'https://www.reddit.com/submit?url=' + q(u) + '&title=' + q(t)], ['Email', 'mailto:?subject=' + q(t) + '&body=' + q(t + '\n\n' + u)]];
  }
  /* the public address of this page: always neatlabs.ai, and only the parts that pick an issue */
  function here() { var i = new URLSearchParams(location.search).get('i'); return 'https://neatlabs.ai' + location.pathname.replace(/index\.html$/, '') + (i ? '?i=' + encodeURIComponent(i) : ''); }
  function count(method, item) { try { if (window.gtag) window.gtag('event', 'share', { method: method, content_type: 'page', item_id: item }); } catch (e) { /* counting is optional */ } }
  window.nlShareRow = function (el, o) {
    o = o || {}; style();
    var url = function () { return o.url || here(); }, title = function () { return o.title || document.title; };
    el.classList.add('nl-share'); el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Share this'); el.textContent = '';
    var b = document.createElement('b'); b.textContent = o.label || 'Share'; el.appendChild(b);
    nets(url(), title()).forEach(function (n, k) {
      var a = document.createElement('a'); a.textContent = n[0]; a.href = n[1]; if (n[0] !== 'Email') { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      a.addEventListener('click', function (e) { a.href = nets(url(), title())[k][1]; count(n[0].toLowerCase(), url()); e.stopPropagation(); });   /* worked out again on click, in case the page moved on */
      el.appendChild(a);
    });
    var c = document.createElement('button'), native = navigator.share && matchMedia('(pointer:coarse)').matches; c.type = 'button'; c.textContent = 'Copy link'; el.appendChild(c);
    c.addEventListener('click', function (e) {
      e.stopPropagation(); var u = url(), done = function () { c.textContent = 'Copied'; setTimeout(function () { c.textContent = 'Copy link'; }, 1800); }; count('copy', u);
      if (navigator.clipboard) navigator.clipboard.writeText(u).then(done, function () { prompt('Copy this link', u); }); else prompt('Copy this link', u);
    });
    if (native) { var m = document.createElement('button'); m.type = 'button'; m.textContent = 'More ways'; el.appendChild(m); m.addEventListener('click', function (e) { e.stopPropagation(); count('phone', url()); navigator.share({ title: title(), url: url() }).catch(function () { /* closed */ }); }); }
    return el;
  };
  function all() { [].forEach.call(document.querySelectorAll('[data-share-row]:not(.nl-share)'), function (el) { window.nlShareRow(el, { url: el.dataset.url, title: el.dataset.title, label: el.dataset.label }); }); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', all); else all();
})();
