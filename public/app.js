
let audioContext = null;
let soundEnabled = false;

function getAudioContext() {
  if (!audioContext) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    audioContext = new AudioCtx();
  }
  return audioContext;
}

function playToneNow(freq, duration, delay = 0, volume = 0.045, type = 'sine') {
  const ctx = audioContext;
  if (!ctx || ctx.state !== 'running') return;

  try {
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + delay;

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(freq, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    oscillator.connect(gain);
    gain.connect(ctx.destination);

    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);

    oscillator.onended = () => {
      oscillator.disconnect();
      gain.disconnect();
    };
  } catch (e) {
    console.warn('Audio error:', e);
  }
}

const soundButton = document.createElement('button');
soundButton.textContent = 'فعال‌سازی صدا';
soundButton.type = 'button';

Object.assign(soundButton.style, {
  position: 'fixed',
  bottom: '16px',
  right: '16px',
  zIndex: '99999',
  padding: '12px 18px',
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

soundButton.addEventListener('click', () => {
  const ctx = getAudioContext();

  if (!ctx) {
    soundButton.textContent = 'مرورگر از صدا پشتیبانی نمی‌کند';
    return;
  }

  const resume = ctx.state === 'running'
    ? Promise.resolve()
    : ctx.resume();

  resume.then(() => {
    if (ctx.state !== 'running') {
      soundButton.textContent = 'فعال‌سازی ناموفق بود';
      return;
    }

    soundEnabled = true;
    soundButton.textContent = '✓ صدا فعال است';

    playToneNow(660, 0.15, 0, 0.07);
    playToneNow(880, 0.18, 0.18, 0.07);
  }).catch(() => {
    soundButton.textContent = 'دوباره امتحان کن';
  });
});

function playSound(kind) {
  if (!soundEnabled) return;

  switch (kind) {
    case 'move':
      playToneNow(520, 0.075);
      break;

    case 'capture':
      playToneNow(390, 0.09, 0, 0.05, 'triangle');
      playToneNow(260, 0.10, 0.055, 0.04, 'triangle');
      break;

    case 'check':
      playToneNow(740, 0.12);
      playToneNow(620, 0.13, 0.12, 0.045);
      break;

    case 'checkmate':
      playToneNow(520, 0.18, 0, 0.055);
      playToneNow(390, 0.20, 0.16, 0.05);
      playToneNow(260, 0.32, 0.34, 0.05);
      break;

    case 'end':
      playToneNow(440, 0.16);
      playToneNow(330, 0.22, 0.17);
      break;

    case 'promote':
      playToneNow(520, 0.12);
      playToneNow(660, 0.12, 0.12);
      playToneNow(790, 0.18, 0.24);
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
