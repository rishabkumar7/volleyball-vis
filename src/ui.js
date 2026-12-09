// DOM side of the app: chapter nav, caption, info card, controls, stamps, score.

const $ = (sel) => document.querySelector(sel);

// Saved plays carry text other people wrote, so everything that goes through innerHTML is escaped.
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

function captionHTML(text = '') {
  // *word* marks the yellow highlight, like the captions in the video.
  let i = 0;
  return text.split(/(\*[^*]+\*)/).filter(Boolean).map((part) => {
    const hot = part.startsWith('*');
    const words = (hot ? part.slice(1, -1) : part).split(/(\s+)/);
    return words.map((w) => {
      if (/^\s+$/.test(w)) return ' ';
      const delay = (i++ * 0.045).toFixed(3);
      return `<span class="word${hot ? ' hot' : ''}" style="animation-delay:${delay}s">${esc(w)}</span>`;
    }).join('');
  }).join('');
}

export class UI {
  constructor(chapters, handlers) {
    this.chapters = chapters;
    this.h = handlers;
    this.score = null;

    const nav = $('#chapters');
    nav.innerHTML = chapters.map((c, i) => `
      <button class="chapter" data-i="${i}">
        <span class="num">${String(i + 1).padStart(2, '0')}</span>
        <span class="name">${c.title}</span>
      </button>`).join('');
    nav.addEventListener('click', (e) => {
      const b = e.target.closest('.chapter');
      if (b) handlers.chapter(Number(b.dataset.i));
    });

    $('#prev').addEventListener('click', handlers.prev);
    $('#next').addEventListener('click', handlers.next);
    $('#replay').addEventListener('click', handlers.replay);
    $('#auto').addEventListener('click', handlers.toggleAuto);
    $('#labelsBtn').addEventListener('click', handlers.toggleLabels);
    $('#speed').addEventListener('click', handlers.toggleSpeed);
    $('#dots').addEventListener('click', (e) => {
      const d = e.target.closest('.dot');
      if (d) handlers.beat(Number(d.dataset.i));
    });
    document.querySelectorAll('[data-cam]').forEach((b) => b.addEventListener('click', () => handlers.camera(b.dataset.cam)));
    $('#infoToggle').addEventListener('click', () => document.body.classList.toggle('info-open'));
    $('#tooltip .close').addEventListener('click', () => this.tooltip(null));

    window.addEventListener('keydown', (e) => {
      if (e.target.closest('input, textarea')) return;
      if (e.key === 'ArrowRight') handlers.next();
      else if (e.key === 'ArrowLeft') handlers.prev();
      else if (e.key === 'r' || e.key === 'R') handlers.replay();
      else if (e.key === ' ') { e.preventDefault(); handlers.toggleAuto(); }
      else if (e.key === 'l' || e.key === 'L') handlers.toggleLabels();
      else if (e.key === 's' || e.key === 'S') handlers.toggleSpeed();
      else if (/^[1-5]$/.test(e.key)) handlers.camera(['broadcast', 'side', 'top', 'net', 'opp'][Number(e.key) - 1]);
      else if (e.key === 'Escape') this.tooltip(null);
    });
  }

  setBeat(ci, bi) {
    const ch = this.chapters[ci];
    const beat = ch.beats[bi];
    document.querySelectorAll('.chapter').forEach((b, i) => b.classList.toggle('active', i === ci));
    document.querySelector('.chapter.active')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    this.showText(beat, `${ch.kicker} · ${bi + 1}/${ch.beats.length}`, ch.kicker);

    $('#dots').innerHTML = ch.beats.map((_, i) => `<button class="dot${i === bi ? ' on' : ''}${i < bi ? ' done' : ''}" data-i="${i}" aria-label="Step ${i + 1}"></button>`).join('');
    $('#prev').disabled = ci === 0 && bi === 0;
    $('#next').disabled = ci === this.chapters.length - 1 && bi === ch.beats.length - 1;
  }

