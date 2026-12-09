import { readFile } from 'node:fs/promises';
import { parseManifest, STATION_NAME } from '../packages/crashout-station/index.js';

const [path = 'public/station/manifest.json', url = 'http://localhost:4173/station/manifest.json'] = process.argv.slice(2);
try {
  const catalog = parseManifest(JSON.parse(await readFile(path, 'utf8')), url);
  const playable = new Set(catalog.playlists.flatMap(playlist => playlist.tracks.map(track => track.id)));
  console.log(`${STATION_NAME} catalog valid. ${playable.size} playable tracks across ${catalog.playlists.length} playlists.`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
