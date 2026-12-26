// 💹 แท็บกำไร ในหน้า 🤝 ซื้อจากร้านชินวัฒน์ (เจ้าของสั่ง 26/12/2569) · ใช้ตัวแปร/ตัวช่วยของ chw_purchase.html
// ยังไม่รัน chw-profit-20261226.sql = แท็บนี้ไม่ขึ้น หน้าเดิมทำงานปกติ
let pf = null, pfType = 'ANWD', pfVar = '';
const PF_VAT = 1.07;   // CGA จด VAT 7% (คนละตัวกับ VAT ของร้านในแท็บตั้งค่า)
const PF_VARS = [['', 'บานเปล่า'], ['-N', 'มีมุ้ง'], ['-L', 'มีลาย'], ['-NL', 'มีมุ้ง + ลาย']];
const PF_XLSX = ['https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js', 'sha512-r22gChDnGvBylk90+2e/ycr3RVrDi8DIOkIGNhJlKfuyQM4tIRAI062MaV8sfjQKYVGjOBaZBOA87z+IhZE9DA=='];

function pfR(v) { return Math.round((v + Number.EPSILON) * 100) / 100; }
// ต่อ 1 หน่วย: sale = ราคาขายรวม VAT · buy = ราคาซื้อก่อน VAT · cost = ทุนร้าน · fee = %
function pfCalc(sale, buy, cost, fee) {
    const net = sale == null ? null : pfR(sale / PF_VAT), cut = net == null ? null : pfR(net * num(fee) / 100);
    return { net, cut, cga: net == null || buy == null ? null : pfR(net - cut - buy), shop: buy == null || cost == null ? null : pfR(buy - cost) };
}
async function pfLoad(refresh) {
    const had = !!pf;
    try { pf = await call('rpc_chw_profit', refresh ? { p_refresh: refresh } : {}); }
    catch (e) {
        pf = null;
        if (!(e && (e.code === 'PGRST202' || /rpc_chw_profit/.test(e.message || '')))) toast('⚠️ โหลดแท็บกำไรไม่สำเร็จ: ' + errText(e));
        if (tab === 'profit') { tab = 'lines'; render(); }
        return;
    }
    if (tab === 'profit' || !had) render();   // แท็บอื่นไม่วาดซ้ำ กันช่องที่กำลังพิมพ์หาย
}
function pfPct(v, base) { return v == null || !base ? '' : (v / base * 100).toFixed(1) + '%'; }
function pfAmt(v, base) {
    if (v == null) return '<span class="muted">-</span>';
    return '<b class="' + (v < -0.004 ? 'neg' : '') + '">' + baht(Math.round(v)) + '</b>' + (base ? '<div class="small muted">' + pfPct(v, base) + '</div>' : '');
}
// รายการของเดือน (ตัดที่คืนครบ/ตัดออกแล้ว) พร้อมกำไร
function pfRows(m) {
    const by = {}; (data.lines || []).forEach(l => { by[l.id] = l; });
    return ((pf && pf.lines) || []).filter(x => by[x.id] && num(x.q) > 0 && ymd(by[x.id].month) === m).map(x => {
        const l = by[x.id], q = num(x.q), buy = l.unit_price == null ? null : num(l.unit_price);
        const u = pfCalc(x.sale == null ? null : num(x.sale), buy, x.cost == null ? null : num(x.cost), x.fee);
        const real = x.fee_real != null && x.sale != null ? pfCalc(num(x.sale), buy, null, x.fee_real).cga : null;
        return { l, x, q, buy, u, real, net: u.net == null ? null : pfR(u.net * q), cut: u.cut == null ? null : pfR(u.cut * q), cga: u.cga == null ? null : pfR(u.cga * q), shop: u.shop == null ? null : pfR(u.shop * q) };
    });
}
function pfSum(rows) {
    const add = (ls, f) => ls.reduce((s, r) => pfR(s + f(r)), 0), c = rows.filter(r => r.cga != null), s = rows.filter(r => r.shop != null);
    const fr = c.filter(r => r.real != null);
    return { c, s, sale: add(c, r => num(r.x.sale) * r.q), net: add(c, r => r.net), cut: add(c, r => r.cut), buyC: add(c, r => r.buy * r.q), cga: add(c, r => r.cga),
             buyS: add(s, r => r.buy * r.q), cost: add(s, r => num(r.x.cost) * r.q), shop: add(s, r => r.shop),
             fr, frCga: add(fr, r => r.cga), frReal: add(fr, r => r.real * r.q), noCost: rows.length - s.length,
             noSale: rows.filter(r => r.cga == null && r.x.sale_by !== 'cancel').length, cancel: rows.filter(r => r.x.sale_by === 'cancel').length, table: rows.filter(r => r.x.sale_by === 'table').length };
}
function renderProfit() {
    if (!pf) return '<div class="card empty">กำลังโหลด...</div>';
    const months = [...new Set((data.lines || []).map(l => ymd(l.month)).concat([ymd(data.now_month)]))].sort().reverse();
    if (!months.includes(month)) month = months[0];
    const rows = pfRows(month), t = pfSum(rows), all = pfR(t.cga + t.shop);
    let h = '<div class="chips">' + months.map(m => '<button class="btn' + (m === month ? ' on' : '') + '" onclick="setMonth(\'' + m + '\')">' + esc(thMonth(m, true)) + '</button>').join('') + '</div>';
    const fig = (label, v, sub, big) => '<div><span>' + label + '</span><b' + (v < -0.004 ? ' class="neg"' : '') + (big ? ' style="font-size:1.35rem"' : '') + '>' + baht(Math.round(v)) + '</b>' + (sub ? ' <span style="display:inline">' + sub + '</span>' : '') + '</div>';
    h += '<div class="card"><h2>💹 กำไร ' + esc(thMonth(month)) + (month === ymd(data.now_month) ? ' <span class="pill warn">ยังไม่จบเดือน</span>' : '') + '</h2>'
        + '<div class="figs">' + fig('CGA กำไร', t.cga, pfPct(t.cga, t.net), true) + fig('ร้านชินวัฒน์กำไร', t.shop, pfPct(t.shop, t.buyS), true) + fig('รวมสองร้าน', all, '', true) + '</div>'
        + '<div class="small muted" style="line-height:1.8">CGA: ขาย ' + baht(Math.round(t.sale)) + ' → ถอด VAT เหลือ ' + baht(Math.round(t.net)) + ' − ค่าธรรมเนียม ' + baht(Math.round(t.cut)) + ' − จ่ายร้าน ' + baht(Math.round(t.buyC)) + ' (ก่อน VAT)'
        + '<br>ร้าน: ขายให้ CGA ' + baht(Math.round(t.buyS)) + ' (ก่อน VAT) − ทุน ' + baht(Math.round(t.cost)) + '</div>';
    const w = [];
    if (t.table) w.push('<b>' + t.table + ' รายการยังใช้ราคาตั้ง</b> ไม่ใช่ราคาที่ขายได้จริง — ใส่ไฟล์ออเดอร์ Shopee หรือพิมพ์ราคาในตาราง');
    if (t.noSale) w.push('<b>' + t.noSale + ' รายการยังไม่มีราคาขาย</b> — ยังไม่นับใน CGA กำไร');
    if (t.noCost) w.push('<b>' + t.noCost + ' รายการไม่มีทุนร้าน</b> — ยังไม่นับในกำไรร้าน');
    if (t.cancel) w.push(t.cancel + ' รายการยกเลิก/ตีกลับ — ไม่นับใน CGA กำไร (ของยังเป็นของ CGA)');
    if (t.fr.length) w.push('ตามไฟล์ Shopee หักจริงเฉลี่ย ' + (t.fr.reduce((s, r) => s + num(r.x.fee_real) * r.net, 0) / t.fr.reduce((s, r) => s + r.net, 0)).toFixed(1) + '% (' + t.fr.length + ' รายการ) — ถ้าคิดตามนั้น CGA กำไรจาก ' + baht(Math.round(t.frCga)) + ' เป็น <b>' + baht(Math.round(t.frReal)) + '</b>');
    if (w.length) h += '<ul class="notes" style="margin-top:8px">' + w.map(x => '<li>' + x + '</li>').join('') + '</ul>';
    h += '<div class="row" style="margin-top:10px"><button class="btn main" onclick="document.getElementById(\'pfFile\').click()">📂 ใส่ไฟล์ออเดอร์ Shopee</button>'
        + '<input type="file" id="pfFile" accept=".xlsx,.xls" multiple hidden onchange="pfFiles(this)">'
        + (rows.some(r => billed(r.l)) ? '<button class="btn" onclick="pfRefresh()" title="เดือนที่ออกบิลแล้ว ระบบจำทุนและราคาตั้งไว้">↻ คิดเดือนนี้ใหม่ด้วยค่าปัจจุบัน</button>' : '') + '</div></div>';

    if (rows.length) {
        h += '<div class="card"><div class="tblWrap"><table class="t cards"><thead><tr><th>วันที่</th><th>สินค้า</th><th class="n">จำนวน</th><th class="n">ราคาขาย/หน่วย<div class="small">รวม VAT</div></th>'
            + '<th class="n">ซื้อจากร้าน<div class="small">' + vatTxt() + '</div></th><th class="n">CGA กำไร</th><th class="n">ทุนร้าน</th><th class="n">ร้านกำไร</th></tr></thead><tbody>'
            + rows.map(r => {
                const by = r.x.sale_by, l = r.l;
                const src = by === 'cancel' ? '<span class="pill bad">' + esc(l.status || 'ยกเลิก') + '</span>' : by === 'table' ? '<span class="pill warn">ราคาตั้ง</span>' : by === 'order' ? '<span class="pill">ราคาในใบ</span>'
                    : by === 'ไฟล์ Shopee' ? '<span class="pill ok">📂 ไฟล์ Shopee</span>' : by ? '<span class="pill ok">✏️ พิมพ์เอง</span>' : '';
                const undo = by && !['cancel', 'table', 'order'].includes(by) ? ' <a href="#" class="small" onclick="pfSale(' + l.id + ',null);return false">↺</a>' : '';
                return '<tr><td>' + esc(thDate(l.event_at)) + '</td><td>' + esc(l.product_name || '') + '<div class="code">' + esc(l.product_code) + '</div>'
                    + '<div class="code">' + esc(l.source === 'order' ? [l.platform, l.order_number].filter(Boolean).join(' ') : '🛍️ ' + (l.purpose || 'ซื้อนอกแพลตฟอร์ม')) + '</div></td>'
                    + '<td class="n" data-l="จำนวน">' + qtyTxt(r.q) + ' ' + esc(unitOf(l)) + '</td>'
                    + '<td class="n" data-l="ราคาขาย/หน่วย">' + (by === 'cancel' ? src : '<span class="pwrap"><input class="inp price" inputmode="decimal" value="' + (r.x.sale == null ? '' : num(r.x.sale)) + '" placeholder="ใส่ราคาขาย" oninput="this.parentNode.classList.add(\'dirty\')" onkeydown="if(event.key===\'Enter\')pfSale(' + l.id + ',this)">'
                        + '<button class="btn sm ok" onclick="pfSale(' + l.id + ',this.previousElementSibling)">✓</button></span><div>' + src + undo + '</div>') + '</td>'
                    + '<td class="n" data-l="ซื้อจากร้าน">' + (r.buy == null ? '<span class="pill warn">ยังไม่มี</span>' : baht(incVat(mul2(r.q, r.buy)))) + '</td>'
                    + '<td class="n" data-l="CGA กำไร">' + pfAmt(r.cga, r.net) + (r.real != null ? '<div class="small muted">หักจริง ' + num(r.x.fee_real) + '% = ' + baht(Math.round(r.real * r.q)) + '</div>' : '') + '</td>'
                    + '<td class="n" data-l="ทุนร้าน">' + (r.x.cost == null ? '<span class="muted">-</span>' : baht(Math.round(num(r.x.cost) * r.q))) + '</td>'
                    + '<td class="n" data-l="ร้านกำไร">' + pfAmt(r.shop, r.buy == null ? 0 : r.buy * r.q) + '</td></tr>';
            }).join('') + '</tbody></table></div></div>';
    } else h += '<div class="card empty">ไม่มีรายการในเดือนนี้</div>';
    return h + pfSizes();
}
// ราคาซื้อของขนาดนั้น (ถอยหาแบบเดียวกับฐานข้อมูล)
function pfBuy(k, v) {
    for (const s of v === '-NL' ? ['-NL', '-N', ''] : v ? [v, ''] : ['']) { const p = priceOfKey(k + s); if (p != null) return p; }
    return null;
}
function pfSizes() {
    const refs = {}; (pf.refs || []).forEach(r => { refs[r.k] = r; });
    const types = Object.keys(TYPE).filter(k => (data.models || []).some(m => m.key.startsWith(k + '-'))); if (!types.length) return ''; if (!types.includes(pfType)) pfType = types[0];
    const vars = PF_VARS.filter(v => pfType !== 'FXWD' || !/N/.test(v[0])); if (!vars.some(v => v[0] === pfVar)) pfVar = '';
    const chip = (on, label, js) => '<button class="btn' + (on ? ' on' : '') + '" onclick="' + js + ';render()">' + esc(label) + '</button>';
    let h = '<div class="card"><h2>📐 กำไรต่อบาน แยกตามขนาด</h2>'
        + '<div class="row" style="margin-bottom:10px"><span class="small muted">ค่าธรรมเนียมแพลตฟอร์ม (จากราคาขายรวม VAT)</span><span class="pwrap"><input class="inp price" style="width:70px" inputmode="decimal" value="' + num(pf.fee) + '" oninput="this.parentNode.classList.add(\'dirty\')" onkeydown="if(event.key===\'Enter\')pfFee(this)">%'
        + '<button class="btn sm ok" onclick="pfFee(this.previousElementSibling)">✓</button></span></div>'
        + '<div class="chips">' + types.map(k => chip(pfType === k, TYPE[k].replace(/ \(.*/, ''), "pfType='" + k + "'")).join('') + '</div>'
        + '<div class="chips">' + vars.map(v => chip(pfVar === v[0], v[1], "pfVar='" + v[0] + "'")).join('') + '</div>'
        + '<div class="tblWrap"><table class="t cards"><thead><tr><th>ขนาด</th><th class="n">ราคาตั้งขาย<div class="small">รวม VAT</div></th><th class="n">ซื้อจากร้าน<div class="small">' + vatTxt() + '</div></th><th class="n">CGA กำไร</th>'
        + '<th class="n">ทุนร้าน</th><th class="n">ร้านกำไร</th><th class="n">รวมสองร้าน</th></tr></thead><tbody>';
    const box = (k, f, v) => '<span class="pwrap"><input class="inp price" inputmode="decimal" value="' + (v == null ? '' : num(v)) + '" placeholder="ยังไม่มี" oninput="this.parentNode.classList.add(\'dirty\')" onkeydown="if(event.key===\'Enter\')pfRef(\'' + k + '\',\'' + f + '\',this)">'
        + '<button class="btn sm ok" onclick="pfRef(\'' + k + '\',\'' + f + '\',this.previousElementSibling)">✓</button></span>';
    (data.models || []).filter(m => m.key.startsWith(pfType + '-') && (m.net || !/N/.test(pfVar))).forEach(m => {
        const k = m.key + pfVar, r = refs[k] || {}, buy = pfBuy(m.key, pfVar), u = pfCalc(r.s == null ? null : num(r.s), buy, r.c == null ? null : num(r.c), pf.fee);
        h += '<tr><td>' + esc(sizeOf(m.key)) + '</td><td class="n" data-l="ราคาตั้งขาย">' + box(k, 'sale', r.s) + '</td><td class="n" data-l="ซื้อจากร้าน">' + (buy == null ? '-' : baht(incVat(buy))) + '</td>'
            + '<td class="n" data-l="CGA กำไร">' + pfAmt(u.cga, u.net) + '</td><td class="n" data-l="ทุนร้าน">' + box(k, 'cost', r.c) + '</td><td class="n" data-l="ร้านกำไร">' + pfAmt(u.shop, buy) + '</td>'
            + '<td class="n" data-l="รวมสองร้าน">' + (u.cga == null || u.shop == null ? '<span class="muted">-</span>' : pfAmt(pfR(u.cga + u.shop), u.net)) + '</td></tr>';
    });
    return h + '</tbody></table></div><ul class="notes" style="margin-top:10px">'
        + '<li>CGA กำไร = ราคาขายถอด VAT − ค่าธรรมเนียม − ราคาซื้อจากร้านก่อน VAT · ขายนอกแพลตฟอร์มไม่หักค่าธรรมเนียม</li>'
        + '<li>ร้านกำไร = ราคาซื้อจากร้านก่อน VAT − ทุนร้าน (วัสดุ + ค่าแรง)</li>'
        + '<li>ยังไม่หักค่าแพ็ก ค่าส่ง ค่าโฆษณา และรายจ่ายโรงงาน</li>'
        + '<li>แก้ราคาตั้งหรือทุนตรงนี้ → เดือนที่ยังไม่ออกบิลคิดใหม่ทันที · เดือนที่ออกบิลแล้วไม่เปลี่ยน (กด ↻ ถ้าอยากให้คิดใหม่)</li></ul></div>';
}
function pfNum(inp) { try { return parsePrice(inp.value); } catch (e) { alert('❌ ' + e.message); return undefined; } }
function pfSale(id, inp) {
    const v = inp ? pfNum(inp) : null; if (v === undefined) return;
    act(() => call('rpc_chw_sale_set', { p: { file: false, rows: [{ id, price: v }] } }), v == null ? 'กลับไปใช้ราคาตั้งแล้ว' : 'บันทึกราคาขายแล้ว');
}
function pfRef(k, f, inp) {
    const v = pfNum(inp); if (v === undefined) return;
    act(() => call('rpc_chw_profit_ref', { p: { key: k, field: f, value: v } }), (f === 'cost' ? 'บันทึกทุนร้าน ' : 'บันทึกราคาตั้ง ') + k + ' แล้ว');
}
function pfFee(inp) {
    const v = pfNum(inp); if (v === undefined) return;
    if (v == null) { alert('ใส่ % ค่าธรรมเนียม'); return; }
    act(() => call('rpc_chw_profit_fee', { p_pct: v }), 'บันทึกค่าธรรมเนียม ' + v + '% แล้ว');
}
function pfRefresh() {
    if (!confirm('คิดกำไร ' + thMonth(month) + ' ใหม่ ด้วยทุนร้าน ราคาตั้ง และค่าธรรมเนียมปัจจุบัน?\n(ยอดบิลไม่เปลี่ยน)')) return;
    act(() => pfLoad(month), 'คิดใหม่แล้ว');
}

// ---------- 📂 ราคาจริงจากไฟล์ออเดอร์ Shopee (อ่านในเครื่อง ส่งเข้าระบบเฉพาะราคา) ----------
const pfTxt = v => String(v == null ? '' : v).trim(), pfN = v => { const n = parseFloat(String(v == null ? '' : v).replace(/[,\s฿]/g, '')); return isFinite(n) ? n : 0; };
// rows = แถวจากไฟล์ (array ของ array) → { เลขออเดอร์: [{code, name, q, unit, fee}] }
function pfParse(rows) {
    const hi = rows.findIndex(r => (r || []).some(c => pfTxt(c).replace(/^\*/, '') === 'หมายเลขคำสั่งซื้อ'));
    if (hi < 0) throw new Error('ไฟล์นี้ไม่ใช่ไฟล์ออเดอร์ Shopee (ไม่มีช่อง "หมายเลขคำสั่งซื้อ")');
    const head = rows[hi].map(c => pfTxt(c).replace(/^\*/, '')), at = n => head.findIndex(c => c === n || c.startsWith(n + ' ('));
    const C = { no: at('หมายเลขคำสั่งซื้อ'), sku: at('เลขอ้างอิง SKU'), name: at('ชื่อสินค้า'), q: at('จำนวน'), net: at('ราคาขายสุทธิ'), com: at('ค่าคอมมิชชั่น'), tf: at('Transaction Fee'), svc: at('ค่าบริการ') };
    if (C.net < 0 || C.q < 0) throw new Error('ไฟล์นี้ไม่มีช่อง "ราคาขายสุทธิ" — โหลดไฟล์ออเดอร์จาก Shopee ใหม่');
    const vch = ['โค้ดส่วนลดชำระโดยผู้ขาย', 'โค้ด Coins Cashback ชำระโดยผู้ขาย', 'ส่วนลด bundle deal ชำระโดยผู้ขาย'].map(at).filter(i => i >= 0);
    const by = {};
    rows.slice(hi + 1).forEach(r => { const no = pfTxt((r || [])[C.no]).toUpperCase(); if (no) (by[no] = by[no] || []).push(r); });
    const out = {};
    Object.keys(by).forEach(no => {
        const rs = by[no], g = (r, i) => i < 0 ? 0 : pfN(r[i]), tot = rs.reduce((s, r) => s + g(r, C.net), 0), off = vch.reduce((s, i) => s + g(rs[0], i), 0);   // ส่วนลดที่ร้านออก = ทั้งออเดอร์
        const base = tot - off, com = g(rs[0], C.com), fee = com > 0 && base > 0 ? pfR((com + g(rs[0], C.tf) + g(rs[0], C.svc)) / base * 100) : null;
        out[no] = rs.map(r => { const q = g(r, C.q) || 1, net = g(r, C.net); return { code: C.sku < 0 ? '' : pfTxt(r[C.sku]).toUpperCase(), name: C.name < 0 ? '' : pfTxt(r[C.name]), q, unit: tot > 0 ? pfR((net - off * net / tot) / q) : 0, fee: fee > 0 && fee < 100 ? fee : null }; });
    });
    return out;
}
// จับคู่กับรายการในหน้านี้: รหัสตรง → ออเดอร์นั้นมีของชิ้นเดียว → มีบานแบบนี้อยู่ชิ้นเดียวในออเดอร์ · ไม่แน่ใจ = ไม่ใส่
function pfMatch(orders, lines) {
    const kind = c => ({ ANWD: /กระทุ้ง|บานเปิด/, CMWD: /กระทุ้ง|บานเปิด/, FXWD: /ติดตาย|ปิดตาย|ช่องแสง|ฟิก/ })[typeOf(c)] || /$^/;
    const hit = [], miss = [];
    lines.forEach(l => {
        const no = pfTxt(l.order_number).toUpperCase(), rs = orders[no]; if (!rs) return;
        const mates = lines.filter(x => pfTxt(x.order_number).toUpperCase() === no), code = pfTxt(l.product_code).toUpperCase();
        let c = rs.filter(r => r.code === code);
        if (!c.length && rs.length === 1 && mates.length === 1) c = rs;
        if (!c.length && mates.length === 1) { c = rs.filter(r => kind(code).test(r.name) && !/^(ANWD|CMWD|FXWD)/.test(r.code)); if (c.length > 1) c = []; }
        const u = c.length ? c[0] : null;
        if (u && u.unit > 0 && c.every(x => Math.abs(x.unit - u.unit) < 0.011)) hit.push({ id: l.id, price: u.unit, fee: u.fee, l }); else miss.push(l);
    });
    return { hit, miss };
}
function pfLib() {
    return window.XLSX ? Promise.resolve() : new Promise((ok, bad) => {
        const s = document.createElement('script'), e = () => bad(new Error('โหลดตัวอ่าน Excel ไม่ได้ เช็คอินเทอร์เน็ต'));
        s.src = PF_XLSX[0]; s.integrity = PF_XLSX[1]; s.crossOrigin = 'anonymous'; s.onerror = e; s.onload = () => window.XLSX ? ok() : e(); document.head.appendChild(s);
    });
}
async function pfFiles(inp) {
    const fs = [...inp.files]; inp.value = ''; if (!fs.length || busy) return;
    try {
        toast('กำลังอ่านไฟล์...'); await pfLib();
        const orders = {};
        for (const f of fs) {
            const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
            try { Object.assign(orders, pfParse(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' }))); }
            catch (e) { throw new Error(f.name + ': ' + e.message); }
        }
        const ids = new Set(((pf && pf.lines) || []).map(x => x.id)), lines = (data.lines || []).filter(l => l.source === 'order' && !l.off && ids.has(l.id));
        const { hit, miss } = pfMatch(orders, lines);
        if (!hit.length) { alert('อ่านไฟล์แล้ว ' + Object.keys(orders).length + ' ออเดอร์ แต่ไม่ตรงกับรายการในหน้านี้' + (miss.length ? '\nเจอเลขออเดอร์ ' + miss.length + ' รายการแต่ดูไม่ออกว่าเป็นชิ้นไหน — พิมพ์ราคาเอง' : '\nเลือกช่วงวันที่ให้ครอบคลุมวันที่ลูกค้าสั่ง แล้วโหลดไฟล์ใหม่')); return; }
        const show = hit.slice(0, 12).map(h => '• ' + h.l.order_number + ' ' + h.l.product_code + ' = ' + baht(h.price)).join('\n');
        if (!confirm('เจอราคาขายจริง ' + hit.length + ' รายการ จาก ' + lines.length + ' รายการ\n\n' + show + (hit.length > 12 ? '\n… อีก ' + (hit.length - 12) + ' รายการ' : '') + (miss.length ? '\n\nดูไม่ออก ' + miss.length + ' รายการ (พิมพ์ราคาเอง): ' + miss.map(l => l.order_number).join(', ') : '') + '\n\nบันทึกไหม?')) return;
        let r = null;
        await act(async () => { r = await call('rpc_chw_sale_set', { p: { file: true, rows: hit.map(h => ({ id: h.id, price: h.price, fee: h.fee })) } }); });
        if (r) toast('บันทึกราคาจริง ' + r.saved + ' รายการแล้ว' + (r.kept ? ' · ไม่ทับที่พิมพ์เอง ' + r.kept + ' รายการ' : ''));
    } catch (e) { alert('❌ ' + errText(e)); }
}
