import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { TikTokLiveConnection, WebcastEvent } from 'tiktok-live-connector';

const TUR = { '.html': 'text/html; charset=utf-8', '.mp3': 'audio/mpeg' };
const sunucu = http.createServer((req, res) => {
  const ad = path.basename(req.url.split('?')[0]) || 'index.html';
  const tur = TUR[path.extname(ad)];
  if (!tur) { res.writeHead(404); return res.end(); }
  fs.readFile(path.join(import.meta.dirname, ad), (hata, veri) => {
    if (hata) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': tur });
    res.end(veri);
  });
});

new WebSocketServer({ server: sunucu, path: '/canli' }).on('connection', (ws) => {
  let tiktok = null;
  const yolla = (v) => ws.readyState === 1 && ws.send(JSON.stringify(v));
  const canli = setInterval(() => ws.ping(), 30000);

  ws.on('message', async (m) => {
    let kullanici = '';
    try { kullanici = String(JSON.parse(m).kullanici || '').replace('@', '').trim(); } catch {}
    if (!kullanici) return;
    tiktok?.disconnect();
    const ayar = process.env.EULER_KEY ? { signApiKey: process.env.EULER_KEY } : {};
    const baglanti = (tiktok = new TikTokLiveConnection(kullanici, ayar));

    baglanti.on(WebcastEvent.GIFT, (d) => {
      const g = d.gift || d.giftDetails || {};
      // Seri hediyede sadece seri bitince say
      if ((g.type ?? g.giftType) === 1 && !d.repeatEnd) return;
      yolla({
        hediye: g.name || g.giftName || '',
        isim: d.user?.nickname || d.user?.uniqueId || d.user?.displayId || 'İzleyici',
        adet: d.repeatCount || 1,
      });
    });
    baglanti.on('disconnected', () => yolla({ durum: 'Bağlantı koptu' }));
    baglanti.on('error', (e) => console.error(e));

    try {
      await baglanti.connect();
      yolla({ durum: 'Bağlandı ✅' });
    } catch (e) {
      console.error(e);
      yolla({ durum: 'Bağlanamadı: ' + (e?.message || e) });
    }
  });

  ws.on('close', () => { clearInterval(canli); tiktok?.disconnect(); });
});

sunucu.listen(process.env.PORT || 3000, () => console.log('Hazır'));
