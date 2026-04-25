const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const path = require('path');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Video store with initial like counts
const videos = [
  { id: 1, title: 'Sunset Time-lapse 4K',        thumbnail: '🌅', likes: 4821 },
  { id: 2, title: 'Street Food in Tokyo',          thumbnail: '🍜', likes: 3102 },
  { id: 3, title: 'How Black Holes Form',          thumbnail: '🌌', likes: 7543 },
  { id: 4, title: 'Lo-fi Study Beats 3h',         thumbnail: '🎧', likes: 9210 },
  { id: 5, title: 'React in 100 Seconds',          thumbnail: '⚛️',  likes: 5678 },
  { id: 6, title: 'Urban Skateboarding Tricks',    thumbnail: '🛹', likes: 2345 },
  { id: 7, title: 'Deep Sea Creatures',            thumbnail: '🦑', likes: 6120 },
  { id: 8, title: 'Making Sourdough Bread',        thumbnail: '🍞', likes: 1890 },
];

function getRanking() {
  return [...videos]
    .sort((a, b) => b.likes - a.likes)
    .map((v, i) => ({ ...v, rank: i + 1 }));
}

function broadcast(data) {
  const msg = JSON.stringify(data);
  wss.clients.forEach(client => {
    if (client.readyState === 1) client.send(msg);
  });
}

// Simulate random like activity every second
setInterval(() => {
  const video = videos[Math.floor(Math.random() * videos.length)];
  const delta = Math.floor(Math.random() * 15) + 1;
  video.likes += delta;
  broadcast({ type: 'ranking', data: getRanking() });
}, 1000);

// REST: like a specific video
app.post('/api/like/:id', (req, res) => {
  const video = videos.find(v => v.id === Number(req.params.id));
  if (!video) return res.status(404).json({ error: 'Video not found' });
  video.likes += 1;
  broadcast({ type: 'ranking', data: getRanking() });
  res.json({ id: video.id, likes: video.likes });
});

// REST: current ranking snapshot
app.get('/api/ranking', (req, res) => {
  res.json(getRanking());
});

wss.on('connection', ws => {
  ws.send(JSON.stringify({ type: 'ranking', data: getRanking() }));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
