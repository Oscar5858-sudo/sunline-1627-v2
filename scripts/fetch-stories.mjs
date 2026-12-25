#!/usr/bin/env node
/**
 * SUNLINE RSS Fetch & Signal Filter Pipeline
 * Zero npm dependencies — requires Node 20+.
 *
 * Fetches real public RSS feeds, strips tracking parameters,
 * filters negative/clickbait/all-caps headlines, verifies link
 * reachability, tags category & region, computes a transparent
 * constructive-impact score, and writes data/stories.json.
 *
 * Usage:
 *   node scripts/fetch-stories.mjs
 *   node scripts/fetch-stories.mjs --skip-reachability
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DATA_PATH = path.join(ROOT, 'data', 'stories.json');
const SKIP_REACHABILITY = process.argv.includes('--skip-reachability');

const FEEDS = [
  { name: 'Good News Network', url: 'https://www.goodnewsnetwork.org/feed/', trust: 23, curated: true },
  { name: 'Reasons to be Cheerful', url: 'https://reasonstobecheerful.world/feed/', trust: 26, curated: true },
  { name: 'Good Good Good', url: 'https://www.goodgoodgood.co/articles/rss.xml', trust: 25, curated: true },
  { name: 'The Optimist Daily', url: 'https://www.optimistdaily.com/feed/', trust: 24, curated: true },
  { name: 'Our World in Data', url: 'https://ourworldindata.org/atom.xml', trust: 27, curated: true },
  { name: 'ScienceDaily', url: 'https://www.sciencedaily.com/rss/all.xml', trust: 24, curated: false },
  { name: 'NASA', url: 'https://www.nasa.gov/news-release/feed/', trust: 25, curated: false },
  { name: 'ESA Space', url: 'https://www.esa.int/rssfeed/Our_Activities/Space_Science', trust: 25, curated: false }
];

const MAX_AGE_DAYS = 45;
const MAX_ITEMS = 48;
const MAX_REJECTED_SAMPLE = 16;
const CHECK_CONCURRENCY = 6;
const CHECK_TIMEOUT_MS = 4500;
const FEED_TIMEOUT_MS = 12000;

const BLOCK_NEGATIVE = /\b(war|warfare|killed|kills|killing|dead|deaths?|died|fatal|murder|homicide|manslaughter|attack|airstrike|bombing|missile|shooting|gunman|massacre|terror|terrorist|hostage|crash|derail|disaster|earthquake|wildfire|hurricane|tornado|flooding|trump|biden|harris|election|gop|democrat|republican|senate race|tariff|sanctions|impeach|virus|pandemic|outbreak|cancer diagnosis|suicide|overdose|abuse|assault|fraud|scam|lawsuit|indicted|arrested|prison sentence|bankruptcy|layoffs?|recession|inflation spike)\b/i;

const BLOCK_CLICKBAIT = /\b(you won't believe|shocking truth|jaw[- ]dropping|will blow your mind|doctors hate|one weird trick|what happened next|you need to see|destroys|slams|blasts|epic fail|exposed|secret revealed|number \d+ will)\b/i;

const BLOCK_META = /\b(membership drive|annual report|donate now|make a donation|please donate|year-end appeal|budget gap|podcast episode|subscribe now|giveaway|sponsored post|shop our)\b/i;

const POSITIVE_SCIENCE_CUES = /\b(breakthrough|clean energy|solar|wind|battery|renewable|fusion|conservation|recover|restor|protect|reef|forest|species|vaccine|cure|treat|therapy|remission|heal|discover|telescope|webb|artemis|lunar|mars|planet|exoplanet|ocean|water|recycle|carbon|sustainable|efficiency|grant|milestone|record|new way|first ever|improves?|boosts?|reduces? emissions|saves?|lower blood pressure|fiber|nutrition|memory|sleep)\b/i;

const SCORE_CUES = /\b(renewable|solar|wind|reef|forest|restore|restoration|recover|recovery|protected|conservation|breakthrough|vaccine|cure|community|free|shelter|rescued?|saved?|milestone|record|first|clean|recycle|recycled|wildlife|species|biodiversity|accessibility|education|school|battery|climate|habitat|volunteer|generosity|donated|charity|kindness|library|transit|park|tree|trees|garden|lower blood pressure|breakthrough)\b/i;

const TRACKING_PARAMS = new Set([
  'fbclid', 'gclid', 'gclsrc', 'dclid', 'yclid', 'msclkid',
  'mc_cid', 'mc_eid', 'igshid', 'ref', 'ref_src', 'ref_url',
  'spm', 'vero_id', 'mkt_tok', 'oly_anon_id', 'oly_enc_id'
]);

const CATEGORY_RULES = [
  { name: 'Space', re: /\b(nasa|space|moon|lunar|mars|apollo|orbit|satellite|telescope|webb|asteroid|rocket|astronaut|galaxy|exoplanet|star|cosmos|artemis|iss|solstice|nebula|apod)\b/i },
  { name: 'Climate', re: /\b(solar|wind farm|turbine|renewable|battery|grid|climate|emissions|carbon|clean energy|electric vehicle|heat pump|recycling|recycled|plastic|compost|zero[- ]waste|energy storage|geothermal)\b/i },
  { name: 'Wildlife', re: /\b(otter|whale|dolphin|coral|reef|forest|trees?|ancient tree|wildlife|species|bird|eagle|wolf|elephant|panda|turtle|bee|bees|pollinator|biodiversity|habitat|peat reef|marine life|wetland|animal|dog|cat)\b/i },
  { name: 'Health', re: /\b(hospital|nicu|vaccine|therapy|medicine|medical|patient|surgeon|mental health|autistic|autism|blind|deaf|prosthe|hairpiece|recovery|health|twins|born at|clinic|treatment|longevity|blood pressure|fiber|nutrition|heart|brain|dementia|sleep)\b/i },
  { name: 'Science', re: /\b(scientist|research|study|discover|quantum|fusion|material|enzyme|genome|lab|physics|chemistry|biology|archaeolog|fossil|university|breakthrough|robot|sensor|algorithm)\b/i },
  { name: 'Tech', re: /\b(app|coder|software|open[- ]source|digital|chip|device|3d[- ]print|surveillance pricing|privacy|broadband|connectivity|engineering)\b/i },
  { name: 'Culture', re: /\b(art|artist|music|opera|composer|drawing|ornament|book|library|film|museum|festival|christmas light|stitched|craft|choir|singing|song|history|anniversary|concert|theater|design)\b/i },
  { name: 'Community', re: /\b(rescue|inmate|volunteer|charity|neighbor|neighbourhood|school|teacher|kid|children|family|street|pedestrian|transit|park|housing|homeless|food bank|city|town|kettle|driver|grandmother|gift|community|donation|billion)\b/i }
];

const REGION_RULES = [
  {
    name: 'Americas',
    re: /\b(united states|u\.s\.|us city|usa|american|new york|nyc|california|texas|ohio|kentucky|arizona|tucson|florida|naples|georgia|pennsylvania|springfield|katy|chicago|boston|seattle|miami|north carolina|south carolina|virginia|oregon|colorado|michigan|minnesota|canada|toronto|vancouver|mexico|brazil|são paulo|sao paulo|bogotá|bogota|colombia|chile|peru|argentina|ecuador|costa rica|amazon|alaska|hawaii|houston|jpl|kennedy space center|goddard|pasadena|nasa|maryland|wisconsin|massachusetts|harvard|stanford|mit)\b/i
  },
  {
    name: 'Europe',
    re: /\b(uk|u\.k\.|britain|british|england|london|scotland|wales|ireland|east anglia|france|paris|germany|german|berlin|portugal|spain|barcelona|madrid|italy|italian|rome|prague|czech|poland|sweden|norway|finland|denmark|netherlands|dutch|amsterdam|switzerland|austria|belgium|greece|europe|european|esa|cern|puccini|cambridge|oxford|eth zurich)\b/i
  },
  {
    name: 'Africa',
    re: /\b(africa|african|mozambique|kenya|nigeria|ghana|south africa|ethiopia|tanzania|rwanda|uganda|morocco|egypt|senegal|namibia|botswana|zambia|zimbabwe|madagascar|tunisia|sahara|cape town|nairobi|lagos|cairo|zanzibar|malawi|angola|cameroon)\b/i
  },
  {
    name: 'Asia-Pacific',
    re: /\b(asia|asian|pacific|japan|tokyo|seoul|korea|korean|china|chinese|india|indian|australia|australian|sydney|melbourne|canberra|new zealand|singapore|indonesia|thailand|vietnam|philippines|taiwan|nepal|bangladesh|pakistan|malaysia|fiji|guam|remote pacific|himalaya|han river|hong kong|osaka|kyoto|mumbai|delhi|queensland)\b/i
  }
];

// Specific real-world city, country, and agency coordinates (most specific first)
const PLACE_COORDS = [
  // Asia-Pacific & Middle East
  { re: /\btokyo\b/i, name: 'Tokyo, Japan', lat: 35.68, lon: 139.69, region: 'Asia-Pacific' },
  { re: /\bosaka\b/i, name: 'Osaka, Japan', lat: 34.69, lon: 135.50, region: 'Asia-Pacific' },
  { re: /\bkyoto\b/i, name: 'Kyoto, Japan', lat: 35.01, lon: 135.77, region: 'Asia-Pacific' },
  { re: /\bjapan\b/i, name: 'Japan', lat: 36.2, lon: 138.25, region: 'Asia-Pacific' },
  { re: /\bseoul|han river\b/i, name: 'Seoul, South Korea', lat: 37.57, lon: 126.98, region: 'Asia-Pacific' },
  { re: /\bkorea|korean\b/i, name: 'South Korea', lat: 36.5, lon: 127.8, region: 'Asia-Pacific' },
  { re: /\bbeijing\b/i, name: 'Beijing, China', lat: 39.9, lon: 116.4, region: 'Asia-Pacific' },
  { re: /\bshanghai\b/i, name: 'Shanghai, China', lat: 31.23, lon: 121.47, region: 'Asia-Pacific' },
  { re: /\bhong kong\b/i, name: 'Hong Kong', lat: 22.32, lon: 114.17, region: 'Asia-Pacific' },
  { re: /\bchina|chinese\b/i, name: 'China', lat: 35.86, lon: 104.2, region: 'Asia-Pacific' },
  { re: /\bmumbai\b/i, name: 'Mumbai, India', lat: 19.08, lon: 72.88, region: 'Asia-Pacific' },
  { re: /\bdelhi\b/i, name: 'Delhi, India', lat: 28.61, lon: 77.21, region: 'Asia-Pacific' },
  { re: /\bindia|indian\b/i, name: 'India', lat: 20.59, lon: 78.96, region: 'Asia-Pacific' },
  { re: /\bsydney\b/i, name: 'Sydney, Australia', lat: -33.87, lon: 151.21, region: 'Asia-Pacific' },
  { re: /\bmelbourne\b/i, name: 'Melbourne, Australia', lat: -37.81, lon: 144.96, region: 'Asia-Pacific' },
  { re: /\bqueensland\b/i, name: 'Queensland, Australia', lat: -22.5, lon: 145.5, region: 'Asia-Pacific' },
  { re: /\bcanberra\b/i, name: 'Canberra, Australia', lat: -35.28, lon: 149.13, region: 'Asia-Pacific' },
  { re: /\baustralia|australian\b/i, name: 'Australia', lat: -25.27, lon: 133.77, region: 'Asia-Pacific' },
  { re: /\bnew zealand\b/i, name: 'New Zealand', lat: -40.9, lon: 174.89, region: 'Asia-Pacific' },
  { re: /\bsingapore\b/i, name: 'Singapore', lat: 1.35, lon: 103.82, region: 'Asia-Pacific' },
  { re: /\bindonesia\b/i, name: 'Indonesia', lat: -2.5, lon: 118.0, region: 'Asia-Pacific' },
  { re: /\bthailand\b/i, name: 'Thailand', lat: 15.87, lon: 100.99, region: 'Asia-Pacific' },
  { re: /\bvietnam\b/i, name: 'Vietnam', lat: 14.06, lon: 108.28, region: 'Asia-Pacific' },
  { re: /\bphilippines\b/i, name: 'Philippines', lat: 12.88, lon: 121.77, region: 'Asia-Pacific' },
  { re: /\btaiwan\b/i, name: 'Taiwan', lat: 23.7, lon: 120.96, region: 'Asia-Pacific' },
  { re: /\bnepal|himalaya\b/i, name: 'Nepal', lat: 28.39, lon: 84.12, region: 'Asia-Pacific' },
  { re: /\bbangladesh\b/i, name: 'Bangladesh', lat: 23.68, lon: 90.36, region: 'Asia-Pacific' },
  { re: /\bpakistan\b/i, name: 'Pakistan', lat: 30.38, lon: 69.35, region: 'Asia-Pacific' },
  { re: /\bmalaysia\b/i, name: 'Malaysia', lat: 4.21, lon: 101.98, region: 'Asia-Pacific' },
  { re: /\bfiji\b/i, name: 'Fiji', lat: -17.71, lon: 178.07, region: 'Asia-Pacific' },
  { re: /\bguam\b/i, name: 'Guam', lat: 13.44, lon: 144.79, region: 'Asia-Pacific' },
  { re: /\biran|tehran\b/i, name: 'Iran', lat: 32.43, lon: 53.69, region: 'Asia-Pacific' },
  { re: /\biraq\b/i, name: 'Iraq', lat: 33.22, lon: 43.68, region: 'Asia-Pacific' },
  { re: /\bsaudi arabia\b/i, name: 'Saudi Arabia', lat: 23.89, lon: 45.08, region: 'Asia-Pacific' },
  { re: /\bturkey|istanbul\b/i, name: 'Turkey', lat: 38.96, lon: 35.24, region: 'Europe' },
  // Africa
  { re: /\bcape town\b/i, name: 'Cape Town, South Africa', lat: -33.92, lon: 18.42, region: 'Africa' },
  { re: /\bsouth africa\b/i, name: 'South Africa', lat: -30.56, lon: 22.94, region: 'Africa' },
  { re: /\bnairobi\b/i, name: 'Nairobi, Kenya', lat: -1.29, lon: 36.82, region: 'Africa' },
  { re: /\bkenya\b/i, name: 'Kenya', lat: -0.02, lon: 37.91, region: 'Africa' },
  { re: /\blagos\b/i, name: 'Lagos, Nigeria', lat: 6.52, lon: 3.38, region: 'Africa' },
  { re: /\bnigeria\b/i, name: 'Nigeria', lat: 9.08, lon: 8.68, region: 'Africa' },
  { re: /\bcairo\b/i, name: 'Cairo, Egypt', lat: 30.04, lon: 31.24, region: 'Africa' },
  { re: /\begypt\b/i, name: 'Egypt', lat: 26.82, lon: 30.8, region: 'Africa' },
  { re: /\bmozambique\b/i, name: 'Mozambique', lat: -18.67, lon: 35.53, region: 'Africa' },
  { re: /\bghana\b/i, name: 'Ghana', lat: 7.95, lon: -1.02, region: 'Africa' },
  { re: /\bethiopia\b/i, name: 'Ethiopia', lat: 9.15, lon: 40.49, region: 'Africa' },
  { re: /\btanzania|zanzibar\b/i, name: 'Tanzania', lat: -6.37, lon: 34.89, region: 'Africa' },
  { re: /\brwanda\b/i, name: 'Rwanda', lat: -1.94, lon: 29.87, region: 'Africa' },
  { re: /\buganda\b/i, name: 'Uganda', lat: 1.37, lon: 32.29, region: 'Africa' },
  { re: /\bmorocco\b/i, name: 'Morocco', lat: 31.79, lon: -7.09, region: 'Africa' },
  { re: /\bsenegal\b/i, name: 'Senegal', lat: 14.5, lon: -14.45, region: 'Africa' },
  { re: /\bnamibia\b/i, name: 'Namibia', lat: -22.96, lon: 18.49, region: 'Africa' },
  { re: /\bbotswana\b/i, name: 'Botswana', lat: -22.33, lon: 24.68, region: 'Africa' },
  { re: /\bzambia\b/i, name: 'Zambia', lat: -13.13, lon: 27.85, region: 'Africa' },
  { re: /\bzimbabwe\b/i, name: 'Zimbabwe', lat: -19.02, lon: 29.15, region: 'Africa' },
  { re: /\bmadagascar\b/i, name: 'Madagascar', lat: -18.77, lon: 46.87, region: 'Africa' },
  { re: /\btunisia\b/i, name: 'Tunisia', lat: 33.89, lon: 9.54, region: 'Africa' },
  { re: /\bmalawi\b/i, name: 'Malawi', lat: -13.25, lon: 34.3, region: 'Africa' },
  { re: /\bangola\b/i, name: 'Angola', lat: -11.2, lon: 17.87, region: 'Africa' },
  { re: /\bcameroon\b/i, name: 'Cameroon', lat: 7.37, lon: 12.35, region: 'Africa' },
  { re: /\bafrica|african\b/i, name: 'Africa', lat: 4.0, lon: 20.0, region: 'Africa' },
  // Europe
  { re: /\blondon\b/i, name: 'London, UK', lat: 51.51, lon: -0.13, region: 'Europe' },
  { re: /\bcambridge\b/i, name: 'Cambridge, UK', lat: 52.21, lon: 0.12, region: 'Europe' },
  { re: /\boxford\b/i, name: 'Oxford, UK', lat: 51.75, lon: -1.26, region: 'Europe' },
  { re: /\beast anglia\b/i, name: 'East Anglia, UK', lat: 52.5, lon: 0.9, region: 'Europe' },
  { re: /\bscotland\b/i, name: 'Scotland, UK', lat: 56.49, lon: -4.2, region: 'Europe' },
  { re: /\bwales\b/i, name: 'Wales, UK', lat: 52.13, lon: -3.78, region: 'Europe' },
  { re: /\bireland\b/i, name: 'Ireland', lat: 53.14, lon: -7.69, region: 'Europe' },
  { re: /\buk\b|\bu\.k\.\b|\bbritain|british|england\b/i, name: 'United Kingdom', lat: 54.0, lon: -2.0, region: 'Europe' },
  { re: /\bparis\b/i, name: 'Paris, France', lat: 48.86, lon: 2.35, region: 'Europe' },
  { re: /\bfrance\b/i, name: 'France', lat: 46.23, lon: 2.21, region: 'Europe' },
  { re: /\bberlin\b/i, name: 'Berlin, Germany', lat: 52.52, lon: 13.41, region: 'Europe' },
  { re: /\bgermany|german\b/i, name: 'Germany', lat: 51.17, lon: 10.45, region: 'Europe' },
  { re: /\bportugal\b/i, name: 'Portugal', lat: 39.4, lon: -8.22, region: 'Europe' },
  { re: /\bbarcelona\b/i, name: 'Barcelona, Spain', lat: 41.39, lon: 2.17, region: 'Europe' },
  { re: /\bmadrid\b/i, name: 'Madrid, Spain', lat: 40.42, lon: -3.7, region: 'Europe' },
  { re: /\bspain\b/i, name: 'Spain', lat: 40.46, lon: -3.75, region: 'Europe' },
  { re: /\brome\b/i, name: 'Rome, Italy', lat: 41.9, lon: 12.5, region: 'Europe' },
  { re: /\bitaly|italian|puccini\b/i, name: 'Italy', lat: 42.83, lon: 12.83, region: 'Europe' },
  { re: /\bprague|czech\b/i, name: 'Czechia', lat: 50.08, lon: 14.44, region: 'Europe' },
  { re: /\bpoland\b/i, name: 'Poland', lat: 51.92, lon: 19.15, region: 'Europe' },
  { re: /\bsweden\b/i, name: 'Sweden', lat: 60.13, lon: 18.64, region: 'Europe' },
  { re: /\bnorway\b/i, name: 'Norway', lat: 60.47, lon: 8.47, region: 'Europe' },
  { re: /\bfinland\b/i, name: 'Finland', lat: 61.92, lon: 25.75, region: 'Europe' },
  { re: /\bdenmark\b/i, name: 'Denmark', lat: 56.26, lon: 9.5, region: 'Europe' },
  { re: /\bamsterdam|netherlands|dutch\b/i, name: 'Netherlands', lat: 52.37, lon: 4.9, region: 'Europe' },
  { re: /\bswitzerland|eth zurich|cern\b/i, name: 'Switzerland', lat: 46.82, lon: 8.23, region: 'Europe' },
  { re: /\baustria\b/i, name: 'Austria', lat: 47.52, lon: 14.55, region: 'Europe' },
  { re: /\bbelgium\b/i, name: 'Belgium', lat: 50.5, lon: 4.47, region: 'Europe' },
  { re: /\bgreece\b/i, name: 'Greece', lat: 39.07, lon: 21.82, region: 'Europe' },
  { re: /\bukraine\b/i, name: 'Ukraine', lat: 48.38, lon: 31.17, region: 'Europe' },
  { re: /\beurope|european|esa\b/i, name: 'Europe', lat: 49.0, lon: 14.0, region: 'Europe' },
  // Americas
  { re: /\bnew york|nyc\b/i, name: 'New York, USA', lat: 40.71, lon: -74.01, region: 'Americas' },
  { re: /\bpasadena|jpl\b/i, name: 'Pasadena, USA', lat: 34.15, lon: -118.14, region: 'Americas' },
  { re: /\bcalifornia|stanford\b/i, name: 'California, USA', lat: 36.78, lon: -119.42, region: 'Americas' },
  { re: /\bhouston|katy\b/i, name: 'Houston, USA', lat: 29.76, lon: -95.37, region: 'Americas' },
  { re: /\btexas\b/i, name: 'Texas, USA', lat: 31.97, lon: -99.9, region: 'Americas' },
  { re: /\bkennedy space center|miami|naples|florida\b/i, name: 'Florida, USA', lat: 28.57, lon: -80.65, region: 'Americas' },
  { re: /\btucson|arizona\b/i, name: 'Arizona, USA', lat: 32.22, lon: -110.97, region: 'Americas' },
  { re: /\bchicago\b/i, name: 'Chicago, USA', lat: 41.88, lon: -87.63, region: 'Americas' },
  { re: /\bboston|harvard|mit|massachusetts\b/i, name: 'Boston, USA', lat: 42.36, lon: -71.06, region: 'Americas' },
  { re: /\bseattle\b/i, name: 'Seattle, USA', lat: 47.61, lon: -122.33, region: 'Americas' },
  { re: /\bcolorado\b/i, name: 'Colorado, USA', lat: 39.55, lon: -105.78, region: 'Americas' },
  { re: /\boregon\b/i, name: 'Oregon, USA', lat: 43.8, lon: -120.55, region: 'Americas' },
  { re: /\bohi[o]\b/i, name: 'Ohio, USA', lat: 40.42, lon: -82.91, region: 'Americas' },
  { re: /\bkentucky\b/i, name: 'Kentucky, USA', lat: 37.84, lon: -84.27, region: 'Americas' },
  { re: /\bgeorgia\b/i, name: 'Georgia, USA', lat: 32.17, lon: -82.9, region: 'Americas' },
  { re: /\bpennsylvania\b/i, name: 'Pennsylvania, USA', lat: 41.2, lon: -77.19, region: 'Americas' },
  { re: /\bvirginia\b/i, name: 'Virginia, USA', lat: 37.43, lon: -78.66, region: 'Americas' },
  { re: /\bnorth carolina\b/i, name: 'North Carolina, USA', lat: 35.76, lon: -79.02, region: 'Americas' },
  { re: /\bsouth carolina\b/i, name: 'South Carolina, USA', lat: 33.84, lon: -81.16, region: 'Americas' },
  { re: /\bmichigan\b/i, name: 'Michigan, USA', lat: 44.31, lon: -85.6, region: 'Americas' },
  { re: /\bminnesota\b/i, name: 'Minnesota, USA', lat: 46.73, lon: -94.69, region: 'Americas' },
  { re: /\bwisconsin\b/i, name: 'Wisconsin, USA', lat: 43.78, lon: -88.79, region: 'Americas' },
  { re: /\bgoddard|maryland\b/i, name: 'Maryland, USA', lat: 39.0, lon: -76.85, region: 'Americas' },
  { re: /\balaska\b/i, name: 'Alaska, USA', lat: 64.2, lon: -149.49, region: 'Americas' },
  { re: /\bhawaii\b/i, name: 'Hawaii, USA', lat: 20.8, lon: -156.33, region: 'Americas' },
  { re: /\btoronto\b/i, name: 'Toronto, Canada', lat: 43.65, lon: -79.38, region: 'Americas' },
  { re: /\bvancouver\b/i, name: 'Vancouver, Canada', lat: 49.28, lon: -123.12, region: 'Americas' },
  { re: /\bcanada\b/i, name: 'Canada', lat: 56.13, lon: -106.35, region: 'Americas' },
  { re: /\bmexico\b/i, name: 'Mexico', lat: 23.63, lon: -102.55, region: 'Americas' },
  { re: /\bsão paulo|sao paulo\b/i, name: 'São Paulo, Brazil', lat: -23.55, lon: -46.63, region: 'Americas' },
  { re: /\bbrazil|amazon rainforest|amazon basin\b/i, name: 'Brazil', lat: -10.33, lon: -53.2, region: 'Americas' },
  { re: /\bbogotá|bogota|colombia\b/i, name: 'Colombia', lat: 4.57, lon: -74.3, region: 'Americas' },
  { re: /\bchile\b/i, name: 'Chile', lat: -35.68, lon: -71.54, region: 'Americas' },
  { re: /\bperu\b/i, name: 'Peru', lat: -9.19, lon: -75.02, region: 'Americas' },
  { re: /\bargentina\b/i, name: 'Argentina', lat: -38.42, lon: -63.62, region: 'Americas' },
  { re: /\becuador\b/i, name: 'Ecuador', lat: -1.83, lon: -78.18, region: 'Americas' },
  { re: /\bcosta rica\b/i, name: 'Costa Rica', lat: 9.75, lon: -83.75, region: 'Americas' },
  { re: /\bnasa\b/i, name: 'Washington, USA (NASA)', lat: 38.88, lon: -77.02, region: 'Americas' },
  { re: /\bunited states|u\.s\.|usa|american\b/i, name: 'United States', lat: 39.83, lon: -98.58, region: 'Americas' }
];

function decodeHtml(str = '') {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#8217;|&#x2019;/gi, "'")
    .replace(/&#8216;|&#x2018;/gi, "'")
    .replace(/&#8220;|&#8221;|&#x201c;|&#x201d;/gi, '"')
    .replace(/&#8211;|&#8212;|&#x2013;|&#x2014;/gi, '—')
    .replace(/&hellip;|&#8230;/gi, '…')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => {
      const code = Number(n);
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanImageUrl(rawUrl = '') {
  if (!rawUrl) return null;
  const decoded = rawUrl
    .replace(/&amp;/g, '&')
    .replace(/&#0?38;/g, '&')
    .trim();
  try {
    const u = new URL(decoded);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    // Skip obvious tracking pixels, icons, avatars, or tiny logos
    if (/(1x1|spacer|pixel|sprite|favicon|avatar|gravatar|emoji|\.svg(\?|$))/i.test(u.href)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function extractRssImage(block = '') {
  const candidates = [
    block.match(/<media:content[^>]+url=["']([^"']+)["'][^>]*>/i)?.[1],
    block.match(/<media:thumbnail[^>]+url=["']([^"']+)["'][^>]*>/i)?.[1],
    block.match(/<enclosure[^>]+type=["']image\/[^"']+["'][^>]+url=["']([^"']+)["']/i)?.[1],
    block.match(/<enclosure[^>]+url=["']([^"']+)["'][^>]+type=["']image\/[^"']+["']/i)?.[1],
    block.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1],
    // Also check HTML-escaped <img> inside <description>
    block.match(/&lt;img[^>]+src=(?:&quot;|"|')([^&"']+)(?:&quot;|"|')/i)?.[1]
  ];
  for (const c of candidates) {
    const cleaned = cleanImageUrl(c);
    if (cleaned) return cleaned;
  }
  return null;
}

async function fetchArticleOgImage(url) {
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      headers: {
        'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        accept: 'text/html,application/xhtml+xml'
      },
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS)
    });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text/html')) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    // Read only the first chunk containing <head> meta tags for speed
    const reader = res.body?.getReader();
    let html = '';
    if (reader) {
      const decoder = new TextDecoder();
      while (html.length < 40000) {
        const { done, value } = await reader.read();
        if (done) break;
        html += decoder.decode(value, { stream: true });
        if (/<\/head>/i.test(html)) break;
      }
      await reader.cancel().catch(() => {});
    } else {
      html = (await res.text()).slice(0, 40000);
    }
    const rawOg =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)?.[1] ||
      html.match(/<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i)?.[1] ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image(?::src)?["']/i)?.[1];
    return cleanImageUrl(rawOg);
  } catch {
    return null;
  }
}

async function enrichStoriesWithImages(stories) {
  let index = 0;
  async function worker() {
    while (index < stories.length) {
      const s = stories[index++];
      if (s.image) continue;
      const og = await fetchArticleOgImage(s.url);
      if (og) s.image = og;
    }
  }
  const workers = Array.from({ length: Math.min(8, stories.length) }, () => worker());
  await Promise.all(workers);
}

function getTag(block, names) {
  for (const name of names) {
    const attrLink = name === 'link' ? block.match(/<link[^>]+href=["']([^"']+)["'][^>]*\/?>/i) : null;
    const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
    if (m && m[1].trim()) return decodeHtml(m[1]);
    if (attrLink && attrLink[1].trim()) return decodeHtml(attrLink[1]);
  }
  return '';
}

function cleanSummary(text) {
  return text
    .replace(/The post .*? appeared first on .*$/i, '')
    .replace(/Continue reading.*$/i, '')
    .replace(/\s*\[?(…|\.\.\.)\]?\s*$/, '')
    .trim();
}

export function stripTrackingParams(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    for (const key of [...u.searchParams.keys()]) {
      const lower = key.toLowerCase();
      if (lower.startsWith('utm_') || lower.startsWith('ga_') || TRACKING_PARAMS.has(lower)) {
        u.searchParams.delete(key);
      }
    }
    u.hash = '';
    return u.toString();
  } catch {
    return null;
  }
}

function isAllCapsHeadline(title) {
  const letters = title.replace(/[^a-zA-Z]/g, '');
  if (letters.length < 14) return false;
  const upper = letters.replace(/[^A-Z]/g, '').length;
  return upper / letters.length > 0.78;
}

function hasExcessivePunctuation(title) {
  return /[!?]{2,}/.test(title);
}

function makeStoryId(url) {
  return 's-' + createHash('sha256').update(url).digest('hex').slice(0, 8);
}

function detectCategory(text, feedName) {
  if (feedName === 'NASA') return 'Space';
  for (const rule of CATEGORY_RULES) {
    if (rule.re.test(text)) return rule.name;
  }
  if (feedName === 'ScienceDaily') return 'Science';
  return 'Community';
}

function detectRegion(text) {
  for (const rule of REGION_RULES) {
    if (rule.re.test(text)) return rule.name;
  }
  return 'Global';
}

function detectLocation(title, body = '', source = '') {
  // Always prefer explicit place named in the headline itself
  for (const place of PLACE_COORDS) {
    if (place.re.test(title)) {
      return { name: place.name, lat: place.lat, lon: place.lon };
    }
  }
  if (source === 'NASA') {
    return { name: 'Washington, USA (NASA)', lat: 38.88, lon: -77.02 };
  }
  if (body) {
    for (const place of PLACE_COORDS) {
      if (place.re.test(body)) {
        return { name: place.name, lat: place.lat, lon: place.lon };
      }
    }
  }
  return null;
}

const UPDATE_WINDOW_MS = 6 * 3600 * 1000;

function computeScore(item, trust) {
  let score = 48 + trust; // base 70-74 for trusted feeds
  const text = `${item.title} ${item.summary}`;

  // Constructive keyword signal (max +16)
  const matches = text.match(new RegExp(SCORE_CUES.source, 'gi')) || [];
  const uniqueHits = new Set(matches.map((m) => m.toLowerCase())).size;
  score += Math.min(16, uniqueHits * 3);

  // Recency boost (max +10)
  const ageDays = Math.max(0, (Date.now() - new Date(item.date).getTime()) / 864e5);
  if (ageDays <= 2) score += 10;
  else if (ageDays <= 7) score += 7;
  else if (ageDays <= 14) score += 4;
  else if (ageDays <= 30) score += 2;

  // Readability / completeness
  if (item.summary.length >= 120) score += 4;
  else if (item.summary.length < 40) score -= 6;

  // Gentle penalty for exclamation marks or overly short titles
  if (item.title.includes('!')) score -= 3;
  if (item.title.length < 24) score -= 4;

  return Math.max(55, Math.min(99, Math.round(score)));
}

function evaluateCandidate(item, feed) {
  const combined = `${item.title} ${item.summary}`;
  if (isAllCapsHeadline(item.title)) return { ok: false, reason: 'All-caps headline' };
  if (hasExcessivePunctuation(item.title)) return { ok: false, reason: 'Excessive punctuation' };
  if (BLOCK_CLICKBAIT.test(combined)) return { ok: false, reason: 'Clickbait phrasing' };
  if (BLOCK_META.test(combined)) return { ok: false, reason: 'Promotional or fundraising post' };
  if (BLOCK_NEGATIVE.test(combined)) return { ok: false, reason: 'Negative or crisis keyword' };
  if (!feed.curated && !POSITIVE_SCIENCE_CUES.test(combined)) {
    return { ok: false, reason: 'Outside constructive signal filter' };
  }
  return { ok: true, reason: null };
}

async function fetchFeed(feed) {
  const res = await fetch(feed.url, {
    headers: {
      'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8'
    },
    signal: AbortSignal.timeout(FEED_TIMEOUT_MS)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/(item|entry)>/gi) || [];

  return blocks.map((block) => {
    const title = getTag(block, ['title']);
    const rawLink = getTag(block, ['link', 'id']);
    const cleanUrl = stripTrackingParams(rawLink);
    const rawDate = getTag(block, ['pubDate', 'published', 'updated', 'dc:date']);
    const parsedDate = rawDate ? new Date(rawDate) : new Date(NaN);
    const fullText = cleanSummary(getTag(block, ['content:encoded', 'content', 'description', 'summary']));
    const rawSummary = cleanSummary(getTag(block, ['description', 'summary', 'content:encoded', 'content']));
    const summary = rawSummary.slice(0, 280);
    const image = extractRssImage(block);
    return {
      title,
      url: cleanUrl,
      source: feed.name,
      summary,
      fullText: fullText.slice(0, 1400),
      image,
      date: Number.isNaN(parsedDate.getTime()) ? null : parsedDate.toISOString(),
      feed
    };
  }).filter((item) => item.title && item.url && item.date);
}

async function isReachable(url) {
  const headers = { 'user-agent': 'Mozilla/5.0 (compatible; SUNLINE-LinkCheck/2.0)' };
  try {
    const head = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      headers,
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS)
    });
    if (head.status >= 200 && head.status < 400) return true;
    if (head.status === 404 || head.status === 410) return false;
    // Some publishers reject HEAD with 403/405 — try lightweight GET
    if (head.status === 403 || head.status === 405 || head.status === 400) {
      const get = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        headers: { ...headers, Range: 'bytes=0-1024' },
        signal: AbortSignal.timeout(CHECK_TIMEOUT_MS)
      });
      // Read/cancel body cleanly
      await get.body?.cancel().catch(() => {});
      return get.status >= 200 && get.status < 400 || get.status === 403; // 403 often bot-wall on valid news sites
    }
    return false;
  } catch {
    return false;
  }
}

async function filterByReachability(items) {
  if (SKIP_REACHABILITY) return { kept: items, unreachable: [] };
  const kept = [];
  const unreachable = [];
  let index = 0;

  async function worker() {
    while (index < items.length) {
      const current = items[index++];
      const ok = await isReachable(current.url);
      if (ok) kept.push(current);
      else unreachable.push({ title: current.title, source: current.source, reason: 'Unreachable link' });
    }
  }

  const workers = Array.from({ length: Math.min(CHECK_CONCURRENCY, items.length) }, () => worker());
  await Promise.all(workers);
  return { kept, unreachable };
}

function buildStats(stories, fetchedCount, rejectedCount, sourcesActive) {
  const regionCounts = { Americas: 0, Europe: 0, Africa: 0, 'Asia-Pacific': 0, Global: 0 };
  const categoryCounts = {};
  let newCount = 0;
  let locatedCount = 0;
  let imageCount = 0;
  for (const s of stories) {
    regionCounts[s.region] = (regionCounts[s.region] || 0) + 1;
    categoryCounts[s.category] = (categoryCounts[s.category] || 0) + 1;
    if (s.isNew) newCount++;
    if (s.location) locatedCount++;
    if (s.image) imageCount++;
  }
  return {
    fetched: fetchedCount,
    verified: stories.length,
    rejected: rejectedCount,
    newCount,
    locatedCount,
    imageCount,
    sourcesActive,
    regionCounts,
    categoryCounts
  };
}

function enrichExistingStories(existing) {
  const rawStories = existing?.stories || [];
  const rejected = [];
  const seen = new Set();
  const stories = [];
  const refNowMs = existing?.updated ? new Date(existing.updated).getTime() : Date.now();

  for (const raw of rawStories) {
    const cleanUrl = stripTrackingParams(raw.url) || raw.url;
    if (!cleanUrl || seen.has(cleanUrl)) continue;
    seen.add(cleanUrl);
    const feed = FEEDS.find((f) => f.name === raw.source) || { name: raw.source || 'Verified Feed', trust: 22, curated: true };
    const verdict = evaluateCandidate(raw, feed);
    if (!verdict.ok) {
      rejected.push({ title: raw.title, source: raw.source, reason: verdict.reason });
      continue;
    }
    const combined = `${raw.title} ${raw.summary || ''}`;
    const firstSeenAt = raw.firstSeenAt || raw.date;
    const isNew = (refNowMs - new Date(firstSeenAt).getTime()) <= UPDATE_WINDOW_MS;
    const location = raw.location || detectLocation(raw.title || '', raw.summary || '', raw.source || '');
    const story = {
      id: raw.id && !/^s\d+$/.test(raw.id) ? raw.id : makeStoryId(cleanUrl),
      title: raw.title,
      url: cleanUrl,
      source: raw.source,
      summary: cleanSummary(raw.summary || '').slice(0, 280),
      date: raw.date,
      category: raw.category || detectCategory(combined, raw.source),
      region: raw.region || detectRegion(combined),
      location,
      firstSeenAt,
      isNew,
      score: typeof raw.score === 'number' ? raw.score : computeScore(raw, feed.trust)
    };
    stories.push(story);
  }

  stories.sort((a, b) => new Date(b.date) - new Date(a.date));
  const uniqueSources = new Set(stories.map((s) => s.source));

  return {
    updated: existing?.updated || new Date().toISOString(),
    bounty: 'https://poidh.xyz/base/bounty/1627',
    stats: buildStats(stories, rawStories.length, rejected.length, [...uniqueSources]),
    rejectedSample: rejected.slice(0, MAX_REJECTED_SAMPLE),
    stories
  };
}

async function main() {
  // Load previous snapshot so every 6-hour update accurately tags newly added stories
  let prevMap = new Map();
  let hadPrevSnapshot = false;
  try {
    const prev = JSON.parse(await readFile(DATA_PATH, 'utf8'));
    if (Array.isArray(prev?.stories) && prev.stories.length > 0) {
      hadPrevSnapshot = true;
      for (const s of prev.stories) {
        if (s.id) prevMap.set(s.id, { firstSeenAt: s.firstSeenAt || s.date, location: s.location || null, image: s.image || null });
      }
    }
  } catch {
    hadPrevSnapshot = false;
  }

  const nowIso = new Date().toISOString();
  const nowMs = new Date(nowIso).getTime();
  const results = await Promise.allSettled(FEEDS.map(fetchFeed));
  const sourcesActive = [];
  let fetchedItems = [];

  results.forEach((res, i) => {
    const feed = FEEDS[i];
    if (res.status === 'fulfilled' && res.value.length > 0) {
      sourcesActive.push(feed.name);
      fetchedItems.push(...res.value);
      console.log(`[ok] ${feed.name}: ${res.value.length} items`);
    } else {
      const msg = res.status === 'rejected' ? res.reason?.message : 'empty feed';
      console.warn(`[skip] ${feed.name}: ${msg}`);
    }
  });

  if (fetchedItems.length === 0) {
    console.warn('No live RSS feeds reachable; preserving and normalizing existing data/stories.json');
    try {
      const existing = JSON.parse(await readFile(DATA_PATH, 'utf8'));
      const enriched = enrichExistingStories(existing);
      await mkdir(path.dirname(DATA_PATH), { recursive: true });
      await writeFile(DATA_PATH, JSON.stringify(enriched, null, 2) + '\n');
      console.log(`Normalized ${enriched.stories.length} existing stories (${enriched.rejectedSample.length} filtered)`);
    } catch (err) {
      console.warn('Could not read existing data/stories.json:', err.message);
    }
    return;
  }

  const cutoff = Date.now() - MAX_AGE_DAYS * 864e5;
  const seen = new Set();
  const candidates = [];
  const rejected = [];

  for (const item of fetchedItems) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);

    const ts = new Date(item.date).getTime();
    if (!Number.isFinite(ts) || ts < cutoff) continue;

    const verdict = evaluateCandidate(item, item.feed);
    if (!verdict.ok) {
      rejected.push({ title: item.title, source: item.source, reason: verdict.reason });
      continue;
    }

    const combined = `${item.title} ${item.fullText || item.summary}`;
    const id = makeStoryId(item.url);
    const prev = prevMap.get(id);
    const isFreshFromRun = hadPrevSnapshot && !prev;
    const firstSeenAt = prev ? prev.firstSeenAt : (hadPrevSnapshot ? nowIso : item.date);
    const ageFromFirstSeen = nowMs - new Date(firstSeenAt).getTime();
    const isNew = isFreshFromRun || (Number.isFinite(ageFromFirstSeen) && ageFromFirstSeen <= UPDATE_WINDOW_MS);
    const location = detectLocation(item.title, item.fullText || item.summary, item.source);

    candidates.push({
      id,
      title: item.title,
      url: item.url,
      source: item.source,
      summary: item.summary,
      date: item.date,
      category: detectCategory(`${item.title} ${item.summary}`, item.source),
      region: detectRegion(combined),
      location,
      image: item.image || prev?.image || null,
      firstSeenAt,
      isNew,
      score: computeScore(item, item.feed.trust)
    });
  }

  // Balance newest stories with top sources and cap before reachability check
  candidates.sort((a, b) => new Date(b.date) - new Date(a.date));
  const shortlist = candidates.slice(0, MAX_ITEMS + 16);
  const { kept, unreachable } = await filterByReachability(shortlist);
  rejected.push(...unreachable);

  const stories = kept.slice(0, MAX_ITEMS);
  if (stories.length === 0) {
    console.warn('All candidates filtered out; keeping existing data/stories.json');
    return;
  }

  // Fetch real publisher og:image photos for stories that did not include one in RSS
  await enrichStoriesWithImages(stories);

  const payload = {
    updated: nowIso,
    bounty: 'https://poidh.xyz/base/bounty/1627',
    stats: buildStats(stories, fetchedItems.length, rejected.length, sourcesActive),
    rejectedSample: rejected.slice(0, MAX_REJECTED_SAMPLE),
    stories
  };

  await mkdir(path.dirname(DATA_PATH), { recursive: true });
  await writeFile(DATA_PATH, JSON.stringify(payload, null, 2) + '\n');
  console.log(`Wrote ${stories.length} verified stories (${payload.stats.newCount} new, ${payload.stats.locatedCount} geolocated, ${payload.stats.imageCount} with images) from ${sourcesActive.length} feeds (${rejected.length} filtered out)`);
}

main().catch((err) => {
  console.error('fetch-stories failed:', err);
  process.exitCode = 1;
});
