const N = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
const K = [[-1,-1],[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0],[1,1]];
const B = [[-1,-1],[-1,1],[1,-1],[1,1]];
const R = [[-1,0],[1,0],[0,-1],[0,1]];
const inb = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
const other = (c) => (c === 'w' ? 'b' : 'w');

export function initialState() {
  const board = Array(64).fill(null);
  const back = 'RNBQKBNR';
  for (let c = 0; c < 8; c++) {
    board[c] = 'b' + back[c]; board[8 + c] = 'bP';
    board[48 + c] = 'wP'; board[56 + c] = 'w' + back[c];
  }
  const s = { board, turn: 'w', castling: 'KQkq', ep: null, halfmove: 0, fullmove: 1, reps: {} };
  s.reps[posKey(s)] = 1;
  return s;
}

function epUsable(s) {
  if (s.ep == null) return false;
  const r = s.ep >> 3, c = s.ep & 7, pr = s.turn === 'w' ? r + 1 : r - 1;
  for (const dc of [-1, 1]) {
    if (inb(pr, c + dc) && s.board[pr * 8 + c + dc] === s.turn + 'P') return true;
  }
  return false;
}

function posKey(s) {
  return s.board.map(p => (p ? (p[0] === 'w' ? p[1] : p[1].toLowerCase()) : '.')).join('')
    + s.turn + s.castling + (epUsable(s) ? s.ep : '-');
}

function attacked(board, sq, by) {
  const r = sq >> 3, c = sq & 7;
  const pr = by === 'w' ? r + 1 : r - 1;
  for (const dc of [-1, 1]) if (inb(pr, c + dc) && board[pr * 8 + c + dc] === by + 'P') return true;
  for (const [dr, dc] of N) if (inb(r + dr, c + dc) && board[(r + dr) * 8 + c + dc] === by + 'N') return true;
  for (const [dr, dc] of K) if (inb(r + dr, c + dc) && board[(r + dr) * 8 + c + dc] === by + 'K') return true;
  for (const [dirs, t] of [[B, 'B'], [R, 'R']]) {
    for (const [dr, dc] of dirs) {
      let rr = r + dr, cc = c + dc;
      while (inb(rr, cc)) {
        const p = board[rr * 8 + cc];
        if (p) { if (p[0] === by && (p[1] === t || p[1] === 'Q')) return true; break; }
        rr += dr; cc += dc;
      }
    }
  }
  return false;
}

function pseudo(s) {
  const { board, turn: me } = s, en = other(me), out = [];
  const add = (from, to, promo) => out.push(promo ? { from, to, promo } : { from, to });
  for (let f = 0; f < 64; f++) {
    const p = board[f];
    if (!p || p[0] !== me) continue;
    const r = f >> 3, c = f & 7, t = p[1];
    if (t === 'P') {
      const d = me === 'w' ? -1 : 1, start = me === 'w' ? 6 : 1, last = me === 'w' ? 0 : 7, r1 = r + d;
      const push = (to) => { if ((to >> 3) === last) for (const q of 'QRBN') add(f, to, q); else add(f, to); };
      if (r1 < 0 || r1 > 7) continue;
      if (!board[r1 * 8 + c]) {
        push(r1 * 8 + c);
        if (r === start && !board[(r + 2 * d) * 8 + c]) add(f, (r + 2 * d) * 8 + c);
      }
      for (const dc of [-1, 1]) {
        const cc = c + dc; if (cc < 0 || cc > 7) continue;
        const to = r1 * 8 + cc;
        if (board[to] && board[to][0] === en) push(to);
        else if (!board[to] && to === s.ep) add(f, to);
      }
    } else if (t === 'N' || t === 'K') {
      for (const [dr, dc] of (t === 'N' ? N : K)) {
        if (!inb(r + dr, c + dc)) continue;
        const to = (r + dr) * 8 + c + dc;
        if (!board[to] || board[to][0] === en) add(f, to);
      }
      if (t === 'K') {
        const home = me === 'w' ? 60 : 4, rk = me + 'R';
        const ks = me === 'w' ? 'K' : 'k', qs = me === 'w' ? 'Q' : 'q';
        if (f === home && !attacked(board, home, en)) {
          if (s.castling.includes(ks) && board[home + 3] === rk && !board[home + 1] && !board[home + 2]
            && !attacked(board, home + 1, en) && !attacked(board, home + 2, en)) add(f, home + 2);
          if (s.castling.includes(qs) && board[home - 4] === rk && !board[home - 1] && !board[home - 2] && !board[home - 3]
            && !attacked(board, home - 1, en) && !attacked(board, home - 2, en)) add(f, home - 2);
        }
      }
    } else {
      const dirs = t === 'B' ? B : t === 'R' ? R : B.concat(R);
      for (const [dr, dc] of dirs) {
        let rr = r + dr, cc = c + dc;
        while (inb(rr, cc)) {
          const to = rr * 8 + cc, q = board[to];
          if (!q) add(f, to);
          else { if (q[0] === en) add(f, to); break; }
          rr += dr; cc += dc;
        }
      }
    }
  }
  return out;
}

