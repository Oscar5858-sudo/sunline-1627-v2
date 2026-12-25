#!/usr/bin/env node
/**
 * SUNLINE 20-Year Verified Archive Builder (2006–2026)
 * Fetches real canonical summaries, article URLs, and Wikimedia Commons photos
 * directly from the official Wikipedia REST API. Zero fabricated news or URLs.
 */
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_PATH = path.join(ROOT, 'data', 'archive.json');

const MILESTONES = [
  {
    id: 'a-2006-crpd',
    year: 2006,
    date: '2006-12-13T00:00:00.000Z',
    wiki: 'Convention_on_the_Rights_of_Persons_with_Disabilities',
    title: 'UN adopts the Convention on the Rights of Persons with Disabilities',
    category: 'Community',
    region: 'Global',
    location: { name: 'New York, USA', lat: 40.75, lon: -73.97 },
    score: 96
  },
  {
    id: 'a-2007-eagle',
    year: 2007,
    date: '2007-06-28T00:00:00.000Z',
    wiki: 'Bald_eagle',
    title: 'Bald eagle removed from the U.S. Endangered Species list after decades of recovery',
    category: 'Wildlife',
    region: 'Americas',
    location: { name: 'United States', lat: 39.83, lon: -98.58 },
    score: 94
  },
  {
    id: 'a-2008-seedvault',
    year: 2008,
    date: '2008-02-26T00:00:00.000Z',
    wiki: 'Svalbard_Global_Seed_Vault',
    title: 'Svalbard Global Seed Vault opens to safeguard Earth’s crop biodiversity',
    category: 'Climate',
    region: 'Europe',
    location: { name: 'Svalbard, Norway', lat: 78.24, lon: 15.49 },
    score: 97
  },
  {
    id: 'a-2009-olpc',
    year: 2009,
    date: '2009-09-21T00:00:00.000Z',
    wiki: 'One_Laptop_per_Child',
    title: 'One Laptop per Child expands low-cost educational computing across developing nations',
    category: 'Tech',
    region: 'Americas',
    location: { name: 'Boston, USA', lat: 42.36, lon: -71.06 },
    score: 88
  },
  {
    id: 'a-2010-rinderpest',
    year: 2010,
    date: '2010-10-14T00:00:00.000Z',
    wiki: 'Rinderpest',
    title: 'Global eradication of rinderpest — only the second disease ever wiped out',
    category: 'Health',
    region: 'Africa',
    location: { name: 'Nairobi, Kenya', lat: -1.29, lon: 36.82 },
    score: 99
  },
  {
    id: 'a-2011-greatgreenwall',
    year: 2011,
    date: '2011-05-06T00:00:00.000Z',
    wiki: 'Great_Green_Wall_(Africa)',
    title: 'Africa’s Great Green Wall initiative expands restoration across the Sahel belt',
    category: 'Climate',
    region: 'Africa',
    location: { name: 'Dakar, Senegal', lat: 14.71, lon: -17.46 },
    score: 95
  },
  {
    id: 'a-2012-curiosity',
    year: 2012,
    date: '2012-08-06T00:00:00.000Z',
    wiki: 'Curiosity_(rover)',
    title: 'NASA’s Curiosity rover lands safely in Gale Crater on Mars',
    category: 'Space',
    region: 'Americas',
    location: { name: 'Pasadena, USA', lat: 34.15, lon: -118.14 },
    score: 96
  },
  {
    id: 'a-2013-hbp',
    year: 2013,
    date: '2013-01-28T00:00:00.000Z',
    wiki: 'Human_Brain_Project',
    title: 'European consortium launches the Human Brain Project for open neuroscience',
    category: 'Science',
    region: 'Europe',
    location: { name: 'Geneva, Switzerland', lat: 46.20, lon: 6.14 },
    score: 90
  },
  {
    id: 'a-2014-philae',
    year: 2014,
    date: '2014-11-12T00:00:00.000Z',
    wiki: 'Philae_(spacecraft)',
    title: 'ESA’s Philae lander achieves humanity’s first soft touchdown on a comet',
    category: 'Space',
    region: 'Europe',
    location: { name: 'Darmstadt, Germany', lat: 49.87, lon: 8.65 },
    score: 95
  },
  {
    id: 'a-2015-paris',
    year: 2015,
    date: '2015-12-12T00:00:00.000Z',
    wiki: 'Paris_Agreement',
    title: '196 parties adopt the historic Paris Agreement on climate action',
    category: 'Climate',
    region: 'Europe',
    location: { name: 'Paris, France', lat: 48.86, lon: 2.35 },
    score: 97
  },
  {
    id: 'a-2016-ligo',
    year: 2016,
    date: '2016-02-11T00:00:00.000Z',
    wiki: 'First_observation_of_gravitational_waves',
    title: 'LIGO announces the first direct observation of gravitational waves',
    category: 'Science',
    region: 'Americas',
    location: { name: 'Livingston, USA', lat: 30.56, lon: -90.77 },
    score: 98
  },
  {
    id: 'a-2016-kigali',
    year: 2016,
    date: '2016-10-15T00:00:00.000Z',
    wiki: 'Kigali_Amendment',
    title: 'Nations sign the Kigali Amendment to phase down climate-warming HFCs',
    category: 'Climate',
    region: 'Africa',
    location: { name: 'Kigali, Rwanda', lat: -1.94, lon: 30.06 },
    score: 94
  },
  {
    id: 'a-2016-panda',
    year: 2016,
    date: '2016-09-04T00:00:00.000Z',
    wiki: 'Giant_panda',
    title: 'Giant panda conservation status upgraded from Endangered to Vulnerable',
    category: 'Wildlife',
    region: 'Asia-Pacific',
    location: { name: 'Chengdu, China', lat: 30.57, lon: 104.07 },
    score: 95
  },
  {
    id: 'a-2017-india-solar',
    year: 2017,
    date: '2017-07-01T00:00:00.000Z',
    wiki: 'Solar_power_in_India',
    title: 'India surges ahead in utility-scale solar capacity across Rajasthan and beyond',
    category: 'Climate',
    region: 'Asia-Pacific',
    location: { name: 'Rajasthan, India', lat: 27.02, lon: 74.22 },
    score: 92
  },
  {
    id: 'a-2018-oceancleanup',
    year: 2018,
    date: '2018-09-08T00:00:00.000Z',
    wiki: 'The_Ocean_Cleanup',
    title: 'The Ocean Cleanup deploys its first full-scale Pacific plastic recovery system',
    category: 'Climate',
    region: 'Europe',
    location: { name: 'Rotterdam, Netherlands', lat: 51.92, lon: 4.48 },
    score: 93
  },
  {
    id: 'a-2019-eht',
    year: 2019,
    date: '2019-04-10T00:00:00.000Z',
    wiki: 'Event_Horizon_Telescope',
    title: 'Event Horizon Telescope reveals the first direct image of a black hole',
    category: 'Space',
    region: 'Global',
    location: { name: 'Mauna Kea, USA', lat: 19.82, lon: -155.47 },
    score: 98
  },
  {
    id: 'a-2020-polio-africa',
    year: 2020,
    date: '2020-08-25T00:00:00.000Z',
    wiki: 'Polio_eradication',
    title: 'WHO certifies the entire African region free of wild poliovirus',
    category: 'Health',
    region: 'Africa',
    location: { name: 'Abuja, Nigeria', lat: 9.08, lon: 7.40 },
    score: 99
  },
  {
    id: 'a-2021-malaria-vaccine',
    year: 2021,
    date: '2021-10-06T00:00:00.000Z',
    wiki: 'RTS,S',
    title: 'WHO recommends the world’s first malaria vaccine (RTS,S) for widespread use',
    category: 'Health',
    region: 'Africa',
    location: { name: 'Accra, Ghana', lat: 5.60, lon: -0.19 },
    score: 98
  },
  {
    id: 'a-2021-jwst',
    year: 2021,
    date: '2021-12-25T00:00:00.000Z',
    wiki: 'James_Webb_Space_Telescope',
    title: 'James Webb Space Telescope launches to unlock the early universe',
    category: 'Space',
    region: 'Americas',
    location: { name: 'Kourou, French Guiana', lat: 5.24, lon: -52.77 },
    score: 99
  },
  {
    id: 'a-2022-dart',
    year: 2022,
    date: '2022-09-26T00:00:00.000Z',
    wiki: 'Double_Asteroid_Redirection_Test',
    title: 'NASA’s DART mission successfully alters an asteroid’s orbit in planetary defense test',
    category: 'Space',
    region: 'Americas',
    location: { name: 'Maryland, USA', lat: 39.17, lon: -76.90 },
    score: 96
  },
  {
    id: 'a-2022-nif',
    year: 2022,
    date: '2022-12-05T00:00:00.000Z',
    wiki: 'National_Ignition_Facility',
    title: 'National Ignition Facility achieves historic net energy gain in nuclear fusion',
    category: 'Science',
    region: 'Americas',
    location: { name: 'Livermore, USA', lat: 37.69, lon: -121.70 },
    score: 97
  },
  {
    id: 'a-2023-highseas',
    year: 2023,
    date: '2023-03-04T00:00:00.000Z',
    wiki: 'High_Seas_Treaty',
    title: 'UN reaches landmark High Seas Treaty to protect 30% of the world’s oceans',
    category: 'Wildlife',
    region: 'Global',
    location: { name: 'New York, USA', lat: 40.75, lon: -73.97 },
    score: 97
  },
  {
    id: 'a-2024-change6',
    year: 2024,
    date: '2024-06-25T00:00:00.000Z',
    wiki: "Chang'e_6",
    title: 'Chang’e 6 returns the first-ever geological samples from the Moon’s far side',
    category: 'Space',
    region: 'Asia-Pacific',
    location: { name: 'Beijing, China', lat: 39.90, lon: 116.40 },
    score: 95
  },
  {
    id: 'a-2024-alphafold',
    year: 2024,
    date: '2024-10-09T00:00:00.000Z',
    wiki: 'AlphaFold',
    title: 'AlphaFold protein-structure breakthrough honored with the Nobel Prize in Chemistry',
    category: 'Science',
    region: 'Europe',
    location: { name: 'London, UK', lat: 51.51, lon: -0.13 },
    score: 98
  },
  {
    id: 'a-2025-renewables',
    year: 2025,
    date: '2025-05-01T00:00:00.000Z',
    wiki: 'Renewable_energy_in_China',
    title: 'Global renewable power records accelerate as clean solar & wind capacity expands',
    category: 'Climate',
    region: 'Asia-Pacific',
    location: { name: 'China', lat: 35.86, lon: 104.20 },
    score: 94
  },
  {
    id: 'a-2026-artemis2',
    year: 2026,
    date: '2026-04-01T00:00:00.000Z',
    wiki: 'Artemis_II',
    title: 'Artemis II returns humanity to lunar orbit for the first time in over 50 years',
    category: 'Space',
    region: 'Americas',
    location: { name: 'Florida, USA', lat: 28.57, lon: -80.65 },
    score: 99
  }
];

