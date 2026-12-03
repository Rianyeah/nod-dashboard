import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import react from '@vitejs/plugin-react';
import { JSDOM } from 'jsdom';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let vite;
let SiteDetailModal;

before(async () => {
  vite = await createServer({
    configFile: false,
    plugins: [react()],
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { middlewareMode: true, ws: false, watch: null },
    appType: 'custom',
  });
  ({ default: SiteDetailModal } = await vite.ssrLoadModule('/src/components/SiteDetailModal.jsx'));
});

after(async () => {
  await vite?.close();
});

function renderModal(detail, captureMode = false) {
  const html = renderToStaticMarkup(createElement(SiteDetailModal, {
    data: { Siteid: 'TEST001', ...detail },
    captureMode,
  }));
  return new JSDOM(html).window.document;
}

function section(document, title) {
  return [...document.querySelectorAll('section')].find(
    (element) => element.querySelector('h4')?.textContent === title,
  );
}

test('displays filled master fields in their matching sections in the modal and capture', () => {
  const detail = {
    L700: '2',
    'List Near End': 'NEAR001',
    'List Far End': 'FAR001',
    'Program Name': 'Program QA',
    'Detail PO dan SOW': 'Pemasangan perangkat',
    'Tanggal done PO': '2/19/2026',
  };

  for (const captureMode of [false, true]) {
    const document = renderModal(detail, captureMode);
    assert.match(section(document, 'Teknologi')?.textContent ?? '', /L7002/);
    assert.match(section(document, 'Transport')?.textContent ?? '', /List Near EndNEAR001/);
    assert.match(section(document, 'Transport')?.textContent ?? '', /List Far EndFAR001/);
    assert.match(section(document, 'Program & PO')?.textContent ?? '', /Program NameProgram QA/);
    assert.match(section(document, 'Program & PO')?.textContent ?? '', /Detail PO dan SOWPemasangan perangkat/);
    assert.match(section(document, 'Program & PO')?.textContent ?? '', /Tanggal Done PO2\/19\/2026/);
    assert.equal(section(document, 'Data Lainnya'), undefined);
  }
});

test('hides Program & PO when its master fields are empty', () => {
  const document = renderModal({
    'Program Name': ' ',
    'Detail PO dan SOW': '#N/A',
    'Tanggal done PO': null,
  });

  assert.equal(section(document, 'Program & PO'), undefined);
  assert.equal(section(document, 'Data Lainnya'), undefined);
});

test('shows RCA Dominan once in the scorecard immediately after Total Outage', () => {
  const document = renderModal({ rca_dominan: 'power', 'WDM STATUS': 'CONNECTED' });
  const scorecard = document.querySelector('dl');
  const labels = [...(scorecard?.querySelectorAll('dt') ?? [])].map((label) => label.textContent);
  assert.deepEqual(labels, ['Availability', 'Total Outage', 'RCA Dominan', 'Total Cell']);
  assert.equal(scorecard.querySelectorAll('dd')[2].textContent, 'power');
  assert.doesNotMatch(section(document, 'Monitoring')?.textContent ?? '', /RCA Dominan/);
  assert.equal(document.body.textContent.match(/RCA Dominan/g)?.length, 1);
});

test('moves Site Class to the header with the matching tier color', () => {
  for (const [key, tier, color] of [
    ['Site Class', 'Gold', 'rgb(251, 191, 36)'],
    ['site_class', 'Silver', 'rgb(148, 163, 184)'],
  ]) {
    const document = renderModal({ [key]: tier, 'Type Site': 'Outdoor', avg_availability: 99.95 });
    const badge = document.querySelector(`[aria-label="Site Class: ${tier}"]`);
    assert.equal(badge?.textContent, tier);
    assert.equal(badge.style.color, color);
    assert.doesNotMatch(document.body.textContent, /Healthy/);
    assert.doesNotMatch(section(document, 'Info Site')?.textContent ?? '', /Class/);
    assert.equal(section(document, 'Data Lainnya'), undefined);
  }
});

test('displays years without grouping while retaining numeric formatting for other rows', () => {
  const document = renderModal({ tahun: 2026, 'Tahun Pembuatan': 2016, 'Kapasitas Genset': 12000 });
  assert.match(section(document, 'Periode Data')?.textContent ?? '', /Tahun2026/);
  assert.match(section(document, 'Genset')?.textContent ?? '', /Tahun Pembuatan2016/);
  assert.ok(section(document, 'Genset')?.textContent.includes((12000).toLocaleString()));
});

test('uses a tight Y-axis for near-100 availability without clipping a perfect month', async () => {
  const { getAvailabilityTrendScale } = await import('../utils/siteAvailabilityTrend.js');
  assert.deepEqual(getAvailabilityTrendScale([99.88, 99.95, 100]), {
    domain: [99.85, 100],
    ticks: [99.85, 99.9, 99.95, 100],
  });
});

test('keeps a stable scale for constant availability and includes lower months', async () => {
  const { getAvailabilityTrendScale } = await import('../utils/siteAvailabilityTrend.js');
  assert.deepEqual(getAvailabilityTrendScale([100, 100]), {
    domain: [99.98, 100],
    ticks: [99.98, 99.99, 100],
  });
  assert.deepEqual(getAvailabilityTrendScale([98, 51, 93]), {
    domain: [40, 100],
    ticks: [40, 60, 80, 100],
  });
});
