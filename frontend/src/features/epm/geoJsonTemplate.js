import { pointCoordinate } from './routeEditing.js';

export function buildGeoJsonTemplate([start, end] = []) {
  const coordinates = [start, end].map(position => [
    pointCoordinate(position?.[0], 180),
    pointCoordinate(position?.[1], 85),
  ]);
  const [first, last] = coordinates;
  const useSample = first.includes(null) || last.includes(null)
    || (first[0] === last[0] && first[1] === last[1]);

  return {
    type: 'Feature',
    properties: useSample ? {
      contoh: true,
      petunjuk: 'Ganti koordinat contoh dengan koordinat Site Awal dan Site Akhir sebelum impor.',
    } : {},
    geometry: {
      type: 'LineString',
      coordinates: useSample ? [[112.770, -7.840], [112.780, -7.845]] : coordinates,
    },
  };
}
