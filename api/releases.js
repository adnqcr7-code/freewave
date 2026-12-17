// Public artist feeds only. No listening history or account identifiers.
const channels = [
  ['UCDPM_n1atn2ijUwHd0NNRQw','Coldplay','rock'],
  ['UC0C-w0YjGpqDXGB8IHb662A','Ed Sheeran','pop'],
  ['UC3ifTl5zKiCAhHIBQYcaTeg','Alan Walker','electronic'],
  ['UCOmHUn--16B90oW2L6FRR3A','BLACKPINK','kpop'],
];

export function parseFeed(xml, artist, tag) {
  const tracks = [];
  for (const match of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const entry = match[1];
    const yt = entry.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/)?.[1];
    const date = Date.parse(entry.match(/<published>([^<]+)<\/published>/)?.[1]);
    const raw = entry.match(/<title>([^<]+)<\/title>/)?.[1] || '';
    if (!yt || !Number.isFinite(date) || !/official (music video|video|audio|lyric video|visualizer)/i.test(raw)) continue;
    if (/teaser|trailer|#shorts|behind the scenes/i.test(raw)) continue;
    const name = raw.replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&apos;|&#39;/g,"'")
      .replace(/\s*[(\[]?official (music video|video|audio|lyric video|visualizer).*$/i,'').trim();
    const parts = name.split(/\s+[-–—]\s+/);
    const credit = parts.length>1 ? parts.shift() : artist;
    const title = parts.join(' – ').trim();
    if (title && title.length <= 120 && credit.length <= 100) tracks.push({yt,title,artist:credit,tag,date});
  }
  return tracks;
}

export default async function handler(req,res) {
  if (req.method !== 'GET') return res.status(405).end();
  const results = await Promise.allSettled(channels.map(async ([id,artist,tag]) => {
    const response = await fetch('https://www.youtube.com/feeds/videos.xml?channel_id='+id,
      {signal:AbortSignal.timeout(4500)});
    if (!response.ok) throw new Error('Artist feed unavailable');
    return parseFeed(await response.text(),artist,tag);
  }));
  const tracks = results.filter(r=>r.status==='fulfilled').flatMap(r=>r.value)
    .sort((a,b)=>b.date-a.date).slice(0,40);
  res.setHeader('Cache-Control',tracks.length ? 'public, max-age=3600, s-maxage=21600, stale-while-revalidate=86400' : 'no-store');
  res.status(200).json({tracks});
}
