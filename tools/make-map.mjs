import { readFile, writeFile, mkdir } from 'node:fs/promises';

const W = 1400;
const H = 820;

const CITIES = [
  ['atlanta', -84.388, 33.749, 0.7805523828, 0.3668687599],
  ['boston', -71.059, 42.36, 0.9451729102, 0.7935577643],
  ['calgary', -114.071, 51.05, 0.2347237793, 0.8714704143],
  ['charleston', -79.931, 32.777, 0.8719307227, 0.3564106925],
  ['chicago', -87.63, 41.878, 0.6839424414, 0.5964232694],
  ['dallas', -96.797, 32.777, 0.5545479688, 0.2209788331],
  ['denver', -104.99, 39.739, 0.3902761621, 0.4510562123],
  ['duluth', -92.1, 46.786, 0.5636160352, 0.6858397408],
  ['el-paso', -106.485, 31.761, 0.3777203906, 0.1854214246],
  ['helena', -112.039, 46.589, 0.3327287695, 0.6774732694],
  ['houston', -95.37, 29.76, 0.5953543164, 0.1629365344],
  ['kansas-city', -94.578, 39.099, 0.554896709, 0.4772013807],
  ['las-vegas', -115.139, 36.171, 0.2075195117, 0.335494631],
  ['little-rock', -92.29, 34.746, 0.623256084, 0.3443839136],
  ['los-angeles', -118.244, 34.052, 0.1447404883, 0.25026141],
  ['miami', -80.192, 25.762, 0.9036690039, 0.1252875007],
  ['montreal', -73.567, 45.502, 0.8754184863, 0.8777451728],
  ['nashville', -86.781, 36.163, 0.731026709, 0.4186361684],
  ['new-orleans', -90.072, 29.951, 0.6860350977, 0.1801923324],
  ['new-york', -74.006, 40.713, 0.8939033789, 0.683748101],
  ['oklahoma-city', -97.516, 35.468, 0.535365459, 0.3501359195],
  ['omaha', -95.934, 41.257, 0.5346679102, 0.5514536354],
  ['phoenix', -112.074, 33.448, 0.2615792188, 0.2403262562],
  ['pittsburgh', -79.996, 40.441, 0.8115931152, 0.6178623031],
  ['portland', -122.679, 45.515, 0.0823102666, 0.6905459195],
  ['raleigh', -78.639, 35.78, 0.8447265039, 0.452101981],
  ['st-louis', -90.199, 38.627, 0.6382532715, 0.4745868712],
  ['salt-lake-city', -111.891, 40.761, 0.2626255469, 0.4965488477],
  ['san-francisco', -122.419, 37.775, 0.068359375, 0.4024262855],
  ['santa-fe', -105.938, 35.687, 0.3829519727, 0.3182388331],
  ['sault-ste-marie', -84.346, 46.495, 0.6884765039, 0.782576798],
  ['seattle', -122.332, 47.606, 0.1035853809, 0.7668897701],
  ['toronto', -79.383, 43.653, 0.7952008203, 0.7517255095],
  ['vancouver', -123.121, 49.283, 0.1081194238, 0.8458481596],
  ['washington', -77.037, 38.907, 0.9015763965, 0.5509306779],
  ['winnipeg', -97.138, 49.895, 0.4534040137, 0.8552603411],
];

const LON0 = -95;
const LAT0 = 40;
const LONK = 30;
const LATK = 15;
const features = (lon, lat) => {
  const u = (lon - LON0) / LONK;
  const v = (lat - LAT0) / LATK;
  return [u, v, u * u, v * v, u * v, 1];
};

function solveLinear(matrix, vector) {
  const n = vector.length;
  const a = matrix.map((row, i) => [...row, vector[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    }
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const div = a[col][col];
    if (Math.abs(div) < 1e-12) throw new Error('singolare');
    for (let j = col; j <= n; j++) a[col][j] /= div;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = a[row][col];
      for (let j = col; j <= n; j++) a[row][j] -= factor * a[col][j];
    }
  }
  return a.map((row) => row[n]);
}

function fit(rows, coordinateIndex) {
  const n = 6;
  const normal = Array.from({ length: n }, () => new Array(n).fill(0));
  const rhs = new Array(n).fill(0);
  for (const row of rows) {
    const f = features(row[0], row[1]);
    const target = row[coordinateIndex];
    for (let r = 0; r < n; r++) {
      rhs[r] += f[r] * target;
      for (let c = 0; c < n; c++) normal[r][c] += f[r] * f[c];
    }
  }
  return solveLinear(normal, rhs);
}

const rows = CITIES.map(([, lon, lat, nx, ny]) => [lon, lat, nx * W, ny * H]);
const cx = fit(rows, 2);
const cy = fit(rows, 3);

const project = (lon, lat) => {
  const f = features(lon, lat);
  let x = 0;
  let y = 0;
  for (let i = 0; i < f.length; i++) {
    x += cx[i] * f[i];
    y += cy[i] * f[i];
  }
  return [x, y];
};

