export function getAvailabilityTrendScale(values) {
  if (!values.length) return { domain: [0, 100], ticks: [0, 25, 50, 75, 100] };

  const min = Math.min(...values);
  const max = Math.max(...values);
  const floor = Math.min(0, min);
  const ceiling = Math.max(100, max);
  const padding = Math.max((max - min) * 0.15, 0.02);
  const lower = Math.max(floor, min - padding);
  const upper = Math.min(ceiling, max + padding);

  const targetStep = (upper - lower) / 3;
  const magnitude = 10 ** Math.floor(Math.log10(targetStep));
  const step = [1, 2, 2.5, 5, 10].map((multiple) => multiple * magnitude)
    .find((candidate) => candidate >= targetStep);
  const first = Math.floor(lower / step + 1e-9);
  const last = Math.ceil(upper / step - 1e-9);
  const ticks = Array.from({ length: last - first + 1 }, (_, index) => {
    const tick = (first + index) * step;
    return Math.max(floor, Math.min(ceiling, Number(tick.toFixed(4))));
  });

  return { domain: [ticks[0], ticks.at(-1)], ticks };
}
