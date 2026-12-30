# Bhatkanti

Day plans for Pune and PCMC. Pick the places you want to see and get the best order, with opening hours,
traffic, food breaks and a map.

![A planned day](docs/screenshots/plan.png)

## What it does
- Searches every named place in Pune and PCMC (about 26,000 from OpenStreetMap), with suggestions as you type
- Finds the nearest restaurants, petrol pumps, ATMs, hospitals and more
- Starts from your live location, or from a place you choose
- Travels by car, two-wheeler, auto, or metro and PMPML bus, with walking to and from the stops
- Draws the metro lines and stations on the map (shown for metro and bus days, or with one button)
- Colours each leg of the route by traffic: clear, slow or heavy. It is an estimate unless a live traffic key is set
- Rest the pointer on a place for its closing time. Main sights also show the usual busiest hours and a popularity
  rating (both our estimates), and 27 of them a photo
- Drag the chosen places into your order of preference, or visit them in exactly that order
- Leave now with one tap
- Orders up to 10 places, looking ahead at closing times and rush hour
- Adds breakfast, lunch, snack or dinner stops near your route, vegetarian if you like
- Finds colleges by short names such as VIT, and lets you drag the side panel wider
- Re-plans the remaining stops from your current location
- Guides you to each stop on its own map: your live position, spoken turns, a new route if you stray,
  and a switch between road and metro and bus
- Warns about known traffic bottlenecks and likely rain, and suggests a better start time
- Suggests places from what you have planned before, for locals or visitors
- Saves plans on your device and shares them by link (your live location is left out of the link)

## Run it
You need Node 24 and Docker.

```bash
npm install
./scripts/setup-routing.sh   # once: downloads Maharashtra roads, keeps Pune and starts the router
npm run dev                  # http://localhost:3000
```

Without the router the app still works, using rough straight-line distances and saying so on screen.

Live guidance needs your location, which browsers share only on `localhost` or over HTTPS.

### Live traffic (optional)
Copy `.env.example` to `.env.local` and add a free key from [TomTom](https://developer.tomtom.com).
Without a key, times are estimates and the app labels them that way.

## Check it
```bash
npm run check   # types, lint, unit tests, build
npm run e2e     # browser tests in Chrome, phone and desktop
npm run bench   # compare the optimiser with simpler methods (needs the local router)
npm run bench:official   # published benchmarks; tests/official.test.ts says which files to download
```

## Data and credits
- Places, food, stays and roads: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors (ODbL)
- Metro lines and stations: OpenStreetMap
- PMPML bus stops, routes and timetables: [croyla/pmpml-gtfs](https://github.com/croyla/pmpml-gtfs) (MIT-0), a
  community feed that is not published by PMPML
- Photos: [Wikimedia Commons](https://commons.wikimedia.org), cropped to fit. Each photo's author, licence and source
  page are listed in [data/photos.json](data/photos.json) and the first two are shown on the photo
- Map tiles: [OpenFreeMap](https://openfreemap.org)
- Weather: [Open-Meteo](https://open-meteo.com) (free for non-commercial use)
- Opening hours are typical values and are **not verified**
- Bus and metro times are timetables, not live positions. Metro hours and frequency are approximate.
  The Pink Line is not included yet

Refresh the data with `npm run data`, and the photos with `node scripts/build-photos.mjs` (macOS). How it works is in [docs/DESIGN.md](docs/DESIGN.md).
