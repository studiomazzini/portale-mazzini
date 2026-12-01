/*
 * dev-functions.cjs — mini-server locale per le Netlify functions (solo sviluppo).
 * Serve le funzioni in netlify/functions su http://localhost:9999, così il
 * frontend (Vite) puo' chiamarle via proxy durante `npm run dev`.
 *
 * Avvio (Node 20.6+; tu hai Node 24):
 *   node --env-file=.env dev-functions.cjs
 * In un altro terminale:  npm run dev
 * In produzione le funzioni le serve direttamente Netlify: questo file non serve.
 */
'use strict';
const http = require('http');
const path = require('path');
const PORT = 9999;

function loadHandler(name) {
  try { return require(path.join(__dirname, 'netlify', 'functions', `${name}.cjs`)).handler; }
  catch { return null; }
}

const server = http.createServer((req, res) => {
  const m = req.url.match(/\/\.netlify\/functions\/([\w-]+)/);
  const handler = m && loadHandler(m[1]);
  if (!handler) { res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ error: 'Funzione non trovata' })); }
  let body = '';
  req.on('data', c => (body += c));
  req.on('end', async () => {
    try {
      const result = await handler({ httpMethod: req.method, headers: req.headers, body });
      console.log(`[${m[1]}] ${result.statusCode || 200} ${(result.body || '').slice(0, 200)}`);
      res.writeHead(result.statusCode || 200, result.headers || { 'Content-Type': 'application/json' });
      res.end(result.body || '');
    } catch (e) {
      console.log(`[${m[1]}] ERRORE ${e.message}`);
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message || String(e) }));
    }
  });
});

server.listen(PORT, () => {
  const ok = ['SUPABASE_URL', 'SUPABASE_SERVICE_KEY', 'VITE_RESEND_KEY'].filter(k => process.env[k]);
  console.log(`Funzioni locali su http://localhost:${PORT}`);
  console.log(`Variabili trovate: ${ok.join(', ') || 'NESSUNA (controlla .env)'}`);
});
