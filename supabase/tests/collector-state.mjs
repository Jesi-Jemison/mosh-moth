import assert from 'node:assert/strict';
import {extract} from '../functions/mosh-collect/extract.mjs';

const calendarUrl = 'https://www.statetheatre.com.au/show-calendar/';
const concertUrl = new URL('example-concert/', calendarUrl).href;
const calendar = `<main>
  <div class="event-body"><h3><a href="${concertUrl}">Example Concert</a></h3>
    <img class="event-type" alt="Concert"></div>
  <div class="event-body"><h3><a href="/show-calendar/comedy/">Comedy</a></h3>
    <img class="event-type" alt="Comedy"></div>
  <a rel="next" href="?page=2">Next</a>
</main>`;
const results = extract(calendar, calendarUrl, 'state', '2026-12-15');
assert.deepEqual(results.detail, [{url: concertUrl}]);
assert.deepEqual(results.pages, [calendarUrl + '?page=2']);

const detail = `<h1>Example Concert</h1>
<section class="show-info-tickets">
  <h3>Prices:</h3><div><ul><li>Silver: <strong>$119.90</strong></li></ul></div>
  <div><ul>
    <li><i class="fa-calendar"></i>Thursday, Jan 28, 2027</li>
    <li><i class="fa-clock-o"></i>8.00pm</li>
  </ul><a class="btn-yellow" href="http://www.ticketmaster.com.au/venueartist/1/2">Buy tickets</a></div>
  <div><ul>
    <li><i class="fa-calendar"></i>Friday, Jan 29, 2027</li>
    <li><i class="fa-clock-o"></i>8.30pm</li>
  </ul><a class="btn-yellow">Sold out</a></div>
</section>`;
const shows = extract(detail, concertUrl, 'state-detail', '2026-12-15');
assert.equal(shows.unparsed, 0);
assert.deepEqual(shows.rows.map(row => row.starts_at), [
  '2027-01-28T09:00:00.000Z', '2027-01-29T09:30:00.000Z',
]);
assert.equal(shows.rows[0].data.ticketUrl, 'https://www.ticketmaster.com.au/venueartist/1/2');
assert.deepEqual(shows.rows[0].data.offers, [{label: 'Silver', price: '119.90', currency: 'AUD'}]);
assert.deepEqual(shows.rows[0].data.saleStarts, []);
assert.equal(shows.rows[1].data.availability, 'Sold out');
assert.equal(shows.rows[1].data.status, null);
