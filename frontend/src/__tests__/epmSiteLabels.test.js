import assert from 'node:assert/strict';
import {test} from 'node:test';
import {pointMasterCode,siteMasterCode,sitePointLabel} from '../features/epm/siteMaster.js';
import {blankRoute,prepareReshape} from '../features/epm/routeEditing.js';
import {siteMapLabel,placeSchematicLabels} from '../features/epm/mapLabels.js';

test('site master labels resolve old code-only points and pasted master names',()=>{
  assert.equal(siteMasterCode('Site PSN100_Racibangil'),'PSN100');
  assert.equal(siteMasterCode('E_PSN100M41_RaciBangil-PTI'),'PSN100');
  assert.equal(siteMasterCode('EPM163_PSN100_POLPSRudenimidcRemot7'),'EPM163');
  const point={id:'end',type:'remote_sector',label:'Rudenim'};
  const route={end_site:'EPM163',points:[{id:'origin',type:'site'},point]};
  assert.equal(pointMasterCode(route,point),'EPM163');
  assert.equal(pointMasterCode(route,{...point,type:'sambungan'}),'');
  assert.equal(sitePointLabel(point,null),'Rudenim');
  assert.equal(sitePointLabel(point,{site_name:'Nama master'}),'Nama master');
});

test('new EPM destinations default to Remote Sector and reshaping preserves a saved choice',()=>{
  const anchors=[{id:'start',label:'PSN100',lat:-7.6,lng:112.8},{id:'end',label:'EPM163_Rudenim',lat:-7.61,lng:112.81}];
  const geometry={type:'LineString',coordinates:[[112.8,-7.6],[112.81,-7.61]]};
  const route=prepareReshape(blankRoute(),anchors,geometry,'manual');
  assert.equal(route.points[0].type,'site');
  assert.equal(route.points[1].type,'remote_sector');
  route.points[1].type='site';
  assert.equal(prepareReshape(route,anchors,geometry,'manual').points[1].type,'site');
});

test('map labels show short IDs without changing the full Site Master name',()=>{
  const point={id:'last',type:'remote_sector',label:'EPM155 Nama lama',site_master:{site_name:'EPM155 Nama Site Master lengkap'}};
  const route={end_site:'EPM155',points:[{id:'first',type:'site'},point]};
  assert.equal(siteMapLabel(route,point),'EPM155');
  assert.equal(sitePointLabel(point),'EPM155 Nama Site Master lengkap');
  assert.equal(siteMapLabel(route,{...point,type:'tipus'}),'');
});

test('schematic labels avoid pins, one another and the edge of the viewBox',()=>{
  const points=[
    {id:'start',x:51,y:100,label:'BGL011'},
    {id:'break',x:51,y:129,label:''},
    {id:'end',x:120,y:100,label:'EPM155'},
    {id:'edge',x:693,y:410,label:'EPM163'},
  ];
  const labels=placeSchematicLabels(points);
  assert.equal(labels.size,3);
  const boxes=[...labels.values()];
  for (const box of boxes) {
    assert.ok(box.left>=4 && box.right<=696 && box.top>=4 && box.bottom<=412);
    for (const point of points) {
      assert.ok(box.right<=point.x-20 || box.left>=point.x+20 || box.bottom<=point.y-20 || box.top>=point.y+20);
    }
  }
  for (let i=0;i<boxes.length;i++) for (const other of boxes.slice(i+1)) {
    const box=boxes[i];
    assert.ok(box.right<=other.left || box.left>=other.right || box.bottom<=other.top || box.top>=other.bottom);
  }
});
