import { useEffect, useRef, useId, useMemo } from 'react';
import {
  AreaChart,
  Area,
  LabelList,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  CartesianGrid,
} from 'recharts';
import {
  X,
  MapPin,
  ClipboardList,
  Radio,
  Zap,
  Wifi,
  Server,
  Battery,
  Eye,
  Database,
  CalendarDays,
} from 'lucide-react';
import { formatPayload, formatRevenue } from '../utils/formatters';
import { getAvailabilityTrendScale } from '../utils/siteAvailabilityTrend';
import { getSiteClassColors } from '../utils/siteClassColors';

const EMPTY_VALUES = new Set(['', '#N/A', 'N/A', '#REF!', null, undefined]);
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const CHART_HEIGHT = 140;
const SITE_CLASS_KEYS = ['Site Class', 'site_class'];

const FIELD_GROUPS = [
  {
    title: 'Lokasi',
    icon: MapPin,
    fields: [
      ['Kabupaten', ['Kabupaten/KOTA', 'kabupaten', 'Kabupaten']],
      ['Kecamatan', ['Kecamatan']],
      ['Desa', ['Desa']],
      ['NOP', ['NOP']],
      ['Cluster', ['New Cluster', 'cluster']],
      ['Latitude', ['Latitude', 'latitude']],
      ['Longitude', ['Longitude', 'longitude']],
      ['Alamat', ['Alamat']],
    ],
  },
  {
    title: 'Info Site',
    icon: Radio,
    fields: [
      ['Type', ['Type Site', 'type_site']],
      ['Category', ['Category Site']],
      ['Status', ['Status Site', 'status_site']],
      ['OA Date', ['OA DATE']],
      ['TP', ['TP']],
      ['Brand Type', ['Brand Type', 'Brand']],
      ['Jumlah Cell', ['jumlah_cell']],
    ],
  },
  {
    title: 'Teknologi',
    icon: Wifi,
    renderMode: 'technology',
    fields: [
      ['Band NE', ['Band NE']],
      ['DCS1800', ['DCS1800']],
      ['GSM900', ['GSM900']],
      ['L700', ['L700']],
      ['L900', ['L900']],
      ['L1800', ['L1800']],
      ['L2100', ['L2100']],
      ['L2300', ['L2300']],
      ['NR2100', ['NR2100', 'N2100']],
      ['NR2300', ['NR2300', 'N2300']],
      ['LTE NB-IoT', ['LTE NB-IoT']],
      ['NE Type', ['ne_type', 'NE Type']],
      ['Software Version', ['software_version', 'Software Version']],
    ],
  },
  {
    title: 'Power',
    icon: Zap,
    fields: [
      ['Backup Power', ['BACKUP POWER BY']],
      ['Backup Time Battery', ['Backup Time Battery']],
      ['Type Battery', ['Type Battery']],
      ['Jumlah Battery', ['Jumlah Battery']],
      ['Umur Battery', ['Umur Battery (Tahun)']],
      ['Garansi Battery', ['Status Garansi Battery']],
      ['Tgl Install Battery', ['Tgl Install Battery']],
      ['Belting Battery', ['Belting Battery']],
      ['Rectifier', ['Jenis Rectifier']],
      ['Total Load Rectifier', ['Total Load Rectifier']],
      ['Jumlah Modul', ['Jumlah Modul']],
      ['ID PLN', ['ID PLN']],
      ['Nama IDPEL', ['idpel_name']],
      ['Kapasitas PLN', ['Kap PLN (VA)']],
    ],
  },
  {
    title: 'Genset',
    icon: Battery,
    fields: [
      ['Genset Fix', ['Genset Fix']],
      ['Status Genset', ['Status Genset']],
      ['Kapasitas Genset', ['Kapasitas Genset']],
      ['Tahun Pembuatan', ['Tahun Pembuatan']],
      ['Merk Genset', ['Merk Genset']],
      ['SN Genset', ['SN Genset']],
      ['Jalur Pemadaman', ['Jalur Pemadaman']],
    ],
  },
  {
    title: 'Transport',
    icon: Server,
    fields: [
      ['Transport Type', ['Transport Type']],
      ['List Near End', ['List Near End']],
      ['List Far End', ['List Far End']],
      ['Jenis Infra', ['Jenis Infra']],
      ['Kriteria PM Site', ['Kriteria PM Site']],
      ['BBLTI', ['BBLTI']],
      ['Modem Transport', ['modem_transport']],
      ['Jumper Modem', ['jumper_modem']],
    ],
  },
  {
    title: 'Monitoring',
    icon: Eye,
    fields: [
      ['WDM', ['WDM STATUS', 'WDM']],
      ['NMS Rectifier', ['NMS RECTI STATUS', 'NMS']],
      ['EMU', ['EMU STATUS', 'EMU']],
      ['ENVA', ['ENVA STATUS', 'ENVA']],
      ['Dual EAS', ['dual_eas', 'Dual EAS']],
      ['BBLTI Software', ['bblti_software', 'BBLTI Software']],
      ['Relokasi Battery', ['Relokasi Batt']],
      ['Remark', ['REMARK']],
    ],
  },
  {
    title: 'Program & PO',
    icon: ClipboardList,
    fields: [
      ['Program Name', ['Program Name']],
      ['Detail PO dan SOW', ['Detail PO dan SOW']],
      ['Tanggal Done PO', ['Tanggal done PO']],
    ],
  },
];

