/** Hourly rain probability for Pune from Open-Meteo (free for non-commercial use). */
export type Rain = number[] | null;

let cache: { date: string; at: number; rain: Rain } | null = null;

export async function rainByHour(date: string): Promise<Rain> {
  if (cache && cache.date === date && Date.now() - cache.at < 30 * 60_000) return cache.rain;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=18.52&longitude=73.85&hourly=precipitation_probability&timezone=Asia%2FKolkata&start_date=${date}&end_date=${date}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const rain: number[] | undefined = (await res.json()).hourly?.precipitation_probability;
    if (!rain || rain.some((v) => v === null)) return null;
    cache = { date, at: Date.now(), rain };
    return rain;
  } catch {
    return null;
  }
}
