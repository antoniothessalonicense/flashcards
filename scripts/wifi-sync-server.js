const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = process.env.PORT || 3000;
const WEB_DIR = path.join(__dirname, '..', 'web-editor');
const IMAGES_DIR = path.join(WEB_DIR, 'images');
const SYNC_FILE = path.join(WEB_DIR, 'sync-cache.json');
const INDEX_HTML = path.join(WEB_DIR, 'index.html');

if (!fs.existsSync(WEB_DIR)) fs.mkdirSync(WEB_DIR, { recursive: true });
if (!fs.existsSync(IMAGES_DIR)) fs.mkdirSync(IMAGES_DIR, { recursive: true });

function getLocalIPs() {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips.length > 0 ? ips : ['127.0.0.1'];
}

function readSyncCache() {
  if (!fs.existsSync(SYNC_FILE)) {
    return {
      type: 'flashcards_sync_v1',
      updatedAt: 0,
      source: 'empty',
      deletedDeckIds: [],
      deletedCardIds: [],
      sets: [],
    };
  }
  try {
    return JSON.parse(fs.readFileSync(SYNC_FILE, 'utf8'));
  } catch (e) {
    return {
      type: 'flashcards_sync_v1',
      updatedAt: 0,
      source: 'empty',
      deletedDeckIds: [],
      deletedCardIds: [],
      sets: [],
    };
  }
}

function writeSyncCache(data) {
  const payload = {
    type: 'flashcards_sync_v1',
    updatedAt: Date.now(),
    source: data.source || 'web',
    deletedDeckIds: Array.isArray(data.deletedDeckIds) ? data.deletedDeckIds : [],
    deletedCardIds: Array.isArray(data.deletedCardIds) ? data.deletedCardIds : [],
    sets: Array.isArray(data.sets) ? data.sets : [],
  };
  fs.writeFileSync(SYNC_FILE, JSON.stringify(payload, null, 2), 'utf8');
  return payload;
}

const server = http.createServer((req, res) => {
  // CORS headers para permitir acesso tanto do navegador quanto do App React Native via Wi-Fi
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  // 1. Informações do Servidor (IPs da Rede Wi-Fi)
  if (req.method === 'GET' && pathname === '/api/info') {
    const ips = getLocalIPs();
    const cache = readSyncCache();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      ok: true,
      port: PORT,
      ips,
      updatedAt: cache.updatedAt || 0,
      source: cache.source || 'empty',
      setsCount: (cache.sets || []).length,
    }));
    return;
  }

  // 2. GET /api/sync -> Retorna todos os conjuntos e cartões sincronizados
  if (req.method === 'GET' && pathname === '/api/sync') {
    const cache = readSyncCache();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(cache));
    return;
  }

  // 3. POST /api/sync -> Recebe conjuntos e cartões (do App ou do Site)
  if (req.method === 'POST' && pathname === '/api/sync') {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 50 * 1024 * 1024) req.destroy();
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        const saved = writeSyncCache(parsed);
        console.log(`[SYNC] Dados recebidos de "${saved.source}" (${saved.sets.length} conjuntos).`);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, updatedAt: saved.updatedAt, setsCount: saved.sets.length }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  // 4. POST /api/images -> Salva uma imagem ilustrativa comprimida enviada pelo Site (Ctrl+V ou Upload)
  if (req.method === 'POST' && pathname === '/api/images') {
    let body = '';
    req.on('data', chunk => {
      body += chunk;
      if (body.length > 15 * 1024 * 1024) req.destroy();
    });
    req.on('end', () => {
      try {
        const { base64, ext = 'jpg' } = JSON.parse(body);
        const cleanBase64 = String(base64 || '').replace(/^data:image\/\w+;base64,/, '');
        const safeExt = ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(String(ext).toLowerCase()) ? ext.toLowerCase() : 'jpg';
        const fileName = `img_${Date.now()}_${Math.floor(Math.random() * 10000)}.${safeExt}`;
        const filePath = path.join(IMAGES_DIR, fileName);

        fs.writeFileSync(filePath, Buffer.from(cleanBase64, 'base64'));
        console.log(`[IMG] Imagem salva: ${fileName}`);

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({
          ok: true,
          fileName,
          tagValue: `local://${fileName}`,
          previewUrl: `/images/${fileName}`,
        }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: err.message }));
      }
    });
    return;
  }

  // 5. GET /images/:fileName -> Serve as imagens ilustrativas para o Site e para o App baixar via Wi-Fi
  if (req.method === 'GET' && pathname.startsWith('/images/')) {
    const fileName = path.basename(pathname.replace('/images/', ''));
    const filePath = path.join(IMAGES_DIR, fileName);
    if (!fs.existsSync(filePath)) {
      res.writeHead(404);
      res.end('Image not found');
      return;
    }
    const ext = path.extname(fileName).toLowerCase();
    const mime = ext === '.png' ? 'image/png' : (ext === '.webp' ? 'image/webp' : 'image/jpeg');
    res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'public, max-age=86400' });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  // 6. GET / -> Serve o site Flashcards Web Studio (web-editor/index.html)
  if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    if (!fs.existsSync(INDEX_HTML)) {
      res.writeHead(404);
      res.end('web-editor/index.html nao encontrado.');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    fs.createReadStream(INDEX_HTML).pipe(res);
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = getLocalIPs();
  console.log('\n============================================================');
  console.log('⚡ FLASHCARDS WEB STUDIO — SERVIDOR WI-FI ATIVO!');
  console.log('============================================================');
  console.log(`💻 Acesse no navegador deste PC: http://localhost:${PORT}`);
  ips.forEach(ip => {
    console.log(`📱 IP para digitar no App (Wi-Fi): ${ip}:${PORT}  (ou http://${ip}:${PORT})`);
  });
  console.log('🤖 Se estiver no Emulador Android: 10.0.2.2:3000');
  console.log('============================================================\n');
});
