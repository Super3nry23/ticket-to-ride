// Carica le città Europa dalle coordinate geografiche verificate.
//
// La proiezione restituisce coordinate normalizzate con la latitudine crescente
// verso l'alto: la stessa convenzione usata dai dati di gioco (y-up), prima del
// rilassamento e dell'espansione calcolati da tools/europe-layout.mjs.

import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { project } from './europe-projection.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(HERE, 'data');

const CITY_NAMES = {
  Warzawa: 'Warszawa',
  Danzic: 'Danzig',
  Khobenhaven: 'Kobenhavn',
};

// Sofia nel CSV è troppo vicina ad Atene: il tabellone usa la posizione reale
// della città bulgara per separare i due nodi.
const SOFIA = { lon: 23.3219, lat: 42.6977 };

function parseCsv(text) {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const columns = header.split(',');
  return lines.map((line) => {
    const values = line.split(',');
    return Object.fromEntries(columns.map((column, index) => [column, values[index]]));
  });
}

export function cityName(name) {
  return CITY_NAMES[name] ?? name;
}

export function citySlug(name) {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export async function loadProjectedCities() {
  const rows = parseCsv(await readFile(join(DATA_DIR, 'europe-cities.csv'), 'utf8'));
  return rows.map((row) => {
    const name = cityName(row.City);
    const lon = name === 'Sofia' ? SOFIA.lon : Number(row.Longitude);
    const lat = name === 'Sofia' ? SOFIA.lat : Number(row.Latitude);
    const { x, y } = project(lon, lat);
    return { id: citySlug(name), name, x, y };
  });
}
