import { Download } from 'lucide-react';
import { triggerBlobDownload } from '../../utils/downloadFile';
import { buildGeoJsonTemplate } from './geoJsonTemplate';

export default function GeoJsonImportControls({ endpoints, children }) {
  const template = buildGeoJsonTemplate(endpoints);
  const filename = template.properties.contoh ? 'template-jalur-contoh.geojson' : 'template-jalur.geojson';

  function downloadTemplate() {
    const blob = new Blob([JSON.stringify(template, null, 2) + '\n'], { type: 'application/geo+json' });
    triggerBlobDownload(blob, filename);
  }

  return <div className="epm-stack">
    <p className="epm-muted">
      Gunakan satu LineString dari Site Awal ke Site Akhir. Sisipkan titik belok di antara kedua ujung dengan format [bujur, lintang].
      {template.properties.contoh && ` ${template.properties.petunjuk}`}
    </p>
    <div className="epm-row">
      <button type="button" onClick={downloadTemplate}><Download size={15} aria-hidden="true"/>Unduh template GeoJSON</button>
      {children}
    </div>
  </div>;
}
