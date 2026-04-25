const { spawn } = require('child_process');

const CHANNEL_URL = 'https://www.youtube.com/@chjugendforscht/videos';
const MAX_VIDEOS   = 20;  // how many videos to rank

function runYtDlp(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn('yt-dlp', args, { env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    let out = '';
    let err = '';
    proc.stdout.on('data', d => (out += d));
    proc.stderr.on('data', d => (err += d));
    proc.on('close', code => {
      if (out.trim()) resolve(out);
      else reject(new Error(err || `yt-dlp exited with code ${code}`));
    });
  });
}

// Step 1: get video IDs from channel playlist (fast)
async function fetchVideoIds() {
  const raw = await runYtDlp([
    '--no-check-certificates',
    '--flat-playlist',
    '--dump-json',
    '--playlist-end', String(MAX_VIDEOS),
    CHANNEL_URL,
  ]);
  return raw
    .trim()
    .split('\n')
    .filter(Boolean)
    .map(line => {
      const v = JSON.parse(line);
      return { id: v.id, title: v.title || v.id, thumbnail: v.thumbnails?.[0]?.url || null };
    });
}

// Step 2: get full metadata (incl. like_count) for one video
async function fetchVideoMeta(videoId) {
  const raw = await runYtDlp([
    '--no-check-certificates',
    '--skip-download',
    '--dump-json',
    `https://www.youtube.com/watch?v=${videoId}`,
  ]);
  const v = JSON.parse(raw.trim().split('\n').pop());
  return {
    id:        v.id,
    title:     v.title,
    likes:     v.like_count   ?? 0,
    views:     v.view_count   ?? 0,
    thumbnail: v.thumbnail    ?? null,
    url:       `https://www.youtube.com/watch?v=${v.id}`,
    published: v.upload_date  ?? '',
  };
}

// Fetch all videos with like counts (runs fetchVideoMeta in parallel batches)
async function fetchAllVideoLikes(onProgress) {
  const ids = await fetchVideoIds();
  const results = [];
  const BATCH = 5;

  for (let i = 0; i < ids.length; i += BATCH) {
    const batch = ids.slice(i, i + BATCH);
    const settled = await Promise.allSettled(batch.map(v => fetchVideoMeta(v.id)));
    settled.forEach((r, j) => {
      if (r.status === 'fulfilled') {
        results.push(r.value);
      } else {
        // fallback: use flat-playlist data without like count
        results.push({ ...batch[j], likes: 0, views: 0, url: `https://www.youtube.com/watch?v=${batch[j].id}` });
        console.warn(`[fetcher] ${batch[j].id}: ${r.reason?.message}`);
      }
    });
    if (onProgress) onProgress(Math.min(i + BATCH, ids.length), ids.length);
  }

  return results;
}

module.exports = { fetchAllVideoLikes };
