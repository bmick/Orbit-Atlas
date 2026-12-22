# [Orbit Archives](https://orbitarchives.com/)

Read-only companion for Orbit Imperium's Andromeda universe. This repository contains the app and **public** Recon data only. The original tracker is unchanged.

## Desktop review

Install [Node.js 24 LTS](https://nodejs.org/), download and extract the repository, then double-click **Start-Atlas.cmd** on Windows. On other systems run `npm ci`, then `node local.mjs`. Use a private machine. The launcher asks for a read-only Andromeda key with echo disabled. Leave blank for public Recon. If using a key, sign in with username **atlas** and the temporary password printed by the launcher. Do not enter the Orbit key as the browser password.

Open [localhost:3010](http://127.0.0.1:3010). First startup seeds the database; the first report import may take several minutes. The terminal must remain open. Local mode uses embedded PostgreSQL (PGlite) in the ignored data/db folder. One local profile per folder; don't reuse it for another player. Keep data/ private. To remove the local archive stop the app and delete that folder. A new terminal session uses a new password; close private browser windows before restarting.

## Render

[Create a Blueprint](https://dashboard.render.com/blueprints/new) and select bmick/Orbit-Atlas, branch main, file render.yaml. Review the paid service and PostgreSQL estimates before applying. Keep one web instance. The blueprint requests 512 MB compute, managed PostgreSQL with 256 MB RAM and a 10 GB disk. Use Render's private environment settings, never Git, for ATLAS_USERS. Set it to **{}** for public Recon only, or supply one JSON object like:

    {"reader":{"universe":"d0cc4915-5e59-4b1b-a223-df1e2048ef18","password":"REPLACE WITH A UNIQUE RANDOM PASSWORD"}}

For beta invites, add a new username alongside the existing entries with just a password (Andromeda is the default). Send the tester their own credentials privately and direct them to https://orbitarchives.com/welcome. Orbit Archives verifies their read-only key against Orbit, stores it encrypted with a password-derived key, and starts importing. A password reset requires re-entering the Orbit key. Existing environment-provided keys remain operator-managed.

Use a new unique random Orbit Archives password (at least 16 characters) and a new Orbit key per user. Revoke any keys previously pasted in chat. Only a trusted operator should administer this pilot. Use HTTPS. Click Log in and use the Orbit Archives username and password. Accounts are operator-provisioned; add separate entries to ATLAS_USERS for additional players. Sessions expire after 24 hours or a server restart. Log out before switching users. Don't reuse a login for a different empire or epoch. Do not enable extra instances until the private importer has distributed job leases. A binding change stops the import; manually configure a new login for a new season. Production needs DATABASE_URL (supplied by Render). Check /health, then /recon/latest and the database table atlas_public_runs. Verify new timestamps after the next scheduled collection. Do not turn off an existing writer until migration is verified.

## Features and limits

- /recon/ preserves galaxy, standings, score history, player search and comparisons of up to five players. 58 actual ranking snapshots and one 792-planet map from the previous tracker are included. No synthetic historical planet records. Signed-in users can see private details on matching worlds.
- Players are sampled at 00:15, 06:15, 12:15 and 18:15 UTC; planets only on the scheduled 00:15 slot. Slot claims prevent duplicate pulls. Retry-After is respected. No browser or ChatGPT session is required on Render. Local launcher enables pulls; plain npm start defaults to offline public history in development.
- /haul: Pacific day boundaries. Gross solo attack loot plus confirmed Harvested amounts, excluding generated debris, carried cargo, fuel and losses. Shared attacker loot is excluded pending allocation rules. No assumptions about ships having returned home.
- /intel: latest known sections per body; hover or tap to inspect. Unknown data does not overwrite known zero. /intel?view=player shows player sightings, not empire-wide fleet totals. /intel?view=prime ranks by all last observed resources plus 50% of the fleet's build cost including deuterium, excluding defenses. Not expected loot. /intel?view=phalanx shows historic scans only.
- Expire espionage after 28 days and phalanx after 7 days from observation. Active database reads exclude expired reports immediately; cleanup runs at startup and every minute. Backups and downloaded files are separate snapshots. Combat and harvest history persists. Only relevant report types are imported.
- Private sync runs every five minutes with bounded backfill pages and deduplicated details. Replace a revoked key from the Account menu, or update the secret and restart for operator-managed keys. The app does not write to Orbit. Pull fresh data reads the newest 50 report headers for the signed-in account. Intelligence combines Prime Targets and Phalanx. Hover a world or player in Recon for accessible reports. Alliance intelligence requires both explicit report contributions and reader grants in the same universe and epoch. No grants are created automatically; the contribution UI and self-service registration are not yet implemented.

## Verification

Run `npm test` for the data model, scope isolation, expiry, public seed migration, scheduling, rate limits and rollover. For a deployment smoke test, confirm public pages work signed out, private pages redirect to login and private APIs return 401, and only the expected player's records appear after login. Keep the original Recon instance available as a fallback.
