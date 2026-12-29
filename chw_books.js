// 📒 บัญชีร้านชินวัฒน์ (เจ้าของสั่ง 16/12/2569) — คู่กับ chw_books.html · คำสั่งฐานข้อมูล rpc_cwb_*
// เงินคิดเป็นสตางค์ด้วยเลขจำนวนเต็ม (BigInt) ให้ตรงกับฐานข้อมูลทุกสตางค์ · ฐานข้อมูลคิดซ้ำอีกครั้งก่อนบันทึกเสมอ
const TH_M = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const TH_MS = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const PAYM = ['โอน', 'เงินสด', 'เช็ค', 'บัตร'];
const CATS = [
    ['material', 'ซื้อวัสดุมาทำงาน/ขาย', ['กระจก', 'อลูมิเนียม', 'อะไหล่/อุปกรณ์', 'มุ้ง', 'จ้างช่วง/จ้างติดตั้ง', 'วัสดุอื่น ๆ']],
    ['expense', 'ค่าใช้จ่ายร้าน', ['ค่าแรง/เงินเดือน', 'ค่าเช่า', 'ค่าน้ำ-ไฟ-โทรศัพท์', 'ขนส่ง/น้ำมัน', 'เครื่องมือ/ซ่อมแซม', 'โฆษณา', 'ภาษี/ค่าธรรมเนียม', 'ค่าใช้จ่ายอื่น ๆ']],
    ['asset', 'เครื่องจักร/ทรัพย์สิน (ไม่หักกำไรทันที)', ['เครื่องจักร', 'รถ', 'ทรัพย์สินอื่น ๆ']]
];
const KINDN = { material: 'วัสดุ', expense: 'ค่าใช้จ่าย', asset: 'ทรัพย์สิน' };
const PAGE_TITLE = document.title;
// 2 ส่วนในร้านเดียว ผู้ลงทุนคนละชุด (เจ้าของสั่ง 29/12/2569): บิล เงิน กำไร แยกกัน · เลขผู้เสียภาษีเดียวกัน ยื่นภาษีรวมใบเดียว
const PARTN = { panel: '🪟 งานบาน', goods: '🦎 กันจิ้งจก', shared: '🏪 ใช้ร่วม' };
const DOCN = { TIV: 'ใบกำกับ', ABB: 'ใบกำกับย่อ', RC: 'ใบเสร็จ', CN: 'ใบลดหนี้' };

let db = null, boot = null, tab = 'sales', busy = false, month = null, openOnly = false, q = '', qLive = '', qT = null, seq = 0;
let sf = null, pf = null, cur = null, list = [], rep = null, repN = 6, vat = null, vatM = null, cga = null, partyK = 'customer', partyQ = '';
let part = ''; try { part = localStorage.getItem('cwb_part') || ''; } catch (e) { part = ''; }   // '' = ทั้งร้าน

