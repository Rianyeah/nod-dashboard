import {INCIDENT_STATUSES,POINT_COLORS,POINT_TYPES,wibLabel} from './routeEditing';
import {drawReportMap,fitText,reportKm} from './epmReportMap';
import {reportLegend,reportTableRows} from './epmJpg';

const ink='15343D', muted='4D6771', accent='08766D', rule='D9E3E4';
const inches=pixels=>pixels/100;
const points=pixels=>pixels*.72;
const decimal=new Intl.NumberFormat('id-ID',{maximumFractionDigits:1});

function position({x,y,w,h}) {
  return {x:inches(x),y:inches(y),w:inches(w),h:inches(h)};
}

function text(slide,value,x,baseline,w,{size=18,bold=false,color=ink,align='left'}={}) {
  slide.addText(String(value ?? ''),{
    ...position({x,y:baseline-size,w,h:size*1.3}),
    fontFace:'Arial',fontSize:points(size),bold,color,align,valign:'mid',margin:0,wrap:false,fit:'shrink',
  });
}

function rectangle(slide,box,fill,stroke=fill) {
  slide.addShape('rect',{...position(box),fill:{color:fill},line:{color:stroke,width:.5}});
}

function drawHeader(slide,scene) {
  const {layout,route,date}=scene;
  const {width,panelX:x,panelWidth:w}=layout;
  rectangle(slide,{x:0,y:0,w:width,h:7},accent);
  text(slide,'Peta Jalur EPM',40,48,x-60,{size:22,bold:true,color:accent});
  text(slide,route.name,40,106,x-61,{size:48,bold:true});
  text(slide,'Panjang trase',x,44,250,{size:17,color:muted});
  text(slide,reportKm(route.length_m),x,92,250,{size:41,bold:true});
  text(slide,date,x+260,43,w-260,{size:17,color:muted});
  text(slide,route.verification==='field'?'Terverifikasi lapangan':'Estimasi · Belum diverifikasi',
    x+260,78,w-260,{size:17,color:muted});
  text(slide,route.points.length+' titik',x+260,105,w-260,{size:17,color:muted});
  rectangle(slide,{x:40,y:125,w:width-80,h:1},rule);
}

function addMap(slide,scene,frame,box,{detail=false,hasFocusBox=false,inset}={}) {
  const {route,shape,cables,point}=scene;
  const {x,y,w,h}=box;
  const canvas=document.createElement('canvas');
  canvas.width=w;
  canvas.height=h;
  const overlays={numbers:[],labels:[]};
  drawReportMap(canvas.getContext('2d'),{x:0,y:0,w,h},frame,route,shape,cables,point,
    {detail,hasFocusBox,inset,overlays});
  const name=detail?'Peta zoom lokasi':'Peta lintasan';
  slide.addImage({data:canvas.toDataURL('image/png'),...position(box),altText:name,objectName:name});

  for(const {value,x:pinX,y:pinY,radius} of overlays.numbers) {
    const size=detail?11:13;
    text(slide,value,x+pinX-radius,y+pinY+size*.38,radius*2,{size,bold:true,color:'FFFFFF',align:'center'});
  }
  for(const {rect,label,distance,selected} of overlays.labels) {
    const nameSize=detail?13:16;
    const distanceSize=detail?11:13;
    slide.addText([
      {text:label,options:{bold:true,fontSize:points(nameSize),breakLine:true}},
      {text:distance,options:{color:'49616A',fontSize:points(distanceSize)}},
    ],{
      ...position({...rect,x:rect.x+x,y:rect.y+y}),
      fontFace:'Arial',color:ink,margin:[0,5,0,5],valign:'mid',wrap:false,fit:'shrink',
      fill:{color:selected?'FFF8E7':'FFFFFF'},line:{color:selected?'E8B14F':'CBDCDB',width:.65},
    });
  }
  text(slide,overlays.scale.value,x+18,y+h-22,overlays.scale.width,{size:detail?11:13,color:'173940'});
}

function addEvidence(slide,image,photo,box) {
  const {x,y,w,h}=box;
  const canvas=document.createElement('canvas');
  canvas.width=image.naturalWidth;
  canvas.height=image.naturalHeight;
  canvas.getContext('2d').drawImage(image,0,0);
  const scale=Math.min(w/canvas.width,h/canvas.height);
  const iw=canvas.width*scale, ih=canvas.height*scale;
  const caption=photo.caption || 'Foto bukti';
  rectangle(slide,box,'EDF2F2');
  slide.addImage({
    data:canvas.toDataURL('image/png'),...position({x:x+(w-iw)/2,y:y+(h-ih)/2,w:iw,h:ih}),
    altText:caption,objectName:'Foto bukti',
  });
  text(slide,caption,x,y+h+19,w,{size:14,color:muted});
}

function addIncident(slide,incident,x,y,w) {
  if(!incident) return;
  const status=INCIDENT_STATUSES[incident.status] || 'Belum dicatat';
  text(slide,[incident.ticket,status].filter(Boolean).join(' · '),x,y,w,{size:18,bold:true});
  const times=[incident.started_at && 'Mulai '+wibLabel(incident.started_at),
    incident.recovered_at && 'Pulih '+wibLabel(incident.recovered_at)].filter(Boolean);
  times.forEach((time,index)=>text(slide,time,x,y+23+index*19,w,{size:15,color:muted}));
}

