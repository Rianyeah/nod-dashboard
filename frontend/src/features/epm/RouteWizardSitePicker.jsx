import { useEffect, useId, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { fetchSiteDetail, searchSites } from '../../services/api';
import { siteCoordinates } from './newRouteGeometry';

export default function RouteWizardSitePicker({ label, site, otherSiteId, onChange }) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const lookup = useRef(null);
  const term = query.trim();

  useEffect(() => () => lookup.current?.abort(), []);
  useEffect(() => {
    if (!term || site) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const sites = await searchSites(term, controller.signal);
        if (!controller.signal.aborted) setResults({ term, sites });
      } catch {
        if (!controller.signal.aborted) setResults({ term, error: true });
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, site]);

  async function choose(choice) {
    lookup.current?.abort();
    const controller = new AbortController();
    lookup.current = controller;
    setQuery('');
    setResults(null);
    onChange({ ...choice, loading: true });
    let coordinates;
    try {
      coordinates = siteCoordinates(await fetchSiteDetail(choice.site_id, undefined, undefined, controller.signal));
    } catch {
      coordinates = null;
    }
    if (!controller.signal.aborted) {
      onChange({ ...choice, ...coordinates, manual: !coordinates });
    }
  }

  const duplicate = site && site.site_id.toUpperCase() === otherSiteId?.toUpperCase();
  return <section className="epm-wizard-site" aria-label={label}>
    <h3 id={id}>{label}</h3>
    {site ? <>
      <div className="epm-wizard-site-choice">
        <div><strong>{site.site_id}</strong>{site.site_name && <span>{site.site_name}</span>}</div>
        <button type="button" className="epm-link" aria-label={'Ubah ' + label} onClick={() => {
          lookup.current?.abort();
          onChange(null);
        }}>Ubah</button>
      </div>
      {site.loading && <p className="epm-muted" role="status">Mengambil koordinat dari Site Master…</p>}
      {!site.manual && !site.loading && <p className="epm-muted">Koordinat Site Master · {site.lat}, {site.lng}</p>}
      {site.manual && <p className="epm-muted">{site.lat && site.lng ? 'Koordinat manual tersedia.'
        : 'Isi koordinat site di langkah berikutnya.'}</p>}
      {duplicate && <p role="alert">Site Awal dan Site Akhir harus berbeda.</p>}
    </> : <>
      <div className="epm-wizard-search">
        <Search size={16} aria-hidden="true"/>
        <input aria-labelledby={id} placeholder="Cari ID atau nama site" type="search" autoComplete="off"
          value={query} onChange={event => setQuery(event.target.value)}/>
      </div>
      {term && results?.term !== term && <p className="epm-muted" role="status">Mencari site…</p>}
      {results?.term === term && (results.error ?
        <p className="epm-muted" role="status">Pencarian gagal. Coba ketik ulang ID atau nama site.</p> :
        results.sites.length ? <ul className="epm-wizard-site-results" aria-label={'Hasil pencarian ' + label}>
          {results.sites.map(choice => {
            const same = choice.site_id.toUpperCase() === otherSiteId?.toUpperCase();
            return <li key={choice.site_id}><button type="button" disabled={same} onClick={() => choose(choice)}>
              <strong>{choice.site_id}</strong><span>{choice.site_name}</span>
              {same && <small>Sudah dipilih</small>}
            </button></li>;
          })}
        </ul> : <p className="epm-muted" role="status">Site tidak ditemukan.</p>)}
    </>}
  </section>;
}
