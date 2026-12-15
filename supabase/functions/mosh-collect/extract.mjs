import { load } from 'cheerio/slim';

export const zone = 'Australia/Sydney';
const local = new Intl.DateTimeFormat('en-CA', {
  timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const clean = (value) => typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, 400) : '';
const array = (value) => Array.isArray(value) ? value : value == null ? [] : [value];
export const artistKey = (name) => clean(name).normalize('NFKD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const p2 = (n) => String(n).padStart(2, '0');

export function sydneyParts(date) {
  const {year, month, day, hour, minute, second} = Object.fromEntries(
    local.formatToParts(date).map(({type, value}) => [type, value]));
  return {day: `${year}-${month}-${day}`, time: `${hour}:${minute}`, second};
}

export function airing(day, time = null, second = '00') {
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || !Number.isFinite(Date.parse(day)) ||
      new Date(day).toISOString().slice(0, 10) !== day) return null;
  if (!time) return {day, time: null, at: null};
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const wall = Date.parse(`${day}T${time}:${second}Z`);
  const matches = [10, 11].map(offset => new Date(wall - offset * 3600000)).filter(date => {
    if (!Number.isFinite(date.valueOf())) return false;
    const parts = sydneyParts(date);
    return parts.day === day && parts.time === time;
  });
  return {day, time, at: matches.length === 1 ? matches[0].toISOString() : null,
    ...(matches.length === 1 ? {} : {issue: 'Sydney local time is ambiguous or does not exist'})};
}

function parseDate(raw) {
  const input = clean(raw);
  const iso = input.match(/^(\d{4}-\d\d-\d\d)(?:[T ](\d\d:\d\d)(?::(\d\d)(?:\.\d+)?)?(Z|[+-]\d\d:?\d\d)?)?$/i);
  if (iso) {
    if (!iso[4]) return airing(iso[1], iso[2], iso[3]);
    const date = new Date(input);
    if (!Number.isFinite(date.valueOf())) return null;
    const parts = sydneyParts(date);
    return {day: parts.day, time: parts.time, at: date.toISOString()};
  }
  const text = input.match(/^(?:[a-z]+,? )?(\d{1,2}) ([a-z]{3,9}) (\d{4})(?:[ ,]+(\d{1,2})[:.](\d{2})\s*(am|pm)?)?$/i);
  if (!text) return null;
  const [, day, month, year, hr, min, ampm] = text;
  const monthNumber = months.indexOf(month.slice(0, 3).toLowerCase()) + 1;
  const hour = ampm ? Number(hr) % 12 + (ampm.toLowerCase() === 'pm' ? 12 : 0) : Number(hr);
  return airing(`${year}-${p2(monthNumber)}-${p2(day)}`, hr ? `${p2(hour)}:${min}` : null);
}

export function canonical(value, base) {
  if (!value) return null;
  try {
    const url = new URL(value, base);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_.+|fbclid|gclid|ref|skin)$/i.test(key)) url.searchParams.delete(key);
    }
    url.searchParams.sort();
    if (/^(www\.)?moshtix\.com\.au$/.test(url.hostname)) url.hostname = 'www.moshtix.com.au';
    return url.href;
  } catch { return null; }
}

const eventStatus = (value) => {
  const status = clean(value).split('/').at(-1);
  return /^(event)?(cancelled|postponed|rescheduled|scheduled)$/i.test(status) ? status.toLowerCase() : null;
};
function normalize(raw, page, today) {
  const artist = clean(raw.artist);
  const date = parseDate(raw.date);
  const url = canonical(raw.url, page);
  const sourceId = clean(raw.id) || url;
  if (!artist || !artistKey(artist) || !date || date.day < today || !url || !sourceId) return null;
  return {
    source_id: sourceId, canonical_url: url, artist, artist_key: artistKey(artist),
    local_date: date.day, local_time: date.time, starts_at: date.at,
    data: {
      listedVenue: clean(raw.venue) || null, ticketUrl: canonical(raw.ticket, page),
      supports: array(raw.supports).map(clean).filter(Boolean), artistRolesVerified: raw.artistRolesVerified ?? false,
      availability: clean(raw.availability) || null, offers: raw.offers || [],
      saleStarts: array(raw.onSale).map(parseDate).filter(Boolean),
      status: eventStatus(raw.status), dateSource: clean(raw.date), timeZone: zone,
      issues: [date.issue, ...array(raw.issues)].filter(Boolean),
    },
  };
}