/* ── Helpers ────────────────────────────────────────── */

function isEmptyValue(value) {
  if (EMPTY_VALUES.has(value)) return true;
  if (typeof value === 'string') {
    const normalized = value.trim().toUpperCase();
    if (EMPTY_VALUES.has(value.trim())) return true;
    if (normalized.startsWith('#N/A') || normalized.startsWith('#REF!')) return true;
  }
  return false;
}

function getFirstValue(data, keys) {
  for (const key of keys) {
    if (!isEmptyValue(data[key])) return data[key];
  }
  return null;
}

function formatValue(value) {
  if (value == null) return '-';
  if (typeof value === 'number') return Number.isInteger(value) ? value.toLocaleString() : value.toLocaleString(undefined, { maximumFractionDigits: 4 });
  return String(value);
}

function minutesLabel(value) {
  if (isEmptyValue(value)) return 'N/A';
  const minutes = Number(value);
  if (Number.isNaN(minutes)) return formatValue(value);
  if (minutes < 1) return '< 1 min';
  if (minutes < 60) return `${Math.round(minutes)} min`;
  return `${Math.floor(minutes / 60).toLocaleString()} jam ${Math.round(minutes % 60)} min`;
}

function getAvailColor(v) {
  if (v == null || Number.isNaN(v)) return 'var(--text-muted)';
  if (v >= 99.5) return 'var(--success)';
  if (v >= 95) return 'var(--warning)';
  return 'var(--danger)';
}

function formatPerformancePeriod(trxMonth) {
  const match = /^(\d{4})-(\d{2})$/.exec(trxMonth || '');
  if (!match) return 'Periode tidak tersedia';
  const monthIndex = Number(match[2]) - 1;
  return `${MONTH_LABELS[monthIndex] || match[2]} ${match[1]}`;
}

function formatMom(value) {
  if (value == null || !Number.isFinite(Number(value))) return '–';
  const numericValue = Number(value);
  return `${numericValue > 0 ? '+' : ''}${numericValue.toFixed(1)}%`;
}

/* ── Chart Tooltip ──────────────────────────────────── */

function ChartTooltip({ active, payload, labelFormatter }) {
  if (!active || !payload?.length) return null;
  const val = payload[0]?.value;
  const label = labelFormatter ? labelFormatter(payload[0]?.payload) : payload[0]?.payload?.label || '';
  return (
    <div className="min-w-[90px] rounded-lg border border-[var(--border-light)] bg-[var(--bg-surface)] px-3 py-2 text-xs shadow-xl">
      <p className="mb-1 whitespace-nowrap text-[10px] text-[var(--text-muted)]">{label}</p>
      <p
        className="whitespace-nowrap font-mono text-sm font-bold leading-none"
        style={{ color: val != null ? (val >= 99.5 ? 'var(--success)' : val >= 95 ? 'var(--warning)' : 'var(--danger)') : 'var(--text-muted)' }}
      >
        {val != null ? `${Number(val).toFixed(2)}%` : 'N/A'}
      </p>
    </div>
  );
}

