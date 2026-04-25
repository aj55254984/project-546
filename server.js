const express = require('express');
const http    = require('http');
const { WebSocketServer } = require('ws');
const path    = require('path');
const { fetchAllVideoLikes } = require('./fetcher');

const app    = express();
const server = http.createServer(app);
const wss    = new WebSocketServer({ server });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- State ---
let videos     = [];      // current video data
let lastUpdate = null;    // ISO timestamp of last successful fetch
let fetchState = 'idle';  // 'idle' | 'fetching' | 'error'
let fetchError = null;
let fetchProgress = { done: 0, total: 0 };

const REFRESH_INTERVAL_MS = 30 * 60 * 1000; // re-fetch every 30 minutes

function getRanking() {
  return [...videos]
    .sort((a, b) => b.likes - a.likes)
    .map((v, i) => ({ ...v, rank: i + 1 }));
}

function broadcast(msg) {
  const str = JSON.stringify(msg);
  wss.clients.forEach(c => { if (c.readyState === 1) c.send(str); });
}

function broadcastState() {
  broadcast({
    type:     'state',
    state:    fetchState,
    error:    fetchError,
    progress: fetchProgress,
    lastUpdate,
  });
}

async function refresh() {
  if (fetchState === 'fetching') return;
  fetchState = 'fetching';
  fetchError = null;
  fetchProgress = { done: 0, total: 0 };
  broadcastState();
  console.log('[server] Fetching video data from YouTube…');

  try {
    const data = await fetchAllVideoLikes((done, total) => {
      fetchProgress = { done, total };
      broadcastState();
    });
    videos    = data;
    lastUpdate = new Date().toISOString();
    fetchState = 'idle';
    console.log(`[server] Done – ${videos.length} videos loaded.`);
    broadcast({ type: 'ranking', ranking: getRanking(), lastUpdate });
    broadcastState();
  } catch (err) {
    fetchState = 'error';
    fetchError = err.message;
    console.error('[server] Fetch error:', err.message);
    broadcastState();
  }
}

// REST: trigger manual refresh
app.post('/api/refresh', async (req, res) => {
  refresh();
  res.json({ status: 'refresh started' });
});

// REST: current ranking snapshot
app.get('/api/ranking', (req, res) => {
  res.json({ ranking: getRanking(), lastUpdate, state: fetchState });
});

// WebSocket: send current state to new client
wss.on('connection', ws => {
  ws.send(JSON.stringify({ type: 'ranking', ranking: getRanking(), lastUpdate }));
  ws.send(JSON.stringify({ type: 'state', state: fetchState, error: fetchError, progress: fetchProgress, lastUpdate }));
});

// Periodic refresh
refresh();
setInterval(refresh, REFRESH_INTERVAL_MS);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () =>
  console.log(`Server running on http://localhost:${PORT}`)
);
