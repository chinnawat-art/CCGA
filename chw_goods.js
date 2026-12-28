// 📦 ซื้อวัสดุเข้าสต็อก ในหน้า 🤝 ซื้อจากร้านชินวัฒน์ (เจ้าของสั่ง 28/12/2569) · ใช้ตัวแปร/ตัวช่วยของ chw_purchase.html
// บิลแยกจากงานบาน เดือนละใบ (POCWM- / CWM-) · บันทึกแล้วของเข้าสต็อก CGA + ทุนเปลี่ยนตามบิล (ก่อน VAT)
let gf = null, gItems = null, gErr = '';
const G_FIRST = 'พลาสติกกันจิ้งจก';   // ตัวที่ซื้อประจำ ขึ้นให้ก่อน · ราคาที่ตกลงกัน 15 บาท/ชุด

function isGoods(l) { return !!l && l.part === 'goods'; }
function goodsEmpty(p) { return isGoods(p) && p.status === 'open' && !num(p.totals && p.totals.lines); }   // ลบรายการจนหมดใบ = ไม่ต้องโชว์
function gItem(id) { return (gItems || []).find(x => x.id === id) || null; }
function gLine(id) {
    const x = gItem(id);
    return { id: id || '', code: '', qty: '', price: !x ? '' : x.last != null ? String(incVat(x.last)) : x.c === G_FIRST ? '15' : '', stock: x && (x.got || []).length ? null : true };
}
function openGoods() {
    if (!gf) gf = { key: uuid(), date: todayBkk(), note: '', lines: [] };   // ปิดไปแล้วเปิดใหม่ = ที่พิมพ์ค้างไว้ยังอยู่
    gItems = null; gErr = '';
    drawGoods();
    $id('ov').classList.add('on');
    document.body.style.overflow = 'hidden';
    loadGoods();
}
function loadGoods() {
    call('rpc_chw_goods_items').then(d => {
        gItems = d || [];
        if (!gf) return;
        if (!gf.lines.length) { const g = gItems.find(x => x.c === G_FIRST); gf.lines.push(gLine(g ? g.id : '')); }
        gf.lines = gf.lines.filter(l => !l.id || gItem(l.id));
        if (!gf.lines.length) gf.lines.push(gLine(''));
        drawGoods();
    }).catch(e => { gErr = e && (e.code === 'PGRST202' || /rpc_chw_goods/.test(e.message || '')) ? 'ยังไม่ได้ติดตั้งส่วนนี้ในฐานข้อมูล' : errText(e); drawGoods(); });
}
function drawGoods() {
    const vat = vatK() > 1;
    let h = '<div class="box"><button class="btn x" onclick="closeOff()">✕ ปิด</button><h2>📦 ซื้อวัสดุเข้าสต็อก</h2>'
        + '<div class="small muted" style="margin-bottom:10px">ของที่ CGA ซื้อจากร้านชินวัฒน์มาเก็บใช้ผลิต เช่น พลาสติกกันจิ้งจก · <b>ออกบิลแยกจากงานบาน เดือนละใบ</b></div>';
    if (gErr) h += '<div class="card empty">❌ ' + esc(gErr) + ' <button class="btn sm" onclick="gErr=\'\';drawGoods();loadGoods()">ลองใหม่</button></div>';
    else if (!gItems) h += '<div class="card empty">กำลังโหลดรายการวัสดุ...</div>';
    else {
        h += '<div class="form"><label>วันที่ซื้อ<input class="inp" type="date" id="gDate" value="' + esc(gf.date) + '" min="' + esc(ymd(data.settings && data.settings.start_date).slice(0, 8) + '01') + '" max="' + todayBkk() + '" onchange="gf.date=this.value;goodsMonthNote()"></label>'
            + '<label style="grid-column:span 2">หมายเหตุ (ไม่ใส่ก็ได้)<input class="inp" maxlength="200" value="' + esc(gf.note) + '" placeholder="เช่น เลขที่ใบส่งของ" oninput="gf.note=this.value"></label></div>'
            + '<div class="small" id="gMonth" style="color:var(--cw-warn);margin:6px 0 10px"></div>'
            + '<div class="ln h"><span>วัสดุ</span><span class="r">จำนวน</span><span>หน่วย</span><span class="r">ราคา/หน่วย' + (vat ? '<br>(รวม VAT)' : '') + '</span><span class="r">รวม</span><span></span></div><div id="gLines"></div>'
            + '<div class="row"><button class="btn sm" onclick="gf.lines.push(gLine(\'\'));drawGoodsLines()">➕ เพิ่มวัสดุอีกตัว</button></div>'
            + '<div class="offSum" id="gSum"></div>'
            + '<ul class="notes" style="margin:8px 0 12px">'
            + (vat ? '<li><b>ใส่ราคารวม VAT</b> = ราคาที่จ่ายจริง · ทุนในระบบเก็บก่อน VAT ระบบแยกให้เอง</li>' : '')
            + '<li>บันทึกแล้ว <b>ของเข้าสต็อกและทุนเปลี่ยนให้เลย</b> ไม่ต้องไปรับเข้าที่หน้าสต็อกซ้ำ</li>'
            + '<li>ลงผิด: ยังไม่ออกบิลกดลบได้ (สต็อกกับทุนย้อนให้) · ออกบิลแล้วใช้ ↩️ คืนของ</li></ul>'
            + '<div class="row"><button class="btn main" id="gSave" onclick="saveGoods()">💾 บันทึก</button></div>';
    }
    $id('ov').innerHTML = h + '</div>';
    if (gItems && !gErr) { drawGoodsLines(); goodsMonthNote(); }
}
function goodsMonthNote() {
    const p = (data.pos || []).find(x => isGoods(x) && ymd(x.month).slice(0, 7) === String(gf.date).slice(0, 7));
    $id('gMonth').textContent = p && p.status === 'billed' ? '⚠️ บิลวัสดุของเดือนนั้นออกไปแล้ว — รายการนี้จะไปอยู่ในบิลวัสดุใบถัดไป' : p ? 'เข้าใบ ' + p.po_no + ' ที่รอออกบิล' : '';
}
function drawGoodsLines() {
    const opt = (x, sel) => '<option value="' + x.id + '"' + (sel === x.id ? ' selected' : '') + '>' + esc(x.n) + ' (เหลือ ' + num(x.q).toLocaleString('th-TH') + ' ' + esc(x.u) + ')</option>';
    const often = gItems.filter(x => x.last != null || x.c === G_FIRST), rest = gItems.filter(x => !often.includes(x));
    $id('gLines').innerHTML = gf.lines.map((l, i) => {
        const x = gItem(l.id);
        return '<div class="ln"><div class="it"><select class="inp" style="width:100%" aria-label="วัสดุ" onchange="pickGoods(' + i + ',this.value)"><option value="">— เลือกวัสดุ —</option>'
            + (often.length ? '<optgroup label="ซื้อจากร้านนี้">' + often.map(o => opt(o, l.id)).join('') + '</optgroup>' : '')
            + '<optgroup label="วัสดุในคลังทั้งหมด">' + rest.map(o => opt(o, l.id)).join('') + '</optgroup></select></div>'
            + '<input class="inp r" inputmode="numeric" aria-label="จำนวน" placeholder="จำนวน" value="' + esc(l.qty) + '" oninput="gf.lines[' + i + '].qty=this.value;goodsAmt(' + i + ')">'
            + '<input class="inp" aria-label="หน่วย" readonly tabindex="-1" value="' + esc(x ? x.u : '') + '">'
            + '<input class="inp r" inputmode="decimal" aria-label="ราคาต่อหน่วย" placeholder="ราคา" value="' + esc(l.price) + '" oninput="gf.lines[' + i + '].price=this.value;goodsAmt(' + i + ')">'
            + '<div class="amt" id="gA' + i + '"></div><button class="btn sm danger del" title="เอาแถวนี้ออก" onclick="gf.lines.splice(' + i + ',1);if(!gf.lines.length)gf.lines.push(gLine(\'\'));drawGoodsLines()">🗑</button>'
            + '<div class="gInfo" id="gI' + i + '"></div></div>';
    }).join('');
    gf.lines.forEach((l, i) => goodsAmt(i));
}
function pickGoods(i, id) {
    if (id && gf.lines.some((x, k) => k !== i && x.id === id)) { alert('วัสดุตัวนี้ใส่ไว้แล้ว — แก้จำนวนที่แถวเดิม'); drawGoodsLines(); return; }
    gf.lines[i] = Object.assign(gLine(id), { qty: gf.lines[i].qty });
    drawGoodsLines();
}
function goodsAmt(i) {
    const l = gf.lines[i], x = gItem(l.id), a = lnAmt(l), q = /^\d{1,6}$/.test(cleanNum(l.qty)) ? Number(cleanNum(l.qty)) : 0;
    $id('gA' + i).textContent = a != null ? money2(a) : '-';
    let h = '';
    if (x) {
        const net = lnNet(l), got = x.got || [];
        if (got.length) h += '<div class="gGot"><b>⚠️ 14 วันนี้มีคนรับเข้าเองแล้ว</b> ' + got.slice(0, 3).map(g => '+' + num(g.q).toLocaleString('th-TH') + ' เมื่อ ' + thDate(g.at, true) + (g.by ? ' (' + esc(g.by) + ')' : '')).join(' · ')
            + '<div class="row" style="margin-top:6px"><button class="btn sm' + (l.stock === false ? ' main' : '') + '" onclick="gf.lines[' + i + '].stock=false;goodsAmt(' + i + ')">ของชุดเดียวกัน — ไม่เพิ่มสต็อกซ้ำ</button>'
            + '<button class="btn sm' + (l.stock === true ? ' main' : '') + '" onclick="gf.lines[' + i + '].stock=true;goodsAmt(' + i + ')">คนละชุด — เพิ่มสต็อก</button></div></div>';
        h += 'สต็อก ' + num(x.q).toLocaleString('th-TH') + (l.stock && q ? ' → <b>' + (num(x.q) + q).toLocaleString('th-TH') + '</b>' : '') + ' ' + esc(x.u) + (l.stock === false ? ' (ไม่เปลี่ยน)' : '')
            + ' · ทุน' + (vatK() > 1 ? 'ก่อน VAT ' : ' ') + (x.cost == null ? 'ยังไม่มี' : money2(x.cost)) + (PRICE_RE.test(net) && Number(net) !== num(x.cost) ? ' → <b>' + money2(net) + '</b>' : '');
    }
    $id('gI' + i).innerHTML = h;
    const t = offTotals(gf.lines), gap = add2(t.total, -t.typed);
    $id('gSum').innerHTML = t.rate ? 'รวมทั้งสิ้น (รวม VAT แล้ว) <b>' + baht(t.total, true) + '</b><br><span class="small muted">ก่อน VAT ' + money2(t.sub) + ' · VAT ' + t.rate + '% ' + money2(t.vat)
        + (Math.abs(gap) > 0.004 ? ' · ต่างจากที่พิมพ์ ' + money2(Math.abs(gap)) + ' เพราะปัดเศษสตางค์ต่อหน่วย' : '') + '</span>' : 'รวม <b>' + baht(t.sub, true) + '</b>';
}
async function saveGoods() {
    if (busy) return;
    const ls = gf.lines.filter(l => l.id || cleanNum(l.qty) !== '');
    if (!gf.date) { alert('เลือกวันที่ซื้อ'); return; }
    if (!ls.length) { alert('เลือกวัสดุอย่างน้อย 1 รายการ'); return; }
    for (const l of ls) {
        const x = gItem(l.id), q = cleanNum(l.qty), p = cleanNum(l.price);
        if (!x) { alert('มีแถวที่ยังไม่ได้เลือกวัสดุ'); return; }
        if (!/^\d{1,6}$/.test(q) || !Number(q)) { alert('ใส่จำนวนของ "' + x.n + '" เป็นเลขเต็ม'); return; }
        if (!PRICE_RE.test(p) || !exVat(Number(p))) { alert('ใส่ราคาต่อหน่วยของ "' + x.n + '" (ทศนิยมไม่เกิน 2 ตำแหน่ง)'); return; }
        if (l.stock == null) { alert('"' + x.n + '" มีคนรับเข้าเองไปแล้ว\nเลือกก่อนว่าเป็นของชุดเดียวกัน หรือคนละชุด'); return; }
    }
    const tot = offTotals(ls);
    if (!confirm('บันทึกซื้อวัสดุจากร้านชินวัฒน์ วันที่ ' + thDate(gf.date) + '\n\n'
        + ls.map(l => { const x = gItem(l.id); return '• ' + x.n + ' ' + num(cleanNum(l.qty)).toLocaleString('th-TH') + ' ' + x.u + ' × ' + cleanNum(l.price) + (l.stock ? '\n   เข้าสต็อกให้เลย' : '\n   ไม่เพิ่มสต็อก (รับเข้าไปแล้ว)'); }).join('\n')
        + '\n\nรวมทั้งสิ้น ' + baht(tot.total, true) + (tot.rate ? ' (รวม VAT แล้ว)' : '') + '\nเข้าบิลวัสดุ แยกจากงานบาน')) return;
    const btn = $id('gSave');
    busy = true; btn.disabled = true; btn.textContent = 'กำลังบันทึก...';
    try {
        const r = await call('rpc_chw_goods_add', { p: { client_key: gf.key, date: gf.date, note: gf.note.trim(),
            lines: ls.map(l => ({ item_id: l.id, qty: cleanNum(l.qty), price: lnNet(l), stock: l.stock })) } });
        month = gf.date.slice(0, 8) + '01'; gf = null; offFilter = ''; typeFilter = ''; search = '';
        closeOff();
        if (r.repeat) alert('รายการชุดนี้บันทึกไปแล้วก่อนหน้านี้ (สัญญาณหลุดตอนตอบกลับ) — ดูในรายการได้เลย');
        else toast('บันทึกแล้ว · สต็อกและทุนอัปเดตแล้ว');
        await load(true).catch(e => alert('บันทึกแล้ว แต่โหลดหน้าใหม่ไม่สำเร็จ — กดรีเฟรช\n' + errText(e)));
    } catch (e) {
        alert('❌ บันทึกไม่สำเร็จ: ' + errText(e) + '\n(ที่พิมพ์ไว้ยังอยู่ กดบันทึกใหม่ได้ ไม่ซ้ำ)');
        btn.disabled = false; btn.textContent = '💾 บันทึก';
    } finally { busy = false; }
}
