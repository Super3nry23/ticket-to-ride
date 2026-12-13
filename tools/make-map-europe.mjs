// Genera src/client/js/map-art-europe.js dalla cartografia Natural Earth (dominio pubblico).
// Esecuzione: node tools/make-map-europe.mjs
// I GeoJSON scaricati restano in tools/.cache/ e non vengono committati.

import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BOARD, project } from './europe-projection.mjs';
import { EUROPE } from '../src/engine/games/europe.js';
import { loadProjectedCities } from './europe-cities.mjs';
import { checkFolds, createTps } from './thin-plate-spline.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = join(HERE, '.cache');
const OUTPUT = join(HERE, '..', 'src', 'client', 'js', 'map-art-europe.js');

// Repository ufficiale dei vettori Natural Earth. Il percorso naciscdn è quello
// indicato dal piano; se non esiste si usa il repository storico ufficiale.
const SOURCE_BASES = [
  'https://raw.githubusercontent.com/naciscdn/natural-earth-vector/master/geojson',
  'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson',
];

const DATASETS = {
  land: 'ne_50m_land.geojson',
  lakes: 'ne_50m_lakes.geojson',
  borders: 'ne_50m_admin_0_boundary_lines_land.geojson',
};

const WIDTH = BOARD.width;
const HEIGHT = BOARD.height;
const MARGIN = 2;
const TOLERANCE = 0.35;

const MIN_X = -MARGIN;
const MAX_X = WIDTH + MARGIN;
const MIN_Y = -MARGIN;
const MAX_Y = HEIGHT + MARGIN;

const round1 = (value) => {
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
};

async function exists(path) {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

// La mappa deve seguire le città spostate dal rilassamento e dall'espansione:
// una thin-plate spline esatta deforma la cartografia in modo che ogni città
// proiettata finisca sulla propria coordinata di gioco.
const projectedById = new Map(
  (await loadProjectedCities()).map((city) => [city.id, city]),
);
const controls = EUROPE.cities.map((city) => {
  const source = projectedById.get(city.id);
  if (!source) throw new Error(`città senza proiezione: ${city.id}`);
  return {
    id: city.id,
    fromX: source.x * WIDTH,
    fromY: source.y * HEIGHT,
    toX: city.x * WIDTH,
    toY: city.y * HEIGHT,
  };
});
const tps = createTps(controls);

const folds = checkFolds(tps, { width: WIDTH, height: HEIGHT, step: 4 });
if (folds.negative > 0 || !(folds.minDet > 0)) {
  throw new Error(
    `mappa piegata: determinante minimo ${folds.minDet} a ${JSON.stringify(folds.at)}`,
  );
}
console.log('tps', JSON.stringify(folds));

async function loadDataset(name) {
  const cachePath = join(CACHE_DIR, name);
  if (await exists(cachePath)) {
    try {
      return JSON.parse(await readFile(cachePath, 'utf8'));
    } catch {
      console.warn(`Cache illeggibile per ${name}: riscarico.`);
    }
  }

  await mkdir(CACHE_DIR, { recursive: true });
  let lastError;
  for (const base of SOURCE_BASES) {
    const url = `${base}/${name}`;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      const data = JSON.parse(text);
      await writeFile(cachePath, text);
      return data;
    } catch (error) {
      lastError = error;
      console.warn(`Download fallito da ${url}: ${error.message}`);
    }
  }
  throw new Error(`Impossibile scaricare ${name}: ${lastError?.message}`);
}

function toPixels(coordinates) {
  const points = [];
  for (const [lon, lat] of coordinates) {
    const { x, y } = project(lon, lat);
    const { x: px, y: py } = tps.warp(x * WIDTH, y * HEIGHT);
    if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
    const previous = points[points.length - 1];
    if (!previous || previous[0] !== px || previous[1] !== py) points.push([px, py]);
  }
  return points;
}

function outside(points) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  return maxX < MIN_X || minX > MAX_X || maxY < MIN_Y || minY > MAX_Y;
}

function clipPolygon(points) {
  let output = points;
  const edges = [
    {
      inside: ([x]) => x >= MIN_X,
      intersect: (a, b) => [MIN_X, a[1] + ((b[1] - a[1]) * (MIN_X - a[0])) / (b[0] - a[0])],
    },
    {
      inside: ([x]) => x <= MAX_X,
      intersect: (a, b) => [MAX_X, a[1] + ((b[1] - a[1]) * (MAX_X - a[0])) / (b[0] - a[0])],
    },
    {
      inside: ([, y]) => y >= MIN_Y,
      intersect: (a, b) => [a[0] + ((b[0] - a[0]) * (MIN_Y - a[1])) / (b[1] - a[1]), MIN_Y],
    },
    {
      inside: ([, y]) => y <= MAX_Y,
      intersect: (a, b) => [a[0] + ((b[0] - a[0]) * (MAX_Y - a[1])) / (b[1] - a[1]), MAX_Y],
    },
  ];

  for (const edge of edges) {
    if (!output.length) break;
    const input = output;
    output = [];
    let previous = input[input.length - 1];
    let previousInside = edge.inside(previous);
    for (const current of input) {
      const currentInside = edge.inside(current);
      if (currentInside) {
        if (!previousInside) output.push(edge.intersect(previous, current));
        output.push(current);
      } else if (previousInside) {
        output.push(edge.intersect(previous, current));
      }
      previous = current;
      previousInside = currentInside;
    }
  }
  return output;
}