let maxError = 0;
let sumError = 0;
for (const [id, lon, lat, nx, ny] of CITIES) {
  const [px, py] = project(lon, lat);
  const error = Math.hypot(px - nx * W, py - ny * H);
  maxError = Math.max(maxError, error);
  sumError += error;
}
console.log('coeff x', cx.map((n) => n.toFixed(4)));
console.log('coeff y', cy.map((n) => n.toFixed(4)));
console.log('errore medio px', (sumError / CITIES.length).toFixed(1), 'max', maxError.toFixed(1));

const countries = JSON.parse(await readFile('countries.geojson', 'utf8'));
const states = JSON.parse(await readFile('states.geojson', 'utf8'));
const lakes = JSON.parse(await readFile('lakes.geojson', 'utf8'));

function ringPath(ring) {
  let points = [];
  for (const [lon, lat] of ring) {
    const [x, y] = project(lon, lat);
    points.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
  }
  points = points.filter(
    (point, index) =>
      index === 0 ||
      point[0] !== points[index - 1][0] ||
      point[1] !== points[index - 1][1],
  );
  if (points.length < 3) return '';
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  if (
    Math.max(...xs) < -400 ||
    Math.min(...xs) > W + 400 ||
    Math.max(...ys) < -400 ||
    Math.min(...ys) > H + 400
  ) {
    return '';
  }
  return (
    `M${points[0][0]} ${points[0][1]}` +
    points
      .slice(1)
      .map(([x, y]) => `L${x} ${y}`)
      .join('') +
    'Z'
  );
}

function geometryPaths(geometry) {
  const polygons =
    geometry.type === 'Polygon'
      ? [geometry.coordinates]
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates
        : [];
  const parts = [];
  for (const polygon of polygons) {
    for (const ring of polygon) {
      const path = ringPath(ring);
      if (path) parts.push(path);
    }
  }
  return parts.join('');
}

const land = countries.features
  .filter((f) => ['USA', 'CAN', 'MEX'].includes(f.properties.ADM0_A3))
  .map((f) => geometryPaths(f.geometry))
  .join('');

const usStates = states.features
  .filter((f) => f.properties.adm0_a3 === 'USA')
  .map((f) => geometryPaths(f.geometry))
  .join('');

const lakeNames = new Set([
  'Lake Superior',
  'Lake Michigan',
  'Lake Huron',
  'Lake Erie',
  'Lake Ontario',
  'Great Salt Lake',
  'Lake Winnipeg',
  'Lake Okeechobee',
  'Lake Champlain',
]);
const lakePath = lakes.features
  .filter((f) => lakeNames.has(f.properties.name))
  .map((f) => geometryPaths(f.geometry))
  .join('');

console.log(
  'land chars',
  land.length,
  'states chars',
  usStates.length,
  'lakes chars',
  lakePath.length,
);

await mkdir('/home/enrico/Documents/ticket-to-ride/src/client/js', { recursive: true });
const art = `// Generato da Natural Earth (public domain) e proiettato sulle coordinate del tabellone.
// Non modificare a mano: rigenerare con tools/make-map.mjs.
export const LAND_PATH = ${JSON.stringify(land)};
export const STATES_PATH = ${JSON.stringify(usStates)};
export const LAKES_PATH = ${JSON.stringify(lakePath)};
`;
await writeFile('/home/enrico/Documents/ticket-to-ride/src/client/js/map-art.js', art);
console.log('scritto map-art.js');

// Debug SVG con tratte e città per controllare l'allineamento.
const { ROUTES } = await import('/home/enrico/Documents/ticket-to-ride/src/engine/data.js');
const cityPos = new Map(CITIES.map(([id, , , nx, ny]) => [id, [nx * W, ny * H]]));
const routeLines = ROUTES.map((route) => {
  const [x1, y1] = cityPos.get(route.a);
  const [x2, y2] = cityPos.get(route.b);
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${route.color === 'grey' ? '#777' : route.color}" stroke-width="6" opacity=".6"/><text x="${mx}" y="${my}" font-size="11" fill="#333">${route.length}</text>`;
}).join('');
const cityDots = CITIES.map(([id, , , nx, ny]) => {
  const x = nx * W;
  const y = ny * H;
  return `<circle cx="${x}" cy="${y}" r="7" fill="#1b2a2a"/><text x="${x + 10}" y="${y + 4}" font-size="14" font-weight="bold" fill="#1b2a2a" stroke="#f6eeda" stroke-width="3" paint-order="stroke">${id}</text>`;
}).join('');
const debug = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="#123c40"/>
<path d="${land}" fill="#e8d9b5" stroke="#8a7a57" stroke-width="2"/>
<path d="${usStates}" fill="none" stroke="#8a7a57" stroke-opacity=".25" stroke-width="1"/>
<path d="${lakePath}" fill="#123c40" stroke="#8a7a57" stroke-width="1"/>
${routeLines}
${cityDots}
</svg>`;
await writeFile('/tmp/opencode/ttr-map/debug.svg', debug);
console.log('scritto debug.svg');
