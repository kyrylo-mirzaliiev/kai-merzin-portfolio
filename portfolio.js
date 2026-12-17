/* Kai Merzin — no build step or external runtime. */
(() => {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  const all = (selector, root = document) => [...root.querySelectorAll(selector)];
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const mod = (x, n) => ((x % n) + n) % n;
  const dist = (x, n) => mod(x + n / 2, n) - n / 2;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const curve = 'cubic-bezier(.22, 1, .36, 1)';
  const setIcon = (el, id) => $('use', el).setAttribute('href', '#i-' + id);
  const name = (el, label) => el.setAttribute('aria-label', label);
  const pressed = (el, state) => el.setAttribute('aria-pressed', String(state));
  const imageURL = id => 'img/' + id + '.webp';
  let lang = 'en';
  let t = copy.en;

  // Finite animations for small opacity changes. Cancelled effects never block input.
  function appear(el, y = 8, duration = 340, delay = 0) {
    if (!el.animate) return;
    el.getAnimations().forEach(a => a.cancel());
    const from = reduce.matches ? {opacity: .6} : {opacity: .2, transform: 'translateY(' + y + 'px)'};
    el.animate([from, {opacity: 1, transform: 'none'}], {
      duration: reduce.matches ? 130 : duration, easing: curve, delay: reduce.matches ? 0 : delay, fill: 'backwards'
    });
  }

  // Position, velocity and destination live separately. A new destination doesn't
  // reset the current velocity. Use short substeps even on a slow frame.
  function spring(initial, paint, response = .35, epsilon = .00045) {
    let frame = 0, last = 0, ratio = 1, done;
    const omega = 2 * Math.PI / response;
    const s = {
      x: initial, v: 0, goal: initial,
      get busy() { return frame !== 0; },
      stop() { cancelAnimationFrame(frame); frame = 0; done = null; },
      set(value) {
        this.stop();
        this.x = this.goal = value;
        this.v = 0;
        paint(value);
      },
      to(goal, velocity, complete) {
        s.goal = goal;
        if (velocity !== undefined) s.v = velocity;
        ratio = velocity && Math.abs(velocity) > .05 ? .87 : 1;
        done = complete;
        if (reduce.matches || (s.x === goal && !s.v)) {
          s.set(goal);
          complete?.();
        } else if (!frame) {
          last = performance.now();
          frame = requestAnimationFrame(tick);
        }
      }
    };
    function tick(now) {
      let dt = clamp((now - last) / 1000, 0, .05);
      last = now;
      while (dt > 0) {
        const h = Math.min(1/180, dt);
        s.v += ((s.goal - s.x) * omega ** 2 - 2 * ratio * omega * s.v) * h;
        s.x += s.v * h;
        dt -= h;
      }
      if (reduce.matches || (Math.abs(s.goal - s.x) < epsilon && Math.abs(s.v) < epsilon * 15)) {
        const complete = done;
        s.set(s.goal);
        complete?.();
        return;
      }
      paint(s.x);
      frame = requestAnimationFrame(tick);
    }
    return s;
  }

  // Capture only when a clear horizontal gesture wins over vertical page scrolling.
  function dragSurface(el, handlers) {
    let p, suppressClick = false;
    el.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !e.isPrimary || p) return;
      suppressClick = false;
      p = {id:e.pointerId, x:e.clientX, y:e.clientY, moves:[[e.timeStamp,e.clientX,e.clientY]], locked:false};
      handlers.down?.(e);
    });
    function record(e) {
      p.moves.push([e.timeStamp,e.clientX,e.clientY]);
      while (p.moves.length > 2 && e.timeStamp - p.moves[0][0] > 85) p.moves.shift();
    }
    el.addEventListener('pointermove', e => {
      if (!p || p.id !== e.pointerId) return;
      const x = e.clientX - p.x, y = e.clientY - p.y;
      if (!p.locked) {
        if (Math.hypot(x, y) < 7) return;
        if (Math.abs(y) > Math.abs(x) && !handlers.anyAxis?.()) {
          p = null;
          handlers.tap?.();
          return;
        }
        p.locked = suppressClick = true;
        el.setPointerCapture(e.pointerId);
        handlers.start?.();
      }
      record(e);
      handlers.move(x, y);
    });
    function finish(e) {
      // On touch the browser first captures the pointer for the tapped child; releasing that capture bubbles up here and must not end the drag.
      if (e.type === 'lostpointercapture' && e.target !== el) return;
      if (!p || e.pointerId !== p.id) return;
      const a = p;
      p = null;
      if (!a.locked) { handlers.tap?.(); return; }
      const [time, x, y] = a.moves[0];
      const dt = Math.max(12, e.timeStamp - time);
      const factor = (e.type === 'pointerup' && dt <= 130) ? 1000 / dt : 0;
      handlers.end((e.clientX - x) * factor, (e.clientY - y) * factor);
    }
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, finish);
    el.addEventListener('pointerleave', e => { if (p && !p.locked) finish(e); });
    el.addEventListener('dragstart', e => e.preventDefault());
    el.addEventListener('click', e => {
      if (!suppressClick || !e.detail) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      suppressClick = false;
    }, true);
  }

  const header = $('#masthead');
  function closeMenus(focus = false) {
    for (const btn of all('[aria-expanded=true]', header)) {
      btn.setAttribute('aria-expanded','false');
      btn.nextElementSibling.inert = true;
      if (focus) btn.focus({preventScroll:true});
    }
  }
  for (const btn of all('[aria-controls]', header)) {
    const panel = btn.nextElementSibling;
    btn.addEventListener('click', () => {
      const wasOpen = !panel.inert;
      closeMenus();
      if (!wasOpen) {
        btn.setAttribute('aria-expanded','true');
        panel.inert = false;
      }
    });
    btn.addEventListener('keydown', e => {
      if (e.key !== 'ArrowDown') return;
      e.preventDefault();
      if (panel.inert) btn.click();
      $('a,button', panel).focus();
    });
    panel.addEventListener('keydown', e => {
      if (!['ArrowDown','ArrowUp'].includes(e.key)) return;
      e.preventDefault();
      const opts = all('a,button', panel);
      opts[mod(opts.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1), opts.length)].focus();
    });
  }
  for (const type of ['pointerdown','focusin']) {
    document.addEventListener(type, e => {
      if (!e.target.closest('.popover-root')) closeMenus();
      else if (!e.target.closest('.popover-root').querySelector('[aria-expanded=true]')) closeMenus();
    });
  }
  header.addEventListener('click', e => { if (e.target.closest('a')) closeMenus(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(true); });
  matchMedia('(max-width: 38rem)').addEventListener('change', () => closeMenus());
  const bandRegion = $('#steikon'), aboutRegion = $('#about'), contactRegion = $('#contact');
  const nav = all('.navigation .nav-link');
  let activeSection = '';
  function watchHeader() {
    header.classList.toggle('scrolled', scrollY > 8);
    const edge = header.offsetHeight + 2;
    const band = bandRegion.getBoundingClientRect();
    header.classList.toggle('dark', band.top <= edge && band.bottom > edge);
    const inContact = contactRegion.getBoundingClientRect().top < innerHeight*.38;
    const inAbout = aboutRegion.getBoundingClientRect().top <= edge && band.top > edge;
    const section = inContact ? 2 : inAbout ? 1 : 0;
    if (section === activeSection) return;
    activeSection = section;
    nav.forEach((item, i) => {
      if (i === section) item.setAttribute('aria-current','location');
      else item.removeAttribute('aria-current');
    });
  }
  let headerFrame = 0;
  const queueHeader = () => { if (!headerFrame) headerFrame = requestAnimationFrame(() => { headerFrame = 0; watchHeader(); }); };
  window.addEventListener('resize', queueHeader);
  new ResizeObserver(queueHeader).observe(document.body);
  window.addEventListener('scroll', queueHeader, {passive:true});
  watchHeader();
  for (const section of all('details')) {
    section.addEventListener('toggle', () => {
      if (section.open) appear(section.lastElementChild, -6);
    });
  }

  // A circular strip of prints. Layout is measured only on resize.
  const stage = $('.stage'), reel = $('#showcase'), cards = all('.cover'), n = cards.length;
  const dots = cards.map(() => {
    const dot = document.createElement('button');
    dot.type = 'button';
    $('.dots').append(dot);
    return dot;
  });
  const feature = $('#feature'), type = $('#type'), play = $('#play');
  let width = cards[0].offsetWidth, active = 0, playing = false, onScreen = true;
  let clock, dragFrom = 0, wheelEnd, wheelTime = 0, wheelVelocity = 0;
  let isDragging = false;
  // A turning cylinder of covers: the old reel's geometry. Cards sit on a circle and
  // fade and darken towards the sides.
  const GAP = 18, DEPTH = 1.1;
  let pitch = width + GAP, radius = 600;
  const shown = cards.map(() => null);
  function measureReel() {
    width = cards[0].offsetWidth || width;
    pitch = width + GAP;
    radius = Math.max(stage.clientWidth * .6, width / .37);
  }
  function paintReel(pos) {
    const loop = n * pitch, off = pos * pitch;
    let near = 0, nearDist = Infinity;
    cards.forEach((card, i) => {
      let u = ((i * pitch - off) % loop + loop) % loop;
      if (u > loop / 2) u -= loop;
      const th = u / radius, a = Math.abs(th);
      if (Math.abs(u) < nearDist) { nearDist = Math.abs(u); near = i; }
      const visible = a <= 1.45;
      if (visible !== shown[i]) { card.style.visibility = visible ? 'visible' : 'hidden'; shown[i] = visible; }
      if (!visible) return;
      const x = radius * Math.sin(th), z = -radius * DEPTH * (1 - Math.cos(th));
      card.style.transform = 'translate3d(' + x.toFixed(1) + 'px,0,' + z.toFixed(1) + 'px) rotateY(' + th.toFixed(4) + 'rad)';
      card.style.zIndex = String(100 - Math.round(a * 60));
      card.style.opacity = Math.min(1, (1.45 - a) * 2.5).toFixed(3);
      card.style.setProperty('--shade', Math.min(.45, a * .3).toFixed(3));
    });
    if (active !== near) {
      active = near;
      updateCaption(true);
    }
  }
  const position = spring(0, paintReel, .38);
  function updateCaption(animate = false) {
    const current = cards[active], dataset = current.dataset;
    const followFocus = cards.includes(document.activeElement);
    cards.forEach((card, i) => {
      const selected = i === active;
      if (selected) card.setAttribute('aria-current', 'true');
      else card.removeAttribute('aria-current');
      card.tabIndex = selected ? 0 : -1;
      const title = card.dataset.title + ' · ' + t[card.dataset.type];
      name(card, (selected ? t.openProject + ' · ' : '') + title);
      name(dots[i], title);
      pressed(dots[i], selected);
    });
    if (followFocus) current.focus({preventScroll:true});
    feature.href = current.getAttribute('href');
    $('strong', feature).textContent = dataset.title;
    name(feature, t.openProject + ' · ' + dataset.title);
    type.textContent = t[dataset.type];
    if (animate && !isDragging) appear($('.reel-info'), 5, 250);
  }
  // The reel turns by itself. Over a mouse the speed follows the pointer, a finger drags it and lets go with momentum.
  let vel = 0, hover = null, lastTime = 0, frameId = 0, lastScrollY = 0;
  const cursor = document.createElement('div');
  cursor.className = 'speed-cursor';
  cursor.setAttribute('aria-hidden', 'true');
  cursor.innerHTML = '<span></span>';
  stage.append(cursor);
  const cursorText = cursor.firstChild;
  function drift(time) {
    frameId = 0;
    const dt = lastTime ? Math.min(.05, (time - lastTime) / 1000) : .016;
    lastTime = time;
    const awake = onScreen && !document.hidden && !viewer.open;
    const fast = Math.abs(scrollY - lastScrollY) > 24;  // the page itself is being flung: leave the reel alone for those frames
    lastScrollY = scrollY;
    if (awake && !fast && !isDragging && !position.busy) {
      const base = playing && !reduce.matches ? 36 : 0;
      vel += ((hover ?? base) - vel) * (1 - Math.pow(.95, dt * 60));
      if (Math.abs(vel) > .05) position.set(position.x + vel * dt / pitch);
    }
    if (awake && (playing || hover !== null || Math.abs(vel) > .5 || position.busy || isDragging)) frameId = requestAnimationFrame(drift);
    else lastTime = 0;
  }
  function autoplay() {
    if (!frameId && onScreen && !document.hidden) frameId = requestAnimationFrame(drift);
  }
  stage.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse' || isDragging) return;
    const box = stage.getBoundingClientRect();
    const k = Math.max(-1, Math.min(1, ((e.clientX - box.left) / box.width - .5) * 2));
    hover = (.6 + k * 16) * 60;
    cursorText.textContent = k < -.15 ? t.slower : t.faster;
    cursor.style.transform = 'translate(' + (e.clientX - box.left) + 'px,' + (e.clientY - box.top) + 'px)';
    cursor.classList.add('on');
    autoplay();
  });
  stage.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { hover = null; cursor.classList.remove('on'); } });
  function playback(value) {
    playing = value;
    name(play, playing ? t.pause : t.play);
    play.title = playing ? t.pause : t.play;
    pressed(play, playing);
    setIcon(play, playing ? 'pause' : 'play');
    $('.reel-info').setAttribute('aria-live', playing ? 'off' : 'polite');
    autoplay();
  }
  play.addEventListener('click', () => playback(!playing));
  document.addEventListener('visibilitychange', autoplay);
  new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; autoplay(); }).observe(stage);
  function go(target, velocity) {
    clearTimeout(wheelEnd);
    position.to(target, velocity);
    autoplay();
  }
  function step(direction) {
    go(Math.round(position.goal) + direction);
  }
  function select(index) {
    playback(false);
    go(position.x + dist(index - position.x, n));
  }
  function land(pxPerSecond) {
    vel = clamp(pxPerSecond, -3000, 3000);
    autoplay();
  }
  dragSurface(stage, {
    down() {
      clearTimeout(wheelEnd);
      position.stop();
      vel = 0;
      dragFrom = position.x;
    },
    start() { isDragging = true; stage.classList.add('dragging'); },
    move(x) { position.set(dragFrom - x / pitch); },
    end(vx) { isDragging = false; stage.classList.remove('dragging'); land(-vx); }
  });
  stage.addEventListener('wheel', e => {
    if (Math.abs(e.deltaX) <= Math.abs(e.deltaY) || e.ctrlKey || isDragging || reduce.matches) return;
    e.preventDefault();
    const shift = e.deltaX * (e.deltaMode ? 16 : 1);
    position.set(position.x + shift / pitch);
    wheelVelocity = shift * 1000 / Math.max(12, e.timeStamp - wheelTime);
    wheelTime = e.timeStamp;
    clearTimeout(wheelEnd);
    wheelEnd = setTimeout(() => land(wheelVelocity), 60);
  }, {passive:false});
  $('#prev').onclick = () => step(-1);
  $('#next').onclick = () => step(1);
  dots.forEach((el, i) => el.onclick = () => select(i));
  reel.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || !['ArrowRight','ArrowLeft','Home','End'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === 'Home' || e.key === 'End') select(e.key === 'Home' ? 0 : n - 1);
    else step(e.key === 'ArrowRight' ? 1 : -1);
  });
  stage.classList.add('ready');
  measureReel();
  paintReel(0);
  if (!reduce.matches) playback(true);
  new ResizeObserver(() => {
    measureReel();
    paintReel(position.x);
  }).observe(cards[0]);
  measureReel();
  paintReel(position.x);
  if (!location.hash) {
    appear($('.intro'), 8, 460);
    appear(reel, 8, 460, 40);
    if (!reduce.matches) {
      // The stack settles into reading order once. Touch cancels the entrance.
      const fan = cards.map((card, i) => {
        const d = dist(i,n);
        return card.animate([
          {transform: 'translateX(' + (-d*width*.09) + 'px) rotateY(' + 8*d + 'deg) ' + card.style.transform},
          {transform: card.style.transform}
        ],{easing:curve, duration:590, fill:'backwards', delay:Math.abs(d)*36});
      });
      const interrupt = () => fan.forEach(a => a.cancel());
      for (const e of ['pointerdown','wheel','keydown']) reel.addEventListener(e,interrupt,{once:true, passive:true});
      window.addEventListener('resize',interrupt,{once:true});
    }
  }


  // A native range remains accessible to keyboards and assistive technologies.
  // Pointer input also covers the entire image, preserving the grab offset at the divider.
  const comparisons = [];
  for (const windowEl of all('.compare-window')) {
    const input = $('input', windowEl);
    let bounds, offset = 0, pointer = null;
    const [left, right] = all('.compare-source span', windowEl.closest('.comparison'));
    const reveal = () => {
      const shown = input.valueAsNumber;
      const space = lang === 'en' ? '' : '\u00a0';
      windowEl.style.setProperty('--x', shown + '%');
      input.setAttribute('aria-valuetext', left.textContent + ' ' + shown + space + '%, ' +
        right.textContent + ' ' + (100 - shown) + space + '%');
    };
    comparisons.push(reveal);
    const move = e => {
      if (e.pointerId !== pointer) return;
      input.value = clamp((e.clientX - bounds.left - offset) / bounds.width * 100, 0, 100);
      reveal();
    };
    input.addEventListener('input', reveal);
    input.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !e.isPrimary || pointer !== null) return;
      e.preventDefault();
      input.focus({preventScroll:true});
      input.setPointerCapture(e.pointerId);
      pointer = e.pointerId;
      bounds = windowEl.getBoundingClientRect();
      offset = e.clientX - bounds.left - bounds.width * input.value / 100;
      if (Math.abs(offset) > 20) offset = 0;
      move(e);
    });
    input.addEventListener('pointermove', move);
    for (const type of ['pointerup','pointercancel','lostpointercapture']) {
      input.addEventListener(type, e => { if (pointer === e.pointerId) pointer = null; });
    }
  }

  const products = ['fd04','portovyk','mascot'];
  const tabs = all('.product-picker button');
  const product = $('#product-compare');
  const segment = document.createElement('span');
  segment.className = 'selection';
  segment.setAttribute('aria-hidden', 'true');
  $('.product-picker').append(segment);
  const indicator = spring(0, i => {
    segment.style.transform = 'translateX(' + i*100 + '%)';
  }, .26);
  let chosen = 0;
  function setProduct(i, animate = true) {
    const button = tabs[i], old = tabs[chosen];
    chosen = i;
    if (animate) indicator.to(i); else indicator.set(i);
    const model = button.textContent + ' ' + t.models[i];
    tabs.forEach((tab, k) => pressed(tab, k === i));
    for (const [k, suffix] of ['before','after'].entries()) {
      const url = imageURL(products[i] + '-' + suffix);
      const img = $(k ? 'img.after' : '.before img', product);
      img.src = url;
      img.alt = model + ' · ' + t.pvCat[i] + ' · ' + (k ? t.pvInfo : t.pvSupplier);
      const link = all('.compare-source', product)[k];
      link.href = url;
      name(link, t.openImage + ' · ' + model + ' · ' + link.textContent.trim());
    }
    name($('input', product), t.pvRange + ' · ' + model);
    $('#product-name').textContent = model;
    $('#product-kind').textContent = t.pvCat[i];
    all('.features li').forEach((item, row) => {
      ['h4', 'p'].forEach((tag, part) => {
        const node = $(tag, item);
        node.dataset.i = 'productNotes.' + i + '.' + row + '.' + part;
        node.textContent = t.productNotes[i][row][part];
      });
    });
    if (animate && old !== button) {
      appear($('.compare-window', product), 0, 300);
      appear($('.features'), 4, 250);
    }
  }
  tabs.forEach((tab, i) => {
    tab.onclick = () => setProduct(i);
    tab.addEventListener('keydown', e => {
      if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      const next = mod(i + (e.key === 'ArrowLeft' ? -1 : 1), tabs.length);
      tabs[next].focus();
      setProduct(next);
    });
  });
  const index = all('.index a'), proof = $('#preview');
  const conceptDetail = row => t.siteMeta + ' · ' + (row.dataset.lang === 'UA' ? t.languageUa : t.languageEn);
  let showing = 0;
  function showPreview(i, animate = true) {
    const changed = i !== showing;
    showing = i;
    index.forEach((item, k) => {
      if (k === i) item.setAttribute('aria-current', 'true');
      else item.removeAttribute('aria-current');
    });
    const row = index[i];
    const title = $('strong', row).textContent;
    proof.href = row.getAttribute('href');
    const img = $('img',proof);
    img.src = row.getAttribute('href');
    img.alt = title + ' · ' + t.conceptNotes[i];
    $('.concept-description', proof).textContent = t.conceptNotes[i];
    $('strong', proof).textContent = title;
    $('.caption > span', proof).textContent = conceptDetail(row);
    if (changed && animate) appear(proof, 4, 280);
  }
  index.forEach((row, i) => {
    row.addEventListener('pointermove', e => {
      if (i !== showing && e.pointerType === 'mouse' && matchMedia('(min-width: 48.01rem)').matches) showPreview(i);
    });
    row.addEventListener('focus', () => {
      // Closing a native dialog briefly restores focus to the original row.
      if (!closing) showPreview(i);
    });
    row.addEventListener('keydown', e => {
      if (!['ArrowUp','ArrowDown'].includes(e.key)) return;
      e.preventDefault();
      index[mod(i + (e.key === 'ArrowDown' ? 1 : -1), index.length)].focus();
    });
  });

  // One dictionary drives the static page and the current interactive states.
  const textAt = path => path.split('.').reduce((value, key) => value[key], t);
  // The text above the reader can grow by several screens after a language change.
  // Keep the nearest visible paragraph, picture or heading at its current height.
  function readingPosition() {
    const bar = header.offsetHeight;
    if (aboutRegion.getBoundingClientRect().top > bar + 5) return;
    if (document.documentElement.scrollHeight - scrollY - innerHeight < 2) return {end: true};
    const line = bar + Math.min(120, (innerHeight - bar) * .2);
    let anchor, distance = Infinity;
    for (const el of all('.page-section, .page-section :is(h2,h3,h4,p,summary,li,.art-frame,.comparison,.product-picker,.index a), footer, .contact-grid a')) {
      const {top, bottom, height} = el.getBoundingClientRect();
      if (!height || bottom < bar || top >= innerHeight || el.closest('.proof')) continue;
      const gap = Math.abs(top - line);
      if (gap < distance) {
        distance = gap;
        anchor = {el, top};
      }
    }
    return anchor;
  }
  function language(code, remember = true) {
    if (!Object.hasOwn(copy, code)) return;
    const root = document.documentElement;
    const anchor = remember && lang !== code && readingPosition();
    if (anchor) root.style.overflowAnchor = 'none';
    lang = code;
    t = copy[lang];
    document.documentElement.lang = lang;
    document.title = 'Kai Merzin — ' + t.role + ', ' + t.city;
    for (const el of all('[data-i]')) el.textContent = textAt(el.dataset.i);
    for (const el of all('[data-label]')) name(el, textAt(el.dataset.label));
    for (const el of all('[data-alt]')) el.alt = textAt(el.dataset.alt);
    $('meta[property="og:title"]').content = document.title;
    for (const meta of all('meta[name="description"], meta[property="og:description"]')) meta.content = t.meta;
    name($('.language > button'), t.langLabel + ' · ' + t.langName);
    $('#copy-status').textContent = '';
    setIcon($('#copy-email'), 'copy');
    for (const link of all('#home-compare .compare-source')) {
      name(link, t.openImage + ' · Komplekt · ' + link.textContent.trim());
    }
    const flyer = $('.cover[data-type="heroFly"]');
    flyer.dataset.title = t.flyH;
    for (const card of cards.filter(el => el.dataset.type === 'web')) {
      const row = index.findIndex(link => link.getAttribute('href') === card.getAttribute('href'));
      $('img', card).alt = card.dataset.title + ' · ' + t.conceptNotes[row];
    }
    $('#current-lang').textContent = code === 'uk' ? 'UA' : code.toUpperCase();
    for (const opt of all('#languages button')) pressed(opt, opt.dataset.lang === lang);
    if (remember) {
      try { localStorage.setItem('kai-merzin.locale', lang); } catch {}
      appear($('#current-lang'), 0, 170);
    }
    playback(playing);
    updateCaption();
    setProduct(chosen, false);
    comparisons.forEach(reveal => reveal());
    showPreview(showing, false);
    if (anchor) {
      const y = anchor.end ? root.scrollHeight : anchor.el.getBoundingClientRect().top - anchor.top + scrollY;
      window.scrollTo({top: y, behavior: 'instant'});
      root.style.removeProperty('overflow-anchor');
    }
  }
  for (const btn of all('#languages button')) {
    btn.onclick = () => {
      language(btn.dataset.lang);
      closeMenus(true);
    };
  }
  let preference;
  try { preference = localStorage.getItem('kai-merzin.locale'); } catch {}
  language(Object.hasOwn(copy, preference) ? preference : 'en', false);

  const copyButton = $('#copy-email');
  let clearStatus;
  copyButton.addEventListener('click', async () => {
    const status = $('#copy-status'), address = $('.mail');
    let copied = false;
    try {
      await navigator.clipboard.writeText(address.textContent);
      copied = true;
    } catch {
      const range = document.createRange(), selection = getSelection();
      range.selectNodeContents(address);
      selection.removeAllRanges();
      selection.addRange(range);
      try { copied = document.execCommand('copy'); } catch {}
      if (copied) selection.removeAllRanges();
    }
    setIcon(copyButton, copied ? 'check' : 'copy');
    status.textContent = copied ? t.copied : t.copyFail;
    clearTimeout(clearStatus);
    clearStatus = setTimeout(() => {
      status.textContent = '';
      setIcon(copyButton,'copy');
    }, 2200);
  });


  // Full-resolution gallery. The dialog owns focus and Escape. Its images can
  // be swiped mid-transition or panned after zooming, independently of the page.
  const viewer = $('#viewer'), canvas = $('.canvas'), zoom = $('#zoom');
  const scrim = $('.scrim'), info = $('.viewer-info'), tools = $('.viewer-tools');
  const slides = Array.from({length:3}, () => {
    const el = document.createElement('img');
    el.draggable = false;
    canvas.append(el);
    return {el, w:0, h:0, offset:0};
  });
  const ghost = document.createElement('img');
  ghost.alt = '';
  ghost.style.pointerEvents = 'none';
  canvas.append(ghost);
  const title = $('#view-title'), caption = $('#view-sub');
  let group, entries, origin, frame, returnTo, mounted = -1;
  let closing = false, expanded = false;
  function describe(el) {
    const src = el.getAttribute('href');
    switch (el.dataset.gallery) {
      case 'featured':
        return {el, src, label:el.dataset.title, detail:t[el.dataset.type], alt:$('img', el).alt};
      case 'concept':
        return {el, src, label:$('strong', el).textContent, detail:conceptDetail(el), alt:$('strong', el).textContent + ' · ' + t.conceptNotes[index.indexOf(el)]};
      case 'home':
        return {el, src, label:'Komplekt · ' + t.rdH, detail:el.textContent.trim(),
          alt:el === $('#home-compare .compare-source') ? t.baBeforeAlt : t.baAfterAlt};
      case 'product':
        return {el, src, label:$('#product-name').textContent, detail:el.textContent.trim(),
          alt:$(el === $('.compare-source', product) ? '.before img' : 'img.after', product).alt};
      default:
        return {el, src, label:$('strong',el).textContent, detail:$('.caption > span',el).textContent, alt:$('img', el).alt};
    }
  }
  function sizeSlide(slide) {
    const el = slide.el;
    const w = el.naturalWidth || 1200, h = el.naturalHeight || 1500;
    const fit = Math.min(frame.width/w, frame.height/h, 1.15);
    slide.w = w * fit;
    slide.h = h * fit;
    el.style.width = slide.w + 'px';
    el.style.height = slide.h + 'px';
  }
  for (const slide of slides) {
    slide.el.addEventListener('load', () => {
      if (!viewer.open) return;
      sizeSlide(slide);
      drawViewer();
    });
  }
  function mount(nearest) {
    mounted = nearest;
    for (const [j, slide] of slides.entries()) {
      slide.offset = nearest + j - 1;
      const item = entries[mod(slide.offset, entries.length)];
      const current = j === 1;
      const el = slide.el;
      if (el.getAttribute('src') !== item.src) el.src = item.src;
      el.alt = current ? (item.alt || item.label + ' · ' + item.detail) : '';
      el.setAttribute('aria-hidden', String(!current));
      sizeSlide(slide);
    }
    const i = mod(nearest, entries.length), item = entries[i];
    title.textContent = item.label;
    caption.textContent = item.detail + ' · ' + (i + 1) + '\u00a0/\u00a0' + entries.length;
    if (group === 'concept') showPreview(i, false);
    if (group === 'featured' && active !== i) position.set(position.x + dist(i-position.x, n));
  }
  function measureOrigin() {
    frame = canvas.getBoundingClientRect();
    const item = entries[mod(Math.round(slideX.x), entries.length)];
    let el = item.el;
    if (group === 'concept') el = proof;
    if (group === 'home' || group === 'product') el = $('.compare-window', el.closest('.comparison'));
    const photo = $('img', el) || el;
    const rect = photo.getBoundingClientRect();
    const visible = rect.top < innerHeight - 12 && rect.bottom > header.offsetHeight && rect.width > 0;
    origin = visible ? {
      x: rect.x + rect.width/2 - frame.x - frame.width/2,
      y: rect.y + rect.height/2 - frame.y - frame.height/2,
      w: rect.width, h: rect.height
    } : null;
    const different = visible && group === 'featured' && photo.getAttribute('src') !== item.src;
    ghost.hidden = !different;
    if (!different) ghost.removeAttribute('src');
    if (different) {
      ghost.src = photo.getAttribute('src');
      ghost.style.width = rect.width + 'px';
      ghost.style.height = rect.height + 'px';
    }
    slides.forEach(sizeSlide);
  }
  const flight = spring(0, drawViewer, .35);
  const slideX = spring(0, drawViewer, .36);
  const magnify = spring(1, drawViewer, .29);
  const panX = spring(0, drawViewer, .28, .15);
  const panY = spring(0, drawViewer, .28, .15);
  function place(el, x, y, scale) {
    el.style.transform = 'translate(-50%, -50%) translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0) scale(' + scale.toFixed(5) + ')';
  }
  function drawViewer() {
    if (!viewer.open || !frame || !entries) return;
    const at = slideX.x, closest = Math.round(at);
    if (mounted !== closest) mount(closest);
    const p = clamp(flight.x, 0, 1);
    const motion = reduce.matches ? 1 : p;
    const ox = origin ? origin.x*(1-motion) : 0;
    const oy = origin ? origin.y*(1-motion) : 0;
    const show = origin ? (ghost.hidden ? clamp(p*4,0,1) : clamp((p-.25)*1.8,0,1)) : p;
    scrim.style.opacity = p;
    info.style.opacity = tools.style.opacity = clamp(2*p-1,0,1);
    for (const slide of slides) {
      const delta = slide.offset - at;
      const current = Math.abs(delta) < .501 && slide.offset === closest;
      const visible = Math.abs(delta) < 1 && (current || (!expanded && p > .96));
      slide.el.style.visibility = visible ? 'visible' : 'hidden';
      if (!visible) continue;
      const x = delta * (frame.width + 40);
      const k = origin ? Math.min(origin.w/slide.w, origin.h/slide.h) : .93;
      place(slide.el, x + ox + panX.x, oy + panY.x, (k + (1-k)*motion) * magnify.x);
      slide.el.style.opacity = Math.min(1, (1 - Math.abs(delta))*2.4) * show;
    }
    if (!ghost.hidden) {
      ghost.style.opacity = clamp(1 - show, 0, 1);
      const scale = 1 + (Math.min(slides[1].w/origin.w,slides[1].h/origin.h) - 1)*motion;
      place(ghost, ox, oy, scale);
    }
  }
  function panLimit(axis, factor = magnify.goal) {
    const length = axis === 'x' ? slides[1].w : slides[1].h;
    const max = axis === 'x' ? frame.width : frame.height;
    return Math.max(0, (length*factor - max)/2);
  }
  function resetZoom(immediate = false) {
    expanded = false;
    name(zoom, t.zoom);
    setIcon(zoom, 'in');
    canvas.classList.remove('enlarged');
    for (const s of [panX,panY,magnify]) s[immediate ? 'set':'to'](s === magnify ? 1 : 0);
  }
  function toggleZoom(e) {
    if (expanded) { resetZoom(); return; }
    if (closing) reopen();
    slideX.to(Math.round(slideX.x));
    expanded = true;
    name(zoom, t.resetZoom);
    setIcon(zoom, 'out');
    canvas.classList.add('enlarged');
    const scale = frame.width < 600 ? 3 : 2;
    magnify.to(scale);
    if (e && e.target.tagName === 'IMG') {
      const x = (frame.left + frame.width/2 - e.clientX)*(scale-1);
      const y = (frame.top + frame.height/2 - e.clientY)*(scale-1);
      panX.to(clamp(x,-panLimit('x'),panLimit('x')));
      panY.to(clamp(y,-panLimit('y'),panLimit('y')));
    }
  }
  function reopen() { closing = false; flight.to(1); }
  function openViewer(el, source = el) {
    closeMenus();
    playback(false);
    clearTimeout(wheelEnd);
    position.set(Math.round(position.x));
    returnTo = source;
    group = el.dataset.gallery;
    entries = all('[data-gallery="' + group + '"]').map(describe);
    const start = entries.findIndex(item => item.el === el);
    mounted = -1;
    slideX.set(start);
    resetZoom(true);
    flight.set(0);
    lockY = scrollY;
    document.documentElement.style.setProperty('--lock', -lockY + 'px');
    document.documentElement.classList.add('viewing');
    viewer.showModal();
    measureOrigin();
    drawViewer();
    if (reduce.matches) appear($('#viewer-content'),0,120);
    $('#dismiss').focus({preventScroll:true});
    reopen();
  }
  let lockY = 0;
  function unlockPage() {
    const root = document.documentElement;
    if (!root.classList.contains('viewing')) return;
    root.classList.remove('viewing');
    root.style.removeProperty('--lock');
    window.scrollTo({top: lockY, behavior: 'instant'});
  }
  viewer.addEventListener('close', unlockPage);
  function closeViewer() {
    if (closing || !viewer.open) return;
    closing = true;
    canvas.classList.remove('flicking');
    slideX.to(Math.round(slideX.x));
    resetZoom();
    measureOrigin();
    flight.to(0, undefined, () => {
      if (returnTo?.classList.contains('cover')) returnTo = cards[active];
      if (group === 'concept' && returnTo !== proof) returnTo = index[showing];
      viewer.close();
      unlockPage();
      returnTo?.focus({preventScroll:true});
      if (group === 'concept' && returnTo?.matches(':focus-visible') && returnTo !== proof) {
        returnTo.scrollIntoView({block:'nearest', behavior:'instant'});
      }
      frame = null;
      closing = false;
    });
  }
  function paginate(direction) {
    if (closing) reopen();
    resetZoom();
    slideX.to(Math.round(slideX.goal) + direction);
    if (reduce.matches) appear(canvas,0,140);
  }
  $('#dismiss').onclick = closeViewer;
  $('#view-prev').onclick = () => paginate(-1);
  $('#view-next').onclick = () => paginate(1);
  viewer.addEventListener('cancel', e => { e.preventDefault(); closeViewer(); });
  viewer.addEventListener('keydown', e => {
    if (['ArrowLeft','ArrowRight'].includes(e.key)) {
      e.preventDefault();
      paginate(e.key === 'ArrowLeft' ? -1 : 1);
    }
    if (e.key === '+' || e.key === '=') { if (!expanded) toggleZoom(); }
    if (e.key === '-') resetZoom();
  });
  zoom.onclick = toggleZoom;
  viewer.addEventListener('click', e => {
    if (e.target.closest('button')) return;
    if (e.target.tagName === 'IMG') toggleZoom(e);
    else if (!e.target.closest('.viewer-info')) closeViewer();
  });
  let grabX, grabY, slideFrom;
  function rubberBand(value, max, size) {
    const within = clamp(value, -max, max), over = value - within;
    return within + over*size*.55/(size + .55*Math.abs(over));
  }
  dragSurface(canvas, {
    anyAxis: () => expanded,
    down() {
      if (closing) reopen();
      slideX.stop(); panX.stop(); panY.stop();
      grabX = panX.x; grabY = panY.x; slideFrom = slideX.x;
    },
    start() { canvas.classList.add('flicking'); },
    move(x, y) {
      if (expanded) {
        panX.set(rubberBand(grabX+x,panLimit('x'),frame.width));
        panY.set(rubberBand(grabY+y,panLimit('y'),frame.height));
      } else {
        slideX.set(slideFrom - x/(frame.width+40));
      }
    },
    end(vx,vy) {
      canvas.classList.remove('flicking');
      if (expanded) {
        for (const [axis,s,v] of [['x',panX,vx],['y',panY,vy]]) {
          const velocity = clamp(v,-2400,2400), max = panLimit(axis);
          s.to(clamp(s.x+velocity*.13,-max,max), velocity);
        }
      } else {
        const velocity = clamp(-vx/(frame.width+40), -5, 5);
        slideX.to(Math.round(slideX.x + velocity*.18), velocity);
      }
    },
    tap() { slideX.to(Math.round(slideX.x)); }
  });
  window.addEventListener('resize', () => {
    if (!viewer.open) return;
    resetZoom(true);
    measureOrigin();
    drawViewer();
  });
  function bindImage(link, getEntry) {
    link.addEventListener('click', e => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !viewer.showModal) return;
      e.preventDefault();
      const entry = getEntry();
      const i = cards.indexOf(entry);
      if (i !== -1 && active !== i) select(i);
      else openViewer(entry,link);
    });
  }
  all('[data-gallery]').forEach(entry => bindImage(entry, () => entry));
  bindImage(feature, () => cards[active]);
  bindImage(proof, () => index[showing]);

  // Smooth wheel scrolling for mice. Touch screens and trackpads keep their native momentum.
  // Not on macOS (its own scrolling is already smooth) and switched off for good as soon as a trackpad shows up.
  if (!reduce.matches && !/Mac|iPhone|iPad/.test(navigator.platform) && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    let trackpad = false;
    const root = document.scrollingElement;
    let goal = scrollY, now = scrollY, frame = 0, before = 0;
    const limit = () => root.scrollHeight - innerHeight;
    const inner = el => {
      if (el.closest('dialog[open]')) return true;
      for (; el && el !== root && el !== document.body; el = el.parentElement) {
        const y = getComputedStyle(el).overflowY;
        if ((y === 'auto' || y === 'scroll') && el.scrollHeight > el.clientHeight + 1) return true;
      }
      return false;
    };
    const run = time => {
      const dt = Math.min(50, time - before || 16);
      before = time;
      now += (goal - now) * (1 - Math.exp(-dt / 85));
      if (Math.abs(goal - now) < .5) { now = goal; frame = 0; } else frame = requestAnimationFrame(run);
      window.scrollTo({top: now, behavior: 'instant'});
    };
    addEventListener('wheel', e => {
      if (trackpad || e.defaultPrevented || e.ctrlKey || !e.deltaY || inner(e.target)) return;
      const notch = e.deltaMode === 1 || (e.deltaMode === 0 && !e.deltaX && e.wheelDeltaY && Math.abs(e.wheelDeltaY) % 120 === 0);
      if (!notch) { trackpad = true; return; }
      e.preventDefault();
      if (!frame) { goal = now = scrollY; before = 0; }
      goal = Math.max(0, Math.min(limit(), goal + e.deltaY * (e.deltaMode === 1 ? 40 : 1)));
      if (!frame) frame = requestAnimationFrame(run);
    }, {passive: false});
    addEventListener('scroll', () => { if (!frame) goal = now = scrollY; }, {passive: true});
  }
  // Pictures are fetched and decoded well before they scroll into view, so a fast fling never waits for them.
  if ('IntersectionObserver' in window) {
    const warm = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const img = entry.target;
        warm.unobserve(img);
        img.loading = 'eager';
        if (img.decode) img.decode().catch(() => {});
      }
    }, {rootMargin: '2500px 0px'});
    all('img[loading=lazy]').forEach(img => warm.observe(img));
  }
  reduce.addEventListener('change', () => {
    if (reduce.matches) playback(false);
    position.set(Math.round(position.goal));
    document.getAnimations().forEach(animation => animation.cancel());
  });
})();

