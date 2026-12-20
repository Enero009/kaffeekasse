// Mini-"Supabase": /rest/v1 → PostgREST, /auth/v1 → leere Antworten
const http = require('http');
http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*', 'Access-Control-Expose-Headers': '*' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (req.url.startsWith('/auth/v1')) { res.writeHead(200, { ...cors, 'content-type': 'application/json' }); return res.end('{}'); }
  const path = req.url.replace(/^\/rest\/v1/, '');
  const p = http.request({ host: '127.0.0.1', port: 3000, path, method: req.method, headers: { ...req.headers, host: 'localhost:3000' } }, (r) => {
    const h = { ...r.headers }; for (const k of Object.keys(h)) if (k.startsWith('access-control-')) delete h[k];
    res.writeHead(r.statusCode, { ...h, ...cors }); r.pipe(res);
  });
  req.pipe(p);
}).listen(54321);