// ---------- ตัวช่วย ----------
const $ = id => document.getElementById(id);
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]); }
const num = n => Number(n || 0);
const m2 = n => num(n).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const bt = n => (num(n) < 0 ? '−฿' : '฿') + m2(Math.abs(num(n)));
const ymd = d => String(d || '').slice(0, 10);
function thDate(d, full) {
    const [y, m, dd] = ymd(d).split('-').map(Number);
    return y ? dd + ' ' + (full ? TH_M : TH_MS)[m - 1] + ' ' + (full ? y + 543 : String(y + 543).slice(-2)) : '-';
}
const thMonth = (m, s) => { const [y, mo] = ymd(m).split('-').map(Number); return y ? (s ? TH_MS : TH_M)[mo - 1] + ' ' + (s ? String(y + 543).slice(-2) : y + 543) : '-'; };
const addM = (m, n) => { const [y, mo] = ymd(m).split('-').map(Number); const t = y * 12 + mo - 1 + n; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0') + '-01'; };
const lastDay = m => { const [y, mo] = ymd(m).split('-').map(Number); return ymd(m).slice(0, 8) + String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0'); };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16)));
const opt = (v, t, s) => '<option value="' + esc(v) + '"' + (String(v) === String(s == null ? '' : s) ? ' selected' : '') + '>' + esc(t) + '</option>';
const errText = e => { const m = (e && (e.message || e.details)) || String(e); return /Failed to fetch|NetworkError|Load failed/i.test(m) ? 'เน็ตหลุดหรือช้า ลองใหม่อีกครั้ง' : m; };
// ข้อความตัวเลข → จำนวนเต็มตามทศนิยม d ตำแหน่ง (ปัดครึ่งขึ้น) · ว่าง = null · ไม่ใช่ตัวเลข = undefined
function sc(v, d) {
    const s = String(v == null ? '' : v).replace(/[,\s฿]/g, '');
    if (s === '') return null;
    if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return undefined;
    const [i, f0 = ''] = s.split('.'), f = f0.padEnd(d + 1, '0');
    return BigInt((i || '0') + f.slice(0, d)) + (+f[d] >= 5 ? 1n : 0n);
}
const divR = (a, b) => (2n * a + b) / (2n * b);          // ปัดครึ่งขึ้น (ค่าไม่ติดลบ)
const st = s => Number(s) / 100;                          // สตางค์ → บาท
function calc(f) {                                        // คิดยอดแบบเดียวกับ _cwb_calc
    let gross = 0n, bad = null, n = 0;
    const lines = [];
    f.lines.forEach(l => {
        if (!String(l.name || '').trim() && !String(l.price || '').trim()) { l._a = null; return; }
        const q3 = sc(l.qty, 3), p4 = sc(l.price, 4);
        if (!String(l.name || '').trim()) bad = bad || 'มีรายการที่ยังไม่ใส่ชื่อ';
        if (!q3) bad = bad || 'จำนวนของ "' + (l.name || '') + '" ไม่ถูกต้อง';
        if (p4 == null) bad = bad || 'ราคาของ "' + (l.name || '') + '" ไม่ถูกต้อง';
        l._a = q3 && p4 != null ? divR(q3 * p4, 100000n) : null;
        if (l._a != null) gross += l._a;
        n++; lines.push({ name: String(l.name || '').trim(), qty: String(l.qty).replace(/[,\s]/g, ''), unit: String(l.unit || '').trim(), price: String(l.price).replace(/[,\s฿]/g, '') });
    });
    if (!n) bad = 'ใส่รายการอย่างน้อย 1 รายการ';
    const disc = sc(f.discount, 2);
    if (disc === undefined) bad = bad || 'ส่วนลดไม่ถูกต้อง';
    const base = gross - (disc || 0n);
    if (!bad && base <= 0n) bad = 'ยอดรวมต้องมากกว่า 0';
    let net, v, total;
    if (f.mode === 'incl') { total = base; net = base > 0n ? divR(base * 100n, 107n) : 0n; v = total - net; }
    else if (f.mode === 'excl') { net = base; v = base > 0n ? divR(base * 7n, 100n) : 0n; total = net + v; }
    else { net = base; v = 0n; total = base; }
    if (f.vatIn && f.mode !== 'none') {
        const o = sc(f.vatIn, 2);
        if (o == null) bad = bad || 'VAT ที่ใส่ไม่ถูกต้อง';
        else { v = o; if (f.mode === 'incl') net = total - v; else total = net + v; }
    }
    return { lines, gross, disc: disc || 0n, net, vat: v, total, bad };
}
const wht3 = s => divR(divR(s * 100n, 107n) * 3n, 100n);  // หัก 3% ของยอดก่อน VAT
function bahtText(n) {
    n = Math.round(num(n) * 100); if (!isFinite(n) || n < 0) return '';
    const D = ['ศูนย์','หนึ่ง','สอง','สาม','สี่','ห้า','หก','เจ็ด','แปด','เก้า'], P = ['','สิบ','ร้อย','พัน','หมื่น','แสน'];
    const grp = s => { s = String(s).replace(/^0+/, ''); let o = ''; for (let i = 0; i < s.length; i++) { const d = +s[i], p = s.length - i - 1; if (!d) continue;
        if (p === 1 && d === 1) o += 'สิบ'; else if (p === 1 && d === 2) o += 'ยี่สิบ'; else if (p === 0 && d === 1 && o) o += 'เอ็ด'; else o += D[d] + P[p]; } return o; };
    const read = t => { const a = []; while (t.length > 6) { a.unshift(t.slice(-6)); t = t.slice(0, -6); } a.unshift(t); return a.map((p, i) => grp(p) + (i < a.length - 1 ? 'ล้าน' : '')).join(''); };
    const b = Math.floor(n / 100), s = n % 100;
    if (!b && !s) return 'ศูนย์บาทถ้วน';
    return (b ? read(String(b)) + 'บาท' : '') + (s ? grp(String(s)) + 'สตางค์' : 'ถ้วน');
}
function toast(t) { const m = $('msg'); m.textContent = t; m.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => { m.style.display = 'none'; }, 2800); }
async function call(name, args) { const { data, error } = await db.rpc(name, args || {}); if (error) throw error; return data; }
function lockUi(on) { busy = on; document.querySelectorAll('#box button, #ovBox button').forEach(b => { b.disabled = on; }); }
// ทำคำสั่ง 1 ครั้ง (กันกดซ้ำ) → สำเร็จแล้วค่อยทำต่อ
async function act(fn, done, after, fail) {
    if (busy) return;
    lockUi(true);
    try { const r = await fn(); lockUi(false); if (done) toast(done); if (after) await after(r); }
    catch (e) { lockUi(false); alert('❌ ' + errText(e)); if (fail) fail(); }
}
function askReason(t) { const r = prompt(t + '\nใส่เหตุผล:'); if (r == null) return null; if (r.trim().length < 3) { alert('ใส่เหตุผลอย่างน้อย 3 ตัวอักษร'); return null; } return r.trim(); }
const ov = html => { $('ovBox').innerHTML = html; $('ov').classList.add('on'); $('ov').scrollTop = 0; };
function closeOv() { $('ov').classList.remove('on'); $('ovBox').innerHTML = ''; cur = null; }
const isCo = p => /^0\d{12}$/.test((p && p.tax_id) || '');
const brTxt = b => !b ? '' : (/^\d+$/.test(b) ? 'สาขาที่ ' + b : b);
const tile = (t, v, s, c) => '<div class="tile"><span>' + t + '</span><b class="' + (c || '') + '">' + v + '</b>' + (s ? '<small>' + s + '</small>' : '') + '</div>';
const docPill = d => '<span class="pill ' + (d.status === 'issued' ? 'acc' : '') + '"' + (d.status === 'issued' ? '' : ' style="text-decoration:line-through"') + '>' + esc(d.doc_no) + '</span>';

// ---------- ส่วนงาน (งานบาน / กันจิ้งจก) ----------
const partOn = () => !!(boot && boot.parts);   // ฐานข้อมูลยังไม่ได้ลงไฟล์แยกส่วน = หน้าทำงานแบบเดิม
const PT = () => partOn() && (part === 'panel' || part === 'goods' || (part === 'shared' && tab === 'buy')) ? part : '';   // ส่วนที่กำลังดู
const inPart = x => !PT() || x.part === PT();
const otherPart = L => PT() && list.length && !L.length ? '<div class="card empty">ไม่มีของ ' + PARTN[PT()] + ' · มีอยู่ในส่วนอื่น ' + list.length + ' ใบ<br><br><button class="btn" onclick="setPart(\'\')">ดูทั้งร้าน</button></div>' : '';
const partPill = x => partOn() && !PT() && PARTN[x.part] ? ' <span class="pill">' + PARTN[x.part] + '</span>' : '';
function setPart(p, quiet) { part = p; try { localStorage.setItem('cwb_part', p); } catch (e) { /* เก็บไม่ได้ = จำแค่รอบนี้ */ } if (!quiet) render(); }
function partBar() {
    if (!partOn() || !/^(sales|cga|buy|pl)$/.test(tab) || sf || pf) return '';
    const o = [['', 'ทั้งร้าน'], ['panel', PARTN.panel], ['goods', PARTN.goods]]; if (tab === 'buy') o.push(['shared', PARTN.shared]);
    return '<div class="row partBar"><span class="seg">' + o.map(([k, t]) => '<button class="' + (k === PT() ? 'on' : '') + '" onclick="setPart(\'' + k + '\')">' + t + '</button>').join('') + '</span></div>';
}
const partPick = (w, f) => !partOn() ? '' : '<div class="row" style="margin:12px 0"><b>บิลนี้ของส่วนไหน</b>' + seg(w, 'part', [['panel', PARTN.panel], ['goods', PARTN.goods]].concat(w === 'buy' ? [['shared', PARTN.shared]] : []), f.part)
    + (f.part === 'shared' ? '<span class="small muted">ค่าใช้จ่ายกลางของร้าน ไม่หักกำไรของส่วนไหน</span>' : '') + '</div>';
// เปิดดูบิลอยู่ → บอกว่าของส่วนไหน + ย้ายได้ (ลงผิดส่วน)
function partMove(kind, b, on) {
    if (!partOn() || !PARTN[b.part]) return '';
    return '<div class="row small" style="margin-top:6px"><span class="pill acc">' + PARTN[b.part] + '</span>' + (on ? Object.keys(PARTN).filter(k => k !== b.part && (kind === 'buy' || k !== 'shared')).map(k => '<button class="btn sm" onclick="movePart(\'' + kind + '\',\'' + k + '\')">ย้ายไป ' + PARTN[k] + '</button>').join('') : '') + '</div>';
}
function movePart(kind, to) {
    const b = cur, no = kind === 'sale' ? b.bill_no : b.pb_no; if (!confirm('ย้าย ' + no + ' ไปส่วน ' + PARTN[to] + '?\nเงินและกำไรของใบนี้จะไปอยู่ส่วนนั้น · เลขบิล ยอด ใบกำกับไม่เปลี่ยน')) return;
    act(() => call('rpc_cwb_set_part', { p_kind: kind, p_id: b.id, p_part: to }), 'ย้ายแล้ว', () => kind === 'sale' ? refresh(b.id) : reBuy(b.id));
}

// ---------- โหลด / แท็บ ----------
async function start() {
    try { boot = await call('rpc_cwb_boot'); }
    catch (e) { $('box').innerHTML = '<div class="card empty">' + (/rpc_cwb_boot|PGRST202/.test(errText(e) + (e.code || '')) ? '⏳ ยังไม่ได้เปิดใช้ (รอรันไฟล์ฐานข้อมูล)' : '❌ ' + esc(errText(e))) + '</div>'; return; }
    month = month || boot.today.slice(0, 8) + '01'; vatM = vatM || addM(boot.today, -1);
    drawTabs(); await load();
}
function drawTabs() {
    const t = [['sales', '🧾 บิลขาย'], ['buy', '🛒 บิลซื้อ/ค่าใช้จ่าย' + (inbox.length ? ' <span class="pill warn">📷 ' + inbox.length + '</span>' : '')], ['party', '👥 รายชื่อ']];
    if (boot.ceo) t.splice(1, 0, ['cga', '🤝 ขายให้ CGA']), t.push(['pl', '📊 กำไรขาดทุน'], ['vat', '🧮 ภาษี'], ['set', '⚙️ ตั้งค่า']);
    $('tabs').innerHTML = t.map(([k, n]) => '<button class="btn' + (k === tab ? ' on' : '') + '" onclick="go(\'' + k + '\')">' + n + '</button>').join('');
}
async function reboot() { boot = await call('rpc_cwb_boot'); }
function go(k) {
    if (k !== tab && ((sf && sf.dirty) || (pf && pf.dirty)) && !confirm('บิลที่กำลังคีย์ยังไม่ได้บันทึก — ออกเลยไหม?')) return;
    tab = k; sf = pf = null; q = qLive = ''; openOnly = false; start();
}
async function load() {
    const box = $('box'), my = tab, no = ++seq;
    if (sf || pf) { render(); return; }
    if (!$('qBox') || document.activeElement !== $('qBox')) box.innerHTML = '<div class="card empty">กำลังโหลด...</div>';
    try {
        const rng = q ? ['2025-01-01', boot.today] : [month, lastDay(month)];
        const la = { p_from: rng[0], p_to: rng[1], p_q: q || null, p_open: openOnly }, pics = my === 'buy' ? null : loadPics();
        const d = my === 'sales' ? await call('rpc_cwb_bills', la) : my === 'buy' ? await call('rpc_cwb_purchases', la) : my === 'cga' ? await call('rpc_cwb_cga_list')
            : my === 'pl' ? await call('rpc_cwb_report', { p_from: addM(boot.today, 1 - repN), p_to: addM(boot.today, 0) }) : my === 'vat' ? await call('rpc_cwb_vat_report', { p_month: vatM }) : null;
        await (pics || loadPics(d.map(b => b.id), no));
        if (no !== seq || my !== tab) return;
        if (my === 'sales' || my === 'buy') list = d; else if (my === 'cga') cga = d; else if (my === 'pl') rep = d; else if (my === 'vat') vat = d;
        render();
    } catch (e) { if (no === seq && my === tab) box.innerHTML = '<div class="card empty">❌ โหลดไม่สำเร็จ: ' + esc(errText(e)) + '<br><br><button class="btn" onclick="load()">ลองใหม่</button></div>'; }
}
function render() {
    const vw = $('vw'); if (pf && vw) { pf.sx = vw.scrollLeft; pf.sy = vw.scrollTop; }   // ดูรูปบิลค้างไว้ตรงไหน อยู่ตรงนั้นต่อ
    const s = (boot.seller || {}), noHead = !s.address || !/^\d{13}$/.test(s.tax_id || '');
    const warn = noHead ? '<div class="card" style="border-color:#f59e0b"><b class="warnT">⚠️ ยังไม่ได้ตั้งหัวร้าน (ที่อยู่ · เลขผู้เสียภาษี 13 หลัก)</b><div class="small muted">ยังออกใบกำกับไม่ได้ — '
        + (boot.ceo ? '<a href="#" onclick="go(\'set\');return false">ไปตั้งที่แท็บ ⚙️</a>' : 'แจ้งพี่เจ้าของให้ตั้งก่อน') + '</div></div>' : '';
    $('box').innerHTML = (tab === 'set' ? '' : warn) + partBar() + ({ sales: () => sf ? saleForm() : saleList(), buy: () => pf ? buyForm() : buyList(), party: partyTab, cga: cgaTab, pl: plTab, vat: vatTab, set: setTab }[tab])();
    document.querySelector('.shell').classList.toggle('wide', !!(pf && pf.photos.length)); drawTabs();
    if (sf) { drawLines(sf, 'sale'); drawSum(); } if (pf) { drawLines(pf, 'buy'); drawBuySum(); drawPic(); }
    if (tab === 'set') loadLog();
}
function listBar(addBtn, ph, more) {
    return '<div class="card"><div class="row"><button class="btn main big" onclick="' + addBtn[0] + '">' + addBtn[1] + '</button>' + (more || '') + '<span class="sp"></span>'
        + '<span class="row" style="flex-wrap:nowrap"><button class="btn" onclick="mv(-1)" aria-label="เดือนก่อน">◀</button><b>' + (openOnly ? 'ที่ค้างทั้งหมด' : q ? 'ผลค้นหาทุกเดือน' : thMonth(month)) + '</b><button class="btn" onclick="mv(1)" aria-label="เดือนถัดไป">▶</button></span>'
        + '<button class="btn' + (openOnly ? ' main' : '') + '" onclick="openOnly=!openOnly;load()">⏳ ค้างอยู่</button></div>'
        + '<input class="inp" style="margin-top:10px" placeholder="' + ph + '" value="' + esc(qLive) + '" oninput="find(this.value)" id="qBox"></div>';
}
function mv(n) { openOnly = false; q = qLive = ''; month = addM(month, n); load(); }
function find(v) { qLive = v; clearTimeout(qT); qT = setTimeout(async () => { if (!$('qBox')) return; q = qLive.trim(); await load(); const b = $('qBox'); if (b) { b.focus(); b.setSelectionRange(b.value.length, b.value.length); } }, 450); }

// ---------- รายการในบิล (ใช้ร่วมบิลขาย/บิลซื้อ) ----------
const newLine = () => ({ name: '', qty: '1', unit: '', price: '' });
const items = w => (w === 'sale' ? boot.sale_items : boot.buy_items) || [];
function drawLines(f, w) {
    $('lines').innerHTML = '<div class="ln h"><span>รายการ</span><span class="r">จำนวน</span><span>หน่วย</span><span class="r">ราคา/หน่วย</span><span class="r">รวม</span><span></span></div>'
        + f.lines.map((l, i) => '<div class="ln"><input class="inp" list="dlItems" placeholder="ชื่อสินค้า/งาน" aria-label="รายการ" value="' + esc(l.name) + '" oninput="setL(\'' + w + '\',' + i + ',\'name\',this.value)" onchange="pickItem(\'' + w + '\',' + i + ')">'
            + '<input class="inp n" inputmode="decimal" aria-label="จำนวน" placeholder="จำนวน" value="' + esc(l.qty) + '" oninput="setL(\'' + w + '\',' + i + ',\'qty\',this.value)">'
            + '<input class="inp" aria-label="หน่วย" placeholder="หน่วย" value="' + esc(l.unit) + '" id="u' + i + '" oninput="setL(\'' + w + '\',' + i + ',\'unit\',this.value)">'
            + '<input class="inp n" inputmode="decimal" aria-label="ราคา" placeholder="' + (l.name === PIC_LINE ? 'ยอดรวม' : 'ราคา') + '" value="' + esc(l.price) + '" id="p' + i + '" oninput="setL(\'' + w + '\',' + i + ',\'price\',this.value)">'
            + '<span class="amt" id="a' + i + '"></span><button class="btn sm danger del" title="ลบแถว" aria-label="ลบแถว" onclick="delL(\'' + w + '\',' + i + ')">✕</button></div>').join('')
        + '<datalist id="dlItems">' + items(w).map(x => '<option value="' + esc(x.name) + '">').join('') + '</datalist>';
}
const F = w => w === 'sale' ? sf : pf;
const reSum = w => w === 'sale' ? drawSum() : drawBuySum();
function setL(w, i, k, v) { const f = F(w); f.lines[i][k] = v; f.dirty = true; reSum(w); }
function delL(w, i) { const f = F(w); f.lines.splice(i, 1); if (!f.lines.length) f.lines.push(newLine()); drawLines(f, w); reSum(w); }
function addL(w) { const f = F(w); f.lines.push(newLine()); drawLines(f, w); reSum(w); const a = document.querySelectorAll('#lines .ln:not(.h) input:first-child'); a[a.length - 1].focus(); }
function pickItem(w, i) {   // เลือกชื่อเดิม → เติมหน่วยกับราคาครั้งก่อนให้ (แก้ได้)
    const f = F(w), l = f.lines[i], it = items(w).find(x => x.name === l.name.trim()); if (!it || it.name === PIC_LINE) return;
    if (!l.unit) { l.unit = it.unit || ''; $('u' + i).value = l.unit; }
    const same = w === 'sale' ? it.incl === (f.mode === 'incl') : it.mode === f.mode;
    if (!l.price && same) { l.price = String(num(it.price)); $('p' + i).value = l.price; }
    reSum(w);
}
function setMode(w, m) { const f = F(w); f.mode = m; f.vatIn = ''; f.dirty = true; keepForm(w); }
function drawAmts(f) { f.lines.forEach((l, i) => { const e = $('a' + i); if (e) e.textContent = l._a == null ? '-' : m2(st(l._a)); }); }
const sumHtml = c => '<div><span class="muted">รวมรายการ</span><b>' + m2(st(c.gross)) + '</b></div>';

// ---------- เลือกลูกค้า/ผู้ขาย ----------
function labels(kind) {   // ชื่อซ้ำกัน → ต่อท้ายให้แยกออก
    const a = (kind === 'customer' ? boot.customers : boot.suppliers) || [], n = {};
    a.forEach(p => { n[p.name] = (n[p.name] || 0) + 1; });
    return a.map(p => ({ p, t: n[p.name] > 1 ? p.name + ' · ' + (brTxt(p.branch) || p.phone || '#' + p.id) + ' #' + p.id : p.name }));
}
const partyOf = (kind, id) => ((kind === 'customer' ? boot.customers : boot.suppliers) || []).find(p => p.id === id) || null;
function partyPick(w, kind, ph) {
    const f = F(w), L = labels(kind), sel = f.party ? (L.find(x => x.p.id === f.party) || {}).t : f.pname;
    return '<label class="wide">' + (kind === 'customer' ? 'ลูกค้า' : 'ผู้ขาย / ร้านที่ซื้อ') + '<div class="row" style="flex-wrap:nowrap"><input class="inp" list="dlParty" placeholder="' + ph + '" value="' + esc(sel || '') + '" oninput="setParty(\'' + w + '\',\'' + kind + '\',this.value)">'
        + '<button class="btn" style="white-space:nowrap" onclick="partyEdit(\'' + kind + '\',null,\'' + w + '\')">➕ รายใหม่</button></div><datalist id="dlParty">' + L.map(x => '<option value="' + esc(x.t) + '">').join('') + '</datalist></label>';
}
function setParty(w, kind, v) { const f = F(w), h = labels(kind).find(x => x.t === v.trim()); f.party = h ? h.p.id : null; f.pname = h ? '' : v.trim(); f.dirty = true; reSum(w); }
function keepForm(w) { render(); }   // ฟอร์มวาดใหม่จากค่าที่จำไว้

// ---------- บิลขาย ----------
function saleList() {
    const L = list.filter(inPart), act = L.filter(b => b.status === 'active');
    const owe = act.reduce((s, b) => s + num(b.out), 0);
    let h = listBar(['newSale()', '➕ เปิดบิลขาย'], 'ค้นหา เลขบิล เลขใบกำกับ ชื่อ เบอร์ สินค้า');
    h += '<div class="tiles">' + tile('บิลในรายการนี้', act.length + ' ใบ', L.length > act.length ? 'ยกเลิก ' + (L.length - act.length) + ' ใบ' : '') + tile('ยอดรวม VAT', bt(act.reduce((s, b) => s + num(b.total) - num(b.cn), 0)))
        + tile('รับเงินแล้ว', bt(act.reduce((s, b) => s + num(b.paid), 0))) + tile('ค้างรับ', bt(owe), '', owe > 0 ? 'warnT' : '') + '</div>';
    if (!L.length) return h + (otherPart(L) || '<div class="card empty">' + (openOnly ? 'ไม่มีบิลค้าง 🎉' : 'ยังไม่มีบิลขาย' + (PT() ? 'ของ ' + PARTN[PT()] : '') + ' — กด ➕ เปิดบิลขาย') + '</div>');
    return h + '<div class="card"><table class="t cards"><thead><tr><th>วันที่ / เลขบิล</th><th>ลูกค้า</th><th>รายการ</th><th class="n">ยอดรวม VAT</th><th class="n">ค้างรับ</th><th>สถานะ</th><th>เอกสาร</th></tr></thead><tbody>'
        + L.map(b => '<tr class="pick' + (b.status === 'void' ? ' off' : '') + '" onclick="openBill(' + b.id + ')"><td>' + thDate(b.bill_date) + '<div class="small muted">' + esc(b.bill_no) + partPill(b) + '</div></td>'
            + '<td><b style="font-weight:500">' + esc(b.buyer.name) + '</b></td><td>' + (b.kind === 'job' ? '🔧 ' : '📦 ') + esc(b.title || b.first || '') + (b.n > 1 && !b.title ? ' <span class="muted">+' + (b.n - 1) + '</span>' : '') + '</td>'
            + '<td class="n" data-l="ยอด">' + m2(num(b.total) - num(b.cn)) + '</td><td class="n" data-l="ค้าง">' + (Math.abs(num(b.out)) > 0.004 ? '<b class="' + (b.out > 0 ? 'warnT' : 'badT') + '">' + m2(b.out) + '</b>' : '-') + '</td><td>' + billPills(b) + '</td>'
            + '<td>' + (b.docs || []).filter(d => d.status === 'issued').slice(-3).map(docPill).join(' ') + '</td></tr>').join('') + '</tbody></table></div>';
}
function billPills(b) {
    if (b.status === 'void') return '<span class="pill bad">ยกเลิก</span>';
    const o = num(b.out), late = o > 0.004 && b.due_date && ymd(b.due_date) < boot.today;
    return (o > 0.004 ? '<span class="pill ' + (late ? 'bad' : 'warn') + '">' + (late ? 'เลยกำหนด ' : num(b.paid) ? 'รับบางส่วน' : 'ยังไม่รับเงิน') + '</span>' : o < -0.004 ? '<span class="pill bad">ต้องคืนลูกค้า</span>' : '<span class="pill ok">รับครบ</span>') + ' '
        + (b.delivered_on ? '' : num(b.total) - num(b.cn) > 0.004 ? '<span class="pill warn">' + (b.kind === 'job' ? 'งานยังไม่จบ' : 'ยังไม่ส่งของ') + '</span>' : '');
}
function newSale(from) {
    sf = { key: uuid(), part: PT(), kind: 'goods', date: boot.today, party: null, pname: '', title: '', mode: 'incl', lines: [newLine()], discount: '', done: true, pay: 'none', amt: '', wht: '', method: 'โอน', due: '', note: '', dirty: false };
    if (from) {
        Object.assign(sf, { part: from.part || PT(), kind: from.kind, party: partyOf('customer', from.customer_id) ? from.customer_id : null, pname: partyOf('customer', from.customer_id) ? '' : from.buyer.name, title: from.title || '', mode: from.incl_vat ? 'incl' : 'excl',
            lines: from.lines.filter(l => num(l.price) >= 0).map(l => ({ name: l.name, qty: String(num(l.qty)), unit: l.unit || '', price: String(num(l.price)) })), discount: num(from.discount) ? String(num(from.discount)) : '', done: from.kind === 'goods', note: from.note || '', dirty: true });
        closeOv();
    }
    tab = 'sales'; render(); window.scrollTo(0, 0);
}
function seg(w, k, opts, v) { return '<span class="seg">' + opts.map(([a, t]) => '<button class="' + (a === v ? 'on' : '') + '" onclick="setF(\'' + w + '\',\'' + k + '\',\'' + a + '\')">' + t + '</button>').join('') + '</span>'; }
function setF(w, k, v) {
    const f = F(w); if (w === 'buy' && k === 'part' && !f.id && !f.imp && f.cat === catOf(f.part)) f.cat = catOf(v);
    f[k] = v; f.dirty = true;
    if (w === 'sale' && k === 'kind') { f.done = v === 'goods'; f.wht = ''; }
    if (k === 'pay') { f.amt = ''; f.wht = ''; }
    keepForm(w);
}
function saleForm() {
    const f = sf;
    return '<div class="card"><div class="row"><h2 style="margin:0">➕ เปิดบิลขาย</h2><span class="sp"></span><button class="btn" onclick="quitForm()">ปิด ไม่บันทึก</button></div>'
        + partPick('sale', f) + '<div class="row" style="margin:12px 0">' + seg('sale', 'kind', [['goods', '📦 ขายของ'], ['job', '🔧 งานติดตั้ง/รับเหมา']], f.kind) + '</div>'
        + '<div class="form">' + partyPick('sale', 'customer', 'พิมพ์ชื่อ · เว้นว่าง = ลูกค้าเงินสด')
        + '<label>วันที่บิล<input type="date" class="inp" max="' + boot.today + '" value="' + f.date + '" onchange="sf.date=this.value;sf.dirty=true;drawSum()"></label>'
        + '<label>ครบกำหนดจ่าย (ถ้าให้เครดิต)<input type="date" class="inp" value="' + f.due + '" onchange="sf.due=this.value"></label>'
        + (f.kind === 'job' ? '<label class="wide">ชื่องาน / หน้างาน<input class="inp" maxlength="200" value="' + esc(f.title) + '" placeholder="เช่น ติดตั้งประตูบ้านคุณเอ ลาดพร้าว" oninput="sf.title=this.value"></label>' : '') + '</div>'
        + '<div class="row" style="margin:14px 0 10px"><b>รายการ</b><span class="sp"></span>' + seg2('sale', [['incl', 'ราคารวม VAT แล้ว'], ['excl', 'ยังไม่รวม VAT']], f.mode) + '</div>'
        + '<div id="lines"></div><button class="btn sm" onclick="addL(\'sale\')">➕ เพิ่มรายการ</button>'
        + '<div class="sumBox"><div id="sumA"></div><div><span class="muted">ส่วนลด (บาท)</span><input class="inp n" style="width:120px" inputmode="decimal" value="' + esc(f.discount) + '" oninput="sf.discount=this.value;sf.dirty=true;drawSum()"></div><div id="sumB" style="display:block"></div></div>'
        + '<div class="sec"><div class="row"><label class="ck"><input type="checkbox"' + (f.done ? ' checked' : '') + ' onchange="sf.done=this.checked;drawSum()"> ' + (f.kind === 'job' ? 'งานเสร็จ ส่งมอบแล้ว' : 'ส่งของ / ลูกค้ารับของแล้ว') + '</label></div>'
        + '<div class="row" style="margin-top:10px"><span class="muted">เงิน:</span>' + seg('sale', 'pay', [['none', 'ยังไม่รับ'], ['full', 'รับครบ'], ['part', f.kind === 'job' ? 'รับมัดจำ / บางงวด' : 'รับบางส่วน / มัดจำ']], f.pay)
        + (f.pay === 'part' ? '<input class="inp n auto" style="width:140px" inputmode="decimal" placeholder="ยอดที่รับ" value="' + esc(f.amt) + '" oninput="sf.amt=this.value;sf.wht=\'\';drawSum()">' : '')
        + (f.pay !== 'none' ? '<select class="inp auto" onchange="sf.method=this.value">' + PAYM.map(x => opt(x, x, f.method)).join('') + '</select>' : '') + '</div><div id="whtBox"></div></div>'
        + '<div class="form" style="margin-top:12px"><label class="wide">หมายเหตุ<input class="inp" maxlength="500" value="' + esc(f.note) + '" oninput="sf.note=this.value"></label></div>'
        + '<div id="will" class="will"></div><button class="btn main big" onclick="saveSale()">💾 บันทึกบิล</button></div>';
}
const seg2 = (w, o, v) => '<span class="seg">' + o.map(([a, t]) => '<button class="' + (a === v ? 'on' : '') + '" onclick="setMode(\'' + w + '\',\'' + a + '\')">' + t + '</button>').join('') + '</span>';
function quitForm() { const f = sf || pf; if (f && f.imp) { pf = null; load(); return; } if (f && f.dirty && !confirm('ยังไม่ได้บันทึก — ปิดเลยไหม?' + (pf && pf.photos.length && !pf.id ? '\nยอดที่พิมพ์ไว้จะหาย แต่รูปบิลยังรออยู่ในกอง' : ''))) return; sf = pf = null; load(); }
function payAmt(f, c) { return f.pay === 'full' ? c.total : f.pay === 'part' ? sc(f.amt, 2) : null; }
function drawSum() {
    const f = sf, c = calc(f), p = f.party ? partyOf('customer', f.party) : null, a = payAmt(f, c);
    drawAmts(f);
    $('sumA').innerHTML = sumHtml(c).replace(/^<div>|<\/div>$/g, '');
    $('sumB').innerHTML = '<div><span class="muted">ก่อน VAT</span><b>' + m2(st(c.net)) + '</b></div><div><span class="muted">VAT 7%</span><b>' + m2(st(c.vat)) + '</b></div><div class="tot"><span>รวมทั้งสิ้น</span><b>' + bt(st(c.total)) + '</b></div>';
    // หัก ณ ที่จ่าย: เฉพาะงานติดตั้ง + ลูกค้านิติบุคคล + มีรับเงิน
    const canW = f.kind === 'job' && isCo(p) && f.pay !== 'none';
    if (!canW) { f.wht = ''; $('whtBox').innerHTML = ''; }
    else if ($('whtIn')) { if (!f.wht && document.activeElement !== $('whtIn')) $('whtIn').value = ''; }
    else $('whtBox').innerHTML = '<div class="row" style="margin-top:10px"><span class="muted">ลูกค้าหัก ณ ที่จ่าย</span><input class="inp n auto" style="width:120px" inputmode="decimal" id="whtIn" placeholder="0.00" value="' + esc(f.wht) + '" oninput="sf.wht=this.value;drawSum()"><button class="btn sm" onclick="fillWht()">คิด 3% ให้</button></div>';
    // บอกก่อนว่าจะออกใบอะไร
    let w = [], bad = c.bad;
    const full = p && p.address, tax = full ? 'ใบกำกับภาษีเต็มรูป' : 'ใบกำกับภาษีอย่างย่อ';
    if (!bad && partOn() && !f.part) bad = 'เลือกก่อนว่าบิลนี้ของส่วนไหน งานบาน หรือ กันจิ้งจก';
    if (!bad && p && p.tax_id && !p.address) bad = 'ลูกค้ารายนี้มีเลขผู้เสียภาษีแต่ยังไม่มีที่อยู่ — แก้ที่แท็บ 👥 ก่อน';
    if (!bad && isCo(p) && !p.branch) bad = 'ลูกค้านิติบุคคลต้องใส่สาขา — แก้ที่แท็บ 👥 ก่อน';
    if (!bad && f.pay === 'part' && !a) bad = 'ใส่ยอดเงินที่รับ';
    if (!bad && a > c.total) bad = 'รับเงินเกินยอดบิล';
    if (!bad && f.kind === 'goods' && f.done) {
        if (f.pay !== 'none' && a === c.total) w.push(tax + ' + ใบเสร็จรับเงิน (ใบเดียวกัน) ' + bt(st(c.total)));
        else { w.push(tax + ' ' + bt(st(c.total))); if (a) w.push('ใบเสร็จรับเงิน ' + bt(st(a))); }
    } else if (!bad && a) w.push(tax + '/ใบเสร็จ ' + bt(st(a)) + (f.kind === 'job' ? ' (งานติดตั้งออกตามเงินที่รับ)' : ' (มัดจำก่อนส่งของ) · ตอนส่งของออกส่วนที่เหลือ'));
    else if (!bad) w.push(f.kind === 'job' ? 'ยังไม่ออกใบกำกับ — ออกตอนรับเงินแต่ละงวด' : 'ยังไม่ออกใบกำกับ — ออกตอนส่งของหรือรับมัดจำ');
    const left = c.total - (a || 0n);
    $('will').className = 'will' + (bad ? ' bad' : '');
    $('will').innerHTML = bad ? '⚠️ ' + esc(bad) : '📄 กดบันทึกแล้วจะได้: <b>' + w.join(' · ') + '</b>' + (left > 0n ? '<br>ค้างรับ ' + bt(st(left)) : '') + (a && sc(f.wht, 2) ? '<br>เงินเข้าจริง ' + bt(st(a - sc(f.wht, 2))) + ' (หัก ณ ที่จ่าย ' + m2(st(sc(f.wht, 2))) + ')' : '')
        + (!full ? '<br><span class="small">ลูกค้าขอเต็มรูป? เลือกลูกค้าที่มีชื่อ+ที่อยู่ หรือกด ➕ รายใหม่</span>' : '');
    f._bad = bad;
    return c;
}
function fillWht() { const a = payAmt(sf, calc(sf)); if (!a) { alert('ใส่ยอดเงินที่รับก่อน'); return; } sf.wht = String(st(wht3(a))); $('whtIn').value = sf.wht; drawSum(); }
function saveSale() {
    const f = sf, c = drawSum(); if (f._bad) { alert('⚠️ ' + f._bad); return; }
    if (!f.date) { alert('เลือกวันที่บิล'); return; }
    const p = { client_key: f.key, kind: f.kind, bill_date: f.date, customer_id: f.party, buyer_name: f.pname || null, title: f.kind === 'job' ? f.title : null, incl_vat: f.mode === 'incl', discount: st(c.disc), lines: c.lines,
        expected_total: st(c.total), delivered: f.done, due_date: f.due || null, note: f.note };
    const a = payAmt(f, c); if (a) p.pay = { amount: st(a), method: f.method, wht: st(sc(f.wht, 2) || 0n) }; if (partOn()) p.part = f.part;
    if (f.pname && !f.party && !confirm('"' + f.pname + '" ไม่อยู่ในรายชื่อลูกค้า\nจะออกเป็นใบกำกับอย่างย่อ — บันทึกเลยไหม?')) return;
    act(() => call('rpc_cwb_bill_create', { p }), 'บันทึกบิลแล้ว', async r => { sf = null; if (PT() && p.part !== PT()) setPart(p.part, true); month = ymd(p.bill_date).slice(0, 8) + '01'; q = qLive = ''; openOnly = false; await reboot(); await load(); await openBill(r.id); });
}

// ---------- ดูบิลขาย 1 ใบ ----------
async function openBill(id) {
    try { cur = await call('rpc_cwb_bill_get', { p_id: id }); } catch (e) { alert('❌ ' + errText(e)); return; }
    const b = cur, on = b.status === 'active', v = boot.can_void, out = num(b.out), taxLeft = num(b.total) - num(b.taxed);
    const btn = (t, f, c) => '<button class="btn ' + (c || '') + '" onclick="' + f + '">' + t + '</button>';
    ov('<button class="btn x" onclick="closeOv()">✕ ปิด</button><h2>' + (b.kind === 'job' ? '🔧 ' : '📦 ') + esc(b.bill_no) + ' ' + billPills(b) + '</h2>'
        + '<div><b>' + esc(b.buyer.name) + '</b>' + (b.buyer.branch ? ' (' + esc(brTxt(b.buyer.branch)) + ')' : '') + '</div><div class="small muted">' + [thDate(b.bill_date), b.title, b.buyer.phone, b.delivered_on ? (b.kind === 'job' ? 'ส่งมอบ ' : 'ส่งของ ') + thDate(b.delivered_on) : '', b.due_date ? 'ครบกำหนด ' + thDate(b.due_date) : '', 'คีย์โดย ' + (b.created_name || '-')].filter(Boolean).map(esc).join(' · ') + '</div>' + partMove('sale', b, on)
        + (on ? '' : '<div class="will bad">ยกเลิกแล้ว โดย ' + esc(b.void_by) + ': ' + esc(b.void_reason) + '</div>')
        + '<table class="t" style="margin-top:8px"><tbody>' + b.lines.map(l => '<tr><td>' + esc(l.name) + '</td><td class="n">' + (num(l.price) < 0 ? '' : num(l.qty).toLocaleString('th-TH', { maximumFractionDigits: 3 }) + ' ' + esc(l.unit || '') + ' × ' + num(l.price).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 4 })) + '</td><td class="n">' + m2(l.amount) + '</td></tr>').join('') + '</tbody></table>'
        + '<div class="sumBox" style="margin-top:8px">' + (num(b.discount) ? '<div><span class="muted">ส่วนลด</span><b>−' + m2(b.discount) + '</b></div>' : '') + '<div><span class="muted">ก่อน VAT / VAT</span><b>' + m2(b.net) + ' / ' + m2(b.vat) + '</b></div><div class="tot"><span>รวม</span><b>' + bt(b.total) + '</b></div>'
        + (num(b.cn) ? '<div><span class="muted">ลดหนี้</span><b>−' + m2(b.cn) + '</b></div>' : '') + '<div><span class="muted">รับแล้ว</span><b>' + m2(b.paid) + '</b></div><div><span>' + (out < 0 ? 'ต้องคืนลูกค้า' : 'ค้างรับ') + '</span><b class="' + (Math.abs(out) > 0.004 ? 'warnT' : 'goodT') + '">' + m2(Math.abs(out)) + '</b></div></div>'
        + (on ? '<div class="row sec">' + (out > 0.004 ? btn('💰 รับเงิน', 'showPay()', 'main') : '') + (!b.delivered_on && b.kind === 'goods' ? btn('🚚 ส่งของแล้ว', 'showDeliver()', 'main') : '') + (b.kind === 'job' && num(b.total) - num(b.cn) > 0.004 ? btn(b.delivered_on ? '↩️ แก้วันส่งมอบ' : '✅ งานเสร็จ ส่งมอบแล้ว', 'showDeliver()') : '')
            + (out < -0.004 && v ? btn('💸 คืนเงินลูกค้า', 'showPay(true)', 'main') : '') + btn('🖨️ ใบแจ้งหนี้/ใบส่งของ', 'printInv()') + '</div>' : '')
        + '<div id="sub"></div>'
        + '<div class="sec"><h3>เอกสารที่ออก</h3>' + (b.docs.length ? b.docs.map(d => '<div class="row" style="padding:6px 0;border-bottom:1px solid var(--grid)">' + docPill(d) + '<span>' + DOCN[d.doc_type] + (d.is_receipt && d.doc_type !== 'RC' ? '/ใบเสร็จ' : '') + ' · ' + thDate(d.doc_date) + ' · <b>' + m2(d.total) + '</b>' + (d.status !== 'issued' ? ' <span class="badT small">' + (d.status === 'void' ? 'ยกเลิก' : 'ออกใบแทนแล้ว') + '</span>' : '') + '</span><span class="sp"></span>'
            + btn('🖨️ พิมพ์', 'printDocId(' + d.id + ')', 'sm') + (on && d.status === 'issued' && /TIV|ABB/.test(d.doc_type) ? ((v || d.doc_type === 'ABB') ? btn(d.doc_type === 'ABB' ? 'ขอเต็มรูป' : 'แก้ชื่อ/ที่อยู่', 'showReissue(' + d.id + ')', 'sm') : '') + (v && taxLeft < 0.005 ? btn('ลดหนี้', 'showCn(' + d.id + ')', 'sm') : '') : '')
            + (v && d.status === 'issued' && d.doc_type === 'CN' ? btn('ยกเลิก', 'voidDoc(' + d.id + ',' + b.id + ')', 'sm danger') : '') + '</div>').join('') : '<div class="small muted">ยังไม่มี</div>') + '</div>'
        + '<div class="sec"><h3>รับเงิน</h3>' + (b.pays.length ? b.pays.map(y => '<div class="row" style="padding:6px 0;border-bottom:1px solid var(--grid);' + (y.status === 'void' ? 'opacity:.5;text-decoration:line-through' : '') + '"><span>' + thDate(y.paid_on) + ' · ' + (num(y.amount) < 0 ? 'คืนเงิน ' : '') + '<b>' + m2(Math.abs(num(y.amount))) + '</b> ' + esc(y.method || '') + (y.doc_no ? ' · ' + esc(y.doc_no) : '') + (y.note ? ' · ' + esc(y.note) : '') + '</span>'
            + (num(y.wht) && y.status === 'active' ? '<label class="ck small"><input type="checkbox"' + (y.wht_cert ? ' checked' : '') + ' onchange="setCert(' + y.id + ',this.checked,' + b.id + ')"> หัก ณ ที่จ่าย ' + m2(y.wht) + ' · ได้ใบ 50 ทวิแล้ว</label>' : '') + '<span class="sp"></span>' + (on && v && y.status === 'active' ? btn('ยกเลิก', 'voidPay(' + y.id + ')', 'sm danger') : '') + '</div>').join('') : '<div class="small muted">ยังไม่มี</div>') + '</div>'
        + (b.note ? '<div class="sec small">📝 ' + esc(b.note) + '</div>' : '')
        + '<div class="row sec">' + btn('📋 ทำบิลใหม่จากใบนี้', 'newSale(cur)') + (on && v && taxLeft > 0.004 ? btn('🏷️ ลดราคาส่วนที่ยังไม่เก็บ', 'reduceBill()') : '') + '<span class="sp"></span>' + (on && v ? btn('🗑️ ยกเลิกทั้งบิล', 'cancelBill()', 'danger') : '') + '</div>');
}
const refresh = async id => { await load(); if (id) await openBill(id); };
function showPay(refund) {
    const b = cur, out = Math.abs(num(b.out)), canW = !refund && b.kind === 'job' && isCo(b.buyer);
    cur._k = uuid();
    $('sub').innerHTML = '<div class="will"><b>' + (refund ? '💸 คืนเงินลูกค้า' : '💰 รับเงิน') + '</b><div class="form" style="margin-top:8px"><label>วันที่<input type="date" class="inp" id="yD" max="' + boot.today + '" min="' + ymd(b.bill_date) + '" value="' + boot.today + '"></label>'
        + '<label>ยอดเงิน (รวม VAT)<input class="inp n" inputmode="decimal" id="yA" value="' + out.toFixed(2) + '" oninput="payHint()"></label>' + (canW ? '<label>หัก ณ ที่จ่าย<input class="inp n" inputmode="decimal" id="yW" placeholder="0.00" oninput="payHint()"></label><button class="btn" onclick="$(\'yW\').value=st(wht3(sc($(\'yA\').value,2)||0n));payHint()">คิด 3% ให้</button>' : '')
        + '<label>ช่องทาง<select class="inp" id="yM">' + PAYM.map(x => opt(x, x)).join('') + '</select></label><label>หมายเหตุ<input class="inp" id="yN" maxlength="300"></label></div><div id="yH" class="small" style="margin:8px 0"></div><button class="btn main" onclick="savePay(' + !!refund + ')">💾 บันทึก</button></div>';
    payHint(refund); $('sub').scrollIntoView({ block: 'nearest' });
}
function payHint(refund) {
    const b = cur, a = sc($('yA').value, 2), w = $('yW') ? sc($('yW').value, 2) : 0n;
    if (refund) { $('yH').textContent = 'บันทึกว่าคืนเงินแล้ว (ใบลดหนี้ออกไปแล้ว ไม่มีเอกสารเพิ่ม)'; return; }
    $('yH').innerHTML = '📄 จะออก: <b>' + (b.kind === 'goods' && b.delivered_on ? 'ใบเสร็จรับเงิน' : 'ใบกำกับภาษี' + (b.buyer.address ? '' : 'อย่างย่อ') + '/ใบเสร็จ') + '</b>' + (a ? ' ' + m2(st(a)) : '') + (w ? ' · เงินเข้าจริง ' + m2(st((a || 0n) - w)) : '');
}
function savePay(refund) {
    const a = sc($('yA').value, 2), w = $('yW') ? sc($('yW').value, 2) : 0n, id = cur.id;
    if (!a) { alert('ยอดเงินไม่ถูกต้อง'); return; } if (w === undefined) { alert('ยอดหัก ณ ที่จ่ายไม่ถูกต้อง'); return; }
    const p = { paid_on: $('yD').value, amount: st(a), wht: st(w || 0n), method: $('yM').value, note: $('yN').value, client_key: cur._k, refund: !!refund };
    act(() => call('rpc_cwb_bill_pay', { p_id: id, p }), 'บันทึกแล้ว', () => refresh(id));
}
function showDeliver() {
    const b = cur, job = b.kind === 'job';
    $('sub').innerHTML = '<div class="will"><b>' + (job ? '✅ วันที่ส่งมอบงาน' : '🚚 วันที่ส่งของ') + '</b><div class="row" style="margin-top:8px"><input type="date" class="inp auto" id="dD" max="' + boot.today + '" min="' + ymd(b.bill_date) + '" value="' + (ymd(b.delivered_on) || boot.today) + '"><button class="btn main" onclick="saveDeliver($(\'dD\').value)">💾 บันทึก</button>'
        + (job && b.delivered_on ? '<button class="btn danger" onclick="saveDeliver(null)">ยังไม่เสร็จ (เอาวันที่ออก)</button>' : '') + '</div><div class="small" style="margin-top:6px">' + (job ? 'วันที่นี้คือเดือนที่นับเป็นรายได้ในกำไรขาดทุน (ไม่มีผลกับใบกำกับ)' : '📄 จะออกใบกำกับภาษี ' + m2(num(b.total) - num(b.taxed)) + (num(b.taxed) ? ' (หักมัดจำที่ออกใบไปแล้ว)' : '')) + '</div></div>';
}
function saveDeliver(d) { if (d === '') { alert('เลือกวันที่'); return; } const id = cur.id; act(() => call('rpc_cwb_bill_deliver', { p_id: id, p_date: d }), 'บันทึกแล้ว', () => refresh(id)); }
function showReissue(docId) {
    const L = labels('customer').filter(x => x.p.address);
    $('sub').innerHTML = '<div class="will"><b>ออกใบกำกับเต็มรูปฉบับใหม่แทนใบเดิม</b> (วันที่และยอดเดิม · ใบเดิมขึ้นว่ายกเลิก)<div class="row" style="margin-top:8px"><select class="inp" style="flex:1;min-width:220px" id="rC"><option value="">— เลือกลูกค้า (เฉพาะรายที่มีที่อยู่) —</option>'
        + L.map(x => opt(x.p.id, x.t + (x.p.tax_id ? ' · ' + x.p.tax_id : ''), cur.customer_id)).join('') + '</select><button class="btn" onclick="partyEdit(\'customer\',null,\'reissue:' + docId + '\')">➕ รายใหม่</button>' + (cur.customer_id ? '<button class="btn" onclick="partyEdit(\'customer\',' + cur.customer_id + ',\'reissue:' + docId + '\')">✏️ แก้ข้อมูลลูกค้ารายนี้</button>' : '')
        + '</div><input class="inp" style="margin-top:8px" id="rR" placeholder="เหตุผล เช่น ลูกค้าขอเต็มรูป / ที่อยู่ผิด"><button class="btn main" style="margin-top:8px" onclick="saveReissue(' + docId + ')">ออกใบแทน</button></div>';
    $('sub').scrollIntoView({ block: 'nearest' });
}
function saveReissue(docId) {
    const c = Number($('rC').value), r = $('rR').value.trim(), id = cur.id;
    if (!c) { alert('เลือกลูกค้า'); return; } if (r.length < 3) { alert('ใส่เหตุผล'); return; }
    act(() => call('rpc_cwb_doc_reissue', { p_doc: docId, p_customer: c, p_reason: r }), 'ออกใบแทนแล้ว', () => refresh(id));
}
function showCn(docId) {
    const d = cur.docs.find(x => x.id === docId), used = cur.docs.filter(x => x.ref_doc_id === docId && x.doc_type === 'CN' && x.status === 'issued').reduce((s, x) => s + num(x.total), 0);
    $('sub').innerHTML = '<div class="will"><b>ใบลดหนี้ อ้างใบ ' + esc(d.doc_no) + '</b> (ลดได้อีก ' + m2(num(d.total) - used) + ')<div class="form" style="margin-top:8px"><label>ยอดที่ลด (รวม VAT)<input class="inp n" inputmode="decimal" id="nA"></label>'
        + '<label>เหตุผล (กฎหมายบังคับ)<select class="inp" id="nR">' + ['สินค้าชำรุด/ไม่ตรงตามที่ตกลง', 'ลูกค้าคืนสินค้า', 'คิดราคาสูงกว่าจริง', 'ส่งของขาด', 'ยกเลิกงาน/คืนเงินมัดจำ'].map(x => opt(x, x)).join('') + '</select></label><label class="wide">รายละเอียด<input class="inp" id="nD" maxlength="400" placeholder="เช่น คืนบานเลื่อน 1 ชุด"></label></div><button class="btn main" style="margin-top:8px" onclick="saveCn(' + docId + ')">ออกใบลดหนี้</button></div>';
    $('sub').scrollIntoView({ block: 'nearest' });
}
function saveCn(docId) {
    const a = sc($('nA').value, 2), id = cur.id; if (!a) { alert('ใส่ยอดที่ลด'); return; }
    if (!confirm('ออกใบลดหนี้ ' + m2(st(a)) + ' บาท?')) return;
    act(() => call('rpc_cwb_credit_note', { p_doc: docId, p_total: st(a), p_detail: $('nD').value, p_reason: $('nR').value }), 'ออกใบลดหนี้แล้ว', () => refresh(id));
}
function voidPay(y) { const id = cur.id, r = askReason('ยกเลิกการรับเงินนี้ (ใบเสร็จ/ใบกำกับที่ออกพร้อมกันจะถูกยกเลิกด้วย)'); if (r) act(() => call('rpc_cwb_pay_void', { p_pay: y, p_reason: r }), 'ยกเลิกแล้ว', () => refresh(id)); }
function voidDoc(d, id) { const r = askReason('ยกเลิกเอกสารนี้'); if (r) act(() => call('rpc_cwb_doc_void', { p_doc: d, p_reason: r }), 'ยกเลิกแล้ว', () => refresh(id)); }
function setCert(y, v, id) { act(() => call('rpc_cwb_wht_cert', { p_pay: y, p_got: v }), 'บันทึกแล้ว', () => id ? openBill(id) : load(), () => id ? openBill(id) : load()); }
function cancelBill() {
    const b = cur, r = askReason('ยกเลิกบิล ' + b.bill_no + '\nใบกำกับ/ใบเสร็จ/การรับเงินของบิลนี้จะยกเลิกทั้งหมด' + (num(b.paid) ? '\n⚠️ รับเงินลูกค้าไปแล้ว ' + m2(b.paid) + ' บาท อย่าลืมคืน' : ''));
    if (r) act(() => call('rpc_cwb_bill_cancel', { p_id: b.id, p_reason: r }), 'ยกเลิกบิลแล้ว', () => refresh(b.id));
}
function reduceBill() {
    const b = cur, left = num(b.total) - num(b.taxed), v = prompt('ลดราคาส่วนที่ยังไม่ได้ออกใบกำกับ (ลดได้ไม่เกิน ' + m2(left) + ' รวม VAT)\nลดกี่บาท:'); if (v == null) return;
    const a = sc(v, 2); if (!a) { alert('ยอดไม่ถูกต้อง'); return; }
    const r = askReason('ลดราคา ' + m2(st(a)) + ' บาท'); if (r) act(() => call('rpc_cwb_bill_reduce', { p_id: b.id, p_amount: st(a), p_reason: r }), 'ลดราคาแล้ว', () => refresh(b.id));
}

