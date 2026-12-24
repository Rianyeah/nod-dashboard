import csv,sys,subprocess,json,tempfile
from pathlib import Path
exe=Path(sys.argv[1]).resolve()
header=['Start Time','Period (min)','NE Name','ETHPORT']+['VS.FEGE.'+i+'Speed (bit/s)' for i in ('TxMean','RxMean','TxMax','RxMax')]+['VS.FEGE.'+i+'TotalBW (kbit/s)' for i in ('Tx','Rx')]
def write(p,n,gen):
 with open(p,'w',newline='') as f:
  w=csv.writer(f,quoting=csv.QUOTE_ALL)
  w.writerows([['Result:demo'],['Save Time:demo'],['User Name:DEMO'],[],[],[f'Total {n:,} records'],[],header])
  w.writerows(gen)
def row(i,v):
 return [f'2026-12-13 {i:02}:00:00',60,'E_TST001M21_DEMO','Cabinet No.=0, Subrack No.=0, Slot No.=7, Port No.=1, Subboard Type=BASE_BOARD',*v]
with tempfile.TemporaryDirectory() as d:
 a,b=Path(d)/'a.csv',Path(d)/'b.csv'
 x=row(0,[0,10123456,0,12000000,1000000,1000000])
 write(a,4,[x,row(1,[0]*6),row(2,['NIL']*6),row(3,[1,2,3,4,0,0])])
 write(b,2,[x,row(4,[1,2,3,4,999166,999166])])
 out=Path(d)/'out'
 r=json.loads(subprocess.check_output([exe,out,a,b]))
 assert [r[k] for k in ['ready','duplicate','all_zero','NIL','zero_capacity','one_way']]==[3,1,1,1,1,1]
 data=list(csv.reader(open(out/'fege.csv')))
 assert len(data)==4 and data[1]==['TST001','E_TST001M21_DEMO','0/0/7/1','2026-12-13T00:00:00+07:00','0.000000','10.123456','0.000000','12.000000','999.166','1000.000']
 for i,(count,items) in enumerate([(1,[row(0,[1]*6)]),(2,[x]),(1,[row(6,[1,2,3,4,0,0])])]):
  if i==2: items[0][2]='E_TST002_OTHER'
  write(b,count,items)
  dest=Path(d)/str(i)
  assert subprocess.run([exe,dest,a,b]).returncode and not (dest/'audit.json').exists()
 print('Huawei mapping, units, duplicate, NIL, conflict, truncation and capacity checks passed')