function structured($, page, ticketing = false) {
  const rows = [];
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(visit);
    if (array(node['@type']).some(type => typeof type === 'string' && (/(^|\/)MusicEvent$/.test(type) || (ticketing && /(^|\/)Event$/.test(type))))) {
      const offers = array(node.offers).map(offer => ({
        label: clean(offer.name || offer.itemOffered?.name), price: clean(String(offer.price ?? '')) || null,
        low: clean(String(offer.lowPrice ?? '')) || null, high: clean(String(offer.highPrice ?? '')) || null,
        currency: clean(offer.priceCurrency) || null, availability: clean(offer.availability).split('/').at(-1),
      }));
      const url = node.url || node['@id'] || page;
      rows.push({
        id: String(url).match(/\/v2\/event\/[^/]+\/(\d+)/)?.[1] ||
          String(url).match(/\/outlet\/event\/([\da-f-]{36})/i)?.[1] || node.identifier?.value,
        artist: node.name, date: node.startDate, url, venue: node.location?.name, status: node.eventStatus,
        ticket: array(node.offers).find(offer => offer.url)?.url, offers,
        onSale: array(node.offers).map(offer => offer.validFrom).filter(Boolean),
        issues: ['Programme title used as billed artist when roles are unavailable'],
      });
    }
    for (const key of ['@graph', 'itemListElement', 'item', 'subEvent', 'mainEntity']) visit(node[key]);
  }
  $('script[type="application/ld+json"]').each((_, el) => {
    try { visit(JSON.parse($(el).text())); } catch { /* malformed blocks are isolated */ }
  });
  return rows;
}

function moshtixFeed(body) {
  const $ = load(body, {xmlMode: true});
  return {
    recognized: $('rss channel').length > 0,
    rows: $('rss channel item').toArray().flatMap(el => {
      const item = $(el);
      const field = (name) => item.children().filter((_, child) => child.name === name).first().text().trim();
      if (!/music/i.test(field('category'))) return [];
      const billed = field('title');
      const artists = item.find('moshtix\\:artist').map((_, a) => clean($(a).text())).get()
        .filter(a => !/website feed/i.test(a));
      const headliner = artists.find(a => artistKey(a) === artistKey(billed) ||
        (artistKey(a).length > 2 && artistKey(billed).startsWith(artistKey(a) + ' ')));
      return [{
        id: field('moshtix:eventid'), artist: headliner || billed, date: field('moshtix:eventstartdatetime'),
        url: field('link'), ticket: field('moshtix:webbookingurl'), venue: field('moshtix:venuetitle'),
        onSale: field('moshtix:salestartdatetime'), status: field('moshtix:eventstatus'),
        availability: field('moshtix:soldout') === 'true' ? 'Sold out' :
          field('moshtix:sellingfast') === 'true' ? 'Selling fast' : null,
        supports: headliner ? artists.filter(a => a !== headliner) : [],
        issues: [
          ...(!headliner ? ['Headline act could not be separated from the published title'] : []),
          ...(artists.length > 1 ? ['Feed lists multiple performers without billing roles'] : []),
        ],
      }];
    }),
  };
}

