// node functions/test/logic.test.js  — yüklemeden önce çalışır; hata varsa yükleme durur.
import assert from 'node:assert/strict';
import * as L from '../logic.js';

const at = (s) => L.parseLocal(s);
const now = at('2026-11-16 18:00');
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('✓', name); };

test('İstanbul saati biçimleme', () => {
  assert.equal(L.fmt(at('2026-11-16 00:05'), 'dd.MM.yyyy HH:mm'), '16.11.2026 00:05');
  assert.equal(L.fmt(at('2026-11-16 23:59'), 'yyyy-MM-dd'), '2026-11-16');
  assert.equal(L.minuteOfDay(at('2026-11-16 13:45')), 13 * 60 + 45);
});

test('Gmail e-posta eşleme', () => {
  assert.equal(L.normEmail('Ayse.Yilmaz+x@googlemail.com'), 'ayseyilmaz@gmail.com');
  assert.equal(L.normEmail('ali_veli@yahoo.com'), 'ali_veli@yahoo.com');
});

test('İlaç tanımı doğrulama', () => {
  assert.deepEqual(L.buildMed({ name: '  D  Vitamini ', times: ['21:00', '09:00', '09:00'], startDate: '2026-11-16' }),
    { name: 'D Vitamini', mode: 'daily', times: ['09:00', '21:00'], every: 0, startDate: '2026-11-16', active: true });
  assert.throws(() => L.buildMed({ name: 'X', times: ['09:00'] }), /Başlangıç/);
  assert.throws(() => L.buildMed({ name: 'X', mode: 'days', every: 0, times: ['09:00'], startDate: '2026-11-16' }), /arasında/);
  assert.equal(L.buildMed({ name: 'K', mode: 'diapers', every: 3, startDate: '2026-11-16', times: ['09:00'] }).times.length, 0);
  assert.deepEqual(L.buildMed({ name: 'Parol', times: [] }).times, [], 'gerektiğinde');
  assert.throws(() => L.buildMed({ name: '', times: [] }), /adı/);
  assert.throws(() => L.buildMed({ name: 'X', times: ['25:00'] }), /saat/);
  assert.throws(() => L.buildMed({ name: 'X', times: Array.from({ length: 13 }, (_, i) => String(i + 10) + ':00'), startDate: '2026-11-16' }), /en fazla/);
});

test('Günlük ilaç dozları', () => {
  const meds = [{ name: 'D', times: ['09:00'] }, { name: 'A', times: ['08:00', '20:00'] }, { name: 'P', times: [] }, { name: 'Eski', times: ['10:00'], active: false }];
  const ev = (med, s) => ({ med, at: at(s) });
  // 12:00: D 08:40'ta verildi; A 08:00 dozu verilmedi (gecikti), 20:00 dozu ileride
  let d = L.medDoses(meds, [ev('D', '2026-11-16 08:40')], at('2026-11-16 12:00'));
  assert.deepEqual(d.map((x) => x.name + ' ' + x.time + ' ' + x.state), ['A 08:00 late', 'D 09:00 given', 'A 20:00 upcoming']);
  assert.equal(d[1].givenTime, '08:40');
  // Günde 1 doz: en fazla 6 saat erken verilen bugüne sayılır; dün akşam geç verilen doz bugünü kapatmaz
  d = L.medDoses([meds[0]], [ev('D', '2026-11-15 20:30')], at('2026-11-16 09:10'));
  assert.equal(d[0].state, 'due');
  d = L.medDoses([meds[0]], [ev('D', '2026-11-15 22:00')], at('2026-11-16 09:10'));
  assert.equal(d[0].state, 'due');
  d = L.medDoses([meds[0]], [ev('D', '2026-11-16 04:00')], at('2026-11-16 09:10'));
  assert.equal(d[0].state, 'given');
  d = L.medDoses([meds[0]], [ev('D', '2026-11-16 22:00')], at('2026-11-16 22:10'));
  assert.equal(d[0].state, 'given', 'geç verilen doz kendi gününe sayılır');
  // Bir kayıt iki dozu birden karşılamaz; geç verilen doz kendi penceresinde sayılır
  d = L.medDoses([meds[1]], [ev('A', '2026-11-16 13:00')], at('2026-11-16 20:20'));
  assert.deepEqual(d.map((x) => x.state), ['given', 'due']);
  d = L.medDoses([meds[1]], [ev('A', '2026-11-16 15:00')], at('2026-11-16 20:20'));
  assert.deepEqual(d.map((x) => x.state), ['given', 'due'], '15:00 sabah dozunun geç verilişi');
  d = L.medDoses([meds[1]], [ev('A', '2026-11-16 19:30')], at('2026-11-16 20:20'));
  assert.deepEqual(d.map((x) => x.state), ['late', 'given'], '19:30 akşam dozudur, ikinci kez istenmez');
  // Durum kartı son 36 saatin ilaç kayıtlarını taşır
  const st = L.computeStatus([{ type: 'Diğer', med: 'D', eventAt: at('2026-11-16 08:40') }, { type: 'Diğer', med: 'D', eventAt: at('2026-11-14 08:40') }], at('2026-11-16 12:00'));
  assert.deepEqual(st.medEvents, [{ med: 'D', at: at('2026-11-16 08:40') }]);
});

