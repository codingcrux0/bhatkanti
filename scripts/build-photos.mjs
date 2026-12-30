// Needs macOS `sips`. Downloads one freely licensed Wikimedia Commons photo per sight and records who to credit.
// The files are picked by hand in data/photo-files.json, so each one really shows its place.
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const UA = "bhatkanti-college-project/1.0 (adityarai.codes@gmail.com)";
const FREE = /^(CC0|CC BY( SA|-SA)? [\d.]+|CC BY [\d.]+|CC BY-SA [\d.]+|Public domain)/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const plain = (html) => html.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

async function get(url) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": UA } });
    if (res.ok) return res;
    if (attempt === 5) throw new Error(`${res.status} ${url}`);
    await sleep(5000 * attempt);
  }
}

const files = JSON.parse(await readFile("data/photo-files.json", "utf8"));
const credits = {};
await mkdir("public/photos", { recursive: true });
for (const [id, file] of Object.entries(files)) {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query", format: "json", formatversion: "2", titles: `File:${file}`,
    prop: "imageinfo", iiprop: "url|extmetadata", iiurlwidth: "500",
  });
  const info = (await (await get(url)).json()).query.pages[0].imageinfo?.[0];
  const meta = info?.extmetadata;
  const licence = meta?.LicenseShortName?.value ?? "";
  if (!info || !FREE.test(licence)) {
    console.log(`skipped ${id}: ${licence || "not on Commons"}`);
    continue;
  }
  await writeFile(`public/photos/${id}.jpg`, Buffer.from(await (await get(info.thumburl)).arrayBuffer()));
  // Filled and centre-cropped to 480x220, twice the size the details box shows.
  const path = `public/photos/${id}.jpg`;
  const wide = info.thumbwidth / info.thumbheight > 480 / 220;
  execFileSync("sips", [wide ? "--resampleHeight" : "--resampleWidth", wide ? "220" : "480", path], { stdio: "ignore" });
  execFileSync("sips", ["-c", "220", "480", "-s", "format", "jpeg", "-s", "formatOptions", "65", path], { stdio: "ignore" });
  credits[id] = { by: plain(meta.Artist?.value ?? "Unknown author").slice(0, 60), licence, source: info.descriptionurl };
  console.log(id, licence, credits[id].by);
  await sleep(1500);
}
await writeFile("data/photos.json", JSON.stringify(credits, null, 1) + "\n");