function advertisedDates(value) {
  const pieces=clean(value).split(/\s*(?:,|&|\s[-–]\s)\s*/);
  let year;
  let month;
  return pieces.reverse().map(piece=>{
    const match=piece.match(/^(\d{1,2})(?:\s+([a-z]{3,9}))?(?:\s+(\d{4}))?$/i);
    if(!match)return null;
    const [, day, namedMonth, namedYear]=match;
    if(namedYear)year=Number(namedYear);
    if(namedMonth) {
      const next=months.indexOf(namedMonth.slice(0,3).toLowerCase())+1;
      if(!next)return null;
      if(!namedYear && month && next>month)year--;
      month=next;
    }
    return year && month ? `${year}-${p2(month)}-${p2(day)}` : null;
  }).reverse().filter(Boolean);
}

function roundhouse($, page) {
  const rows = [];
  let recognized = false;
  // Read the listing's serialized Next.js props. These are the same values the cards render.
  const token = '"(?:[^"\\\\]|\\\\.)*"';
  const entry = new RegExp(
    '"parentSlug":"whats-on","registerUrl":(' + token + '|null),"slug":(' + token +
    '),"startTime":(' + token + '),"status":(' + token + '|null),"title":(' + token +
    '),"type":\\{"slug":(' + token + ')', 'g');
  $('script').each((_, element) => {
    const wrapper = $(element).text().match(/^self\.__next_f\.push\((\[.+\])\)$/s);
    if (!wrapper) return;
    let payload;
    try { payload = JSON.parse(wrapper[1])[1]; } catch { return; }
    if (typeof payload !== 'string') return;
    for (const hit of payload.matchAll(entry)) {
      recognized = true;
      const [ticket, slug, date, availability, title, type] = hit.slice(1).map(JSON.parse);
      if (type !== 'music') continue;
      rows.push({
        id: slug, url: new URL('/whats-on/' + encodeURIComponent(slug), page).href,
        artist: title.replace(/\s*\|\s*(?:18\+|all ages|sold out)(?=\s*\||$)/gi, ''),
        date, venue: 'Roundhouse', ticket, availability,
      });
    }
  });
  return {recognized, rows};
}

function stateTheatre($, page, detail) {
  if (!detail) {
    const cards = $('main .event-body').toArray();
    return {
      recognized: cards.length > 0,
      detail: cards.flatMap(element => {
        const card = $(element);
        if (clean(card.find('img.event-type').attr('alt')).toLowerCase() !== 'concert') return [];
        const url = canonical(card.find('h3 a').attr('href'), page);
        return url && /^\/show-calendar\/[^/]+\/$/.test(new URL(url).pathname) ? [{url}] : [];
      }),
      pages: $('main a[rel="next"]').map((_, el) => canonical($(el).attr('href'), page)).get().filter(Boolean),
    };
  }

  const sidebar = $('.show-info-tickets').first();
  const title = $('h1').first().clone();
  title.find('small').remove();
  const advertised = structured($, page, true)[0];
  const artist = advertised?.artist || clean(title.text());
  const offers = sidebar.find('h3').filter((_, el) => /^prices:?$/i.test(clean($(el).text())))
    .next().find('li').toArray().map(el => {
      const match = clean($(el).text()).match(/^(.+?):\s*\$([\d,]+(?:\.\d\d)?)(?:\s|$)/);
      return match ? {label: match[1], price: match[2].replaceAll(',', ''), currency: 'AUD'} : null;
    }).filter(Boolean);
  const rows = sidebar.find('.fa-calendar').toArray().map(icon => {
    const group = $(icon).closest('ul');
    const date = clean($(icon).parent().text()).match(/^(?:[a-z]+, )?([a-z]+) (\d{1,2}), (\d{4})$/i);
    const time = clean(group.find('.fa-clock-o').parent().text());
    const booking = group.parent().find('a.btn-yellow').first();
    const href = booking.attr('href');
    const ticket = href?.replace(/^http:\/\/(www\.ticketmaster\.com\.au\/)/i, 'https://$1');
    const label = clean(booking.text());
    return {
      url: page, artist, venue: 'State Theatre', ticket,
      date: date ? `${date[2]} ${date[1]} ${date[3]}${time ? ' ' + time : ''}` : '',
      availability: /sold out|waitlist|available/i.test(label) ? label : null,
      status: /cancelled/i.test(label) ? 'EventCancelled' : null,
      offers,
    };
  });
  return {recognized: !!artist && rows.length > 0, rows};
}

