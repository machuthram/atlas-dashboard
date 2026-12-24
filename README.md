# Atlas — Everyday Dashboard

A self-hostable, responsive dashboard for everyday tools, discovery and learning. Plain HTML, CSS and JavaScript with a small Node.js API handler; no framework or database dependencies. No AI, shared Atlas backend, or maintainer-provided credentials.

**Data discovery credit:** thank you to [public-apis/public-apis](https://github.com/public-apis/public-apis) and its contributors for maintaining the community API directory that inspired the integrations. The upstream project is MIT-licensed; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Individual API providers retain their own licenses, access terms and usage limits.

## Features

- Weather and a seven-day forecast with city search; Paris is the example city; choose any supported city.
- European air quality and PM2.5 estimates from Open-Meteo / Copernicus CAMS.
- Nine-currency converter, defaulting to USD → EUR, using Frankfurter v2 reference rates.
- Upcoming nationwide public holidays for your selected city’s country (where supported).
- Persistent focus timer and task list.
- Search recipes, filter by category, open full ingredients/instructions and get a random recipe.
- Book discovery through Open Library, with cover art and source links.
- A USGS magnitude 2.5+ earthquake explorer for the past day.
- Saved recipes and books, clear error/retry states, timestamped caches, reduced-motion support and a responsive mobile navigation.

## What’s new in Atlas 2

Eight additional sources bring Atlas to **16 integrations from 14 providers**:

- Discover: tech news, podcasts and product barcode nutrition, alongside recipes and books.
- Learn: Crossref research papers, Wikipedia and topic quizzes with scoring and answer review.
- World: NASA natural events and World Bank trends for ten countries, alongside the USGS feed. Charts include exact annual data tables and show missing years as gaps.
- Collections: save six kinds of content, search your bookmarks, and export/import your tasks, collection and selected city as a validated JSON backup.

Browser storage is separate for each instance. To move existing items, export a JSON backup from the original instance and import it into your own instance. Never publish your backup to GitHub.

## Run locally

Use Node.js 24 LTS. No dependency installation is necessary.

```sh
npm run dev
```

Open http://localhost:3000. Both the frontend and `/api/data` run locally. `PORT` or `--port` can change the port. The local server binds to loopback by default; set `HOST` only if you intend to expose it. The optional server-side `MEALDB_API_KEY` is for your own provider key. The public test key is intended for development/educational use, not unrestricted production use.

```sh
npm run build
npm test
```

The build validates JavaScript; the ready-to-serve frontend is tracked in `dist/`. Tests cover input validation, arbitrary-host rejection, request encoding, upstream failures and bounded/cacheable responses.

## Optional: deploy on your own Vercel account

Import your own copy into your own Vercel account and use the repository root. Deployment is optional; the repository does not connect to or provision any existing Atlas installation:

- Framework: Other
- Build command: `npm run build`
- Output directory: `dist`
- Node.js: 24.x
- Production branch: `main`
- Environment variables: optional `MEALDB_API_KEY` (your own authorized key; never put it in frontend code or commit it)

`vercel.json` already contains the build/output settings. The root `api/data.js` becomes a Node.js function at `/api/data`. Vercel Git integration deploys future pushes to the production branch automatically and creates previews for other branches. Do not set the Vercel root directory to `dist`, because that would omit the API function.

## API sources and responsible use

| Provider | Integrations | Terms / notes |
| --- | --- | --- |
| [Open-Meteo](https://open-meteo.com/) | Forecast, air quality, geocoding | Free service is non-commercial; data under CC BY 4.0. Air data includes Copernicus CAMS. |
| [Frankfurter](https://frankfurter.dev/) | Currency conversion | v2, daily reference rates; excludes bank fees and transaction spreads. |
| [Nager.Date](https://date.nager.at/) | Holidays | Nationwide public holidays for selected countries where supported. |
| [TheMealDB](https://www.themealdb.com/api.php) | Recipe search, categories, details, random | Provider-published test key `1` is for development and educational use. Supply your own authorized key for public/production use as required by the provider. |
| [Open Library](https://openlibrary.org/developers/api) | Book search, cover images | Cache responses, search on submit, 12 results; book rights and borrowing availability vary. |
| [USGS](https://earthquake.usgs.gov/earthquakes/feed/) | Earthquake feed | Preliminary reports, not an emergency alert system. |
| [Hacker News / Algolia](https://hn.algolia.com/api) | Front page and story search | Search metadata only; original stories open at their source. |
| [Crossref](https://www.crossref.org/documentation/retrieve-metadata/rest-api/) | Research search and DOI links | Metadata only; publisher access and full-text rights vary. |
| [Apple iTunes Search](https://performance-partners.apple.com/search-api) | Podcast discovery | Metadata links directly to Apple Podcasts; no audio rehosting. |
| [Wikipedia](https://www.mediawiki.org/wiki/API:Search) | Knowledge search | Snippets with article attribution; CC BY-SA. |
| [Open Trivia DB](https://opentdb.com/api_config.php) | Topic quizzes | CC BY-SA 4.0; rate limits surfaced; questions not cached. |
| [Open Food Facts](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/) | Barcode nutrition and ingredients | ODbL attribution; incomplete labels are possible; check packaging for allergens. |
| [NASA EONET](https://eonet.gsfc.nasa.gov/) | Recent open natural events | Latest 24 events in a 30-day window; curated feed, not an alert service. |
| [World Bank](https://datahelpdesk.worldbank.org/knowledgebase/articles/889392) | Four annual indicators, ten countries | Missing years shown as gaps; exact values in a table; current-dollar GDP is not inflation-adjusted. |

Provider availability is outside the app’s control. A free listing in the upstream directory does not guarantee current availability or unrestricted use. The app uses timeouts, Vercel CDN caching and bounded browser caches. It displays fallback data as saved data when refreshes fail; it does not fabricate live data.

The function accepts only a fixed set of read-only data sources. It validates coordinates, currency codes, search lengths, recipe IDs and year ranges. It does not forward arbitrary URLs, credentials, cookies or request headers, and rejects upstream redirects. It is a personal app, not a large-scale public API gateway; high-traffic commercial deployment needs provider agreements and durable rate limiting.

## Privacy and storage

Tasks, saved items, the selected city, timer state and API caches stay in browser localStorage. They do **not** sync across devices; clearing site storage clears them. There is no account, database, analytics, tracking cookie, AI integration or shared Atlas backend. Your own server forwards only the parameters required by the selected API. External providers may process those requests and your hosting provider may have access logs. Fonts and images load directly from their respective providers.

Never commit private credentials, browser backups, server logs, deployment settings or personal data. For a public-facing instance, follow provider usage rules and configure authentication and/or rate limiting on your own hosting platform. Each installation uses its own hosting resources; this project offers no hosted proxy.

## Validation

`npm run build` checks the JavaScript entry points; `npm test` exercises upstream allowlisting, parameter encoding, input validation, mocked upstream responses, backup validation and the local server. Live provider availability is not guaranteed.

## License and credits

Atlas application source code is released under the [MIT License](LICENSE). The [third-party notices](THIRD_PARTY_NOTICES.md) credit the upstream public API directory. The application license does not override the terms or licenses of third-party API data, images, fonts or content. See the provider links above and the in-app **Sources & privacy** dialog.
