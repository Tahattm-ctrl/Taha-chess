
import { legalMoves } from './chess.js';

const $ = (id) => document.getElementById(id);
const GLYPH = { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞', P: '♟' };
const glyph = (t) => GLYPH[t] + '\uFE0E';
const NAMES = { w: 'سفید', b: 'سیاه' };
const REASONS = {
  checkmate: 'کیش و مات',
  stalemate: 'پات (مساوی)',
  insufficient: 'مساوی: مهره‌ی کافی برای مات وجود ندارد',
  fifty: 'مساوی: قانون ۵۰ حرکت',
  repetition: 'مساوی: تکرار سه‌باره‌ی موقعیت',
  resign: 'تسلیم',
};

let ws = null, code = '', token = '', snap = null, legal = [], sel = null;
let retry = 0, everOpened = false, leaving = false;
let pingTimer = null, toastTimer = null;

let audioContext = null;
let audioStarting = null;
let soundEnabled = false;

// -------------------- SOUND SYSTEM --------------------

function initAudio() {
  try {
    if (!audioContext) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return Promise.resolve(false);
      audioContext = new AudioCtx();
    }

    if (audioContext.state === 'running') {
      return Promise.resolve(true);
    }

    if (!audioStarting) {
      audioStarting = audioContext.resume()
        .then(() => audioContext.state === 'running')
        .catch(() => false)
        .finally(() => {
          audioStarting = null;
        });
    }

    return audioStarting;
  } catch {
    return Promise.resolve(false);
  }
}

// -------------------- SOUND TOGGLE BUTTON --------------------

const soundButton = document.createElement('button');

soundButton.type = 'button';
soundButton.textContent = '🔇 صدا خاموش';
soundButton.setAttribute('aria-label', 'روشن یا خاموش کردن صدا');

Object.assign(soundButton.style, {
  position: 'fixed',
  bottom: '16px',
  left: '16px',
  zIndex: '99999',
  padding: '11px 16px',
  border: '1px solid #ead9b5',
  borderRadius: '12px',
  background: '#18303f',
  color: '#ffffff',
  fontSize: '14px',
  fontWeight: 'bold',
  cursor: 'pointer',
  boxShadow: '0 3px 12px #0005'
});

document.body.appendChild(soundButton);

soundButton.addEventListener('click', async () => {
  if (soundEnabled) {
    soundEnabled = false;
    soundButton.textContent = '🔇 صدا خاموش';
    return;
  }

  soundButton.disabled = true;
  soundButton.textContent = 'در حال فعال‌سازی...';

  const ready = await initAudio();

  soundButton.disabled = false;

  if (!ready) {
    soundButton.textContent = '⚠️ فعال‌سازی ناموفق';
    return;
  }

  soundEnabled = true;
  soundButton.textContent = '🔊 صدا روشن';

  playTone(660, 0.15, 0, 0.06);
});

// -------------------- SOUND EFFECTS --------------------

async function playTone(
  freq,
  duration,
  delay = 0,
  volume = 0.045,
  type = 'sine'
) {
  if (!soundEnabled) return;

  const ready = await initAudio();

  if (!ready || !audioContext || !soundEnabled) return;

  try {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const start = audioContext.currentTime + delay;

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    oscillator.connect(gain);
    gain.connect(audioContext.destination);

    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);

    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  } catch {}
}

function playSound(kind) {
  if (!soundEnabled) return;

  switch (kind) {
    case 'move':
      playTone(520, 0.075, 0, 0.04);
      break;

    case 'capture':
      playTone(390, 0.09, 0, 0.05, 'triangle');
      playTone(260, 0.10, 0.055, 0.04, 'triangle');
      break;

    case 'check':
      playTone(740, 0.12, 0, 0.05);
      playTone(620, 0.13, 0.12, 0.045);
      break;

    case 'checkmate':
      playTone(520, 0.18, 0, 0.055);
      playTone(390, 0.20, 0.16, 0.05);
      playTone(260, 0.32, 0.34, 0.05);
      break;

    case 'end':
      playTone(440, 0.16, 0, 0.045);
      playTone(330, 0.22, 0.17, 0.045);
      break;

    case 'promote':
      playTone(520, 0.12, 0, 0.04);
      playTone(660, 0.12, 0.12, 0.04);
      playTone(790, 0.18, 0.24, 0.04);
      break;
  }
}

