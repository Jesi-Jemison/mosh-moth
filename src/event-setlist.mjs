const line = value => String(value || '').trim();

// A readable, editable format that also gives the playlist reviewer an act for each song.
export function parseEventSetlist(value, defaultAct = '') {
  let act = line(defaultAct), encore = false;
  const songs = [];
  for (const raw of String(value || '').split(/\r?\n/)) {
    const text = line(raw);
    if (!text) continue;
    if (/^act:\s*/i.test(text)) { act = line(text.slice(4)); encore = false; continue; }
    if (/^encore:\s*$/i.test(text)) { encore = true; continue; }
    const cover = /\s+\(cover:\s*([^()]+)\)$/i.exec(text);
    const title = line(cover ? text.slice(0, cover.index) : text);
    if (!act || !title) throw Error('Give each song an act and title.');
    songs.push({act, title, coverArtist: cover?.[1]?.trim() || '', encore});
    if (songs.length > 300) throw Error('Use at most 300 songs.');
  }
  return songs;
}

export function parseEventTimes(value) {
  const result = [];
  for (const raw of String(value || '').split(/\r?\n/)) {
    const text = line(raw);
    if (!text) continue;
    const parts = text.split('|').map(line);
    if (parts.length !== 3 || !/^(advertised|actual)$/i.test(parts[0]) ||
        !parts[1] || !/^(?:[01]\d|2[0-3]):[0-5]\d(?:\s*\+1)?$/.test(parts[2]))
      throw Error('Use Advertised | Act or doors | HH:MM (add +1 after midnight).');
    result.push({kind:parts[0].toLowerCase(), label:parts[1], time:parts[2]});
    if (result.length > 100) throw Error('Use at most 100 set times.');
  }
  return result;
}

export function playlistRows(value, defaultAct = '') {
  return parseEventSetlist(value, defaultAct).map(song => ({...song,
    query: `${song.title} ${song.coverArtist || song.act}`,
    spotifySearch: 'https://open.spotify.com/search/' + encodeURIComponent(`${song.title} ${song.coverArtist || song.act}`)}));
}