/* ── TrendCard (Recharts-based) ─────────────────────── */

function TrendCard({ title, chartData, accent = 'var(--chart-success)', labelFormatter }) {
  const gradientId = useId();
  const hasData = chartData.length > 0;
  const average = hasData
    ? chartData.reduce((sum, point) => sum + point.value, 0) / chartData.length
    : null;
  const { domain, ticks } = getAvailabilityTrendScale(chartData.map((point) => point.value));

  return (
    <div data-capture-chart className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-3">
      <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <h3 className="min-w-0 text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">{title}</h3>
        <span className="whitespace-nowrap font-mono text-sm font-black tabular-nums" style={{ color: accent }}>
          {average == null ? 'N/A' : `${average.toFixed(2)}%`}
        </span>
      </div>

      {hasData ? (
        <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
          <AreaChart data={chartData} margin={{ top: 24, right: 4, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={accent} stopOpacity={0.22} />
                <stop offset="95%" stopColor={accent} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 5" stroke="var(--chart-grid)" vertical={false} />
            <XAxis
              dataKey="label"
              height={22}
              interval={0}
              padding={{ left: 14, right: 14 }}
              tick={{ fontSize: 10, fill: 'var(--text-secondary)' }}
              axisLine={{ stroke: 'var(--border)' }}
              tickLine={false}
            />
            <YAxis
              width={48}
              tick={{ fontSize: 9, fill: 'var(--text-muted)' }}
              domain={domain}
              ticks={ticks}
              allowDataOverflow
              tickFormatter={(value) => `${Number(value.toFixed(2))}%`}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              content={<ChartTooltip labelFormatter={labelFormatter} />}
              allowEscapeViewBox={{ x: true, y: true }}
              wrapperStyle={{ outline: 'none', zIndex: 60 }}
              cursor={{ stroke: 'var(--text-muted)', strokeDasharray: '4 4', strokeOpacity: 0.4 }}
            />
            <ReferenceLine y={99.5} stroke="var(--success)" strokeDasharray="3 3" strokeOpacity={0.4} />
            <ReferenceLine y={95} stroke="var(--warning)" strokeDasharray="3 3" strokeOpacity={0.4} />
            <Area
              type="linear"
              dataKey="value"
              stroke={accent}
              strokeWidth={2.5}
              fill={`url(#${gradientId})`}
              isAnimationActive={false}
              dot={{ r: 3.5, fill: accent, stroke: 'var(--bg-elevated)', strokeWidth: 1.5 }}
              activeDot={{ r: 5, fill: accent, stroke: 'var(--bg-surface)', strokeWidth: 2 }}
            >
              <LabelList
                dataKey="value"
                position="top"
                offset={8}
                formatter={(value) => `${value.toFixed(2)}%`}
                fill="var(--text-primary)"
                className="font-mono font-semibold"
                style={{ fontSize: 'clamp(7px, 1.3vw, 10px)' }}
              />
            </Area>
          </AreaChart>
        </ResponsiveContainer>
      ) : (
        <div className="flex items-center justify-center text-xs text-[var(--text-muted)]" style={{ height: CHART_HEIGHT }}>
          Data trend tidak tersedia
        </div>
      )}
    </div>
  );
}

/* ── InfoRow ────────────────────────────────────────── */

function InfoRow({ label, value }) {
  if (isEmptyValue(value)) return null;
  return (
    <div className="grid grid-cols-[140px_minmax(0,1fr)] gap-3 border-b border-[var(--border)] py-1.5 last:border-0">
      <span className="text-[11px] text-[var(--text-muted)]">{label}</span>
      <span className="min-w-0 text-right text-[11px] font-semibold leading-snug text-[var(--text-primary)] break-words">
        {/^Tahun(?: |$)/i.test(label) ? String(value) : formatValue(value)}
      </span>
    </div>
  );
}

/* ── BandPill (for Teknologi section) ───────────────── */

function BandPill({ label, count }) {
  if (isEmptyValue(count) || Number(count) === 0) return null;
  const num = Number(count);
  const maxBar = 8; // Scale relative to typical max cells per band
  const barWidth = Math.min(100, (num / maxBar) * 100);
  return (
    <div className="flex items-center gap-2 py-1">
      <span className="w-[72px] shrink-0 text-[11px] font-medium text-[var(--text-muted)]">{label}</span>
      <div className="relative flex-1 h-[18px] rounded-full bg-[var(--border)] overflow-hidden">
        <div
          className="absolute inset-y-0 left-0 rounded-full"
          style={{
            width: `${barWidth}%`,
            background: 'linear-gradient(90deg, var(--primary), var(--primary-light))',
            minWidth: '18px',
          }}
        />
      </div>
      <span className="w-[24px] shrink-0 text-right font-mono text-[11px] font-bold text-[var(--text-primary)]">{num}</span>
    </div>
  );
}

/* ── Section ────────────────────────────────────────── */

function Section({ icon: Icon, title, children }) {
  return (
    <section className="rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] overflow-hidden">
      <div className="flex items-center gap-2 border-b border-[var(--border)] bg-[var(--bg-surface)] px-3 py-2">
        <Icon className="h-3.5 w-3.5 text-[var(--primary-light)]" />
        <h4 className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--text-secondary)]">{title}</h4>
      </div>
      <div className="px-3 py-2">{children}</div>
    </section>
  );
}

