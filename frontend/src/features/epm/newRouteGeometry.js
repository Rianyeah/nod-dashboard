import { pointCoordinate, prepareReshape, toAnchors } from './routeEditing.js';

export function siteCoordinates(detail) {
  const lat = pointCoordinate(detail?.Latitude ?? detail?.latitude, 85);
  const lng = pointCoordinate(detail?.Longitude ?? detail?.longitude, 180);
  return lat === null || lng === null ? null : { lat, lng };
}

export function wizardAnchors(route, sites, rows) {
  const [first, ...rest] = rows;
  const end = rest.pop();
  const previousEnds = [route.anchors[0], route.anchors.at(-1)];
  const startsAndEnds = [first, end].map((row, index) => {
    const label = sites[index].site_id;
    const previous = previousEnds.find(anchor => anchor?.label === label);
    return { ...row, label, id: previous?.id || crypto.randomUUID() };
  });
  const usedIds = new Set(startsAndEnds.map(anchor => anchor.id));
  const middle = toAnchors(rest, route.anchors.slice(1, -1)).map((anchor, index) => {
    let id = rest[index].id || anchor.id;
    if (usedIds.has(id)) id = crypto.randomUUID();
    usedIds.add(id);
    return { ...anchor, id };
  });
  return [startsAndEnds[0], ...middle, startsAndEnds[1]];
}

export function applyWizardLine(route, sites, anchors, geometry, source) {
  const [first, last] = sites;
  const previousEndpoints = new Map([
    [route.start_site, route.points[0]],
    [route.end_site, route.points.at(-1)],
  ]);
  const next = prepareReshape({
    ...route,
    points: [
      previousEndpoints.get(first.site_id) || {},
      ...route.points.slice(1, -1),
      previousEndpoints.get(last.site_id) || {},
    ],
  }, anchors, geometry, source);
  // The measured line can stop short of a site. Keep the marker at the site so the
  // server preview reports the offset from the line's actual endpoint.
  return {
    ...next,
    points: next.points.map((point, index) => {
      const site = index === 0 ? first : index === next.points.length - 1 ? last : null;
      return site ? { ...point, lat: site.lat, lng: site.lng } : point;
    }),
  };
}

function distance(a, b) {
  const radians = Math.PI / 180;
  const [lngA, latA] = a;
  const [lngB, latB] = b;
  const h = Math.sin((latB - latA) * radians / 2) ** 2
    + Math.cos(latA * radians) * Math.cos(latB * radians) * Math.sin((lngB - lngA) * radians / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function checkGeoJsonDirection(geometry, sites) {
  const [start, end] = sites.map(site => [site.lng, site.lat]);
  const first = geometry.coordinates[0];
  const last = geometry.coordinates.at(-1);
  const forward = distance(start, first) + distance(end, last);
  const reverse = distance(start, last) + distance(end, first);
  if (Math.abs(forward - reverse) < 1) {
    throw Error('Arah GeoJSON belum dapat dipastikan. Periksa koordinat site dan ujung garis pada berkas.');
  }
  if (reverse < forward) {
    throw Error('Arah GeoJSON terbalik terhadap Site Awal dan Site Akhir. Urutkan ulang koordinat pada berkas, lalu impor kembali.');
  }
}