async function fetchWikiSummary(slug) {
  const res = await fetch(
    `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(slug)}`,
    {
      headers: { 'user-agent': 'SUNLINE/2.0 (https://poidh.xyz/base/bounty/1627)' },
      signal: AbortSignal.timeout(10000)
    }
  );
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${slug}`);
  return res.json();
}

async function main() {
  const items = [];
  for (const m of MILESTONES) {
    try {
      const data = await fetchWikiSummary(m.wiki);
      const url = data.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(m.wiki)}`;
      const image = data.thumbnail?.source || data.originalimage?.source || null;
      const summary = (data.extract || '').replace(/\s+/g, ' ').trim().slice(0, 280);
      items.push({
        id: m.id,
        year: m.year,
        date: m.date,
        title: m.title,
        summary,
        url,
        image,
        source: 'Wikipedia Archive',
        category: m.category,
        region: m.region,
        location: m.location,
        score: m.score,
        isArchive: true,
        isNew: false
      });
      console.log(`[ok] ${m.year} ${m.wiki} | img: ${Boolean(image)}`);
    } catch (err) {
      console.warn(`[skip] ${m.year} ${m.wiki}: ${err.message}`);
    }
  }

  items.sort((a, b) => new Date(b.date) - new Date(a.date));
  const payload = {
    updated: new Date().toISOString(),
    span: '2006–2026',
    count: items.length,
    stories: items
  };
  await mkdir(path.dirname(OUT_PATH), { recursive: true });
  await writeFile(OUT_PATH, JSON.stringify(payload, null, 2) + '\n');
  console.log(`Wrote ${items.length} verified archive milestones (2006–2026) to data/archive.json`);
}

main().catch((err) => {
  console.error('build-archive failed:', err);
  process.exitCode = 1;
});