test('Ana sayfa: son bez ve bugünün şeridi', () => {
  const now = at('2026-11-16 12:00');
  const st = L.computeStatus([
    { type: 'Bez', wet: 1, dirty: 0, diaperStatus: 'Sadece çiş', eventAt: at('2026-11-15 22:00') },
    { type: 'Beslenme', eventAt: at('2026-11-15 23:50'), items: [{ kind: 'meme', meme: 'Sol', sure: 15, startTime: '23:50' }, { kind: 'meme', meme: 'Sağ', sure: 10, startTime: '00:10' }] },
    { type: 'Beslenme', eventAt: at('2026-11-16 08:00'), items: [{ kind: 'mama', ml: 60, startTime: '08:00' }] },
    { type: 'Bez', wet: 1, dirty: 1, diaperStatus: 'Çiş + kaka', cream: 'Evet', eventAt: at('2026-11-16 08:30') }
  ], now);
  assert.deepEqual([st.lastDiaperTime, st.lastDiaper], ['08:30', 'Çiş + kaka · krem']);
  assert.deepEqual([st.today.iso, st.today.feeds, st.today.wet, st.today.dirty], ['2026-11-16', 1, 1, 1]);
  assert.deepEqual(st.today.timeline.map((e) => [e.m, e.t]), [[10, 'meme'], [480, 'bottle'], [510, 'both']], 'gece yarısından sonraki kalem bugünde');
  const empty = L.computeStatus([], now);
  assert.deepEqual([empty.lastDiaperTs, empty.today.feeds], [0, 0]);
});

test('Esnek ilaç planı: N günde 1, N bezde 1, başlangıç günü', () => {
  const ev = (med, s) => ({ med, at: at(s) });
  const now = at('2026-11-18 12:00');
  const d2 = { name: 'G', mode: 'days', every: 2, times: ['10:00'], startDate: '2026-11-16' };
  assert.equal(L.medDoses([d2], [], now).length, 1, '16 + 2 gün = bugün');
  assert.equal(L.medDoses([{ ...d2, startDate: '2026-11-17' }], [], now).length, 0, 'bugün ara gün');
  assert.equal(L.medDoses([{ name: 'S', mode: 'daily', times: ['10:00'], startDate: '2026-11-19' }], [], now).length, 0, 'henüz başlamadı');
  const k = { name: 'K', mode: 'diapers', every: 3, startDate: '2026-11-01' };
  const bez = [at('2026-11-18 08:00'), at('2026-11-18 10:00'), at('2026-11-18 11:00')];
  let d = L.medDoses([k], [ev('K', '2026-11-18 09:00')], now, bez);
  assert.deepEqual([d[0].diapers, d[0].state], [2, 'due']);
  d = L.medDoses([k], [ev('K', '2026-11-18 07:00')], now, bez);
  assert.deepEqual([d[0].diapers, d[0].state], [3, 'late']);
  assert.equal(L.computeStatus([{ type: 'Bez', eventAt: at('2026-11-18 08:00') }], now).diaperTimes.length, 1);
});

test('Bezdeki krem işareti krem takibine sayılır', () => {
  const k = L.buildMed({ name: 'Pişik kremi', mode: 'diapers', every: 3, startDate: '2026-11-01' });
  assert.equal(k.cream, true, 'adından anlaşılır');
  assert.equal(L.buildMed({ name: 'Damla', mode: 'diapers', every: 3, startDate: '2026-11-01' }).cream, false);
  assert.equal(L.isCreamMed({ name: 'Bepanthen', mode: 'diapers', cream: true }), true, 'elle seçilir');
  assert.equal(L.isCreamMed({ name: 'Krem', mode: 'daily', times: ['09:00'] }), false);
  const st = L.computeStatus([{ type: 'Bez', cream: 'Hayır', eventAt: at('2026-11-16 08:00') }, { type: 'Bez', cream: 'Evet', eventAt: at('2026-11-16 10:00') },
    { type: 'Bez', cream: 'Hayır', eventAt: at('2026-11-16 12:00') }], now);
  const [d] = L.medDoses([k], [], now, st.diaperTimes, st.creamTimes);
  assert.deepEqual([d.diapers, d.givenTime], [1, '10:00']);
  const [o] = L.medDoses([{ ...k, name: 'Damla', cream: false }], [], now, st.diaperTimes, st.creamTimes);
  assert.equal(o.diapers, 3, 'krem olmayan ilaç etkilenmez');
});