function step(s, m) {
  const board = s.board.slice(), p = board[m.from], me = p[0], t = p[1], cap = board[m.to];
  let castling = s.castling, ep = null;
  if (t === 'P' && m.to === s.ep && !cap && (m.from & 7) !== (m.to & 7)) board[m.to + (me === 'w' ? 8 : -8)] = null;
  board[m.to] = m.promo ? me + m.promo : p;
  board[m.from] = null;
  if (t === 'K' && Math.abs(m.to - m.from) === 2) {
    const rf = m.to > m.from ? m.to + 1 : m.to - 2;
    board[(m.from + m.to) / 2] = board[rf]; board[rf] = null;
  }
  if (t === 'P' && Math.abs(m.to - m.from) === 16) ep = (m.from + m.to) / 2;
  const strip = (x) => { castling = castling.split('').filter(ch => !x.includes(ch)).join(''); };
  if (t === 'K') strip(me === 'w' ? 'KQ' : 'kq');
  const corners = { 0: 'q', 7: 'k', 56: 'Q', 63: 'K' };
  if (corners[m.from]) strip(corners[m.from]);
  if (corners[m.to]) strip(corners[m.to]);
  return {
    board, turn: other(me), castling, ep,
    halfmove: (t === 'P' || cap) ? 0 : s.halfmove + 1,
    fullmove: s.fullmove + (me === 'b' ? 1 : 0),
  };
}

export function legalMoves(s) {
  const me = s.turn, en = other(me);
  return pseudo(s).filter(m => {
    const n = step(s, m);
    return !attacked(n.board, n.board.indexOf(me + 'K'), en);
  });
}

export function applyMove(s, m) {
  const n = step(s, m);
  n.reps = { ...(s.reps || {}) };
  const k = posKey(n);
  n.reps[k] = (n.reps[k] || 0) + 1;
  return n;
}

export function inCheck(s) {
  return attacked(s.board, s.board.indexOf(s.turn + 'K'), other(s.turn));
}

function insufficient(b) {
  const minors = [];
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!p || p[1] === 'K') continue;
    if (p[1] === 'N' || p[1] === 'B') minors.push([p[1], ((i >> 3) + (i & 7)) & 1]);
    else return false;
  }
  return minors.length <= 1 || minors.every(m => m[0] === 'B' && m[1] === minors[0][1]);
}

export function getStatus(s) {
  if (!legalMoves(s).length) {
    return inCheck(s)
      ? { over: true, winner: other(s.turn), reason: 'checkmate' }
      : { over: true, winner: null, reason: 'stalemate' };
  }
  if (insufficient(s.board)) return { over: true, winner: null, reason: 'insufficient' };
  if (s.halfmove >= 100) return { over: true, winner: null, reason: 'fifty' };
  if (s.reps && s.reps[posKey(s)] >= 3) return { over: true, winner: null, reason: 'repetition' };
  return { over: false };
}

export function publicState(s) {
  return { board: s.board, turn: s.turn, castling: s.castling, ep: s.ep, halfmove: s.halfmove, fullmove: s.fullmove };
       }