function handleMoveSound(previous, current) {
  if (!previous || !current) return;

  const oldBoard = previous.board;
  const newBoard = current.board;
  const boardChanged = oldBoard.join('') !== newBoard.join('');

  if (!previous.result && current.result && !boardChanged) {
    playSound(
      current.result.reason === 'checkmate' ? 'checkmate' : 'end'
    );
    return;
  }

  if (!boardChanged || !current.last) return;

  const from = current.last.from;
  const to = current.last.to;
  const movedPiece = oldBoard[from];

  if (!movedPiece) return;

  const isPawn = movedPiece[1] === 'P';
  const isDiagonal = (from & 7) !== (to & 7);

  const isCapture =
    !!oldBoard[to] ||
    (isPawn && isDiagonal && !oldBoard[to]);

  if (current.result?.reason === 'checkmate') {
    playSound('checkmate');
  } else if (current.result) {
    playSound('end');
  } else if (current.check) {
    playSound('check');
  } else if (isCapture) {
    playSound('capture');
  } else {
    playSound('move');
  }

  if (isPawn && (to < 8 || to >= 56) && !current.result) {
    playSound('promote');
  }
}

// -------------------- ANIMATION --------------------

function animateLastMove(previous, current) {
  if (!previous || !current?.last) return;
  if (previous.board.join('') === current.board.join('')) return;

  const from = current.last.from;
  const to = current.last.to;
  const board = $('board');

  const oldPiece = board.querySelector(
    `.sq[data-i="${from}"] .p`
  );

  if (!oldPiece) return;

  const oldRect = oldPiece.getBoundingClientRect();

  requestAnimationFrame(() => {
    const newPiece = board.querySelector(
      `.sq[data-i="${to}"] .p`
    );

    if (!newPiece) return;

    const newRect = newPiece.getBoundingClientRect();
    const dx = oldRect.left - newRect.left;
    const dy = oldRect.top - newRect.top;

    try {
      newPiece.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)` },
          { transform: 'translate(0, 0)' },
        ],
        {
          duration: 180,
          easing: 'cubic-bezier(0.2, 0.75, 0.25, 1)',
        }
      );
    } catch {}
  });
}

// -------------------- GENERAL --------------------

const tokenKey = (c) => 'taha-chess-token-' + c;
const randomToken = () => crypto.randomUUID();
const normCode = (v) =>
  v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3000);
}

function lobbyError(msg) {
  $('lobby-error').textContent = msg || '';
}

// -------------------- CREATE ROOM --------------------

$('btn-create').onclick = async () => {
  lobbyError('');
  const t = randomToken();

  try {
    const r = await fetch('/api/create', {
      method: 'POST',
      body: JSON.stringify({ token: t }),
    });

    if (!r.ok) throw new Error();

    const { code: c } = await r.json();
    sessionStorage.setItem(tokenKey(c), t);
    enter(c);
  } catch {
    lobbyError('ساخت اتاق انجام نشد. دوباره تلاش کن.');
  }
};

// -------------------- JOIN ROOM --------------------

$('join-form').onsubmit = async (e) => {
  e.preventDefault();
  lobbyError('');

  const c = normCode($('code-input').value);

  if (c.length !== 5) {
    return lobbyError('کد اتاق ۵ حرفی است.');
  }

  try {
    const r = await fetch('/api/room/' + c);

    if (r.status === 404) {
      return lobbyError('اتاقی با این کد پیدا نشد.');
    }

    if (!r.ok) throw new Error();

    enter(c);
  } catch {
    lobbyError('اتصال به سرور برقرار نشد.');
  }
};

$('code-input').oninput = (e) => {
  e.target.value = normCode(e.target.value);
};

// -------------------- ENTER GAME --------------------

function enter(c) {
  code = c;
  token = sessionStorage.getItem(tokenKey(c));

  if (!token) {
    token = randomToken();
    sessionStorage.setItem(tokenKey(c), token);
  }

  history.replaceState(null, '', '?room=' + c);

  $('lobby').hidden = true;
  $('game').hidden = false;
  $('room-code').textContent = c;

  leaving = false;
  retry = 0;
  everOpened = false;
  snap = null;
  sel = null;

  connect();
}

// -------------------- LEAVE --------------------

function leave() {
  leaving = true;

  if (ws) ws.close();

  clearInterval(pingTimer);

  history.replaceState(null, '', location.pathname);

  $('game').hidden = true;
  $('lobby').hidden = false;
}

// -------------------- CONNECTION --------------------

function setConn(on, text) {
  $('conn').className = 'conn' + (on ? ' on' : '');
  $('conn').lastElementChild.textContent = text;
}

function connect() {
  setConn(false, 'در حال اتصال…');

  const proto = location.protocol === 'https:' ? 'wss' : 'ws';

  ws = new WebSocket(
    `${proto}://${location.host}/ws/${code}?token=${encodeURIComponent(token)}`
  );

  ws.onopen = () => {
    everOpened = true;
    retry = 0;

    setConn(true, 'متصل');
    clearInterval(pingTimer);

    pingTimer = setInterval(() => {
      if (ws.readyState === 1) ws.send('ping');
    }, 25000);
  };

  ws.onmessage = (e) => {
    if (e.data === 'pong') return;

    let d;

    try {
      d = JSON.parse(e.data);
    } catch {
      return;
    }

    if (d.type === 'state') {
      const previous = snap;

      handleMoveSound(previous, d);
      animateLastMove(previous, d);

      snap = d;
      sel = null;

      update();
    } else if (d.type === 'error') {
      toast(d.message);
    }
  };

  ws.onclose = () => {
    clearInterval(pingTimer);

    if (leaving) return;

    setConn(false, 'اتصال قطع شد');

    if (!everOpened && retry >= 3) {
      leave();
      lobbyError('اتاق پیدا نشد یا اتصال برقرار نشد.');
      return;
    }

    setTimeout(() => {
      if (!leaving) connect();
    }, Math.min(1000 * 2 ** retry++, 8000));
  };
}

const send = (o) => {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(o));
  }
};

