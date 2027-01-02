import { readFile } from 'node:fs/promises';
import { parseManifest, STATION_NAME, stationManifestUrl } from '../packages/crashout-station/index.js';

const [path, url = stationManifestUrl] = process.argv.slice(2);
try {
  const response = path ? null : await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (response && !response.ok) throw Error(`Catalog returned HTTP ${response.status}.`);
  const catalog = parseManifest(path ? JSON.parse(await readFile(path, 'utf8')) : await response.json(), response?.url || url);
  const playable = new Set(catalog.playlists.flatMap(playlist => playlist.tracks.map(track => track.id)));
  console.log(`${STATION_NAME} catalog valid. ${playable.size} playable tracks across ${catalog.playlists.length} playlists.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
