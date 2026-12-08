// Regenerates feed.xml and feed.csv from products-data.js
// Usage: node build-feed.js
const fs = require('fs');
const vm = require('vm');
const src = fs.readFileSync('./products-data.js', 'utf8');
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(src + '\nthis.PRODUCTS = PRODUCTS;', sandbox);
const PRODUCTS = sandbox.PRODUCTS;

const BASE_URL = 'https://gemmines2.github.io/gemmines2-website/';

// Must exactly match the label name of your Return Policy in
// Merchant Center -> Tools -> Return and refund policies.
const RETURN_POLICY_LABEL = 'default';

// Shipping: leave this list EMPTY to use the shipping settings saved in your
// Merchant Center account (recommended). Anything listed here is written into
// the feed per product and OVERRIDES the account settings for those countries.
// Example: const SHIP_TO = ['US', 'GB', 'DE', 'FR'];
const SHIP_TO = [];

function escapeXML(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getCondition() { return 'new'; }
function getAvailability(p) { return (p.status === 'sold') ? 'out_of_stock' : 'in_stock'; }
function getGoogleCategory(p) {
  if (p.type === 'jewelry') return 'Apparel &amp; Accessories &gt; Jewelry';
  return 'Arts &amp; Entertainment &gt; Hobbies &amp; Creative Arts &gt; Collectibles &gt; Gemstones';
}
// Only say "unheated" or "heated" when the data says so. Anything else is left blank
// instead of being guessed.
function getTreatment(p) {
  const t = String(p.treatment || '').toLowerCase();
  if (t === 'unheated') return 'Unheated Untreated';
  if (t === 'heated') return 'Heat Treated';
  return '';
}
function buildTitle(p) {
  let title = p.name || '';
  if (title.length > 150) title = title.substring(0, 147) + '...';
  return title;
}
function buildDescription(p) {
  let desc = p.description || '';
  desc = desc.replace(/#\w+/g, '').trim();
  if (desc.length > 5000) desc = desc.substring(0, 4997) + '...';
  if (!desc) desc = `Natural ${p.gemType || 'gemstone'} from ${p.origin || 'Pakistan'}. ${p.treatment === 'unheated' ? 'Unheated and untreated.' : p.treatment === 'heated' ? 'Heat treated.' : ''} ${p.weight ? p.weight + ' carats.' : ''} ${p.clarity || ''}`.replace(/\s+/g, ' ').trim();
  return desc;
}
function getImageURL(p) {
  const img = (p.images && p.images[0]) || p.image || '';
  if (!img) return '';
  if (img.startsWith('http')) return img;
  return BASE_URL + img;
}

const active = PRODUCTS.filter(p => p.status !== 'sold' && p.status !== 'draft');
let skipped = [];
let warnings = [];

function shippingXML() {
  return SHIP_TO.map(c => `
      <g:shipping>
        <g:country>${c}</g:country>
        <g:service>Standard</g:service>
        <g:price>0 USD</g:price>
      </g:shipping>`).join('');
}

let xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>Gemmines2 — Natural Certified Gemstones</title>
    <link>${BASE_URL}</link>
    <description>Natural gemstones from Pakistan and Sri Lanka. Ethically sourced, worldwide shipping.</description>
`;

const headers = ['id','title','description','link','image_link','price','availability','condition','brand','google_product_category','mpn','color','material','identifier_exists','return_policy_label'];
let csv = headers.join('\t') + '\n';

active.forEach(p => {
  const imageURL = getImageURL(p);
  if (!imageURL || !p.price) { skipped.push(p.id + ' (missing image or price)'); return; }

  // Data checks: report problems, never change the data
  const name = String(p.name || '').toLowerCase();
  const nameSaysUnheated = /unheated|untreated/.test(name);
  const nameSaysHeated = /(^|[^n])heated|heat treated|heat-treated/.test(name);
  const t = String(p.treatment || '').toLowerCase();
  if (t !== 'unheated' && t !== 'heated') warnings.push(`${p.id}: treatment is "${p.treatment || ''}" (not unheated/heated), so no treatment is sent`);
  if (nameSaysHeated && t === 'unheated') warnings.push(`${p.id}: title says heated but treatment field says unheated`);
  if (nameSaysUnheated && t === 'heated') warnings.push(`${p.id}: title says unheated but treatment field says heated`);
  if (!(Number(p.weight) > 0)) warnings.push(`${p.id}: weight is missing or 0`);
  if (/[a-z,]$/i.test(String(p.description || '').trim())) warnings.push(`${p.id}: description may end mid-sentence`);

  const productURL = `${BASE_URL}product/${encodeURIComponent(p.id)}.html`;
  const title = escapeXML(buildTitle(p));
  const desc = escapeXML(buildDescription(p));
  const price = Number(p.price).toFixed(2);
  const weight = Number(p.weight) > 0 ? `${p.weight} ct` : '';
  const condition = getCondition(p);
  const availability = getAvailability(p);
  const category = getGoogleCategory(p);
  const brand = 'Gemmines2';
  const treatment = getTreatment(p);

  xml += `
    <item>
      <g:id>${escapeXML(p.id)}</g:id>
      <g:title>${title}</g:title>
      <g:description>${desc}</g:description>
      <g:link>${productURL}</g:link>
      <g:image_link>${escapeXML(imageURL)}</g:image_link>
      <g:price>${price} USD</g:price>
      <g:availability>${availability}</g:availability>
      <g:condition>${condition}</g:condition>
      <g:brand>${brand}</g:brand>
      <g:google_product_category>${category}</g:google_product_category>
      <g:product_type>${escapeXML(p.gemType || p.type || 'Gemstone')}</g:product_type>
      <g:mpn>${escapeXML(p.id)}</g:mpn>${shippingXML()}
      <g:identifier_exists>false</g:identifier_exists>
      <g:return_policy_label>${RETURN_POLICY_LABEL}</g:return_policy_label>${p.origin ? `
      <g:material>${escapeXML(p.origin)} Origin${weight ? ' — ' + weight : ''}</g:material>` : ''}${p.color ? `
      <g:color>${escapeXML(p.color)}</g:color>` : ''}${treatment ? `
      <g:pattern>${escapeXML(treatment)}</g:pattern>` : ''}${p.images && p.images[1] ? `
      <g:additional_image_link>${escapeXML(BASE_URL + p.images[1])}</g:additional_image_link>` : ''}
    </item>`;

  const csvDesc = buildDescription(p).replace(/\t/g, ' ').replace(/\n/g, ' ');
  const csvTitle = buildTitle(p).replace(/\t/g, ' ');
  const csvPrice = Number(p.price).toFixed(2) + ' USD';
  const csvMaterial = `${p.origin || 'Pakistan'} Origin${weight ? ' ' + weight : ''}${treatment ? ' — ' + treatment : ''}`;
  const row = [p.id, csvTitle, csvDesc, productURL, imageURL, csvPrice, availability, condition, brand,
    'Arts & Entertainment > Hobbies & Creative Arts > Collectibles > Gemstones', p.id, p.color || '', csvMaterial, 'false', RETURN_POLICY_LABEL];
  csv += row.join('\t') + '\n';
});

xml += `
  </channel>
</rss>`;

fs.writeFileSync('feed.xml', xml);
fs.writeFileSync('feed.csv', csv);

console.log('Total products in data file:', PRODUCTS.length);
console.log('Active (non-sold/draft):', active.length);
console.log('Included in feed:', active.length - skipped.length);
if (skipped.length) console.log('Skipped (missing image/price):', skipped);
if (warnings.length) { console.log('\nPlease check these in your data (' + warnings.length + '):'); warnings.forEach(w => console.log(' - ' + w)); }