export function extract(body, page, adapter, today, options = {}) {
  const $ = load(body);
  let result = {rows: [], pages: [], recognized: false, detail: []};
  if (adapter === 'moshtix-rss' || adapter === 'venue-feed') {
    result = {...result, ...moshtixFeed(body)};
  } else if (adapter === 'state' || adapter === 'state-detail') {
    result = {...result, ...stateTheatre($, page, adapter === 'state-detail')};
  } else if (adapter === 'century') {
    const cards = $('a.evt-card[data-item-id]').toArray();
    result.recognized = cards.length > 0;
    result.detail = cards.map(el => {
      const card = $(el);
      return {url: canonical(card.attr('href'), page), id: card.attr('data-item-id'),
        listed: clean(card.find('.span-a').first().text())};
    }).filter(item => item.url && /^\/event\/[^/]+\/$/.test(new URL(item.url).pathname));
    result.pages = $('link[rel="next"], .pagination a[rel="next"], .pagination a[title]').map((_, el) =>
      canonical($(el).attr('href'), page)).get().filter(Boolean);
  } else if (adapter === 'century-detail') {
    const title = $('article h1.title').first();
    result.recognized = title.length > 0;
    const music = $('article .category a').toArray().some(el => /\/genre\/music/i.test($(el).attr('href') || ''));
    const room = clean($('article .session-title, .session-title').first().text());
    if (music && (!options.room || artistKey(room) === artistKey(options.room))) {
      const sales = clean($('aside .price').first().text());
      const ticket = $('.cfh-buy, .btn-buy').first().attr('href');
      const dates = [...new Set($('.session-date').map((_, el) => clean($(el).text())).get())];
      const support = clean($('article .supporting-artist').text()).replace(/^supported by:\s*/i, '');
      const availability = clean($('.span-event-status:not(.empty_status), .cfh-join-wait-list').first().text());
      result.rows = dates.map((date, index) => ({
        id: dates.length === 1 ? options.id : `${options.id}:session:${index + 1}`, artist: title.text(), date,
        url: page, venue: room, supports: support ? [support] : [], artistRolesVerified: !!support,
        ticket, availability, offers: sales ? [{label: sales}] : [],
        status: /\bcancelled\b/i.test(availability) ? 'EventCancelled' : null,
      }));
    }
  } else if (adapter === 'arena' || adapter === 'tiktok') {
    const arena=adapter==='arena';
    const cards=$(arena?'[id^="pb-element-wp-post-list"] .card':'[data-tags*="Concert"].event-item').toArray();
    result.recognized=cards.length>0;
    result.detail=cards.flatMap(el=>{
      const card=$(el);
      const href=card.find(arena?'a[href*="/event/"]':'a.event-link').first().attr('href');
      const url=canonical(href,page);
      const artist=clean(card.find(arena?'h6':'.event-content h2').first().text());
      const date=clean(card.find(arena?'.card-body .text-md':'.event-content p').first().text());
      const isEvent=url && (!arena || new URL(url).pathname.startsWith('/event/'));
      return isEvent&&artist&&date&&!/\bseason$/i.test(date)?[{url, artist, date}]:[];
    });
    result.pages=$('a[rel="next"]').map((_,el)=>canonical($(el).attr('href'),page)).get().filter(Boolean);
  } else if (adapter === 'arena-detail' || adapter === 'tiktok-detail') {
    const arena=adapter==='arena-detail';
    const card=options.listing;
    result.recognized=!!card && /single-event/.test($('body').attr('class')||'');
    const category=clean($('meta[property="article:section"]').attr('content'));
    if (result.recognized && (!arena || /concert/i.test(category))) {
      const ticket=$('a[href]').toArray().map(el=>$(el)).find(el=>/^(buy|book) tickets$/i.test(clean(el.text())))?.attr('href');
      const time=arena?$('h2,h3,h4').toArray().map(el=>$(el)).find(el=>/^event time$/i.test(clean(el.text())))
        ?.parent().text().match(/Ticketed Start Time:\s*(\d{1,2}:\d{2}\s*[ap]m)/i)?.[1]:null;
      const dates=advertisedDates(card.date);
      const range=/\s[-–]\s/.test(card.date);
      const issues=range ? ['The venue gives a date range. Only explicitly printed dates are recorded; verify individual performances.'] : [];
      if (!dates.length) result.unparsed=1;
      result.rows=dates.map(date=>({artist:card.artist,date:time && dates.length===1
        ? `${date}T${p2(Number(time.match(/^\d+/)?.[0])%12+(/pm/i.test(time)?12:0))}:${time.match(/:(\d\d)/)?.[1]}`
        : date,url:page,ticket,venue:arena?'Afterpay Arena':'TikTok Entertainment Centre',issues}));
    }
  } else if (adapter === 'opera') {
    const cards = $('.card--event').toArray();
    result.recognized = cards.length > 0;
    result.detail = cards.map(el=>canonical($(el).find('.card__link[href^="/contemporary-music/"]').attr('href'),page))
      .filter(Boolean).map(url=>({url}));
    result.pages = $('a[rel="next"]').map((_,el)=>canonical($(el).attr('href'),page)).get().filter(Boolean);
  } else if (adapter === 'opera-detail') {
    const details = structured($, page, true);
    result.recognized = details.length > 0;
    const sessions = $('.performance--default').toArray().flatMap(el=>{
      const cells=$(el).find('.performance__cell').map((_,cell)=>clean($(cell).text())).get();
      return cells.length>=2 ? [cells.slice(0,2).join(' ')] : [];
    });
    result.rows=details.flatMap(event=>(sessions.length ? sessions : [event.date]).map((date, index)=>({
      ...event, date, id: sessions.length > 1 ? event.url + '#session-' + (index+1) : event.id,
      issues: ['Published time can be admission time. See the official performance page.'],
      ticket: event.url,
    })));
  } else if (adapter === 'oztix-list') {
    const cards = $('.event[itemscope]').toArray();
    result.recognized = cards.length > 0;
    result.detail = cards.flatMap(el => {
      const href = $(el).find('h3 a[itemprop="name"]').attr('href');
      const url = canonical(href,page);
      return url ? [{url}] : [];
    });
    result.pages = $('a[rel="next"]').map((_,el)=>canonical($(el).attr('href'),page)).get().filter(Boolean);
  } else if (adapter === 'oztix-detail') {
    const show = structured($, page, true);
    result.recognized = show.length > 0;
    const support = clean($('[data-session-title]').next('div').text());
    const tags = $('[data-slot="badge"]').map((_, el)=>clean($(el).text())).get();
    result.rows = show.filter(row=>artistKey(row.venue)===artistKey(options.venueName)).map(row=>({
      ...row, supports: /^with (?:special )?guests?/i.test(support)
        ? [support.replace(/^with (?:special )?guests?\s*/i,'')] : [],
      artistRolesVerified: /^with (?:special )?guests?/i.test(support),
      issues: [...row.issues, ...(!tags.length ? ['Ticketing listing does not specify a music category'] : [])],
    }));
  } else if (adapter === 'roundhouse') {
    result = {...result, ...roundhouse($, page)};
  } else {
    result.rows = structured($, page);
    result.recognized = result.rows.length > 0;
    result.pages = $('link[rel="next"], a[rel="next"]').map((_, el) =>
      canonical($(el).attr('href'), page)).get().filter(Boolean);

  }
  const rows = result.rows.map(raw => normalize(raw, page, today)).filter(Boolean);
  return {...result, rows, unparsed: (result.unparsed || 0) + result.rows.filter(raw => !parseDate(raw.date)).length};
}
