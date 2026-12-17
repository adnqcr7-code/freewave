import { put, list } from "@vercel/blob";
import { randomBytes } from "node:crypto";

const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 3600000);
  if (arr.length >= 10) return true;
  arr.push(now); hits.set(ip, arr);
  return false;
}
function json(res, status, obj) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(obj));
}
export default async function handler(req, res) {
  try {
    if (req.method === "GET") {
      const { blobs } = await list({ prefix: "published/", limit: 100 });
      const items = [];
      for (const b of blobs.slice(-60)) {
        try {
          const r = await fetch(b.url);
          if (r.ok) items.push(await r.json());
        } catch {}
      }
      items.sort((a, b) => (b.at || 0) - (a.at || 0));
      return json(res, 200, { ok: true, playlists: items.slice(0, 40) });
    }
    if (req.method === "POST") {
      const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "unknown";
      if (rateLimited(ip)) return json(res, 429, { ok: false, error: "too many publishes, try later" });
      let data = req.body;
      if (typeof data === "string") { try { data = JSON.parse(data); } catch { return json(res, 400, { ok: false }); } }
      const name = typeof data?.name === "string" ? data.name.trim().slice(0, 60) : "";
      const tracks = Array.isArray(data?.tracks) ? data.tracks.slice(0, 100) : [];
      const clean = tracks.filter(t => t && typeof t.title === "string" && typeof t.artist === "string")
        .map(t => ({ id: String(t.id || "").slice(0, 40), title: t.title.slice(0, 120), artist: t.artist.slice(0, 120),
                     yt: typeof t.yt === "string" ? t.yt.slice(0, 20) : undefined,
                     art: typeof t.art === "string" && t.art.startsWith("http") ? t.art.slice(0, 300) : undefined }));
      if (!name || !clean.length) return json(res, 400, { ok: false, error: "name and songs required" });
      const code = randomBytes(4).toString("hex");
      const payload = { code, name, tracks: clean, at: Date.now() };
      await put(`published/${code}.json`, JSON.stringify(payload),
        { access: "public", contentType: "application/json", addRandomSuffix: false });
      return json(res, 200, { ok: true, code });
    }
    return json(res, 405, { ok: false });
  } catch (e) {
    return json(res, 500, { ok: false, error: "publish storage unavailable" });
  }
}
