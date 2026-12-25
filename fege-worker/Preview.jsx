import {useEffect, useState} from 'react';
import {createRoot} from 'react-dom/client';
import './index.css';
import api from './services/api';
import FegePanel from './features/management-data/FegePanel';
import {Button} from './components/ui/button';
import {Input} from './components/ui/input';
import {ThemeProvider} from './hooks/useTheme';

function Trial(){
 const [signed,setSigned]=useState(false);
 const [error,setError]=useState('');
 useEffect(()=>{api.get('/session').then(()=>setSigned(true)).catch(()=>setSigned(false));},[]);
 async function login(e){
  e.preventDefault();
  const body=Object.fromEntries(new FormData(e.currentTarget));
  try {await api.post('/login',body);setSigned(true);setError('');}
  catch(err){setError(err.response?.status===429?'Coba lagi dalam satu menit.':'Login gagal. Periksa akun uji.');}
 }
 return <main className="mx-auto max-w-6xl p-5 md:p-12">
  <header className="mb-8 flex items-center justify-between"><div>
   <p className="text-xs font-bold uppercase tracking-widest text-red-500">NOD · Development</p>
   <h1 className="mt-2 text-3xl font-bold">Management Data</h1>
  </div>
  {signed && <Button variant="outline" onClick={async()=>{await api.post('/logout',{});sessionStorage.removeItem('nod.fege.dev.job');setSigned(false);}}>Keluar</Button>}</header>
  {signed ? <FegePanel/> : <form onSubmit={login} className="mx-auto mt-14 grid max-w-sm gap-4 rounded-2xl border border-[var(--border)] p-6">
   <h2 className="text-xl font-semibold">Masuk ke pengujian FEGE</h2>
   <label>Username<Input autoComplete="username" name="username" required className="mt-2"/></label>
   <label>Password<Input type="password" autoComplete="current-password" name="password" required className="mt-2"/></label>
   {error && <p role="alert">{error}</p>}<Button type="submit">Masuk</Button>
  </form>}
 </main>;
}
createRoot(document.getElementById('root')).render(<ThemeProvider><Trial/></ThemeProvider>);
