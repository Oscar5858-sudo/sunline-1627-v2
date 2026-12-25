import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { feature } from 'topojson-client';

const W = 2048;
const H = 1024;
const OUT_MAP = 'assets/political-earth.webp';
const OUT_ROUGH = 'assets/earth-roughness.webp';
const OUT_CLOUDS = 'assets/earth-clouds-wisp.webp';

// Refined diplomatic / editorial atlas palette (harmonious, dignified, formal — zero toy neon)
const COUNTRY_COLORS = {
  'Russia': '#3c6e5b',
  'China': '#9a433e',
  'Kazakhstan': '#b89448',
  'Mongolia': '#3a5d8a',
  'India': '#bd7839',
  'Iran': '#365884',
  'Iraq': '#3f7662',
  'Turkey': '#2c4c76',
  'Saudi Arabia': '#a96c40',
  'Yemen': '#6d8349',
  'Oman': '#b38547',
  'Pakistan': '#754c78',
  'Afghanistan': '#45765c',
  'Turkmenistan': '#925d3d',
  'Uzbekistan': '#38746d',
  'Myanmar': '#874868',
  'Thailand': '#618248',
  'Vietnam': '#a3553e',
  'Laos': '#819152',
  'Cambodia': '#447964',
  'Malaysia': '#ac713f',
  'Indonesia': '#8d4c68',
  'Philippines': '#5f8048',
  'Australia': '#a86b3e',
  'New Zealand': '#3f7c6c',
  'Japan': '#9e5362',
  'South Korea': '#b28f43',
  'North Korea': '#4c754d',
  'Papua New Guinea': '#8b4a64',
  'United States of America': '#9a4c42',
  'Canada': '#b79246',
  'Mexico': '#3f7958',
  'Brazil': '#437c54',
  'Argentina': '#3c648f',
  'Colombia': '#b39543',
  'Peru': '#a6643c',
  'Chile': '#8a4c6a',
  'Venezuela': '#3b6a88',
  'Bolivia': '#6a4c82',
  'Paraguay': '#945163',
  'Uruguay': '#60844c',
  'Ecuador': '#357774',
  'Greenland': '#6a89a2',
  'Antarctica': '#8da5bc',
  'Egypt': '#b08242',
  'Libya': '#664a7c',
  'Algeria': '#487651',
  'Morocco': '#985046',
  'Tunisia': '#b48d44',
  'Mauritania': '#9f7041',
  'Mali': '#aa8d46',
  'Niger': '#9d5e3d',
  'Chad': '#41735a',
  'Sudan': '#38688c',
  'S. Sudan': '#8a4f66',
  'Ethiopia': '#99543c',
  'Somalia': '#77894c',
  'Kenya': '#437958',
  'Tanzania': '#396792',
  'Dem. Rep. Congo': '#3f5f8c',
  'Congo': '#8c4c63',
  'Gabon': '#467a5c',
  'Cameroon': '#a66b3c',
  'Nigeria': '#447952',
  'Angola': '#714a80',
  'Namibia': '#ae8340',
  'Botswana': '#3d7978',
  'South Africa': '#9c543e',
  'Madagascar': '#b08944',
  'Mozambique': '#42775b',
  'Zambia': '#8c4c60',
  'Zimbabwe': '#68854c',
  'France': '#3c618f',
  'Germany': '#b18f44',
  'Spain': '#a65e3e',
  'Portugal': '#447c5b',
  'Italy': '#457a54',
  'United Kingdom': '#8f4c5e',
  'Ireland': '#49825c',
  'Poland': '#8d4c66',
  'Ukraine': '#3e6f98',
  'Belarus': '#477a58',
  'Sweden': '#b39445',
  'Norway': '#975046',
  'Finland': '#3c778c',
  'Romania': '#6e4c84',
  'Greece': '#3c6c94',
  'Syria': '#3b766c',
  'Jordan': '#a2603d',
  'Israel': '#456a96',
  'Nepal': '#714a82',
  'Bhutan': '#b49246',
  'Bangladesh': '#457b59',
  'Sri Lanka': '#668449',
  'Taiwan': '#b09142',
  'Cuba': '#8d4c66',
  'Iceland': '#5c84a2'
};

