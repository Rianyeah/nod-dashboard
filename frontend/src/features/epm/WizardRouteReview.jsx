import { distanceLabel } from './routeEditing';

const sources = {
  manual: 'Lintasan manual',
  road: 'Perkiraan mengikuti jalan',
  imported: 'Impor GeoJSON',
};

export default function WizardRouteReview({ route }) {
  return <div className="epm-stack">
    <dl className="epm-values epm-wizard-review-values">
      <div><dt>Nama jalur</dt><dd>{route.name}</dd></div>
      <div><dt>Site Awal → Site Akhir</dt><dd>{route.start_site} → {route.end_site}</dd></div>
      <div><dt>Panjang lintasan</dt><dd className="epm-wizard-length">{distanceLabel(route.length_m)}</dd></div>
      <div><dt>Sumber lintasan</dt><dd>{sources[route.source]}</dd></div>
      <div><dt>Verifikasi</dt><dd>{route.verification === 'field' ? 'Terverifikasi lapangan' : 'Belum diverifikasi lapangan'}</dd></div>
      {route.reference_distance && <div><dt>Acuan jarak lapangan</dt><dd>{route.reference_distance}</dd></div>}
    </dl>
    {route.source === 'road' && <p className="epm-note">Panjang di atas adalah perkiraan lintasan jalan. Panjang kabel as-built perlu konfirmasi lapangan.</p>}
    {route.anchors.length > 2 && <details className="epm-wizard-details">
      <summary>Urutan titik penentu lintasan · {route.anchors.length}</summary>
      <ol className="epm-wizard-details-content epm-wizard-anchor-list">
        {route.anchors.map(anchor => <li key={anchor.id}>{anchor.label}</li>)}
      </ol>
    </details>}
    <div className="epm-scroll"><table>
      <caption>Urutan titik dari Site Awal</caption>
      <thead><tr><th scope="col">Urutan</th><th scope="col">Titik</th><th scope="col">Jarak dari awal</th><th scope="col">Selisih dari lintasan</th></tr></thead>
      <tbody>{route.points.map((point, index) => <tr key={point.id}>
        <td>{index + 1}</td><th scope="row">{point.label}</th><td>{distanceLabel(point.station_m)}</td>
        <td>{Math.round(point.offset_m || 0)} m</td>
      </tr>)}</tbody>
    </table></div>
  </div>;
}