// -------------------- UPDATE --------------------

function update() {
  const myTurn =
    snap.you &&
    snap.you === snap.turn &&
    !snap.result &&
    snap.seated.b;

  legal = myTurn ? legalMoves(snap) : [];
  render();
}

// -------------------- RENDER BOARD --------------------

function render() {
  const s = snap;
  const flip = s.you === 'b';

  const targets = new Map();

  if (sel != null) {
    for (const m of legal) {
      if (m.from === sel) targets.set(m.to, true);
    }
  }

  const checkSq = s.check
    ? s.board.indexOf(s.turn + 'K')
    : -1;

  let html = '';

  for (let d = 0; d < 64; d++) {
    const i = flip ? 63 - d : d;
    const r = i >> 3;
    const c = i & 7;
    const p = s.board[i];

    const cls = [
      'sq',
      (r + c) & 1 ? 'dark' : 'light',
    ];

    if (s.last && (s.last.from === i || s.last.to === i)) {
      cls.push('last');
    }

    if (i === sel) cls.push('sel');
    if (i === checkSq) cls.push('check');

    if (targets.has(i)) {
      cls.push(
        'target',
        p ||
        (
          s.board[sel] &&
          s.board[sel][1] === 'P' &&
          i === s.ep
        )
          ? 'cap'
          : 'x'
      );
    }

    const lblR = (d & 7) === 0
      ? `<span class="lbl r">${8 - r}</span>`
      : '';

    const lblF = d >= 56
      ? `<span class="lbl f">${'abcdefgh'[c]}</span>`
      : '';

    html += `
      <button
        class="${cls.join(' ')}"
        data-i="${i}"
        role="gridcell"
        aria-label="${'abcdefgh'[c]}${8 - r}"
      >
        ${lblR}
        ${lblF}
        ${
          p
            ? `<span class="p ${p[0]}">${glyph(p[1])}</span>`
            : ''
        }
      </button>
    `;
  }

  $('board').innerHTML = html;

  const bottom = s.you || 'w';
  const top = bottom === 'w' ? 'b' : 'w';

  fillBar('bar-top', top);
  fillBar('bar-bottom', bottom);

  const st = $('status');

  let msg = '';
  let alert = false;

  if (!s.you) {
    msg = 'شما تماشاگر هستید.';
  }

  if (!s.seated.b) {
    msg = 'منتظر ورود بازیکن دوم… کد اتاق را برای دوستت بفرست: ' + code;
  } else if (s.result) {
    const r = s.result;

    msg =
      r.winner
        ? `${REASONS[r.reason] === 'تسلیم' ? 'تسلیم' : REASONS[r.reason]}! برنده: ${NAMES[r.winner]}`
        : REASONS[r.reason];

    if (s.you && r.winner) {
      msg += r.winner === s.you
        ? ' — تبریک، بردی! 🎉'
        : ' — این دست را باختی.';
    }

    alert = true;
  } else if (s.you) {
    msg = s.you === s.turn
      ? 'نوبت شماست.'
      : 'نوبت حریف است…';

    if (s.check) {
      msg += ' کیش!';
      alert = true;
    }
  } else {
    msg = 'نوبت ' + NAMES[s.turn];
  }

  if (
    s.seated.b &&
    !s.result &&
    s.you &&
    !s.online[s.you === 'w' ? 'b' : 'w']
  ) {
    msg += ' (حریف آفلاین است)';
  }

  st.textContent = msg;
  st.classList.toggle('alert', alert);

  $('btn-resign').hidden = !(
    s.you && s.seated.b && !s.result
  );

  const rb = $('btn-rematch');

  rb.hidden = !(s.you && s.result);

  if (s.you && s.result) {
    const opp = s.you === 'w' ? 'b' : 'w';

    rb.textContent = s.rematch[s.you]
      ? 'منتظر پاسخ حریف…'
      : s.rematch[opp]
        ? 'حریف بازی مجدد می‌خواهد — قبول'
        : 'بازی مجدد';

    rb.disabled = !!s.rematch[s.you];
  }
}

