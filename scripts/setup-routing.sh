#!/usr/bin/env bash
# Builds the local road-routing data for Pune and PCMC. Run once; needs Docker.
# Road data: OpenStreetMap contributors (ODbL), Maharashtra extract from download.openstreetmap.fr.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p routing
IMAGE=ghcr.io/project-osrm/osrm-backend:v6.0.0
BBOX=73.55,18.30,74.05,18.85

if [ ! -f routing/pune.osm.pbf ]; then
  # -C - resumes a broken download when the script is run again.
  curl -fL -C - --retry 5 --retry-all-errors -o routing/maharashtra.part \
    https://download.openstreetmap.fr/extracts/asia/india/maharashtra.osm.pbf
  mv routing/maharashtra.part routing/maharashtra.osm.pbf
  docker run --rm -v "$PWD/routing:/data" debian:bookworm-slim sh -c \
    "apt-get update -qq && apt-get install -qq -y osmium-tool >/dev/null && osmium extract -b $BBOX /data/maharashtra.osm.pbf -o /data/pune.osm.pbf --overwrite"
  rm routing/maharashtra.osm.pbf
fi

for step in "osrm-extract -p /opt/car.lua /data/pune.osm.pbf" "osrm-partition /data/pune.osrm" "osrm-customize /data/pune.osrm"; do
  docker run --rm -v "$PWD/routing:/data" "$IMAGE" $step
done
docker compose up -d
echo "Router is running on http://127.0.0.1:5050"