function clipSegment(a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  let start = 0;
  let end = 1;
  const sides = [
    [-dx, a[0] - MIN_X],
    [dx, MAX_X - a[0]],
    [-dy, a[1] - MIN_Y],
    [dy, MAX_Y - a[1]],
  ];
  for (const [p, q] of sides) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const ratio = q / p;
    if (p < 0) {
      if (ratio > end) return null;
      if (ratio > start) start = ratio;
    } else {
      if (ratio < start) return null;
      if (ratio < end) end = ratio;
    }
  }
  return [
    [a[0] + start * dx, a[1] + start * dy],
    [a[0] + end * dx, a[1] + end * dy],
  ];
}

function simplify(points, tolerance) {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  const toleranceSquared = tolerance * tolerance;

  while (stack.length) {
    const [start, end] = stack.pop();
    const [x1, y1] = points[start];
    const [x2, y2] = points[end];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lengthSquared = dx * dx + dy * dy;
    let farthest = -1;
    let index = -1;
    for (let i = start + 1; i < end; i++) {
      const [x, y] = points[i];
      let distance;
      if (lengthSquared === 0) {
        distance = (x - x1) ** 2 + (y - y1) ** 2;
      } else {
        const offset = ((x - x1) * dx + (y - y1) * dy) / lengthSquared;
        const px = x1 + offset * dx;
        const py = y1 + offset * dy;
        distance = (x - px) ** 2 + (y - py) ** 2;
      }
      if (distance > farthest) {
        farthest = distance;
        index = i;
      }
    }
    if (farthest > toleranceSquared && index > 0) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }

  return points.filter((_, index) => keep[index]);
}

function pathFromRing(points) {
  const simplified = simplify(points, TOLERANCE);
  if (simplified.length < 3) return '';
  return `M${simplified
    .map(([x, y], index) => `${index === 0 ? '' : 'L'}${round1(x)} ${round1(y)}`)
    .join('')}Z`;
}

function pathFromLine(points) {
  const simplified = simplify(points, TOLERANCE);
  if (simplified.length < 2) return '';
  return `M${simplified
    .map(([x, y], index) => `${index === 0 ? '' : 'L'}${round1(x)} ${round1(y)}`)
    .join('')}`;
}

function polygonPaths(geometry) {
  const polygons =
    geometry.type === 'Polygon'
      ? [geometry.coordinates]
      : geometry.type === 'MultiPolygon'
        ? geometry.coordinates
        : [];
  const paths = [];
  for (const polygon of polygons) {
    for (const ring of polygon) {
      const points = toPixels(ring);
      if (!points || points.length < 3 || outside(points)) continue;
      const path = pathFromRing(clipPolygon(points));
      if (path) paths.push(path);
    }
  }
  return paths.join('');
}

function linePaths(geometry) {
  const lines =
    geometry.type === 'LineString'
      ? [geometry.coordinates]
      : geometry.type === 'MultiLineString'
        ? geometry.coordinates
        : [];
  const paths = [];
  for (const line of lines) {
    const points = toPixels(line);
    if (!points || points.length < 2 || outside(points)) continue;

    let current = null;
    for (let index = 1; index < points.length; index++) {
      const clipped = clipSegment(points[index - 1], points[index]);
      if (!clipped) {
        if (current && current.length >= 2) paths.push(pathFromLine(current));
        current = null;
        continue;
      }
      const [start, end] = clipped;
      const last = current?.[current.length - 1];
      if (!last || last[0] !== start[0] || last[1] !== start[1]) {
        if (current && current.length >= 2) paths.push(pathFromLine(current));
        current = [start];
      }
      current.push(end);
    }
    if (current && current.length >= 2) paths.push(pathFromLine(current));
  }
  return paths.filter(Boolean).join('');
}

const land = (await loadDataset(DATASETS.land)).features
  .map((feature) => polygonPaths(feature.geometry))
  .join('');
const lakes = (await loadDataset(DATASETS.lakes)).features
  .map((feature) => polygonPaths(feature.geometry))
  .join('');
const borders = (await loadDataset(DATASETS.borders)).features
  .map((feature) => linePaths(feature.geometry))
  .join('');

for (const [name, path] of [
  ['land', land],
  ['lakes', lakes],
  ['borders', borders],
]) {
  if (!path.startsWith('M')) throw new Error(`percorso ${name} vuoto o non valido`);
  if (path.includes('NaN')) throw new Error(`percorso ${name} contiene NaN`);
}

console.log('land', land.length, 'lakes', lakes.length, 'borders', borders.length);

const artHash = createHash('sha256')
  .update(`${land}|${lakes}|${borders}`)
  .digest('hex');

const warpLines = controls
  .map(
    ({ id, fromX, fromY, toX, toY }) =>
      `  { id: ${JSON.stringify(id)}, fromX: ${round1(fromX)}, fromY: ${round1(fromY)}, toX: ${round1(toX)}, toY: ${round1(toY)} },`,
  )
  .join('\n');

const module = `// Generato da tools/make-map-europe.mjs dalla cartografia Natural Earth (dominio pubblico).
// Non modificare a mano: rigenerare con node tools/make-map-europe.mjs.
export const LAND_PATH = ${JSON.stringify(land)};
export const LAKES_PATH = ${JSON.stringify(lakes)};
export const BORDERS_PATH = ${JSON.stringify(borders)};
export const MAP_WARP = [
${warpLines}
];
export const MAP_ART_HASH = ${JSON.stringify(artHash)};
`;

await writeFile(OUTPUT, module);
console.log('scritto map-art-europe.js');
