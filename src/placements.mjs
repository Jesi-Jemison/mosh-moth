export const PLACEMENT_TYPES = {
  standing: 'General admission standing',
  reserved: 'Reserved seating',
  unreserved: 'Unreserved seating',
  mixed: 'Mixed',
  unknown: 'Unknown or unassigned'
};

export const POSITIONS = {
  'stage-left': 'Stage left (audience right)',
  'stage-right': 'Stage right (audience left)',
  centre: 'Centre'
};

export const JESI_SPOT = {type: 'standing', position: 'stage-left', metres: '3'};

const text = value => typeof value === 'string' ? value.trim().slice(0, 500) : '';

export function normalisePlacements(rows) {
  if (!Array.isArray(rows)) return [];
  const placements = new Map();
  for (const row of rows.slice(0, 100)) {
    const id = text(row?.id);
    if (!id || !Object.hasOwn(PLACEMENT_TYPES, row.type) || !['planned', 'actual'].includes(row.when)) continue;
    const values = Object.fromEntries(['room', 'location', 'section', 'row', 'seat', 'ticketRef', 'ticketId', 'note', 'photoId', 'caption', 'photoDate'].map(key => [key, text(row[key])]));
    const position = Object.hasOwn(POSITIONS, row.position) ? row.position : '';
    const distance = text(row.metres);
    const metres = distance && Number.isFinite(Number(distance)) && Number(distance) >= 0 ? String(Number(distance)) : '';
    placements.set(id, {...values, id, when: row.when, type: row.type, position, metres});
  }
  return [...placements.values()];
}

export function normaliseVenueSpots(rows) {
  if (!Array.isArray(rows)) return [];
  const byVenue = new Map();
  for (const row of rows.slice(0, 1000)) {
    const venue = typeof row?.venue === 'string' ? row.venue.slice(0, 5000) : '';
    const [spot] = normalisePlacements([{...row, id: 'preset', when: 'planned', type: 'standing'}]);
    if (venue && spot.position) {
      const {room, position, metres, location} = spot;
      byVenue.set(venue, {venue, room, position, metres, location});
    }
  }
  return [...byVenue.values()];
}
