import { legalMoves } from './chess.js';

const $ = (id) => document.getElementById(id);
const GLYPH = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
const glyph = (t) => GLYPH[t] + '\uFE0E';
const NAMES = { w: 'سفید', b: 'سیاه' };
const REASONS = {
  checkmate: 'کیش و مات', stalemate: 'پات (مساوی)', insufficient: 'مساوی: مهره‌ی کافی برای مات وجود ندارد',
  fifty: 'مساوی: قانون ۵۰ حرکت', repetition: 'مساوی: تکرار سه‌باره‌ی موقعیت', resign: 'تسلیم',
};

let ws = null, code = '', token = '', snap = null, legal = [], sel = null;
let retry = 0, everOpened = false, leaving = false, pingTimer = null, toastTimer = null;

const tokenKey = (c) => 'taha-chess-token-' + c;
const randomToken = () => crypto.randomUUID();
const normCode = (v) => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 3000);
}
function lobbyError(msg) { $('lobby-error').textContent = msg || ''; }

$('btn-create').onclick = async () => {
  lobbyError('');
  const t = randomToken();
  try {
    const r = await fetch('/api/create', { method: 'POST', body: JSON.stringify({ token: t }) });
    if (!r.ok) throw new Error();
    const { code: c } = await r.json();
    sessionStorage.setItem(tokenKey(c), t);
    enter(c);
  } catch { lobbyError('ساخت اتاق انجام نشد. دوباره تلاش کن.'); }
};

$('join-form').onsubmit = async (e) => {
  e.preventDefault();
  lobbyError('');
  const c = normCode($('code-input').value);
  if (c.length !== 5) return lobbyError('کد اتاق ۵ حرفی است.');
  try {
    const r = await fetch('/api/room/' + c);
    if (r.status === 404) return lobbyError('اتاقی با این کد پیدا نشد.');
    if (!r.ok) throw new Error();
    enter(c);
  } catch { lobbyError('اتصال به سرور برقرار نشد.'); }
};
$('code-input').oninput = (e) => (e.target.value = normCode(e.target.value));

function enter(c) {
  code = c;
  token = sessionStorage.getItem(tokenKey(c));
  if (!token) { token = randomToken(); sessionStorage.setItem(tokenKey(c), token); }
  history.replaceState(null, '', '?room=' + c);
  $('lobby').hidden = true; $('game').hidden = false;
  $('room-code').textContent = c;
  leaving = false; retry = 0; everOpened = false; snap = null;
  connect();
}

function leave() {
  leaving = true;
  if (ws) ws.close();
  clearInterval(pingTimer);
  history.replaceState(null, '', location.pathname);
  $('game').hidden = true; $('lobby').hidden = false;
}

function setConn(on, text) {
  $('conn').className = 'conn' + (on ? ' on' : '');
  $('conn').lastElementChild.textContent = text;
}

