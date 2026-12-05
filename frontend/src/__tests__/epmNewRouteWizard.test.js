import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blankRoute } from '../features/epm/routeEditing.js';
import { applyWizardLine, checkGeoJsonDirection, wizardAnchors } from '../features/epm/newRouteGeometry.js';

const sites = [
  { site_id: 'PSN053', lat: -7.5, lng: 112.5 },
  { site_id: 'EPM139', lat: -7.6, lng: 112.6 },
];
const rows = [
  { label: 'Nama dari file', lat: -7.501, lng: 112.501 },
  { label: 'Belokan 1', lat: -7.55, lng: 112.55 },
  { label: 'Nama lain dari file', lat: -7.602, lng: 112.602 },
];
const importedLine = { type: 'LineString', coordinates: [[112.501, -7.501], [112.55, -7.55], [112.602, -7.602]] };

test('manual rows retain their order while selected sites own their labels and marker coordinates', () => {
  const draft = { ...blankRoute(), name: 'Nama yang dipilih pengguna' };
  const anchors = wizardAnchors(draft, sites, rows);
  const result = applyWizardLine(draft, sites, anchors, importedLine, 'manual');
  assert.deepEqual([result.start_site, result.end_site], ['PSN053', 'EPM139']);
  assert.deepEqual(result.anchors.map(anchor => anchor.label), ['PSN053', 'Belokan 1', 'EPM139']);
  assert.deepEqual(result.geometry.coordinates, [[112.501, -7.501], [112.55, -7.55], [112.602, -7.602]]);
  assert.deepEqual(result.points.map(point => [point.lng, point.lat]), [[112.5, -7.5], [112.6, -7.6]]);
  assert.equal(result.name, 'Nama yang dipilih pengguna');
});

test('reapplying a line preserves an existing operational point and the endpoint identities', () => {
  const draft = blankRoute();
  const original = applyWizardLine(draft, sites, wizardAnchors(draft, sites, rows), importedLine, 'manual');
  original.points.splice(1, 0, { id: 'tipus', label: 'Titik putus', type: 'tipus', lat: -7.55, lng: 112.55 });
  const redrawn = applyWizardLine(original, sites, wizardAnchors(original, sites, rows), importedLine, 'road');
  assert.deepEqual(redrawn.points.map(point => point.id), [original.points[0].id, 'tipus', original.points[2].id]);
  assert.deepEqual(redrawn.anchors.map(anchor => anchor.id), original.anchors.map(anchor => anchor.id));
  assert.equal(redrawn.verification, 'pending');
});

test('changing a site gives its endpoint a new ID so an existing photo cannot move silently', () => {
  const draft = blankRoute();
  const original = applyWizardLine(draft, sites, wizardAnchors(draft, sites, rows), importedLine, 'manual');
  const nextSites = [sites[0], { ...sites[1], site_id: 'EPM140' }];
  const changed = applyWizardLine(original, nextSites, wizardAnchors(original, nextSites, rows), importedLine, 'manual');
  assert.equal(changed.points[0].id, original.points[0].id);
  assert.notEqual(changed.points[1].id, original.points[1].id);
});

test('GeoJSON pointing the other way must be corrected before it can replace the applied line', () => {
  assert.doesNotThrow(() => checkGeoJsonDirection(importedLine, sites));
  assert.throws(() => checkGeoJsonDirection({
    ...importedLine, coordinates: [[112.602, -7.602], [112.55, -7.55], [112.501, -7.501]],
  }, sites), /terbalik/i);
  assert.throws(() => checkGeoJsonDirection({
    ...importedLine, coordinates: [[112.55, -7.55], [112.501, -7.501], [112.55, -7.55]],
  }, sites), /belum dapat dipastikan/i);
});
