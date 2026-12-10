import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = process.cwd();
const approved = {
  'src/black-glass.css': 'a35fd5156b3e0a8dcc9eb46d8adac1e37fef8476',
  'src/home.css': 'd4b5cac2e122a9b3beed9784f5c1823c6369e9ff',
  'src/private-access.css': '11d02619b4505939dab2b5c9a648c7863684fb2d'
};
const requiredAssets = {
  'assets/poker-coral/felt.webp': '992e666ef5985ed332ef97dc86906e6261d696fd',
  'assets/poker-coral/lobby-wall-small.webp': '73e784c82e07096ed171b5cf5f6e0548b162808c',
  'assets/poker-coral/lobby-wall.webp': 'ba664d024b3ddf7bb54557e77af4bdf9837a4a63',
  'assets/poker-coral/rail.webp': 'cd52e814f45e20d185c1a4ba8bf44bbf8ff00374',
  'assets/poker-coral/social.webp': '626c62d05682c180360e497c50a6030be50da403',
  'assets/poker-coral/table-room.webp': '39d3adc35e0dee8ff04832dfe81e0cd2b716bdfe',
  'assets/poker-appearance/baddie.webp': '668f158802213461fe94264ac5e490930ac5d878',
  'assets/poker-appearance/default.webp': 'f850eb25f6e57d930b950b929c0c1f9d7aaaf332',
  'assets/poker-appearance/junkie.webp': 'd04a3928416195e373c6ecf41044f45970b6690e',
  'assets/poker-appearance/neon.webp': '10afb904475e31a196679876723c6a0a39c454a7',
  'assets/poker-appearance/royalty.webp': '85cbf5209e8627bb93a4d1f5f910be2d96bb8755',
  'assets/poker-appearance/satanic.webp': 'f54cc6ea0681d24d02867ba8a11470c767662078',
  'assets/poker-appearance/social.webp': 'eec9886de76c4f85d5e166e86c563831d53053f9',
  'assets/black-glass/cards/obsidian.svg': 'b6c47ef9950451485d64429ddbb378e7e8531053',
  'assets/black-glass/environments/club-room.webp': '2c3fcde381caab280d6872b23f1f3695f1a153c1',
  'assets/black-glass/tables/gunmetal-landscape.webp': '19f77c16f87f636d4d6603513254b5e01bef0d7b',
  'assets/black-glass/tables/gunmetal-portrait.webp': '3afaa477f28eb8f626c904d85ada4caa6dc1c458',
  'assets/remaster/entry-gate/CRASHOUT_APPROVED_ENTRY_GATE_REFERENCE.PNG': 'f1ab9556f9afa424f43f00547283496703383cb3',
  'assets/remaster/entry-gate/CRASHOUT_DESKTOP_BG.PNG': '2c81b8717e4dc4fbf878392d7266583a296a8053',
  'assets/remaster/entry-gate/CRASHOUT_INFO_BAR_2.PNG': 'df82eb64b282d04b6413ed16257dce0952b8f2b2',
  'assets/remaster/entry-gate/CRASHOUT_INPUT_FIELD.PNG': '48468b532e6bb111467d4c99d19cc19f4630e644',
  'assets/remaster/entry-gate/CRASHOUT_LANDSCAPE_BG.PNG': 'ebab402f2b080bf4b5dc19f144b3f38b8f49f76c',
  'assets/remaster/entry-gate/CRASHOUT_LOGO.PNG': 'd0b3ddb8c33f0a544c21ae5aec0af05b5d18b0fe',
  'assets/remaster/entry-gate/CRASHOUT_MASTER_FULL_SCREEN_PANEL.PNG': 'b487bfa486ac712e13a31449127014352408fe85',
  'assets/remaster/entry-gate/CRASHOUT_MOBILE_BG.PNG': '1272fc256f8613473cea5c98f541c4ed622969f5',
  'assets/remaster/entry-gate/CRASHOUT_PRIMARY_ACTION.PNG': 'a6d64912acb261b0678576acf8f1dd21b7820801',
  'assets/remaster/entry-gate/UTILITY_INFO_BADGE.PNG': '1718cf294ba86af124d0e578ed81b65a09abc144',
  'assets/remaster/homescreen/CRASHOUT_CREATE_GAME_PANEL.PNG': '5b64bf92400e5474a7913daf63014aeef879897d',
  'assets/remaster/homescreen/CRASHOUT_DESKTOP_BG.PNG': '2c81b8717e4dc4fbf878392d7266583a296a8053',
  'assets/remaster/homescreen/CRASHOUT_INPUT_FIELD.PNG': '48468b532e6bb111467d4c99d19cc19f4630e644',
  'assets/remaster/homescreen/CRASHOUT_JOIN_GAME_PANEL.PNG': '85906c7d174a44ad32bac203c217c5a9f392daab',
  'assets/remaster/homescreen/CRASHOUT_LANDSCAPE_BG.PNG': 'ebab402f2b080bf4b5dc19f144b3f38b8f49f76c',
  'assets/remaster/homescreen/CRASHOUT_MOBILE_BG.PNG': '1272fc256f8613473cea5c98f541c4ed622969f5',
  'assets/remaster/homescreen/CRASHOUT_PLAYER_IDENTITY.PNG': 'ba79c4d6cbac653ec0832b66abafc6789af1da23'
};