// ---------- พิมพ์ ----------
function partyHtml(p, label) {
    p = p || {};
    return '<div class="lbl">' + label + '</div><b class="nm">' + esc(p.name || '-') + '</b>' + (p.branch ? ' (' + esc(brTxt(p.branch)) + ')' : '') + (p.address ? '<div>' + esc(p.address) + '</div>' : '')
        + '<div>' + [p.tax_id ? 'เลขประจำตัวผู้เสียภาษี ' + esc(p.tax_id) : '', p.phone ? 'โทร ' + esc(p.phone) : ''].filter(Boolean).join(' · ') + '</div>';
}
const sumRow = (t, v, b) => '<tr><td>' + (b ? '<b>' + t + '</b>' : t) + '</td><td class="n">' + (b ? '<b>' + v + '</b>' : v) + '</td></tr>';
function linesTable(d, plain) {
    const unitHead = plain ? '' : d.incl_vat ? ' (รวม VAT)' : '';
    return '<table><thead><tr><th class="c" style="width:38px">ลำดับ</th><th>รายการ</th><th class="n">จำนวน</th><th class="n">ราคา/หน่วย' + unitHead + '</th><th class="n">จำนวนเงิน' + unitHead + '</th></tr></thead><tbody>'
        + d.lines.map((l, i) => '<tr><td class="c">' + (i + 1) + '</td><td>' + esc(l.name) + '</td><td class="n">' + (num(l.price) < 0 ? '' : num(l.qty).toLocaleString('th-TH', { maximumFractionDigits: 3 }) + ' ' + esc(l.unit || '')) + '</td><td class="n">' + (num(l.price) < 0 ? '' : num(l.price).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 4 })) + '</td><td class="n">' + m2(l.amount) + '</td></tr>').join('') + '</tbody></table>';
}
function docPage(d, copy) {
    const rc = d.doc_type === 'RC', cn = d.doc_type === 'CN', ab = d.doc_type === 'ABB';
    const title = rc ? 'ใบเสร็จรับเงิน' : cn ? 'ใบลดหนี้' : 'ใบกำกับภาษี' + (ab ? 'อย่างย่อ' : '') + (d.is_receipt ? ' / ใบเสร็จรับเงิน' : d.bill_kind === 'goods' || d.po_id ? ' / ใบส่งของ' : '');
    const after = num(d.ref_net) - num(d.ref_prev);
    let h = '<div class="pg">' + (d.status !== 'issued' ? '<div class="wm">ยกเลิก</div>' : '')
        + '<div class="top"><div class="party">' + partyHtml(d.seller, 'ผู้ขาย') + '</div><div class="meta"><div class="cp">' + (copy ? 'สำเนา' : 'ต้นฉบับ') + '</div><h1>' + title + '</h1><div>เลขที่ <b>' + esc(d.doc_no) + '</b></div><div>วันที่ <b>' + thDate(d.doc_date, true) + '</b></div>' + (d.bill_no ? '<div>อ้างอิงบิล ' + esc(d.bill_no) + '</div>' : '') + '</div></div>'
        + '<div class="cust">' + partyHtml(d.buyer, 'ลูกค้า') + '</div>';
    if (cn) h += '<div class="cust">อ้างถึงใบกำกับภาษีเดิม เลขที่ <b>' + esc(d.ref_no) + '</b> วันที่ ' + thDate(d.ref_date, true) + '<br>เหตุผลที่ลดหนี้: ' + esc(d.reason) + '</div>';
    h += linesTable(d, rc) + '<table class="sum">';
    if (rc) h += sumRow('รวมเงินที่ได้รับ', m2(d.total), 1);
    else if (cn) h += sumRow('มูลค่าตามใบกำกับเดิม' + (num(d.ref_prev) ? ' (หลังลดหนี้ครั้งก่อน)' : ''), m2(after)) + sumRow('มูลค่าที่ถูกต้อง', m2(after - num(d.net))) + sumRow('ผลต่าง (ก่อน VAT)', m2(d.net)) + sumRow('ภาษีมูลค่าเพิ่ม 7%', m2(d.vat)) + sumRow('รวมเงินที่ลด', m2(d.total), 1);
    else h += (num(d.discount) ? sumRow('รวมเงิน', m2(d.gross)) + sumRow('หัก ส่วนลด', '−' + m2(d.discount)) : '') + sumRow('มูลค่าสินค้า/บริการ (ก่อน VAT)', m2(d.net)) + sumRow('ภาษีมูลค่าเพิ่ม 7%', m2(d.vat)) + sumRow('รวมทั้งสิ้น', m2(d.total), 1)
        + (num(d.wht) ? sumRow('หัก ณ ที่จ่าย', '−' + m2(d.wht)) + sumRow('ยอดรับสุทธิ', m2(num(d.total) - num(d.wht)), 1) : '');
    h += '</table><div class="words">(' + esc(bahtText(d.total)) + ')</div>';
    if (d.note && d.note !== 'อ้างถึงบิล ' + d.bill_no) h += '<div class="note">' + esc(d.note) + '</div>';
    if (ab) h += '<div class="note">ยอดรวมทั้งสิ้นเป็นราคารวมภาษีมูลค่าเพิ่มแล้ว</div>';
    if (d.is_receipt && d.pay) h += '<div class="note">รับชำระโดย ' + esc(d.pay.method || '-') + ' วันที่ ' + thDate(d.pay.paid_on, true) + '</div>';
    else if (!cn && !d.is_receipt && d.pay_note) h += '<div class="note">ชำระเงิน: ' + esc(d.pay_note) + '</div>';
    return h + '<div class="sign"><div class="s"><div class="l">' + (rc ? 'ผู้จ่ายเงิน' : 'ผู้รับสินค้า / บริการ') + '</div>วันที่ ........................</div><div class="s"><div class="l">' + (d.is_receipt ? 'ผู้รับเงิน' : 'ผู้มีอำนาจลงนาม') + '</div>วันที่ ........................</div></div></div>';
}
function doPrint(title, html) { $('printArea').innerHTML = html; document.title = title; window.print(); setTimeout(() => { document.title = PAGE_TITLE; }, 1500); }
async function printDocId(id) { try { const d = await call('rpc_cwb_doc_get', { p_id: id }); doPrint(d.doc_no + ' ' + (d.buyer.name || ''), docPage(d, false) + docPage(d, true)); } catch (e) { alert('❌ ' + errText(e)); } }
function printInv() {
    const b = cur, s = boot.seller || {}, bank = (b.part === 'goods' && boot.pay_note_goods) || boot.pay_note;
    doPrint(b.bill_no + ' ' + b.buyer.name, '<div class="pg"><div class="top"><div class="party">' + partyHtml(s, 'ผู้ขาย') + '</div><div class="meta"><h1>ใบแจ้งหนี้ / ใบส่งของ</h1><div>(ไม่ใช่ใบกำกับภาษี)</div><div>เลขที่ <b>' + esc(b.bill_no) + '</b></div><div>วันที่ ' + thDate(b.bill_date, true) + '</div>' + (b.due_date ? '<div>ครบกำหนด ' + thDate(b.due_date, true) + '</div>' : '') + '</div></div>'
        + '<div class="cust">' + partyHtml(b.buyer, 'ลูกค้า') + (b.title ? '<div>งาน: ' + esc(b.title) + '</div>' : '') + '</div>' + linesTable(b) + '<table class="sum">' + (num(b.discount) ? sumRow('รวมเงิน', m2(b.gross)) + sumRow('หัก ส่วนลด', '−' + m2(b.discount)) : '') + sumRow('ก่อน VAT', m2(b.net)) + sumRow('ภาษีมูลค่าเพิ่ม 7%', m2(b.vat)) + sumRow('รวมทั้งสิ้น', m2(b.total), 1)
        + (num(b.cn) ? sumRow('หัก ใบลดหนี้', '−' + m2(b.cn)) : '') + (num(b.paid) ? sumRow('หัก รับชำระแล้ว', '−' + m2(b.paid)) : '') + (num(b.paid) || num(b.cn) ? sumRow('ยอดที่ต้องชำระ', m2(Math.max(0, num(b.out))), 1) : '') + '</table><div class="words">(' + esc(bahtText(num(b.out) > 0 ? b.out : b.total)) + ')</div>'
        + (bank ? '<div class="note">ชำระเงิน: ' + esc(bank) + '</div>' : '') + (b.note ? '<div class="note">หมายเหตุ: ' + esc(b.note) + '</div>' : '') + '<div class="sign"><div class="s"><div class="l">ผู้รับของ / ผู้ว่าจ้าง</div>วันที่ ........................</div><div class="s"><div class="l">ผู้ส่งของ / ผู้รับจ้าง</div>วันที่ ........................</div></div></div>');
}

