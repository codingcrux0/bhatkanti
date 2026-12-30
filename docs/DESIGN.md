# Design

## What it is
A day planner for Pune and PCMC, for locals and visitors. A college project that runs on real data.

## Parts
| Part | File | Job |
| --- | --- | --- |
| Optimiser | `src/lib/optimizer.ts` | Finds the best order of stops and meals |
| Planner | `src/lib/planner.ts` | Gathers data, runs the optimiser, builds alerts |
| Traffic | `src/lib/traffic.ts`, `tomtom.ts` | Estimated profile, optional live traffic |
| Routing | `src/lib/routing.ts` | Local OSRM server, straight-line fallback |
| Data | `data/`, `scripts/build-data.mjs` | Curated sights, food and stays from OpenStreetMap |
| Directions | `src/components/Navigator.tsx`, `src/lib/nav.ts`, `/api/route` | Follows the device position, speaks each turn, and asks the router again after two fixes off the line. Road or metro and bus; arrival times use the estimated traffic. Browsers share location only over HTTPS or on `localhost` |
| Public transport | `src/lib/transit.ts`, `data/transit.json`, `scripts/build-transit.mjs` | Earliest-arrival search (RAPTOR) over bus and metro timetables, at most two changes. The optimiser searches in 20-minute slots; the day shown is re-timed to the exact minute. With nothing running, a leg is taken by auto |
| Search | `src/lib/search.ts`, `scripts/build-index.mjs` | Every named place, searched on the server so the browser does not download it. The main colleges, hubs and hospitals are pinned with their short names in `data/pinned.json` |
| Map | `src/components/MapView.tsx` | One line per leg (`legLines`), coloured by how much slower than free flow it is: under 1.35 times clear, under 1.75 slow, else heavy |
| Details box | `src/components/HoverCard.tsx`, `src/lib/busy.ts`, `data/photos.json`, `scripts/build-photos.mjs` | Opens after 0.7 s on a place. Photos are picked by hand in `data/photo-files.json` and only freely licensed ones are kept |
| Interface | `src/components/` | Plan, Explore and Saved screens |

## How the order is chosen
There is no trained model: the order is calculated, so the same input gives the same answer. The rules, strongest
first:

1. Never visit a place while it is shut, or finish after the end time.
2. Fit in as many "must see" places as possible.
3. Then as many of the chosen meals, each inside its meal hours.
4. Then as many optional places.
5. Between equally full days, keep the places higher up the list.
6. Between those, pick the day that ends earliest.

Distance alone decides nothing. Each leg is timed from the minute you would really leave, so a later rush hour
counts when choosing what goes first. Road traffic is read again every 5 minutes of a drive. Rain does not change
the order; it only raises a warning.

Dynamic programming over (stops visited, last stop) keeps the earliest finish for each. With "Visit in this order"
on, a place can never follow one listed below it; meals still go anywhere. It is exact when leaving later never
means arriving earlier, which `tests/decisions.test.ts` checks for road legs. With live traffic on, the three best
estimated orders are re-timed with live leg times and the quickest is kept.

### Measured
`npm run bench`, 500 random days of 6 sights each on real roads, by car, against the app's own traffic estimate:

| Method | Places visited (of 6) | Days with all 6 |
| --- | --- | --- |
| Nearest place next | 4.40 | 16.8% |
| Shortest total distance | 4.38 | 17.8% |
| Best order ignoring traffic | 4.75 | 32.2% |
| This optimiser | 5.13 | 50.6% |

It matched the best of all 720 orders on 500 of 500 days. These figures say the search is correct for the traffic
estimate, not that the estimate matches the real roads.

### Published benchmarks
`npm run bench:official` gives the ordering engine standard problems with published answers. It matched all nine:
TSPLIB95 burma14, ulysses16, gr17 and br17, and the Potvin and Bengio time-window instances rc_202.2, rc_203.4,
rc_205.1, rc_206.1 and rc_207.4 (best known makespan). These are the instances within the 16-place limit. Their
travel times do not change through the day, so they do not test the traffic model.

## Decisions
| Decision | Why |
| --- | --- |
| OpenStreetMap, not Google Places | Google's terms forbid copying its data, and its API is paid |
| Own optimiser, not VROOM | VROOM takes one fixed travel-time matrix, so it cannot plan around traffic by time of day |
| No database or accounts | The data is small and read-only; history stays on the device, so there is no personal data to protect |
| No language model | Search and a short form are clearer than typing a sentence, and cost nothing |
| Local router | No request quota and no cost |
| Opening hours marked unverified | They are typical hours typed by hand, not confirmed with each venue |

## Known limits
- Busiest hours are typical times by kind of place, not measured crowds.
- Traffic colour is for a whole leg, not street by street, so one bottleneck can colour a long leg.
- Estimated traffic uses hand-set multipliers, not measurements.
- Bus and metro are searched in 20-minute slots, so with transit the chosen order can miss the best one by a little.
- Live traffic is tested only with a stubbed response until a real TomTom key is added.
- OpenStreetMap lists fewer businesses than Google Maps, and has no reviews, photos or Street View. Only 27 sights have a photo.
- Search matches the start of words and does not correct typing mistakes.
- Searched places rarely have opening hours, so 06:00 to 23:00 is assumed.
- Bus and metro times are timetables, not live positions, and bus fares are not shown.
- The Pink Line is left out. Metro trains are assumed every 10 minutes, 7 at peak, from 06:00 to 23:00.
- Walking is estimated from straight-line distance and drawn as a straight dotted line.
- The dataset is small and some coordinates point to the road or area rather than the gate.
- The API has no rate limit. Add one before putting it on the public internet with a paid or quota key.
