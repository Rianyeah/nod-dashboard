import os, sys, json, csv, tempfile, subprocess, time, types
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

with tempfile.TemporaryDirectory() as folder:
    os.environ['FEGE_DIR']=folder
    os.environ['FEGE_BIN']=str(Path(sys.argv[1]).resolve())
    sys.path.insert(0,str(Path('backend').resolve()))
    user=types.SimpleNamespace(id=1)
    sys.modules["security"]=types.SimpleNamespace(require_permission=lambda perm:lambda:user)
    from routers.fege import router
    from services.fege_jobs import connection
    app=FastAPI()
    app.include_router(router)
    client=TestClient(app)
    raw=Path(folder)/'demo.csv'
    with raw.open('w',newline='') as f:
        w=csv.writer(f,quoting=csv.QUOTE_ALL)
        w.writerow(['Total 712,522 records'])
        w.writerow(['Start Time','Period (min)','NE Name','ETHPORT']+['VS.FEGE.'+i+'Speed (bit/s)' for i in ('TxMean','RxMean','TxMax','RxMax')]+['VS.FEGE.'+i+'TotalBW (kbit/s)' for i in ('Tx','Rx')])
        from datetime import datetime,timedelta
        times=[str(datetime(2026,12,13)+timedelta(hours=i)) for i in range(700)]
        for i in range(712522):
            j=i%1069
            name=('TST' if j%1055<999 else 'SIM')+f'{(j%1055)%999:03}_DEMO'
            port=f'Cabinet No.=0, Subrack No.=0, Slot No.=7, Port No.={int(j>=1055)}, Subboard Type=BASE_BOARD'
            v=([0 if i<1494 else 1,2,3,4]+([0,0] if i<27 else [1000000,1000000])) if i<266523 else (['NIL']*6 if i<267969 else [0]*6)
            w.writerow([times[i//1069],60,name,port,*v])
    job=client.post('/fege',json={'sizes':[raw.stat().st_size]}).json()['job']
    url='/fege/'+job
    user.id=2
    assert client.get(url).status_code==404
    user.id=1
    with raw.open('rb') as f:
        offset=0
        while chunk:=f.read(4*1024*1024):
            resp=client.post(url+'/chunks/0?offset='+str(offset),content=chunk)
            assert resp.status_code==200,resp.text
            if not offset:
                assert client.post(url+'/chunks/0?offset=0',content=b'x').status_code==409
            offset+=len(chunk)
    assert client.get(url).json()['state']=='queued'
    client.close()
    worker=subprocess.Popen([sys.executable,'backend/services/fege_jobs.py'])
    try:
        with TestClient(app) as client:
            for _ in range(300):
                result=client.get(url).json()
                if result['state'] not in ('running','queued'):break
                assert worker.poll() is None
                time.sleep(1)
            print(result['state'],result['audit'],flush=True)
            assert result['state']=='review'
            r=result['audit']
            assert [r[k] for k in ['raw','ready','sites','ports','all_zero','NIL','zero_capacity','one_way']]==[712522,266523,1055,1069,444553,1446,27,1494]
            assert len(result['preview'])==25
            assert client.get(url+'/files/review.csv').status_code==200
    finally:
        worker.terminate()
        worker.wait()
