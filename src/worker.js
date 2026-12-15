import { DurableObject } from 'cloudflare:workers';
import { initialState, legalMoves, applyMove, getStatus, inCheck, publicState } from '../public/chess.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TOKEN_RE = /^[A-Za-z0-9-]{16,64}$/;
const CODE_RE = /^[A-Z2-9]{5}$/;
const DAY = 24 * 3600 * 1000;

const genCode = () => {
  const a = crypto.getRandomValues(new Uint8Array(5));
  return Array.from(a, (x) => ALPHABET[x % ALPHABET.length]).join('');
};
const json = (o, status = 200) => Response.json(o, { status });
const roomStub = (env, code) => env.CHESS_ROOM.get(env.CHESS_ROOM.idFromName(code));

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;

    if (p === '/api/create' && request.method === 'POST') {
      let body = {};
      try { body = await request.json(); } catch {}
      if (!TOKEN_RE.test(body.token || '')) return json({ error: 'bad token' }, 400);
      for (let i = 0; i < 6; i++) {
        const code = genCode();
        const r = await roomStub(env, code).fetch('https://room/init', {
          method: 'POST', body: JSON.stringify({ token: body.token }),
        });
        if (r.ok) return json({ code });
      }
      return json({ error: 'could not create room' }, 500);
    }

    const info = p.match(/^\/api\/room\/([A-Za-z0-9]{5})$/);
    if (info) {
      const code = info[1].toUpperCase();
      if (!CODE_RE.test(code)) return json({ error: 'not found' }, 404);
      return roomStub(env, code).fetch('https://room/info');
    }

    const ws = p.match(/^\/ws\/([A-Za-z0-9]{5})$/);
    if (ws) {
      const code = ws[1].toUpperCase();
      if (!CODE_RE.test(code)) return new Response('not found', { status: 404 });
      const origin = request.headers.get('Origin');
      if (origin && new URL(origin).host !== url.host) return new Response('forbidden', { status: 403 });
      return roomStub(env, code).fetch(request);
    }

    return env.ASSETS.fetch(request);
  },
};

export class ChessRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.game = null;
    this.ctx.blockConcurrencyWhile(async () => {
      this.game = (await this.ctx.storage.get('game')) || null;
    });
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async save() {
    await this.ctx.storage.put('game', this.game);
    await this.ctx.storage.setAlarm(Date.now() + DAY);
  }

  async alarm() {
    if (this.openSockets().length === 0) {
      await this.ctx.storage.deleteAll();
      this.game = null;
    } else {
      await this.ctx.storage.setAlarm(Date.now() + DAY);
    }
  }

  openSockets(except) {
    return this.ctx.getWebSockets().filter((s) => s !== except && s.readyState === 1);
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === '/init' && request.method === 'POST') {
      if (this.game) return new Response('exists', { status: 409 });
      const { token } = await request.json();
      if (!TOKEN_RE.test(token || '')) return new Response('bad token', { status: 400 });
      this.game = { tokens: { w: token, b: null }, state: initialState(), last: null, result: null, rematch: { w: false, b: false } };
      await this.save();
      return json({ ok: true });
    }

    if (!this.game) return json({ error: 'not found' }, 404);
    if (url.pathname === '/info') return json({ exists: true, full: !!this.game.tokens.b });

    if (request.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });

    const token = url.searchParams.get('token') || '';
    const g = this.game;
    let color = null;
    if (TOKEN_RE.test(token)) {
      if (token === g.tokens.w) color = 'w';
      else if (token === g.tokens.b) color = 'b';
      else if (!g.tokens.b) { color = 'b'; g.tokens.b = token; await this.save(); }
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ color });
    this.broadcast();
    return new Response(null, { status: 101, webSocket: client });
  }

  online(except) {
    const o = { w: false, b: false };
    for (const s of this.openSockets(except)) {
      const a = s.deserializeAttachment();
      if (a && a.color) o[a.color] = true;
    }
    return o;
  }

  snapshot(ws, except) {
    const g = this.game;
    const a = ws.deserializeAttachment() || {};
    return {
      type: 'state',
      you: a.color || null,
      ...publicState(g.state),
      last: g.last,
      check: !g.result && inCheck(g.state),
      result: g.result,
      seated: { w: !!g.tokens.w, b: !!g.tokens.b },
      online: this.online(except),
      rematch: g.rematch,
    };
  }

  broadcast(except) {
    if (!this.game) return;
    for (const ws of this.openSockets(except)) {
      try { ws.send(JSON.stringify(this.snapshot(ws, except))); } catch {}
    }
  }

  err(ws, message) {
    try { ws.send(JSON.stringify({ type: 'error', message })); } catch {}
  }

  async webSocketMessage(ws, msg) {
    if (typeof msg !== 'string' || msg.length > 400) return;
    let d;
    try { d = JSON.parse(msg); } catch { return; }
    const g = this.game;
    if (!g || !d || typeof d !== 'object') return;
    const color = (ws.deserializeAttachment() || {}).color;
    if (!color) return this.err(ws, 'شما تماشاگر هستید و نمی‌توانید بازی کنید.');

    if (d.type === 'move') {
      if (g.result) return this.err(ws, 'بازی تمام شده است.');
      if (!g.tokens.b) return this.err(ws, 'منتظر ورود بازیکن دوم باشید.');
      if (g.state.turn !== color) return this.err(ws, 'نوبت شما نیست.');
      const { from, to } = d;
      const valid = (x) => Number.isInteger(x) && x >= 0 && x < 64;
      if (!valid(from) || !valid(to)) return this.err(ws, 'حرکت نامعتبر است.');
      const promo = typeof d.promo === 'string' ? d.promo : undefined;
      const m = legalMoves(g.state).find((x) => x.from === from && x.to === to && x.promo === promo);
      if (!m) return this.err(ws, 'حرکت غیرقانونی است.');
      g.state = applyMove(g.state, m);
      g.last = { from, to };
      g.rematch = { w: false, b: false };
      const st = getStatus(g.state);
      if (st.over) g.result = st;
    } else if (d.type === 'resign') {
      if (g.result || !g.tokens.b) return;
      g.result = { over: true, winner: color === 'w' ? 'b' : 'w', reason: 'resign' };
    } else if (d.type === 'rematch') {
      if (!g.result) return;
      g.rematch[color] = true;
      if (g.rematch.w && g.rematch.b) {
        g.tokens = { w: g.tokens.b, b: g.tokens.w };
        for (const s of this.openSockets()) {
          const a = s.deserializeAttachment() || {};
          if (a.color) s.serializeAttachment({ color: a.color === 'w' ? 'b' : 'w' });
        }
        g.state = initialState(); g.last = null; g.result = null; g.rematch = { w: false, b: false };
      }
    } else return;

    await this.save();
    this.broadcast();
  }

  async webSocketClose(ws, code) {
    try { ws.close(code && code !== 1005 && code !== 1006 ? code : 1000, 'bye'); } catch {}
    this.broadcast(ws);
  }

  async webSocketError(ws) {
    this.broadcast(ws);
  }
                      }
