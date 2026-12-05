import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';
import api from '../../services/api';
import DraftRoutePhotos from './DraftRoutePhotos';
import RouteMap from './RouteMap';
import RouteWizardSitePicker from './RouteWizardSitePicker';
import WizardLineControls from './WizardLineControls';
import WizardOperationalPoints from './WizardOperationalPoints';
import WizardRouteReview from './WizardRouteReview';
import { uploadEvidence } from './evidenceUpload';
import { applyWizardLine, checkGeoJsonDirection, wizardAnchors } from './newRouteGeometry';
import { blankRoute, calculateRoad, errorText, parseCoordinates, pointCoordinate, readLineString, routePayload } from './routeEditing';
import './new-route-wizard.css';

const steps = ['Pilih site', 'Buat lintasan', 'Tinjau dan simpan'];
const metadata = [
  ['area', 'Area', 150],
  ['pic', 'Tim / PIC', 150],
  ['asset_ref', 'Referensi aset / as-built', 500],
  ['reference_distance', 'Acuan jarak lapangan', 150],
];

function resolveSite(site) {
  const lat = pointCoordinate(site?.lat, 85);
  const lng = pointCoordinate(site?.lng, 180);
  return lat === null || lng === null ? null : { ...site, lat, lng };
}

export default function NewRouteWizard({ onClose, onSaved }) {
  const [step, setStep] = useState(0);
  const [sites, setSites] = useState([null, null]);
  const [draft, setDraft] = useState(blankRoute);
  const [editedName, setEditedName] = useState(null);
  const [mode, setMode] = useState('map');
  const [mapReady, setMapReady] = useState(false);
  const [picking, setPicking] = useState(false);
  const [bends, setBends] = useState([]);
  const [manualText, setManualText] = useState(null);
  const [imported, setImported] = useState(null);
  const [applied, setApplied] = useState(null);
  const [replacement, setReplacement] = useState(null);
  const [retained, setRetained] = useState(null);
  const [review, setReview] = useState(null);
  const [photos, setPhotos] = useState([]);
  const [savedRouteId, setSavedRouteId] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const request = useRef(null);
  const heading = useRef(null);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => { heading.current?.focus(); }, [step, savedRouteId]);

  const resolvedSites = sites.map(resolveSite);
  const bothSites = sites.every(Boolean);
  const distinctSites = bothSites && sites[0].site_id.toUpperCase() !== sites[1].site_id.toUpperCase();
  const readySites = distinctSites && resolvedSites.every(Boolean);
  const sitesSelected = distinctSites && sites.every(site => !site.loading);
  const routeName = editedName ?? (bothSites ? sites.map(site => site.site_id).join(' → ') : '');
  const siteKey = readySites ? JSON.stringify(resolvedSites.map(site => [site.site_id, site.lat, site.lng])) : '';
  const appliedForSites = Boolean(applied && applied.siteKey === siteKey);
  const siteRows = resolvedSites.filter(Boolean).map(site => ({ label: site.site_id, lat: site.lat, lng: site.lng }));
  const mapRows = readySites ? [siteRows[0], ...bends, siteRows[1]] : [];
  const coordinatesText = manualText ?? siteRows.map(row => [row.label, row.lat, row.lng].join(';')).join('\n');
  const lineInput = mode === 'map' ? bends : mode === 'manual' ? coordinatesText : imported;
  const activeInputWasEdited = mode === 'map' ? bends.length > 0 || applied?.mode === 'map'
    : mode === 'manual' ? manualText !== null : Boolean(imported);
  const keepApplied = retained?.siteKey === siteKey && retained.mode === mode && retained.input === lineInput;
  const lineNeedsApplying = !keepApplied && activeInputWasEdited && (applied?.mode !== mode || applied.input !== lineInput);

  function invalidateReview() {
    setReview(null);
    setMessage('');
  }

  function updateSite(index, site) {
    setSites(current => current.map((value, i) => i === index ? site : value));
    invalidateReview();
  }

  function changeRoute(patch) {
    setDraft(current => ({ ...current, ...patch }));
    invalidateReview();
  }

  function navigate(nextStep) {
    setStep(nextStep);
    setPicking(false);
    invalidateReview();
  }

  function pick({ lng, lat }) {
    if (bends.length >= 98) {
      setMessage('Gunakan hingga 98 belokan di antara kedua site.');
      return;
    }
    setBends(current => [...current, {
      id: crypto.randomUUID(),
      label: 'Belokan ' + (current.length + 1),
      lng: +lng.toFixed(7),
      lat: +lat.toFixed(7),
    }]);
    invalidateReview();
  }

  async function readFile(file) {
    invalidateReview();
    setBusy('file');
    try {
      if (file.size > 16 * 1024 * 1024) throw Error('Ukuran GeoJSON maksimum 16 MiB.');
      let input;
      try { input = JSON.parse(await file.text()); }
      catch { throw Error('Berkas GeoJSON tidak dapat dibaca. Periksa format JSON dan pilih kembali berkas.'); }
      setImported({ name: file.name, geometry: readLineString(input) });
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setBusy('');
    }
  }

  function apply(route) {
    setDraft(route);
    setApplied({ siteKey, mode, input: lineInput });
    setRetained(null);
    setReplacement(null);
    setPicking(false);
    invalidateReview();
  }

  function keepPreviousLine() {
    if (appliedForSites) setRetained({ siteKey, mode, input: lineInput });
    setReplacement(null);
    invalidateReview();
  }

  async function buildLine(method) {
    if (!readySites || busy || replacement) return;
    invalidateReview();
    setPicking(false);
    try {
      let anchors;
      let geometry;
      const source = method === 'map' ? 'manual' : method;
      if (method === 'imported') {
        geometry = imported.geometry;
        checkGeoJsonDirection(geometry, resolvedSites);
        const boundaryIndices = [0, geometry.coordinates.length - 1];
        const boundaryRows = boundaryIndices.map(index => {
          const [lng, lat] = geometry.coordinates[index];
          return { lng, lat };
        });
        anchors = wizardAnchors(draft, resolvedSites, boundaryRows).map((anchor, i) => ({
          ...anchor, vertex_index: boundaryIndices[i],
        }));
      } else {
        const rows = mode === 'map' ? mapRows : parseCoordinates(coordinatesText);
        anchors = wizardAnchors(draft, resolvedSites, rows);
        if (method === 'road') {
          setBusy('road');
          const controller = new AbortController();
          request.current = controller;
          const result = await calculateRoad(anchors, import.meta.env.VITE_MAPBOX_TOKEN,
            AbortSignal.any([controller.signal, AbortSignal.timeout(30_000)]));
          if (controller.signal.aborted) return;
          geometry = result.geometry;
          anchors = result.anchors;
        } else {
          geometry = readLineString({ type: 'LineString', coordinates: rows.map(row => [row.lng, row.lat]) });
          anchors = anchors.map((anchor, i) => ({ ...anchor, vertex_index: i }));
        }
      }
      const route = applyWizardLine({ ...draft, name: routeName }, resolvedSites, anchors, geometry, source);
      if (applied) setReplacement(route);
      else apply(route);
    } catch (error) {
      if (error.name !== 'AbortError') setMessage(errorText(error));
    } finally {
      setBusy('');
    }
  }

  async function preview() {
    if (!appliedForSites || lineNeedsApplying || replacement || busy) return;
    invalidateReview();
    if (draft.points.some(point => !point.label.trim() || pointCoordinate(point.lat, 85) === null
      || pointCoordinate(point.lng, 180) === null)) {
      setMessage('Isi label, lintang, dan bujur yang valid untuk setiap titik operasional.');
      return;
    }
    setBusy('preview');
    const controller = new AbortController();
    request.current = controller;
    try {
      const payload = routePayload({ ...draft, name: routeName });
      const { data } = await api.post('/epm/routes/preview', payload, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setReview({ data, payload });
      setPicking(false);
      setStep(2);
    } catch (error) {
      if (!controller.signal.aborted) setMessage(errorText(error));
    } finally {
      setBusy('');
    }
  }

  async function savePhotos(routeId) {
    setBusy('photos');
    const remaining = [];
    for (const photo of photos) {
      try { await uploadEvidence(photo.pointId, photo); }
      catch (error) { remaining.push({ ...photo, error: errorText(error) }); }
    }
    setBusy('');
    if (remaining.length) {
      setPhotos(remaining);
      setSavedRouteId(routeId);
    } else {
      onSaved(routeId);
    }
  }

  async function save() {
    if (!review || busy || savedRouteId) return;
    if (photos.some(photo => photo.validation || !draft.points.some(point => point.id === photo.pointId))) {
      setMessage('Perbaiki titik tujuan foto atau hapus foto bermasalah dari draf untuk menyimpan jalur.');
      return;
    }
    setMessage('');
    setBusy('save');
    try {
      const { data } = await api.post('/epm/routes', review.payload);
      if (photos.length) await savePhotos(data.id);
      else onSaved(data.id);
    } catch (error) {
      setMessage(errorText(error));
    } finally {
      setBusy('');
    }
  }

  if (savedRouteId) return <section className="epm-editor epm-panel epm-wizard" aria-label="Unggahan foto jalur baru">
    <h2 ref={heading} tabIndex={-1} className="epm-wizard-step-heading">Jalur tersimpan</h2>
    <p className="epm-note" role="status">{busy === 'photos' ? 'Mengunggah ulang foto…'
      : photos.length + ' foto belum berhasil diunggah. Kamu bisa mencoba lagi atau membuka jalur.'}</p>
    <DraftRoutePhotos points={draft.points} items={photos} disabled={!!busy} saved/>
    <div className="epm-row">
      <button type="button" className="epm-primary" disabled={!!busy} onClick={() => savePhotos(savedRouteId)}>Ulangi unggah foto</button>
      <button type="button" disabled={!!busy} onClick={() => onSaved(savedRouteId)}>Buka jalur</button>
    </div>
  </section>;

  const editingShape = !busy && !replacement;
  const draftCoordinates = (mode === 'map' && lineNeedsApplying ? mapRows : !appliedForSites ? siteRows : [])
    .map(row => [row.lng, row.lat]);
  const mapRoute = {
    ...draft, id: siteKey, start_site: sites[0]?.site_id, end_site: sites[1]?.site_id,
    geometry: appliedForSites ? draft.geometry : { type: 'LineString', coordinates: [] },
    points: resolvedSites.flatMap((site, index) => {
      if (!site) return [];
      const endpoint = {
        id: 'wizard-' + site.site_id, label: site.site_id, type: index === 1 && /^EPM/i.test(site.site_id) ? 'remote_sector' : 'site',
        lat: site.lat, lng: site.lng, site_master: site,
      };
      if (index === 0 || !appliedForSites) return [endpoint];
      const operational = draft.points.slice(1, -1).flatMap(point => {
        const lat = pointCoordinate(point.lat, 85);
        const lng = pointCoordinate(point.lng, 180);
        return lat === null || lng === null ? [] : [{ ...point, lat, lng }];
      });
      return [...operational, endpoint];
    }),
  };
  const shapeStatus = !readySites ? 'Isi koordinat kedua site.'
    : !applied ? 'Terapkan lintasan sebelum meninjau.'
    : !appliedForSites ? 'Site atau koordinatnya berubah. Terapkan kembali lintasan sebelum meninjau.'
    : lineNeedsApplying ? 'Terapkan perubahan lintasan sebelum meninjau.' : draft.anchors.length + ' titik penentu lintasan siap ditinjau.';

  return <section className="epm-editor epm-panel epm-wizard" aria-label="Jalur baru">
    <header className="epm-heading">
      <h2>Jalur baru</h2>
      <button type="button" disabled={!!busy} onClick={() => {
        if ((!sites.some(Boolean) && !editedName && !metadata.some(([key]) => draft[key]))
          || window.confirm('Tutup dan buang draf jalur ini?')) onClose();
      }}><X size={16} aria-hidden="true"/>Tutup</button>
    </header>
    <ol className="epm-wizard-steps" aria-label="Langkah membuat jalur">
      {steps.map((name, index) => <li key={name} aria-current={step === index ? 'step' : undefined} data-complete={index < step}>
        <span aria-hidden="true">{index < step ? <Check size={15}/> : index + 1}</span>{name}
      </li>)}
    </ol>
    <h3 ref={heading} tabIndex={-1} className="epm-wizard-step-heading">{steps[step]}</h3>
    {step === 0 && <fieldset className="epm-stack">
      <legend className="sr-only">Site dan informasi jalur</legend>
      <div className="epm-wizard-sites">
        {['Site Awal', 'Site Akhir'].map((label, index) => <RouteWizardSitePicker key={label} label={label}
          site={sites[index]} otherSiteId={sites[1 - index]?.site_id} onChange={site => updateSite(index, site)}/>)}
      </div>
      <label>Nama jalur<input placeholder="Terisi setelah kedua site dipilih" maxLength={150} value={routeName}
        onChange={event => { setEditedName(event.target.value); invalidateReview(); }}/></label>
      <details className="epm-wizard-details">
        <summary>Detail jalur (opsional)</summary>
        <div className="epm-form epm-wizard-details-content">
          {metadata.map(([key, label, limit]) => <label key={key}>{label}<input maxLength={limit}
            value={draft[key]} onChange={event => changeRoute({ [key]: event.target.value })}/></label>)}
        </div>
      </details>
    </fieldset>}
    {step === 1 && <>
      <fieldset className="epm-stack" disabled={!editingShape}>
        <legend className="sr-only">Data lintasan</legend>
        <div className="epm-wizard-sites">
          {sites.map((site, index) => {
            const label = index === 0 ? 'Site Awal' : 'Site Akhir';
            return <section className="epm-wizard-site" aria-label={label} key={label}>
              <h3>{label}</h3>
              <p><strong>{site.site_id}</strong>{site.site_name && ' · ' + site.site_name}</p>
              {site.manual ? <>
                <p className="epm-muted">Koordinat Site Master belum tersedia. Isi lintang dan bujur site.</p>
                <div className="epm-form">
                  {Object.entries({ lat: ['Lintang', 85], lng: ['Bujur', 180] }).map(([key, [name, limit]]) =>
                    <label key={key}>{name}<input aria-label={name + ' ' + label} inputMode="decimal" value={site[key] ?? ''}
                      aria-invalid={site[key] !== undefined && pointCoordinate(site[key], limit) === null}
                      onChange={event => updateSite(index, { ...site, [key]: event.target.value })}/></label>
                  )}
                </div>
              </> : <p className="epm-muted">Koordinat Site Master · {site.lat}, {site.lng}</p>}
            </section>;
          })}
        </div>
        {!readySites && <p className="epm-note" role="status">Isi koordinat kedua site untuk menerapkan lintasan.</p>}
        <WizardLineControls mode={mode} onModeChange={next => { setMode(next); setPicking(false); setMessage(''); }}
          canPick={mapReady && readySites} sites={readySites ? resolvedSites : sites} sitesReady={readySites} picking={picking} onTogglePicking={() => setPicking(value => !value)} bends={bends}
          onUndo={() => { setBends(current => current.slice(0, -1)); invalidateReview(); }}
          coordinatesText={coordinatesText} onTextChange={value => { setManualText(value); invalidateReview(); }}
          imported={imported} onReadFile={readFile} busy={busy} onApply={buildLine}/>
        {appliedForSites && lineNeedsApplying && !replacement && <div>
          <button type="button" className="epm-link" onClick={keepPreviousLine}>Gunakan lintasan yang sudah diterapkan</button>
        </div>}
        <RouteMap route={mapRoute} geographicPickingOnly draftCoordinates={draftCoordinates}
          onGeographicAvailabilityChange={setMapReady}
          onPick={editingShape && readySites && mapReady && mode === 'map' && picking ? pick : undefined}
          hint={editingShape && readySites && mapReady && mode === 'map' && picking ? 'Klik pada peta untuk menambahkan belokan.' : ''}/>
        <WizardOperationalPoints points={draft.points} anchors={draft.anchors} canEdit={appliedForSites}
          onChange={points => changeRoute({ points })}/>
      </fieldset>
      {replacement && <div className="epm-wizard-confirm epm-stack" role="group" aria-label="Konfirmasi penggantian lintasan">
        <p>Ganti lintasan yang sudah diterapkan? Titik operasional tetap ada. Jarak dan ruasnya akan dihitung kembali.</p>
        <div className="epm-row">
          <button type="button" className="epm-primary" onClick={() => apply(replacement)}>Ganti lintasan</button>
          <button type="button" onClick={keepPreviousLine}>Batalkan penggantian</button>
        </div>
      </div>}
    </>}
    {step === 2 && review && <fieldset className="epm-stack" disabled={!!busy}>
      <legend className="sr-only">Pratinjau dan foto</legend>
      <WizardRouteReview route={review.data}/>
      <details className="epm-wizard-details">
        <summary>Foto bukti (opsional){photos.length > 0 && ' · ' + photos.length}</summary>
        <div className="epm-wizard-details-content">
          <DraftRoutePhotos points={draft.points} items={photos} onChange={setPhotos} disabled={!!busy}/>
        </div>
      </details>
    </fieldset>}
    {message && <p role="alert" className="epm-wizard-message">{message}</p>}
    <footer className="epm-wizard-footer">
      {step > 0 && <button type="button" disabled={!!busy || !!replacement} onClick={() => navigate(step - 1)}>
        <ArrowLeft size={16} aria-hidden="true"/>Kembali
      </button>}
      <div className="epm-wizard-next">
        {step === 0 && <>
          <span className="epm-muted">{!bothSites ? 'Pilih dua site dari hasil pencarian.' : !distinctSites ? 'Pilih dua site berbeda.'
            : !sitesSelected ? 'Mengambil koordinat site…' : !routeName.trim() ? 'Isi nama jalur untuk melanjutkan.' : ''}</span>
          <button type="button" className="epm-primary" disabled={!sitesSelected || !routeName.trim()} onClick={() => navigate(1)}>
            Lanjut ke lintasan<ArrowRight size={16} aria-hidden="true"/>
          </button>
        </>}
        {step === 1 && <>
          <span className="epm-muted" role="status">{shapeStatus}</span>
          <button type="button" className="epm-primary" disabled={!editingShape || !appliedForSites || lineNeedsApplying}
            onClick={preview}>{busy === 'preview' ? 'Menyiapkan pratinjau…' : 'Tinjau lintasan'}
            <ArrowRight size={16} aria-hidden="true"/>
          </button>
        </>}
        {step === 2 && <button type="button" className="epm-primary" disabled={!!busy || !review} onClick={save}>
          <Check size={16} aria-hidden="true"/>
          {busy === 'photos' ? 'Mengunggah foto…' : busy === 'save' ? 'Menyimpan…' : 'Simpan jalur'}
        </button>}
      </div>
    </footer>
  </section>;
}
