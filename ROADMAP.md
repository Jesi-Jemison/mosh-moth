# Mosh Moth roadmap

## Available in 0.1

- Show capture, watchlist, ticket wallet, gig log, attendance and private media.
- Event setlist editor with acts, covers and encores; advertised/actual set times; ordered Spotify track review and event/poster playlist links. A reviewed setlist.fm result saves in the editable act/encore/cover format. Exact-event research import can suggest a sourced setlist and set times into empty fields. Hunt can add an official listing's advertised time, labelled “Listed time”, to a new or exactly matched show with empty set times. Manual entries are preserved.
- Australian city and venue discovery, approved venue records, private placements and Jesi Spot preferences.
- Month, week and list calendars, independent intentions, decision groups, conflicts and availability.
- File exports and revocable hosted ICS, RSS and JSON feeds. Private feeds use explicit publication and manual snapshot refresh.
- Device exports, encrypted backups and private Jesicat account support.
- Daily official-source collection on Jesicat Platform, with archived evidence and a separate signed-in catalogue RPC. Hunt has next/previous pages of 100 with a page range. See the [operations guide](docs/CONCERT_COLLECTION.md) for current coverage.
- Read-only account vault preview in Settings for comparing device and account copies before recovery.
- Dispatch database support for confirmation, unsubscribe and deduplicated delivery. Public signup and outbound delivery are inactive.

## In progress

- Register a Spotify developer application and exact production redirect URI, then set `SPOTIFY_CLIENT_ID` and `SPOTIFY_REDIRECT_URI` in Mosh Moth production. The PKCE authorization and private playlist creation flow is implemented, but cannot be tested with a real user token until the app is registered and the user authorizes it. Track review uses manually pasted Spotify track links; every song must be matched before creation.

- Verify refresh and cancellation in native calendar clients and confirm supported subscription instructions.
- Add consent-based invitations and linked companions with owner and recipient acceptance checks.
- Complete Dispatch signup and test one approved recipient once the sender and provider are ready.
- Finish provider access and adapters for the remaining venue register. Hunt's on-demand Ticketmaster search is separate.
- Continue venue curation, Locus canonical IDs and source attribution for richer listings.
- Verify approved off-device backups and recovery while preserving the local wallet.

## Provider dependencies

Ticketmaster discovery depends on approval and a configured key. Curation, manual discovery, existing watchlists and calendar planning can continue independently. Keep Concert Watch responsibilities in its existing service.
