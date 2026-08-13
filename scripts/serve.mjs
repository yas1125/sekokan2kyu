#!/usr/bin/env node
// 追加パッケージ不要の簡易静的サーバー。 npm start で起動する。
// 同じ Wi-Fi 上の iPhone からは、表示される LAN アドレスにアクセスする。

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 5274);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
};

http
  .createServer((req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]);
    let rel = url === '/' ? '/index.html' : url;
    const abs = path.join(ROOT, path.normalize(rel).replace(/^([/\\])+/, ''));
    if (!abs.startsWith(ROOT)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    fs.readFile(abs, (err, buf) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('見つかりません: ' + rel);
        return;
      }
      res.writeHead(200, {
        'Content-Type': TYPES[path.extname(abs).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      res.end(buf);
    });
  })
  .listen(PORT, () => {
    const nets = os.networkInterfaces();
    const lan = [];
    for (const list of Object.values(nets)) {
      for (const n of list || []) if (n.family === 'IPv4' && !n.internal) lan.push(n.address);
    }
    console.log('2級建築施工管理 用語ドリル を起動しました');
    console.log(`  パソコン : http://localhost:${PORT}/`);
    for (const a of lan) console.log(`  iPhone   : http://${a}:${PORT}/  （同じWi-Fiに接続してください）`);
    console.log('  終了する場合は Ctrl+C');
  });
