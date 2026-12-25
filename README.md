# SUNLINE

A refined, mobile-first WebGL 3D scrollytelling feed and 20-year progress archive built for **[poidh Base bounty #1627](https://poidh.xyz/base/bounty/1627)** (*"Build a social feed that only shows good things happening in the world"*).

Browseable immediately without login, open source (MIT), and powered strictly by real public feeds and verified historical sources—zero fabricated news or images.

## Complete Platform Capabilities

1. **Interactive 3D Cartographic Globe (`political-globe.js`, `scene.js`)**
   - Full 360° rotating PBR globe with deep midnight-sapphire oceans catching moving specular daylight (`MeshStandardMaterial` + `earth-roughness.webp` ocean/land separation).
   - 177 real countries rendered from `world-atlas` TopoJSON in a dignified diplomatic atlas palette (`scripts/build-political-globe.mjs`) with ivory hairline borders, equatorial graticule, drifting translucent cirrus clouds, dual-layer Fresnel dawn/sapphire atmosphere, and dual brushed-brass orbital rings.
   - Lightweight assets (`political-earth.webp` ~77 KB, `earth-roughness.webp` ~11 KB) optimized for smooth Android and desktop performance.

2. **Live Geocoded Blinking Story Markers**
   - Real city, country, and agency geocoding places blinking dots directly on the 3D sphere.
   - Stories newly added in the latest 6-hour update cycle stand out with a faster, brighter gold and coral-pink double pulsing ring.
   - Tapping a marker opens its story directly or filters and scrolls the feed to that location.

3. **Automated 8-Feed Live RSS/Atom Pipeline (`scripts/fetch-stories.mjs`)**
   - Zero npm dependencies (Node 20+).
   - Active verified sources: **Good News Network**, **Reasons to be Cheerful**, **Good Good Good**, **The Optimist Daily**, **Our World in Data**, **ScienceDaily**, **NASA**, and **ESA Space**.
   - Refreshed every 6 hours via `.github/workflows/update-feed.yml` or on demand via `POST /api/refresh`.

4. **20-Year Verified Historical Archive (`data/archive.json`, `scripts/build-archive.mjs`)**
   - 26 landmark positive milestones covering **every year from 2006 to 2026** across Americas, Europe, Africa, Asia-Pacific, and Global.
   - Fetched directly from the official Wikipedia REST API with canonical URLs, real Wikimedia Commons photography, era filter (`2006–2010` to `2021–2026`), and `Newest` / `Oldest` / `Highest score` sorting.

5. **Anti-Clickbait & Noise Rejection Prism (`prism.js`)**
   - Interactive 3D Signal Prism chapter toggling between `Verified signal` and real `Rejected noise` headlines.
   - Strips tracking parameters (`utm_*`, `fbclid`, `gclid`, etc.), verifies links, blocks all-caps and clickbait phrasing, and filters out negative/crisis terms.

6. **Real Source Photography & Attribution**
   - Extracts real article images from RSS media tags and `og:image`/`twitter:image` meta tags (48/48 live stories, 26/26 archive milestones).
   - Displays lazy-loaded `16:9` card images and full modal photography with `referrerpolicy="no-referrer"`, graceful error hiding, and explicit source attribution captions.

7. **Unique Shareable Links, Dynamic OG Cards & One-Tap Social Share (`server.js`)**
   - Deep-link URLs (`?story=<id>`) for both live stories (`s-*`) and 20-year archive milestones (`a-*`).
   - Express serves dynamic per-story `og:title`, `og:description`, `og:image`, and `twitter:*` tags using the actual source photo.
   - One-tap **Share on X**, **Farcaster**, and **Copy link** buttons inside the Story Reader modal.

8. **Morning Bookmarks, Instant Discovery & Community Submissions**
   - Zero-login `Save` / `Saved` bookmarks persisted in `localStorage`.
   - Instant keyword search, category tabs with live counts, `New 6h` filter, region filter, era filter, and smooth-scroll chapter navigation.
   - Collapsible bottom 3D control dock (`H` shortcut), Pause/Play orbit, Next region, Reset view, Motion On/Off, drag-to-orbit, and guarded external links.
   - **Share story** modal with live client-side anti-clickbait pre-check opening a pre-filled GitHub Issue or copying structured JSON.

## Run Locally

```bash
npm install
node scripts/build-political-globe.mjs  # optional: regenerate globe textures
node scripts/build-archive.mjs          # optional: refresh 2006–2026 archive
node scripts/fetch-stories.mjs          # optional: pull fresh live RSS items
npm run dev                             # starts Express on http://0.0.0.0:3000
```

## Deployment Note

Dynamic per-story Open Graph tags (`?story=<id>`) run inside `server.js` (Express/Node). For full X/Farcaster/Discord per-story preview cards in production, deploy the Express server (rather than static GitHub Pages alone) and update `og:url`, `og:image`, `twitter:image`, and `<link rel="canonical">` in `index.html` to your final HTTPS domain.

## License

MIT — see [LICENSE](./LICENSE). Original news stories and photographs belong to their respective publishers.