function gitBlobSha(bytes) {
  return createHash('sha1')
    .update(Buffer.from(`blob ${bytes.byteLength}\0`))
    .update(bytes)
    .digest('hex');
}

const cssRecords = {};
for (const [path, expectedSha] of Object.entries(approved)) {
  const bytes = await readFile(join(root, path));
  const actualSha = gitBlobSha(bytes);
  if (actualSha !== expectedSha) {
    throw new Error(`Release rejected: ${path} differs from the version 300 approved visual baseline (expected ${expectedSha}, got ${actualSha}).`);
  }
  cssRecords[path] = { gitBlobSha: actualSha };
}

const homeCss = await readFile(join(root, 'src/home.css'), 'utf8');
const requiredCssMarkers = [
  '/assets/remaster/homescreen/CRASHOUT_DESKTOP_BG.PNG',
  '/assets/remaster/homescreen/CRASHOUT_CREATE_GAME_PANEL.PNG',
  '/assets/remaster/homescreen/CRASHOUT_JOIN_GAME_PANEL.PNG',
  '/assets/remaster/homescreen/CRASHOUT_PLAYER_IDENTITY.PNG'
];
for (const marker of requiredCssMarkers) {
  if (!homeCss.includes(marker)) throw new Error(`Release rejected: approved Home asset is not wired into CSS: ${marker}`);
}
if (homeCss.includes('/remaster/afterhours_')) {
  throw new Error('Release rejected: unapproved After Hours replacement artwork is still wired into the Home presentation.');
}

const assetRecords = [];
for (const [relativePath, expectedSha] of Object.entries(requiredAssets)) {
  const sourcePath = join(root, 'public', relativePath);
  const distPath = join(root, 'dist', relativePath);
  const sourceBytes = await readFile(sourcePath);
  const distBytes = await readFile(distPath).catch(() => {
    throw new Error(`Release rejected: approved asset missing from production build: /${relativePath}`);
  });
  const sourceSha = gitBlobSha(sourceBytes);
  const distSha = gitBlobSha(distBytes);
  if (sourceSha !== expectedSha || distSha !== expectedSha) {
    throw new Error(`Release rejected: approved asset hash mismatch for /${relativePath}.`);
  }
  assetRecords.push({
    path: `/${relativePath}`,
    bytes: distBytes.byteLength,
    gitBlobSha: distSha,
    sha256: createHash('sha256').update(distBytes).digest('hex')
  });
}

const html = await readFile(join(root, 'dist/index.html'), 'utf8');
if (!html.includes('assets/index-') || !html.includes('.js') || !html.includes('.css')) {
  throw new Error('Release rejected: Vite production HTML is missing fingerprinted JS/CSS entrypoints.');
}

const manifest = {
  application: 'Crashout Poker',
  presentation: 'Black Glass with version 300 source assets',
  sourceRef: process.env.BLACKGLASS_SOURCE_REF || 'unknown',
  sourceSha: process.env.BLACKGLASS_SOURCE_SHA || 'unknown',
  workflowRunId: process.env.GITHUB_RUN_ID || 'local',
  approvedVisualCss: cssRecords,
  assets: assetRecords
};
await writeFile(join(root, 'dist/BLACKGLASS_BUILD.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`Verified Black Glass and version 300 assets: ${assetRecords.length} exact approved image assets; source ${manifest.sourceSha}`);