const feed = (id, time, items, extra = {}) => L.buildRecord({ id, kayitTuru: 'Beslenme', dolduran: 'Kemal', olayZamani: time, feedItems: items, ...extra }, null, 'k@x', now);
const bez = (id, time, ds, krem = 'Hayır', extra = {}) => L.buildRecord({ id, kayitTuru: 'Bez', dolduran: 'Ekin', olayZamani: time, bezDurumu: ds, pisikKremi: krem, ...extra }, null, 'e@x', now);

test('Beslenme kaydı özeti ve plan', () => {
  const r = feed('a1', '2026-11-16T14:00', [{ kind: 'meme', meme: 'Sol', sure: 10, startTime: '14:00' }, { kind: 'mama', ml: 60, startTime: '14:15' }], { nextFeedMin: 150 });
  assert.equal(r.feedType, 'Emzirme + Biberon');
  assert.equal(r.leftMin, 10);
  assert.equal(r.mamaMl, 60);
  assert.equal(r.nextFeedAt, at('2026-11-16 16:30'));
  const e = L.buildRecord({ id: 'a1', kayitTuru: 'Beslenme', dolduran: 'Kemal', olayZamani: '2026-11-16T14:30', feedItems: r.items }, r, 'k@x', now);
  assert.equal(e.nextFeedAt, at('2026-11-16 17:00'), 'düzenlemede plan kayar');
  assert.equal(e.createdAt, r.createdAt);
});

test('Hatalı girişler reddedilir', () => {
  assert.throws(() => feed('x', '2026-11-16T14:00', []), /En az bir beslenme/);
  assert.throws(() => feed('x', '2026-11-17T14:00', [{ kind: 'mama', ml: 50 }]), /gelecekte/);
  assert.throws(() => bez('x', '2026-11-16T14:00', 'Islak'), /Bez durumu/);
  assert.throws(() => L.buildRecord({ id: 'x', kayitTuru: 'Diğer', dolduran: 'K', olayZamani: '2026-11-16T10:00', neOldu: 'Ateş ölçüldü', ates: '45' }, null, '', now), /Ateş/);
});

test('Durum kartı: 15 dk meme kuralı', () => {
  const recs = [
    feed('f1', '2026-11-16T12:00', [{ kind: 'meme', meme: 'Sol', sure: 15 }, { kind: 'meme', meme: 'Sağ', sure: 6 }]),
    feed('f2', '2026-11-16T15:00', [{ kind: 'meme', meme: 'Sağ', sure: 5 }], { nextFeedMin: 150 }),
    bez('b1', '2026-11-16T11:00', 'Sadece çiş', 'Evet'),
    bez('b2', '2026-11-16T13:00', 'Çiş + kaka', 'Hayır', { kakaMiktari: 'Orta', kakaRengi: 'Yeşil' }),
    bez('b3', '2026-11-16T16:00', 'Kuru')
  ];
  const st = L.computeStatus(recs, now);
  assert.equal(st.lastFeedTime, '15:00');
  assert.equal(st.tailSide, 'Sağ');
  assert.equal(st.tailMinutes, 11);
  assert.equal(st.nextBreast, 'Sağ');
  assert.equal(st.nextRemaining, 4);
  assert.equal(st.nextFeedTime, '17:30');
  assert.equal(st.feedAgo, '3 sa önce');
});

test('Doktor raporu gün sayıları ve alarmlar', () => {
  const recs = [
    bez('b1', '2026-11-15T09:00', 'Çiş + kaka', 'Hayır', { kakaMiktari: 'Çok (taşma)', kakaRengi: 'Kırmızı/kanlı' }),
    bez('b2', '2026-11-16T09:00', 'Sadece çiş'),
    feed('f1', '2026-11-16T10:00', [{ kind: 'meme', meme: 'Sol', sure: 12, startTime: '10:00' }]),
    feed('f2', '2026-11-16T13:00', [{ kind: 'sut', ml: 40, startTime: '13:00' }])
  ];
  const rep = L.buildReport(recs, '2026-11-15', '2026-11-16');
  assert.equal(rep.dayCount, 2);
  assert.equal(rep.days[0].diapers, 1);
  assert.equal(rep.days[1].feeds, 2);
  assert.equal(rep.alarms.length, 1);
  assert.equal(rep.timeline.length, 4);
  assert.equal(rep.timeline.find((t) => t.t === 'dirty' || t.t === 'both').col, 'Kırmızı/kanlı');
  // Gece yarısını geçen kalem ertesi günün satırında çizilir
  const night = L.buildReport([feed('f3', '2026-11-15T23:50', [{ kind: 'meme', meme: 'Sol', sure: 15, startTime: '23:50' }, { kind: 'meme', meme: 'Sağ', sure: 10, startTime: '00:10' }])], '2026-11-15', '2026-11-16');
  assert.deepEqual(night.timeline.map((t) => t.day + ' ' + t.m), ['2026-11-15 1430', '2026-11-16 10']);
});

