import test from 'node:test';
import assert from 'node:assert/strict';
import { desktopView, reportedDays } from '../src/desktop-view.mjs';
import { wideView } from '../src/wide-view.mjs';
import { demoCards } from '../src/fixtures.mjs';
const snapshot = {month:'2026-10',settings:{},cards:demoCards('2026-10'),demo:true};
test('desktop and wide layouts expose an exhausted paid cap with or without a separate allowance', () => {
  for (const creditBalances of [[], [{ label:'Fable allowance remaining',value:198.38,unit:'USD',allowance:true }]]) {
    const s={...snapshot,cards:[{...snapshot.cards[1],creditBalances,paidUsage:{capReached:true,used:21.31,limit:20,unit:'USD'}}]};
    for (const desktop of [true,false]) {
      const html=wideView(s,'overview',{desktop});
      assert.match(html,/Cap reached/);
      assert.match(html,/paid usage unavailable/);
      assert.match(html,/\$21.31 used of \$20.00/);
    }
  }
});
test('desktop instruments preserve eight sources, filters and source details without stretched tiles', () => {
  for(const [view,count] of [['overview',8],['account',4],['api',5]]) {
    const html = wideView(snapshot,view,{desktop:true});
    assert.equal((html.match(/class="desk-source-row"/g)||[]).length,count);
    assert.doesNotMatch(html,/class="wide-instrument"/);
    assert.doesNotMatch(html,/style="/);
    assert.match(html,/Allowances · current/);assert.match(html,/Balances · current/);
    assert.match(html,/not an extra charge/);assert.match(html,/before credits \/ tax/);
  }
  assert.match(wideView(snapshot,'overview'),/class="wide-instrument"/);
  assert.match(wideView(snapshot,'insights',{desktop:true}),/Monthly provider costs/);
});
test('daily chart excludes future, invalid and other-month days while preserving reported zero and gaps', () => {
  const c={daily:[{date:'2026-10-01',value:0},{date:'2026-10-03',value:12},{date:'2026-10-04',value:20},{date:'2026-09-01',value:25},{date:'2026-10-32',value:3},{date:'2026-10-00',value:4},{date:'2026-10-02',value:null}]};
  assert.deepEqual(reportedDays(c,'2026-10','2026-10-03'),[{date:'2026-10-01',value:0},{date:'2026-10-03',value:12}]);
});
test('chart selection stays within active filter and missing history is explicit', () => {
  const html=desktopView(snapshot,'api','', 'claude');
  assert.doesNotMatch(html,/<option value="claude"/);
  assert.match(html,/<option value="openai" selected>/);
  const empty={...snapshot,cards:[{...snapshot.cards[0],daily:[],monthly:null,title:'<script>bad</script>',status:'stale'}]};
  const rendered=desktopView(empty,'overview','');
  assert.match(rendered,/Daily history unavailable/);assert.match(rendered,/Stale reading/);
  assert.doesNotMatch(rendered,/<script>/);assert.match(rendered,/&lt;script&gt;/);
});
test('daily activity All sources stacks token sources and keeps other units beside the chart', () => {
  const today = new Date().toISOString().slice(0, 10), month = today.slice(0, 7), first = month + '-01';
  const day = (value, date = first) => [{ date, value }];
  const cards = demoCards(month).map(c => ({
    codex: { ...c, daily: day(300) }, claude: { ...c, daily: day(100) }, cursor: { ...c, daily: [] }, openai: { ...c, daily: [] },
    anthropic: { ...c, daily: [] }, elevenlabs: { ...c, daily: day(9000) }, ollama: { ...c, daily: [] }, devin: { ...c, daily: day(4) } }[c.id] || c));
  const s = { month, settings: {}, demo: true, cards };
  const html = desktopView(s, 'overview', '', 'all');
  assert.match(html, /<option value="all" selected>All sources<\/option>/);
  // One stacked bar: 300 + 100 tokens. Credits and ACUs are never added to it.
  assert.match(html, /400 tokens \/ day · stacked by source/);
  assert.equal((html.match(/<g class="desk-stack">/g) || []).length, 1);
  assert.match(html, /<rect data-source="codex" x="[^"]+" y="36" width="10" height="84"\/><rect data-source="claude" x="[^"]+" y="8" width="10" height="28"\/>/);
  assert.doesNotMatch(html, /<rect data-source="(elevenlabs|devin)"/);
  assert.match(html, /Not tokens<\/span>[^]*?ElevenLabs <b>9K credits peak<\/b>[^]*?Devin <b>4 acus peak · PT<\/b>/);
  // Sources without a reading that day are named as not reported, never drawn as zero.
  assert.match(html, /No daily history<\/span>[^]*?Cursor <b>(not|none) reported<\/b>/);
  assert.match(html, /never added/);
  // The single-source picker is unchanged and All is not offered when only one source is in view.
  assert.match(desktopView(s, 'overview', '', 'codex'), /class="desk-chart"/);
  assert.doesNotMatch(desktopView({ ...s, cards: [cards[0]] }, 'overview', '', 'all'), /value="all"|desk-stack/);
});