// ---------- 📷 รูปบิลซื้อ (เจ้าของสั่ง 16/12/2569) ----------
// อัปรูปก่อน → เข้ากอง "รอลงยอด" · กดที่รูปแล้วใส่ยอด · รูปติดกับบิล · ที่เก็บส่วนตัว chw-bills
const PIC_BK = 'chw-bills', PIC_MAX = 10, PIC_LINE = 'ตามรูปบิล';
let inbox = [], billPics = {}, picUrls = {}, thumbs = {}, picErr = '';
async function loadPics(ids, no) {
    // ids = รายการบิลบนจอ (หน้าอื่นขอแค่จำนวนรูปที่รอ) · รูปย่อที่มีอยู่แล้วไม่โหลดซ้ำ
    try {
        const d = await call('rpc_cwb_photos', { p_ids: ids || null, p_have: Object.keys(thumbs).map(Number) }); if (no && no !== seq) return;
        inbox = d.inbox || []; if (ids) billPics = d.bills || {}; picErr = '';
        inbox.forEach(p => { if ('thumb' in p) thumbs[p.id] = p.thumb || ''; else p.thumb = thumbs[p.id]; });
    } catch (e) { picErr = /PGRST202/.test(e.code || '') ? 'ยังไม่ได้เปิดใช้ (รอรันไฟล์ฐานข้อมูล)' : errText(e); }
}
const picsOf = id => billPics[id] || [];
const isPdf = p => /\.pdf$/.test(p.path);
async function picUrl(p) {   // ลิงก์เปิดรูปชั่วคราว 1 ชม. (คนนอกเปิดไม่ได้)
    const c = picUrls[p.path]; if (c && c.t > Date.now()) return c.u;
    const { data, error } = await db.storage.from(PIC_BK).createSignedUrl(p.path, 3600); if (error) throw error;
    picUrls[p.path] = { u: data.signedUrl, t: Date.now() + 3300000 }; return data.signedUrl;
}
const pickPics = () => { if (!busy) { $('picIn').value = ''; $('picIn').click(); } };
function openImg(file) {
    return new Promise((ok, no) => { const i = new Image(), u = URL.createObjectURL(file); i.onload = () => { URL.revokeObjectURL(u); ok(i); }; i.onerror = () => { URL.revokeObjectURL(u); no(new Error('เปิดไฟล์นี้เป็นรูปไม่ได้ (ใช้รูป JPG/PNG หรือ PDF)')); }; i.src = u; });
}
function drawTo(img, max) {
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); return c;
}
async function readPic(file) {   // ย่อรูป + รูปจิ๋ว + ลายนิ้วมือไฟล์ (ไว้จับรูปซ้ำ)
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map(x => x.toString(16).padStart(2, '0')).join('');
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '')) {
        if (file.size > 10485760) throw new Error('ไฟล์ PDF ใหญ่เกิน 10 MB');
        return { hash, blob: file, ext: 'pdf', type: 'application/pdf', thumb: null };
    }
    const img = await openImg(file), blob = await new Promise(r => drawTo(img, 2200).toBlob(r, 'image/jpeg', .82));
    if (!blob) throw new Error('ย่อรูปไม่สำเร็จ');
    return { hash, blob, ext: 'jpg', type: 'image/jpeg', thumb: drawTo(img, 240).toDataURL('image/jpeg', .6) };
}
function hold(t) { const m = $('msg'); clearTimeout(toast.t); m.textContent = t; m.style.display = 'block'; }
// เน็ตค้างกลางทาง: ไม่รอเกินเวลา หน้าจอจะได้ไม่ล็อกค้าง
const within = (p, ms, msg) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Object.assign(new Error(msg || 'เน็ตช้าหรือหลุด รูปยังไม่ขึ้น'), { slow: true })), ms))]);
const dropFile = path => within(db.storage.from(PIC_BK).remove([path]), 10000).catch(() => {});
async function upPics(list0) {
    const files = [...(list0 || [])], f = pf, bill = !f && cur && cur.pb_no ? cur.id : null, got = [], note = [];
    if (!files.length || busy || tab !== 'buy') return;
    lockUi(true);
    for (let i = 0; i < files.length; i++) {
        const name = files[i].name || 'รูปที่ ' + (i + 1);
        hold('⏳ กำลังส่งรูป ' + (i + 1) + '/' + files.length + ' ...');
        try {
            if (f && f.photos.length + got.length >= PIC_MAX) throw new Error('แนบได้ไม่เกิน ' + PIC_MAX + ' รูปต่อบิล');
            const d = await readPic(files[i]), path = boot.today.slice(0, 7).replace('-', '') + '/' + uuid() + '.' + d.ext;
            const { error } = await within(db.storage.from(PIC_BK).upload(path, d.blob, { contentType: d.type, upsert: false }), 90000); if (error) throw error;
            let r; try { r = await call('rpc_cwb_photo_add', { p_path: path, p_hash: d.hash, p_thumb: d.thumb, p_purchase: bill }); }
            catch (e) { await dropFile(path); throw e; }
            if (r.path !== path) await dropFile(path);   // เป็นรูปเดิม → ใช้ของเดิม ไม่เก็บซ้ำ
            if (r.status === 'dup') note.push('• ' + name + ' — ' + (r.same ? 'อยู่ในบิลนี้แล้ว' : 'รูปนี้ลงยอดไปแล้วใน ' + r.pb_no));
            else { thumbs[r.id] = d.thumb || ''; if (r.status === 'pending' && !f) note.push('• ' + name + ' — มีอยู่ในกองรอแล้ว'); got.push({ id: r.id, path: r.path, thumb: d.thumb }); }
        } catch (e) {
            note.push('• ' + name + ' — ส่งไม่สำเร็จ: ' + errText(e));
            if (e.slow || !navigator.onLine) { if (i < files.length - 1) note.push('• อีก ' + (files.length - 1 - i) + ' ใบ ยังไม่ได้ส่ง — เลือกใหม่อีกครั้งเมื่อเน็ตปกติ'); break; }
        }
    }
    lockUi(false); $('msg').style.display = 'none';
    if (f) {
        if (pf === f) { got.forEach(p => { if (!f.photos.some(x => x.id === p.id)) f.photos.push(p); }); if (got.length) { f.pic = f.photos.length - 1; f.z = 1; f.r = 0; f.dirty = true; } await loadPics(list.map(b => b.id)); render(); }
        else await load();
    } else if (bill) { await load(); if (tab === 'buy') openBuy(bill); }
    else { openOnly = false; await load(); if (files.length === 1 && got.length === 1 && !note.length && tab === 'buy' && !sf && !pf) newBuy(null, got); }   // รูปเดียว → เปิดให้ใส่ยอดเลย (ปิดได้ รูปยังรออยู่)
    if (got.length && !note.length) toast(f || bill ? '📷 แนบรูปแล้ว' : '📷 เก็บรูปแล้ว ' + got.length + ' ใบ');
    if (note.length) alert((got.length ? 'ส่งแล้ว ' + got.length + ' รูป\n' : '') + note.join('\n'));
}
function delPic(id) {
    const p = inbox.find(x => x.id === id); if (!p || !confirm('ลบรูปบิลนี้ทิ้งเลยไหม?\nยังไม่ได้ลงยอด · ลบแล้วกู้คืนไม่ได้')) return;
    act(() => call('rpc_cwb_photo_delete', { p_id: id }), 'ลบแล้ว', async r => { await dropFile(r.path); await load(); }, load);
}
const thumbHtml = p => p.thumb && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.thumb) ? '<img src="' + p.thumb + '" alt="รูปบิล">' : '<span class="pdf">📄<small>' + (isPdf(p) ? 'PDF' : 'รูปบิล') + '</small></span>';
function trayHtml() {
    const err = picErr ? '<div class="card" style="border-color:#f59e0b"><b class="warnT">⚠️ โหลดรูปบิลไม่สำเร็จ</b><div class="small muted">' + esc(picErr) + '</div><button class="btn sm" style="margin-top:8px" onclick="load()">ลองใหม่</button></div>' : '';
    if (!inbox.length) return err;
    return err + '<div class="card" style="border-color:#f59e0b"><b class="warnT">📷 รูปบิลรอลงยอด ' + inbox.length + ' ใบ</b><div class="small muted">ยังไม่นับเป็นค่าใช้จ่าย จนกว่าจะใส่ยอด · แตะที่รูปเพื่อลงยอด</div><div class="tray">'
        + inbox.map(p => '<div class="tp"><button class="th" onclick="openPic(' + p.id + ')" aria-label="ลงยอดจากรูปนี้">' + thumbHtml(p) + '<span>✍️ ลงยอด</span></button><div class="small muted">#' + p.id + ' · ' + thDate(new Date(new Date(p.at).getTime() + 252e5).toISOString()) + ' · ' + esc(p.by || '-') + '</div><button class="btn sm danger rm" title="ลบรูปนี้" aria-label="ลบรูปนี้" onclick="delPic(' + p.id + ')">🗑️</button></div>').join('') + '</div></div>';
}
function openPic(id) { const p = inbox.find(x => x.id === id); if (p) newBuy(null, [p]); }
// รูปข้างฟอร์ม: ขยาย/หมุนดูได้ · เอาออกจากบิล = กลับไปกองรอ ไม่ได้ลบ
function picPane(f) {
    if (!f.photos.length) return '';
    const i = f.pic = Math.min(f.pic, f.photos.length - 1), p = f.photos[i], rest = inbox.filter(x => !f.photos.some(y => y.id === x.id)), b = (t, a, l) => '<button class="btn sm" onclick="' + a + '" title="' + l + '" aria-label="' + l + '">' + t + '</button>';
    return '<div class="card pic"><div class="row" style="margin-bottom:8px">' + (f.photos.length > 1 ? '<span class="seg">' + f.photos.map((x, k) => '<button class="' + (k === i ? 'on' : '') + '" onclick="turnPic({pic:' + k + ',z:1,r:0})">รูป ' + (k + 1) + '</button>').join('') + '</span>' : '<b>📷 รูปบิล</b>')
        + '<span class="sp"></span>' + (isPdf(p) ? '' : b('➖', 'turnPic({z:Math.max(1,pf.z-.5)})', 'ย่อ') + b('➕', 'turnPic({z:Math.min(4,pf.z+.5)})', 'ขยาย') + b('↻', 'turnPic({r:(pf.r+90)%360})', 'หมุน')) + b('⛶ เต็มจอ', 'fullPic(pf.photos[pf.pic])', 'เปิดเต็มจอ') + '</div>'
        + '<div class="vw" id="vw"><div class="muted small" style="padding:20px;text-align:center">กำลังเปิดรูป...</div></div>'
        + (p.ro ? '<div class="small warnT" style="margin-top:6px">รูปนี้ติดอยู่กับ ' + esc(p.ro) + ' แล้ว (รูปเดียวมีหลายบิล) ใบนี้ดูได้อย่างเดียว</div>' : '')
        + '<div class="row" style="margin-top:8px"><button class="btn sm" onclick="pickPics()">➕ แนบอีกรูป</button><span class="sp"></span><button class="btn sm danger" onclick="dropPic()">เอารูปนี้ออกจากบิล</button></div>'
        + (rest.length ? '<details class="small" style="margin-top:8px"><summary>บิลนี้มีหลายหน้า? เลือกจากรูปที่รออยู่ (' + rest.length + ')</summary><div class="tray mini">' + rest.map(x => '<button class="th" onclick="joinPic(' + x.id + ')" aria-label="รวมรูปนี้เข้าบิล">' + thumbHtml(x) + '</button>').join('') + '</div></details>' : '') + '</div>';
}
async function drawPic() {
    const f = pf, p = f && f.photos[f.pic], v = $('vw'); if (!p || !v) return;
    let u; try { u = await picUrl(p); } catch (e) { if ($('vw') === v) v.innerHTML = '<div class="muted small" style="padding:20px;text-align:center">❌ เปิดรูปไม่ได้: ' + esc(errText(e)) + '</div>'; return; }
    if ($('vw') !== v) return;
    v.innerHTML = isPdf(p) ? (matchMedia('(min-width:900px)').matches ? '<iframe src="' + esc(u) + '" title="บิล PDF"></iframe>' : '<div style="padding:30px;text-align:center"><a class="btn" target="_blank" rel="noopener" href="' + esc(u) + '">📄 เปิดไฟล์ PDF</a></div>')
        : '<div class="in" id="vwIn"><img src="' + esc(u) + '" alt="รูปบิล"></div>';
    sizePic(); v.scrollLeft = f.sx || 0; v.scrollTop = f.sy || 0;
}
function sizePic() { const e = $('vwIn'); if (!e) return; e.style.width = e.style.height = pf.z * 100 + '%'; e.classList.toggle('rot', pf.r % 180 !== 0); e.firstChild.style.transform = pf.r ? 'rotate(' + pf.r + 'deg)' : ''; }
function turnPic(o) { const was = pf.pic; Object.assign(pf, o); if (pf.pic !== was) { $('vw').scrollTo(0, 0); render(); } else sizePic(); }
function dropPic() { pf.photos.splice(pf.pic, 1); pf.pic = 0; pf.z = 1; pf.r = 0; pf.dirty = true; render(); }
function joinPic(id) { const p = inbox.find(x => x.id === id); if (!p) return; if (pf.photos.length >= PIC_MAX) { alert('แนบได้ไม่เกิน ' + PIC_MAX + ' รูปต่อบิล'); return; } pf.photos.push(p); pf.pic = pf.photos.length - 1; pf.z = 1; pf.r = 0; pf.dirty = true; render(); }
function fullPic(p) {   // เปิดแท็บใหม่ (เปิดหน้าต่างก่อนรอลิงก์ ไม่งั้นมือถือบล็อก)
    const w = window.open('', '_blank'); picUrl(p).then(u => { if (w) { w.opener = null; w.location.href = u; } else location.href = u; }).catch(e => { if (w) w.close(); alert('❌ เปิดรูปไม่ได้: ' + errText(e)); });
}
function popPics(b) {   // รูปในหน้ารายละเอียดบิล
    const a = picsOf(b.id), on = b.status === 'active';
    return '<div class="sec"><h3>📷 รูปบิล</h3>' + (a.length ? '<div class="tray" id="popPics">' + a.map((p, i) => '<button class="th" onclick="fullPic(picsOf(' + b.id + ')[' + i + '])" aria-label="เปิดรูปที่ ' + (i + 1) + '" data-i="' + i + '"><span class="pdf">' + (isPdf(p) ? '📄<small>PDF</small>' : '<small>กำลังเปิด...</small>') + '</span></button>').join('') + '</div>' : '<div class="small muted">ยังไม่มีรูป</div>')
        + '<div class="row" style="margin-top:8px">' + (on && a.length < PIC_MAX ? '<button class="btn sm" onclick="pickPics()">📷 แนบรูปบิล</button>' : '') + (!on && a.length ? '<button class="btn sm" onclick="rePic()">✍️ ลงบิลใหม่จากรูปนี้</button>' : '') + '</div></div>';
}
function drawPop(id) { picsOf(id).forEach((p, i) => { if (!isPdf(p)) picUrl(p).then(u => { const e = document.querySelector('#popPics [data-i="' + i + '"]'); if (e && cur && cur.id === id) e.innerHTML = '<img src="' + esc(u) + '" alt="รูปบิล">'; }).catch(() => {}); }); }
function rePic() { const a = picsOf(cur.id).slice(); closeOv(); newBuy(null, a); }
const picFiles = d => [...((d && d.files) || [])].filter(x => /^image\/|^application\/pdf$/.test(x.type));
document.addEventListener('paste', e => { if (!e.clipboardData || e.clipboardData.getData('text/plain')) return; const a = picFiles(e.clipboardData);   // มีข้อความมาด้วย (เช่น คัดลอกจาก Excel) = วางข้อความตามปกติ
    if (a.length && boot && tab === 'buy') { e.preventDefault(); upPics(a); } });