function addPointTable(slide,scene) {
  const {route,point,layout,tableY,tableLimit}=scene;
  const {panelX:x,panelWidth:w}=layout;
  text(slide,'Urutan titik dan jarak',x,tableY,w,{size:22,bold:true});
  const columns=[32,w-222,102,88];
  const heading=['#','Titik','Dari awal','Δ meter'].map(text=>({text,options:{bold:true,fill:{color:'E8F1EF'}}}));
  const measure=document.createElement('canvas').getContext('2d');
  measure.font='bold 16px Arial';
  const rows=reportTableRows(route.points,tableLimit).map((entry,index)=>{
    if(!entry) return [{text:'…  Daftar lengkap tersedia di CSV titik',options:{colspan:4,color:muted}}];
    const {p,i}=entry;
    const values=[String(i+1),fitText(measure,p.label,columns[1]-14),reportKm(p.station_m),
      i && Number.isFinite(p.segment_m)?decimal.format(p.segment_m):'—'];
    const color=p.id===point?.id?'FFF6E1':index%2?'F6F9F9':'FFFFFF';
    return values.map((value,col)=>({text:value,options:{
      color:col===1?(POINT_COLORS[p.type] || '#'+ink).slice(1):muted,
      bold:col===1,fill:{color},align:col>=2?'right':'left',
    }}));
  });
  slide.addTable([heading,...rows],{
    x:inches(x),y:inches(tableY+13),w:inches(w),colW:columns.map(inches),
    h:inches(31*(rows.length+1)),rowH:inches(31),fontFace:'Arial',fontSize:points(15),margin:[.02,.065,.02,.065],
    color:ink,valign:'middle',border:{type:'solid',color:rule,pt:.5},autoPage:false,objectName:'Tabel urutan titik dan jarak',
  });
}

function addDetail(slide,scene) {
  const {point,incident,photo,image,zoom,detailFrame,inset,layout}=scene;
  const {map,panelX,panelWidth}=layout;
  const heading=point.label+' · '+reportKm(point.station_m);
  if(inset) {
    const x=map.x+inset.x,y=map.y+inset.y,contentY=y+57,pad=12;
    rectangle(slide,{x,y,w:inset.w,h:inset.h},'FFFFFF','B7CDCA');
    text(slide,'Zoom lokasi',x+pad,y+21,inset.w-2*pad,{size:14,bold:true,color:accent});
    text(slide,heading,x+pad,y+43,inset.w-2*pad,{size:19,bold:true});
    addMap(slide,scene,detailFrame,{x:x+pad,y:contentY,...zoom},{detail:true});
    if(image) addEvidence(slide,image,photo,{x:x+zoom.w+2*pad,y:contentY,w:inset.w-zoom.w-3*pad,h:zoom.h});
    addIncident(slide,incident,x+pad,contentY+zoom.h+(image?40:30),inset.w-2*pad);
    return;
  }
  text(slide,'Titik terpilih',panelX,150,panelWidth,{size:17,bold:true,color:accent});
  text(slide,point.label,panelX,187,panelWidth,{size:30,bold:true});
  text(slide,(POINT_TYPES[point.type] || 'Titik')+' · '+reportKm(point.station_m)+' dari site awal',
    panelX,214,panelWidth,{size:17,color:muted});
  addMap(slide,scene,detailFrame,zoom,{detail:true});
  rectangle(slide,{x:panelX+8,y:zoom.y+8,w:84,h:23},'FFFFFF');
  text(slide,'Zoom lokasi',panelX+16,zoom.y+24,75,{size:13,bold:true,color:accent});
  if(image) addEvidence(slide,image,photo,{x:panelX+zoom.w+12,y:zoom.y,w:panelWidth-zoom.w-12,h:zoom.h});
  addIncident(slide,incident,panelX,zoom.y+zoom.h+(image?51:46),panelWidth);
}

function drawFooter(slide,scene) {
  const {layout,route,point,cables,mainFrame}=scene;
  const {width,height,panelX,panelWidth}=layout;
  const y=height-88;
  let x=40;
  const measure=document.createElement('canvas').getContext('2d');
  measure.font='15px Arial';
  for(const [label,color] of reportLegend(route,point,cables)) {
    const hex=color.slice(1);
    const w=measure.measureText(label).width+10;
    slide.addShape('ellipse',{...position({x,y:y-11,w:11,h:11}),fill:{color:hex},line:{color:hex,width:0}});
    text(slide,label,x+17,y,w,{size:15,color:muted});
    x+=w+28;
  }
  rectangle(slide,{x:40,y:height-62,w:width-80,h:1},rule);
  text(slide,mainFrame.credits || 'Skema trase tersimpan',40,height-31,panelX-60,{size:14,color:muted});
  if(route.area) text(slide,route.area,panelX,height-31,panelWidth,{size:15,color:muted});
}

export async function buildReportPowerPoint(scene) {
  const {default:PptxGenJS}=await import('pptxgenjs');
  const {route,layout,compact,point,mainFrame,hasFocusBox,inset}=scene;
  const deck=new PptxGenJS();
  deck.title=route.name;
  deck.defineLayout({name:'EPM_REPORT',width:inches(layout.width),height:inches(layout.height)});
  deck.layout='EPM_REPORT';
  const slide=deck.addSlide();
  slide.background={color:'FFFFFF'};
  drawHeader(slide,scene);
  if(!compact) text(slide,'Peta lintasan',layout.map.x,layout.map.y-13,layout.map.w,{size:20,bold:true});
  addMap(slide,scene,mainFrame,layout.map,{hasFocusBox,inset});
  if(point) addDetail(slide,scene);
  if(!compact) addPointTable(slide,scene);
  drawFooter(slide,scene);
  return deck.write({outputType:'blob'});
}