// -------------------- PLAYER BARS --------------------

function fillBar(id, color) {
  const el = $(id);
  const s = snap;

  const seated = color === 'w'
    ? s.seated.w
    : s.seated.b;

  el.className =
    'player' +
    (
      !s.result &&
      seated &&
      s.seated.b &&
      s.turn === color
        ? ' turn'
        : ''
    );

  el.innerHTML = `
    <i class="dot ${s.online[color] ? 'on' : ''}"></i>
    <i class="sw ${color}"></i>
    <span class="pname"></span>
  `;

  el.lastElementChild.textContent = seated
    ? NAMES[color] +
      (s.you === color ? ' (شما)' : '') +
      (s.online[color] ? '' : ' — آفلاین')
    : NAMES[color] + ' — در انتظار ورود…';
}

// -------------------- BOARD CLICK --------------------

$('board').onclick = (e) => {
  const b = e.target.closest('.sq');

  if (!b || !snap) return;

  const i = +b.dataset.i;

  if (sel != null) {
    const ms = legal.filter(
      (m) => m.from === sel && m.to === i
    );

    if (ms.length) {
      if (ms[0].promo) {
        return askPromo(sel, i);
      }

      send({
        type: 'move',
        from: sel,
        to: i,
      });

      sel = null;
      return;
    }
  }

  const p = snap.board[i];

  sel =
    legal.some((m) => m.from === i) &&
    p &&
    p[0] === snap.you &&
    i !== sel
      ? i
      : null;

  render();
};

// -------------------- PROMOTION --------------------

function askPromo(from, to) {
  const box = $('promo-opts');
  box.innerHTML = '';

  for (const t of 'QRBN') {
    const bt = document.createElement('button');

    bt.className = snap.you;
    bt.textContent = glyph(t);

    bt.onclick = () => {
      $('promo').hidden = true;

      send({
        type: 'move',
        from,
        to,
        promo: t,
      });

      sel = null;
    };

    box.appendChild(bt);
  }

  $('promo').hidden = false;
}

$('promo').onclick = (e) => {
  if (e.target.id === 'promo') {
    $('promo').hidden = true;
    sel = null;
    render();
  }
};

// -------------------- GAME BUTTONS --------------------

$('btn-resign').onclick = () => {
  if (confirm('مطمئنی می‌خواهی تسلیم شوی؟')) {
    send({ type: 'resign' });
  }
};

$('btn-rematch').onclick = () => {
  send({ type: 'rematch' });
};

$('btn-leave').onclick = leave;

// -------------------- COPY ROOM CODE --------------------

$('code-chip').onclick = async () => {
  try {
    await navigator.clipboard.writeText(code);
    toast('کد اتاق کپی شد');
  } catch {
    toast(code);
  }
};

// -------------------- SHARE GAME --------------------

$('btn-share').onclick = async () => {
  const url = `${location.origin}/?room=${code}`;

  try {
    if (navigator.share) {
      await navigator.share({
        title: 'Taha Chess',
        text: 'بیا شطرنج بازی کنیم!',
        url,
      });
    } else {
      await navigator.clipboard.writeText(url);
      toast('لینک دعوت کپی شد');
    }
  } catch {}
};

// -------------------- AUTO JOIN --------------------

const q = new URLSearchParams(location.search).get('room');

if (q) {
  $('code-input').value = normCode(q);
  $('join-form').requestSubmit();
               }
    
