use chrono::{NaiveDateTime,Timelike};
use rusqlite::{Connection,params};
use regex::Regex;
use serde_json::json;
use std::{env,path::Path,fs, error::Error};
type Result<T> = std::result::Result<T,Box<dyn Error>>;
const INPUT:[&str;10]=["Start Time","Period (min)","NE Name","ETHPORT","VS.FEGE.TxMeanSpeed (bit/s)","VS.FEGE.RxMeanSpeed (bit/s)","VS.FEGE.TxMaxSpeed (bit/s)","VS.FEGE.RxMaxSpeed (bit/s)","VS.FEGE.TxTotalBW (kbit/s)","VS.FEGE.RxTotalBW (kbit/s)"];
const HEADER:&str="site_id,ne_name,port,measured_at,tx_mean_mbps,rx_mean_mbps,tx_max_mbps,rx_max_mbps,period_capacity_min_mbps,period_capacity_max_mbps";
fn scaled(v:i64,k:usize)->String{
 let f=10i64.pow(k as u32);format!("{}.{:0width$}",v/f,v%f,width=k)
}
fn main()->Result<()>{
 let args:Vec<_>=env::args().skip(1).collect();
 if args.len()<2{return Err("usage: fege NEW_OUTPUT INPUT.csv ...".into())}
 let out=Path::new(&args[0]);fs::create_dir(out)?;
 let id=Regex::new(r"^(?:[A-Z]_)?([A-Z]{3}[0-9]{3})(?:[^0-9]|$)")?;
 let eth=Regex::new(r"^Cabinet No.=(\d+), Subrack No.=(\d+), Slot No.=(\d+), Port No.=(\d+)(?:,|$)")?;
 let dbpath=out.join("work.sqlite");
 let db=Connection::open(&dbpath)?;
 db.execute_batch("PRAGMA cache_size=-16384; PRAGMA temp_store=FILE;
 CREATE TABLE r(s TEXT,n TEXT,p TEXT,t TEXT,a INTEGER,b INTEGER,c INTEGER,d INTEGER,x INTEGER,y INTEGER,PRIMARY KEY(s,n,p,t)) WITHOUT ROWID; BEGIN;")?;
 let mut rev=csv::Writer::from_path(out.join("review.csv"))?;
 let mut hdr=vec!["file","row","reason"];hdr.extend(INPUT);rev.write_record(hdr)?;
 let (mut raw,mut nil,mut zeros,mut dup,mut bad,mut one,mut ready)=(0u64,0u64,0u64,0u64,0u64,0u64,0u64);
 let mut ranges=vec![];
 {
 let mut ins=db.prepare("INSERT INTO r VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING")?;
 for (idx,path) in args[1..].iter().enumerate(){
 let mut reader=csv::ReaderBuilder::new().flexible(true).has_headers(false).trim(csv::Trim::All).from_path(path)?;
 let mut iter=reader.records();let mut expected=None;
 let h=loop{
 let v=iter.next().ok_or("missing header")??;
 if v.iter().any(|c|c=="Start Time"){break v}
 if let Some(s)=v.get(0).and_then(|a|a.strip_prefix("Total ")){expected=Some(s.split_whitespace().next().ok_or("missing count")?.replace(",","").parse::<u64>()?)}
 };
 if h.len()!=10{return Err("invalid width".into())}
 let ix:Vec<usize>=INPUT.iter().map(|k|h.iter().position(|v|v==*k).ok_or("invalid header")).collect::<std::result::Result<_,_>>()?;
 let mut count=0;let mut hours=std::collections::BTreeSet::new();
 for item in iter{
 let v=item?;count+=1;raw+=1;
 if v.len()!=10||&v[ix[1]]!="60"{return Err(format!("invalid row {}",count).into())}
 let row:Vec<_>=ix.iter().map(|&i|&v[i]).collect();
 let date=NaiveDateTime::parse_from_str(row[0],"%Y-%m-%d %H:%M:%S")?;
 if date.minute()!=0||date.second()!=0{return Err("invalid hour".into())}
 hours.insert(date);
 let t=date.format("%Y-%m-%dT%H:%M:%S+07:00").to_string();
 let n=row[2];let site=id.captures(n).ok_or("invalid NE")?;
 let port=eth.captures(row[3]).ok_or("invalid port")?;
 let p=format!("{}/{}/{}/{}",&port[1],&port[2],&port[3],&port[4]);
 let mut flag=|reason:&str|->Result<()>{rev.write_record([&(idx+1).to_string()[..],&count.to_string()[..],reason].into_iter().chain(row.iter().copied()))?;Ok(())};
 if row[4..].contains(&"NIL"){nil+=1;flag("NIL")?;continue}
 let mut vals=[0i64;6];
 for (i,k) in row[4..].iter().enumerate(){if !k.bytes().all(|b|b.is_ascii_digit()){return Err("invalid metric".into())}vals[i]=k.parse()?}
 let [a,b,c,d,x,y]=vals;
 if a|b|c|d==0{zeros+=1;continue}
 if ins.execute(params![&site[1],n,p,t,a,b,c,d,x,y])?==0{
 let same:bool=db.query_row("SELECT a=?5 AND b=?6 AND c=?7 AND d=?8 AND x=?9 AND y=?10 FROM r WHERE s=?1 AND n=?2 AND p=?3 AND t=?4",params![&site[1],n,p,t,a,b,c,d,x,y],|r|r.get(0))?;
 if !same{return Err("conflicting duplicate".into())}dup+=1;continue
 }
 if x==0||y==0{bad+=1;flag("zero_capacity")?;continue}
 if a==0||b==0{one+=1}
 ready+=1;
 }
 if expected!=Some(count)||count==0{return Err("incomplete export".into())}
 let start=hours.first().unwrap();let end=hours.last().unwrap();
 ranges.push(json!({"rows":count,"start":start.to_string(),"end":end.to_string(),"hours":hours.len(),"missing_hours":(*end-*start).num_hours()+1-hours.len() as i64}));
 }
 }
 if ready==0{return Err("no active records".into())}
 db.execute_batch("COMMIT; CREATE TABLE caps AS SELECT s,n,p,min(min(x,y)) lo,max(max(x,y)) hi FROM r WHERE x>0 AND y>0 GROUP BY s,n,p; CREATE UNIQUE INDEX cp ON caps(s,n,p);")?;
 let mut w=csv::Writer::from_path(out.join("fege.part"))?;w.write_record(HEADER.split(','))?;
 {
 let mut q=db.prepare("SELECT s,n,p,t,a,b,c,d,lo,hi FROM r LEFT JOIN caps USING(s,n,p) WHERE x>0 AND y>0 ORDER BY s,n,p,t")?;
 let mut cur=q.query([])?;
 while let Some(r)=cur.next()?{
 let mut v=Vec::<String>::new();for i in 0..4{v.push(r.get(i)?)}
 for i in 4..10{v.push(scaled(r.get(i)?,if i<8{6}else{3}))}w.write_record(v)?;
 }
 }
 w.flush()?;drop(w);rev.flush()?;
 let sites:i64=db.query_row("SELECT count(distinct s) FROM caps",[],|r|r.get(0))?;
 let ports:i64=db.query_row("SELECT count(*) FROM caps",[],|r|r.get(0))?;
 drop(db);fs::remove_file(dbpath)?;
 let summary=json!({"policy":2,"inputs":ranges,"raw":raw,"ready":ready,"NIL":nil,"all_zero":zeros,"duplicate":dup,"zero_capacity":bad,"one_way":one,"sites":sites,"ports":ports});
 fs::rename(out.join("fege.part"),out.join("fege.csv"))?;
 fs::write(out.join("audit.json"),summary.to_string())?;println!("{}",summary);Ok(())
}