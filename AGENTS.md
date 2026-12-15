# Working on Mosh Moth

- Read the README and roadmap before changing behaviour. Check the current GitHub work for an active owner before touching the same feature or migration.
- Preserve existing vault data, imports, manual edits, attachment bytes, and shared Jesicat authentication. Keep account isolation and local-first behaviour through the normal user interface.
- Publish only the user's selected calendar snapshot. Keep calendar credentials out of URLs, logs and analytics. Treat tickets, private notes, photos and invitations as private.
- Keep sourced listings distinct from user edits. Reuse the existing provider adapters and Concert Watch.
- Verify targeted tests first, then run `npm run check`, `npm test`, `npm run test:ui`, and `npm run build`. Record the verified result and remaining provider dependencies in the roadmap.
- Keep production credentials and personal data out of Git. Coordinate shared Supabase migrations and use rollback-only verification before applying an approved change. Send email only to specifically approved recipients.
