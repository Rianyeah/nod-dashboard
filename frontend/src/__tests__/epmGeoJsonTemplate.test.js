import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildGeoJsonTemplate } from '../features/epm/geoJsonTemplate.js';
import { checkGeoJsonDirection } from '../features/epm/newRouteGeometry.js';
import { readLineString } from '../features/epm/routeEditing.js';

test('the downloaded template imports in the selected Site Awal to Site Akhir direction', () => {
  const sites = [{ lng: 112.5, lat: -7.5 }, { lng: 112.6, lat: -7.6 }];
  const template = buildGeoJsonTemplate(sites.map(({ lng, lat }) => [lng, lat]));
  const imported = readLineString(JSON.parse(JSON.stringify(template)));

  assert.deepEqual(imported, { type: 'LineString', coordinates: [[112.5, -7.5], [112.6, -7.6]] });
  assert.doesNotThrow(() => checkGeoJsonDirection(imported, sites));
  assert.equal(template.properties.contoh, undefined);
});

test('missing, invalid, or coincident endpoints produce a marked, valid example', () => {
  const start = [112.5, -7.5];

  for (const endpoints of [[], [start, undefined], [start, [112.6, -91]], [start, start]]) {
    const template = buildGeoJsonTemplate(endpoints);
    const imported = readLineString(JSON.parse(JSON.stringify(template)));

    assert.equal(template.properties.contoh, true);
    assert.match(template.properties.petunjuk, /ganti koordinat/i);
    assert.equal(imported.coordinates.length, 2);
    assert.notDeepEqual(imported.coordinates[0], imported.coordinates[1]);
  }
});
