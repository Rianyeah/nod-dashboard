import { useEffect, useState } from 'react';
import api from '../../services/api';
import { Button } from '../../components/ui/button';

const base = '/management-data/fege';
const chunk = 1024 * 1024;
const labels = { uploading: 'Mengunggah', queued: 'Dalam antrean', running: 'Mengolah CSV', review: 'Perlu ditinjau', cancelled: 'Dibatalkan', failed: 'Gagal diproses' };
const metrics = { raw: 'Baris sumber', ready: 'Siap ditinjau', sites: 'Site', ports: 'Port', all_zero: 'Semua speed nol', NIL: 'NIL', zero_capacity: 'Kapasitas nol', duplicate: 'Duplikat' };

export default function FegePanel({ production = false }) {
  const key = production ? 'nod.fege.prod.job' : 'nod.fege.dev.job';
  const [committing, setCommitting] = useState(false);
  const [job, setJob] = useState(() => sessionStorage.getItem(key) || '');
  const [data, setData] = useState(null);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [receipt,setReceipt]=useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!job) return;
    let mounted = true;
    let timer;
    const poll = async () => {
      try {
        const result = await api.get(base + '/' + job);
        if (!mounted) return;
        setData(result.data);
        if (['queued', 'running', 'uploading'].includes(result.data.state)) timer = setTimeout(poll, 2000);
      } catch {
        if (mounted) setError('Status tidak tersedia. Periksa sesi dan konfigurasi FEGE.');
      }
    };
    poll();
    return () => { mounted = false; clearTimeout(timer); };
  }, [job]);
  async function send() {
    setReceipt(''); setBusy(true); setError(''); setData(null); setProgress(0);
    try {
      const sizes = files.map(f => f.size);
      const total = sizes.reduce((a,b) => a+b, 0);
      const { data: created } = await api.post(base, { sizes });
      sessionStorage.setItem(key, created.job);
      setJob(created.job);
      let done = 0;
      for (const [index, file] of files.entries()) {
        for (let pos=0; pos<file.size; pos+=chunk) {
          const part=file.slice(pos,pos+chunk);
          await api.post(base+'/'+created.job+'/chunks/'+index+'?offset='+pos, part, { headers: { 'Content-Type': 'application/octet-stream' }, timeout: 120000 });
          done+=part.size; setProgress(Math.round(100*done/total));
        }
      }
    } catch { setError('Unggah terhenti. Periksa ukuran file, akses dan koneksi sebelum mencoba lagi.'); }
    finally { setBusy(false); }
  }
  async function download(name) {
    try {
      const res=await api.get(base+'/'+job+'/files/'+name,{responseType:'blob',timeout:120000});
      const link=document.createElement('a');
      link.href=URL.createObjectURL(res.data); link.download=name; link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    } catch { setError('Hasil tidak dapat diunduh.'); }
  }
  const report=data?.audit;
  return <section className="space-y-4 rounded-2xl border border-[var(--border)] p-5">
    <h2 className="text-lg font-semibold">FEGE / Bandwidth</h2>
    <p className="text-sm text-[var(--text-muted)]">CSV Huawei per jam · WIB · Maks. 500 MiB per file dan 1 GiB per batch. {production ? 'Tujuan produksi · nop_sidoarjo_fege_hourly. Hasil tersedia selama 24 jam.' : 'Mode uji tanpa perubahan database produksi.'}</p>
    <div className="flex flex-wrap items-center gap-3">
      <input aria-label="Pilih CSV Huawei" type="file" accept=".csv" multiple disabled={busy} className="max-w-full text-sm" onChange={e=>setFiles(Array.from(e.target.files || []))}/>
      <Button disabled={committing || busy || !files.length || ['queued','running'].includes(data?.state)} onClick={send}>Proses CSV</Button>
      {job && ['uploading','queued','running'].includes(data?.state) && <Button variant="outline" onClick={async()=>{try {await api.post(base+'/'+job+'/cancel');}catch{setError('Periksa status terakhir.');}}}>Batalkan</Button>}
    </div>
    <div role="status">{busy ? 'Mengunggah '+progress+'%' : labels[data?.state]}</div>
    {error && <p role="alert">{error}</p>}
    {report && <>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">{Object.entries(metrics).map(([k,label])=><div className="rounded-xl bg-[var(--surface-soft)] p-3" key={k}><dt className="text-xs">{label}</dt><dd className="text-xl font-semibold">{report[k].toLocaleString('id-ID')}</dd></div>)}</dl>
      {report.inputs.map((v,i)=><div key={i} className="text-sm">File {i+1} · {v.start} – {v.end} · {v.missing_hours} jam kosong dalam rentang file</div>)}
      {new Set(report.inputs.map(v=>v.start+' '+v.end)).size>1 && <p role="alert">Periode file berbeda. Tinjau cakupan tiap kelompok site.</p>}
      <div className="flex flex-wrap gap-3"><Button onClick={()=>download('fege.csv')}>Unduh CSV</Button><Button variant="outline" onClick={()=>download('review.csv')}>Unduh anomali</Button></div>
      <p role="status">{report.policy !== 2 ? 'Proses ulang CSV dengan aturan terbaru.' : 'NIL dan kapasitas nol dipisahkan. Data dengan kunci sama akan diperbarui jika nilainya berubah.'}</p>
      <Button variant="outline" disabled={committing || Boolean(data.production) !== production || report.policy !== 2 || report.inputs.some(v=>v.missing_hours)} onClick={async()=>{
        if (production && !window.confirm('Simpan '+report.ready.toLocaleString('id-ID')+' baris ke nop_sidoarjo_fege_hourly di produksi? Data dengan kunci yang sama akan diperbarui.')) return;
        setCommitting(true);
        try {
          setReceipt('');
          setError('');
          const {data: result}=await api.post(base+'/'+job+'/commit',{}, {params:production ? {confirm:job} : {},timeout:150000});
          setReceipt('Baris baru '+result.inserted+' · Diperbarui '+result.updated+' · Tetap '+result.unchanged);
        } catch(e) {setError(e.response?.data?.detail || 'Impor gagal. Periksa status sebelum mengulangi.');}
        finally { setCommitting(false); }
      }}>{committing ? 'Menyimpan…' : production ? 'Simpan ke produksi' : 'Commit ke database uji'}</Button>
      <p role="status">{receipt}</p>
      <div className="max-h-80 overflow-auto"><table className="whitespace-nowrap text-left text-xs"><thead><tr>{Object.keys(data.preview[0] || {}).map(k=><th key={k} className="p-2">{k}</th>)}</tr></thead><tbody>{data.preview.map((row,i)=><tr key={i}>{Object.entries(row).map(([k,v])=><td className="p-2" key={k}>{v}</td>)}</tr>)}</tbody></table></div>
    </>}
  </section>;
}
