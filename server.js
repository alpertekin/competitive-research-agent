const fs = require('fs');
const path = require('path');

// Load .env manually
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  fs.readFileSync(envPath, 'utf8').split('\n').forEach((line) => {
    const [key, ...val] = line.trim().split('=');
    if (key && !process.env[key]) process.env[key] = val.join('=');
  });
}

const express = require('express');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const CACHE_TTL = 15 * 60 * 1000;
const cache = new Map();

function getCached(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > CACHE_TTL) {
    cache.delete(key);
    return null;
  }
  return entry;
}

async function fetchCompetitor(name) {
  const cacheKey = name.toLowerCase().trim();
  const cached = getCached(cacheKey);
  if (cached) return { ...cached.data, cached: true };

  const query = `${name} latest news product launch funding 2026`;
  const url = `https://ydc-index.io/v1/search?query=${encodeURIComponent(query)}&num_web_results=3`;

  const res = await fetch(url, {
    headers: { 'X-API-Key': process.env.YDC_API_KEY || '' },
  });

  if (!res.ok) {
    throw new Error(`API returned ${res.status}`);
  }

  const json = await res.json();
  const raw = json.hits || json.results?.news || json.results?.web || [];
  const hits = raw.slice(0, 3).map((h) => ({
    title: h.title || h.url,
    snippet: h.description || '',
    source: h.url ? new URL(h.url).hostname : '',
    url: h.url || '',
  }));

  const data = { name, hits, fetchedAt: new Date().toISOString() };
  cache.set(cacheKey, { ts: Date.now(), data });
  return { ...data, cached: false };
}

app.post('/api/search', async (req, res) => {
  const { competitors } = req.body;
  if (!Array.isArray(competitors) || competitors.length === 0) {
    return res.status(400).json({ error: 'competitors array required' });
  }

  const results = await Promise.all(
    competitors.slice(0, 5).map(async (name) => {
      try {
        return { ok: true, ...(await fetchCompetitor(name)) };
      } catch (err) {
        return { ok: false, name, error: err.message };
      }
    })
  );

  res.json({ results });
});

app.post('/api/refresh', (req, res) => {
  cache.clear();
  res.json({ ok: true });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));
