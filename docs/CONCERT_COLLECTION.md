# Daily concert collection

Mosh Moth collects official Sydney listings on the existing Jesicat Platform Supabase project. The deployed `mosh-collect` Edge Function reads the database source register, then uses site-specific HTML parsers or publisher-provided structured data. Roundhouse's listing cards are dynamically rendered from embedded Next.js data, which the worker reads directly. The collector checks enabled origins against robots rules, follows reviewed pagination and detail links, and respects rate limits. Browser-assisted extraction is a candidate for JavaScript listings that have no accessible structured data and permit automation. It adds runtime and maintenance costs, so the current worker uses no browser service, model calls or paid provider API.

## Data and access

- `mosh_collection.sources` stores venue listings and ticketing sources, including disabled candidates and the reason for holding them. `provider_links` records booking links observed on official listings. A recorded booking link does not enable polling its provider.
- `mosh_collection.events`, `sightings` and `history` store discoveries, source IDs, canonical URLs, changes and matching issues. The worker keeps date-only values and ambiguous times distinct. All display dates are Sydney dates. Exact instants, where available, are stored as timestamps with time zone. Only explicit evidence can mark a show cancelled.
- Retrieved bodies are compressed in the private `mosh-source-pages` bucket. Per-source URL and SHA-256 identify immutable objects, and the archive index tracks first and last retrieval times. Objects expire after 30 days without retrieval. Metadata and event history are retained. Cleanup runs on each enabled source's new collection and removes up to 100 eligible versions per source per run. A source that is paused for an extended period needs a separate review of its older objects before cleanup.
- The browser has no collector secret. The function uses its server-side Supabase credential and a distinct invocation token stored in Vault. The raw register, storage and polling RPCs are private. The signed-in catalogue RPC returns discoveries to an account with a Mosh Moth workspace. The collector never updates `public.mosh_workspaces` or the private ticket bucket.

## Verified coverage on 15 December 2026

All 25 repository venue IDs are registered, with 50 venue and ticketing entries. Ten sources completed a full run: Crowbar Sydney's branded Oztix calendar, Enmore Theatre, Factory Theatre, Manning Bar, Metro Theatre, Roundhouse, State Theatre, Sydney Opera House, TikTok Entertainment Centre and Afterpay Arena. Afterpay Arena completed under the corrected parser and Factory Theatre completed from a saved checkpoint. State Theatre completed its own byte-checked pilot and collected 19 performances in its full check.

| Source coverage | Venues or providers |
| --- | --- |
| Access restriction | Oxford Art Factory and its Moshtix feed returned HTTP 403. LazyBones Lounge's official Moshtix feed also returned HTTP 403. City Recital Hall's structured listing path is disallowed by robots rules, and its ticket site presents an access challenge. |
| Active venue awaiting a verified adapter or ticketing source | Hordern Pavilion (JavaScript catalogue and AXS), The Chippo Hotel, The Duke of Enmore, The Lansdowne and The Vanguard. |
| Coverage under review | Accor Stadium, Liberty Hall, Metro Social, Petersham Bowling Club and The Red Rattler. |
| Historical | The Lady Hampshire and MoshPit Bar. |

Direct ticketing coverage currently consists of Crowbar Sydney's branded Oztix calendar. Other ticketing rows include link-only providers and candidates awaiting access or confirmation. Review `sources.review` for the reason on each row before enabling it.

The hosted pilot checked Enmore Theatre (HTML), Roundhouse (embedded dynamic listing data) and Crowbar Sydney (Oztix). Each pilot page was written to private Storage, read back, decompressed and verified by SHA-256. The rerun on deployed Edge Function revision 8 saw 14 listings across five pages and created zero events. The shared personal workspace kept the same revision and data fingerprint. The owner could read the discovered catalogue and their personal workspace, and another authenticated account could read neither. The rollback-only SQL test in `supabase/tests/mosh_collection.sql` exercises matching across venue and ticketing sources, conflict reporting, completed-run replay and preservation of an event's status when it disappears from a listing.

## Run and schedule

The scheduler starts one Sydney-date batch at 7 am. The single Supabase Cron job calculates and saves the next date and time from Sydney's timezone on each invocation. In UTC that is 20:00 (AEDT) or 21:00 (AEST) on the preceding day. The database run key prevents duplicate batches. The worker has a per-source lease, page limits, bounded request retries and persisted Retry-After values. It follows its own checkpoints while the provider permits. A long Retry-After or interrupted continuation remains visible for manual recovery. A later scheduler run marks a stranded batch failed and preserves its pending checkpoint.

The repository retains the deployed Edge Function and the applied collector migrations. Configure the existing `mosh_collection_token` and `mosh_collection_function_url` Vault entries privately before dispatching on another approved Jesicat Platform environment. The worker is deployed with the platform JWT check disabled because it authenticates with its dedicated Vault token. Use `supabase/ops/mosh_collection_scheduler.sql` to install the runner. Run `supabase/ops/enable_mosh_collection_schedule.sql` only after a live pilot and enabled-source coverage pass.

```sql
-- Verify the saved job and target.
select jobname, schedule, command, active
from cron.job
where jobname = 'mosh-moth-daily-collector';

-- Inspect outcomes, including blocked, partial and failed sources.
select source_id, run_key, status, sightings, new_events, issues,
       jsonb_array_length(coalesce(pending, '[]')) as pages_pending, retry_at
from mosh_collection.runs
where run_key = 'daily-' || to_char(now() at time zone 'Australia/Sydney', 'YYYY-MM-DD')
order by source_id;

-- Review every source, including disabled ones.
select id, kind, url, enabled, review from mosh_collection.sources order by venue_id, kind;
```

For a queued or expired-lease running source, an operator can call `public.mosh_collection_dispatch` with the existing source ID, run key and `true` to follow the stored checkpoints once any cooldown has passed. For a terminal run, resolve the recorded reason before dispatching a new `manual-` run. Never reset the archive or delete records to rerun collection.

The full coverage run used about 500 page invocations and the private compressed archive was about 15 MB. At that rate, recurring collection is approximately 15,000 invocations and up to about 450 MB of archive bodies per 30 days if every body changes daily. Repeated content uses the same object. These are collector-only estimates and other Jesicat apps share the project's quotas. No GitHub Actions job runs the daily collector.

## Recover personal shows

The live Jesicat account workspace held 135 personal shows, including 83 marked Attended, at revision 3. No restore or migration was applied. The connected browser was in device mode, which has its own vault. The old Tampermonkey tool, other devices and preview URLs may have separate copies.

1. On each browser or older tool that holds shows, export a full backup first. Use the encrypted backup on Mosh Moth for a copy containing tickets. Keep the original export even if a newer backup exists.
2. In Mosh Moth **Settings → Preview account vault**, compare the signed-in Jesicat count with the device count. This preview only reads both copies. The preview is committed and tested, but the live Vercel deployment still presents **Check Jesicat sign-in**. That control verifies the existing account session.
3. **Open account workspace on this device** to view the stored account shows. To bring across device-only records, choose **Preview device-vault migration**, review the counts and confirm only if they are expected. Existing account matches keep their edits. The device vault remains a separate copy.
4. For a historic JSON backup, restore it into an isolated device vault first and verify the show count and attachments. Then use the same preview-and-merge route if that copy has missing records. Never clear the original browser's site data to diagnose a missing show.

The automated recovery tests cover duplicate handling, attachment mappings, preservation of existing account edits and the absence of writes during the account preview.
