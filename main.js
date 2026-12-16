/* ==========================================================================
   Editorial UI Controller — Reveals, Progress Bar, Index Rail, Filter & Copy
   Zero dependencies · GPU-composited scroll updates · Off-screen SVG pause
   ========================================================================== */
(() => {
  'use strict';

  const docEl = document.documentElement;
  docEl.classList.add('js');

  const tracked = [...document.querySelectorAll('.track-sec')];
  const projects = [...document.querySelectorAll('.project')];
  const plates = [...document.querySelectorAll('.schematic-plate')];
  const rail = document.getElementById('rail');
  const progressBar = document.getElementById('progress-bar');
  const folioNum = document.getElementById('folio-num');
  const folioName = document.getElementById('folio-name');

  const tocOpen = document.getElementById('toc-open');
  const tocClose = document.getElementById('toc-close');
  const tocDrawer = document.getElementById('toc-drawer');
  const tocBackdrop = document.getElementById('toc-backdrop');
  const tocList = document.getElementById('toc-list');

  /* ---------- Build Margin Rail & Archival Index Drawer ---------- */
  const railLinks = new Map();
  tracked.forEach((sec) => {
    const id = sec.id;
    const num = sec.dataset.num || '';
    const name = sec.dataset.name || id;
    const meta = sec.dataset.meta || '';

    if (rail) {
      const a = document.createElement('a');
      a.href = '#' + id;
      a.innerHTML = '<span>' + num + ' ' + name + '</span>';
      a.setAttribute('aria-label', num + ' ' + name);
      a.addEventListener('click', () => ensureVisible(sec));
      rail.appendChild(a);
      railLinks.set(id, a);
    }

    if (tocList) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = '#' + id;
      a.innerHTML =
        '<span class="t-num">' + num + '</span>' +
        '<span class="t-title">' + name + '</span>' +
        '<span class="t-meta">' + meta + '</span>';
      a.addEventListener('click', () => {
        ensureVisible(sec);
        closeToc();
      });
      li.appendChild(a);
      tocList.appendChild(li);
    }
  });

  /* ---------- Editorial Scroll Reveals & Hairline Draws ---------- */
  const hero = document.getElementById('intro');
  if (hero) {
    requestAnimationFrame(() => hero.classList.add('in'));
  }

  const revealTargets = [
    ...document.querySelectorAll('.section-header, .project, .pr-ledger, .upstream-extra, .contact-grid, .colophon'),
  ];
  const revealIO = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('in');
        revealIO.unobserve(entry.target);
      }
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.04 });
  revealTargets.forEach((el) => revealIO.observe(el));

  /* ---------- Pause SVG Schematic Animations When Off-Screen ---------- */
  const visIO = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      entry.target.classList.toggle('is-vis', entry.isIntersecting);
    }
  }, { rootMargin: '80px 0px' });
  plates.forEach((p) => visIO.observe(p));

  /* ---------- Live Reading Progress & Active Folio Tracking ---------- */
  let activeId = '';
  function setActive(sec) {
    if (!sec || sec.id === activeId) return;
    const prev = railLinks.get(activeId);
    if (prev) prev.classList.remove('on');
    activeId = sec.id;
    const next = railLinks.get(activeId);
    if (next) next.classList.add('on');
    if (folioNum) folioNum.textContent = sec.dataset.num || '00';
    if (folioName) folioName.textContent = sec.dataset.name || 'Intro';
  }

  let scrollTicking = false;
  function updateScroll() {
    scrollTicking = false;
    const maxScroll = Math.max(1, docEl.scrollHeight - window.innerHeight);
    const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    if (progressBar) {
      progressBar.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
    }

    const probeY = window.innerHeight * 0.34;
    let current = tracked[0];
    if (window.scrollY >= maxScroll - 8) {
      current = tracked[tracked.length - 1];
    } else {
      for (const sec of tracked) {
        if (sec.classList.contains('is-hidden')) continue;
        const rect = sec.getBoundingClientRect();
        if (rect.top <= probeY) current = sec;
      }
    }
    setActive(current);
  }

  function onScroll() {
    if (!scrollTicking) {
      scrollTicking = true;
      requestAnimationFrame(updateScroll);
    }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  updateScroll();

  /* ---------- Quick-Jump Archival Index Drawer ---------- */
  function openToc() {
    if (!tocDrawer || !tocBackdrop) return;
    tocDrawer.hidden = false;
    tocBackdrop.hidden = false;
    requestAnimationFrame(() => {
      tocDrawer.classList.add('open');
      tocBackdrop.classList.add('open');
    });
    if (tocOpen) tocOpen.setAttribute('aria-expanded', 'true');
  }

  function closeToc() {
    if (!tocDrawer || !tocBackdrop) return;
    tocDrawer.classList.remove('open');
    tocBackdrop.classList.remove('open');
    if (tocOpen) tocOpen.setAttribute('aria-expanded', 'false');
    setTimeout(() => {
      if (!tocDrawer.classList.contains('open')) {
        tocDrawer.hidden = true;
        tocBackdrop.hidden = true;
      }
    }, 280);
  }

  if (tocOpen) {
    tocOpen.addEventListener('click', () => {
      if (tocDrawer.classList.contains('open')) closeToc();
      else openToc();
    });
  }
  if (tocClose) tocClose.addEventListener('click', closeToc);
  if (tocBackdrop) tocBackdrop.addEventListener('click', closeToc);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && tocDrawer && tocDrawer.classList.contains('open')) {
      closeToc();
      if (tocOpen) tocOpen.focus();
    }
  });

  /* ---------- Project Domain Filter ---------- */
  const filterBtns = [...document.querySelectorAll('.filter-btn')];
  function applyFilter(cat) {
    filterBtns.forEach((btn) => btn.classList.toggle('active', btn.dataset.filter === cat));
    projects.forEach((proj) => {
      const show = cat === 'all' || proj.dataset.cat === cat;
      proj.classList.toggle('is-hidden', !show);
      if (show) proj.classList.add('in');
      const link = railLinks.get(proj.id);
      if (link) link.style.display = show ? '' : 'none';
    });
    updateScroll();
  }

  function ensureVisible(sec) {
    if (sec.classList.contains('is-hidden')) {
      applyFilter('all');
    }
  }

  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => applyFilter(btn.dataset.filter || 'all'));
  });

  /* ---------- One-Click Email Copy ---------- */
  const copyBtn = document.getElementById('copy-email');
  if (copyBtn) {
    let resetTimer = 0;
    copyBtn.addEventListener('click', async () => {
      const email = copyBtn.dataset.email || 'jitheswaredu@gmail.com';
      try {
        await navigator.clipboard.writeText(email);
      } catch (_) {
        const ta = document.createElement('textarea');
        ta.value = email;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      copyBtn.textContent = 'Copied ✓';
      copyBtn.classList.add('copied');
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => {
        copyBtn.textContent = 'Copy';
        copyBtn.classList.remove('copied');
      }, 2000);
    });
  }
})();