document.addEventListener('dragover', e => { if (tab === 'buy' && e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
document.addEventListener('drop', e => { if (tab !== 'buy' || !e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); const x = [...e.dataTransfer.files].find(f => /\.xlsx?$/i.test(f.name)), a = picFiles(e.dataTransfer); if (x) impFile(x); else if (a.length) upPics(a); else alert('ใช้ได้เฉพาะไฟล์รูป PDF หรือไฟล์บิล Excel'); });

// ---------- 📥 นำเข้าไฟล์บิลซื้อ (เจ้าของสั่ง 16/12/2569) ----------
// ไฟล์ Excel ที่อ่านจากรูปในกองไว้แล้ว → เติมฟอร์มบิลซื้อให้ทีละใบ คนเทียบกับรูปแล้วกดบันทึกเอง (ระบบไม่บันทึกให้เองสักใบ)
// กันลงซ้ำ: รหัสประจำใบคิดจาก รหัสไฟล์ + ใบที่ + รูปที่ อัปไฟล์เดิมกี่ครั้งก็ได้รหัสเดิม · เลขที่บิลหรือรูปที่ลงไปแล้ว ฐานข้อมูลไม่รับซ้ำอีกชั้น
const XLSX_LIB = ['https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', 'sha512-r22gChDnGvBylk90+2e/ycr3RVrDi8DIOkIGNhJlKfuyQM4tIRAI062MaV8sfjQKYVGjOBaZBOA87z+IhZE9DA=='];
// หัวคอลัมน์ในไฟล์ (ต้องตรงกับเครื่องมือทำไฟล์) · ค่าประจำใบใส่แถวแรกของใบแถวเดียวก็พอ
const IMP_BILL = { pic: 'รูปที่', cat: 'หมวด', date: 'วันที่ในบิล', shop: 'ร้านที่ซื้อ', inv: 'เลขที่บิล', mode: 'ราคาในบิล', disc: 'ส่วนลด', vat: 'VAT', total: 'ยอดรวมทั้งบิล', paid: 'จ่ายแล้ว', method: 'วิธีจ่าย', wht: 'หัก ณ ที่จ่าย', due: 'ครบกำหนดจ่าย',
    full: 'ใบกำกับเต็มรูป', tno: 'เลขที่ใบกำกับ', tdate: 'วันที่ใบกำกับ', tax: 'เลขผู้เสียภาษีร้าน', branch: 'สาขาร้าน', phone: 'โทรร้าน', addr: 'ที่อยู่ร้าน', note: 'หมายเหตุ', chk: 'ต้องตรวจ' };
const IMP_ROW = { name: 'รายการ', qty: 'จำนวน', unit: 'หน่วย', price: 'ราคาต่อหน่วย', amt: 'จำนวนเงิน' };
let imp = null;   // ไฟล์ที่เปิดอยู่ { name, batch, bills, at: รูปไหนติดบิลไหน, i: ใบที่กำลังดู }
const nk = s => String(s == null ? '' : s).normalize('NFKC').toLowerCase().replace(/[\s().,/-]/g, '');   // เทียบชื่อ ไม่สนวรรค จุด ขีด และ ำ ที่พิมพ์คนละแบบ
const sha = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join('');
async function impKey(batch, b, after) {
    const h = await sha(new TextEncoder().encode(['cwb-imp', batch, b.no, [...b.ids].sort((x, y) => x - y).join('+'), after || ''].join('|')));
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-5' + h.slice(13, 16) + '-a' + h.slice(17, 20) + '-' + h.slice(20, 32);
}
const impLib = () => window.XLSX ? Promise.resolve() : new Promise((ok, no) => {
    const s = document.createElement('script'), bad = () => { s.remove(); no(new Error('โหลดตัวอ่าน Excel ไม่สำเร็จ เช็คเน็ตแล้วลองใหม่')); };
    s.src = XLSX_LIB[0]; s.integrity = XLSX_LIB[1]; s.crossOrigin = 'anonymous'; s.onerror = bad; s.onload = () => window.XLSX ? ok() : bad(); document.head.appendChild(s);
});
const impNum = (v, d) => typeof v === 'number' ? String(+v.toFixed(d)) : String(v == null ? '' : v).replace(/[,\s฿]/g, '');
function impDate(v) {   // 30/9/2569 · 30 ก.ย. 69 · 2026-09-30 · ช่องวันที่ของ Excel → ปปปป-ดด-วว · ว่าง = '' · อ่านไม่ออก = null
    const s = String(v == null ? '' : v).trim(); let y, m, d, a; if (!s) return '';
    if (typeof v === 'number') { const o = XLSX.SSF.parse_date_code(v); if (!o) return null; y = o.y; m = o.m; d = o.d; }
    else if ((a = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) { y = +a[1]; m = +a[2]; d = +a[3]; }
    else if ((a = /^(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4}|\d{2})$/.exec(s))) { d = +a[1]; m = +a[2]; y = +a[3]; }
    else if ((a = /^(\d{1,2})\s*([ก-๙.]+)\s*(\d{4}|\d{2})$/.exec(s))) { const t = a[2].replace(/\./g, ''); d = +a[1]; m = TH_M.findIndex((x, i) => x === t || TH_MS[i].replace(/\./g, '') === t) + 1; y = +a[3]; }
    else return null;
    if (y < 100) y += y >= 60 ? 2500 : 2000; if (y > 2400) y -= 543;
    const r = y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'), t = new Date(r + 'T00:00:00Z');
    return !isNaN(t) && t.toISOString().slice(0, 10) === r ? r : null;
}
function impRead(wb) {   // ตารางใน Excel → บิลทีละใบ
    const key = s => String(s == null ? '' : s).replace(/\s+/g, ''), rows = n => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '', blankrows: true });
    let g = null, batch = '';
    wb.SheetNames.forEach(n => {
        const a = rows(n), i = a.slice(0, 20).findIndex(r => r.some(c => key(c) === 'ใบที่') && r.some(c => key(c) === 'รายการ')), id = a.find(r => key(r[0]) === 'รหัสไฟล์' && key(r[1]));
        if (i >= 0 && !g) g = a.slice(i); if (id && !batch) batch = key(id[1]);
    });
    if (!g) throw new Error('ไฟล์นี้ไม่ใช่ไฟล์บิลซื้อที่ทำไว้ให้ (ไม่พบหัวตาราง "ใบที่" กับ "รายการ")');
    const all = { no: 'ใบที่', ...IMP_BILL, ...IMP_ROW }, col = {}, bills = []; let b = null;
    Object.keys(all).forEach(k => { const i = g[0].findIndex(c => key(c) === key(all[k])); if (i >= 0) col[k] = i; });
    const miss = ['date', 'shop', 'mode', 'qty', 'price', 'total', 'paid'].filter(k => !(k in col)).map(k => all[k]); if (miss.length) throw new Error('ไฟล์ขาดคอลัมน์: ' + miss.join(' · '));
    g.slice(1).forEach(r => {
        const t = k => k in col ? String(r[col[k]] == null ? '' : r[col[k]]).trim() : ''; if (!Object.keys(col).some(k => t(k))) return;   // แถวว่าง
        const no = t('no') || (b ? b.no : ''); if (!no) throw new Error('แถวแรกของตารางไม่มีเลข "ใบที่"');                              // แถวที่แทรกเองไม่ใส่เลข = ต่อจากใบบน
        b = bills.find(x => x.no === no); if (!b) bills.push(b = { no, v: {}, rows: [], warn: [] });
        Object.keys(IMP_BILL).forEach(k => { if (!t(k)) return; if (!(k in b.v)) b.v[k] = r[col[k]]; else if (String(b.v[k]).trim() !== t(k)) b.warn.push('ช่อง "' + IMP_BILL[k] + '" ของใบนี้ในไฟล์มีหลายค่า ใช้ค่าแรกไว้ให้'); });
        if (t('name') || t('price') || t('amt')) b.rows.push({ name: t('name'), qty: impNum(r[col.qty], 3) || '1', unit: t('unit'), price: impNum(r[col.price], 4), amt: t('amt') });
    });
    if (!bills.length) throw new Error('ไฟล์นี้ยังไม่มีบิลสักใบ'); if (bills.length > 200) throw new Error('ไฟล์มี ' + bills.length + ' ใบ เกิน 200 ใบ แบ่งเป็นหลายไฟล์');
    return { batch, bills, at: {}, i: -1 };
}
function impForm(b) {   // บิล 1 ใบในไฟล์ → ค่าในฟอร์มบิลซื้อ · อะไรอ่านไม่ได้ปล่อยว่างแล้วบอก ไม่เดาให้
    const v = b.v, t = k => String(v[k] == null ? '' : v[k]).trim(), warn = m => b.warn.push(m);
    const money = k => { const x = sc(t(k), 2); if (x === undefined) { warn('ช่อง "' + IMP_BILL[k] + '" ในไฟล์ไม่ใช่ตัวเลข (' + t(k) + ')'); return null; } return x; };
    let tax = t('tax').replace(/\D/g, ''); if (tax.length === 12) tax = '0' + tax;   // Excel ตัดเลข 0 ตัวหน้าทิ้ง
    b.ids = [...new Set((t('pic').match(/\d+/g) || []).map(Number))]; b.shop = { name: t('shop').slice(0, 200), tax_id: tax, branch: t('branch'), phone: t('phone'), address: t('addr') };
    b.full = /^(ใช่|มี|yes)/i.test(t('full')) || !!t('tno'); b.chk = t('chk').split(/\n|•/).map(x => x.trim()).filter(x => x && !/^ในบิลไม่บอกว่าจ่ายเงินแล้วหรือยัง/.test(x)); b.want = money('total');
    const f = b.f = { key: '', id: null, imp: b, cat: '', date: '', party: null, pname: b.shop.name, inv: t('inv').slice(0, 60), mode: '', vatIn: '', claim: false, vm: '', vmPick: false, sep: !!(t('tno') || t('tdate')), taxNo: t('tno').slice(0, 60), taxDate: '', ok: [], tip: '', lines: b.rows.map(l => ({ name: l.name, qty: l.qty, unit: l.unit, price: l.price })), discount: '', pay: '', amt: '', wht: '', method: PAYM[0], due: '', note: t('note').slice(0, 500), dirty: false, photos: [], pic: 0, z: 1, r: 0 };
    if (!f.lines.length) f.lines.push(newLine());
    CATS.forEach(c => c[2].forEach(x => { if (nk(x) === nk(t('cat'))) f.cat = c[0] + '|' + x; })); if (!f.cat) warn(t('cat') ? 'ไม่มีหมวด "' + t('cat') + '" ในระบบ เลือกเอง' : 'ไฟล์ไม่มีหมวด เลือกเอง');
    const m = nk(t('mode')), d = impDate(v.date), du = impDate(v.due), vat = money('vat'), disc = money('disc'), wht = money('wht');
    f.mode = /^ยังไม่รวม/.test(m) ? 'excl' : /^รวม/.test(m) ? 'incl' : /^ไม่มี/.test(m) ? 'none' : ''; if (!f.mode) warn('ไฟล์ไม่ได้บอกว่าราคารวม VAT แล้วหรือยัง เลือกเอง');
    if (d && d >= '2025-01-01' && d <= boot.today) f.date = d; else warn(t('date') ? 'วันที่ในไฟล์ใช้ไม่ได้ (' + (d ? thDate(d) : t('date')) + ') ดูจากรูปแล้วใส่เอง' : 'ไฟล์ไม่มีวันที่ ดูจากรูปแล้วใส่เอง');
    const td = impDate(v.tdate); if (td && td >= '2025-01-01' && td <= boot.today) f.taxDate = td; else if (f.sep) warn(t('tdate') ? 'วันที่ใบกำกับในไฟล์ใช้ไม่ได้ (' + (td ? thDate(td) : t('tdate')) + ') ดูจากรูปแล้วใส่เอง' : 'ไฟล์ไม่มีวันที่ใบกำกับ ดูจากรูปแล้วใส่เอง'); if (f.sep && !f.taxNo) warn('ไฟล์ไม่มีเลขที่ใบกำกับ ดูจากรูปแล้วใส่เอง');
    if (f.sep && f.taxDate && f.taxDate === f.date && nk(f.taxNo) === nk(f.inv)) f.sep = false;   // ใส่เลขกับวันที่เดียวกันมา = ใบเดียวกัน
    if (du) f.due = du; else if (t('due')) warn('วันครบกำหนดในไฟล์อ่านไม่ออก (' + t('due') + ')'); if (!b.shop.name) warn('ไฟล์ไม่มีชื่อร้านที่ซื้อ'); if (disc) f.discount = String(st(disc));
    let c = calc(f);
    if (vat != null && f.mode === 'none' && vat) warn('ไฟล์มียอด VAT แต่บอกว่าบิลไม่มี VAT');
    if (vat != null && f.mode !== 'none' && vat !== c.vat) { const x = vat > c.vat ? vat - c.vat : c.vat - vat; if (f.mode && x > 100n) warn('VAT ในไฟล์ ' + m2(st(vat)) + ' ต่างจากที่คิดได้ ' + m2(st(c.vat)) + ' เกิน 1 บาท เช็คว่าราคารวม VAT แล้วหรือยัง'); f.vatIn = String(st(vat)); c = calc(f); }
    b.rows.forEach((l, i) => { const a = sc(l.amt, 2), x = f.lines[i]._a; if (a != null && x != null && a !== x) warn('รายการที่ ' + (i + 1) + ' จำนวน × ราคา ได้ ' + m2(st(x)) + ' แต่ในไฟล์เขียน ' + m2(st(a))); });
    if (b.rows.length > 60) warn('มี ' + b.rows.length + ' รายการ ระบบรับได้ไม่เกิน 60 รายการต่อใบ'); if (b.want == null) warn('ไฟล์ไม่มียอดรวมทั้งบิลไว้เทียบ');
    const pt = t('paid'), p = /^(ครบ|จ่ายครบ)/.test(pt) ? b.want == null ? c.total : b.want : /^ยัง/.test(pt) ? 0n : money('paid');
    if (p != null && p > 0n && (p === b.want || p === c.total)) f.pay = 'full'; else if (p === 0n) f.pay = 'none'; else if (p != null && p < c.total) { f.pay = 'part'; f.amt = String(st(p)); }
    else warn(pt ? 'ยอดจ่ายแล้วในไฟล์ (' + pt + ') มากกว่ายอดบิลหรืออ่านไม่ออก เลือกเอง' : 'ไฟล์ไม่ได้บอกว่าจ่ายเงินแล้วหรือยัง เลือกเอง');
    const mt = PAYM.find(x => nk(x) === nk(t('method'))); if (mt) f.method = mt; else if (f.pay === 'full' || f.pay === 'part') warn('ไฟล์ไม่ได้บอกว่าจ่ายทางไหน ตั้งไว้เป็น' + PAYM[0] + ' แก้ได้');
    if (wht && (f.pay === 'full' || f.pay === 'part')) f.wht = String(st(wht));
}
const SHOPX = new RegExp('ห้างหุ้นส่วน|บริษัท|บจก|หจก|จำกัด|มหาชน|ร้าน'.normalize('NFKC'), 'g'), shopKey = s => nk(s).replace(SHOPX, '');
function sameShop(a, b) {   // ร้านเดียวกันไหม แบบเดียวกับ _cwb_same_shop ในฐานข้อมูล: มีเลขผู้เสียภาษีทั้งคู่ = เทียบเลข · ไม่มี = ชื่อหนึ่งอยู่ในอีกชื่อหนึ่ง
    const p = String((a || {}).tax_id || ''), q = String((b || {}).tax_id || ''), x = shopKey((a || {}).name), y = shopKey((b || {}).name);
    return p && q ? p === q : x.length > 1 && y.length > 1 && (x.includes(y) || y.includes(x));
}
async function impCheck(d) {   // เทียบกับบิลที่ลงไว้แล้วและรูปในกอง: ใบไหนลงไปแล้ว ใบไหนเคยยกเลิก
    const ds = d.bills.map(b => b.f.date).filter(Boolean).sort(), from = ds.length ? addM(ds[0], -6) : '', cnt = {};
    const rows = await call('rpc_cwb_purchases', { p_from: from > '2025-01-01' ? from : '2025-01-01', p_to: boot.today, p_q: null, p_open: false });
    await loadPics(rows.map(r => r.id)); if (picErr) throw new Error('โหลดรูปบิลไม่สำเร็จ: ' + picErr);
    rows.forEach(r => picsOf(r.id).forEach(p => { d.at[p.id] = { id: r.id, pb_no: r.pb_no, status: r.status, path: p.path }; }));
    d.bills.forEach(b => b.ids.forEach(i => { cnt[i] = (cnt[i] || 0) + 1; }));   // รูปเดียวมีหลายบิล = ใช้รูปบอกว่าลงแล้วไม่ได้
    for (const b of d.bills) {
        const lo = s => String(s || '').trim().toLowerCase(), inv = lo(b.f.inv), tn = lo(b.f.taxNo), shop = nk(b.shop.name), who = r => nk((r.supplier || {}).name) === shop, near = r => who(r) || sameShop(r.supplier, b.shop);
        const eq = r => b.want != null && sc(String(r.total), 2) === b.want, byTax = r => !!r.tax_no && eq(r) && near(r) && (lo(r.tax_no) === inv || (!!tn && lo(r.tax_no) === tn && (!inv || !r.inv_no)));   // ใบกำกับที่เติมลงบิลเดิมไปแล้ว
        const hit = rows.filter(r => b.ids.some(i => cnt[i] === 1 && d.at[i] && d.at[i].id === r.id) || (inv && lo(r.inv_no) === inv && (who(r) || (eq(r) && near(r)))) || byTax(r)), on = hit.find(r => r.status === 'active');
        if (on) b.done = { id: on.id, pb_no: on.pb_no }; else b.off = hit.sort((x, y) => y.id - x.id)[0] || null;
        const tw = on ? [] : rows.filter(r => r.status === 'active' && eq(r) && near(r)), t1 = tw.find(r => ymd(r.buy_date) === b.f.date), t2 = b.full && tw.find(r => !r.vat_claim);
        if (t2) b.warn.push('ร้านนี้มีบิลยอดเท่ากันลงไว้แล้ว ยังไม่มีใบกำกับ (' + t2.pb_no + ' วันที่ ' + thDate(t2.buy_date) + ') ถ้าใบนี้เป็นใบกำกับของบิลนั้น ติ๊ก "มีใบกำกับภาษีเต็มรูป" แล้วกดบันทึก ระบบจะให้รวมเป็นรายการเดียว');
        else if (t1) b.warn.push('มีบิลร้านนี้ วันเดียวกัน ยอดเท่ากันอยู่แล้ว (' + t1.pb_no + ') เช็คก่อนว่าไม่ใช่ใบเดียวกัน');
        b.f.key = await impKey(d.batch, b, b.off && b.off.id);
    }
}
const pickImp = () => { if (!busy) { $('impIn').value = ''; $('impIn').click(); } };
async function impFile(file) {
    if (!file || busy || tab !== 'buy') return;
    if (sf || pf) { alert('ปิดบิลที่กำลังคีย์อยู่ก่อน แล้วค่อยนำเข้าไฟล์'); return; }
    if (imp && imp.bills.some(b => !b.done && b.f.dirty) && !confirm('ไฟล์ที่เปิดอยู่มีใบที่แก้ไว้แต่ยังไม่ได้บันทึก\nเปิดไฟล์ใหม่แทนเลยไหม?')) return;
    let d = null; closeOv(); lockUi(true); hold('⏳ กำลังอ่านไฟล์...');
    try {
        if (file.size > 5242880) throw new Error('ไฟล์ใหญ่เกิน 5 MB ไม่น่าใช่ไฟล์บิลซื้อ');
        const buf = await file.arrayBuffer(); let wb; await within(impLib(), 45000, 'โหลดตัวอ่าน Excel ไม่สำเร็จ เช็คเน็ตแล้วลองใหม่');
        try { wb = XLSX.read(buf, { type: 'array' }); } catch (e) { throw new Error('เปิดไฟล์นี้ไม่ได้ ใช้ไฟล์ Excel (.xlsx) ที่ทำไว้ให้'); }
        d = impRead(wb); d.name = file.name || 'ไฟล์บิลซื้อ'; d.batch = d.batch || await sha(buf); d.bills.forEach(impForm); await impCheck(d);
    } catch (e) { d = null; alert('❌ ' + errText(e)); }
    lockUi(false); $('msg').style.display = 'none'; if (!d) return;
    imp = d; await load(); if ($('impBox')) $('impBox').scrollIntoView({ block: 'nearest' });
}
const impPic = i => { const p = inbox.find(x => x.id === i), a = imp.at[i]; return p || (a ? { id: i, path: a.path, thumb: thumbs[i], ro: a.status === 'active' ? a.pb_no : '' } : null); };   // ro = ติดบิลอื่นอยู่ ดูได้อย่างเดียว
const impGone = b => b.ids.filter(i => !impPic(i));
const impOff = (b, c) => b.want != null && c.total !== b.want ? 'ยอดรวมที่คิดได้ ' + m2(st(c.total)) + ' ไม่เท่ากับในไฟล์ ' + m2(st(b.want)) : '';
function impFlags(b, form) {   // เรื่องที่คนต้องดูก่อนบันทึก
    const a = [...b.chk, ...b.warn], c = calc(b.f), g = impGone(b), off = impOff(b, c);
    if (g.length) a.push('รูปที่ ' + g.join(', ') + ' ไม่อยู่ในกองแล้ว (ถูกลบ หรือลงยอดไปแล้ว) เช็คก่อนว่าลงไปหรือยัง'); if (b.off) a.push('เคยลงแล้วถูกยกเลิกไป (' + b.off.pb_no + ')');
    if (b.full && !b.f.claim) a.push('เป็นใบกำกับภาษีเต็มรูป ถ้าออกชื่อร้านชินวัฒน์ ให้ติ๊กช่อง "มีใบกำกับภาษีเต็มรูป" เอง'); if (!form && (c.bad || off)) a.push(c.bad || off);
    return a;
}
const impUl = a => a.length ? '<ul>' + a.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '';
function impHtml() {
    if (!imp) return '';
    const n = imp.bills.length, left = imp.bills.filter(b => !b.done).length;
    return '<div class="card" id="impBox" style="border-color:var(--ac)"><div class="row"><b>📥 ' + esc(imp.name) + '</b><span class="pill ' + (left ? 'warn' : 'ok') + '">' + (left ? 'เหลือ ' + left + ' จาก ' + n + ' ใบ' : 'ลงครบ ' + n + ' ใบแล้ว') + '</span><span class="sp"></span>' + (left ? '<button class="btn main" onclick="impNext(-1)">✍️ ตรวจแล้วลงทีละใบ</button>' : '') + '<button class="btn" onclick="impClose()">ปิดไฟล์นี้</button></div>'
        + '<div class="small muted" style="margin:6px 0 8px">' + (left ? 'ยังไม่ได้บันทึกให้ · เปิดเทียบกับรูปแล้วกด 💾 ทีละใบ · นำเข้าไฟล์เดิมซ้ำได้ ไม่เกิดบิลซ้ำ' : 'ปิดไฟล์นี้ได้เลย') + '</div><table class="t cards"><thead><tr><th>ใบที่</th><th>วันที่ / เลขที่</th><th>ผู้ขาย</th><th>รายการ</th><th class="n">ยอดรวม</th><th>สถานะ</th></tr></thead><tbody>'
        + imp.bills.map((b, i) => {
            const f = b.f, l = f.lines, a = b.done ? [] : impFlags(b), p = b.ids.map(impPic).find(Boolean);
            return '<tr class="pick" onclick="impOpen(' + i + ')"><td><div class="row" style="flex-wrap:nowrap"><b><span class="mo">ใบที่ </span>' + esc(b.no) + '</b>' + (p ? '<span class="th im">' + thumbHtml(p) + '</span>' : '') + '</div></td><td>' + thDate(f.date) + '<div class="small muted">' + esc(f.inv) + '</div></td><td>' + esc(f.party ? (partyOf('supplier', f.party) || {}).name : f.pname || '-') + '</td><td>' + esc(l[0].name) + (l.length > 1 ? ' <span class="muted">+' + (l.length - 1) + '</span>' : '') + '</td><td class="n" data-l="ยอด">' + m2(st(calc(f).total)) + '</td>'
                + '<td>' + (b.done ? '<span class="pill ok">✅ ลงแล้ว ' + esc(b.done.pb_no) + '</span>' : a.length ? '<span class="pill warn">⚠️ ต้องตรวจ</span><div class="small">' + impUl(a) + '</div>' : '<span class="pill acc">พร้อมลง</span>') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
}
function impShop(b) {   // จับคู่ผู้ขายที่มีอยู่: เลขผู้เสียภาษีก่อน แล้วค่อยชื่อ · ตรงมากกว่า 1 ราย = ให้คนเลือก
    const s = b.shop, a = boot.suppliers || [], x = a.filter(p => s.tax_id && p.tax_id === s.tax_id), y = a.filter(p => s.name && nk(p.name) === nk(s.name));
    return x.length === 1 ? x[0].id : y.length === 1 ? y[0].id : null;
}
function impOpen(i) {
    const b = imp.bills[i]; if (b.done) { jumpBuy(b.done.pb_no); return; }
    const f = b.f; imp.i = i; if (!f.part) f.part = PT(); f.photos = (b.seen ? f.photos.map(p => p.id) : b.ids).map(impPic).filter(Boolean); b.seen = true;   // แก้ค้างไว้แล้วกลับมาเปิดใหม่ ค่าที่แก้ยังอยู่
    if (!f.party && f.pname === b.shop.name) { const id = impShop(b); if (id) { f.party = id; f.pname = ''; } }
    if ($('vw')) $('vw').removeAttribute('id'); Object.assign(f, { pic: 0, z: 1, r: 0, sx: 0, sy: 0 }); pf = f; tab = 'buy'; render(); window.scrollTo(0, 0);
}
const impLeft = b => imp.bills.filter((x, k) => k > imp.bills.indexOf(b) && !x.done).length;
function impNext(i) { const j = imp.bills.findIndex((b, k) => k > i && !b.done); if (j < 0) { pf = null; load(); } else impOpen(j); }
function impClose() {
    const left = imp.bills.filter(b => !b.done); if (left.some(b => b.f.dirty) && !confirm('มีใบที่แก้ไว้แต่ยังไม่ได้บันทึก\nปิดไฟล์เลยไหม?')) return;
    imp = null; render(); if (left.length) toast('นำเข้าไฟล์เดิมใหม่ได้ทุกเมื่อ ใบที่ลงแล้วไม่ซ้ำ');
}
function impHead(f) {
    const b = f.imp; if (!b) return ''; const a = f.id ? b.chk : impFlags(b, true);   // รวมกับบิลเดิมแล้ว = เหลือเฉพาะเรื่องที่อ่านจากรูปแล้วไม่แน่ใจ
    return '<div class="will' + (a.length ? ' warn' : '') + '"><b>📥 ใบที่ ' + esc(b.no) + ' (' + (imp.bills.indexOf(b) + 1) + '/' + imp.bills.length + ' ในไฟล์)</b> เติมให้จากไฟล์แล้ว · เทียบกับ' + (f.photos.length ? 'รูป' : 'บิล') + 'ก่อนกดบันทึก' + impUl(a) + '</div>';
}
function impAsk(f, c) {   // ถามรวมครั้งเดียวก่อนบันทึก
    const b = f.imp, g = impGone(b), a = [impOff(b, c), b.full && !f.claim ? 'เป็นใบกำกับเต็มรูป แต่ยังไม่ได้ติ๊กใช้หักภาษีขาย' : '', g.length ? 'รูปที่ ' + g.join(', ') + ' ไม่อยู่ในกองแล้ว อาจลงยอดไปแล้ว' : ''].filter(Boolean);
    return !a.length || confirm('ก่อนบันทึก ดูตรงนี้อีกที\n• ' + a.join('\n• ') + '\n\nบันทึกเลยไหม?');
}
async function impAgain(f, c, r, next) {   // ฐานข้อมูลบอกว่าใบนี้เคยลงแล้ว → ให้คนตัดสิน · คืน true = เป็นใบเดิม ถือว่าลงแล้ว
    const b = f.imp, o = (await call('rpc_cwb_purchases', { p_from: '2025-01-01', p_to: boot.today, p_q: r.pb_no, p_open: false })).find(x => x.id === r.id), on = !!o && o.status === 'active';
    if (on && sc(String(o.total), 2) === c.total) { alert('ใบนี้ลงไปแล้วใน ' + r.pb_no + ' — ไม่ได้ลงซ้ำ'); return true; }
    if (!confirm(on ? 'ใบที่ ' + b.no + ' ของไฟล์นี้เคยลงไปแล้วใน ' + r.pb_no + ' ยอด ' + m2(o.total) + '\nแต่ใบที่เปิดอยู่ยอด ' + m2(st(c.total)) + '\n\nตกลง = คนละใบกัน ลงเพิ่ม\nยกเลิก = ใบเดียวกัน ไม่ลงซ้ำ' : 'ใบนี้เคยลงแล้วถูกยกเลิกไป (' + r.pb_no + ')\nลงใหม่เลยไหม?')) return on;
    f.key = await impKey(imp.batch, b, r.id); saveBuy(next, true); return false;
}

// ---------- บิลซื้อ / ค่าใช้จ่าย ----------
function buyList() {
    const L = list.filter(inPart), a = L.filter(b => b.status === 'active'), owe = a.reduce((s, b) => s + num(b.out), 0), by = k => a.filter(b => b.kind === k).reduce((s, b) => s + num(b.total), 0);
    let h = listBar(['pickPics()', '📷 ลงจากรูปบิล'], 'ค้นหา ผู้ขาย เลขใบกำกับ สินค้า หมวด', '<button class="btn big" onclick="newBuy()">➕ พิมพ์เอง</button><button class="btn big" onclick="pickImp()">📥 นำเข้าไฟล์</button>') + impHtml() + trayHtml();
    h += '<div class="tiles">' + tile('วัสดุ', bt(by('material'))) + tile('ค่าใช้จ่าย', bt(by('expense'))) + tile('ทรัพย์สิน', bt(by('asset'))) + tile('ค้างจ่าย', bt(owe), '', owe > 0 ? 'warnT' : '') + '</div>';
    if (!L.length) return h + (otherPart(L) || '<div class="card empty">' + (openOnly ? 'ไม่มีบิลค้างจ่าย 🎉' : 'ยังไม่มีบิลซื้อ' + (PT() ? 'ของ ' + PARTN[PT()] : '') + ' ในเดือนนี้ — กด 📷 ลงจากรูปบิล เลือกได้ทีละหลายรูป' + (matchMedia('(min-width:900px)').matches ? '<br>หรือลากรูปมาวางที่หน้านี้ / คัดลอกรูปแล้วกด Ctrl+V' : '')) + '</div>');
    return h + '<div class="card"><table class="t cards"><thead><tr><th>วันที่ / เลขที่</th><th>ผู้ขาย</th><th>หมวด</th><th>รายการ</th><th class="n">ยอดรวม</th><th class="n">ค้างจ่าย</th><th></th></tr></thead><tbody>'
        + L.map(b => '<tr class="pick' + (b.status === 'void' ? ' off' : '') + '" onclick="openBuy(' + b.id + ')"><td>' + thDate(b.buy_date) + '<div class="small muted">' + esc(b.pb_no) + (b.inv_no ? ' · ' + esc(b.inv_no) : '') + partPill(b) + '</div></td><td>' + esc(b.supplier.name || '-') + '</td><td><span class="pill">' + esc(b.category) + '</span>' + (picsOf(b.id).length ? ' <span title="มีรูปบิล">📷' + (picsOf(b.id).length > 1 ? picsOf(b.id).length : '') + '</span>' : '') + '</td><td>' + esc(b.lines[0].name) + (b.lines.length > 1 ? ' <span class="muted">+' + (b.lines.length - 1) + '</span>' : '') + '</td>'
            + '<td class="n" data-l="ยอด">' + m2(b.total) + '</td><td class="n" data-l="ค้างจ่าย">' + (num(b.out) > 0.004 ? '<b class="warnT">' + m2(b.out) + '</b>' : '-') + '</td><td>' + (b.vat_claim ? '<span class="pill acc">ภาษีซื้อ ' + thMonth(b.vat_month, true) + '</span>' + (b.tax_no ? '<div class="small muted">ใบกำกับ ' + esc(b.tax_no) + '</div>' : '') : b.status === 'active' && num(b.vat) ? '<span class="small muted">ยังไม่มีใบกำกับ</span>' : '') + '</td></tr>').join('') + '</tbody></table></div>';
}
const buyOf = e => {   // บิลที่ลงไว้แล้ว → ค่าในฟอร์ม
    const p = partyOf('supplier', e.supplier_id);
    return { id: e.id, part: e.part || '', cat: e.kind + '|' + e.category, date: ymd(e.buy_date), party: p ? e.supplier_id : null, pname: p ? '' : e.supplier.name || '', inv: e.inv_no || '', mode: e.vat_mode, vatIn: e.vat_mode === 'none' ? '' : String(num(e.vat)), claim: e.vat_claim, vm: ymd(e.vat_month).slice(0, 7), vmPick: e.vat_claim,
        sep: !!e.tax_no, taxNo: e.tax_no || '', taxDate: ymd(e.tax_date), lines: e.lines.map(l => ({ name: l.name, qty: String(num(l.qty)), unit: l.unit || '', price: String(num(l.price)) })), discount: num(e.discount) ? String(num(e.discount)) : '', due: ymd(e.due_date), note: e.note || '' };
};
const catOf = p => p === 'goods' ? 'material|วัสดุอื่น ๆ' : p === 'shared' ? '' : 'material|กระจก';   // หมวดตั้งต้นของแต่ละส่วน
function newBuy(e, pics) {
    pf = { key: uuid(), id: null, part: PT(), cat: catOf(PT()), date: boot.today, party: null, pname: '', inv: '', mode: 'incl', vatIn: '', claim: false, vm: '', vmPick: false, sep: false, taxNo: '', taxDate: '', ok: [], tip: '', lines: [newLine()], discount: '', pay: 'full', amt: '', wht: '', method: 'โอน', due: '', note: '', dirty: false, photos: (e ? picsOf(e.id) : pics || []).slice(), pic: 0, z: 1, r: 0 };
    if (pics) { pf.lines[0].name = PIC_LINE; pf.date = ''; }   // ใส่แค่ยอดรวมก็บันทึกได้ · วันที่ต้องดูจากบิล (กันลงผิดเดือน)
    if (e) { Object.assign(pf, buyOf(e)); closeOv(); }
    tab = 'buy'; render(); window.scrollTo(0, 0);
}
function buyForm() {
    const f = pf, known = CATS.some(c => c[2].some(x => c[0] + '|' + x === f.cat));
    const left = f.id || f.imp || !f.photos.length ? 0 : inbox.filter(x => !f.photos.some(y => y.id === x.id)).length, nx = f.imp ? impLeft(f.imp) : 0;
    return '<div class="bf' + (f.photos.length ? ' has' : '') + '">' + picPane(f) + '<div class="card"><div class="row"><h2 style="margin:0">' + (f.id ? '✏️ แก้บิลซื้อ' : '➕ ลงบิลซื้อ / ค่าใช้จ่าย') + '</h2><span class="sp"></span>' + (f.photos.length ? '' : '<button class="btn" onclick="pickPics()">📷 แนบรูปบิล</button>') + '<button class="btn" onclick="quitForm()">' + (f.imp ? '↩ กลับไปรายการ' : f.photos.length && !f.id ? '⏳ ไว้ลงทีหลัง' : 'ปิด ไม่บันทึก') + '</button></div>' + (f.tip ? '<div class="will">' + f.tip + '</div>' : '') + impHead(f) + partPick('buy', f)
        + '<div class="form" style="margin-top:12px"><label>หมวด<select class="inp" onchange="pf.cat=this.value;pf.dirty=true;drawBuySum()">' + (!f.cat ? opt('', '— เลือกหมวด —', '') : known ? '' : opt(f.cat, f.cat.split('|')[1], f.cat)) + CATS.map(c => '<optgroup label="' + c[1] + '">' + c[2].map(x => opt(c[0] + '|' + x, x, f.cat)).join('') + '</optgroup>').join('') + '</select></label>'
        + '<label>วันที่ในบิล<input type="date" class="inp" max="' + boot.today + '" value="' + f.date + '" onchange="setBuyDate(\'date\',this.value)"></label><label>' + (taxSep(f) ? 'เลขที่บิลของผู้ขาย' : 'เลขที่บิล/ใบกำกับของผู้ขาย') + '<input class="inp" maxlength="60" value="' + esc(f.inv) + '" oninput="pf.inv=this.value;pf.dirty=true;drawBuySum()"></label>' + partyPick('buy', 'supplier', 'พิมพ์ชื่อร้าน/ช่าง') + '</div>'
        + '<div class="row" style="margin:14px 0 10px"><b>รายการ</b><span class="sp"></span>' + seg2('buy', [['incl', 'ราคารวม VAT แล้ว'], ['excl', 'ยังไม่รวม VAT'], ['none', 'บิลไม่มี VAT']], f.mode) + '</div><div id="lines"></div><button class="btn sm" onclick="addL(\'buy\')">➕ เพิ่มรายการ</button>'
        + '<div class="sumBox"><div id="sumA"></div><div><span class="muted">ส่วนลด (บาท)</span><input class="inp n" style="width:120px" inputmode="decimal" value="' + esc(f.discount) + '" oninput="pf.discount=this.value;pf.dirty=true;drawBuySum()"></div>' + (f.mode === 'none' ? '' : '<div><span class="muted">' + (taxSep(f) ? 'VAT ตามใบกำกับ' : 'VAT ตามบิลจริง') + '</span><input class="inp n" style="width:120px" inputmode="decimal" id="vIn" placeholder="คิดให้" value="' + esc(f.vatIn) + '" oninput="pf.vatIn=this.value;pf.dirty=true;drawBuySum()"></div>') + '<div id="sumB" style="display:block"></div></div>'
        + (f.mode === 'none' ? '' : taxBox(f))
        + (f.id ? '' : '<div class="sec row"><span class="muted">เงิน:</span>' + seg('buy', 'pay', [['full', 'จ่ายครบแล้ว'], ['part', 'จ่ายบางส่วน'], ['none', 'ยังไม่จ่าย']], f.pay) + (f.pay === 'part' ? '<input class="inp n auto" style="width:140px" inputmode="decimal" placeholder="ยอดที่จ่าย" value="' + esc(f.amt) + '" oninput="pf.amt=this.value;drawBuySum()">' : '') + (f.pay && f.pay !== 'none' ? '<select class="inp auto" onchange="pf.method=this.value">' + PAYM.map(x => opt(x, x, f.method)).join('') + '</select><span class="muted small">ร้านหัก ณ ที่จ่ายไว้</span><input class="inp n auto" style="width:110px" inputmode="decimal" placeholder="0.00" value="' + esc(f.wht) + '" oninput="pf.wht=this.value;drawBuySum()">' : '') + '</div>')
        + '<div class="form" style="margin-top:12px"><label>ครบกำหนดจ่าย (ถ้าติดไว้)<input type="date" class="inp" value="' + f.due + '" onchange="pf.due=this.value"></label><label class="wide">หมายเหตุ<input class="inp" maxlength="500" value="' + esc(f.note) + '" oninput="pf.note=this.value"></label></div><div id="will" class="will"></div><div class="row"><button class="btn main big" onclick="saveBuy(' + !!nx + ')">💾 บันทึก' + (nx ? ' แล้วไปใบถัดไป (เหลือ ' + nx + ')' : '') + '</button>' + (nx ? '<button class="btn big" onclick="impNext(imp.i)">⏭️ ข้ามใบนี้ก่อน</button>' : '') + (left ? '<button class="btn big" onclick="saveBuy(true)">💾 บันทึก แล้วลงรูปถัดไป (เหลือ ' + left + ')</button>' : '') + '</div></div></div>';
}
// ---------- 🧾 ใบกำกับที่เป็นคนละใบกับบิล (เจ้าของสั่ง 16/12/2569) ----------
// ซื้อ 1 ครั้ง = 1 รายการ: ของที่ซื้อ ราคา เดือนค่าใช้จ่าย ตามบิล · เลขที่ วันที่ VAT เดือนภาษี ตามใบกำกับ
const taxSep = f => f.claim && f.sep && f.mode !== 'none';
function setSep(v) { pf.sep = v; pf.dirty = true; render(); if (v && !pf.taxNo && $('taxNo')) $('taxNo').focus(); }
function setBuyDate(k, v) { pf[k] = v; pf.dirty = true; if ($('vmBox')) $('vmBox').innerHTML = vmHtml(pf); drawBuySum(); }
function taxBox(f) {
    let h = '<div class="sec" id="taxBox"><label class="ck"><input type="checkbox"' + (f.claim ? ' checked' : '') + ' onchange="pf.claim=this.checked;pf.dirty=true;render()"> มีใบกำกับภาษีเต็มรูป ออกชื่อร้านชินวัฒน์ (ใช้หักภาษีขายได้)</label>';
    if (!f.claim) return h + '</div>';
    h += '<div class="row" style="margin-top:10px"><span class="muted small">ใบกำกับ</span><span class="seg"><button class="' + (f.sep ? '' : 'on') + '" onclick="setSep(false)">ใบเดียวกับบิล</button><button class="' + (f.sep ? 'on' : '') + '" onclick="setSep(true)">แยกเป็นอีกใบ</button></span></div>';
    if (f.sep) h += '<div class="form" style="margin-top:10px"><label>เลขที่ใบกำกับ<input class="inp" id="taxNo" maxlength="60" value="' + esc(f.taxNo) + '" oninput="pf.taxNo=this.value;pf.dirty=true;drawBuySum()"></label><label>วันที่ในใบกำกับ<input type="date" class="inp" min="2025-01-01" max="' + boot.today + '" value="' + f.taxDate + '" onchange="setBuyDate(\'taxDate\',this.value)"></label></div>'
        + '<div class="small muted" style="margin-top:6px">รายการของลงตามบิล · เลขที่ วันที่ และ VAT ใช้ตามใบกำกับ · ยอดรวมของสองใบต้องเท่ากัน</div>';
    return h + '<div id="vmBox" style="margin-top:10px">' + vmHtml(f) + '</div></div>';
}
const vmPast = m => addM(m, 1).slice(0, 8) + '15' < boot.today;   // เลยวันที่ 15 เดือนถัดไป = ภ.พ.30 ของเดือนนั้นน่าจะยื่นไปแล้ว
function vmHtml(f) {   // เดือนของใบกำกับ → อีก 6 เดือน (ข้ามเดือนที่ปิดแล้ว) · เลยกำหนดยื่นแล้ว = ให้คนเลือก ไม่เดาให้ (เดาผิด = หักซ้ำ หรือเสียสิทธิ์)
    const d = f.sep ? f.taxDate : f.date, now = addM(boot.today, 0), a = [];
    if (!d) { if (!f.vmPick) f.vm = ''; return '<span class="muted small">ใช้ในเดือนภาษี: ใส่วันที่' + (f.sep ? 'ในใบกำกับ' : 'ในบิล') + 'ก่อน</span>'; }
    for (let i = 0; i <= 6; i++) { const m = addM(d, i); if (!(boot.locks || []).includes(m)) a.push(m); }
    const late = a.length > 0 && vmPast(a[0]), in6 = a.includes(now);
    if (!f.vmPick || !a.some(m => m.slice(0, 7) === f.vm)) { f.vmPick = false; f.vm = a.length && !late ? a[0].slice(0, 7) : ''; }
    return '<div class="row"><span class="muted small">ใช้ในเดือนภาษี</span><select class="inp auto" id="vmS" onchange="pf.vm=this.value;pf.vmPick=true;pf.dirty=true;drawBuySum()">' + (f.vm ? '' : opt('', '— เลือกเดือน —', '')) + a.map(m => opt(m.slice(0, 7), thMonth(m), f.vm)).join('') + '</select></div>'
        + (!a.length ? '<div class="small warnT">เดือนที่ใช้ใบนี้ได้ปิดไปหมดแล้ว ให้เอาติ๊กออก</div>' : !late ? '' : '<div class="small muted" style="margin-top:4px">ภาษีของเดือน ' + thMonth(a[0], true) + ' น่าจะยื่นไปแล้ว — ถ้าใบนี้รวมอยู่ในนั้นด้วย เลือก ' + thMonth(a[0]) + ' · ' + (in6 ? 'ถ้ายังไม่เคยยื่น เลือก ' + thMonth(now) : 'ถ้ายังไม่เคยยื่น ใบนี้เกิน 6 เดือน ใช้หักภาษีไม่ได้แล้ว ให้เอาติ๊กออก') + '</div>');
}
function drawBuySum() {
    const f = pf, c = calc(f), p = f.party ? partyOf('supplier', f.party) : null, a = payAmt(f, c);
    drawAmts(f);
    $('sumA').innerHTML = sumHtml(c).replace(/^<div>|<\/div>$/g, '');
    $('sumB').innerHTML = (f.mode === 'none' ? '' : '<div><span class="muted">ก่อน VAT</span><b>' + m2(st(c.net)) + '</b></div><div><span class="muted">VAT</span><b>' + m2(st(c.vat)) + '</b></div>') + '<div class="tot"><span>รวมทั้งสิ้น</span><b>' + bt(st(c.total)) + '</b></div>';
    let bad = f.lines.length === 1 && f.lines[0].name === PIC_LINE && !f.lines[0].price ? 'ใส่ยอดรวมตามบิล' : c.bad;
    if (!bad && partOn() && !f.part) bad = 'เลือกก่อนว่าบิลนี้ของส่วนไหน งานบาน กันจิ้งจก หรือ ใช้ร่วม'; if (!bad && !f.cat) bad = 'เลือกหมวด'; if (!bad && !f.mode) bad = 'เลือกว่าราคาในบิลรวม VAT แล้วหรือยัง'; if (!bad && !f.id && !f.pay) bad = 'เลือกว่าจ่ายเงินแล้วหรือยัง';
    const tax = f.claim && f.mode !== 'none', sep = taxSep(f);
    if (!bad && tax && !(sep ? f.taxNo : f.inv).trim()) bad = 'จะใช้เป็นภาษีซื้อ ต้องใส่เลขที่ใบกำกับ'; if (!bad && sep && !f.taxDate) bad = 'ใส่วันที่ในใบกำกับ';
    if (!bad && tax && (!p || !p.tax_id)) bad = 'จะใช้เป็นภาษีซื้อ ต้องเลือกผู้ขายที่มีเลขผู้เสียภาษี 13 หลัก';
    if (!bad && !f.date) bad = 'ใส่วันที่ตามในบิล'; if (!bad && tax && !f.vm) bad = 'เลือกว่าใช้เป็นภาษีซื้อของเดือนไหน';
    if (!bad && !f.id && f.pay === 'part' && !a) bad = 'ใส่ยอดที่จ่าย';
    if (!bad && !f.id && a > c.total) bad = 'จ่ายเกินยอดบิล';
    const w = sc(f.wht, 2), left = c.total - (a || 0n);
    $('will').className = 'will' + (bad ? ' bad' : '');
    $('will').innerHTML = bad ? '⚠️ ' + esc(bad) : 'นับเป็นต้นทุน/ค่าใช้จ่าย <b>' + bt(st(tax ? c.net : c.total)) + '</b>' + (sep ? ' (เดือน ' + thMonth(f.date, true) + ')' : '') + (tax ? ' · ภาษีซื้อ ' + m2(st(c.vat)) + ' เดือน ' + thMonth(f.vm + '-01', true) : f.mode === 'none' ? '' : ' (รวม VAT เพราะไม่ได้ใช้เป็นภาษีซื้อ)') + (f.id ? '' : left > 0n ? '<br>ค้างจ่าย ' + bt(st(left)) : w ? '<br>โอนจริง ' + bt(st(a - w)) + ' · หักไว้นำส่งสรรพากร ' + m2(st(w)) : '');
    if (f.imp && f.imp.want != null) { const off = impOff(f.imp, c); $('will').innerHTML += '<br>' + (off ? '<b class="warnT">⚠️ ' + esc(off) + ' เทียบกับรูปอีกที</b>' : '<span class="goodT">✅ ยอดรวมตรงกับที่อ่านจากบิล</span>'); }
    f._bad = bad; return c;
}
function saveBuy(next, sure) {
    const f = pf, b = f.imp, c = drawBuySum(); if (f._bad) { alert('⚠️ ' + f._bad); return; } if (!f.date) { alert('เลือกวันที่'); return; }
    const w = sc(f.wht, 2); if (w === undefined) { alert('ยอดหัก ณ ที่จ่ายไม่ถูกต้อง'); return; } if (b && !sure && !impAsk(f, c)) return;
    const ro = [...new Set(f.photos.filter(x => x.ro).map(x => x.ro))], note = [f.note, ro.length ? 'รูปบิลอยู่ใน ' + ro.join(', ') : ''].filter(Boolean).join(' · ');
    const claim = f.claim && f.mode !== 'none', [kind, category] = f.cat.split('|'), a = f.id ? null : payAmt(f, c), sig = [f.party, nk(f.pname), f.date, nk(f.inv), claim, claim && f.sep ? nk(f.taxNo) : '', c.total].join('|');
    if (f.okSig !== sig) { f.ok = []; f.okSig = sig; }   // ยืนยันไว้กับข้อมูลชุดไหน ใช้ได้กับชุดนั้น
    const p = { id: f.id, client_key: f.key, kind, category, buy_date: f.date, supplier_id: f.party, supplier_name: f.pname || null, inv_no: f.inv, vat_mode: f.mode, vat: f.mode === 'none' ? null : st(c.vat), vat_claim: claim, vat_month: claim ? f.vm + '-01' : null, tax_no: claim && f.sep ? f.taxNo : null, tax_date: claim && f.sep ? f.taxDate : null, ok: f.ok, discount: st(c.disc), lines: c.lines, due_date: f.due || null, note, photo_ids: f.photos.filter(x => !x.ro).map(x => x.id) };
    if (a) p.pay = { amount: st(a), method: f.method, wht: st(w || 0n), paid_on: f.date }; if (partOn()) p.part = f.part;
    act(async () => { try { return await call('rpc_cwb_buy_save', { p }); } catch (e) { if (!e || !/^(pair|tax)$/.test(e.hint || '')) throw e; return { ask: e.hint, msg: e.message, rows: await askRows(String(e.details || '').split(', ')) }; } }, '', async r => {
        if (r.ask) { askBuy(r, next); return; } if (!b) toast('บันทึกแล้ว ' + r.pb_no);
        if (b) {
            if (r.repeat && !(await impAgain(f, c, r, next))) return;
            b.done = { id: r.id, pb_no: r.pb_no }; f.photos.forEach(x => { if (!x.ro) imp.at[x.id] = { id: r.id, pb_no: r.pb_no, status: 'active', path: x.path }; }); if (!r.repeat) toast('บันทึกแล้ว ' + r.pb_no);
        }
        pf = null; if (!b && PT() && p.part !== PT()) setPart(p.part, true); month = f.date.slice(0, 8) + '01'; q = qLive = ''; openOnly = false; await reboot(); await load();
        if (b) { if (next && imp) impNext(imp.bills.indexOf(b)); } else if (next && inbox.length) newBuy(null, [inbox[0]]);
    });
}
// ฐานข้อมูลขอให้คนตัดสินก่อนบันทึก: pair = บิลกับใบกำกับของการซื้อครั้งเดียวกันหรือเปล่า · tax = เลขใบกำกับนี้อยู่ในบิลอื่นแล้ว
let buyAsk = null;
async function askRows(nos) {   // บิลที่เข้าข่าย + รูปของบิลนั้น (รวมแล้วรูปเดิมต้องไม่หลุด)
    const rows = (await Promise.all(nos.map(n => call('rpc_cwb_purchases', { p_from: '2025-01-01', p_to: boot.today, p_q: n, p_open: false })))).map((a, i) => a.find(x => x.pb_no === nos[i])).filter(Boolean);
    if (!rows.length) throw new Error('บิลที่ยอดตรงกันเพิ่งถูกแก้หรือยกเลิกไป ลองบันทึกใหม่อีกครั้ง');
    await loadPics([...list, ...rows].map(b => b.id)); if (picErr) throw new Error('โหลดรูปบิลไม่สำเร็จ: ' + picErr); return rows;
}
function askBuy(r, next) {
    const f = pf, c = calc(f), tax = r.ask === 'tax', eq = o => sc(String(o.total), 2) === c.total, can = o => !f.id && (!tax || (!o.tax_no && taxSep(f) && eq(o))); buyAsk = { rows: r.rows, kind: r.ask, next };
    ov('<h2>' + (tax ? '🧾 ' + esc(r.msg) : '🧾 ใบนี้เป็นการซื้อครั้งเดียวกับบิลที่ลงไว้แล้วหรือเปล่า?') + '</h2><div class="small muted">' + (tax ? 'ใบกำกับใบเดียวรวมหลายบิลได้ รายงานภาษีซื้อจะรวมเป็นบรรทัดเดียวให้ · แต่ถ้าใบนี้ลงไปแล้ว ให้กลับไปปิดโดยไม่บันทึก' : 'ร้านเดียวกัน ยอดเท่ากัน ' + bt(st(c.total)) + ' · ถ้าใช่ ให้รวมเป็นรายการเดียว ไม่อย่างนั้นค่าใช้จ่ายนับ 2 ครั้ง') + '</div>'
        + r.rows.map((o, i) => '<div class="will"><div class="row"><div><b>' + esc(o.pb_no) + '</b> · ' + thDate(o.buy_date) + (o.inv_no ? ' · เลขที่ ' + esc(o.inv_no) : '') + '<div class="small">' + esc(o.supplier.name || '-') + ' · ' + esc(o.lines[0].name) + (o.lines.length > 1 ? ' +' + (o.lines.length - 1) : '') + ' · <b>' + m2(o.total) + '</b> · ' + (o.vat_claim ? 'มีใบกำกับแล้ว' + (o.tax_no ? ' ' + esc(o.tax_no) : '') : 'ยังไม่มีใบกำกับ') + (f.id && eq(o) ? '<br><b class="warnT">ถ้าซื้อครั้งเดียวกัน แปลว่าลงไว้ 2 รายการ — ปิดบิลนี้โดยไม่บันทึก ยกเลิก ' + esc(o.pb_no) + ' ก่อน แล้วค่อยกลับมาใส่ใบกำกับที่บิลนี้</b>' : '') + '</div></div><span class="sp"></span>' + (can(o) ? '<button class="btn main" onclick="mergeBuy(' + i + ')">ใช่ รวมกับบิลนี้</button>' : '') + '</div></div>').join('')
        + '<div class="row" style="margin-top:12px"><button class="btn" onclick="askGo()">' + (tax ? 'ใบกำกับใบเดียวรวมหลายบิล ลงต่อ' : 'คนละครั้งกัน ลงเพิ่ม') + '</button><span class="sp"></span><button class="btn" onclick="closeOv()">กลับไปแก้</button></div>');
}
function askGo() { const a = buyAsk; pf.ok.push(a.kind); closeOv(); saveBuy(a.next, true); }
function mergeBuy(i) {   // บิลกับใบกำกับ → รายการเดียว · ยังไม่บันทึก ให้คนดูก่อนกด 💾
    const f = pf, o = buyAsk.rows[i], A = buyOf(o), bill = o.vat_claim ? f : A, inv = f.claim && f.mode !== 'none' ? f : A, c = calc(inv), mine = picsOf(o.id), add = f.photos.filter(x => !mine.some(y => y.id === x.id) && !x.ro);
    const no = (taxSep(inv) ? inv.taxNo : inv.inv).trim(), dt = taxSep(inv) ? inv.taxDate : inv.date, one = dt === bill.date && (!bill.inv.trim() || nk(no) === nk(bill.inv)), bare = x => x.lines.length === 1 && x.lines[0].name === PIC_LINE, src = bare(bill) && !bare(inv) ? inv : bill, note = [...new Set([bill.note, inv.note].filter(Boolean))].join(' · ');
    const n = pf = Object.assign({}, f, { id: o.id, part: A.part || f.part, ok: [], claim: true, vm: inv.vm, vmPick: true, sep: !one, taxNo: one ? '' : no, taxDate: one ? '' : dt, party: inv.party, pname: inv.pname, cat: bill.cat || inv.cat, date: bill.date, inv: one ? bill.inv || no : bill.inv, lines: src.lines, discount: src.discount, mode: src.mode === 'none' ? 'incl' : src.mode,
        vatIn: String(st(c.vat)), due: bill.due || inv.due, note: note.slice(0, 500), photos: o.vat_claim ? [...add, ...mine] : [...mine, ...add], pic: 0, z: 1, r: 0, dirty: true });
    let vat = ''; if (calc(n).total !== c.total) { n.vatIn = src.vatIn; vat = '<br><b class="warnT">⚠️ VAT ในใบกำกับ ' + m2(st(c.vat)) + ' ไม่ตรงกับที่คิดจากบิล ' + m2(st(calc(n).vat)) + ' เช็คอีกที</b>'; }
    n.tip = '🧾 <b>รวมกับ ' + esc(o.pb_no) + ' แล้ว ยังไม่ได้บันทึก</b> · ของที่ซื้อตามบิล · เลขที่ วันที่ VAT ตามใบกำกับ · ดูให้ถูกแล้วกด 💾' + (num(o.out) > 0.004 ? '<br>บิลเดิมยังค้างจ่าย ' + bt(o.out) + (f.pay && f.pay !== 'none' ? ' — ถ้าจ่ายแล้ว บันทึกเสร็จให้เปิดบิลนี้แล้วกด 💾 บันทึกจ่าย' : '') : '') + vat;
    closeOv(); render(); window.scrollTo(0, 0);
}
function gotTax() { newBuy(cur); pf.claim = true; pf.sep = true; render(); $('taxBox').scrollIntoView({ block: 'center' }); $('taxNo').focus(); }
function openBuy(id) {
    const b = list.find(x => x.id === id); if (!b) return; cur = b;
    const on = b.status === 'active', v = boot.can_void, btn = (t, f, c) => '<button class="btn ' + (c || '') + '" onclick="' + f + '">' + t + '</button>';
    ov('<button class="btn x" onclick="closeOv()">✕ ปิด</button><h2>🛒 ' + esc(b.pb_no) + ' <span class="pill">' + KINDN[b.kind] + ' · ' + esc(b.category) + '</span></h2><div><b>' + esc(b.supplier.name || '-') + '</b></div><div class="small muted">' + [thDate(b.buy_date), b.inv_no ? 'เลขที่ ' + b.inv_no : '', b.due_date ? 'ครบกำหนด ' + thDate(b.due_date) : '', 'คีย์โดย ' + (b.created_name || '-')].filter(Boolean).map(esc).join(' · ') + '</div>' + partMove('buy', b, on)
        + (on ? '' : '<div class="will bad">ยกเลิกแล้ว: ' + esc(b.void_reason) + '</div>') + '<table class="t" style="margin-top:8px"><tbody>' + b.lines.map(l => '<tr><td>' + esc(l.name) + '</td><td class="n">' + num(l.qty).toLocaleString('th-TH', { maximumFractionDigits: 3 }) + ' ' + esc(l.unit || '') + ' × ' + m2(l.price) + '</td><td class="n">' + m2(l.amount) + '</td></tr>').join('') + '</tbody></table>'
        + '<div class="sumBox" style="margin-top:8px">' + (num(b.discount) ? '<div><span class="muted">ส่วนลด</span><b>−' + m2(b.discount) + '</b></div>' : '') + (num(b.vat) ? '<div><span class="muted">ก่อน VAT / VAT</span><b>' + m2(b.net) + ' / ' + m2(b.vat) + '</b></div>' : '') + '<div class="tot"><span>รวม</span><b>' + bt(b.total) + '</b></div><div><span class="muted">จ่ายแล้ว</span><b>' + m2(b.paid) + '</b></div><div><span>ค้างจ่าย</span><b class="' + (num(b.out) > 0.004 ? 'warnT' : 'goodT') + '">' + m2(b.out) + '</b></div></div>'
        + (b.vat_claim ? '<div class="small">🧮 ' + (b.tax_no ? 'ใบกำกับเลขที่ <b>' + esc(b.tax_no) + '</b> ลงวันที่ ' + thDate(b.tax_date) + ' · ' : '') + 'ใช้เป็นภาษีซื้อเดือน ' + thMonth(b.vat_month) + '</div>' : on && num(b.vat) ? '<div class="row small"><span>🧾 ยังไม่มีใบกำกับภาษี VAT ' + m2(b.vat) + ' ยังใช้หักภาษีขายไม่ได้</span>' + btn('🧾 ได้ใบกำกับแล้ว', 'gotTax()', 'sm') + '</div>' : '') + (b.note ? '<div class="small">📝 ' + esc(b.note) + '</div>' : '')
        + (on && num(b.out) > 0.004 ? '<div class="will"><b>💰 จ่ายเงิน</b><div class="form" style="margin-top:8px"><label>วันที่<input type="date" class="inp" id="yD" max="' + boot.today + '" value="' + boot.today + '"></label><label>ยอดจ่าย<input class="inp n" inputmode="decimal" id="yA" value="' + num(b.out).toFixed(2) + '"></label><label>หัก ณ ที่จ่ายไว้<input class="inp n" inputmode="decimal" id="yW" placeholder="0.00"></label><label>ช่องทาง<select class="inp" id="yM">' + PAYM.map(x => opt(x, x)).join('') + '</select></label></div><button class="btn main" style="margin-top:8px" onclick="payBuy()">💾 บันทึกจ่าย</button></div>' : '')
        + popPics(b) + '<div class="sec"><h3>จ่ายเงิน</h3>' + (b.pays.length ? b.pays.map(y => '<div class="row" style="padding:5px 0;' + (y.status === 'void' ? 'opacity:.5;text-decoration:line-through' : '') + '"><span>' + thDate(y.paid_on) + ' · <b>' + m2(y.amount) + '</b> ' + esc(y.method || '') + (num(y.wht) ? ' · หัก ณ ที่จ่าย ' + m2(y.wht) : '') + '</span><span class="sp"></span>' + (on && v && y.status === 'active' ? btn('ยกเลิก', 'voidBuyPay(' + y.id + ')', 'sm danger') : '') + '</div>').join('') : '<div class="small muted">ยังไม่มี</div>') + '</div>'
        + (on ? '<div class="row sec">' + btn('✏️ แก้บิลนี้', 'newBuy(cur)') + '<span class="sp"></span>' + (v ? btn('🗑️ ยกเลิกบิล', 'cancelBuy()', 'danger') : '') + '</div>' : ''));
    cur._k = uuid(); drawPop(b.id);
}
const reBuy = async id => { await load(); openBuy(id); };
function payBuy() {
    const a = sc($('yA').value, 2), w = sc($('yW').value, 2), id = cur.id; if (!a) { alert('ยอดไม่ถูกต้อง'); return; } if (w === undefined) { alert('ยอดหัก ณ ที่จ่ายไม่ถูกต้อง'); return; }
    act(() => call('rpc_cwb_purchase_pay', { p_id: id, p: { paid_on: $('yD').value, amount: st(a), wht: st(w || 0n), method: $('yM').value, client_key: cur._k } }), 'บันทึกแล้ว', () => reBuy(id));
}
function voidBuyPay(y) { const id = cur.id, r = askReason('ยกเลิกรายการจ่ายนี้'); if (r) act(() => call('rpc_cwb_purchase_pay_void', { p_pay: y, p_reason: r }), 'ยกเลิกแล้ว', () => reBuy(id)); }
function cancelBuy() { const id = cur.id, r = askReason('ยกเลิกบิลซื้อ ' + cur.pb_no); if (r) act(() => call('rpc_cwb_purchase_cancel', { p_id: id, p_reason: r }), 'ยกเลิกแล้ว', () => reBuy(id)); }

// ---------- รายชื่อ ----------
function partyTab() {
    const a = ((partyK === 'customer' ? boot.customers : boot.suppliers) || []).filter(p => !partyQ || (p.name + ' ' + (p.phone || '') + ' ' + (p.tax_id || '')).toLowerCase().includes(partyQ.toLowerCase()));
    return '<div class="card"><div class="row"><span class="seg"><button class="' + (partyK === 'customer' ? 'on' : '') + '" onclick="partyK=\'customer\';render()">ลูกค้า</button><button class="' + (partyK === 'supplier' ? 'on' : '') + '" onclick="partyK=\'supplier\';render()">ผู้ขาย</button></span><span class="sp"></span><button class="btn main" onclick="partyEdit(partyK)">➕ เพิ่ม</button></div>'
        + '<input class="inp" style="margin:10px 0" placeholder="ค้นหา ชื่อ เบอร์ เลขภาษี" value="' + esc(partyQ) + '" onchange="partyQ=this.value;render()">'
        + (a.length ? '<table class="t cards"><thead><tr><th>ชื่อ</th><th>เลขผู้เสียภาษี</th><th>สาขา</th><th>โทร</th><th>ที่อยู่</th></tr></thead><tbody>' + a.map(p => '<tr class="pick" onclick="partyEdit(partyK,' + p.id + ')"><td><b style="font-weight:500">' + esc(p.name) + '</b></td><td>' + esc(p.tax_id || '') + '</td><td>' + esc(brTxt(p.branch)) + '</td><td>' + esc(p.phone || '') + '</td><td>' + (p.address ? esc(p.address) : partyK === 'customer' ? '<span class="pill warn">ไม่มีที่อยู่ = อย่างย่อ</span>' : '') + '</td></tr>').join('') + '</tbody></table>' : '<div class="empty">ยังไม่มีรายชื่อ</div>') + '</div>';
}
let peBack = null;
function partyEdit(kind, id, back) {
    const p = id ? partyOf(kind, id) || {} : back === 'buy' && pf.imp && pf.pname === pf.imp.shop.name ? pf.imp.shop : { name: back === 'sale' || back === 'buy' ? F(back).pname : '' };
    peBack = { kind, id: id || null, back: back || null, bill: cur && cur.bill_no ? cur.id : null };
    const f = (k, l, x) => '<label' + (k === 'name' || k === 'address' ? ' class="wide"' : '') + '>' + l + '<input class="inp" id="e_' + k + '" value="' + esc(p[k] || '') + '" ' + (x || '') + '></label>';
    ov('<button class="btn x" onclick="partyDone()">✕ ปิด</button><h2>' + (id ? '✏️ แก้' : '➕ เพิ่ม') + (kind === 'customer' ? 'ลูกค้า' : 'ผู้ขาย') + '</h2><div class="form">' + f('name', 'ชื่อ (ตามใบกำกับ)', 'maxlength="200"') + f('tax_id', 'เลขผู้เสียภาษี 13 หลัก', 'inputmode="numeric" maxlength="20"') + f('branch', 'สาขา (นิติบุคคลต้องใส่)', 'list="dlBr" placeholder="สำนักงานใหญ่"') + f('phone', 'โทร', 'inputmode="tel"') + f('address', 'ที่อยู่' + (kind === 'customer' ? ' (ไม่ใส่ = ออกได้แค่ใบกำกับอย่างย่อ)' : ''), 'maxlength="400"') + f('note', 'หมายเหตุ') + '</div><datalist id="dlBr"><option value="สำนักงานใหญ่"><option value="00001"></datalist>'
        + '<div class="row" style="margin-top:12px"><button class="btn main" onclick="partySave()">💾 บันทึก</button><span class="sp"></span>' + (id ? '<button class="btn danger" onclick="partySave(false)">ปิดใช้รายนี้</button>' : '') + '</div>' + (id && kind === 'customer' ? '<p class="small muted">แก้ตรงนี้มีผลกับบิลใหม่ · ใบกำกับที่ออกแล้วไม่เปลี่ยน (ใช้ปุ่ม "แก้ชื่อ/ที่อยู่" ในบิล)</p>' : ''));
    $('e_name').focus();
}
function partyDone() { const b = peBack; if (b && b.bill) openBill(b.bill); else closeOv(); }
function partySave(active) {
    const b = peBack, g = k => $('e_' + k).value.trim(), p = { id: b.id, name: g('name'), tax_id: g('tax_id'), branch: g('branch'), phone: g('phone'), address: g('address'), note: g('note'), active: active !== false };
    if (!p.name) { alert('ใส่ชื่อ'); return; } if (b.kind === 'customer' && /^0/.test(p.tax_id) && !p.branch && active !== false) { alert('นิติบุคคลต้องใส่สาขา (สำนักงานใหญ่ หรือเลขสาขา)'); return; }
    if (active === false && !confirm('ปิดใช้ ' + p.name + '? (บิลเก่ายังอยู่ครบ)')) return;
    act(() => call('rpc_cwb_party_save', { p_kind: b.kind, p }), 'บันทึกแล้ว', async r => {
        await reboot();
        if (b.back === 'sale' || b.back === 'buy') { const f = F(b.back); if (f) { f.party = r.id; f.pname = ''; f.dirty = true; } closeOv(); render(); }
        else if (b.back && b.bill) { await openBill(b.bill); showReissue(Number(b.back.split(':')[1])); $('rC').value = r.id; }
        else { closeOv(); render(); }
    });
}

// ---------- ขายให้ CGA (CEO) ----------
function cgaTab() {
    const n = cga.now || {}, np = cga.now_parts, pos = (cga.pos || []).filter(inPart), two = partOn();
    const now = np ? ['panel', 'goods'].filter(k => !PT() || k === PT()).map(k => { const x = np[k] || {}; return '<div>' + PARTN[k] + ' <b>' + esc(x.units || 'ยังไม่มี') + '</b>' + (num(x.amount) ? ' · ' + bt(x.amount) : '') + (num(x.unpriced) ? ' <span class="pill warn">ยังไม่มีราคา ' + x.unpriced + ' รายการ</span>' : '') + '</div>'; }).join('') : '';
    let h = '<div class="card"><h2>🤝 ของที่ร้านขายให้ CGA</h2><p class="sub">ดึงจากหน้า <a href="chw_purchase.html">ซื้อจากชินวัฒน์</a> ให้เอง ไม่ต้องคีย์ซ้ำ · ตั้งราคา/ออกบิล/บันทึกจ่าย ทำที่หน้านั้น · หน้านี้ออกใบกำกับภาษี</p>' + (np ? '<div>เดือนนี้ (' + thMonth(n.month) + ') ถึงตอนนี้ · ยังไม่รวม VAT</div>' + now + '</div>' : '<div>เดือนนี้ (' + thMonth(n.month) + ') ถึงตอนนี้ <b>' + num(n.qty) + ' บาน' + (num(n.other) ? ' + อื่น ๆ ' + n.other + ' รายการ' : '') + '</b> · ' + bt(n.amount) + (num(n.unpriced) ? ' <span class="pill warn">ยังไม่มีราคา ' + n.unpriced + ' รายการ</span>' : '') + '</div></div>');
    if (!pos.length) return h + '<div class="card empty">' + (PT() ? PARTN[PT()] + ' ' : '') + 'ยังไม่มีเดือนที่จบแล้ว</div>';
    return h + pos.map(p => {
        const live = p.docs.find(d => d.status === 'issued' && d.doc_type !== 'CN'), t = p.totals || {}, s = p.snap || {};
        return '<div class="card"><div class="row"><h3 style="margin:0">' + thMonth(p.month) + (two ? ' · ' + PARTN[p.part] : p.part === 'goods' ? ' · 📦 วัสดุเข้าสต็อก' : cga.pos.some(x => x.part === 'goods') ? ' · 🪟 งานบาน' : '') + '</h3><span class="small muted">' + esc(p.po_no) + (p.bill_no ? ' · บิล ' + esc(p.bill_no) : '') + '</span><span class="sp"></span>' + (live ? '<span class="pill ok">ออกใบกำกับแล้ว</span>' : p.status === 'billed' ? '<span class="pill warn">รอออกใบกำกับ</span>' : '<span class="pill">ยังไม่ออกบิล</span>') + '</div>'
            + '<div style="margin:8px 0">' + (p.part === 'goods' ? esc(p.units || num(t.lines) + ' รายการ') : num(t.qty) + ' บาน' + (num(t.other) ? ' + อื่น ๆ ' + t.other + ' รายการ' : '')) + ' · ' + (p.status === 'billed' ? 'ก่อน VAT ' + m2(s.subtotal) + ' · รวม VAT <b>' + m2(s.total) + '</b> · CGA จ่ายแล้ว ' + m2(p.paid) : 'ก่อน VAT ' + m2(t.subtotal) + (num(t.unpriced) ? ' <span class="pill warn">ยังไม่มีราคา ' + t.unpriced + ' รายการ</span>' : '')) + '</div>'
            + p.docs.map(d => '<div class="row" style="padding:5px 0;border-top:1px solid var(--grid)">' + docPill(d) + '<span>' + DOCN[d.doc_type] + ' · ' + thDate(d.doc_date) + ' · <b>' + m2(d.total) + '</b></span><span class="sp"></span><button class="btn sm" onclick="printDocId(' + d.id + ')">🖨️ พิมพ์</button>' + (d.status === 'issued' && d.doc_type !== 'CN' ? '<button class="btn sm danger" onclick="voidCga(' + d.id + ')">ยกเลิก</button>' : '') + '</div>').join('')
            + (p.status !== 'billed' ? '<a class="btn sm" style="text-decoration:none" href="chw_purchase.html">ไปออกบิลที่หน้า 🤝</a>' : live ? '' : '<div class="row" style="margin-top:8px"><span class="muted small">วันที่ใบกำกับ</span><input type="date" class="inp auto" id="g' + p.id + '" min="' + ymd(p.month) + '" max="' + boot.today + '" value="' + lastDay(p.month) + '"><button class="btn main" onclick="cgaInv(' + p.id + ')">📄 ออกใบกำกับภาษี</button></div>') + '</div>';
    }).join('');
}
function cgaInv(id) { const d = $('g' + id).value; if (!d) { alert('เลือกวันที่'); return; } if (confirm('ออกใบกำกับภาษีให้ CGA ลงวันที่ ' + thDate(d, true) + '?')) act(() => call('rpc_cwb_cga_invoice', { p_po: id, p_date: d }), 'ออกใบกำกับแล้ว', load); }
function voidCga(d) { const r = askReason('ยกเลิกใบกำกับที่ออกให้ CGA'); if (r) act(() => call('rpc_cwb_doc_void', { p_doc: d, p_reason: r }), 'ยกเลิกแล้ว', load); }

// ---------- กำไรขาดทุน (CEO) ----------
function plTab() {
    const R = PT() && rep.parts ? rep.parts[PT()] : rep, M = (R.months || []).slice().reverse(), S = k => M.reduce((s, m) => s + num(m[k]), 0), sale = m => num(m.cga) + num(m.goods) + num(m.job) - num(m.cn), T = S('cga') + S('goods') + S('job') - S('cn'), P = S('profit');
    const c = n => num(n) ? m2(n) : '-', owed = (a, t, k) => '<div class="card"><h3>' + t + ' <b>' + bt(a.reduce((s, x) => s + num(x.out), 0)) + '</b></h3>' + (a.length ? '<table class="t"><tbody>' + a.map(x => '<tr' + (x.id ? ' class="pick" onclick="' + (k === 'ar' ? 'openBill(' + x.id + ')' : 'jumpBuy(\'' + esc(x.no) + '\')') + '"' : '') + '><td>' + esc(x.name) + '<div class="small muted">' + esc(x.no) + partPill(x) + ' · ' + thDate(x.date) + (x.due ? ' · ครบกำหนด <span class="' + (ymd(x.due) < boot.today ? 'badT' : '') + '">' + thDate(x.due) + '</span>' : '') + '</div></td><td class="n">' + m2(x.out) + '</td></tr>').join('') + '</tbody></table>' : '<div class="small muted">ไม่มี</div>') + '</div>';
    const un = S('cga_unpriced'), ar = (R.cga_ar || []).map(x => ({ no: x.no, part: x.part, date: x.date, out: x.out, name: 'CGA' })).concat(R.ar || []);
    return '<div class="row" style="margin-bottom:10px">' + [1, 3, 6, 12].map(n => '<button class="btn' + (repN === n ? ' main' : '') + '" onclick="repN=' + n + ';load()">' + (n === 1 ? 'เดือนนี้' : n + ' เดือน') + '</button>').join('') + '</div>'
        + '<div class="tiles">' + tile('ยอดขาย (ก่อน VAT)', bt(T)) + tile('ซื้อวัสดุ', bt(S('material'))) + tile('ค่าใช้จ่าย', bt(S('expense'))) + tile(P < 0 ? 'ขาดทุน' : 'กำไร', bt(P), T > 0 ? (P / T * 100).toFixed(1) + '% ของยอดขาย' : '', P < 0 ? 'badT' : 'goodT') + '</div>' + plParts()
        + (inbox.length ? '<div class="card" style="border-color:#f59e0b"><b class="warnT">📷 มีรูปบิลซื้อรอลงยอด ' + inbox.length + ' ใบ</b><div class="small muted">ยังไม่ถูกหักเป็นค่าใช้จ่าย กำไรจริงอาจต่ำกว่านี้ — <a href="#" onclick="go(\'buy\');return false">ไปลงยอด</a></div></div>' : '')
        + (un ? '<div class="card" style="border-color:#f59e0b"><b class="warnT">⚠️ ของที่ขายให้ CGA ยังไม่มีราคา ' + un + ' รายการ</b><div class="small muted">ยังไม่ถูกนับเป็นยอดขาย กำไรจริงสูงกว่านี้ — ตั้งราคาที่หน้า <a href="chw_purchase.html">🤝 ซื้อจากชินวัฒน์</a></div></div>' : '')
        + '<div class="card"><h2>รายเดือน</h2><table class="t cards"><thead><tr><th>เดือน</th><th class="n">ขายให้ CGA</th><th class="n">ขายของ</th><th class="n">งานติดตั้ง</th><th class="n">ลดหนี้</th><th class="n">ซื้อวัสดุ</th><th class="n">ค่าใช้จ่าย</th><th class="n">กำไร</th></tr></thead><tbody>'
        + M.map(m => '<tr><td><b style="font-weight:500">' + thMonth(m.month, true) + '</b></td><td class="n" data-l="ขายให้ CGA">' + c(m.cga) + '</td><td class="n" data-l="ขายของ">' + c(m.goods) + '</td><td class="n" data-l="งานติดตั้ง">' + c(m.job) + '</td><td class="n" data-l="ลดหนี้">' + (num(m.cn) ? '−' + m2(m.cn) : '-') + '</td><td class="n" data-l="ซื้อวัสดุ">' + c(m.material) + '</td><td class="n" data-l="ค่าใช้จ่าย">' + c(m.expense) + '</td><td class="n" data-l="กำไร"><b class="' + (num(m.profit) < 0 ? 'badT' : 'goodT') + '">' + m2(m.profit) + '</b></td></tr>').join('') + '</tbody></table>'
        + '<div class="small muted" style="margin-top:8px">เงินเข้าจริง ' + bt(S('cash_in')) + ' · เงินออกจริง ' + bt(S('cash_out')) + (S('asset') ? ' · ซื้อเครื่องจักร/ทรัพย์สิน ' + bt(S('asset')) + ' (ไม่หักในกำไร)' : '') + (num(R.advance) ? ' · มัดจำที่รับไว้ยังไม่ส่งงาน ' + bt(R.advance) : '') + '</div></div>'
        + (R.cats.length ? '<div class="card"><h2>จ่ายไปกับอะไร</h2><table class="t"><tbody>' + R.cats.map(x => '<tr><td>' + esc(x.category) + ' <span class="small muted">' + KINDN[x.kind] + ' · ' + x.n + ' บิล</span></td><td class="n">' + m2(x.amount) + '</td></tr>').join('') + '</tbody></table></div>' : '')
        + owed(ar, '⏳ ค้างรับ (รวม VAT)', 'ar') + owed(R.ap || [], '⏳ ค้างจ่าย', 'ap')
        + '<div class="card"><details><summary>ตัวเลขนี้คิดยังไง</summary><ul class="notes"><li>ขายของนับเดือนที่ส่งของ · งานติดตั้งนับเดือนที่กด "ส่งมอบแล้ว" · CGA นับเดือนที่เริ่มผลิต</li><li>ทุกยอดไม่รวม VAT · บิลซื้อที่ใช้เป็นภาษีซื้อไม่ได้ นับรวม VAT เป็นต้นทุน</li><li>วัสดุนับเต็มตอนซื้อ ของที่ยังเหลือในร้านไม่ได้หักออก — เดือนที่ซื้อของตุนไว้ กำไรจะดูต่ำกว่าจริง ให้ดูหลายเดือนรวมกัน</li><li>ยังไม่รวมค่าเสื่อมเครื่องจักร และภาษีเงินได้ · ใช้ดูภาพร้าน งบส่งสรรพากรให้สำนักงานบัญชีทำ</li></ul></details></div>';
}
function plParts() {   // เทียบ 2 ส่วนในตารางเดียว (ดูทั้งร้านเท่านั้น)
    if (!rep.parts || PT()) return '';
    const c = n => num(n) ? m2(n) : '-', row = (k, t, r) => {
        const S = f => (r.months || []).reduce((s, m) => s + num(m[f]), 0), O = a => (a || []).reduce((s, x) => s + num(x.out), 0), P = S('profit');
        return { any: ['cga', 'goods', 'job', 'cn', 'material', 'expense', 'asset', 'cash_in', 'cash_out'].some(f => S(f)) || O(r.ap), h: '<tr' + (k && k !== 'shared' ? ' class="pick" onclick="setPart(\'' + k + '\')"' : '') + '><td><b style="font-weight:' + (k ? 500 : 700) + '">' + t + '</b></td><td class="n" data-l="ยอดขาย">' + c(S('cga') + S('goods') + S('job') - S('cn')) + '</td><td class="n" data-l="ซื้อวัสดุ">' + c(S('material')) + '</td><td class="n" data-l="ค่าใช้จ่าย">' + c(S('expense')) + '</td><td class="n" data-l="กำไร"><b class="' + (P < 0 ? 'badT' : 'goodT') + '">' + m2(P) + '</b></td>'
            + '<td class="n" data-l="เงินเข้า">' + c(S('cash_in')) + '</td><td class="n" data-l="เงินออก">' + c(S('cash_out')) + '</td><td class="n" data-l="ค้างรับ">' + c(O(r.cga_ar) + O(r.ar)) + '</td><td class="n" data-l="ค้างจ่าย">' + c(O(r.ap)) + '</td></tr>' };
    }, sh = row('shared', PARTN.shared, rep.parts.shared);
    return '<div class="card"><h2>แยกตามส่วน</h2><table class="t cards"><thead><tr><th>ส่วน</th><th class="n">ยอดขาย</th><th class="n">ซื้อวัสดุ</th><th class="n">ค่าใช้จ่าย</th><th class="n">กำไร</th><th class="n">เงินเข้า</th><th class="n">เงินออก</th><th class="n">ค้างรับ</th><th class="n">ค้างจ่าย</th></tr></thead><tbody>'
        + row('panel', PARTN.panel, rep.parts.panel).h + row('goods', PARTN.goods, rep.parts.goods).h + (sh.any ? sh.h : '') + row('', 'รวมทั้งร้าน', rep).h + '</tbody></table>'
        + '<div class="small muted" style="margin-top:8px">กดที่ชื่อส่วนเพื่อดูเฉพาะส่วนนั้น' + (sh.any ? ' · 🏪 ใช้ร่วม ไม่ได้หักจากกำไรของส่วนไหน' : '') + '</div></div>';
}
function vatParts(v) {   // ยื่นใบเดียวทั้งร้าน แต่แต่ละส่วนต้องออกเงินภาษีของตัวเอง
    if (!v.parts || !['goods', 'shared'].some(k => ['sales_vat', 'buy_vat'].some(f => num((v.parts[k] || {})[f])))) return '';
    return '<div class="card"><h2>ภาษีของแต่ละส่วน</h2><table class="t cards"><thead><tr><th>ส่วน</th><th class="n">ภาษีขาย</th><th class="n">ภาษีซื้อ</th><th class="n">ต้องออกเงินค่าภาษี</th></tr></thead><tbody>'
        + ['panel', 'goods', 'shared'].map(k => { const p = v.parts[k] || {}, x = num(p.sales_vat) - num(p.buy_vat); return k === 'shared' && !num(p.buy_vat) ? '' : '<tr><td><b style="font-weight:500">' + PARTN[k] + '</b></td><td class="n" data-l="ภาษีขาย">' + m2(p.sales_vat) + '</td><td class="n" data-l="ภาษีซื้อ">' + m2(p.buy_vat) + '</td><td class="n" data-l="ต้องออกเงิน"><b>' + (x < 0 ? 'ได้คืน ' : '') + m2(Math.abs(x)) + '</b></td></tr>'; }).join('')
        + '</tbody></table><div class="small muted" style="margin-top:8px">เลขผู้เสียภาษีเดียวกัน ยื่น ภ.พ.30 ใบเดียวรวมทั้งร้าน · ตารางนี้ไว้แบ่งว่าแต่ละส่วนออกเงินเท่าไหร่</div></div>';
}
function jumpBuy(no) { tab = 'buy'; q = qLive = no; openOnly = false; start(); }

// ---------- ภาษี (CEO) ----------
function vatTab() {
    const v = vat, d = num(v.sales_vat) - num(v.buy_vat), end = addM(v.month, 1) <= boot.today;
    const tb = (rows, buy) => rows.length ? '<div class="tblWrap"><table class="t"><thead><tr><th>#</th><th>วันที่</th><th>เลขที่</th><th>' + (buy ? 'ผู้ขาย' : 'ลูกค้า') + '</th><th>เลขผู้เสียภาษี / สาขา</th><th class="n">มูลค่า</th><th class="n">VAT</th><th></th></tr></thead><tbody>' + rows.map((r, i) => '<tr' + (!buy && r.status !== 'issued' ? ' class="muted"' : '') + '><td>' + (i + 1) + '</td><td style="white-space:nowrap">' + thDate(r.date) + '</td><td>' + esc(r.no) + '</td><td>' + esc(r.name || '') + '</td><td>' + esc(r.tax_id || '') + ' <span class="small muted">' + esc(brTxt(r.branch)) + '</span></td><td class="n">' + m2(r.net) + '</td><td class="n">' + m2(r.vat) + '</td><td class="small">' + esc(r.note || r.pb || '') + '</td></tr>').join('')
        + '</tbody><tfoot><tr><td colspan="5">รวม</td><td class="n">' + m2(buy ? v.buy_net : v.sales_net) + '</td><td class="n">' + m2(buy ? v.buy_vat : v.sales_vat) + '</td><td></td></tr></tfoot></table></div>' : '<div class="small muted">ไม่มี</div>';
    return '<div class="card"><div class="row"><button class="btn" onclick="vatM=addM(vatM,-1);load()">◀</button><b>' + thMonth(v.month) + '</b><button class="btn" onclick="vatM=addM(vatM,1);load()">▶</button>' + (v.locked ? '<span class="pill ok">🔒 ปิดเดือนแล้ว</span>' : '') + '<span class="sp"></span><button class="btn" onclick="csvVat()">⬇️ ไฟล์ส่งสำนักงานบัญชี</button><button class="btn" onclick="printVat()">🖨️ พิมพ์</button>'
        + (v.locked ? '<button class="btn" onclick="lockM(false)">🔓 เปิดกลับ</button>' : end ? '<button class="btn main" onclick="lockM(true)">🔒 ยื่นแล้ว ปิดเดือน</button>' : '') + '</div></div>'
        + (num(v.cga_missing) ? '<div class="card" style="border-color:#f59e0b"><b class="warnT">⚠️ ของที่ขายให้ CGA เดือนนี้ ' + v.cga_missing + ' รายการ ยังไม่ได้ออกใบกำกับ</b><div class="small muted">ภาษีขายด้านล่างยังไม่ครบ — ออกที่แท็บ 🤝 ขายให้ CGA</div></div>' : '')
        + '<div class="tiles">' + tile('ภาษีขาย', bt(v.sales_vat), 'ยอดขาย ' + m2(v.sales_net)) + tile('ภาษีซื้อ', bt(v.buy_vat), 'ยอดซื้อ ' + m2(v.buy_net)) + tile(d < 0 ? 'ขอคืน/ยกไปเดือนหน้า' : 'ต้องจ่าย (ภ.พ.30)', bt(Math.abs(d)), 'ยื่นภายในวันที่ 15 ' + thMonth(addM(v.month, 1), true), d > 0 ? 'warnT' : 'goodT') + tile('ใบในเดือนนี้', v.sales.length + ' ใบ', 'ภาษีซื้อ ' + v.buys.length + ' ใบ') + '</div>' + vatParts(v)
        + '<div class="card"><h2>รายงานภาษีขาย</h2>' + tb(v.sales) + '</div><div class="card"><h2>รายงานภาษีซื้อ</h2>' + tb(v.buys, true) + '</div>'
        + '<div class="card"><h2>หัก ณ ที่จ่าย</h2><h3>ลูกค้าหักเราไว้ (เก็บใบ 50 ทวิไว้ลดภาษีสิ้นปี)</h3>' + (v.wht_in.length ? v.wht_in.map(r => '<div class="row" style="padding:5px 0"><span>' + thDate(r.date) + ' · ' + esc(r.name) + ' · ' + esc(r.no) + ' · <b>' + m2(r.wht) + '</b></span><label class="ck small"><input type="checkbox"' + (r.cert ? ' checked' : '') + ' onchange="setCert(' + r.pay_id + ',this.checked)"> ได้ใบแล้ว</label></div>').join('') : '<div class="small muted">ไม่มี</div>')
        + '<h3 style="margin-top:12px">ร้านหักคนอื่นไว้ (ต้องนำส่ง ภ.ง.ด.3/53 ภายในวันที่ 7 เดือนถัดไป)</h3>' + (v.wht_out.length ? v.wht_out.map(r => '<div style="padding:5px 0">' + thDate(r.date) + ' · ' + esc(r.name || '-') + (r.tax_id ? ' · ' + esc(r.tax_id) : '') + ' · ' + esc(r.no) + ' · จ่าย ' + m2(r.amount) + ' · หัก <b>' + m2(r.wht) + '</b></div>').join('') : '<div class="small muted">ไม่มี</div>') + '</div>';
}
function lockM(on) {
    if (!confirm(on ? 'ปิดเดือน ' + thMonth(vatM) + '?\nปิดแล้วใบของเดือนนี้แก้/ยกเลิกไม่ได้ (กดหลังยื่น ภ.พ.30)' + (num(vat.cga_missing) ? '\n\n⚠️ ยังมีของที่ขายให้ CGA ไม่ได้ออกใบกำกับ ' + vat.cga_missing + ' รายการ' : '') : 'เปิดเดือน ' + thMonth(vatM) + ' กลับ?\nถ้ายื่นภาษีไปแล้ว แก้ใบเดือนนี้ต้องยื่นเพิ่มเติม')) return;
    act(() => call('rpc_cwb_lock', { p_month: vatM, p_lock: on }), on ? 'ปิดเดือนแล้ว' : 'เปิดเดือนแล้ว', async () => { await reboot(); await load(); });
}
const csvCell = x => { let s = String(x == null ? '' : x); if (/^[=+\-@\t]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
function csvVat() {
    const v = vat, dm = d => { const [y, m, x] = ymd(d).split('-'); return x + '/' + m + '/' + (+y + 543); }, tx = t => t ? '="' + t + '"' : '', R = [];   // ="..." กัน Excel ตัดเลข 0 หน้า
    const row = a => R.push(a.map(c => /^="\d*"$/.test(String(c)) ? '"' + String(c).replace(/"/g, '""') + '"' : csvCell(c)).join(','));
    row([(v.seller || {}).name || '', 'เลขผู้เสียภาษี', tx((v.seller || {}).tax_id), 'เดือนภาษี', thMonth(v.month)]); row([]);
    row(['รายงานภาษีขาย']); row(['ลำดับ', 'วันที่', 'เลขที่', 'ชื่อผู้ซื้อ', 'เลขผู้เสียภาษี', 'สาขา', 'มูลค่า', 'ภาษี', 'หมายเหตุ']);
    v.sales.forEach((r, i) => row([i + 1, dm(r.date), r.no, r.name, tx(r.tax_id), brTxt(r.branch), num(r.net).toFixed(2), num(r.vat).toFixed(2), r.note])); row(['', '', '', '', '', 'รวม', num(v.sales_net).toFixed(2), num(v.sales_vat).toFixed(2)]); row([]);
    row(['รายงานภาษีซื้อ']); row(['ลำดับ', 'วันที่', 'เลขที่ใบกำกับ', 'ชื่อผู้ขาย', 'เลขผู้เสียภาษี', 'สาขา', 'มูลค่า', 'ภาษี', 'เลขในระบบ']);
    v.buys.forEach((r, i) => row([i + 1, dm(r.date), r.no, r.name, tx(r.tax_id), brTxt(r.branch), num(r.net).toFixed(2), num(r.vat).toFixed(2), r.pb])); row(['', '', '', '', '', 'รวม', num(v.buy_net).toFixed(2), num(v.buy_vat).toFixed(2)]);
    row([]); row(['ร้านหัก ณ ที่จ่ายไว้']); v.wht_out.forEach(r => row([dm(r.date), r.no, r.name, tx(r.tax_id), num(r.amount).toFixed(2), num(r.wht).toFixed(2)]));
    const u = URL.createObjectURL(new Blob(['﻿' + R.join('\r\n')], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a');
    a.href = u; a.download = 'ภาษีร้านชินวัฒน์-' + v.month.slice(0, 7) + '.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
}
function printVat() {
    const v = vat, s = v.seller || {}, pg = (t, rows, n, x, who) => '<div class="pg"><h1>' + t + '</h1><div>เดือนภาษี ' + thMonth(v.month) + '</div><div>' + esc(s.name || '') + (s.branch ? ' (' + esc(brTxt(s.branch)) + ')' : '') + ' · เลขประจำตัวผู้เสียภาษี ' + esc(s.tax_id || '-') + '</div><div>' + esc(s.address || '') + '</div><table style="margin-top:8px"><thead><tr><th class="c">ลำดับ</th><th>วันที่</th><th>เลขที่</th><th>' + who + '</th><th>เลขผู้เสียภาษี</th><th>สาขา</th><th class="n">มูลค่า</th><th class="n">ภาษี</th></tr></thead><tbody>'
        + rows.map((r, i) => '<tr><td class="c">' + (i + 1) + '</td><td>' + thDate(r.date) + '</td><td>' + esc(r.no) + '</td><td>' + esc(r.name || '') + (r.note ? '<div style="font-size:11px">' + esc(r.note) + '</div>' : '') + '</td><td>' + esc(r.tax_id || '') + '</td><td>' + esc(brTxt(r.branch)) + '</td><td class="n">' + m2(r.net) + '</td><td class="n">' + m2(r.vat) + '</td></tr>').join('') + '<tr><td colspan="6" class="n"><b>รวม</b></td><td class="n"><b>' + m2(n) + '</b></td><td class="n"><b>' + m2(x) + '</b></td></tr></tbody></table></div>';
    doPrint('รายงานภาษี ' + v.month.slice(0, 7), pg('รายงานภาษีขาย', v.sales, v.sales_net, v.sales_vat, 'ชื่อผู้ซื้อ') + pg('รายงานภาษีซื้อ', v.buys, v.buy_net, v.buy_vat, 'ชื่อผู้ขาย'));
}

// ---------- ตั้งค่า (CEO) ----------
function setTab() {
    const s = boot.seller || {}, f = (k, l, x) => '<label' + (k === 'name' || k === 'address' ? ' class="wide"' : '') + '>' + l + '<input class="inp" id="s_' + k + '" value="' + esc(s[k] || '') + '" ' + (x || '') + '></label>';
    return '<div class="card"><h2>🏪 หัวร้าน (พิมพ์บนใบกำกับ)</h2><p class="sub">ใส่ให้ตรงกับ ภ.พ.20 ทุกตัวอักษร · ใช้ชุดเดียวกับหน้า 🤝 ซื้อจากชินวัฒน์ · ใบที่ออกแล้วไม่เปลี่ยนตาม</p><div class="form">' + f('name', 'ชื่อร้าน/บริษัท ตาม ภ.พ.20', 'maxlength="200"') + f('tax_id', 'เลขผู้เสียภาษี 13 หลัก', 'inputmode="numeric" maxlength="20"') + f('branch', 'สาขา', 'placeholder="สำนักงานใหญ่"') + f('phone', 'โทร') + f('address', 'ที่อยู่ตาม ภ.พ.20', 'maxlength="300"')
        + '<label class="wide">บัญชีให้ลูกค้าโอน (พิมพ์ท้ายใบแจ้งหนี้)<input class="inp" id="s_pay" maxlength="300" value="' + esc(boot.pay_note || '') + '" placeholder="เช่น ธ.กสิกร ชื่อบัญชี ... เลขที่ ..."></label>'
        + (partOn() ? '<label class="wide">บัญชีรับเงินของ 🦎 กันจิ้งจก (เว้นว่าง = ใช้บัญชีข้างบน)<input class="inp" id="s_pay2" maxlength="300" value="' + esc(boot.pay_note_goods || '') + '"></label>' : '') + '</div><button class="btn main" style="margin-top:12px" onclick="saveSet()">💾 บันทึก</button></div>'
        + '<div class="card"><h2>👤 ให้พนักงานคีย์บิล</h2><p class="sub">ไปที่ <a href="user_management.html">จัดการสมาชิกและสิทธิ์</a> → ติ๊กหน้า "บัญชีร้านชินวัฒน์" · ถ้าให้ยกเลิกบิล/ออกใบลดหนี้ได้ด้วย ติ๊กอีกช่อง · พนักงานไม่เห็นกำไร ยอดขายให้ CGA รายงานภาษี และหน้าตั้งค่า</p></div>'
        + '<div class="card"><h2>🕘 ประวัติการทำรายการ</h2><div id="log" class="small muted">กำลังโหลด...</div></div>';
}
function saveSet() { const g = k => $('s_' + k).value.trim(), two = $('s_pay2') ? { pay_note_goods: g('pay2') } : {}; act(() => call('rpc_cwb_settings_save', { p: { ...two, seller: { name: g('name'), tax_id: g('tax_id'), branch: g('branch'), phone: g('phone'), address: g('address') }, pay_note: g('pay') } }), 'บันทึกแล้ว', async () => { await reboot(); render(); }); }
async function loadLog() {
    try { const a = await call('rpc_cwb_log', { p_limit: 100 }), e = $('log'); if (!e) return;
        e.innerHTML = a.length ? a.map(l => '<div style="padding:4px 0;border-bottom:1px solid var(--grid)">' + esc(new Date(l.at).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' })) + ' · ' + esc(l.by_name) + ' · ' + esc(l.action) + ' <b>' + esc(l.ref || '') + '</b> ' + esc(l.detail || '') + '</div>').join('') : 'ยังไม่มี';
    } catch (e) { const x = $('log'); if (x) x.textContent = '❌ ' + errText(e); }
}

window.addEventListener('beforeunload', e => { if (busy || (sf && sf.dirty) || (pf && pf.dirty)) { e.preventDefault(); e.returnValue = ''; } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('ov').classList.contains('on') && !busy) { if (peBack && $('e_name')) partyDone(); else closeOv(); } });
// 📥 หน้าลงบิลซื้อ (bill_inbox.html) ส่งบิลออกชื่อร้านมาให้ — คัดลอกรูปเข้ากองแล้ว + ตารางแบบไฟล์ Excel · เปิดเป็นไฟล์นำเข้า ให้คนตรวจแล้วบันทึกเอง
async function impHandoff() {
    let h = null; try { h = JSON.parse(localStorage.getItem('chw_handoff_v1') || 'null'); } catch (e) { h = null; }
    if (!h || !Array.isArray(h.rows) || !(Date.now() - h.at < 864e5) || !boot) return;
    localStorage.removeItem('chw_handoff_v1');
    let d = null; lockUi(true); hold('⏳ กำลังเปิดบิลจากหน้าลงบิล...');
    try {
        await within(impLib(), 45000, 'โหลดตัวอ่าน Excel ไม่สำเร็จ เช็คเน็ตแล้วลองใหม่');
        d = impRead({ SheetNames: ['บิลซื้อ'], Sheets: { 'บิลซื้อ': XLSX.utils.aoa_to_sheet(h.rows) } }); d.name = String(h.name || 'บิลจากหน้าลงบิล'); d.batch = String(h.batch || '');
        d.bills.forEach(impForm); await impCheck(d);
    } catch (e) { d = null; alert('❌ เปิดบิลจากหน้าลงบิลไม่สำเร็จ: ' + errText(e)); }
    lockUi(false); $('msg').style.display = 'none'; if (!d) return;
    imp = d; tab = 'buy'; sf = pf = null; drawTabs(); await load(); if ($('impBox')) $('impBox').scrollIntoView({ block: 'nearest' });
}
window.addEventListener('auth-ready', () => {
    db = window.auth && window.auth.supabase;
    if (!db) { $('box').innerHTML = '<div class="card empty">❌ เชื่อมต่อฐานข้อมูลไม่ได้</div>'; return; }
    start().then(impHandoff);
});