/* ── Compact Metric Cards ───────────────────────────── */

function MonthlyMetricCard({ label, value, color }) {
  return (
    <div className="flex min-h-[78px] min-w-0 flex-col justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-3">
      <dt className="text-[11px] leading-tight text-[var(--text-muted)]">{label}</dt>
      <dd className="font-mono text-xl font-bold leading-tight tabular-nums [overflow-wrap:anywhere] xl:text-2xl" style={{ color }}>
        {value}
      </dd>
    </div>
  );
}

function PerformanceMetricCard({ label, value, formatter, mom, trxMonth, accent }) {
  const numericMom = mom == null ? null : Number(mom);
  const momColor = !Number.isFinite(numericMom)
    ? 'var(--text-muted)'
    : numericMom > 0
      ? 'var(--success)'
      : numericMom < 0
        ? 'var(--danger)'
        : 'var(--text-secondary)';

  return (
    <div className="@container flex min-h-[112px] min-w-0 flex-col justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-3">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">{label}</h3>
        <span className="font-mono text-xs font-black" style={{ color: momColor }}>
          {formatMom(mom)}
        </span>
      </div>
      <p
        className="font-mono font-black leading-tight tabular-nums [overflow-wrap:anywhere]"
        style={{ color: accent, fontSize: 'clamp(1.5rem, 15cqw, 2rem)' }}
      >
        {formatter(value)}
      </p>
      <p className="text-[10px] text-[var(--text-muted)]">
        MoM · {formatPerformancePeriod(trxMonth)}
      </p>
    </div>
  );
}

/* ── Main Modal ─────────────────────────────────────── */

