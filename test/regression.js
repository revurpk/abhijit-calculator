/* Regression suite for the Hindu Panchanga Calculator (index.html).
 *
 * Per the project CONSTITUTION, this must pass before every commit.
 * Run with:  npm test   (or: node test/regression.js)
 * Requires jsdom (a devDependency): npm install
 *
 * The app is a single self-contained index.html; this harness loads it into a
 * real DOM (jsdom), exercises the pure astronomy/jyotisha functions and the
 * interactive Sky-tab behaviours, and asserts known-good values from
 * Shri B.V. Raman's Muhurtha, Meeus, and earlier verification against the
 * SVBF-2026 calendar. It also fails on ANY runtime error and on undefined/NaN
 * leaks in rendered output.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => {
  const s = String((e.detail && e.detail.stack) || e.message || e);
  if (!s.includes('getContext')) errors.push('jsdomError: ' + s); // canvas favicon is expected
});
vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));

const dom = new JSDOM(HTML, { runScripts: 'dangerously', url: 'http://localhost/index.html', pretendToBeVisual: true, virtualConsole: vc });
const { window } = dom;
const doc = window.document;
const ev = (el, type) => el.dispatchEvent(new window.Event(type, { bubbles: true }));
const click = el => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
const X = window.eval.bind(window); // reach script-scoped `let` bindings (LOC, etc.)

let pass = 0, fail = 0;
const check = (name, cond, info = '') => { if (cond) pass++; else { fail++; console.log('  ✗ ' + name + (info ? '  ' + info : '')); } };
const sec = name => console.log('\n' + name);
const cellOverlays = id => doc.getElementById(id).querySelectorAll('.csign .csign-ref').length;

// ── Astronomy ───────────────────────────────────────────────
sec('Astronomy');
// Meeus worked example: Moon longitude at JDE 2448724.5 ≈ 133.162659° (±0.01°)
check('mlong Meeus example', Math.abs(window.mlong(2448724.5) - 133.162659) < 0.01, `(got ${window.mlong(2448724.5).toFixed(4)})`);
check('ayan ~24.2° in 2026', Math.abs(window.ayan(window.jd(new Date(2026,0,1,12,0,0))) - 24.2) < 0.2);
check('compassDir(NaN) safe', window.compassDir(NaN) === '—');
check('eclToHor finite at 89°N', (() => { const h = window.eclToHor(100, 5, 2461000, 89, -75); return Number.isFinite(h.alt) && Number.isFinite(h.az); })());
check('findRiseTime NaN-safe', window.findRiseTime(() => NaN, 2461000, 24) === null);

// ── Nakshatra / pada ────────────────────────────────────────
sec('Nakshatra & pada');
check('0° → Ashwini pada 1', window.nakAndPada(0).nIdx === 0 && window.nakAndPada(0).pada === 1);
check('359.99° → Revati pada 4', window.nakAndPada(359.99).nIdx === 26 && window.nakAndPada(359.99).pada === 4);
check('NaN → invalid flag', window.nakAndPada(NaN).invalid === true);

// ── 9-Tara (BV Raman Ch. III) ───────────────────────────────
sec('9-Tara');
{ const t = window.taraInfo(0, 21); check('Aswini→Sravana = Kshema, count 22', t.count === 22 && t.name === 'Kshema'); }
{ const t = window.taraInfo(3, 23); check('Rohini→Satabhisha = Vipat, cycle 3', t.count === 21 && t.name === 'Vipat' && t.cycle === 3); }
{ const ms = window.mitraStars(0); check('Aswini Mitra = Pushya/Anuradha/U.Bhadra', ms.mitra.join(',') === '7,16,25');
  check('Aswini Parama-Mitra = Ashlesha/Jyeshtha/Revati', ms.paramMitra.join(',') === '8,17,26'); }

// ── Ashtakuta (BV Raman Ch. IX) ─────────────────────────────
sec('Ashtakuta');
{ const k = window.ashtakuta(4, 22); check("Raman's Mrigashira×Dhanishtha total < 18", k.total < 18, `(got ${k.total})`);
  check('  Gana 0 (Deva×Rakshasa)', k.gana.score === 0);
  check('  Nadi 0 (same Pitta)', k.nadi.score === 0); }
check('same-nakshatra Nadi exemption → 8', window.ashtakuta(7, 7).nadi.score === 8);
{ let fired = false; outer: for (let b = 0; b < 27; b++) for (let g = 0; g < 27; g++) { if (b===g) continue; for (let pb=1;pb<=4;pb++) for (let pg=1;pg<=4;pg++) if (window.ashtakuta(b,g,pb,pg).nadi.padaException) { fired = true; break outer; } }
  check('pada-Nadi exception fires for some pair', fired); }

// ── Panchaka (BV Raman p.69) ────────────────────────────────
sec('Panchaka');
{ const p = window.panchaka(13, 1, 9, 6); check('tithi13+Sun+Ashlesha+Virgo = 29 → Agni', p.sum === 29 && p.remainder === 2 && p.name === 'Agni Panchaka'); }

// ── Lagna tyajya ────────────────────────────────────────────
sec('Lagna tyajya');
check('Aries 1.5° → Bhujanga', window.lagnaTyajya(1.5) && window.lagnaTyajya(1.5).zone === 'Bhujanga');
check('Gemini 15° → Gridhra', window.lagnaTyajya(2*30+15) && window.lagnaTyajya(2*30+15).zone === 'Gridhra');
check('Aries 5° → clear', window.lagnaTyajya(5) === null);

// ── DST / timezone ──────────────────────────────────────────
sec('Timezone (DST-aware)');
X("LOC.lat=40.598;LOC.lon=-74.611;LOC.tz=-300;LOC.iana='America/New_York';LOC.name='NJ';clearPCache();");
check('NY January → EST −300', X("resolveTz(new Date(2026,0,15))") === -300);
check('NY July → EDT −240', X("resolveTz(new Date(2026,6,15))") === -240);

// ── Custom-location validation ──────────────────────────────
sec('Custom locations');
X(`localStorage.setItem('pcCustomCities', JSON.stringify([
  {name:'Good Town',lat:14.4,lon:79.9},
  {name:'Bad Lat',lat:200,lon:10},
  {name:'Bad IANA',lat:10,lon:10,iana:'Not/AZone'},
  {name:'Nellore',lat:1,lon:1},
  'garbage', null, 42 ]));`);
{ const loaded = X('loadCustomCities()'); const names = loaded.map(c => c.name);
  check('valid kept', names.includes('Good Town'));
  check('bad lat dropped', !names.includes('Bad Lat'));
  check('bad IANA dropped', !names.includes('Bad IANA'));
  check('built-in dup dropped', !names.includes('Nellore')); }
X("localStorage.setItem('pcCustomCities','{not json');");
check('malformed JSON → empty', X('loadCustomCities()').length === 0);

// ── Sky tab: overlay auto-compute + slider ──────────────────
sec('Sky tab — overlays & slider');
doc.getElementById('scat').value = 'marriage'; ev(doc.getElementById('scat'), 'change');
check('participant slots built', !!doc.getElementById('pstar0') && !!doc.getElementById('pstar1'));
doc.getElementById('pbd0').value = '1990-06-15'; doc.getElementById('pbt0').value = '14:30';
const cityEl = doc.getElementById('pbc0'); cityEl.value = 'Delhi'; ev(cityEl, 'change'); // auto-compute, no button
check('overlay auto-computed', window.getParticipantMoments().length === 1);
check('overlay bodies in D-1 cells', cellOverlays('sky-d1') > 0, `(got ${cellOverlays('sky-d1')})`);
check('overlay bodies in D-N cells', cellOverlays('sky-dn') > 0);
// Bare star pick → scored but no overlay
doc.getElementById('scat').value = 'general'; ev(doc.getElementById('scat'), 'change');
const ps = doc.getElementById('pstar0'); ps.value = '5'; ev(ps, 'change');
check('bare star pick: no overlay', cellOverlays('sky-d1') === 0);
check('bare star pick: still scored', window.getParticipants().length === 1);
// Slider centred on solar noon
doc.getElementById('sky-date').value = '2026-07-04';
const noonMin = X("getSunTimes(new Date(2026,6,4,12,0,0), LOC.lat, LOC.lon).solarNoon");
const p2 = n => String(n).padStart(2, '0');
doc.getElementById('sky-time').value = `${p2(Math.floor(noonMin/60))}:${p2(Math.round(noonMin%60))}`;
window.renderSky();
check('slider ≈ 0 at solar noon', Math.abs(parseInt(doc.getElementById('sky-slider').value, 10)) <= 1);
{ const before = doc.getElementById('sky-d1').innerHTML; const sl = doc.getElementById('sky-slider');
  sl.value = '180'; ev(sl, 'input');
  check('slider drag re-renders chart', doc.getElementById('sky-d1').innerHTML !== before);
  check('slider drag sets time', doc.getElementById('sky-time').value !== `${p2(Math.floor(noonMin/60))}:${p2(Math.round(noonMin%60))}`); }

// ── Search result collapse/expand ───────────────────────────
sec('Search results');
doc.getElementById('scat').value = ''; ev(doc.getElementById('scat'), 'change');
doc.getElementById('ss').value = '2026-07-01'; doc.getElementById('se').value = '2026-07-31'; doc.getElementById('ssc').value = '0';
window.runSearch();
const items = [...doc.querySelectorAll('#sr .res-item')];
check('search produced results', items.length > 0, `(got ${items.length})`);
if (items.length) {
  click(items[Math.min(2, items.length-1)]);
  const vis = [...doc.querySelectorAll('#sr .res-item')].filter(it => it.style.display !== 'none');
  check('selection collapses other results', vis.length === 1);
  window.expandSearchResults();
  check('expand restores list', [...doc.querySelectorAll('#sr .res-item')].filter(it => it.style.display !== 'none').length === items.length);
}

// ── Viewing guide: no NaN/undefined at edge cases ───────────
sec('Viewing guide (edge cases)');
for (const [d, label] of [['2026-06-21','polar summer'], ['2026-12-21','polar winter']]) {
  X("LOC.lat=68.0;LOC.lon=18.0;LOC.tz=60;LOC.iana='Europe/Stockholm';LOC.name='Polar<x>';clearPCache();");
  doc.getElementById('sky-date').value = d; doc.getElementById('sky-time').value = '12:00';
  let ok = true; try { window.renderSky(); } catch (e) { ok = false; errors.push(label + ' render threw: ' + e.message); }
  const v = doc.getElementById('sky-view').innerHTML;
  check(label + ' renders', ok);
  check(label + ' no undefined/NaN', !/undefined|NaN/.test(v), (v.match(/.{40}(undefined|NaN)/) || [''])[0]);
}
check('LOC.name HTML-escaped in panel', !doc.getElementById('panel-sky').innerHTML.includes('Polar<x>'));

// ── Calendar ⇄ Panchanga consistency (sunrise-anchored gp/gt) ─
// Regression: the calendar's element NAME (gp) and its END time (gt) must use
// the same sunrise instant. Boston, 6/15/2026: nakshatra at sunrise is
// Mrigashira ending 09:39; only afterward does Ardra begin (ending 06:43 next
// day). The old noon-anchored gt() mislabelled it "Mrigashira … ends 06:43
// (next day)" — Ardra's end on Mrigashira's name.
sec('Calendar ⇄ Panchanga (sunrise-anchored)');
X("LOC.lat=42.3601;LOC.lon=-71.0589;LOC.tz=-240;LOC.iana='America/New_York';LOC.name='Boston';clearPCache();");
{ const d = new Date(2026, 5, 15);
  const p = X(`gp(new Date(2026,5,15))`), tr = X(`gt(new Date(2026,5,15))`);
  check('Boston 6/15/2026 name = Mrigashira p4', p.naksh.name === 'Mrigashira' && p.naksh.pada === 4, `(got ${p.naksh.name} p${p.naksh.pada})`);
  check('  ends 09:39 same day (not Ardra\'s 06:43 next day)', tr.naksh.fmted === '09:39' && tr.naksh.dayDelta === 0, `(got ${tr.naksh.fmted} +${tr.naksh.dayDelta}d)`);
  const after = X(`calcP(new Date(2026,5,15), sunriseJD(new Date(2026,5,15))+0.5).naksh.name`);
  check('  Ardra is the following nakshatra', after === 'Ardra', `(got ${after})`); }

// ── Suitable time windows (needs birth data) ────────────────
sec('Suitable time windows');
X("LOC.lat=28.6139;LOC.lon=77.209;LOC.tz=330;LOC.iana='Asia/Kolkata';LOC.name='Delhi';clearPCache();");
doc.getElementById('scat').value = ''; ev(doc.getElementById('scat'), 'change');
doc.getElementById('scat').value = 'general'; ev(doc.getElementById('scat'), 'change');
doc.getElementById('ss').value = '2026-07-01'; doc.getElementById('se').value = '2026-07-20'; doc.getElementById('ssc').value = '0';
window.runSearch();
check('no birth data → no windows', doc.querySelectorAll('#sr .res-windows').length === 0);
doc.getElementById('pbd0').value = '1990-06-15'; doc.getElementById('pbt0').value = '14:30';
{ const c = doc.getElementById('pbc0'); c.value = 'Delhi'; ev(c, 'change'); }
check('participant carries birth Lagna', Number.isInteger(window.getParticipants()[0].lagna));
window.runSearch();
{ const cards = doc.querySelectorAll('#sr .res-item');
  check('every result has a windows block', cards.length > 0 && doc.querySelectorAll('#sr .res-windows').length === cards.length);
  check('  no undefined/NaN', !/undefined|NaN/.test(doc.getElementById('sr').innerHTML)); }
// Every minute-sample of every window must satisfy the classical exclusions.
for (const cat of ['general', 'marriage', 'travel']) {
  const bad = X(`(()=>{const who=[{label:'A',nak:4,rasi:1,lagna:6}],bad=[];let n=0;
    for(let d=1;d<=60;d++){const date=new Date(2026,0,d,12);
      const st=getSunTimes(date,LOC.lat,LOC.lon),J0=jd(date)-0.5,part=(st.sunset-st.sunrise)/8;
      const s=st.sunrise+(VA[date.getDay()].rahu-1)*part,rA=J0+(s-st.tz)/1440,rB=rA+part/1440;
      for(const w of suitableWindows(date,'${cat}',who).windows){n++;
        for(let J=w.Jfrom;J<=w.Jto;J+=4/1440){
          const asc=nm(ascendantTropical(J,LOC.lat,LOC.lon)-ayan(J)),r=Math.floor(asc/30);
          if(J>=rA&&J<rB)bad.push('rahu '+d);
          if(lagnaTyajya(asc))bad.push('tyajya '+d);
          if(((r-1+12)%12)===7||((r-6+12)%12)===7)bad.push('8th lagna '+d);
          if(KR[getKrIdx(J)]&&calcP(date,J).karana.name==='Vishti')bad.push('vishti '+d);
          if('${cat}'==='travel'&&[4,6,8].includes((r-6+12)%12))bad.push('5/7/9 '+d);
        }}}
    return{n,bad:bad.slice(0,3)};})()`);
  check(cat + ': windows found in 60 days', bad.n > 0, '(got ' + bad.n + ')');
  check(cat + ': windows clear Rahu/tyajya/8th-Lagna/Vishti', bad.bad.length === 0, bad.bad.join(','));
}
{ const btn = doc.querySelector('#sr .res-win');
  check('window button rendered', !!btn);
  if (btn) { const card = btn.closest('.res-item'); click(btn);
    check('click sets Sky time to the window', btn.getAttribute('onclick').includes(`'${doc.getElementById('sky-time').value}'`));
    check('  and keeps its card visible', card.style.display !== 'none'); } }
// Polar day: no sunrise — must not crash or leak NaN.
X("LOC.lat=78;LOC.lon=15;LOC.tz=60;LOC.iana='Europe/Oslo';LOC.name='Svalbard';clearPCache();");
{ let ok = true; try { window.runSearch(); } catch (e) { ok = false; }
  const h = doc.getElementById('sr').innerHTML;
  check('polar search renders without NaN', ok && !/undefined|NaN/.test(h));
  check('  and explains the missing window', h.includes('does not rise or set')); }

// ── Review fixes (2026-12) ───────────────────────────────────
sec('Location clock, calendar & kuta fixes');
X("LOC={lat:28.614,lon:77.209,name:'Delhi',tz:330,iana:'Asia/Kolkata'};clearPCache();");
{ // Same instant as the Boston case above (13:39 UTC) must read 19:09 on Delhi's clock,
  // whatever the browser timezone is.
  const tr = X('gt(new Date(2026,5,14))'), J = X("Date.UTC(2026,5,15,13,39)/86400000+2440587.5");
  check('end times use the location clock', X(`fmtJ(${J})`) === '19:09', '(got ' + X(`fmtJ(${J})`) + ')');
  check('  findEnd returns HH:MM', /^\d\d:\d\d$/.test(tr.naksh.fmted)); }
check('ymd uses local calendar date', X("ymd(new Date(2026,5,15))") === '2026-06-15');
X('selDay(2026,5,15)'); check('selDay keeps the clicked date', doc.getElementById('pd').value === '2026-06-15');
check('Shaka Jan 2026 = 1947', X('getHY(new Date(2026,0,15)).shaka') === 1947);
check('Shaka Jun 2026 = 1948', X('getHY(new Date(2026,5,15)).shaka') === 1948);
check('Shaka Dec 2026 = 1948 (was 1947)', X('getHY(new Date(2026,11,15)).shaka') === 1948);
{ const hits = X("[...Array(20)].map((_,i)=>festsOn(new Date(2027,0,i+1,12)).map(f=>f.name)).flat().join('|')");
  check('Makar Sankranti shown in the calendar (Jan 2027)', hits.includes('Makar Sankranti'), '(got ' + hits + ')'); }
// Graha Maitri: Cancer (Moon) × Gemini (Mercury): Moon→Mercury friend, Mercury→Moon enemy → 0.5
check('Graha Maitri friend+enemy = 0.5', window.ashtakuta(7, 5).graha.score === 0.5, '(got ' + window.ashtakuta(7, 5).graha.score + ')');
check('Krittika pada 1 → Mesha', window.ashtakuta(2, 2, 1, 1).boyRashi === 0);
check('Krittika pada 2 → Vrishabha', window.ashtakuta(2, 2, 2, 2).boyRashi === 1);
{ const p = X('gp(new Date(2026,5,15))'), dayNak = p.naksh.n - 1;
  const r = window.categoryDayScore(p, 'travel', [{ label: 'T', nak: (dayNak + 9) % 27, rasi: 0 }], null);
  check('count 19 is not the Janma star', !r.reasons.some(x => /Janma nakshatra/.test(x.text))); }
{ const a1 = X("computeBirthStar('1990-06-15','14:30','Delhi','28.614','77.209').J"), a2 = X("computeBirthStar('1990-06-15','14:30','Delhi').J");
  check('lat/lon + city uses the city timezone', Math.abs(a1 - a2) < 1e-9); }
check('calendar rows are complete weeks', doc.getElementById('cgrid').children.length % 7 === 0);

// ── Planet positions vs ERFA (plan94 + IAU 2006/2000A) ───────
// Apparent geocentric tropical longitudes of date, computed with pyerfa 2.0.1.5.
// Tolerances sit just above the measured 1900–2100 maxima.
sec('Planet positions (vs ERFA)');
{ const REF = [
    {jd:2433326.06, mercury:298.57582, venus:304.16363, mars:191.03381, jupiter:316.74478, saturn:167.69738},
    {jd:2451534.25, mercury:255.45161, venus:228.64323, mars:319.62853, jupiter:25.00458,  saturn:40.72215},
    {jd:2469839.81, mercury:293.56767, venus:321.85415, mars:248.17966, jupiter:117.49249, saturn:301.39635}];
  const TOL = {mercury:0.03, venus:0.03, mars:0.12, jupiter:0.08, saturn:0.13};
  for (const r of REF) for (const k of Object.keys(TOL)) {
    const d = Math.abs(((window.geoPlanetLon(k, r.jd) - r[k] + 540) % 360) - 180);
    check(`${k} @ JD ${r.jd} within ${TOL[k]}°`, d <= TOL[k], `(off ${d.toFixed(4)}°)`);
  } }
check('geoPlanetEcl latitude finite', Number.isFinite(window.geoPlanetEcl('venus', 2451545).lat));

// ── Birth timezone from coordinates ─────────────────────────
sec('Birth timezone');
{ const city = X("computeBirthStar('1990-06-15','14:30','Delhi')");
  const ll = X("computeBirthStar('1990-06-15','14:30','','28.61','77.21')");
  check('lat/lon near Delhi uses IST, not +5:15', ll.tz === 330 && Math.abs(ll.J - city.J) < 1e-9, '(tz ' + ll.tz + ')');
  check('  and says which city', /Delhi/.test(ll.tzNote));
  const sea = X("computeBirthStar('1990-06-15','14:30','','0','-30')");
  check('mid-ocean falls back to a stated estimate', sea.tz === -120 && /estimated/.test(sea.tzNote));
  check('New York July birth is EDT', X("computeBirthStar('1990-07-04','12:00','New York').tz") === -240);
  check('New York January birth is EST', X("computeBirthStar('1990-01-04','12:00','New York').tz") === -300);
  check('city only → no timezone note', city.tzNote === ''); }

// ── "Today" and dates on the location's calendar ────────────
sec('Location calendar');
for (const [iana, lat, lon] of [['Pacific/Auckland', -36.848, 174.763], ['Pacific/Honolulu', 21.307, -157.858]]) {
  X(`LOC={lat:${lat},lon:${lon},name:'T',tz:0,iana:'${iana}'};clearPCache();renderAll();`);
  const want = new Intl.DateTimeFormat('en-CA', { timeZone: iana }).format(new Date());
  check(`today follows ${iana}`, X('ymd(today)') === want, `(got ${X('ymd(today)')}, want ${want})`);
  const tod = doc.querySelector('#cgrid .dn.tod');
  const viewing = X('vY') === +want.slice(0, 4) && X('vM') === +want.slice(5, 7) - 1;
  if (viewing) check('  calendar highlights that day', tod && tod.textContent === String(+want.slice(8, 10)));
}
{ const end = X("findMoudhyamEnd(new Date(2026,0,6,12),'venus')");
  // Venus superior conjunction 2026-01-06; 10° elongation is regained in mid-February.
  check('Venus Moudhyam (Jan 2026) ends mid-Feb on the location calendar', !!end && end.getFullYear() === 2026 && end.getMonth() === 1 && end.getDate() >= 10 && end.getDate() <= 24, '(got ' + end + ')'); }
check('CSP meta has no ignored frame-ancestors', !/frame-ancestors/.test(doc.querySelector('meta[http-equiv="Content-Security-Policy"]').content));

// ── Raman Dina / Gana / Bhakuta (Muhurtha Ch. IX) ───────────
sec('Raman kuta rules');
// Raman's worked example: boy Mrigasira (Taurus), girl Dhanishtha — boy's star 10th from girl's → Dina absent.
check('Dina: Mrigasira from Dhanishtha (10) → 0', window.ashtakuta(4, 22, 1, 3).tara.score === 0);
check('Dina: count 2 → 3', window.ashtakuta(1, 0).tara.score === 3);
// Bhakuta: boy Taurus, girl Capricorn (Dhanishtha p1/2) → 5th; lords Venus/Saturn mutual friends → cancelled (Raman's example).
{ const k = window.ashtakuta(4, 22, 1, 1); check('Bhakuta 5th, cancelled by friendly lords', k.bhakuta.nFromGirl === 5 && k.bhakuta.bad && k.bhakuta.score === 7, JSON.stringify(k.bhakuta)); }
{ const k = window.ashtakuta(9, 0);   // boy Magha (Leo) from girl Aswini (Aries) = 5th; Sun–Mars mutual friends
  check('  same pair under North rule (5/9) also cancelled', window.ashtakuta(9, 0, 1, 1, 'north').bhakuta.score === 7 && k.bhakuta.nFromGirl === 5); }
// Boy Aries, girl Taurus: boy 12th from girl → good per Raman, 2/12 dosha under North (Mars/Venus not friends).
check('Raman: boy 12th from girl → 7', window.ashtakuta(0, 3).bhakuta.score === 7);
check('North: same pair (2/12) → 0', window.ashtakuta(0, 3, 1, 1, 'north').bhakuta.score === 0);
// Boy Gemini (Ardra), girl Aries: 3rd → evil under Raman (Mercury/Mars not friends), fine under North.
check('Raman: boy 3rd from girl → 0', window.ashtakuta(5, 0).bhakuta.score === 0);
check('North: boy 3rd from girl → 7', window.ashtakuta(5, 0, 1, 1, 'north').bhakuta.score === 7);
// Odd-rashi exception: girl Aries (odd), boy Virgo (6th) — Mercury/Mars not friends, cancelled by parity.
check('Raman parity exception (6th from odd rashi)', window.ashtakuta(12, 0).bhakuta.cancelled.includes('odd'));
// Gana: Rakshasa bride beyond the 14th from a Deva groom → evil set aside.
{ const k = window.ashtakuta(0, 17); check('Gana Rakshasa-bride exception noted, score stays 0 (as in Raman\'s example)', k.gana.exception && k.gana.score === 0); }
check('Gana: Rakshasa bride within 14 → 0', window.ashtakuta(0, 2).gana.score === 0);
doc.getElementById('sky-kuta-boy').value = '0'; doc.getElementById('sky-kuta-girl').value = '3';
doc.getElementById('sky-kuta-bhakuta').value = 'north'; window.drawKutaPanel();
check('Kuta panel honours North rule', /North Indian rule/.test(doc.getElementById('sky-kuta').innerHTML));
doc.getElementById('sky-kuta-bhakuta').value = 'raman'; window.drawKutaPanel();

// ── Raman's second Gana exception (optional scoring) ────────
sec('Gana exceptions');
// Groom Ashwini (Mesha, Deva) × bride Magha (Simha, Rakshasa): rashis 5/9, lords Mars & Sun mutual friends.
{ const off = window.ashtakuta(0, 9), on = window.ashtakuta(0, 9, undefined, undefined, 'raman', true);
  check('5/9 with friendly lords is reported', off.gana.exceptions.some(x => /5\/9/.test(x) && /mutual friends/.test(x)));
  check('  not scored by default', off.gana.score === 0 && !off.gana.applied);
  check('  scored when the option is on (+6 to total)', on.gana.score === 6 && on.gana.applied && on.total === off.total + 6); }
// Groom Rohini (Vrishabha) × bride Vishakha p1 (Tula): 6/8, same lord Venus.
check('6/8 with the same lord is reported', window.ashtakuta(3, 15, 1, 1).gana.exceptions.some(x => /6\/8/.test(x) && /share the lord Venus/.test(x)));
// No exception for a Deva × Deva couple, or for a non-matching disposition.
check('no exception when Gana already agrees', window.ashtakuta(0, 4).gana.exceptions.length === 0);
check('Raman example (Mrigasira × Dhanishtha) still 0 by default', window.ashtakuta(4, 22, 1, 3).gana.score === 0);
doc.getElementById('sky-kuta-boy').value = '0'; doc.getElementById('sky-kuta-girl').value = '9';
const gx = doc.getElementById('sky-kuta-gana-ex'); gx.checked = true; ev(gx, 'change');
check('Kuta panel applies the option', /evil set aside, full points/.test(doc.getElementById('sky-kuta').innerHTML));
gx.checked = false; ev(gx, 'change');
check('  and shows it only when off', /shown only/.test(doc.getElementById('sky-kuta').innerHTML));

// ── Result ──────────────────────────────────────────────────
console.log('\n— runtime errors: ' + (errors.length || 'none'));
errors.slice(0, 8).forEach(e => console.log('   ' + e.slice(0, 300)));
console.log(`\n=== ${pass} passed, ${fail} failed, ${errors.length} runtime errors ===`);
process.exit((fail || errors.length) ? 1 : 0);
