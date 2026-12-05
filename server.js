'use strict';
// 크레이지 집현동 서버 진입점: 정적 파일 + Socket.IO 를 동일 출처에서 제공
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const { Lobby } = require('./server/lobby');

function createServer(opts = {}) {
  const app = express();
  app.disable('x-powered-by');
  const server = http.createServer(app);
  const io = new Server(server, {
    transports: ['websocket', 'polling'], // WebSocket + HTTP 롱폴링 대체
    pingInterval: 10000,
    pingTimeout: 8000,
    maxHttpBufferSize: 16 * 1024,
    serveClient: true
  });
  const lobby = new Lobby(io, opts.lobby || {});

  app.get('/health', (req, res) => {
    res.json({ ok: true, phase: lobby.phase, members: lobby.members.length, uptime: Math.round(process.uptime()) });
  });

  const staticOpts = { maxAge: '1h', fallthrough: true };
  app.use('/shared', express.static(path.join(__dirname, 'shared'), staticOpts));
  app.get('/vendor/phaser.min.js', (req, res) => {
    res.sendFile(path.join(__dirname, 'node_modules/phaser/dist/phaser.min.js'), { maxAge: '7d' });
  });
  app.use(express.static(path.join(__dirname, 'public'), { maxAge: 0 }));

  return { app, server, io, lobby };
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = process.env.HOST || '0.0.0.0';
  // CJ_TEST_MATCH_MS: 테스트용 경기 시간 단축 (운영 환경에서는 설정하지 않음)
  const lobbyOpts = {};
  if (process.env.CJ_TEST_MATCH_MS) lobbyOpts.matchMs = Number(process.env.CJ_TEST_MATCH_MS);
  const { server } = createServer({ lobby: lobbyOpts });
  server.listen(PORT, HOST, () => {
    console.log(`[크레이지 집현동] 서버 실행 중 → http://${HOST}:${PORT}`);
  });
  const shutdown = () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 2000).unref(); };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

module.exports = { createServer };
