import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {MapPinned,Camera,Plus,RotateCw} from 'lucide-react';
import Breadcrumb from '../components/Breadcrumb';
import {DashboardPageHeader} from '../components/ui/DashboardPrimitives';
import api from '../services/api';
import EvidenceGallery from '../features/epm/EvidenceGallery';
import EpmDialog from '../features/epm/EpmDialog';
import EpmExports from '../features/epm/EpmExports';
import RouteMap from '../features/epm/RouteMap';
import MapPointPopup from '../features/epm/MapPointPopup';
import RouteEditor from '../features/epm/RouteEditor';
import NewRouteWizard from '../features/epm/NewRouteWizard';
import IncidentEditor from '../features/epm/IncidentEditor';
import CableReplacement,{CableActivityList} from '../features/epm/CableReplacement';
import {distanceLabel,errorText,INCIDENT_STATUSES,POINT_TYPES,wibLabel} from '../features/epm/routeEditing';
import {pointMasterCode,siteMasterCode,sitePointLabel} from '../features/epm/siteMaster';
import '../features/epm/epm.css';
import '../features/epm/epmPointWorkspace.css';

const tabs=['Peta & Titik','Inventaris Jalur','Laporan Gangguan'];
const verificationLabel=v=>v==='field'?'Terverifikasi lapangan':'Belum diverifikasi';
const desktopQuery='(min-width: 1024px)';

function subscribeToDesktop(onChange) {
  const query=window.matchMedia(desktopQuery);
  query.addEventListener('change',onChange);
  return ()=>query.removeEventListener('change',onChange);
}

function useResource(path,refresh,onLoad) {
  const [state,setState]=useState({});
  useEffect(()=>{
    if (!path) return;
    const controller=new AbortController();
    api.get(path,{signal:controller.signal}).then(({data})=>{
      if(!controller.signal.aborted) {
        setState({path,data});
        onLoad?.(data);
      }
    }).catch(error=>{
      if(!controller.signal.aborted)setState(prev=>({path,data:prev.path===path?prev.data:undefined,error:errorText(error)}));
    });
    return ()=>controller.abort();
  },[path,refresh,onLoad]);
  return path && state.path===path?state:{};
}

function ReportTable({rows,onSelect,selected}) {
  return <div className="epm-scroll"><table>
    <thead><tr><th>Titik / Jalur</th><th>Tiket</th><th>Status</th><th>Mulai (WIB)</th><th>Pulih (WIB)</th><th>Durasi</th></tr></thead>
    <tbody>{rows.map(r=><tr key={r.id} data-selected={r.id===selected}><td><button type="button" className="epm-link" onClick={()=>onSelect(r)}>{r.point_label || 'Detail titik'}</button><small>{r.route_name}</small></td>
    <td>{r.ticket || '—'}</td><td>{INCIDENT_STATUSES[r.status] || 'Belum dicatat'}</td><td>{wibLabel(r.started_at)}</td><td>{wibLabel(r.recovered_at)}</td>
    <td>{r.duration_minutes!=null ? Math.round(r.duration_minutes)+' menit':'—'}</td></tr>)}</tbody></table></div>;
}

function PointPhotoDialog({points, point, events, onSelect, onClose, onChange}) {
  return <EpmDialog className="epm-photo-dialog" aria-labelledby="epm-photo-title" onClose={onClose}>
    <div className="epm-stack">
      <div className="epm-heading">
        <h2 id="epm-photo-title">Foto bukti</h2>
        <button type="button" onClick={onClose}>Tutup galeri</button>
      </div>
      {point ? <>
        <label>Pilih titik jalur<select value={point.id} onChange={e=>onSelect(e.target.value)}>
          {points.map(p=><option value={p.id} key={p.id}>{sitePointLabel(p)}</option>)}
        </select></label>
        <EvidenceGallery pointId={point.id} incidents={events.filter(row=>row.point_id===point.id)} onChange={onChange}/>
      </> : <p>Belum ada titik pada jalur ini.</p>}
    </div>
  </EpmDialog>;
}

