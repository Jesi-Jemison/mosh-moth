import {isUpcoming} from './data.mjs';
import {venueRegister} from './venue-register.mjs';

const clean = value => String(value ?? '').trim().replace(/\s+/g, ' ');
const fold = value => clean(value).normalize('NFKC').toLowerCase();

const registerNames = new Map(venueRegister.flatMap(venue =>
  [venue.name, ...venue.aliases].map(name => [fold(name), venue])
));

export function venueId(gig) {
  const name = fold(gig.venue), city = fold(gig.city);
  if (!name) return '';
  const matching = registerNames.get(name);
  if (matching && [matching.city,...matching.areas].some(area => fold(area) === city)) return matching.id;
  return JSON.stringify([name, city]);
}

export function venueDirectory(gigs, today) {
  const venues = new Map(venueRegister.map(venue => [venue.id, {...venue, attended: [], upcoming: [], other: []}]));
  for (const gig of gigs) {
    const id = venueId(gig);
    if (!id) continue;
    if (!venues.has(id)) {
      venues.set(id, {id, name: clean(gig.venue), city: clean(gig.city), attended: [], upcoming: [], other: []});
    }
    const venue = venues.get(id);
    const group = gig.status === 'Attended' ? 'attended' : isUpcoming(gig, today) ? 'upcoming' : 'other';
    venue[group].push(gig);
  }
  for (const venue of venues.values()) {
    venue.attended.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    venue.upcoming.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  }
  return [...venues.values()].sort((a, b) => a.name.localeCompare(b.name, 'en-AU') || a.city.localeCompare(b.city, 'en-AU'));
}

export function matchesVenue(venue, query) {
  const name = fold([venue.name, venue.city, venue.address, ...(venue.aliases||[])].filter(Boolean).join(' '));
  return fold(query).split(' ').every(word => name.includes(word));
}

export function venueMapLinks(venue) {
  if (!venue.city) return {};
  const destination = venue.address ? venue.name + ', ' + venue.address : venue.name + ', ' + venue.city;
  return {
    map: 'https://www.google.com/maps/search/?' + new URLSearchParams({api: '1', query: destination}),
    directions: 'https://www.google.com/maps/dir/?' + new URLSearchParams({api: '1', destination}),
    parking: 'https://www.google.com/maps/search/?' + new URLSearchParams({api: '1', query: 'Parking near ' + destination})
  };
}
