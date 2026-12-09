// Coach sign-in and the "My plays" drawer. Everything a user typed is rendered with
// textContent, never innerHTML.
import { backend } from './backend.js';
import { listMyPlays, savePlay, setShared, deletePlay, shareUrl, PlayError } from './plays.js';

const $ = (sel) => document.querySelector(sel);

function h(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...kids.flat().filter((c) => c != null && c !== false));
  return node;
}

const AUTH_ERRORS = {
  INVALID_EMAIL_OR_PASSWORD: 'That email and password don\'t match an account.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'There\'s already an account with that email. Sign in instead.',
  PASSWORD_TOO_SHORT: 'Use a password of at least 8 characters.',
  PASSWORD_TOO_LONG: 'That password is too long.',
  INVALID_EMAIL: 'That email address doesn\'t look right.',
};
function authMessage(error) {
  if (!error) return '';
  if (error.status === 0) return 'Couldn\'t reach the server. Check your connection and try again.';
  if (error.status === 429) return 'Too many attempts. Wait a minute and try again.';
  return AUTH_ERRORS[error.code] || error.message || 'Something went wrong. Try again.';
}

const dateFmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

export class Account {
  constructor({ currentStep, openPlay, onUserChange }) {
    this.currentStep = currentStep; // () => ({ title, beat })
    this.openPlay = openPlay;       // (id) => void
    this.onUserChange = onUserChange;
    this.user = null;
    this.plays = null;
    this.mode = 'signin';
    this.busy = false;
    this.error = '';
    this.notice = '';

    this.drawer = $('#drawer');
    this.body = $('#drawerBody');
    $('#myPlaysBtn').addEventListener('click', () => this.toggle());
    $('#drawer .close').addEventListener('click', () => this.close());
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.isOpen) this.close(); });
  }

  get isOpen() { return !this.drawer.hidden; }

  async init() {
    if (!backend) { this.render(); return; }
    const { data } = await backend.auth.getSession();
    this.setUser(data?.session?.user ?? null);
  }

  setUser(user) {
    this.user = user;
    this.plays = null;
    $('#myPlaysBtn').textContent = user ? 'My plays' : 'Sign in';
    this.onUserChange?.(user);
    if (user && this.isOpen) this.refresh();
    else this.render();
  }

  open() {
    this.drawer.hidden = false;
    document.body.classList.add('drawer-open');
    this.error = ''; this.notice = '';
    if (this.user && !this.plays) this.refresh(); else this.render();
    this.body.querySelector('input')?.focus();
  }
  close() { this.drawer.hidden = true; document.body.classList.remove('drawer-open'); }
  toggle() { if (this.isOpen) this.close(); else this.open(); }

  async run(fn) {
    this.busy = true; this.error = ''; this.notice = ''; this.render();
    try { await fn(); }
    catch (err) { this.error = err instanceof PlayError ? err.message : 'Something went wrong. Try again.'; if (!(err instanceof PlayError)) console.error(err); }
    finally { this.busy = false; this.render(); }
  }

  refresh() { return this.run(async () => { this.plays = await listMyPlays(this.user.id); }); }

  // ---- rendering ------------------------------------------------------
  render() {
    const body = this.body;
    body.replaceChildren();
    if (!backend) {
      body.append(h('p', { class: 'muted', text: 'Saved plays need the backend. Start the app with `aws amplifygen3 local run`.' }));
      return;
    }
    body.append(this.user ? this.renderPlays() : this.renderAuth());
  }

  renderAuth() {
    const signup = this.mode === 'signup';
    const form = h('form', { class: 'auth', onsubmit: (e) => { e.preventDefault(); this.submitAuth(new FormData(form)); } },
      h('h2', { text: signup ? 'Create a coach account' : 'Sign in' }),
      h('p', { class: 'muted', text: 'Save plays you build, then share a link with your team.' }),
      signup && h('label', {}, h('span', { text: 'Name' }), h('input', { name: 'name', autocomplete: 'name', maxlength: 80 })),
      h('label', {}, h('span', { text: 'Email' }), h('input', { name: 'email', type: 'email', required: true, autocomplete: 'email' })),
      h('label', {}, h('span', { text: 'Password' }), h('input', { name: 'password', type: 'password', required: true, minlength: 8, autocomplete: signup ? 'new-password' : 'current-password' })),
      this.error && h('p', { class: 'error', role: 'alert', text: this.error }),
      h('button', { class: 'cta', type: 'submit', disabled: this.busy, text: this.busy ? 'One moment…' : signup ? 'Create account' : 'Sign in' }),
      h('button', { class: 'link', type: 'button', onclick: () => { this.mode = signup ? 'signin' : 'signup'; this.error = ''; this.render(); } },
        signup ? 'Already have an account? Sign in' : 'New here? Create an account'));
    return form;
  }

  async submitAuth(fd) {
    const email = String(fd.get('email') || '').trim();
    const password = String(fd.get('password') || '');
    const name = String(fd.get('name') || '').trim() || email.split('@')[0];
    this.busy = true; this.error = ''; this.render();
    const { data, error } = this.mode === 'signup'
      ? await backend.auth.signUp.email({ email, password, name })
      : await backend.auth.signIn.email({ email, password });
    this.busy = false;
    if (error) { this.error = authMessage(error); this.render(); return; }
    if (!data?.session) {
      // Only when email verification is turned on in amplify.jsonc.
      this.mode = 'signin';
      this.error = 'Check your email for a verification link, then sign in.';
      this.render();
      return;
    }
    this.setUser(data.session.user);
  }

  renderPlays() {
    const step = this.currentStep();
    const titleInput = h('input', { name: 'title', maxlength: 120, value: step.title || '', 'aria-label': 'Play title' });
    const who = this.user.name || this.user.email || 'Coach';

    const list = this.plays == null
      ? h('p', { class: 'muted', text: this.busy ? 'Loading your plays…' : '' })
      : this.plays.length === 0
        ? h('p', { class: 'muted', text: 'No saved plays yet. Pick a step from the lessons, or open a play someone shared, then save it here.' })
        : h('ul', { class: 'plays' }, this.plays.map((p) => this.renderPlay(p)));

    return h('div', { class: 'mine' },
      h('div', { class: 'who' }, h('span', { text: `Signed in as ${who}` }),
        h('button', { class: 'link', type: 'button', disabled: this.busy, onclick: () => this.signOut(), text: 'Sign out' })),
      h('form', { class: 'save', onsubmit: (e) => { e.preventDefault(); this.save(titleInput.value); } },
        h('h2', { text: 'Save what\'s on court' }),
        h('div', { class: 'row' }, titleInput, h('button', { class: 'cta', type: 'submit', disabled: this.busy, text: 'Save' }))),
      this.error && h('p', { class: 'error', role: 'alert', text: this.error }),
      this.notice && h('p', { class: 'notice', role: 'status', text: this.notice }),
      h('h2', { text: 'My plays' }),
      list);
  }

  renderPlay(p) {
    return h('li', { class: 'play' },
      h('button', { class: 'play-open', type: 'button', onclick: () => { this.openPlay(p.id); this.close(); } },
        h('span', { class: 'play-title', text: p.title }),
        h('span', { class: 'play-meta', text: `${p.is_shared ? 'Shared' : 'Private'} · ${dateFmt.format(new Date(p.updated_at))}` })),
      h('div', { class: 'play-actions' },
        h('button', { class: `pill${p.is_shared ? ' on' : ''}`, type: 'button', disabled: this.busy, 'aria-pressed': String(p.is_shared),
          title: p.is_shared ? 'Anyone with the link can view. Click to make private.' : 'Make viewable by anyone with the link',
          onclick: () => this.toggleShare(p), text: p.is_shared ? 'Shared' : 'Share' }),
        p.is_shared && h('button', { class: 'pill', type: 'button', onclick: () => this.copyLink(p), text: 'Copy link' }),
        h('button', { class: 'pill danger', type: 'button', disabled: this.busy, onclick: () => this.remove(p), text: 'Delete' })));
  }

  // ---- actions --------------------------------------------------------
  save(title) {
    return this.run(async () => {
      const { beat } = this.currentStep();
      const row = await savePlay({ title, beat: structuredClone(beat) });
      this.plays = [row, ...(this.plays || [])];
      this.notice = `Saved "${row.title}".`;
    });
  }

  toggleShare(p) {
    return this.run(async () => {
      const row = await setShared(p.id, !p.is_shared);
      p.is_shared = row.is_shared;
      p.updated_at = new Date().toISOString();
      this.notice = p.is_shared ? 'Shared. Anyone with the link can view this play.' : 'This play is private again.';
    });
  }

  async copyLink(p) {
    const url = shareUrl(p.id);
    try { await navigator.clipboard.writeText(url); this.notice = 'Link copied.'; }
    catch { this.notice = `Copy this link: ${url}`; }
    this.error = '';
    this.render();
  }

  remove(p) {
    if (!confirm(`Delete "${p.title}"? This can't be undone, and its share link will stop working.`)) return;
    return this.run(async () => {
      await deletePlay(p.id);
      this.plays = this.plays.filter((x) => x.id !== p.id);
      this.notice = `Deleted "${p.title}".`;
    });
  }

  async signOut() {
    await backend.auth.signOut();
    this.setUser(null);
  }
}
