import {isSitePoint,pointMasterCode} from './siteMaster.js';

export function siteMapLabel(route,point) {
  if (!isSitePoint(point)) return '';
  const code=point.site_master?.site_id || point.site_code || pointMasterCode(route,point);
  if (code) return code;
  const label=point.label.trim();
  return label.length<=12 ? label : '';
}

const overlaps=(a,b)=>a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top;

export function placeSchematicLabels(points) {
  const occupied=points.map(({x,y})=>({left:x-20,right:x+20,top:y-20,bottom:y+20}));
  const placed=new Map();
  for (const {id,x,y,label} of points) {
    if (!label) continue;
    const width=6+label.length*9;
    const centered=Math.min(696-width,Math.max(4,x-width/2));
    const candidates=[[centered,y+22],[centered,y-40],[x+22,y-9],[x-width-22,y-9]];
    for (const [left,top] of candidates) {
      const box={left,top,right:left+width,bottom:top+18};
      if (box.left<4 || box.right>696 || box.top<4 || box.bottom>412 || occupied.some(item=>overlaps(box,item))) continue;
      placed.set(id,box);
      occupied.push(box);
      break;
    }
  }
  return placed;
}