function connect() {
  setConn(false, 'در حال اتصال…');
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/ws/${code}?token=${encodeURIComponent(token)}`);
  ws.onopen = () => {
    everOpened = true; retry = 0; setConn(true, 'متصل');
    clearInterval(pingTimer);
    pingTimer = setInterval(() => ws.readyState === 1 && ws.send('ping'), 25000);
  };
  ws.onmessage = (e) => {
    if (e.data === 'pong') return;
    let d; try { d = JSON.parse(e.data); } catch { return; }
    if (d.type === 'state') { snap = d; sel = null; update(); }
    else if (d.type === 'error') toast(d.message);
  };
  ws.onclose = () => {
    clearInterval(pingTimer);
    if (leaving) return;
    setConn(false, 'اتصال قطع شد');
    if (!everOpened && retry >= 3) {
      leave(); lobbyError('اتاق پیدا نشد یا اتصال برقرار نشد.'); return;
    }
    setTimeout(() => { if (!leaving) connect(); }, Math.min(1000 * 2 ** retry++, 8000));
  };
}
const send = (o) => ws && ws.readyState === 1 && ws.send(JSON.stringify(o));

function update() {
  const myTurn = snap.you && snap.you === snap.turn && !snap.result && snap.seated.b;
  legal = myTurn ? legalMoves(snap) : [];
  render();
}

function render() {
  const s = snap, flip = s.you === 'b';
  const targets = new Map();
  if (sel != null) for (const m of legal) if (m.from === sel) targets.set(m.to, true);
  const checkSq = s.check ? s.board.indexOf(s.turn + 'K') : -1;

  let html = '';
  for (let d = 0; d < 64; d++) {
    const i = flip ? 63 - d : d, r = i >> 3, c = i & 7, p = s.board[i];
    const cls = ['sq', (r + c) & 1 ? 'dark' : 'light'];
    if (s.last && (s.last.from === i || s.last.to === i)) cls.push('last');
    if (i === sel) cls.push('sel');
    if (i === checkSq) cls.push('check');
    if (targets.has(i)) cls.push('target', p || (s.board[sel] && s.board[sel][1] === 'P' && i === s.ep) ? 'cap' : 'x');
    const lblR = (d & 7) === 0 ? `<span class="lbl r">${8 - r}</span>` : '';
    const lblF = d >= 56 ? `<span class="lbl f">${'abcdefgh'[c]}</span>` : '';
    html += `<button class="${cls.join(' ')}" data-i="${i}" role="gridcell" aria-label="${'abcdefgh'[c]}${8 - r}">${lblR}${lblF}${p ? `<span class="p ${p[0]}">${glyph(p[1])}</span>` : ''}</button>`;
  }
  $('board').innerHTML = html;

  const bottom = s.you || 'w', top = bottom === 'w' ? 'b' : 'w';
  fillBar('bar-top', top); fillBar('bar-bottom', bottom);

  const st = $('status'); let msg = '', alert = false;
  if (!s.you) msg = 'شما تماشاگر هستید.';
  if (!s.seated.b) msg = 'منتظر ورود بازیکن دوم… کد اتاق را برای دوستت بفرست: ' + code;
  else if (s.result) {
    const r = s.result;
    msg = r.winner ? `${REASONS[r.reason] === 'تسلیم' ? 'تسلیم' : REASONS[r.reason]}! برنده: ${NAMES[r.winner]}` : REASONS[r.reason];
    if (s.you && r.winner) msg += r.winner === s.you ? ' — تبریک، بردی! 🎉' : ' — این دست را باختی.';
    alert = true;
  } else if (s.you) {
    msg = s.you === s.turn ? 'نوبت شماست.' : 'نوبت حریف است…';
    if (s.check) { msg += ' کیش!'; alert = true; }
  } else msg = 'نوبت ' + NAMES[s.turn];
  if (s.seated.b && !s.result && s.you && !s.online[s.you === 'w' ? 'b' : 'w']) msg += ' (حریف آفلاین است)';
  st.textContent = msg; st.classList.toggle('alert', alert);

  $('btn-resign').hidden = !(s.you && s.seated.b && !s.result);
  const rb = $('btn-rematch');
  rb.hidden = !(s.you && s.result);
  if (s.you && s.result) {
    const opp = s.you === 'w' ? 'b' : 'w';
    rb.textContent = s.rematch[s.you] ? 'منتظر پاسخ حریف…' : s.rematch[opp] ? 'حریف بازی مجدد می‌خواهد — قبول' : 'بازی مجدد';
    rb.disabled = !!s.rematch[s.you];
  }
}

function fillBar(id, color) {
  const el = $(id), s = snap;
  const seated = color === 'w' ? s.seated.w : s.seated.b;
  el.className = 'player' + (!s.result && seated && s.seated.b && s.turn === color ? ' turn' : '');
  el.innerHTML = `<i class="dot ${s.online[color] ? 'on' : ''}"></i><i class="sw ${color}"></i><span class="pname"></span>`;
  el.lastElementChild.textContent = seated
    ? NAMES[color] + (s.you === color ? ' (شما)' : '') + (s.online[color] ? '' : ' — آفلاین')
    : NAMES[color] + ' — در انتظار ورود…';
}

$('board').onclick = (e) => {
  const b = e.target.closest('.sq'); if (!b || !snap) return;
  const i = +b.dataset.i;
  if (sel != null) {
    const ms = legal.filter((m) => m.from === sel && m.to === i);
    if (ms.length) {
      if (ms[0].promo) return askPromo(sel, i);
      send({ type: 'move', from: sel, to: i });
      sel = null; return;
    }
  }
  const p = snap.board[i];
  sel = legal.some((m) => m.from === i) && p && p[0] === snap.you && i !== sel ? i : null;
  render();
};

function askPromo(from, to) {
  const box = $('promo-opts'); box.innerHTML = '';
  for (const t of 'QRBN') {
    const bt = document.createElement('button');
    bt.className = snap.you; bt.textContent = glyph(t);
    bt.onclick = () => { $('promo').hidden = true; send({ type: 'move', from, to, promo: t }); sel = null; };
    box.appendChild(bt);
  }
  $('promo').hidden = false;
}
$('promo').onclick = (e) => { if (e.target.id === 'promo') { $('promo').hidden = true; sel = null; render(); } };

$('btn-resign').onclick = () => { if (confirm('مطمئنی می‌خواهی تسلیم شوی؟')) send({ type: 'resign' }); };
$('btn-rematch').onclick = () => send({ type: 'rematch' });
$('btn-leave').onclick = leave;
$('code-chip').onclick = async () => { try { await navigator.clipboard.writeText(code); toast('کد اتاق کپی شد'); } catch { toast(code); } };
$('btn-share').onclick = async () => {
  const url = `${location.origin}/?room=${code}`;
  try {
    if (navigator.share) await navigator.share({ title: 'Taha Chess', text: 'بیا شطرنج بازی کنیم!', url });
    else { await navigator.clipboard.writeText(url); toast('لینک دعوت کپی شد'); }
  } catch {}
};

const q = new URLSearchParams(location.search).get('room');
if (q) { $('code-input').value = normCode(q); $('join-form').requestSubmit(); }
