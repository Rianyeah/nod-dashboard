import { useRef } from 'react';
import { FileUp, Pencil, Undo2 } from 'lucide-react';
import GeoJsonImportControls from './GeoJsonImportControls';
import { checkGeoJsonDirection } from './newRouteGeometry';

const lineModes = [
  ['map', 'Gambar di peta'],
  ['manual', 'Koordinat manual'],
  ['imported', 'Impor GeoJSON'],
];

export default function WizardLineControls({
  mode, onModeChange, canPick, sites, sitesReady, picking, onTogglePicking, bends, onUndo,
  coordinatesText, onTextChange, imported, onReadFile, busy, onApply,
}) {
  const fileInput = useRef(null);
  let directionIssue = '';
  if (mode === 'imported' && sitesReady && imported) {
    try { checkGeoJsonDirection(imported.geometry, sites); }
    catch (error) { directionIssue = error.message; }
  }
  return <div className="epm-stack">
    <div className="epm-wizard-modes" role="group" aria-label="Cara membuat lintasan">
      {lineModes.map(([value, label]) => <button type="button" key={value} aria-pressed={mode === value}
        onClick={() => onModeChange(value)}>{label}</button>)}
    </div>
    {mode === 'map' && <>
      <p className="epm-muted">{canPick
        ? 'Tambahkan belokan sesuai urutan kabel dari Site Awal ke Site Akhir.'
        : 'Gambar di peta membutuhkan peta jalan atau satelit yang siap. Koordinat manual dan GeoJSON tetap dapat digunakan.'}</p>
      <div className="epm-row">
        <button type="button" disabled={!canPick} aria-pressed={picking && canPick} onClick={onTogglePicking}>
          <Pencil size={15} aria-hidden="true"/>{picking && canPick ? 'Selesai menambah belokan' : 'Mulai gambar'}
        </button>
        <button type="button" disabled={!bends.length} onClick={onUndo}><Undo2 size={15} aria-hidden="true"/>Urungkan belokan</button>
        <span className="epm-muted" role="status">{bends.length} belokan</span>
      </div>
    </>}
    {mode === 'manual' && <label>Titik penentu lintasan
      <span>Format per baris: Label;Lintang;Bujur. Susun dari Site Awal ke Site Akhir.</span>
      <textarea rows="5" spellCheck={false} value={coordinatesText} onChange={event => onTextChange(event.target.value)}/>
    </label>}
    {mode === 'imported' && <div className="epm-stack">
      <GeoJsonImportControls endpoints={sitesReady ? sites.map(({ lng, lat }) => [lng, lat]) : []}>
        <button type="button" onClick={() => fileInput.current.click()}><FileUp size={15} aria-hidden="true"/>Pilih berkas GeoJSON</button>
        <input ref={fileInput} type="file" hidden aria-label="Pilih berkas GeoJSON"
          accept=".geojson,.json,application/geo+json,application/json" onChange={event => {
            const file = event.target.files[0];
            event.target.value = '';
            if (file) onReadFile(file);
          }}/>
        {imported && <span className="epm-muted">{imported.name} · {imported.geometry.coordinates.length} koordinat</span>}
      </GeoJsonImportControls>
      {imported && <dl className="epm-values epm-wizard-review-values" aria-label="Ujung lintasan GeoJSON">
        {[[0, 'Ujung awal berkas'], [1, 'Ujung akhir berkas']].map(([index, label]) => {
          const [lng, lat] = imported.geometry.coordinates.at(index === 0 ? 0 : -1);
          return <div key={label}>
            <dt>{label} {'·'} {index === 0 ? 'Site Awal' : 'Site Akhir'} {sites[index]?.site_id}</dt>
            <dd>Lintang {lat}, bujur {lng}</dd>
          </div>;
        })}
      </dl>}
      {directionIssue && <p className="epm-wizard-message" role="alert">{directionIssue}</p>}
    </div>}
    <div className="epm-row">
      <button type="button" disabled={!sitesReady || (mode === 'imported' ? !imported || !!directionIssue : mode === 'map' && !canPick && !bends.length)}
        onClick={() => onApply(mode)}>{mode === 'imported' ? 'Terapkan GeoJSON' : 'Terapkan lintasan'}</button>
      {mode !== 'imported' && <button type="button" disabled={!sitesReady} onClick={() => onApply('road')}>
        {busy === 'road' ? 'Menghitung…' : 'Perkiraan mengikuti jalan'}
      </button>}
    </div>
  </div>;
}