test('Bildirim kararları', () => {
  const st = { nextFeedTs: at('2026-11-16 18:10'), nextFeedTime: '18:10', nextBreast: 'Sol', nextRemaining: 0 };
  const d = L.decideNotifications(st, { feed: 15 }, now);
  assert.deepEqual(d.msgs.map((m) => m.tag), ['feed']);
  const again = L.decideNotifications(st, { feed: 15, sent: d.sent }, now);
  assert.equal(again.msgs.length, 0, 'aynı bildirim iki kez gitmez');
  assert.equal(L.decideNotifications(st, {}, now).msgs.length, 0, 'ayar yoksa bildirim kapalı');
});

test('Olay tipleri, yıldız ve geçmiş süzgeci', () => {
  const k = L.buildRecord({ id: 'k1', kayitTuru: 'Diğer', dolduran: 'A', olayZamani: '2026-11-16T10:00', neOldu: 'Kusma', kusma: 'Fışkırır' }, null, 'a@x.com', now);
  assert.equal(k.vomit, 'Fışkırır');
  assert.equal(L.kindOf(k), 'Kusma');
  const b = L.buildRecord({ id: 'b1', kayitTuru: 'Bez', dolduran: 'A', olayZamani: '2026-11-16T10:00', bezDurumu: 'Sadece kaka', yildiz: true }, null, 'a@x.com', now);
  assert.equal(b.starred, true);
  // Düzenleme yıldız göndermezse eski yıldız korunur
  const be = L.buildRecord({ id: 'b1', kayitTuru: 'Bez', dolduran: 'A', olayZamani: '2026-11-16T10:30', bezDurumu: 'Kuru' }, b, 'a@x.com', now);
  assert.equal(be.starred, true);
  assert.equal(b.rash, '');
  assert.ok(L.matchRecord(b, { kind: 'Bez', dirty: true, starred: true }));
  assert.ok(!L.matchRecord(b, { kind: 'Bez', wet: true }));
  assert.ok(!L.matchRecord(b, { dry: true }));
  assert.ok(L.matchRecord(k, { kind: 'Kusma', vomit: 'Fışkırır' }));
  const rep = L.buildReport([k], '2026-11-16', '2026-11-16');
  assert.equal(rep.alarms[0].text, 'Fışkırır tarzda kusma');
  const doc = L.toClient(L.buildRecord({ id: 'd1', kayitTuru: 'Diğer', dolduran: 'A', olayZamani: '2026-11-16T00:00', neOldu: 'Doktor ziyareti' }, null, '', now));
  assert.deepEqual([doc.kind, doc.time], ['Doktor', '16.11.2026'], 'doktor ziyaretinde saat gösterilmez');
  assert.equal(L.buildReport([L.buildRecord({ id: 'd2', kayitTuru: 'Diğer', dolduran: 'A', olayZamani: '2026-11-16T00:00', neOldu: 'Doktor ziyareti' }, null, '', now), k], '2026-11-16', '2026-11-16').events.length, 1, 'doktor ziyareti listelenmez');
});

test('Sheets satırına ve geri dönüşüm', () => {
  const r = feed('f9', '2026-11-16T10:00', [{ kind: 'meme', meme: 'Sol', sure: 12 }], { nextFeedMin: 120 });
  const row = L.recordToSheetRow(r);
  const noteCol = L.SHEET_COLS.findIndex(([k]) => k === 'note');
  assert.equal(L.recordToSheetRow({ ...r, note: '- ateş yok' })[noteCol], "'- ateş yok", 'formül sanılmasın');
  assert.equal(L.recordToSheetRow({ ...r, note: 'ateş yok' })[noteCol], 'ateş yok');
  assert.equal(row[L.SHEET_COLS.findIndex(([k]) => k === 'eventAt')], '2026-11-16 10:00');
  // Sheets seri sayıya çevrilmiş haliyle geri oku
  const serial = (ms) => (ms + 3 * 3600e3) / 86400e3 + 25569;
  const raw = L.SHEET_COLS.map(([k]) => (k === 'eventAt' || k === 'createdAt' || k === 'nextFeedAt') ? serial(r[k]) : (k === 'itemsJson' ? JSON.stringify(r.items) : (r[k] ?? '')));
  const back = L.sheetRowToRecord(raw);
  assert.equal(back.eventAt, r.eventAt);
  assert.equal(back.nextFeedAt, r.nextFeedAt);
  assert.equal(back.items[0].sure, 12);
});

console.log(n + ' test geçti');
