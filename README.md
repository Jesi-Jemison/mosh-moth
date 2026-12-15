# Mosh Moth

Mosh Moth is a personal gig organiser for finding shows, planning the night and keeping your tickets and concert memories in one place.

## Version 0.1

Keep an Australian gig watchlist, organise tickets and shows, compare dates, track placements and views, and record the shows you attended. The calendar supports month, week and list views, five intentions, conflicts and export. Signed-in users can explicitly publish or revoke a private ICS, RSS or JSON subscription.

The vault works in the browser and can connect to a private Jesicat account. Ticket files, notes and private photos stay outside calendar feeds. Export and restore are available through Settings.

## Run locally

Use Node.js 22 or newer.

```sh
npm ci
npm run dev
npm run check
npm test
npm run test:ui
npm run build
```

The Vercel handlers are in `api/`. Optional server configuration is documented in `.env.example`. Ticketmaster search depends on an approved provider key. Moth Dispatch delivery and public signup are currently inactive.

The daily official-source collector runs on Jesicat Platform. See the [collector operations and vault recovery guide](docs/CONCERT_COLLECTION.md) for coverage, validation and recovery steps.

See the [roadmap](ROADMAP.md) and [AI and contributor instructions](AGENTS.md).