function PointIncidents({rows,onSelect,selected}) {
  return <ul className="epm-point-incidents">
    {rows.map(row=><li key={row.id} data-selected={row.id===selected}>
      <button type="button" className="epm-link" onClick={()=>onSelect(row)}>
        {row.ticket || 'Detail kejadian'}
      </button>
      <span>{INCIDENT_STATUSES[row.status] || 'Belum dicatat'}</span>
      <small>{wibLabel(row.started_at)}</small>
    </li>)}
  </ul>;
}

export default function EpmRouteMapPage() {
  const [tick,setTick]=useState(0), refresh=useCallback(()=>setTick(i=>i+1),[setTick]);
  useEffect(()=>{
    const visibleRefresh=()=>{if(!document.hidden)refresh();};
    const timer=window.setInterval(visibleRefresh,30000);
    window.addEventListener('focus',visibleRefresh);document.addEventListener('visibilitychange',visibleRefresh);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',visibleRefresh);document.removeEventListener('visibilitychange',visibleRefresh);};
  },[refresh]);
  const [tab,setTab]=useState(tabs[0]),[routeId,setRouteId]=useState(''),[pointId,setPointId]=useState(''),[incidentId,setIncidentId]=useState('');
  const [editor,setEditor]=useState(null),[eventEditor,setEventEditor]=useState(null),[notice,setNotice]=useState('');
  const [search,setSearch]=useState(''),[filters,setFilters]=useState({route_id:'',status:'',date_from:'',date_to:''});
  const [photoTarget,setPhotoTarget]=useState(null);
  const [mapSelection,setMapSelection]=useState(null);
  const [showIncidents,setShowIncidents]=useState(false);
  const [cableDraft,setCableDraft]=useState(null);
  const [pendingRouteId,setPendingRouteId]=useState('');
  const desktop=useSyncExternalStore(subscribeToDesktop,()=>window.matchMedia(desktopQuery).matches,()=>false);
  const mapWorkspace=useRef(null);
  const pointList=useRef(null);
  const routeSelect=useRef(null);
  const selectionOrigin=useRef(null);
  const reconcileInventory=useCallback(rows=>{
    setPendingRouteId(id=>id && rows.some(row=>row.id===id) ? '' : id);
  },[]);
  const listing=useResource('/epm/routes',tick,reconcileInventory);
  const routes=listing.data || [];
  const activeId=pendingRouteId || (routes.some(r=>r.id===routeId)?routeId:(routes[0]?.id || ''));
  const detail=useResource(activeId?`/epm/routes/${activeId}`:'',tick);
  const route=detail.data;
  const nearby=mapSelection?.nearby;
  const nearbyCode=siteMasterCode(nearby?.code);
  const codes=useMemo(()=>{
    const ordered=route?.points.length ? [route.points[0],route.points.at(-1),...route.points.slice(1,-1)] : [];
    return [...new Set([nearbyCode,...ordered.map(p=>pointMasterCode(route,p))].filter(Boolean))].slice(0,20).sort().join(',');
  },[route,nearbyCode]);
  const siteLookup=useResource(tab===tabs[0] && codes ? '/epm/site-master?site_ids='+encodeURIComponent(codes) : '',tick);
  const mapRoute=useMemo(()=>{
    if(!route) return null;
    const masterByCode=new Map((siteLookup.data || []).map(site=>[site.site_id,site]));
    return {...route,points:route.points.map(p=>{
      const site_code=pointMasterCode(route,p);
      return site_code ? {...p,site_code,site_master:masterByCode.get(site_code)} : p;
    })};
  },[route,siteLookup.data]);
  const points=mapRoute?.points || [];
  const point=points.find(p=>p.id===pointId) || points[0];
  const photoPoint=points.find(p=>p.id===photoTarget) || points[0];
  const selectedDetail=nearby ? {
    type:'site',label:nearby.name || nearby.code,site_code:nearbyCode,
    site_master:siteLookup.data?.find(site=>site.site_id===nearbyCode),
  } : points.find(p=>p.id===mapSelection?.pointId);
  const monthlyMetrics=useResource(tab===tabs[0] && selectedDetail?.site_code
    ? '/epm/sites/'+encodeURIComponent(selectedDetail.site_code)+'/monthly-metrics' : '',tick);
  const routeEvents=useResource(activeId?`/epm/incidents?route_id=${activeId}`:'',tick);
  const events=routeEvents.data || [];
  const pointEvents=events.filter(r=>r.point_id===point?.id);
  const query=new URLSearchParams(Object.entries(filters).filter(([,v])=>v));
  const report=useResource(tab===tabs[2]?'/epm/reports/incidents?'+query:'',tick);
  const reportEvent=report.data?.find(r=>r.id===incidentId);
  const incident=tab===tabs[2]?reportEvent:pointEvents.find(r=>r.id===incidentId);
  const reportForActive=incident && incident.route_id===route?.id;
  const cableActivities=route?.cable_replacements || [];

  function selectRoute(id) {
    setPendingRouteId('');setRouteId(id);setPointId('');setMapSelection(null);
    setShowIncidents(false);setIncidentId('');setEventEditor(null);setNotice('');
  }
  function selectPoint(id,trigger) {
    selectionOrigin.current={element:trigger,id,row:trigger?.hasAttribute('data-epm-point-row-id')};
    setPointId(id);setMapSelection({pointId:id});setShowIncidents(false);setIncidentId('');setEventEditor(null);
  }
  function selectNearby(site,trigger) {
    selectionOrigin.current={element:trigger,nearby:true};
    setMapSelection({nearby:site});setShowIncidents(false);setIncidentId('');setEventEditor(null);
  }
  const closePointDetail=useCallback(()=>{
    const origin=selectionOrigin.current;
    setMapSelection(null);setShowIncidents(false);setIncidentId('');setEventEditor(null);
    requestAnimationFrame(()=>{
      if(origin?.element?.isConnected) {
        origin.element.focus({preventScroll:true});
        return;
      }
      const workspace=mapWorkspace.current;
      const id=origin?.id && CSS.escape(origin.id);
      const marker=id && workspace?.querySelector(`[data-epm-point-id="${id}"]`);
      const row=id && workspace?.querySelector(`[data-epm-point-row-id="${id}"]`);
      const target=(origin?.row ? row || marker : marker || row)
        || (origin?.nearby && workspace?.querySelector('.mapboxgl-canvas'))
        || routeSelect.current;
      target?.focus({preventScroll:true});
    });
  },[]);
  const desktopDetailOpen=desktop && tab===tabs[0] && !editor && Boolean(selectedDetail);
  const selectedPointId=point?.id;
  useLayoutEffect(()=>{
    const list=pointList.current;
    const row=list?.querySelector('[aria-current="location"]');
    if(!row) return;
    const bounds=list.getBoundingClientRect();
    const item=row.getBoundingClientRect();
    if(item.top<bounds.top) list.scrollTop-=bounds.top-item.top;
    else if(item.bottom>bounds.bottom) list.scrollTop+=item.bottom-bounds.bottom;
  },[selectedPointId,desktopDetailOpen]);
  useEffect(()=>{
    if(!desktopDetailOpen) return;
    function onKeyDown(event) {
      if(event.key==='Escape' && !event.defaultPrevented && !document.querySelector('dialog[open]')
        && !event.target.closest?.('[role="dialog"]')) closePointDetail();
    }
    window.addEventListener('keydown',onKeyDown);
    return ()=>window.removeEventListener('keydown',onKeyDown);
  },[closePointDetail,desktopDetailOpen]);
  function onRouteSaved(id) {
    if(!editor.initial) {
      selectRoute(id);
      setPendingRouteId(id);
    } else if(id!==activeId) selectRoute(id);
    setEditor(null);setTab(tabs[0]);setNotice('Jalur tersimpan.');refresh();
  }
  function openEvent(r) {
    if(tab===tabs[2]) {
      setPendingRouteId('');setRouteId(r.route_id);setPointId(r.point_id);
    }
    setIncidentId(r.id);setEventEditor(null);
  }
  async function archive(item,kind) {
    if(!window.confirm(`Arsipkan ${kind==='routes'?item.name:(item.ticket||'kejadian ini')}?`))return;
    try {
      await api.delete(`/epm/${kind}/${item.id}`,{params:{expected_revision:item.revision}});
      if(kind==='routes' && item.id===pendingRouteId) setPendingRouteId('');
      setNotice('Data diarsipkan.');setIncidentId('');refresh();
    }
    catch(e){setNotice(errorText(e));}
  }
  const failures=[listing.error,detail.error,routeEvents.error,report.error].filter(Boolean);
  const shownRoutes=routes.filter(r=>[r.name,r.area,r.pic,r.start_site,r.end_site].some(v=>v?.toLowerCase().includes(search.toLowerCase())));
  function changeTab(t) {setTab(t);setMapSelection(null);setShowIncidents(false);setIncidentId('');setEventEditor(null);setNotice('');}
  function incidentDetail(row) {
    return <section className="epm-stack epm-panel"><div className="epm-heading"><div><small>Detail kejadian</small><h3>{row.ticket || row.point_label} · {INCIDENT_STATUSES[row.status] || 'Belum dicatat'}</h3></div><button onClick={()=>setIncidentId('')}>Tutup detail</button></div>
      <dl className="epm-values"><div><dt>Mulai</dt><dd>{wibLabel(row.started_at)}</dd></div><div><dt>Pulih</dt><dd>{wibLabel(row.recovered_at)}</dd></div><div><dt>Penyebab</dt><dd>{row.cause || '—'}</dd></div><div><dt>Tindakan</dt><dd>{row.action || '—'}</dd></div></dl>
      <div className="epm-row"><button onClick={()=>setEventEditor({initial:row,point:{id:row.point_id,label:row.point_label},routeId:row.route_id})}>Ubah kejadian</button><button onClick={()=>archive(row,'incidents')}>Arsipkan kejadian</button></div>
      <EvidenceGallery key={row.id} pointId={row.point_id} incidents={[row]} incidentId={row.id} onChange={refresh}
        readOnly={Boolean(row.point_archived_at)}/>
      {route?.id===row.route_id && <CableActivityList activities={cableActivities} incidentId={row.id} incidents={events}/>}
    </section>;
  }
  const incidentEditor=eventEditor && <IncidentEditor key={eventEditor.initial?.id || eventEditor.point.id} {...eventEditor}
    onClose={()=>setEventEditor(null)}
    onSaved={()=>{setEventEditor(null);setNotice('Kejadian tersimpan.');refresh();}}/>;
  const pointDetail=selectedDetail && !editor && <MapPointPopup key={selectedDetail.id || nearby.code} point={selectedDetail}
    events={events} lookup={siteLookup} metrics={monthlyMetrics} onClose={closePointDetail} focusOnMount={desktop}
    actions={selectedDetail.id && <div className="epm-row epm-point-actions">
      {selectedDetail.type==='tipus' && <button type="button" aria-expanded={showIncidents} aria-controls={showIncidents?'epm-point-incidents':undefined}
        onClick={()=>{setShowIncidents(!showIncidents);setIncidentId('');}}>
        {showIncidents?'Sembunyikan gangguan':'Lihat gangguan'}
      </button>}
      <button type="button" onClick={()=>setPhotoTarget(selectedDetail.id)}><Camera size={16} aria-hidden="true"/> Foto bukti ({selectedDetail.photo_count || 0})</button>
      <button type="button" onClick={()=>setEditor({initial:route,pointId:selectedDetail.id})}>Ubah titik</button>
      <button type="button" onClick={()=>setCableDraft({route,point:selectedDetail})}>Catat penggantian kabel</button>
    </div>}>
    {selectedDetail.id && <>
      {!desktop && notice && <p className="epm-note" role="status">{notice}</p>}
      {showIncidents && <section id="epm-point-incidents" className="epm-stack">
        <div className="epm-heading">
          <h3>Riwayat gangguan</h3>
          <button type="button" onClick={()=>setEventEditor({point:selectedDetail,routeId:activeId})}>Catat gangguan</button>
        </div>
        {routeEvents.error ? <p className="epm-muted">Riwayat gangguan gagal dimuat.</p> :
          !routeEvents.data ? <p role="status">Memuat riwayat…</p> :
            pointEvents.length ? <PointIncidents rows={pointEvents} selected={incidentId} onSelect={openEvent}/> :
              <p className="epm-muted">Belum dicatat</p>}
        {incident && incidentDetail(incident)}
      </section>}
      <CableActivityList activities={cableActivities} pointId={selectedDetail.id} incidents={events}/>
    </>}
  </MapPointPopup>;

  return <main className="epm-page"><Breadcrumb/><DashboardPageHeader title="Peta Jalur EPM" icon={MapPinned}/>
    <div className="epm-workspace">
    {failures.length>0 && <div role="alert" className="epm-note">Gagal memuat data. {[...new Set(failures)].join(' ')} <button onClick={refresh}>Coba lagi</button></div>}
    {notice && <p className="epm-note" role="status">{notice}</p>}
    {editor && (editor.initial
      ? <RouteEditor initial={editor.initial} initialPointId={editor.pointId} onClose={()=>setEditor(null)} onSaved={onRouteSaved}/>
      : <NewRouteWizard onClose={()=>setEditor(null)} onSaved={onRouteSaved}/>)}
    <div className="epm-read-content" hidden={Boolean(editor)}>
    <div className="epm-top"><nav className="epm-tabs" aria-label="Bagian halaman">{tabs.map(t=><button key={t} aria-current={tab===t?'page':undefined} onClick={()=>changeTab(t)}>{t}</button>)}</nav>
      <div className="epm-row">
        {tab===tabs[0] && <EpmExports key="report" mode="report" route={route || null} point={point || null}
          incident={reportForActive?incident:null}/>}
        {tab===tabs[1] && <EpmExports key="data" mode="data" filters={filters} onChange={refresh}/>}
        <button className="epm-icon" aria-label="Perbarui data" title="Perbarui data" onClick={refresh}><RotateCw size={16}/></button>
        {tab!==tabs[2] && <button className={tab===tabs[1]?'epm-primary':undefined} onClick={()=>setEditor({initial:null})}><Plus size={16}/> Tambah jalur</button>}
      </div>
    </div>
    {!listing.data && !listing.error && <p role="status">Memuat inventaris jalur…</p>}
    {listing.data && !activeId && <p className="epm-note">Inventaris masih kosong. Buat jalur atau impor cadangan melalui menu data.</p>}
    {tab===tabs[0] && activeId && <>
      <div className="epm-toolbar epm-read-toolbar"><label>Jalur aktif<select ref={routeSelect} value={activeId} onChange={e=>selectRoute(e.target.value)}>
        {pendingRouteId && !routes.some(r=>r.id===pendingRouteId) && <option value={pendingRouteId}>{route?.name || 'Memuat jalur baru…'}</option>}
        {routes.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
      </select></label>
      {route && <><div><small>Panjang lintasan</small><strong>{distanceLabel(route.length_m)}</strong></div><div><small>Verifikasi</small><span>{verificationLabel(route.verification)}</span></div>
      <div className="epm-toolbar-actions">
        <button onClick={()=>setEditor({initial:route})}>Ubah jalur</button>
      </div></>}</div>
      {route ? <div className="epm-map-layout" ref={mapWorkspace}>
        <div className="epm-main-map"><RouteMap route={mapRoute} selected={point?.id} contextLayers
          onSelect={selectPoint} onSelectNearby={selectNearby}/></div>
        <div className="epm-map-rail" data-detail-open={desktopDetailOpen}>
          {desktopDetailOpen && <aside className="epm-panel epm-point-detail" aria-labelledby="epm-point-detail-title">{pointDetail}</aside>}
          <section className="epm-panel epm-list epm-map-point-list"><header><h2>Titik jalur <small>{points.length}</small></h2></header>
            <ol ref={pointList}>{points.map((p,i)=><li key={p.id}>
              <button type="button" data-epm-point-row-id={p.id} aria-current={point?.id===p.id?'location':undefined}
                onClick={e=>selectPoint(p.id,e.currentTarget)}>
                <b>{i+1}</b>
                <span className="epm-point-row-name"><strong>{sitePointLabel(p)}</strong><small>{POINT_TYPES[p.type]}{p.photo_count>0 && <> · <Camera size={11} aria-hidden="true"/> {p.photo_count}</>}</small></span>
                <span className="epm-dist">{distanceLabel(p.station_m)}<small>+{Math.round(p.segment_m || 0)} m</small></span>
              </button>
            </li>)}</ol>
          </section>
        </div>
        {!desktop && pointDetail && <EpmDialog className="epm-point-sheet epm-point-detail" aria-labelledby="epm-point-detail-title"
          onClose={closePointDetail}>{pointDetail}</EpmDialog>}
      </div>:!detail.error && <p role="status">Memuat trase…</p>}
    </>}
    {tab===tabs[1] && <section className="epm-panel epm-stack"><div className="epm-heading"><h2>Inventaris jalur</h2><label>Cari jalur<input type="search" value={search} placeholder="Nama, site, area, PIC" onChange={e=>setSearch(e.target.value)}/></label></div>
      <div className="epm-scroll"><table><thead><tr><th>Jalur</th><th>Area / PIC</th><th>Panjang</th><th>Referensi aset</th><th>Verifikasi</th><th>Aksi</th></tr></thead><tbody>
        {shownRoutes.map(r=><tr key={r.id}><td><button className="epm-link" onClick={()=>{selectRoute(r.id);setTab(tabs[0]);}}>{r.name}</button><small>{r.start_site} → {r.end_site}</small></td><td>{r.area || '—'}<small>{r.pic || '—'}</small></td><td>{distanceLabel(r.length_m)}<small>Acuan {r.reference_distance||'—'}</small></td><td>{r.asset_ref||'—'}</td><td>{verificationLabel(r.verification)}</td><td><button onClick={()=>archive(r,'routes')}>Arsipkan</button></td></tr>)}
      </tbody></table></div>{!shownRoutes.length && <p>Tidak ada jalur yang cocok.</p>}</section>}
    {tab===tabs[2] && <section className="epm-panel epm-stack"><h2>Laporan gangguan</h2><div className="epm-form">
      <label>Jalur<select value={filters.route_id} onChange={e=>setFilters({...filters,route_id:e.target.value})}><option value="">Semua jalur</option>{routes.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
      <label>Status gangguan<select value={filters.status} onChange={e=>setFilters({...filters,status:e.target.value})}><option value="">Semua status</option>{Object.entries(INCIDENT_STATUSES).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label>
      {[['date_from','Dari tanggal'],['date_to','Sampai tanggal']].map(([k,l])=><label key={k}>{l} (WIB)<input type="date" value={filters[k]} min={k==='date_to'?filters.date_from || undefined:undefined} max={k==='date_from'?filters.date_to || undefined:undefined} onChange={e=>setFilters({...filters,[k]:e.target.value})}/></label>)}
      </div>{report.data?.length ? <ReportTable rows={report.data} selected={incidentId} onSelect={openEvent}/> : <p>{report.data?'Belum ada kejadian untuk filter ini.':'Memuat laporan…'}</p>}</section>}
    {tab===tabs[2] && (incidentEditor || (incident && incidentDetail(incident)))}
    {tab===tabs[0] && !editor && incidentEditor && <EpmDialog className="epm-point-incident-dialog epm-photo-dialog"
      aria-label={eventEditor.initial?'Ubah kejadian':'Catat gangguan'} onClose={()=>setEventEditor(null)}>
      {incidentEditor}
    </EpmDialog>}
    {photoTarget!==null && <PointPhotoDialog points={points} point={photoPoint} events={events}
      onSelect={setPhotoTarget} onClose={()=>setPhotoTarget(null)} onChange={refresh}/>}
    {cableDraft && <CableReplacement {...cableDraft} incidents={events} onClose={()=>setCableDraft(null)}
      onSaved={activity=>{setCableDraft(null);refresh();
        setNotice('Penggantian kabel dicatat. '+activity.archived_point_ids.length+' titik diarsipkan.');}}/>}
    </div>
    </div>
  </main>;
}
