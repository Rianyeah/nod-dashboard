import { useId, useState } from 'react';
import { POINT_TYPES } from './routeEditing';

const operationalTypes = ['tipus', 'sambungan', 'lainnya'];

export default function WizardOperationalPoints({ points, anchors, onChange, canEdit }) {
  const [selected, setSelected] = useState('');
  const helpId = useId();
  const operational = points.slice(1, -1);
  const point = operational.find(item => item.id === selected) || operational[0];
  const section = point?.from_anchor_id
    ? anchors.findIndex((anchor, i) => anchor.id === point.from_anchor_id && anchors[i + 1]?.id === point.to_anchor_id)
    : -1;

  function add() {
    const next = { id: crypto.randomUUID(), label: '', type: 'tipus', lat: '', lng: '', note: '' };
    onChange([points[0], ...operational, next, points.at(-1)]);
    setSelected(next.id);
  }

  function update(patch) {
    onChange(points.map(item => item.id === point.id ? { ...item, ...patch, station_m: undefined } : item));
  }

  return <details className="epm-wizard-details">
    <summary>Titik operasional (opsional){operational.length > 0 && ' · ' + operational.length}</summary>
    <div className="epm-stack epm-wizard-details-content">
      {!canEdit && <p id={helpId} className="epm-muted">Terapkan lintasan untuk menempatkan titik putus atau sambungan.</p>}
      <div className="epm-row">
        {point && <label>Titik yang diedit<select value={point.id} onChange={event => setSelected(event.target.value)}>
          {operational.map((item, i) => <option key={item.id} value={item.id}>{item.label || 'Titik ' + (i + 1)}</option>)}
        </select></label>}
        <button type="button" disabled={!canEdit || points.length >= 1000} aria-describedby={!canEdit ? helpId : undefined}
          onClick={add}>Tambah titik</button>
      </div>
      {point && <div className="epm-form">
        <label>Label titik<input maxLength={150} value={point.label} onChange={event => update({ label: event.target.value })}/></label>
        <label>Jenis<select value={point.type} onChange={event => update({ type: event.target.value })}>
          {operationalTypes.map(type => <option value={type} key={type}>{POINT_TYPES[type]}</option>)}
        </select></label>
        {Object.entries({ lat: 'Lintang titik', lng: 'Bujur titik' }).map(([key, label]) =>
          <label key={key}>{label}<input inputMode="decimal" value={point[key]} onChange={event => update({ [key]: event.target.value })}/></label>)}
        <label>Ruas kabel<select value={section === -1 ? 'auto' : section} onChange={event => {
          const index = event.target.value === 'auto' ? -1 : Number(event.target.value);
          update({ from_anchor_id: anchors[index]?.id ?? null, to_anchor_id: index === -1 ? null : anchors[index + 1].id });
        }}>
          <option value="auto">Ruas terdekat otomatis</option>
          {anchors.slice(0, -1).map((anchor, i) =>
            <option key={anchor.id} value={i}>{anchor.label} → {anchors[i + 1].label}</option>)}
        </select></label>
        <label>Catatan<input maxLength={2000} value={point.note} onChange={event => update({ note: event.target.value })}/></label>
      </div>}
      {point && <div><button type="button" onClick={() => onChange(points.filter(item => item.id !== point.id))}>Hapus titik dari draf</button></div>}
    </div>
  </details>;
}
