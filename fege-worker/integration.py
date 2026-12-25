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
            assert [r[k] for k in ['raw','ready','sites','ports','all_zero','NIL','zero_capacity','one_way']]==[712522,266496,1055,1069,444553,1446,27,1467]
            assert len(result['preview'])==25
            assert client.get(url+'/files/review.csv').status_code==200
    finally:
        worker.terminate()
        worker.wait()

    import asyncio, asyncpg
    async def init():
        con=await asyncpg.connect(os.environ['FEGE_DEV_DATABASE_URL'])
        await con.execute("""create schema fege_dev;
          create table fege_dev.imported(site_id text,ne_name text,port text,measured_at timestamptz,
          tx_mean_mbps numeric,rx_mean_mbps numeric,tx_max_mbps numeric,rx_max_mbps numeric,
          period_capacity_min_mbps numeric,period_capacity_max_mbps numeric,
          primary key(site_id,measured_at,ne_name,port))""")
        await con.close()
    asyncio.run(init())
    from services.fege_jobs import run_one, QUEUE, ACTIVE
    with TestClient(app) as client:
        assert client.post(url+'/commit').json()['inserted']==266496
        db=connection()
        def process(speed):
            with raw.open() as stream:
                lines=[next(stream) for _ in range(2)]
            payload=(lines[0].replace('712,522','1')+lines[1]+f'2026-12-13 00:00:00,60,E_TST001_SITE,"Cabinet No.=0, Subrack No.=0, Slot No.=7, Port No.=1, Subboard Type=BASE_BOARD",{speed},20,30,40,1000000,1000000\n').encode()
            jid=client.post('/fege',json={'sizes':[len(payload)]}).json()['job']
            endpoint='/fege/'+jid
            assert client.post(endpoint+'/chunks/0?offset=0',content=payload).status_code==200
            run_one(db,db.rpoplpush(QUEUE,ACTIVE))
            return endpoint+'/commit'
        clean=process(10)
        assert client.post(clean).json()==dict(updated=0,inserted=1,unchanged=0)
        assert client.post(clean).json()==dict(updated=0,inserted=0,unchanged=1)
        assert client.post(process(11)).json()==dict(inserted=0,updated=1,unchanged=0)
        print('PostgreSQL staging, replay, updates and anomaly exclusion passed')

        # Only exercise the production path against the disposable CI database.
        from sqlalchemy.ext.asyncio import create_async_engine
        from sqlalchemy.pool import NullPool
        import routers.fege as routes
        dsn=os.environ["FEGE_DEV_DATABASE_URL"]
        assert dsn=="postgresql://test:test@127.0.0.1:5432/test"
        async def prepare():
            con=await asyncpg.connect(dsn)
            await con.execute("CREATE TABLE public.nop_sidoarjo_fege_hourly (LIKE fege_dev.imported INCLUDING ALL)")
            await con.close()
        asyncio.run(prepare())
        sys.modules["database"]=types.SimpleNamespace(engine=create_async_engine(
            dsn.replace("postgresql://","postgresql+asyncpg://"),poolclass=NullPool))
        routes.PRODUCTION=True
        assert client.post(clean).status_code==409
        def confirmed(path):
            return client.post(path,params={"confirm":path.split("/")[-2]})
        assert confirmed(clean).json()==dict(inserted=1,updated=0,unchanged=0)
        assert confirmed(clean).json()==dict(inserted=0,updated=0,unchanged=1)
        assert confirmed(process(12)).json()==dict(inserted=0,updated=1,unchanged=0)
        assert confirmed(url+'/commit').json()['inserted']==266496
        print('Production confirmation, SQLAlchemy, full batch, replay and update passed')
