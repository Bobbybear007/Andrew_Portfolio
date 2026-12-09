(function () {
  'use strict';

  // ---- helpers -----------------------------------------------------------

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // project.js sits at the site root, so its own URL tells us how far the
  // current page is from the root (used for the breadcrumb / "all work" links).
  function rootPrefix() {
    try {
      var scripts = document.getElementsByTagName('script');
      var src = '';
      for (var i = 0; i < scripts.length; i++) {
        var s = scripts[i];
        if (s.src && /project\.js(\?|$)/.test(s.src)) { src = s.src; break; }
      }
      if (!src) return '';
      var rootDir = new URL(src, window.location.href).pathname.replace(/[^/]*$/, '');
      var curDir = window.location.pathname.replace(/[^/]*$/, '');
      var fa = curDir.split('/').filter(Boolean);
      var ta = rootDir.split('/').filter(Boolean);
      var i2 = 0;
      while (i2 < fa.length && i2 < ta.length && fa[i2] === ta[i2]) i2++;
      var parts = fa.slice(i2).map(function () { return '..'; }).concat(ta.slice(i2));
      return parts.length ? parts.join('/') + '/' : '';
    } catch (e) {
      return '';
    }
  }

  function loadWorkData(cb) {
    if (window.WorkData) { cb(window.WorkData); return; }
    var scripts = document.getElementsByTagName('script');
    var src = '';
    for (var i = 0; i < scripts.length; i++) {
      var s = scripts[i];
      if (s.src && /project\.js(\?|$)/.test(s.src)) { src = s.src; break; }
    }
    var base = src ? src.replace(/project\.js(\?.*)?$/, '') : '';
    var el = document.createElement('script');
    el.src = base + 'work-data.js';
    el.onload = function () { cb(window.WorkData); };
    el.onerror = function () { cb(null); };
    document.head.appendChild(el);
  }

  function normalizePath(path) {
    return String(path || '')
      .replace(/^\//, '')
      .replace(/[?#].*$/, '')
      .replace(/index\.html$/, '')
      .replace(/\/+$/, '');
  }

  function matchedItem(Data) {
    if (!Data || document.getElementById('case-study-root')) return null;
    var here = normalizePath(window.location.pathname);
    return Data.items.filter(function (item) {
      if (!item.href || /^(https?:|#)/.test(item.href)) return false;
      var clean = normalizePath(item.href);
      return clean && (here === clean || here.slice(-clean.length) === clean);
    })[0] || null;
  }

  // ---- case-study layout injection --------------------------------------

  function metaCell(label, value) {
    if (!value) return '';
    return '<div class="cs-meta-cell"><span class="cs-meta-label">' + esc(label) + '</span>' +
      '<span class="cs-meta-value">' + esc(value) + '</span></div>';
  }

  function injectCaseStudy(Data, item) {
    var main = document.querySelector('main');
    if (!main) return;
    var prefix = rootPrefix();
    var workPath = prefix + 'work/';

    // 1. Breadcrumb
    var crumb = document.createElement('nav');
    crumb.className = 'cs-breadcrumb';
    crumb.setAttribute('aria-label', 'Breadcrumb');
    crumb.innerHTML = '<a href="' + esc(workPath) + '">Work</a>' +
      '<span aria-hidden="true">/</span><span aria-current="page">' + esc(item.title) + '</span>';
    main.insertBefore(crumb, main.firstChild);

    // 2. Metadata panel. Append to the hero's quick-facts row when present.
    var meta = [
      metaCell('Type', Data.typesOf(item).join(' \u00b7 ')),
      metaCell('Context', item.context),
      metaCell('Role', item.role),
      metaCell('Organisation', item.organisation),
      metaCell('Timeline', Data.yearLabel(item)),
      metaCell('Status', item.status)
    ].join('');
    if (meta) {
      var host = main.querySelector('.fact-chip');
      var row = host ? host.parentElement : null;
      var panel = document.createElement('div');
      panel.className = 'cs-meta cs-meta--injected';
      panel.innerHTML = meta;
      if (row && row.parentElement) {
        row.parentElement.insertBefore(panel, row.nextSibling);
      } else {
        var firstSection = main.querySelector('section');
        if (firstSection) firstSection.appendChild(panel);
      }
    }

    // 3. My Role. Keep it separate from the overall project description.
    if (item.roleNote) {
      var role = document.createElement('section');
      role.className = 'case-study-section cs-role';
      role.id = 'my-role';
      role.innerHTML = '<h2>My Role</h2><div class="cs-prose"><p>' + esc(item.roleNote) + '</p></div>';
      var sections = main.querySelectorAll('section.case-study-section');
      var overview = null;
      for (var i = 0; i < sections.length; i++) {
        if (/overview/i.test(sections[i].querySelector('h2') ? sections[i].querySelector('h2').textContent : '')) {
          overview = sections[i];
          break;
        }
      }
      if (overview && overview.parentElement) {
        overview.parentElement.insertBefore(role, overview);
      } else if (sections.length) {
        sections[0].parentElement.insertBefore(role, sections[0]);
      } else {
        main.appendChild(role);
      }
    }

    // 4. Mark Work as the active nav item on work subpages.
    [document.querySelector('header nav a[href*="work/"]'),
      document.querySelector('#mobile-menu a[href*="work/"]')].forEach(function (a) {
      if (a) {
        a.classList.add('text-[#00D4FF]');
        a.setAttribute('aria-current', 'page');
      }
    });

    applyWorkCover(main, item, prefix);

    // 5. Point old "Projects" links at the new Work route and refresh wording.
    // Only rewrite links to the old portfolio index, never links to individual
    // work pages that happen to live under /projects/.
    main.querySelectorAll('a[href*="projects.html"]').forEach(function (a) {
      a.setAttribute('href', workPath);
      if (/back to projects/i.test(a.textContent)) a.textContent = 'Back to all work';
    });
    main.querySelectorAll('h2').forEach(function (h) {
      if (/explore more projects/i.test(h.textContent)) h.textContent = 'Explore more work';
    });
  }

  // ---- cover hero --------------------------------------------------------

  function coverPath(item, prefix) {
    var path = item.hero || item.thumbnail || '';
    if (!path) return '';
    if (/^(https?:)?\/\//.test(path) || /^(mailto:|tel:|#|\/)/.test(path)) return path;
    return prefix + path;
  }

  function sizeWorkCover(main) {
    var cover = main.querySelector('.work-page-cover');
    if (!cover) return;
    var hero = main.querySelector('.cs-hero') || main.querySelector('section');
    if (!hero) return;
    var banner = hero.querySelector('.hero-banner');

    function place() {
      var top = main.getBoundingClientRect().top;
      var edge = banner ? banner.getBoundingClientRect().top : hero.getBoundingClientRect().bottom;
      var height = edge - top;
      if (height > 0) cover.style.height = height + 'px';
    }

    place();
    if (window.ResizeObserver) {
      var observer = new ResizeObserver(place);
      observer.observe(hero);
      if (banner) observer.observe(banner);
    }
    window.addEventListener('resize', place);
    window.addEventListener('load', place);
  }

  function applyWorkCover(main, item, prefix) {
    var url = coverPath(item, prefix);
    if (!url || main.querySelector('.work-page-cover')) return;
    var cover = document.createElement('div');
    cover.className = 'work-page-cover';
    cover.setAttribute('aria-hidden', 'true');
    cover.innerHTML = '<img src="' + esc(url) + '" alt="" decoding="async" fetchpriority="high">';
    main.insertBefore(cover, main.firstChild);
    document.body.classList.add('has-work-cover');
    main.classList.add('has-work-cover');
    sizeWorkCover(main);
  }

  // ---- gallery -----------------------------------------------------------

  function initGallery(scope) {
    var root = scope || document;
    var overlay = root.querySelector('#imageOverlay');
    var expanded = root.querySelector('#expandedImg');
    var closeBtn = root.querySelector('#closeBtn');
    var prevBtn = root.querySelector('#prevBtn');
    var nextBtn = root.querySelector('#nextBtn');

    var imgs = Array.from(root.querySelectorAll('.clickable-image'));
    if (!overlay || !expanded || imgs.length === 0) return;

    var idx = -1;

    function openAt(i) {
      idx = i;
      expanded.src = imgs[idx].src;
      expanded.alt = imgs[idx].alt || 'Expanded project image';
      if (!overlay.classList.contains('open')) {
        overlay.classList.add('open');
        document.body.style.overflow = 'hidden';
        if (closeBtn) closeBtn.focus();
      }
    }

    function close() {
      overlay.classList.remove('open');
      expanded.src = '';
      document.body.style.overflow = '';
      if (imgs[idx]) imgs[idx].focus();
    }

    function next() { if (imgs.length) openAt((idx + 1) % imgs.length); }
    function prev() { if (imgs.length) openAt((idx - 1 + imgs.length) % imgs.length); }

    // Images and the overlay controls are plain elements in the markup, so make
    // them reachable and operable from the keyboard.
    function activate(el, fn) {
      if (!el) return;
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.addEventListener('click', fn);
      el.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); }
      });
    }

    imgs.forEach(function (img, i) {
      activate(img, function () { openAt(i); });
    });

    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) close();
    });

    activate(closeBtn, close);
    activate(nextBtn, next);
    activate(prevBtn, prev);

    document.addEventListener('keydown', function (e) {
      if (!overlay.classList.contains('open')) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') prev();
    });
  }

  // ---- boot --------------------------------------------------------------

  function boot() {
    initGallery(document);
    loadWorkData(function (Data) {
      var item = matchedItem(Data);
      if (item) injectCaseStudy(Data, item);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
