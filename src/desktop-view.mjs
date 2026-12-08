import {activityOverview} from './activity-summary.mjs';
import { providerGroups, cardsForView } from './provider-groups.mjs';
import { allowancePools, allowanceDial, allowanceLegend } from './allowance-dial.mjs';
import { miniReading, miniCredit } from './mini-view.mjs';
import { activityCaption, allowanceSummary, paidUsageMarkup, paidLimitText } from './metric-view.mjs';
import { providerFor, providerLogo } from './provider-branding.mjs';
import { monthlyInsights, sourceCost, mileageRows } from './insights.mjs';
import { esc, usd } from './insight-view.mjs';
import { formatCount } from './model.mjs';

export const DESKTOP_QUERY = '(min-width: 1000px) and (min-height: 760px), (min-width: 1200px) and (min-height: 640px), (min-width: 1400px) and (min-height: 480px)';
const state = c => c.status === 'stale' ? 'Stale reading' : c.status === 'refreshing' ? 'Refreshing…' : ['setup', 'unconnected'].includes(c.status) ? 'Needs connection' : c.partial ? 'Partial history' : 'Connected';

export { reportedDays } from './usage-visuals.mjs';
import { reportedDays, activityPlot } from './usage-visuals.mjs';
function dailyChart(card, month) {
  const points = reportedDays(card, month), days = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
  if (!points.length) return `<div class="desk-chart-empty"><strong>${card.monthly === 0 ? 'No daily usage reported' : 'Daily history unavailable'}</strong><span>${esc(card.historyNote || 'This source has not supplied daily readings for the selected month. Its allowance and balance stay separate.')}</span></div>`;
  const max = Math.max(1, ...points.map(p => p.value));
  const bars = points.map(p => { const x = (Number(p.date.slice(8)) - .5) / days * 600, h = p.value / max * 112; return `<rect x="${x - 5}" y="${120 - Math.max(1, h)}" width="10" height="${Math.max(1, h)}" rx="1"><title>${esc(p.date)}: ${formatCount(p.value)} ${esc(card.unit || 'tokens')}</title></rect>`; }).join('');
  return `<div class="desk-chart-scale"><span>${formatCount(max)} ${esc(card.unit || 'tokens')} / day</span><span>${points.length} reported day${points.length === 1 ? '' : 's'}</span></div><svg class="desk-chart" viewBox="0 0 600 126" preserveAspectRatio="none" role="img" aria-label="${esc(card.title)} daily reported ${esc(card.unit || 'tokens')} for ${esc(month)}. Gaps mean no reading."><path d="M0 8H600M0 64H600M0 120H600"/>${bars}</svg><div class="desk-chart-scale"><span>01</span><span>${esc(month)} · ${card.chartZone === 'PT' ? 'PT' : 'UTC'} · gaps are unreported</span><span>${days}</span></div>`;
}
export const ALL_SOURCES = 'all';
// Every source in one chart. Token sources stack into one bar per day; a source that did not
// report a day adds no segment (never a zero). Credits, ACUs and other units are not tokens, so
// they stay beside the chart in their own unit and are never added to the stack.
const unitOf = card => card.unit || 'tokens';
function allSourcesChart(cards, month) {
  const days = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
  const rows = cards.map(card => ({ card, points: reportedDays(card, month) }));
  const stacked = rows.filter(r => unitOf(r.card) === 'tokens' && r.points.length);
  const separate = rows.filter(r => unitOf(r.card) !== 'tokens' && r.points.length);
  const missing = rows.filter(r => !r.points.length);
  const byDay = new Map();
  for (const { card, points } of stacked) for (const p of points) {
    const day = Number(p.date.slice(8));
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push({ card, value: p.value, date: p.date });
  }
  const totals = [...byDay.values()].map(parts => parts.reduce((sum, part) => sum + part.value, 0));
  const max = Math.max(1, ...totals);
  const zones = [...new Set([...stacked, ...separate].map(r => r.card.chartZone === 'PT' ? 'PT' : 'UTC'))].join(' / ') || 'UTC';
  const bars = [...byDay.entries()].map(([day, parts]) => {
    const x = (day - .5) / days * 600, total = parts.reduce((sum, part) => sum + part.value, 0);
    const silent = stacked.filter(r => !parts.some(part => part.card.id === r.card.id)).map(r => r.card.title);
    const tip = `${parts[0].date}: ${formatCount(total)} reported tokens\n${parts.map(part => `${part.card.title}: ${formatCount(part.value)}`).join('\n')}${silent.length ? `\nNot reported: ${silent.join(', ')}` : ''}`;
    let y = 120;
    const segments = parts.map(part => { const h = part.value / max * 112; y -= h; return h > 0 ? `<rect data-source="${esc(part.card.id)}" x="${x - 5}" y="${y}" width="10" height="${h}"/>` : ''; }).join('');
    return `<g class="desk-stack"><title>${esc(tip)}</title>${segments || `<rect x="${x - 5}" y="119" width="10" height="1"/>`}</g>`;
  }).join('');
  const key = (r, reading) => `<span class="desk-key" data-source="${esc(r.card.id)}" data-provider="${providerFor(r.card.id) || ''}"${reading === undefined ? '' : ' data-separate'}><i aria-hidden="true"></i>${esc(r.card.title)}${reading === undefined ? '' : ` <b>${reading}</b>`}</span>`;
  const peak = r => `${formatCount(Math.max(...r.points.map(p => p.value)))} ${esc(unitOf(r.card))} peak${r.card.chartZone === 'PT' ? ' · PT' : ''}`;
  const legend = `<div class="desk-keys" aria-label="Chart key">${stacked.map(r => key(r)).join('')}${separate.length ? `<span class="desk-key-group" title="Different units are never added to the token stack.">Not tokens</span>${separate.map(r => key(r, peak(r))).join('')}` : ''}${missing.length ? `<span class="desk-key-group">No daily history</span>${missing.map(r => key(r, r.card.monthly === 0 ? 'none reported' : 'not reported')).join('')}` : ''}</div>`;
  const chart = stacked.length ? `<svg class="desk-chart desk-chart-stacked" viewBox="0 0 600 126" preserveAspectRatio="none" role="img" aria-label="Reported tokens per day for ${esc(month)}, stacked by ${stacked.map(r => esc(r.card.title)).join(', ')}. Gaps mean no reading. ${separate.map(r => esc(r.card.title)).join(', ')} use other units and are not included."><path d="M0 8H600M0 64H600M0 120H600"/>${bars}</svg>` : `<div class="desk-chart-empty"><strong>No daily token history</strong><span>No token source has supplied daily readings for the selected month. Other units are listed below.</span></div>`;
  return `<div class="desk-chart-scale"><span>${stacked.length ? `${formatCount(max)} tokens / day · stacked by source` : 'Tokens / day'}</span><span>${byDay.size} reported day${byDay.size === 1 ? '' : 's'}</span></div>${chart}<div class="desk-chart-scale"><span>01</span><span>${esc(month)} · ${zones} · gaps are unreported</span><span>${days}</span></div>${legend}`;
}
export function desktopView(snapshot, view, context, selectedId) {
  const cards = cardsForView(snapshot, view), i = monthlyInsights(snapshot);
  const all = selectedId === ALL_SOURCES && cards.length > 1;
  const selected = all ? null : cards.find(c => c.id === selectedId) || cards.find(c => reportedDays(c, snapshot.month).length) || cards[0];
  const attention = snapshot.cards.filter(c => ['stale', 'setup', 'unconnected'].includes(c.status)).length;
  const metric = (label, value, note) => `<div class="desk-metric" title="${esc(note)}"><span>${esc(label)}</span><strong title="${esc(value)}">${esc(value)}</strong><small>${esc(note)}</small></div>`;
  const overview = view === 'overview';
  const metrics = metric('Known monthly cost', usd(i.total), `${i.completeSources}/${snapshot.cards.length} complete`) + metric('Usage value', usd(i.estimatedValue), `${i.valueSources}/${snapshot.cards.length} priced · not a charge`) + metric('Longest-running', i.oldest?.title || 'Add start dates', i.oldest ? `${i.oldest.age.years.toFixed(1)} years · entered locally` : 'Entered locally') + (overview ? '<button class="overview-chip overview-activity-trigger" type="button" id="overview-activity-trigger" popovertarget="overview-activity">Activity breakdown <span aria-hidden="true">↗</span></button>' : activityOverview(i));
  const renderRow = c => {
    const cost = sourceCost(c, snapshot.settings, snapshot.month), credit = miniCredit(c);
    if (overview) return `<button class="desk-source-row" type="button" data-provider="${providerFor(c.id)}" data-state="${esc(c.status)}" data-action="details" data-id="${esc(c.id)}" aria-label="Details for ${esc(c.title)}: ${esc(miniReading(c))} · ${esc(state(c))}" title="${esc([activityCaption(c, snapshot.month), state(c), credit.title, paidLimitText(c)].filter(Boolean).join(' · '))}"><span class="overview-source-name"><i class="allotment-status" data-state="${esc(c.status)}" aria-hidden="true">●</i>${esc(c.title)}</span><strong>${esc(miniReading(c))}</strong><span class="overview-chevron" aria-hidden="true">›</span></button>`;
    return `<button class="desk-source-row" data-provider="${providerFor(c.id)}" data-state="${esc(c.status)}" data-action="details" data-id="${esc(c.id)}" aria-label="Details for ${esc(c.title)}: ${esc(miniReading(c))}; ${esc(state(c))}; ${esc(credit.title)}; usage value ${usd(cost.value.total)}; known cost ${usd(cost.total)}${cost.partial ? '; incomplete cost components' : ''}; ${esc(allowanceSummary(c, snapshot.settings?.showRemainingAllowance))}"><span class="allotment-source-top"><strong>${esc(c.title)}</strong><i class="allotment-status" data-state="${esc(c.status)}" title="${esc(state(c))}">${['stale','setup','unconnected'].includes(c.status) ? '!' : '●'}</i><b>${esc(miniReading(c))}</b><span aria-hidden="true">›</span></span><span class="allotment-source-caption">${esc(activityCaption(c, snapshot.month))}</span><span class="allotment-balance" title="${esc(credit.title)}"><span>${esc(credit.label)}</span><strong>${esc(credit.text)}</strong></span>${paidUsageMarkup(c)}<span class="allotment-source-cost"><span>Cost <b>${usd(cost.total)}${cost.partial ? ' *' : ''}</b></span><span>Value <b>${usd(cost.value.total)}${cost.value.partial && cost.value.total !== null ? ' ~' : ''}</b></span></span></button>`;
  };
  const groups = view === 'overview' ? providerGroups(cards) : cards.map(c => ({ provider: providerFor(c.id), title: c.title, cards: [c] }));
  const instruments = groups.map(group => {
    const pools = allowancePools(group.cards), primary = group.cards[0], plan = group.cards.find(c => c.plan)?.plan;
    const paid = group.cards.filter(c => c.paidUsage?.capReached).map(c => `<span class="allotment-cap" title="Cap reached · paid usage unavailable · ${esc(allowanceSummary(c, snapshot.settings?.showRemainingAllowance))}" aria-label="Cap reached · paid usage unavailable">Paid cap</span>`).join('');
    return `<section class="desk-provider" data-provider="${group.provider}" data-member-count="${group.cards.length}" aria-label="${esc(group.title)}"><header><span class="source-icon">${providerLogo(primary.id)}</span><h2>${esc(group.title)}</h2>${paid || (plan ? `<span class="allotment-plan">${esc(plan)}</span>` : '')}</header><div class="allotment-stage">${allowanceDial(pools, snapshot.settings?.showRemainingAllowance)}${allowanceLegend(pools, snapshot.settings?.showRemainingAllowance)}</div><div class="allotment-activity-label">Activity · ${esc(new Date(snapshot.month + '-01T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }))} <small>Balances · current</small></div><div class="desk-provider-rows">${group.cards.map(renderRow).join('')}</div></section>`;
  }).join('');
  return `<section class="desktop-workspace allowance-workspace${overview ? ' overview-polish' : ''}" aria-label="Desktop dashboard">${context}<div class="desk-metrics">${metrics}</div>${overview ? `<section class="overview-activity-pop" id="overview-activity" popover aria-label="Monthly activity breakdown"><header><h2>Activity breakdown</h2><button type="button" class="overview-chip" popovertarget="overview-activity" popovertargetaction="hide" aria-label="Close activity breakdown" autofocus>Done</button></header>${activityOverview(i)}<button class="overview-chip" type="button" data-view="insights">Open Insights <span aria-hidden="true">↗</span></button></section>` : ''}<section class="desk-ledger" aria-label="Provider allowances"><div class="desk-section-heading"><h1 aria-label="Allowances · current">Allowances <span>current</span></h1><span>${snapshot.cards.some(c => c.status === 'refreshing') ? 'Refreshing sources' : attention ? `${attention} need attention` : 'All sources connected'}${overview ? '' : ' · select a source for details'}</span></div><div class="desk-instruments" data-count="${groups.length}">${instruments}</div></section><div class="desk-analysis"><section class="desk-history"${all ? ' data-all-sources' : ` data-provider="${providerFor(selected?.id)}"`} aria-label="Daily source activity"><div class="desk-section-heading"><h2>Daily activity</h2><select id="analytics-source" aria-label="Chart source">${cards.length > 1 ? `<option value="${ALL_SOURCES}" ${all ? 'selected' : ''}>All sources</option>` : ''}${cards.map(c => `<option value="${c.id}" ${selected?.id === c.id ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}</select></div>${all ? allSourcesChart(cards, snapshot.month) : selected ? dailyChart(selected, snapshot.month) : '<p class="desk-muted">No sources in this view.</p>'}<p class="desk-chart-note">${esc(all ? 'Token sources are stacked into one daily bar. Credits, ACUs and other units are listed beside it and never added. Own-key traffic can overlap sources, so the stacked total can double count it.' : selected?.coverage || 'Source scope only. Allowances and credit balances are current; activity follows the selected month.')}</p></section><section class="desk-models" aria-label="Model mileage"><div class="desk-section-heading"><h2>Model mileage</h2><button class="desk-model-link" data-view="insights">All models ↗</button></div><div class="desk-model-list">${(rows => rows.length ? rows.map(m => `<div class="desk-model"><span class="desk-rank">·</span><span><strong>${esc(m.title)}</strong><small>${esc(m.detail)}</small><svg viewBox="0 0 100 2" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="2" class="desk-track"/><rect width="${m.width}" height="2"/></svg></span><strong>${formatCount(m.amount)}<small>${esc(m.unit)}</small></strong></div>`).join('') : '<p class="desk-empty">Model activity has not been reported yet. No model preference is inferred from allowances.</p>')(mileageRows(i, 4))}</div><p class="desk-chart-note">Named records keep their own activity unit. A token total without model names stays on its own row and is not assigned to a model.</p></section></div><footer class="desk-footer"><span>* Incomplete cost components · ~ partial pricing / activity · USD</span><span>${overview ? '<button class="desk-model-link overview-narrow-insights" type="button" data-view="insights">Model mileage &amp; insights ↗</button>' : ''} Data stays on your Mac</span></footer></section>`;
}