  // A saved play: one beat, outside the chapter list. Prev/next lead back to the lessons.
  setPlay(play, kicker) {
    document.querySelectorAll('.chapter').forEach((b) => b.classList.remove('active'));
    this.showText({ ...play.beat, title: play.title || play.beat.title }, kicker, kicker);
    $('#dots').innerHTML = '<button class="dot on" data-i="0" aria-label="This play"></button>';
    $('#prev').disabled = false;
    $('#next').disabled = false;
  }

  showText(beat, captionKicker, infoKicker) {
    const caption = beat.caption || beat.title || '';
    const cap = $('#captionText');
    cap.innerHTML = captionHTML(caption);
    cap.classList.toggle('long', caption.length > 48);
    $('#captionKicker').textContent = captionKicker;

    $('#infoKicker').textContent = infoKicker;
    $('#infoTitle').textContent = beat.title || '';
    $('#infoBody').textContent = beat.body || '';
    $('#infoFacts').innerHTML = (beat.facts || []).map((f) => `<li>${esc(f)}</li>`).join('');
    const card = $('#info');
    card.classList.remove('swap');
    void card.offsetWidth;
    card.classList.add('swap');
  }

  setAuto(on) {
    $('#auto').classList.toggle('on', on);
    $('#auto').setAttribute('aria-pressed', on);
  }

  setLabels(on) {
    $('#labelsBtn').classList.toggle('on', on);
    $('#labelsBtn').setAttribute('aria-pressed', on);
  }

  setSpeed(s) {
    $('#speed').textContent = `${s}×`;
    $('#speed').classList.toggle('on', s !== 1);
  }

  setCamera(name) {
    document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('on', b.dataset.cam === name));
  }

  setProgress(p) {
    const dot = document.querySelector('.dot.on');
    if (dot) dot.style.setProperty('--p', p.toFixed(3));
  }

  stamp(text, kind = 'good', sub = '') {
    const el = $('#stamp');
    if (!text) { el.className = ''; return; }
    el.innerHTML = `<div class="stamp-main">${esc(text)}</div>${sub ? `<div class="stamp-sub">${esc(sub)}</div>` : ''}`;
    el.className = '';
    void el.offsetWidth;
    el.className = `show ${kind}`;
    clearTimeout(this.stampTimer);
    this.stampTimer = setTimeout(() => el.classList.add('out'), 2200);
  }

  setScore(s) {
    const el = $('#score');
    if (!s) { el.hidden = true; this.score = null; return; }
    this.score = { ...s, sets: [...s.sets] };
    el.hidden = false;
    this.renderScore();
  }

  bumpScore(side, setWon) {
    if (!this.score) return;
    this.score[side] += 1;
    if (setWon) this.score.sets[side === 'home' ? 0 : 1] += 1;
    this.renderScore(side);
  }

  renderScore(flash) {
    const s = this.score;
    $('#score').innerHTML = `
      <div class="score-note">${esc(s.note)}</div>
      <div class="score-row home${flash === 'home' ? ' flash' : ''}"><span class="team">HOME</span><span class="sets">${s.sets[0]}</span><span class="pts">${s.home}</span></div>
      <div class="score-row away${flash === 'away' ? ' flash' : ''}"><span class="team">AWAY</span><span class="sets">${s.sets[1]}</span><span class="pts">${s.away}</span></div>`;
  }

  tooltip(player, x, y) {
    const el = $('#tooltip');
    if (!player) { el.hidden = true; return; }
    const d = player.def;
    el.querySelector('.tt-role').textContent = d.role;
    el.querySelector('.tt-role').style.color = d.color;
    el.querySelector('.tt-about').textContent = d.about;
    el.hidden = false;
    const r = el.getBoundingClientRect();
    el.style.left = `${Math.min(Math.max(12, x + 14), innerWidth - r.width - 12)}px`;
    el.style.top = `${Math.min(Math.max(12, y + 14), innerHeight - r.height - 12)}px`;
  }

  hideIntro() { $('#intro')?.classList.add('gone'); }
}