const FALLBACK_PALETTE = [
  '#467858', '#ae8644', '#3b648c', '#985046', '#6b4c80',
  '#8c4e68', '#3c7872', '#a56b3e', '#65824a', '#42618c',
  '#9c5c40', '#aa8e46'
];

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function getCountryColor(name) {
  if (COUNTRY_COLORS[name]) return COUNTRY_COLORS[name];
  return FALLBACK_PALETTE[hashStr(name || 'x') % FALLBACK_PALETTE.length];
}

function lonToX(lon) {
  return ((lon + 180) / 360) * W;
}

function latToY(lat) {
  return ((90 - lat) / 180) * H;
}

function splitAntimeridian(ring) {
  const segments = [];
  let cur = [];
  for (let i = 0; i < ring.length; i++) {
    const pt = ring[i];
    if (cur.length > 0) {
      const prev = cur[cur.length - 1];
      if (Math.abs(pt[0] - prev[0]) > 180) {
        if (cur.length >= 3) segments.push(cur);
        cur = [pt];
        continue;
      }
    }
    cur.push(pt);
  }
  if (cur.length >= 3) segments.push(cur);
  return segments;
}

function ringToPath(ring) {
  return ring
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${lonToX(pt[0]).toFixed(1)},${latToY(pt[1]).toFixed(1)}`)
    .join(' ') + 'Z';
}

const topo = JSON.parse(fs.readFileSync('node_modules/world-atlas/countries-110m.json', 'utf8'));
const countries = feature(topo, topo.objects.countries).features;

fs.mkdirSync('assets', { recursive: true });

// 1) Deep royal midnight-sapphire ocean with subtle polar cooling + fine graticule
console.log('1/5 Rendering deep midnight-sapphire ocean base with cartographic graticule...');
execFileSync('convert', [
  '-size', `${W}x${Math.round(H * 0.5)}`,
  'gradient:#041226-#0a2f5c',
  '(', '+clone', '-flip', ')',
  '-append',
  '-resize', `${W}x${H}!`,
  '/tmp/sunline_ocean.png'
]);

// Subtle latitude/longitude graticule (every 15° plus highlighted equator)
const gratArgs = ['/tmp/sunline_ocean.png', '-fill', 'none'];
const gratLines = [];
for (let lon = -180; lon <= 180; lon += 15) {
  const x = lonToX(lon).toFixed(1);
  gratLines.push(`line ${x},0 ${x},${H}`);
}
for (let lat = -75; lat <= 75; lat += 15) {
  const y = latToY(lat).toFixed(1);
  gratLines.push(`line 0,${y} ${W},${y}`);
}
gratArgs.push('-stroke', 'rgba(155, 200, 245, 0.09)', '-strokewidth', '1', '-draw', gratLines.join(' '));
// Subtle equator and tropics
const eqY = latToY(0).toFixed(1);
const tropN = latToY(23.44).toFixed(1);
const tropS = latToY(-23.44).toFixed(1);
gratArgs.push(
  '-stroke', 'rgba(245, 196, 108, 0.16)', '-strokewidth', '1.2',
  '-draw', `line 0,${eqY} ${W},${eqY}`,
  '-stroke', 'rgba(245, 196, 108, 0.08)', '-strokewidth', '1',
  '-draw', `line 0,${tropN} ${W},${tropN} line 0,${tropS} ${W},${tropS}`,
  '/tmp/sunline_ocean.png'
);
execFileSync('convert', gratArgs, { maxBuffer: 16 * 1024 * 1024 });

// 2) Draw all 177 real countries with refined ivory hairline borders
console.log('2/5 Drawing 177 countries in refined diplomatic atlas palette...');
execFileSync('convert', ['-size', `${W}x${H}`, 'xc:none', '/tmp/sunline_land_raw.png']);

const drawQueue = [];
for (const feat of countries) {
  const name = feat.properties?.name || feat.id || 'Country';
  const fill = getCountryColor(name);
  const geom = feat.geometry;
  if (!geom) continue;
  const polys = geom.type === 'Polygon' ? [geom.coordinates] : (geom.type === 'MultiPolygon' ? geom.coordinates : []);
  const paths = [];
  for (const poly of polys) {
    const outer = poly[0];
    if (!outer) continue;
    for (const seg of splitAntimeridian(outer)) {
      paths.push(`path '${ringToPath(seg)}'`);
    }
  }
  if (paths.length) {
    drawQueue.push({ fill, draw: paths.join(' ') });
  }
}

const BATCH = 18;
for (let i = 0; i < drawQueue.length; i += BATCH) {
  const slice = drawQueue.slice(i, i + BATCH);
  const args = ['/tmp/sunline_land_raw.png', '-stroke', 'rgba(232,238,244,0.58)', '-strokewidth', '1.15'];
  for (const item of slice) {
    args.push('-fill', item.fill, '-draw', item.draw);
  }
  args.push('/tmp/sunline_land_raw.png');
  execFileSync('convert', args, { maxBuffer: 16 * 1024 * 1024 });
}

// Clean silky satin landmasses (zero RGB speckle) — deep sapphire ocean stays pure and dark
execFileSync('convert', [
  '/tmp/sunline_land_raw.png',
  '-alpha', 'extract',
  '/tmp/sunline_alpha.png'
]);
fs.copyFileSync('/tmp/sunline_land_raw.png', '/tmp/sunline_land.png');

// 3) Generate PBR roughness/bump mask: ocean glossy (dark ~0.34), land satin matte (bright ~0.88)
console.log('3/5 Generating ocean/land roughness & relief mask...');
execFileSync('convert', [
  '/tmp/sunline_alpha.png',
  '-resize', '768x384',
  '-level', '0%,100%',
  '-evaluate', 'multiply', '0.54',
  '-evaluate', 'add', '34%',
  '-colorspace', 'Gray',
  '-define', 'webp:lossless=false',
  '-quality', '72',
  OUT_ROUGH
]);

// 4) Delicate silky high-altitude translucent cloud bands (seamless wrap-safe noise)
console.log('4/5 Generating delicate drifting cirrus cloud layer...');
execFileSync('convert', [
  '-size', '256x128',
  'xc:#808080',
  '+noise', 'Gaussian',
  '-colorspace', 'Gray',
  '-resize', '1024x512!',
  '-motion-blur', '0x26+10',
  '-blur', '0x3',
  '-normalize',
  '-level', '44%,86%',
  '-alpha', 'Copy',
  '-fill', '#eef6ff', '-colorize', '100',
  '-channel', 'A', '-evaluate', 'multiply', '0.58', '+channel',
  '-define', 'webp:lossless=false', '-quality', '68',
  OUT_CLOUDS
]);

// 5) Draw refined editorial labels (crisp, dignified, restrained shadow)
console.log('5/5 Rendering refined cartographic labels and exporting WebP...');
const LABELS = [
  { text: 'RUSSIA', lon: 92, lat: 62, size: 28, color: 'rgba(244,247,250,0.9)' },
  { text: 'CHINA', lon: 103, lat: 36, size: 28, color: 'rgba(244,247,250,0.92)' },
  { text: 'KAZAKHSTAN', lon: 68, lat: 48, size: 15, color: 'rgba(244,247,250,0.88)' },
  { text: 'MONGOLIA', lon: 103, lat: 47, size: 14, color: 'rgba(244,247,250,0.88)' },
  { text: 'INDIA', lon: 79, lat: 21, size: 22, color: 'rgba(244,247,250,0.92)' },
  { text: 'IRAN', lon: 54, lat: 32, size: 19, color: 'rgba(244,247,250,0.92)' },
  { text: 'IRAQ', lon: 43, lat: 33, size: 12, color: 'rgba(244,247,250,0.85)' },
  { text: 'TURKEY', lon: 35, lat: 39, size: 14, color: 'rgba(244,247,250,0.88)' },
  { text: 'SAUDI ARABIA', lon: 45, lat: 24, size: 12, color: 'rgba(244,247,250,0.85)' },
  { text: 'PAKISTAN', lon: 68, lat: 29, size: 11, color: 'rgba(244,247,250,0.85)' },
  { text: 'INDONESIA', lon: 118, lat: -3, size: 15, color: 'rgba(244,247,250,0.88)' },
  { text: 'JAPAN', lon: 139, lat: 36, size: 12, color: 'rgba(244,247,250,0.88)' },
  { text: 'AUSTRALIA', lon: 134, lat: -25, size: 22, color: 'rgba(244,247,250,0.92)' },
  { text: 'AFRICA', lon: 20, lat: 8, size: 28, color: 'rgba(244,247,250,0.9)' },
  { text: 'ALGERIA', lon: 3, lat: 28, size: 13, color: 'rgba(244,247,250,0.84)' },
  { text: 'EGYPT', lon: 30, lat: 27, size: 12, color: 'rgba(244,247,250,0.86)' },
  { text: 'SOUTH AFRICA', lon: 24, lat: -29, size: 12, color: 'rgba(244,247,250,0.86)' },
  { text: 'EUROPE', lon: 15, lat: 51, size: 20, color: 'rgba(244,247,250,0.9)' },
  { text: 'FRANCE', lon: 2, lat: 46, size: 11, color: 'rgba(244,247,250,0.84)' },
  { text: 'CANADA', lon: -102, lat: 58, size: 24, color: 'rgba(244,247,250,0.9)' },
  { text: 'UNITED STATES', lon: -99, lat: 39, size: 24, color: 'rgba(244,247,250,0.92)' },
  { text: 'MEXICO', lon: -102, lat: 23, size: 15, color: 'rgba(244,247,250,0.86)' },
  { text: 'BRAZIL', lon: -52, lat: -10, size: 25, color: 'rgba(244,247,250,0.92)' },
  { text: 'ARGENTINA', lon: -65, lat: -35, size: 15, color: 'rgba(244,247,250,0.88)' },
  { text: 'INDIAN OCEAN', lon: 76, lat: -14, size: 16, color: 'rgba(176,214,248,0.58)' },
  { text: 'PACIFIC OCEAN', lon: 164, lat: 8, size: 16, color: 'rgba(176,214,248,0.58)' },
  { text: 'PACIFIC OCEAN', lon: -142, lat: 10, size: 16, color: 'rgba(176,214,248,0.58)' },
  { text: 'ATLANTIC OCEAN', lon: -36, lat: 22, size: 16, color: 'rgba(176,214,248,0.58)' }
];

const compArgs = [
  '/tmp/sunline_ocean.png',
  '/tmp/sunline_land.png', '-compose', 'Over', '-composite',
  '-font', 'DejaVu-Sans-Bold'
];

for (const lb of LABELS) {
  const x = Math.round(lonToX(lb.lon));
  const y = Math.round(latToY(lb.lat));
  const isOcean = lb.text.includes('OCEAN');
  const cosLat = Math.max(0.45, Math.cos((lb.lat * Math.PI) / 180));
  const xScale = Math.min(1.0, Math.max(0.64, cosLat + 0.08)).toFixed(2);
  const strokeW = Math.max(2, Math.round(lb.size * 0.1));
  const cmd = isOcean
    ? [
        `translate ${x},${y}`,
        `scale ${xScale},1.0`,
        `font-size ${lb.size}`,
        `text-align center`,
        `stroke none`,
        `fill 'rgba(170,210,248,0.52)'`,
        `text 0,${Math.round(lb.size * 0.35)} '${lb.text}'`
      ].join(' ')
    : [
        `translate ${x},${y}`,
        `scale ${xScale},1.0`,
        `font-size ${lb.size}`,
        `text-align center`,
        `stroke 'rgba(6,16,32,0.68)'`,
        `stroke-width ${strokeW}`,
        `fill 'rgba(6,16,32,0.68)'`,
        `text 0,${Math.round(lb.size * 0.35)} '${lb.text}'`,
        `stroke none`,
        `fill '${lb.color}'`,
        `text 0,${Math.round(lb.size * 0.35)} '${lb.text}'`
      ].join(' ');
  compArgs.push('-draw', cmd);
}

compArgs.push(
  '-resize', '1536x768',
  '-define', 'webp:lossless=false',
  '-define', 'webp:method=6',
  '-quality', '84',
  OUT_MAP
);
execFileSync('convert', compArgs, { maxBuffer: 16 * 1024 * 1024 });

for (const tmp of [
  '/tmp/sunline_ocean.png', '/tmp/sunline_land_raw.png', '/tmp/sunline_shelf.png',
  '/tmp/sunline_relief.png', '/tmp/sunline_alpha.png', '/tmp/sunline_land.png'
]) {
  try { fs.unlinkSync(tmp); } catch {}
}

console.log('Done:',
  OUT_MAP, fs.statSync(OUT_MAP).size, 'bytes;',
  OUT_ROUGH, fs.statSync(OUT_ROUGH).size, 'bytes;',
  OUT_CLOUDS, fs.statSync(OUT_CLOUDS).size, 'bytes'
);
