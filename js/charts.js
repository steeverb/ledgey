// Small SVG charts, drawn by hand so there are no chart libraries to load.

import { esc, money } from './util.js';

// segments: [{ value, color, id, label }]
export function donut(segments, { size = 180, thickness = 26, selected = null, center = '', centerSub = '' } = {}) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  const r = (size - thickness) / 2;
  const c = size / 2;
  const circ = 2 * Math.PI * r;
  let offset = 0;
  const arcs = total > 0 ? segments.filter((s) => s.value > 0).map((s) => {
    const len = (s.value / total) * circ;
    const dim = selected && selected !== s.id ? ' opacity="0.35"' : '';
    const arc = `<circle r="${r}" cx="${c}" cy="${c}" fill="none" stroke="${esc(s.color)}" stroke-width="${thickness}"
      stroke-dasharray="${len.toFixed(2)} ${(circ - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}"
      transform="rotate(-90 ${c} ${c})" data-action="donut-pick" data-id="${esc(s.id)}"${dim}><title>${esc(s.label)}: ${money(s.value)}</title></circle>`;
    offset += len;
    return arc;
  }).join('') : `<circle r="${r}" cx="${c}" cy="${c}" fill="none" stroke="var(--line)" stroke-width="${thickness}"/>`;
  return `<svg class="donut" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Spending by category">
    ${arcs}
    <text x="${c}" y="${c - 4}" text-anchor="middle" class="donut-value">${esc(center)}</text>
    <text x="${c}" y="${c + 16}" text-anchor="middle" class="donut-sub">${esc(centerSub)}</text>
  </svg>`;
}

// Vertical bars. items: [{ label, value, href, highlight }]
// Negative values hang below a zero line (used for net income).
export function bars(items, { height = 160, color = 'var(--green)', negColor = 'var(--red)', format = (v) => money(v, { whole: true }) } = {}) {
  const w = 560;
  const pad = 26;
  const max = Math.max(1, ...items.map((i) => i.value));
  const min = Math.min(0, ...items.map((i) => i.value));
  const span = max - min || 1;
  const plotH = height - pad * 2;
  const zeroY = pad + (max / span) * plotH;
  const slot = w / Math.max(1, items.length);
  const bw = Math.min(56, slot * 0.6);
  const body = items.map((it, i) => {
    const x = i * slot + (slot - bw) / 2;
    const h = (Math.abs(it.value) / span) * plotH;
    const y = it.value >= 0 ? zeroY - h : zeroY;
    const fill = it.value >= 0 ? color : negColor;
    const op = it.highlight === false ? ' opacity="0.45"' : '';
    const valueY = it.value >= 0 ? y - 6 : y + h + 14;
    const bar = `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, h).toFixed(1)}" rx="3" fill="${fill}"${op}><title>${esc(it.label)}: ${esc(format(it.value))}</title></rect>`;
    const linkOpen = it.href ? `<a href="${esc(it.href)}">` : '';
    const linkClose = it.href ? '</a>' : '';
    return `${linkOpen}${bar}${linkClose}
      <text x="${(x + bw / 2).toFixed(1)}" y="${valueY.toFixed(1)}" text-anchor="middle" class="bar-value">${esc(format(it.value))}</text>
      <text x="${(x + bw / 2).toFixed(1)}" y="${height - 6}" text-anchor="middle" class="bar-label">${esc(it.label)}</text>`;
  }).join('');
  return `<svg class="bars" viewBox="0 0 ${w} ${height}" preserveAspectRatio="xMidYMid meet" role="img">
    <line x1="0" x2="${w}" y1="${zeroY.toFixed(1)}" y2="${zeroY.toFixed(1)}" stroke="var(--line)"/>
    ${body}
  </svg>`;
}

// A simple line with dots. items: [{ label, value }]
export function line(items, { height = 150, format = (v) => money(v, { whole: true }) } = {}) {
  const w = 560;
  const padX = 30;
  const padY = 22;
  const vals = items.map((i) => i.value);
  const max = Math.max(...vals);
  const min = Math.min(...vals);
  const span = max - min || Math.abs(max) || 1;
  const x = (i) => padX + (i * (w - padX * 2)) / Math.max(1, items.length - 1);
  const y = (v) => padY + ((max - v) / span) * (height - padY * 2 - 16);
  const pts = items.map((it, i) => `${x(i).toFixed(1)},${y(it.value).toFixed(1)}`).join(' ');
  const dots = items.map((it, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(it.value).toFixed(1)}" r="3.5" fill="var(--green)"><title>${esc(it.label)}: ${esc(format(it.value))}</title></circle>
    <text x="${x(i).toFixed(1)}" y="${height - 4}" text-anchor="middle" class="bar-label">${esc(it.label)}</text>`).join('');
  return `<svg class="line" viewBox="0 0 ${w} ${height}" preserveAspectRatio="xMidYMid meet" role="img">
    <polyline points="${pts}" fill="none" stroke="var(--green)" stroke-width="2"/>
    ${dots}
  </svg>`;
}

// A progress bar with an optional TODAY marker. pct is 0..1+; today is 0..1 or null.
export function progress(pct, { state = 'ok', today = null, label = '' } = {}) {
  const w = Math.min(100, Math.max(0, pct * 100));
  const marker = today != null && today > 0 && today < 1
    ? `<span class="today" style="left:${(today * 100).toFixed(1)}%"><span>TODAY</span></span>` : '';
  return `<div class="progress ${state}" role="progressbar" aria-valuenow="${Math.round(pct * 100)}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(label)}">
    <div class="fill" style="width:${w.toFixed(1)}%"></div>${marker}
  </div>`;
}

// A horizontal stacked bar for "where it sits". parts: [{ value, color, label }]
export function stack(parts) {
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0) || 1;
  return `<div class="stack">${parts.filter((p) => p.value > 0).map((p) =>
    `<span style="width:${((p.value / total) * 100).toFixed(2)}%;background:${esc(p.color)}" title="${esc(p.label)}"></span>`).join('')}</div>`;
}
