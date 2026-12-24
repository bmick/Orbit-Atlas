# [Orbit Archives](https://orbitarchives.com/)

Read-only companion for Orbit Imperium's Andromeda universe. This repository contains the app and **public** Recon data only. The original tracker is unchanged.

## Desktop review

Install [Node.js 24 LTS](https://nodejs.org/), download and extract the repository, then double-click **Start-Atlas.cmd** on Windows. On other systems run `npm ci`, then `node local.mjs`. Use a private machine. The launcher asks for a read-only Andromeda key with echo disabled. Leave blank for public Recon. If using a key, sign in with username **atlas** and the temporary password printed by the launcher. Do not enter the Orbit key as the browser password.

Open [localhost:3010](http://127.0.0.1:3010). First startup seeds the database; the first report import may take several minutes. The terminal must remain open. Local mode uses embedded PostgreSQL (PGlite) in the ignored data/db folder. One local profile per folder; don't reuse it for another player. Keep data/ private. To remove the local archive stop the app and delete that folder. A new terminal session uses a new password; close private browser windows before restarting.

## Render

[Create a Blueprint](https://dashboard.render.com/blueprints/new) and select bmick/Orbit-Atlas, branch main, file render.yaml. Review the paid service and PostgreSQL estimates before applying. Keep one web instance. The blueprint requests 512 MB compute, managed PostgreSQL with 256 MB RAM and a 10 GB disk. Use Render's private environment settings, never Git, for ATLAS_USERS. Set it to **{}** for no preconfigured accounts, or supply one JSON object like:

    {"reader":{"universe":"d0cc4915-5e59-4b1b-a223-df1e2048ef18","password":"REPLACE WITH A UNIQUE RANDOM PASSWORD"}}

Players can register at https://orbitarchives.com/signup. Accounts use salted scrypt password hashes. After signup, the welcome page validates their Andromeda key and starts report imports. Keep ARCHIVES_KEY_SECRET stable and private: Render generates it automatically. For local signup testing set it to a persistent random secret of at least 32 characters. Without it, registration is disabled. Losing it requires registered users to reconnect their Orbit keys. No email or password recovery is configured.

ATLAS_USERS is for legacy logins only. Keep existing entries; never assign a registered name to another person. Sessions expire after 24 hours or a server restart. Log out before switching users. Don't reuse a login for a different empire or epoch. Do not enable extra instances until the private importer has distributed job leases. A binding change stops the import; manually configure a new login for a new season. Production needs DATABASE_URL (supplied by Render). Check /health, then /recon/latest and the database table atlas_public_runs. Verify new timestamps after the next scheduled collection. Do not turn off an existing writer until migration is verified.

## Features and limits

- /recon/ preserves galaxy, standings, score history, player search and comparisons of up to five players. 58 actual ranking snapshots and one 792-planet map from the previous tracker are included. No synthetic historical planet records. Signed-in users can see private details on matching worlds.
- Player scores are collected once daily at midnight America/Los_Angeles (PST/PDT). Missed score runs are skipped. Planets update daily at 00:15 UTC. Slot claims prevent duplicate pulls. Retry-After is respected. No browser or ChatGPT session is required on Render. Local launcher enables pulls; plain npm start defaults to offline public history in development.
- /haul: Pacific day boundaries. Gross solo attack loot plus confirmed Harvested amounts, excluding generated debris, carried cargo, fuel and losses. Shared attacker loot is excluded pending allocation rules. No assumptions about ships having returned home.
- /intel: latest known sections per body; hover or tap to inspect. Unknown data does not overwrite known zero. /intel?view=player shows player sightings, not empire-wide fleet totals. /intel?view=prime ranks by all last observed resources plus 50% of the fleet's build cost including deuterium, excluding defenses. Not expected loot. /intel?view=phalanx shows historic scans only.
- Expire espionage after 28 days and phalanx after 7 days from observation. Active database reads exclude expired reports immediately; cleanup runs at startup and every minute. Backups and downloaded files are separate snapshots. Combat and harvest history persists. Only relevant report types are imported.
- Private sync runs every five minutes with bounded backfill pages and deduplicated details. Replace a revoked key from the Account menu, or update the secret and restart for operator-managed keys. The app does not write to Orbit. Pull fresh data reads the newest 50 report headers for the signed-in account. Intelligence combines Prime Targets and Phalanx. Hover a world or player in Recon for accessible reports. Alliance intelligence requires both explicit report contributions and reader grants in the same universe and epoch. No grants are created automatically; the contribution UI is not yet implemented.

## Fleet sightings and combat

Archives compares each mobile fleet sighting with later combat reports in your own archive. A battle clears the sighting if the same player permanently lost at least the observed count of every mobile ship type in that one fight. The fleet can move between worlds. Identical ships have no unique identifiers, so this is a match by composition. Partial matches leave the lead intact.

The Destroyed label lasts 48 hours from combat, including for a late report import. A fresh positive scan can replace the lead immediately. The original combat and haul history stays available, and expired espionage reports cannot restore a destroyed lead.

## Verification

Run `npm test` for the data model, scope isolation, expiry, public seed migration, scheduling, rate limits and rollover. For a deployment smoke test, confirm public pages work signed out, private pages redirect to login and private APIs return 401, and only the expected player's records appear after login. Keep the original Recon instance available as a fallback.

## Timeline artwork

The 15 planet and three moon thumbnails in `public/worlds` are unmodified 96 px WebP files by [Orbit Imperium contributors / Unbought Games, LLC](https://github.com/unbought-games/orbit-imperium/tree/1c87e934f524864821a20c52587d0ea3ae383fd8/apps/web/public/art/atlas), © 2026 Unbought Games, LLC and contributors. They are licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The original artwork was generated for Orbit Imperium using OpenAI image generation on October 19, 2026. The [source records](https://github.com/unbought-games/orbit-imperium/blob/1c87e934f524864821a20c52587d0ea3ae383fd8/apps/web/public/art/atlas/sources.json) document the artwork and its provenance.
