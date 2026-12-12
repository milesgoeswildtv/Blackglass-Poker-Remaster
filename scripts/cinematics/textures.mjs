import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const output = process.argv[2];
if (!output) throw Error('Pass an output directory for Blender textures.');
await mkdir(output, { recursive: true });
const faces = { As:'♠', Ks:'♠', Kd:'♦', '8h':'♥', '4c':'♣', '7d':'♦', '2s':'♠', Qh:'♥', Tc:'♣', '2d':'♦' };
const plates = await readFile(new URL('../../src/PlayingCard.jsx',import.meta.url),'utf8');
const ranks = Object.fromEntries([...plates.slice(0,plates.indexOf('const suitPaths')).matchAll(/\s([A-Z0-9]): '(M[^']+)'/g)].map(([,key,value])=>[key,value]));
const suits = Object.fromEntries([...plates.slice(plates.indexOf('const suitPaths')).matchAll(/'([♠♥♦♣])': '(M[^']+)'/g)].map(([,key,value])=>[key,value]));

async function png(name, markup, width, height) {
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width*4}" height="${height*4}">${markup}</svg>`))
    .png().toFile(path.join(output,name+'.png'));
}
await Promise.all(Object.entries(faces).map(([name,suit])=>{
  const rank=name[0], ink='♥♦'.includes(suit)?'#971f3a':'#16242a';
  const paths=rank==='T'?`<path d="${ranks[1]}" transform="translate(-10 0)"/><path d="${ranks[0]}" transform="translate(10 0)"/>`:`<path d="${ranks[rank]}"/>`;
  return png(name,`<rect width="100" height="140" fill="#f8eddb"/><g transform="translate(26 8) scale(2)" fill="none" stroke="${ink}" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round">${paths}</g><path d="${suits[suit]}" transform="translate(31 80) scale(1.19)" fill="${ink}"/>`,100,140);
}));
await png('back',`<defs><pattern id="grain" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><path d="M0 0v7" stroke="#aaa087" stroke-opacity=".17"/></pattern></defs><rect width="100" height="140" fill="#181b19"/><rect width="100" height="140" fill="url(#grain)"/><rect x="6" y="6" width="88" height="128" rx="5" fill="none" stroke="#a29b8a"/><rect x="13" y="13" width="74" height="114" rx="5" fill="none" stroke="#716d61"/><circle cx="50" cy="70" r="19" fill="none" stroke="#ff8569" stroke-width="4"/><path d="m32 89 36-38" stroke="#ff8569" stroke-width="4"/>`,100,140);
const clay={1:'#adaba0',5:'#743345',25:'#265945',100:'#293333',500:'#554362',1000:'#302a37'};
await Promise.all(Object.entries(clay).map(([value,color])=>png('chip-'+value,`<rect width="100" height="100" fill="${color}"/><circle cx="50" cy="50" r="45" fill="none" stroke="#ded4bd" stroke-width="1"/><circle cx="50" cy="50" r="39" fill="none" stroke="#ded4bd" stroke-width="4" stroke-dasharray="16 14"/><circle cx="50" cy="50" r="25" fill="#15191a" stroke="#a9afb3"/><text x="50" y="56" text-anchor="middle" fill="#f2eee2" font-size="${value.length>3?15:22}" font-weight="700" font-family="DejaVu Sans">${value}</text>`,100,100)));
