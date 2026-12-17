import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {parseFeed} from '../api/releases.js';

test('official releases only, newest feed metadata is usable',()=>{
  const entry = (id,title) => `<entry><yt:videoId>${id}</yt:videoId><title>${title}</title><published>2025-01-01T10:00:00Z</published></entry>`;
  const feed = entry('abcdef12345','Artist &amp; Guest - Song (Official Video)')+
    entry('bad-id','New (Official Audio)')+
    entry('123abcdef45','Teaser (Official Music Video)')+
    entry('qwerty12345','Backstage')+
    entry('qwerty12345','Second Song [Official Lyric Video]');
  const songs = parseFeed(feed,'Artist','rock');
  assert.deepEqual(songs.map(t=>[t.artist,t.title]),[['Artist & Guest','Song'],['Artist','Second Song']]);
  assert.ok(songs.every(t=>t.tag==='rock' && t.date>0));
});

test('new arrivals have a unique video and a usable cover reference',()=>{
  const {all,arrivals}=runInNewContext(readFileSync(new URL('../catalog.js',import.meta.url),'utf8')+
    '\n;({all:CATALOG,arrivals:NEW_TRACKS})');
  for(const t of arrivals){
    assert.match(t.yt,/^[\w-]{11}$/);
    assert.equal(all.filter(other=>other.id===t.id).length,1,t.title);
    assert.ok(t.title && t.artist && t.art);
    if(t.art.startsWith('assets/'))assert.ok(existsSync(new URL('../'+t.art,import.meta.url)),t.art);
  }
});
