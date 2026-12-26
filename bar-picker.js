// 🧱 ตัวเลือกเส้นอลูมิเนียมของหน้าขาย: แบรนด์ → รุ่น (รูปหน้าตัด) → สี — แบบเดียวกับหน้า "เพิ่มเส้นเข้าโรงงาน" (เจ้าของสั่ง 22/12/2569)
// ใช้ร่วมกัน 2 หน้า: shop.html (แอปลูกค้า) + sales.html (ขายหน้าร้าน)
// โชว์เฉพาะแบรนด์/รุ่นที่หน้านั้นส่งมาให้ (= ที่มีขายจริง) · โลโก้/รูปหน้าตัด/สี ดึงจากแอปช่วยช่าง แก้ที่แอปนั้นที่เดียว
// โหลดรูปไม่ได้ = ขึ้นตัวอักษรแทน ยังเลือกและขายได้ปกติ
(function () {
  'use strict';
  const SITE = 'https://chuaychang-cloud.pages.dev/';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = n => Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 });
  const nk = s => String(s || '').toLowerCase().replace(/[\s-]+/g, '');
  const nc = s => nk(s).replace(/^(สี)?(อบ|พ่น)?(สี)?/, '');   // ขาว = อบขาว = สีขาว
  const clean = (s, max) => String(s || '').replace(/-/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 60).trim();
  const COLORS0 = [['ขาว', '#f7f7f5'], ['ดำ', '#1d1d1f'], ['ชา', '#5b3a21'], ['เทาซาฮาร่า', '#6f6b66'], ['แอชเทคเกรย์', '#8b8f92'], ['ชุบอลูมิเนียม', '#c9ccd0']];
  const initial = s => esc([...String(s || '?')][0] || '?');
  const img = u => '<img src="' + esc(u) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">';

  // รหัสเส้นในสต็อก = BAR-ยี่ห้อ-รุ่น-สี-ยาวซม. (ในยี่ห้อ/รุ่น/สี ห้ามมีขีด ฐานข้อมูลกันไว้แล้ว)
  function parse(code) {
    const p = String(code || '').split('-');
    if (p.length !== 5 || p[0] !== 'BAR' || !p[1] || !p[2] || !p[3] || !(Number(p[4]) > 0)) return null;
    return { brand: p[1], model: p[2], color: p[3], len: Number(p[4]) };
  }

  // ---------- แคตตาล็อกจากแอปช่วยช่าง ----------
  let brandsP = null; const brandData = {};
  async function getJson(p) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 10000);
    try { const r = await fetch(SITE + p, { referrerPolicy: 'no-referrer', credentials: 'omit', signal: c.signal }); if (!r.ok) throw new Error('โหลดไม่ได้'); return await r.json(); }
    finally { clearTimeout(t); }
  }
  function loadBrands() {
    if (!brandsP) brandsP = getJson('catalog/brands.json').then(j => (j.brands || []).map(b => ({ id: b.id, key: nk(clean(b.name, 40)), logo: SITE + b.logo, dir: b.dir, hasColors: !!b.colors })))
      .catch(() => { brandsP = null; return []; });
    return brandsP;
  }
  function loadBrand(b) {
    if (!brandData[b.id]) brandData[b.id] = Promise.all([getJson(b.dir + 'models.json'), b.hasColors ? getJson(b.dir + 'colors.json').catch(() => ({ colors: [] })) : { colors: [] }])
      .then(([m, c]) => ({
        models: (Array.isArray(m) ? m : m.models || []).map(x => ({ code: x.code, name: x.name, series: x.series || '', img: x.img ? SITE + b.dir + x.img : '', value: clean(x.code + ' ' + x.name, 60) })),
        colors: c.colors || [] }))
      .catch(e => { delete brandData[b.id]; throw e; });
    return brandData[b.id];
  }
  // ชื่อรุ่นในสต็อกพิมพ์ไม่เหมือนแคตตาล็อกได้ → ดูที่รหัสข้างหน้าแทน เช่น FKSL0101 ... = FKSL-0101 (กติกาเดียวกับหน้า 🧱 สต็อกเส้น)
  function matchModel(models, s) {
    const k = nk(s), ex = models.find(m => nk(m.value) === k) || models.find(m => nk(m.code) === k);
    if (ex || !k) return ex || null;
    let best = null;
    models.forEach(m => { const c = nk(m.code); if (c.length >= 4 && /\d/.test(c) && k.startsWith(c) && !/[a-z0-9]/.test(k[c.length] || '') && (!best || c.length > nk(best.code).length)) best = m; });
    return best && !models.some(m => nk(m.code) === nk(best.code) && nk(m.name) !== nk(best.name)) ? best : null;   // รหัสเดียวหลายแบบ = ไม่เดา
  }
  // รุ่นที่ไม่มีรหัสในชื่อ (เช่น สมาร์ทพลัส "ฝาตบร่อง") หรือแบรนด์ที่แอปช่วยช่างยังไม่มี → เทียบชื่อกับ "ชุดตลาด" ใช้รูปหน้าตัดกลางของโปรไฟล์นั้น (เจ้าของแจ้ง 23/12/2569)
  // ชื่อตรงกัน = จับคู่เอง · สะกดต่างจากชุดตลาด = ใส่ใน ALIAS (ชื่อที่พิมพ์ไว้ → id ในชุดตลาด) · กำกวม = ไม่เดา ปล่อยเป็นตัวอักษร
  const ALIAS = { 'คิ้วลอยเทบน': 'bx-bead2', 'คิ้วลอยเทล่างใหญ่': 'bx-bead1', 'ฝาตบร่อง': 'bx-cgroove', 'ฝาปิดกล่องเปิด': 'bx-lid', 'p022ฉากข้อต่อ': 'ex-F169', 'ฉากข้อต่อ': 'ex-F169',
    'ธรณีบานเลื่อน': 'sl-sill', 'กรอบประตูมีปีก': 'ex-F2020', 'กล่องก้าน': 'un-stem', 'กล่องก้านยูเนี่ยน': 'un-stem' };
  const LOOKS = { 'กล่อง1.6*1.6นิ้ว': 'sz-box-1.5-1.5' };   // รูปทรงเดียวกันแต่คนละขนาด = ยืมรูปอย่างเดียว ไม่นับว่าเป็นโปรไฟล์เดียวกัน
  const MORE = [{ id: 'un-stem', name: 'กล่องก้านยูเนี่ยน', img: 'catalog/alumet/030065.png' }];   // โปรไฟล์ที่ชุดตลาดยังไม่มี แต่มีรูปในแคตตาล็อก · กล่องก้าน SKS = "กล่องปีกสูง 1 นิ้ว" ในบิล (เจ้าของยืนยัน 12/12/2569)
  const OWN = { alutop: [['07223', 'เฟรมล่างเตี้ย'], ['07224', 'เฟรมข้างเตี้ย'], ['07225', 'เฟรมบนเตี้ย']] };   // รูปวาดของเราเอง bar-images/<แบรนด์>-<รหัส>.svg
  OWN['อลูทอป'] = OWN.alutop;
  const OWN_LOGO = { alutop: 'bar-images/alutop-logo.png' };   // แบรนด์ที่แอปช่วยช่างยังไม่มี · โลโก้จากเว็บโรงงาน alutopmetal.com (เจ้าของสั่ง 23/12/2569)
  OWN_LOGO['อลูทอป'] = OWN_LOGO.alutop;
  const bare = s => nk(String(s || '').replace(/\s*\(หนา [^()]*\)\s*$/, ''));   // ตัดความหนาท้ายชื่อออก
  // ชื่อที่พนักงานพิมพ์เอง สะกดไม่ตรงชุดตลาดเป๊ะ (เช่น "ตบร่อง" · "ฉากแอล 6 หุน" · "กรอบนอก ยูเนี่ยน" · "เฟรมข้างเสริมกล่อง") → ตัดคำที่ไม่จำเป็นออก หรือเทียบรูปทรง+ขนาด (เจ้าของสั่ง 26/12/2569)
  const noThick = s => String(s || '').replace(/\s*\(หนา [^()]*\)\s*$/, '');
  const mktKey = s => nk(noThick(s).replace(/\s*4\s*นิ้ว\s*$/, '')).replace(/บานเลื่อน$/, '').replace(/^ฝา(?=ตบ)/, '').replace(/เสริมกล่อง$/, 'ติดกล่อง').replace(/กระทุ้ง(?=ยูเนี่ยน)/, '');
  function mktSize(s) {   // กล่อง/ฉาก/ตัวยู/ท่อ → รูปทรง + ขนาดนิ้ว (6 หุน = 3/4")
    const t = noThick(s).replace(/["”]/g, ' ').trim(), m = /^(กล่อง|ฉาก|ตัวยู|ยู|ท่อ)(?:สี่เหลี่ยม|แอล|กลม)?\s*(?=\d)/.exec(t); if (!m) return '';
    const hun = /หุน/.test(t), rest = t.slice(m[0].length).replace(/นิ้ว|หุน/g, ' '); if (/[^\d\s.\/*xX×]/.test(rest)) return '';
    const n = (rest.match(/\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?/g) || []).map(v => v.split(/\s+/).reduce((a, p) => { const [x, y] = p.split('/'); return a + (y ? x / y : Number(x)); }, 0) / (hun ? 8 : 1));
    if (!n.length || n.length > 2) return '';
    if (n.length === 1) n.push(n[0]);
    if (!/ยู/.test(m[1])) n.sort((a, b) => a - b);
    return m[1].replace('ตัว', '') + n.join('x');
  }
  const mktId = s => ALIAS[bare(s)] || '';
  let market = null, marketP = null, marketOff = 0;
  function loadMarket() {
    if (!marketP) marketP = getJson('catalog/market.json').then(j => {
      market = (j.groups || []).concat({ items: MORE }).flatMap(g => (g.items || []).filter(it => it && it.id && it.img).map(it => ({ id: it.id, key: nk(it.full || it.name), k2: mktKey(it.full || it.name), z: mktSize(it.name), img: SITE + it.img })));
      return true;
    }).catch(() => { marketP = null; marketOff = Date.now(); return false; });
    return marketP;
  }
  const canMarket = () => !market && Date.now() - marketOff > 20000;   // โหลดไม่ได้ = พักแล้วลองใหม่
  // หารุ่นในแคตตาล็อกของแบรนด์ก่อน → ไม่เจอค่อยดูชุดตลาด (ชื่อที่โชว์ = ชื่อที่พิมพ์ไว้)
  function findModel(c, s) {
    const m = c ? matchModel(c.models, s) : null; if (m || !market) return m;
    const k = bare(s), id = ALIAS[k] || LOOKS[k], z = mktSize(s), k2 = mktKey(s), at = f => market.findIndex(f);
    let i = !k ? -1 : id ? at(x => x.id === id) : at(x => x.key === k);
    if (i < 0 && k && !id) i = z ? at(x => x.z === z) : k2 ? at(x => x.k2 === k2) : -1;
    return i < 0 ? null : { code: '', name: String(s), series: 'ชุดตลาด', img: market[i].img, at: 1e6 + i };
  }
  // แบรนด์ในสต็อก → ข้อมูลแคตตาล็อก {models, colors} · ไม่มีแบรนด์นี้ในแคตตาล็อก = รายการว่าง · {off:true} = โหลดไม่ได้ (ลองใหม่ได้)
  async function catalogOf(brand) {
    const bs = await loadBrands(), b = bs.find(x => x.key === nk(brand));
    if (!b) return bs.length ? { models: (OWN[nk(brand)] || []).map(([code, name]) => ({ code, name, series: 'ชุดตลาด', img: 'bar-images/alutop-' + code + '.svg', value: code + ' ' + name })), colors: [] } : { off: true };
    try { const d = await loadBrand(b); return { models: d.models, colors: d.colors }; } catch (e) { return { off: true }; }
  }

  const CSS = `
:where(.bpk){--p:#1f6feb;--ps:#e8f0fe;--ink:#1c2128;--mut:#57606a;--ln:#d8dee4}
.bpk{color:inherit;text-align:left}
.bpk *{box-sizing:border-box;min-width:0}
.bpk button{font-family:inherit;letter-spacing:0;text-transform:none;box-shadow:none;margin:0;cursor:pointer}
.bpk .bp-h{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:36px;font-size:14px}
.bpk .bp-h>span,.bpk .bp-s,.bpk .bp-hint{opacity:.72}
.bpk .bp-back{display:inline-flex;align-items:center;min-height:44px;padding:0 8px 0 0;border:0;background:none;color:var(--p);font-weight:600;font-size:16px}
.bpk .bp-bar{height:6px;border-radius:3px;background:var(--ln);overflow:hidden;margin:2px 0 10px}.bpk .bp-bar i{display:block;height:100%;background:var(--p)}
.bpk .bp-t{font-size:21px;font-weight:600;line-height:1.3;margin:0;color:inherit}
.bpk .bp-s{margin:0 0 10px;color:inherit;font-size:14px}
.bpk .bp-g{margin:16px 0 8px;font-weight:600;color:inherit;font-size:15px}
.bpk .bp-brands{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr));gap:10px;margin-top:10px}
.bpk .bp-brand{display:flex;align-items:center;gap:14px;width:100%;min-height:80px;padding:12px 16px;border:1.5px solid var(--ln);border-radius:16px;background:#fff;color:var(--ink);text-align:left;font-size:15px;line-height:1.4}
.bpk .bp-logo{width:76px;height:44px;flex:none;display:grid;place-items:center;border-radius:10px;background:var(--ps);color:var(--p);font-size:24px;font-weight:700;overflow:hidden}
.bpk .bp-logo.on{display:block;background:none}.bpk .bp-logo img{display:block;width:76px;height:44px;object-fit:contain}
.bpk .bp-brand b{display:block;font-size:19px;font-weight:600;line-height:1.3}.bpk small{display:block;color:var(--mut);font-size:13px;line-height:1.35;font-weight:400}
.bpk .bp-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:4px}
.bpk .bp-chip{min-height:44px;padding:4px 14px;border:1.5px solid var(--ln);border-radius:999px;background:#fff;color:var(--ink);font-weight:600;font-size:15px;line-height:1.3}
.bpk .bp-chip[aria-pressed="true"]{background:var(--p);border-color:var(--p);color:#fff}
.bpk .bp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(calc(50% - 4px),150px),1fr));gap:8px;margin-top:10px}
.bpk .bp-card{display:flex;flex-direction:column;justify-content:flex-start;align-items:stretch;padding:8px;border:1.5px solid var(--ln);border-radius:14px;background:#fff;color:var(--ink);font-size:15px;line-height:1.35;text-align:left}
.bpk .bp-pic{height:84px;display:grid;place-items:center;color:var(--p);font-size:28px;font-weight:700;border-radius:10px;overflow:hidden}
.bpk .bp-pic:not(.on){background:var(--ps)}.bpk .bp-pic img{width:100%;height:84px;object-fit:contain}
.bpk .bp-card b{display:block;margin-top:6px;font-size:14px;font-weight:600;color:var(--p);overflow-wrap:anywhere}.bpk .bp-card span.n{display:block;font-size:13px;overflow-wrap:anywhere}
.bpk .bp-card small{margin-top:3px}
.bpk .bp-sum{display:flex;align-items:center;gap:14px;padding:12px 14px;border:1px solid var(--ln);border-radius:14px;background:#fff;color:var(--ink);font-weight:400;margin:4px 0 12px}
.bpk .bp-sum .bp-pic{width:104px;height:84px;flex:none}.bpk .bp-sum b{display:block;font-size:17px;font-weight:600;line-height:1.3;overflow-wrap:anywhere}
.bpk .bp-sum span.n{display:block;font-size:14px;overflow-wrap:anywhere}
.bpk .bp-colors{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr));gap:8px}
.bpk .bp-color{display:flex;align-items:center;gap:12px;width:100%;min-height:62px;padding:8px 12px;border:1.5px solid var(--ln);border-radius:14px;background:#fff;color:var(--ink);font-size:16px;font-weight:600;line-height:1.3;text-align:left}
.bpk .bp-color[aria-pressed="true"]{border-color:var(--p);background:var(--ps)}
.bpk .bp-color>i{width:28px;height:28px;border-radius:50%;border:1px solid rgba(0,0,0,.2);flex:none;background:repeating-linear-gradient(45deg,#eef1f4 0 4px,#d8dee4 4px 8px)}
.bpk .bp-color>span{flex:1}.bpk .bp-color>em{font-style:normal;font-size:14px;text-align:right;flex:none}
.bpk .bp-brand:active,.bpk .bp-card:active,.bpk .bp-color:active{border-color:var(--p);background:var(--ps)}
.bpk button:focus-visible{outline:2px solid var(--p);outline-offset:1px}
.bpk .bp-hint{margin:10px 0 0;color:inherit;font-size:13px}`;
  function css() {
    if (document.getElementById('bpk-css')) return;
    const s = document.createElement('style'); s.id = 'bpk-css'; s.textContent = CSS; document.head.appendChild(s);
  }

  /* สร้างตัวเลือก 1 ตัว — o:
       steps     จำนวนขั้นทั้งหมดที่โชว์ (แอปลูกค้า 4 · หน้าขาย 3)
       colorInfo(item)  → HTML ท้ายปุ่มสี (ราคา/สถานะของ)
       cardInfo(items)  → ข้อความใต้การ์ดรุ่น (ราคา/ยอด)
       onPick(item)     แตะสีแล้ว (หน้าที่ไม่มี final)
       final(item, ui)  → HTML ขั้นสุดท้าย (จำนวน) · ui = {head(n, หัวข้อ, คำอธิบาย), sum(item)}
       onNav(path)      เปลี่ยนขั้นผ่านที่อยู่หน้าเว็บ (ปุ่มย้อนกลับของมือถือใช้ได้) · onBack(path) ปุ่มย้อนกลับ · ไม่ใส่ = ตัวเลือกเปลี่ยนขั้นเอง
     path = [แบรนด์, รุ่น, id]
     item ที่ส่งเข้า setItems: {id, brand, model, color, len, ...} */
  function create(o) {
    let items = [], groups = new Map(), el = null, brand = '', model = '', picked = '', series = '', cat = null, keepY = 0, waitMk = false;
    const busy = new Set();
    const cats = {}, offAt = {};   // แบรนด์ → แคตตาล็อก (undefined = ยังไม่โหลด · null = ไม่มี/โหลดไม่ได้)

    const brandRows = () => [...new Map(items.map(x => [nk(x.brand), x.brand])).entries()].map(([k, name]) => ({ k, name, n: groupsOf(k).length }))
      .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'th'));
    // รุ่นเดียวกันในแคตตาล็อก = การ์ดเดียว (พิมพ์ต่างกันนิดหน่อยก็รวม) · ไม่อยู่ในแคตตาล็อก = ใช้ชื่อที่พิมพ์
    function groupsOf(k) {
      if (groups.has(k)) return groups.get(k);
      const c = cats[k], m = new Map();
      items.filter(x => nk(x.brand) === k).forEach(x => {
        const hit = c ? findModel(c, x.model) : null, key = hit ? nk(hit.code + hit.name) : nk(x.model);
        if (!m.has(key)) m.set(key, { key, hit, title: hit ? hit.code : '', name: hit ? hit.name : x.model, series: hit ? hit.series : '', img: hit ? hit.img : '', items: [] });
        m.get(key).items.push(x);
      });
      const order = c ? new Map(c.models.map((x, i) => [x, i])) : null;
      const at = g => !g.hit ? 1e9 : g.hit.at || order.get(g.hit);   // แคตตาล็อกของแบรนด์ → ชุดตลาด → ที่เหลือ
      const list = [...m.values()].sort((a, b) => at(a) - at(b) || a.name.localeCompare(b.name, 'th'));
      if (c !== undefined) groups.set(k, list);
      return list;
    }
    const groupNow = () => groupsOf(brand).find(g => g.key === model) || groupsOf(brand).find(g => g.items.some(x => nk(x.model) === model)) || null;
    const brandName = () => (items.find(x => nk(x.brand) === brand) || {}).brand || '';
    const pic = (u, name) => '<span class="bp-pic' + (u ? ' on' : '') + '">' + (u ? img(u) : initial(name)) + '</span>';
    const head = (n, t, s) => '<div class="bp-h">' + (n > 1 ? '<button class="bp-back" type="button" data-bp="back">‹ ย้อนกลับ</button>' : '<span></span>') + '<span>ขั้น ' + n + ' จาก ' + o.steps + '</span></div>'
      + '<div class="bp-bar"><i style="width:' + Math.round(n * 100 / o.steps) + '%"></i></div><p class="bp-t">' + esc(t) + '</p>' + (s ? '<p class="bp-s">' + esc(s) + '</p>' : '');
    function colorHex(c) {
      const list = (cat && cat.colors || []).map(x => { const v = clean((/^(\d|E&A)/.test(x.code || '') ? x.code + ' ' : '') + x.name, 80); return [v.length > 30 ? clean(v.replace(/\s*\(.*\)\s*$/, ''), 30) : v, x.name, x.hex]; });
      const hit = list.find(x => nk(x[0]) === nk(c)) || list.find(x => nc(x[1]) === nc(c));
      const h = hit ? hit[2] : (COLORS0.find(x => nc(x[0]) === nc(c)) || COLORS0.find(x => nc(c).endsWith(nc(x[0]))) || [])[1];
      return /^#[0-9a-f]{3,8}$/i.test(h || '') ? h : '';
    }
    function step1() {
      const bs = brandRows();
      return head(1, 'เลือกแบรนด์', 'เส้นอลูมิเนียมที่มีขายตอนนี้') + '<div class="bp-brands">' + bs.map(b => {
        const c = cats[b.k], ss = c ? [...new Set(groupsOf(b.k).map(g => g.series).filter(Boolean))].map(s => s.replace(/\s*\(.*\)$/, '')) : [];
        return '<button class="bp-brand" type="button" data-bp="brand" data-v="' + esc(b.k) + '"><span class="bp-logo" data-logo="' + esc(b.k) + '">' + initial(b.name) + '</span><span><b>' + esc(b.name) + '</b><small>'
          + num(b.n) + ' รุ่น' + (ss.length ? ' · ' + esc(ss.slice(0, 3).join(' · ')) + (ss.length > 3 ? ' ฯลฯ' : '') : '') + '</small></span></button>';
      }).join('') + '</div>';
    }
    function step2() {
      const gs = groupsOf(brand), ss = [...new Set(gs.map(g => g.series))].sort((a, b) => !a - !b);
      if (series && !ss.includes(series)) series = '';
      const card = g => {
        const n = new Set(g.items.map(x => nc(x.color))).size;
        return '<button class="bp-card" type="button" data-bp="model" data-v="' + esc(g.key) + '">' + pic(g.img, g.title || g.name) + (g.title ? '<b>' + esc(g.title) + '</b><span class="n">' + esc(g.name) + '</span>' : '<b>' + esc(g.name) + '</b>')
          + '<small>' + n + ' สี' + (o.cardInfo ? ' · ' + esc(o.cardInfo(g.items)) : '') + '</small></button>';
      };
      const many = ss.length > 1;
      return head(2, 'เลือกรุ่น · ' + brandName(), 'แตะรุ่นที่ต้องการ')
        + (many ? '<div class="bp-chips">' + [''].concat(ss.filter(Boolean)).map(s => '<button class="bp-chip" type="button" data-bp="series" data-v="' + esc(s) + '" aria-pressed="' + (s === series) + '">' + esc(s || 'ทั้งหมด') + '</button>').join('') + '</div>' : '')
        + ss.filter(s => !series || s === series).map(s => (many ? '<p class="bp-g">' + esc(s || 'รุ่นอื่น') + '</p>' : '') + '<div class="bp-grid">' + gs.filter(g => g.series === s).map(card).join('') + '</div>').join('');
    }
    const box = (g, brandText, extra) => '<div class="bp-sum">' + pic(g.img, g.title || g.name) + '<div><small>' + esc(brandText) + (g.series ? ' · ' + esc(g.series) : '') + '</small><b>' + esc((g.title ? g.title + ' ' : '') + g.name) + '</b>' + extra + '</div></div>';
    // การ์ดสรุปเส้นที่เลือก (ใช้นอกตัวเลือกได้ เช่น เส้นที่ค้นเจอในหน้าขาย)
    function sum(x) {
      const g = groupsOf(nk(x.brand)).find(q => q.items.some(i => i.id === x.id)); if (!g) return '';
      const many = new Set(g.items.map(i => nk(i.model))).size > 1;
      return box(g, x.brand, (many ? '<span class="n">' + esc(x.model) + '</span>' : '') + '<span class="n">สี ' + esc(x.color) + ' · ยาว ' + num(x.len / 100) + ' เมตร</span>');
    }
    // ถ้ารุ่นเดียวกันมีหลายแบบ (เช่น คนละความหนา) บอกชื่อเต็มใต้สี · ความยาวต่างกันก็บอก
    function step3() {
      const g = groupNow(), models = new Set(g.items.map(x => nk(x.model))), lens = new Set(g.items.map(x => Number(x.len)));
      return head(3, 'เลือกสี', '') + box(g, brandName(), lens.size === 1 ? '<span class="n">เส้นยาว ' + num([...lens][0] / 100) + ' เมตร</span>' : '')
        + '<div class="bp-colors">' + g.items.map(x => { const h = colorHex(x.color); return '<button class="bp-color" type="button" data-bp="color" data-v="' + esc(x.id) + '" aria-pressed="' + (x.id === picked) + '"><i' + (h ? ' style="background:' + h + '"' : '') + '></i><span>' + esc(x.color)
          + (models.size > 1 ? '<small>' + esc(x.model) + '</small>' : '') + (lens.size > 1 ? '<small>ยาว ' + num(x.len / 100) + ' เมตร</small>' : '') + '</span>' + (o.colorInfo ? '<em>' + o.colorInfo(x) + '</em>' : '') + '</button>'; }).join('')
        + '</div><p class="bp-hint">สีบนจอเป็นค่าประมาณ</p>';
    }
    function fit() {   // ทางเดินที่ไม่มีของแล้ว (ปิดขาย/ลิงก์เก่า) → ถอยกลับขั้นที่ยังมี
      if (brand && !items.some(x => nk(x.brand) === brand)) brand = model = picked = '';
      if (model && cats[brand] !== undefined && !groupNow()) model = picked = '';   // ยังโหลดแคตตาล็อกไม่เสร็จ = รอก่อน อย่าเพิ่งถอย
      if (picked && !items.some(x => x.id === picked)) picked = '';
    }
    function paint() {
      if (!el || !el.isConnected) return;
      fit(); cat = brand ? cats[brand] || null : null;
      el.classList.add('bpk');
      el.innerHTML = !items.length ? '<p class="bp-s">ยังไม่มีเส้นให้เลือก</p>' : !brand ? step1() : !model ? step2()
        : !groupNow() ? '<p class="bp-s">กำลังโหลด…</p>' : o.final && picked ? o.final(items.find(x => x.id === picked), { head, sum }) : step3();
      load();
    }
    // โหลดแคตตาล็อกตามหลัง: หน้าแรก = โลโก้ + ชื่อชุด ทุกแบรนด์ที่มีขาย · ข้างใน = แบรนด์ที่เลือก
    function load() {
      if (!brand) loadBrands().then(bs => { if (el && !brand) el.querySelectorAll('[data-logo]').forEach(e => { const b = bs.find(x => x.key === e.dataset.logo), u = b ? b.logo : OWN_LOGO[e.dataset.logo]; if (u && !e.querySelector('img')) { e.classList.add('on'); e.innerHTML = img(u); } }); });
      const ks = brand ? [brand] : brandRows().map(b => b.k);
      // มีรุ่นที่แคตตาล็อกของแบรนด์นี้ไม่รู้จัก → ค่อยโหลดชุดตลาดมาเทียบชื่อ
      if (!waitMk && canMarket() && cats[brand] && items.some(x => nk(x.brand) === brand && !matchModel(cats[brand].models, x.model))) {
        waitMk = true; loadMarket().then(ok => { waitMk = false; if (!ok) return; groups = new Map(); if (o.onLoad) o.onLoad(); paint(); });
      }
      const need = ks.filter(k => !busy.has(k) && (cats[k] === undefined || (offAt[k] && Date.now() - offAt[k] > 20000)));
      if (!need.length) return;
      need.forEach(k => busy.add(k));
      Promise.all(need.map(k => catalogOf(k).then(c => { offAt[k] = c && c.off ? Date.now() : 0; cats[k] = c && !c.off ? c : null; }))).then(() => {
        need.forEach(k => { groups.delete(k); busy.delete(k); });
        if (o.onLoad) o.onLoad();
        if (need.some(k => cats[k]) || model) paint();
      });
    }
    function nav(path) {
      if (o.onNav) o.onNav(path); else { setPath(path); paint(); if (el) el.scrollTop = path.length === 1 ? keepY : 0; }
    }
    function setPath(p) { p = p || []; brand = p[0] || ''; model = p[1] || ''; if (o.final || !model) picked = model && p[2] || ''; }
    function onClick(e) {
      const b = e.target.closest('[data-bp]'); if (!b || !el || !el.contains(b)) return;
      const a = b.dataset.bp, v = b.dataset.v;
      if (a === 'brand') { series = ''; keepY = 0; nav([v]); }
      else if (a === 'series') { series = v; paint(); }
      else if (a === 'model') { keepY = o.onNav ? window.scrollY : el.scrollTop; picked = ''; nav([brand, v]); }
      else if (a === 'color') { const x = items.find(i => i.id === v); if (!x) return; if (o.final) nav([brand, model, v]); else { picked = v; paint(); o.onPick(x); } }
      else if (a === 'back') { const p = o.final && picked ? [brand, model] : model ? [brand] : []; if (o.onBack) o.onBack(p); else nav(p); }
    }
    return {
      setItems(list) { items = list || []; groups = new Map(); fit(); },
      mount(node) { css(); if (el !== node) { if (el) el.removeEventListener('click', onClick); el = node; el.addEventListener('click', onClick); } paint(); },
      unmount() { if (el) { el.removeEventListener('click', onClick); el.classList.remove('bpk'); el = null; } },
      setPath, path: () => [brand, model, o.final ? picked : ''].filter(Boolean), keepY: () => brand && !model ? keepY : 0,
      setPicked(id) { picked = id || ''; }, sum, ensure(b) { const k = nk(b); return cats[k] !== undefined ? Promise.resolve() : catalogOf(k).then(c => { cats[k] = c && !c.off ? c : null; groups.delete(k); }); }
    };
  }

  // เติมรูปหน้าตัดในรายการค้นหา/ตะกร้า: หา [data-bar-pic="รหัส BAR-..."] ใน root แล้วใส่รูปให้ (ไม่มีรูป = ปล่อยไอคอนเดิม)
  function pics(root) {
    const by = {};
    root.querySelectorAll('[data-bar-pic]').forEach(e => { const x = parse(e.dataset.barPic); if (x && !e.dataset.done) { e.dataset.done = '1'; (by[nk(x.brand)] = by[nk(x.brand)] || []).push([e, x]); } });
    Object.keys(by).forEach(k => catalogOf(k).then(async c => {
      if (!c || !c.models) return;
      const put = list => list.filter(([e, x]) => { const m = findModel(c, x.model); if (m && m.img && e.isConnected) e.innerHTML = img(m.img); return !m; });
      const left = put(by[k]); if (left.length && canMarket() && await loadMarket()) put(left);
    }));
  }
  // ค้นหลายคำ ไม่สนขีด/เว้นวรรค: "fksl-0101 ขาว" เจอ "เส้น WINPROF FKSL0101 ... ขาว"
  const match = (text, q) => { const h = nk(text); return String(q || '').split(/[\s-]+/).map(nk).filter(Boolean).every(w => h.includes(w)); };

  // รูปหน้าตัดกลางจากชื่อรุ่น (หน้า 🧱 สต็อกเส้นใช้กับรุ่นที่ไม่มีรหัส) · ไม่รู้จัก = ''
  const marketPic = async s => { if (!market && canMarket()) await loadMarket(); return (findModel(null, s) || {}).img || ''; };

  window.BarPicker = { create, parse, pics, match, marketPic, mktKey, mktSize, mktId };
})();
