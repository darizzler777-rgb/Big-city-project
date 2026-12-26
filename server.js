const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const files = { '/': 'index.html', '/index.html': 'index.html', '/net.js': 'net.js' };
const server = http.createServer((req, res) => {
  const f = files[req.url.split('?')[0]];
  if (!f) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' });
  fs.createReadStream(path.join(__dirname, f)).pipe(res);
});
const wss = new WebSocketServer({ server, maxPayload: 1024 });
let next = 1;
const send = (ws, m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
wss.on('connection', ws => {
  ws.id = next++;
  ws.on('error', () => {});
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m) return;
    const relay = o => wss.clients.forEach(c => c !== ws && send(c, { ...o, id: ws.id }));
    if (m.t === 'pos' && [m.x, m.y, m.z, m.r, m.swing].every(Number.isFinite) && [0, 1, 2, 3, 4].includes(m.w))
      relay({ t: 'pos', x: m.x, y: m.y, z: m.z, r: m.r, foot: !!m.foot, dead: !!m.dead, w: m.w, a: String(m.a).slice(0, 12), aim: !!m.aim, swing: m.swing });
    if (m.t === 'shot' && [m.x, m.y, m.z].every(Number.isFinite)) relay({ t: 'shot', x: m.x, y: m.y, z: m.z });
    if (m.t === 'hit' && Number.isFinite(m.dmg))
      wss.clients.forEach(c => c.id === m.to && send(c, { t: 'hit', dmg: Math.max(0, Math.min(100, m.dmg)) }));
  });
  ws.on('close', () => wss.clients.forEach(c => send(c, { t: 'left', id: ws.id })));
});
server.listen(process.env.PORT || 3000, '0.0.0.0');