export default function SiteDetailModal({ data, trendData = [], performanceData = null, onClose, captureMode = false }) {
  const closeBtnRef = useRef(null);
  const modalId = useId();

  // Lock body scroll while modal is open
  useEffect(() => {
    if (captureMode) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [captureMode]);

  // Auto-focus close button on mount
  useEffect(() => {
    if (captureMode) return undefined;
    closeBtnRef.current?.focus();
    return undefined;
  }, [captureMode]);

  // Handle Escape key
  useEffect(() => {
    if (captureMode) return undefined;
    const handler = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [captureMode, onClose]);

  const sixMonthChartData = useMemo(() =>
    trendData.slice(-6)
      .filter((row) => !isEmptyValue(row.avg_availability))
      .map(row => ({
        label: MONTH_LABELS[(Number(row.bulan) || 1) - 1] || row.bulan,
        value: Number(row.avg_availability),
        bulan: row.bulan,
        tahun: row.tahun,
      }))
      .filter(d => Number.isFinite(d.value)),
    [trendData],
  );

  if (!data) return null;

  const siteId = data.Siteid || data.site_id || '-';
  const siteName = data['Site Name'] || data.site_name || '';
  const siteClass = getFirstValue(data, SITE_CLASS_KEYS);
  const siteClassColors = getSiteClassColors(siteClass);
  const avail = data.avg_availability != null ? Number(data.avg_availability) : null;
  const availColor = getAvailColor(avail);
  const isCritical = avail != null && avail < 95;

  const usedKeys = new Set([
    'Siteid',
    'site_id',
    'Site Name',
    'site_name',
    ...SITE_CLASS_KEYS,
    'avg_availability',
    'total_outage_menit',
    'jumlah_hari_data',
    'rca_dominan',
    'Bulan',
    'bulan',
    'Tahun',
    'tahun',
    'OA DATE',
    'cek',
    'Cek',
    'row_number',
  ]);
  FIELD_GROUPS.forEach(group => group.fields.forEach(([, keys]) => keys.forEach(key => usedKeys.add(key))));

  const remainingRows = Object.entries(data)
    .filter(([key, value]) => !usedKeys.has(key) && !isEmptyValue(value))
    .sort(([a], [b]) => a.localeCompare(b));

  return (
    <div
      className={captureMode
        ? 'site-detail-dialog site-detail-dialog--capture relative flex w-full justify-center'
        : 'fixed inset-0 z-50 flex items-center justify-center p-4 animate-fade-in'}
      onClick={captureMode ? undefined : onClose}
      role="dialog"
      aria-modal={captureMode ? undefined : 'true'}
      aria-labelledby={`${modalId}-title`}
    >
      {!captureMode && <div className="absolute inset-0 bg-[var(--overlay-scrim)] backdrop-blur-sm" />}

      <div
        className={`site-detail-modal relative flex w-full max-w-[1080px] flex-col rounded-[var(--noc-radius-lg)] border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)] ${captureMode ? 'site-detail-modal--capture' : 'max-h-[calc(100vh-48px)] overflow-hidden animate-fade-in-scale'}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Accent stripe at top */}
        <div className="h-[3px] w-full shrink-0" style={{ background: `linear-gradient(90deg, ${availColor}, var(--primary-light))` }} />

        {/* Header */}
        <div className="shrink-0 border-b border-[var(--border)] bg-[var(--bg-elevated)] px-5 py-4">
          <button
            ref={closeBtnRef}
            onClick={captureMode ? undefined : onClose}
            className="absolute right-3 top-4 flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-[var(--bg-hover)]"
            aria-label="Tutup detail site"
            aria-hidden={captureMode || undefined}
            tabIndex={captureMode ? -1 : undefined}
          >
            <X className="h-4 w-4 text-[var(--text-muted)]" />
          </button>

          <div className="flex min-w-0 items-center gap-3 pr-10">
            <div
              className={`h-3.5 w-3.5 shrink-0 rounded-full ${isCritical ? 'animate-pulse-ring' : ''}`}
              style={{ backgroundColor: availColor, boxShadow: `0 0 12px ${availColor}` }}
            />
            <div className="min-w-0">
              <h2 data-capture-title id={`${modalId}-title`} className="font-mono text-lg font-black leading-tight text-[var(--text-primary)]">{siteId}</h2>
              <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">{siteName}</p>
            </div>
            {siteClass && (
              <span
                aria-label={`Site Class: ${siteClass}`}
                className="ml-auto max-w-[42%] shrink-0 truncate rounded-full border border-[var(--border-strong)] bg-[var(--bg-hover)] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]"
                style={siteClassColors && {
                  color: siteClassColors.text,
                  backgroundColor: siteClassColors.bg,
                  borderColor: `${siteClassColors.text}45`,
                }}
              >
                {siteClass}
              </span>
            )}
          </div>
        </div>

        {/* Scrollable content with fade mask indicator */}
        <div className="site-detail-scroll flex-1 overflow-y-auto px-5 py-4">
          {/* ── Charts Row ─── */}
          <div className="mb-4 grid gap-3 md:grid-cols-2">
            <TrendCard
              title="Avg Avail 6 Month"
              chartData={sixMonthChartData}
              accent={avail != null && avail < 95 ? 'var(--chart-danger)' : 'var(--chart-success)'}
              labelFormatter={(d) => `${MONTH_LABELS[(Number(d?.bulan) || 1) - 1]} ${d?.tahun || ''}`}
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <PerformanceMetricCard
                label="Revenue"
                value={performanceData?.total_revenue}
                formatter={formatRevenue}
                mom={performanceData?.revenue_mom_pct}
                trxMonth={performanceData?.trx_month}
                accent="var(--primary-light)"
              />
              <PerformanceMetricCard
                label="Payload"
                value={performanceData?.total_payload}
                formatter={formatPayload}
                mom={performanceData?.payload_mom_pct}
                trxMonth={performanceData?.trx_month}
                accent="var(--chart-info)"
              />
            </div>
          </div>

          {/* ── Monthly Scorecard ─── */}
          <div className="mb-4 rounded-lg border border-[var(--border)] bg-[var(--bg-elevated)] p-3">
            <h3 className="mb-3 text-[11px] font-black uppercase tracking-[0.12em] text-[var(--text-secondary)]">Monthly Scorecard</h3>
            <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <MonthlyMetricCard label="Availability" value={avail != null && !Number.isNaN(avail) ? `${avail.toFixed(2)}%` : 'N/A'} color={availColor} />
              <MonthlyMetricCard label="Total Outage" value={minutesLabel(data.total_outage_menit)} color="var(--danger)" />
              <MonthlyMetricCard label="RCA Dominan" value={getFirstValue(data, ['rca_dominan']) ?? '-'} color="var(--warning)" />
              <MonthlyMetricCard label="Total Cell" value={data.jumlah_cell ?? '-'} color="var(--primary-light)" />
            </dl>
          </div>

          {/* ── Info Sections Grid ─── */}
          <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-[minmax(0,0.92fr)_minmax(0,0.92fr)_320px]">
            {FIELD_GROUPS.map((group) => {
              const rows = group.fields
                .map(([label, keys]) => [label, getFirstValue(data, keys)])
                .filter(([, value]) => !isEmptyValue(value));

              if (!rows.length) return null;

              // Special rendering for Teknologi section — horizontal bar pills
              if (group.renderMode === 'technology') {
                const bandLabels = new Set([
                  'DCS1800', 'GSM900', 'L700', 'L900', 'L1800', 'L2100', 'L2300',
                  'NR2100', 'NR2300', 'LTE NB-IoT',
                ]);
                return (
                  <Section key={group.title} icon={group.icon} title={group.title}>
                    {rows.map(([label, value]) => bandLabels.has(label)
                      ? <BandPill key={label} label={label} count={value} />
                      : <InfoRow key={label} label={label} value={value} />)}
                  </Section>
                );
              }

              return (
                <Section key={group.title} icon={group.icon} title={group.title}>
                  {rows.map(([label, value]) => (
                    <InfoRow key={label} label={label} value={value} />
                  ))}
                </Section>
              );
            })}

            {remainingRows.length > 0 && (
              <Section icon={Database} title="Data Lainnya">
                {remainingRows.map(([key, value]) => (
                  <InfoRow key={key} label={key} value={value} />
                ))}
              </Section>
            )}

            <Section icon={CalendarDays} title="Periode Data">
              <InfoRow label="Bulan" value={data.Bulan || data.bulan} />
              <InfoRow label="Tahun" value={data.Tahun || data.tahun} />
            </Section>

          </div>
        </div>
      </div>
    </div>
  );
}
