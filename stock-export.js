// ⬇️ ส่งออกรายงาน Excel ของหน้าจัดการสต็อก (เจ้าของสั่ง 26/12/2569 "ให้มีปุ่มส่งออกไฟล์ เพื่อนำไปส่งเป็นรายงาน")
//   📦 สต็อกวัสดุ   = ตามหมวด/จุด/คำค้น/ตัวกรองที่เลือกอยู่ ครบทุกหน้า · ดึงยอดล่าสุดจากฐานก่อนทำไฟล์
//   📥 รับเข้า / 📤 จ่ายออก = ตามช่วงวันที่ (ไม่ติดเพดาน 500 แถวของหน้าจอ) + แยกประเภทให้ เพราะประวัติมีการปรับยอดตามนับจริง
//       และแถวที่คืนแล้วปนอยู่เยอะ ถ้ารวมกันหมดจะดูเหมือนใช้ของมากกว่าจริง
//   อ่านอย่างเดียว ไม่แก้ข้อมูล · ไม่มีราคาทุน · ใช้ตัวแปร/ฟังก์ชันของ stock_management.js (ต้องโหลดหลังไฟล์นั้น)
(function () {
    'use strict';
    const LIB = ['https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js',
        'sha512-dlPw+ytv/6JyepmelABrgeYgHI0O+frEwgfnPdXDTOIZz+eDgfW07QXG02/O8COfivBdGNINy+Vex+lYmJ5rxw=='];
    const PAGE = 1000, MAX_ROWS = 30000, FONT = 'Tahoma';
    const CATS = [['general', 'อะไหล่'], ['glass', 'กระจก'], ['aluminum', 'อลูมิเนียม'], ['bar', 'เส้นอลูมิเนียม'], ['steel', 'โครงเหล็ก'],
        ['pack', 'วัสดุแพ็ก'], ['screw', 'สกรู/รีเวท'], ['seal', 'ซิลิโคน/กาว'], ['rubber', 'ยาง/อื่น ๆ']];
    const catName = c => (CATS.find(x => x[0] === c) || [c, c || '-'])[1];
    const catOrder = c => { const i = CATS.findIndex(x => x[0] === c); return i < 0 ? 99 : i; };
    const LEVEL = { zero: ['หมด', 'FFFECACA', 'FF991B1B'], low: ['ต่ำกว่าจุดเตือน', 'FFFEE2E2', 'FFB91C1C'], near: ['ใกล้หมด', 'FFFEF3C7', 'FF92400E'], ok: ['เพียงพอ', null, 'FF166534'] };
    // ประเภทของแถวประวัติ อ่านจากข้อความเหตุผลที่ระบบจดไว้ (ตัวแรกที่ตรง = ใช้ตัวนั้น)
    const KINDS = {
        out: [
            ['คืนแล้ว (ไม่ได้ใช้จริง)', /^คืนสต็อกแล้ว|^ตัดสต็อก \(ใบถูกยกเลิก/],
            ['ใช้ผลิต', /^ตัดสต็อกอัตโนมัติ|หยิบชิ้นจากชั้นแทนตัดสด|^ตัดสต็อก/],
            ['ปรับยอดให้ตรง', /^นับจริง|^ตรวจนับ|ปรับให้ตรง|^ปรับ|^แก้ที่ลงผิด|^รวมรหัส/],
            ['ของเสีย/ทดแทน', /^ของเสีย|เสียหาย|^ชิ้นทดแทน|ชำรุด/],
            ['ตัดเป็นขนาดอื่น', /^ตัด/],
            ['ขาย', /^ขาย/],
            ['เบิกออกอื่น ๆ', /./]],
        in: [
            ['คืนจากใบงาน', /^คืนสต็อก/],
            ['ปรับยอดให้ตรง', /^นับจริง|^ตรวจนับ|ปรับให้ตรง|^ปรับ|^แก้ที่ลงผิด|^รวมรหัส/],
            ['ได้จากตัด/ของตีกลับ', /^ได้จากตัด|^รับชิ้นตัด|♻️/],
            ['รับของเข้า', /^รับ/],
            ['อื่น ๆ', /./]]
    };
    const KIND_ORDER = { out: ['ใช้ผลิต', 'ขาย', 'เบิกออกอื่น ๆ', 'ของเสีย/ทดแทน', 'ตัดเป็นขนาดอื่น', 'ปรับยอดให้ตรง', 'ไม่ได้ระบุเหตุผล', 'คืนแล้ว (ไม่ได้ใช้จริง)'],
        in: ['รับของเข้า', 'ได้จากตัด/ของตีกลับ', 'คืนจากใบงาน', 'ปรับยอดให้ตรง', 'อื่น ๆ', 'ไม่ได้ระบุเหตุผล'] };
    const kindOf = (kind, reason) => { const r = String(reason || '').trim(); if (!r) return 'ไม่ได้ระบุเหตุผล'; return (KINDS[kind].find(k => k[1].test(r)) || KINDS[kind][KINDS[kind].length - 1])[0]; };

    const num = n => Number(n || 0).toLocaleString('th-TH');
    const $ = id => document.getElementById(id);
    const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
    const thDate = d => new Date(d + 'T12:00:00+07:00').toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: 'numeric' });
    const beDate = d => (Number(d.slice(0, 4)) + 543) + d.slice(4);
    const nowText = () => new Date().toLocaleDateString('th-TH', { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'long', year: 'numeric' })
        + ' เวลา ' + new Date().toLocaleTimeString('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false }) + ' น.';
    const who = v => String(v || '').replace(/@cgaalutech\.com/gi, '') || '-';
    // Excel ไม่มีเขตเวลา → เลื่อนเป็นเวลาไทยก่อนเขียน จะได้เห็นเวลาเดียวกับหน้าจอ
    const xlDate = iso => new Date(new Date(iso).getTime() + 7 * 3600 * 1000);

    let libWait = null, busy = false, cur = 'stock';
    function loadLib() {
        if (window.ExcelJS) return Promise.resolve();
        if (!libWait) libWait = new Promise((ok, no) => {
            const s = document.createElement('script');
            const bad = () => { s.remove(); libWait = null; no(new Error('โหลดตัวทำไฟล์ Excel ไม่ได้ เช็คอินเทอร์เน็ตแล้วกดใหม่')); };
            s.src = LIB[0]; s.integrity = LIB[1]; s.crossOrigin = 'anonymous'; s.onerror = bad; s.onload = () => window.ExcelJS ? ok() : bad();
            document.head.appendChild(s);
        });
        return libWait;
    }

    // ───── ส่วนประกอบไฟล์ ─────
    const line = { style: 'thin', color: { argb: 'FFCBD5E1' } }, BORDER = { top: line, left: line, bottom: line, right: line };
    function newBook() { const wb = new window.ExcelJS.Workbook(); wb.creator = 'CGA Alutech ERP'; wb.created = new Date(); return wb; }
    function addSheet(wb, name, title, subs, cols, landscape) {
        const ws = wb.addWorksheet(name, { pageSetup: { paperSize: 9, orientation: landscape ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
            margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.6, header: 0.3, footer: 0.3 } }, headerFooter: { oddFooter: '&L' + title.replace(/&/g, '&&') + '&Rหน้า &P / &N' } });
        ws.columns = cols.map(c => ({ width: c.w }));
        ws.views = [{ showGridLines: false }];   // ต้องมีมุมมองทุกแผ่น ไม่งั้น Excel ย่อความสูงแถวเอง หัวกระดาษซ้อนกัน
        const last = cols.length;
        [title].concat(subs).forEach((t, i) => {
            ws.mergeCells(i + 1, 1, i + 1, last);
            const c = ws.getCell(i + 1, 1); c.value = t; c.font = { name: FONT, size: i ? 10 : 15, bold: !i, color: { argb: i ? 'FF475569' : 'FF0F172A' } };
            c.alignment = { vertical: 'middle', wrapText: true }; ws.getRow(i + 1).height = i ? 17 : 26;
        });
        return ws;
    }
    function headRow(ws, cols) {
        const r = ws.addRow(cols.map(c => c.h)); r.height = 32;
        r.eachCell(c => { c.font = { name: FONT, size: 10, bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
            c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; c.border = BORDER; });
        return r.number;
    }
    function bodyRow(ws, cols, values, bold) {
        const r = ws.addRow(values);
        cols.forEach((col, i) => { const c = r.getCell(i + 1); c.font = { name: FONT, size: 10, bold: !!bold }; c.border = BORDER;
            c.alignment = { vertical: 'middle', horizontal: col.a || 'left', wrapText: !!col.wrap };
            if (col.f) c.numFmt = col.f; else if (col.n) { const v = c.value && c.value.formula ? c.value.result : c.value; c.numFmt = Number.isInteger(v) || v == null ? '#,##0' : '#,##0.00'; } });
        return r;
    }
    function lockHead(ws, head, last, filter) {
        ws.views = [{ state: 'frozen', ySplit: head }]; ws.pageSetup.printTitlesRow = head + ':' + head;
        if (filter && ws.rowCount > head) ws.autoFilter = { from: { row: head, column: 1 }, to: { row: ws.rowCount, column: last } };
    }
    function colLetter(i) { let s = ''; for (; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; }
    // แถวรวม = สูตรจริง แก้/ลบแถวแล้วยอดตามให้ (ใส่ผลไว้ด้วย เผื่อเปิดในมือถือที่ไม่คำนวณสูตร)
    function totalRow(ws, cols, from, label, sumFrom) {
        const to = ws.rowCount, vals = cols.map((c, i) => {
            if (i === sumFrom - 2) return label;
            if (i < sumFrom - 1) return '';
            let t = 0; for (let r = from; r <= to; r++) t += Number(ws.getCell(r, i + 1).value) || 0;
            return { formula: 'SUM(' + colLetter(i + 1) + from + ':' + colLetter(i + 1) + to + ')', result: t };
        });
        bodyRow(ws, cols, vals, true).eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } }; });
    }
    function signRow(ws, last) {
        ws.addRow([]); const r = ws.addRow(['ผู้จัดทำ ______________________    ผู้ตรวจ ______________________']); ws.mergeCells(r.number, 1, r.number, last);
        r.getCell(1).font = { name: FONT, size: 10 }; r.height = 30; r.getCell(1).alignment = { vertical: 'bottom' };
    }
    async function save(wb, name) {
        const buf = await wb.xlsx.writeBuffer();
        const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
        const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
    }

    // ───── 📦 สต็อกวัสดุ ─────
    function stockScope() {
        const t = [selectedCategory ? 'หมวด' + catName(selectedCategory) : 'ทุกหมวด'];
        if (selectedSite) t.push(SITE_LABEL[selectedSite]);
        if (showOnlyLowStock) t.push('เฉพาะต่ำกว่าจุดเตือน');
        if (showOnlyNearStock) t.push('เฉพาะใกล้หมด');
        const q = ($('searchInput')?.value || '').trim();
        if (q) t.push('ค้นหา "' + q + '"');
        return t;
    }
    // ยังไม่ได้กดเรียงเอง → เรียงตามหมวดแล้วชื่อ (อ่านเป็นรายงานง่ายกว่าเรียงตามวันที่เพิ่ม) · กดเรียงไว้ → ตามหน้าจอ
    function reportOrder(rows) {
        if (sortField !== 'created_at') return getSorted(rows);
        return [...rows].sort((a, b) => catOrder(stockGroup(a)) - catOrder(stockGroup(b))
            || String(a.product_name || '').localeCompare(String(b.product_name || ''), 'th', { numeric: true }) || String(a.product_code || '').localeCompare(String(b.product_code || ''), 'th', { numeric: true }));
    }
    const isZero = s => !(Number(s.quantity) > 0);
    async function makeStock(noZero) {
        // ยอดล่าสุดจากฐาน (หน้าจอที่เปิดทิ้งไว้อาจเก่า) — ใช้ตัวกรองชุดเดียวกับหน้าจอ แล้วคืนตัวแปรเดิม ไม่วาดตารางใหม่
        const fresh = await fetchAllStocks(), keep = allStocks;
        let all; try { allStocks = fresh; all = reportOrder(getFiltered()); } finally { allStocks = keep; }
        const rows = noZero ? all.filter(s => !isZero(s)) : all, cut = all.length - rows.length;
        if (!rows.length) throw new Error('ไม่มีรายการตามที่เลือก');
        const levelOf = s => { const l = getStockLevel(s); return l === 'low' && isZero(s) ? 'zero' : l; };
        const subs = ['ข้อมูล ณ วันที่ ' + nowText(), 'ขอบเขต: ' + stockScope().join(' · ') + (cut ? ' · ไม่รวมรายการที่เหลือ 0 (' + num(cut) + ' รายการ)' : '')];
        const wb = newBook();

        const c1 = [{ h: 'หมวด', w: 24 }, { h: 'รายการทั้งหมด', w: 15, n: 1, a: 'right' }, { h: 'เพียงพอ', w: 13, n: 1, a: 'right' }, { h: 'ใกล้หมด', w: 13, n: 1, a: 'right' },
            { h: 'ต่ำกว่าจุดเตือน', w: 16, n: 1, a: 'right' }, { h: 'ในนั้นเหลือ 0', w: 15, n: 1, a: 'right' }];
        const w1 = addSheet(wb, 'สรุป', 'รายงานสต็อกวัสดุ — CGA Alutech', subs, c1, false); w1.addRow([]);
        const h1 = headRow(w1, c1), by = new Map();
        rows.forEach(s => { const g = stockGroup(s), o = by.get(g) || { n: 0, ok: 0, near: 0, low: 0, zero: 0 }, l = levelOf(s); o.n++; if (l === 'zero') { o.low++; o.zero++; } else o[l]++; by.set(g, o); });
        [...by].sort((a, b) => catOrder(a[0]) - catOrder(b[0])).forEach(([g, o]) => bodyRow(w1, c1, [catName(g), o.n, o.ok, o.near, o.low, o.zero]));
        totalRow(w1, c1, h1 + 1, 'รวม', 2); signRow(w1, c1.length);

        const c2 = [{ h: 'ลำดับ', w: 7, a: 'center' }, { h: 'หมวด', w: 15 }, { h: 'รหัส', w: 30 }, { h: 'ชื่อสินค้า', w: 42, wrap: 1 }, { h: 'ช่องเก็บ', w: 12 }, { h: 'คงเหลือ', w: 11, n: 1, a: 'right' },
            { h: 'หน่วย', w: 8, a: 'center' }, { h: 'จุดแจ้งเตือน', w: 11, n: 1, a: 'right' }, { h: 'ใกล้หมด เมื่อไม่เกิน', w: 12, n: 1, a: 'right' }, { h: 'กว้าง', w: 9, a: 'right' }, { h: 'ยาว', w: 9, a: 'right' }, { h: 'สถานะ', w: 16, a: 'center' }];
        const w2 = addSheet(wb, 'รายการสต็อก', 'รายการสต็อกวัสดุ — CGA Alutech', subs.concat(num(rows.length) + ' รายการ'), c2, true), h2 = headRow(w2, c2);
        rows.forEach((s, i) => {
            const L = LEVEL[levelOf(s)];
            const r = bodyRow(w2, c2, [i + 1, catName(stockGroup(s)), s.product_code || '', s.product_name || '', s.storage_location || '', Number(s.quantity) || 0, normalizeUnit(s.unit, 'ชิ้น'),
                getReorderPoint(s), getNearStockPoint(s), s.width || '', s.height || '', L[0]]);
            const c = r.getCell(12); c.font = { name: FONT, size: 10, bold: true, color: { argb: L[2] } }; if (L[1]) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: L[1] } };
        });
        lockHead(w2, h2, c2.length, true);
        await save(wb, 'รายงานสต็อก' + (selectedCategory ? '-' + catName(selectedCategory).replace(/[\\/:*?"<>|\s]+/g, '') : '') + '-' + beDate(today()) + '.xlsx');
        return rows.length;
    }

    // ───── 📥 รับเข้า / 📤 จ่ายออก ─────
    async function inBatches(list, size, fn) { const out = []; for (let i = 0; i < list.length; i += size) out.push(...await Promise.all(list.slice(i, i + size).map(fn))); return out; }
    async function fetchLogs(kind, f) {
        if (f.job) {   // ค้นเลขใบงานอยู่ → ใช้ผลที่ขึ้นบนหน้าจอ (ใบเดียวไม่มีทางถึงเพดาน)
            const R = logRowsFor('out'); if (!R) throw new Error('หน้าจอยังค้นไม่เสร็จ รอสักครู่แล้วกดใหม่'); if (R.err) throw new Error(R.err);
            return R.rows.filter(l => { const d = getLocalDateString(l.created_at); return (!f.start || d >= f.start) && (!f.end || d <= f.end); }).slice().reverse();
        }
        const ask = (p, count) => {
            let q = dbSupabase.from('stock_movement_log').select('id, created_at, item_id, item_name, delta, operator, dispatched_by, reason', count ? { count: 'exact' } : undefined);
            q = kind === 'in' ? q.gt('delta', 0) : q.lt('delta', 0);
            if (f.clean) q = q.or(['item_name', 'reason', 'operator'].concat(kind === 'out' ? ['dispatched_by'] : []).map(c => c + '.ilike.%' + f.clean + '%').join(','));
            if (f.start) q = q.gte('created_at', f.start + 'T00:00:00+07:00');
            if (f.end) q = q.lt('created_at', nextDayStr(f.end) + 'T00:00:00+07:00');
            return q.order('created_at', { ascending: true }).order('id', { ascending: true }).range(p * PAGE, p * PAGE + PAGE - 1);
        };
        const take = r => { if (r.error) throw r.error; return r.data || []; };
        const first = await ask(0, true), rows = take(first), total = first.count || rows.length;
        if (total > MAX_ROWS) throw new Error('ช่วงนี้มี ' + num(total) + ' แถว เกิน ' + num(MAX_ROWS) + ' — เลือกช่วงวันให้สั้นลง');
        const rest = await inBatches(Array.from({ length: Math.max(0, Math.ceil(total / PAGE) - 1) }, (_, i) => i + 1), 4, p => ask(p));
        rest.forEach(r => rows.push(...take(r)));
        // ต้องได้ครบตามที่ฐานบอก (ฐานตั้งเพดานต่อหน้าต่ำกว่านี้ = แถวหาย) — ขาดแล้วไม่ทำไฟล์ ดีกว่าส่งรายงานไม่ครบ
        if (rows.length < total) throw new Error('โหลดประวัติมาไม่ครบ (' + num(rows.length) + ' จาก ' + num(total) + ') กดใหม่อีกครั้ง');
        return rows;
    }
    async function jobsFor(rows) {
        const ids = [...new Set(rows.map(l => (String(l.reason || '').match(LOG_UUID_RE) || [])[1]).filter(Boolean))], groups = [];
        for (let i = 0; i < ids.length; i += 100) groups.push(ids.slice(i, i + 100));
        const map = new Map();
        (await inBatches(groups, 4, g => dbSupabase.from('stock_orders').select('id, order_number, production_number, product_code, quantity').in('id', g))).forEach(r => { if (r.error) throw r.error; (r.data || []).forEach(o => map.set(o.id, o)); });
        return map;
    }
    // ข้อความเหตุผลสำหรับรายงาน: ตัดรหัสภายในระบบออก (ใบงาน/เลขออเดอร์มีช่องของตัวเองแล้ว)
    function cleanReason(r) {
        return String(r || '').replace(/ID ออเดอร์:\s*[0-9a-f-]{36}/gi, '').replace(/เลขออเดอร์:\s*[^|]*/g, '').split('|')
            .map(x => x.replace(/@cgaalutech\.com/gi, '').replace(/\s+/g, ' ').trim())
            .filter(x => !/^(source|order_id|order_number|old_reason_contains|ref|[A-Z][A-Z-]+):/.test(x))   // ข้อความที่ระบบใช้จับคู่เอง คนอ่านไม่ต้องเห็น
            .map(x => x.replace(/^(component|item|note):\s*/, '').replace(/^sku:\s*/, 'สินค้า ')).filter(Boolean).join(' · ') || '-';
    }
    async function makeLogs(kind, f) {
        const raw = await fetchLogs(kind, f);
        if (!raw.length) throw new Error('ไม่มีรายการในช่วงที่เลือก');
        // ยอดคงเหลือดึงสดจากฐาน (หน้าจอที่เปิดทิ้งไว้อาจเก่า)
        const [jobs, stocks] = await Promise.all([kind === 'out' ? jobsFor(raw) : null, fetchAllStocks()]), items = new Map(stocks.map(s => [s.id, s]));
        const rows = raw.map(l => {
            const it = items.get(l.item_id), so = jobs && jobs.get((String(l.reason || '').match(LOG_UUID_RE) || [])[1]), j = jobs && rowJob(l, jobs);
            return { l, qty: Math.abs(Number(l.delta) || 0), type: kindOf(kind, l.reason), code: it ? it.product_code || '' : '', name: l.item_name || (it && it.product_name) || '-', unit: it ? normalizeUnit(it.unit, 'ชิ้น') : '', left: it ? Number(it.quantity) || 0 : null,
                job: j ? j.job : '', order: (so && so.order_number) || ((String(l.reason || '').match(/เลขออเดอร์:\s*([^|\s]+)/) || [])[1]) || '' };
        });
        const label = kind === 'in' ? 'รับเข้าวัสดุ' : 'จ่ายออกวัสดุ', d0 = f.start || getLocalDateString(raw[0].created_at), d1 = f.end || getLocalDateString(raw[raw.length - 1].created_at);
        const subs = ['ช่วงวันที่ ' + thDate(d0) + (d0 === d1 ? '' : ' ถึง ' + thDate(d1)) + (f.clean ? ' · ค้นหา "' + f.clean + '"' : '') + (f.job ? ' · ใบงาน ' + f.job : ''), 'ออกรายงาน ' + nowText()];
        const wb = newBook(), types = KIND_ORDER[kind].filter(t => rows.some(r => r.type === t));

        const c1 = [{ h: 'ประเภท', w: 32 }, { h: 'จำนวนครั้ง', w: 15, n: 1, a: 'right' }, { h: 'จำนวนวัสดุ (ชนิด)', w: 17, n: 1, a: 'right' }, { h: 'จำนวนรวม', w: 17, n: 1, a: 'right' }];
        const w1 = addSheet(wb, 'สรุป', 'รายงาน' + label + ' — CGA Alutech', subs, c1, false); w1.addRow([]); headRow(w1, c1);
        types.forEach(t => { const g = rows.filter(r => r.type === t); bodyRow(w1, c1, [t, g.length, new Set(g.map(r => r.l.item_id || r.name)).size, g.reduce((a, r) => a + r.qty, 0)]); });
        (kind === 'out' ? ['"คืนแล้ว" = ตัดไปแล้วแต่ใบถูกย้อนหรือยกเลิก ของกลับเข้าสต็อกแล้ว ไม่ได้ใช้จริง', '"ปรับยอดให้ตรง" = แก้ตัวเลขตามที่นับได้ หรือเจ้าของสั่งปรับยอด ไม่ใช่การเบิกใช้']
            : ['"คืนจากใบงาน" = ของที่กลับเข้าสต็อกเพราะใบถูกย้อนหรือยกเลิก ไม่ใช่ของซื้อเข้า', '"ปรับยอดให้ตรง" = แก้ตัวเลขตามที่นับได้ ไม่ใช่ของเข้าใหม่'])
            .concat('จำนวนรวม นับรวมทุกหน่วย (ชิ้น แผ่น เส้น กล่อง ฯลฯ) ใช้ดูภาพรวมเท่านั้น').forEach(t => { const r = w1.addRow([t]); w1.mergeCells(r.number, 1, r.number, c1.length); r.height = 30; r.getCell(1).font = { name: FONT, size: 9, color: { argb: 'FF475569' } }; r.getCell(1).alignment = { wrapText: true, vertical: 'middle' }; });
        signRow(w1, c1.length);

        const c2 = [{ h: 'ลำดับ', w: 7, a: 'center' }, { h: 'รหัส', w: 30 }, { h: 'ชื่อสินค้า', w: 42, wrap: 1 }, { h: 'หน่วย', w: 8, a: 'center' }].concat(types.map(t => ({ h: t, w: 14, n: 1, a: 'right' })), [{ h: 'คงเหลือ ตอนออกรายงาน', w: 14, n: 1, a: 'right' }]);
        const w2 = addSheet(wb, 'รวมต่อวัสดุ', label + ' รวมต่อวัสดุ — CGA Alutech', subs, c2, true), h2 = headRow(w2, c2), agg = new Map();
        rows.forEach(r => { const k = r.l.item_id || r.name, o = agg.get(k) || { r, q: {} }; o.q[r.type] = (o.q[r.type] || 0) + r.qty; agg.set(k, o); });
        [...agg.values()].sort((a, b) => { for (const t of types) { const d = (b.q[t] || 0) - (a.q[t] || 0); if (d) return d; } return 0; })
            .forEach((o, i) => bodyRow(w2, c2, [i + 1, o.r.code, o.r.name, o.r.unit].concat(types.map(t => o.q[t] || null), [o.r.left])).getCell(c2.length).font = { name: FONT, size: 10, bold: true });
        lockHead(w2, h2, c2.length, true);

        const c3 = [{ h: 'ลำดับ', w: 7, a: 'center' }, { h: 'วัน-เวลา', w: 17, a: 'center', f: 'dd/mm/yyyy hh:mm' }, { h: 'ประเภท', w: 21 }]
            .concat(kind === 'out' ? [{ h: 'ใบงาน', w: 10, a: 'center' }, { h: 'เลขออเดอร์', w: 22 }] : [])
            .concat([{ h: 'รหัส', w: 28 }, { h: 'ชื่อสินค้า', w: 38, wrap: 1 }, { h: 'จำนวน', w: 10, n: 1, a: 'right' }, { h: 'หน่วย', w: 8, a: 'center' }])
            .concat(kind === 'out' ? [{ h: 'ผู้จ่ายวัสดุ', w: 14 }, { h: 'ฝ่ายผลิต/ผู้กด', w: 18 }] : [{ h: 'ผู้ทำรายการ', w: 18 }]).concat([{ h: 'รายละเอียด', w: 46, wrap: 1 }]);
        const w3 = addSheet(wb, 'รายการ', 'รายการ' + label + ' — CGA Alutech', subs.concat(num(rows.length) + ' รายการ'), c3, true), h3 = headRow(w3, c3);
        rows.forEach((r, i) => bodyRow(w3, c3, [i + 1, xlDate(r.l.created_at), r.type].concat(kind === 'out' ? [r.job, r.order] : [])
            .concat([r.code, r.name, r.qty, r.unit]).concat(kind === 'out' ? [who(r.l.dispatched_by), who(r.l.operator)] : [who(r.l.operator)]).concat([cleanReason(r.l.reason)])));
        lockHead(w3, h3, c3.length, true);
        await save(wb, 'รายงาน' + label + '-' + beDate(d0) + (d0 === d1 ? '' : '-ถึง-' + beDate(d1)) + '.xlsx');
        return rows.length;
    }

    // ───── กล่องก่อนทำไฟล์ ─────
    function ensureBox() {
        if ($('expModal')) return;
        const st = document.createElement('style');
        st.textContent = '#expModal .modal-content{max-width:460px} #expModal .exp-scope{padding:.7rem .85rem;border-radius:10px;border:1px solid var(--border);background:var(--bg-card-strong);line-height:1.6;color:var(--text)}'
            + '#expModal .exp-chk{display:flex;gap:.6rem;align-items:center;margin-top:.9rem;cursor:pointer;color:var(--text);min-height:44px} #expModal .exp-chk input{width:20px;height:20px;flex:none}'
            + '#expModal .exp-dates{display:flex;gap:.5rem;align-items:center;flex-wrap:wrap;margin-top:.9rem;color:var(--text)} #expModal .exp-dates input{flex:1 1 140px;min-width:0;padding:.6rem .7rem;border-radius:8px;border:1px solid var(--border);background:var(--input-bg);color:var(--text);font-family:inherit;font-size:1rem}'
            + '#expModal .exp-note{margin-top:.7rem;font-size:.84rem;color:var(--muted);line-height:1.5} #expModal .exp-err{display:none;margin-top:.8rem;padding:.55rem .75rem;border-radius:8px;font-size:.9rem;background:rgba(239,68,68,.12);color:#ef4444;border:1px solid rgba(239,68,68,.35)}';
        document.head.appendChild(st);
        const m = document.createElement('div'); m.id = 'expModal'; m.className = 'modal';
        m.innerHTML = '<div class="modal-content" role="dialog" aria-modal="true" aria-labelledby="expTitle"><div class="modal-header"><h2 id="expTitle"></h2><button type="button" class="close-btn" data-exp="close" aria-label="ปิด">✕</button></div>'
            + '<div class="exp-scope" id="expScope"></div><label class="exp-chk" id="expZeroRow"><input type="checkbox" id="expZero"><span id="expZeroText"></span></label>'
            + '<div class="exp-dates" id="expDates"><input type="date" id="expStart" aria-label="ตั้งแต่วันที่"><span>ถึง</span><input type="date" id="expEnd" aria-label="ถึงวันที่"></div>'
            + '<div class="exp-note" id="expNote"></div><div class="exp-err" id="expErr"></div><div class="modal-actions"><button type="button" class="btn btn-cancel" data-exp="close">ยกเลิก</button><button type="button" class="btn btn-save" id="expGo" data-exp="go">⬇️ สร้างไฟล์</button></div></div>';
        document.body.appendChild(m);
        m.addEventListener('click', e => { const a = e.target === m ? 'close' : e.target.closest('[data-exp]')?.dataset.exp; if (a === 'close' && !busy) close(); else if (a === 'go') go(); });
        m.addEventListener('keydown', e => { if (e.key === 'Escape' && !busy) close(); });
        $('expZero').addEventListener('change', drawStock);
    }
    const setErr = t => { const e = $('expErr'); e.textContent = t || ''; e.style.display = t ? 'block' : 'none'; };
    const close = () => $('expModal').classList.remove('active');
    function drawStock() {
        const all = getFiltered(), z = all.filter(isZero).length, n = $('expZero').checked ? all.length - z : all.length;
        $('expScope').innerHTML = 'จะได้ <b>' + num(n) + ' รายการ</b><br>' + stockScope().map(escAttr).join(' · ');
        $('expZeroText').textContent = 'ไม่เอารายการที่เหลือ 0 (มี ' + num(z) + ' รายการ)'; $('expZeroRow').style.display = z ? '' : 'none';
    }
    function open(kind) {
        ensureBox(); cur = kind; setErr('');
        const log = kind !== 'stock';
        $('expTitle').textContent = kind === 'stock' ? '⬇️ รายงานสต็อกวัสดุ' : kind === 'in' ? '⬇️ รายงานรับเข้า' : '⬇️ รายงานจ่ายออก';
        $('expDates').style.display = log ? '' : 'none'; $('expScope').style.display = '';
        if (!log) {
            $('expZero').checked = false; drawStock();
            $('expNote').textContent = 'อยากได้เฉพาะหมวดหรือเฉพาะของใกล้หมด ให้เลือกในหน้านี้ก่อน แล้วค่อยกดส่งออก · ในไฟล์ไม่มีราคาทุน';
        } else {
            const f = logFilters(kind), d = today(), free = f.clean || f.job;
            $('expZeroRow').style.display = 'none';
            $('expStart').value = f.start || (free ? '' : d.slice(0, 8) + '01'); $('expEnd').value = f.end || (free ? '' : d);
            $('expScope').innerHTML = free ? 'เฉพาะที่ค้นอยู่: <b>' + escAttr([f.job && 'ใบงาน ' + f.job, f.clean].filter(Boolean).join(' · ')) + '</b>' : 'ทุกรายการในช่วงวันที่เลือก';
            $('expNote').textContent = 'ในไฟล์แยกให้ว่า' + (kind === 'in' ? 'รับของเข้า คืนจากใบงาน หรือปรับยอดให้ตรง' : 'ใช้ผลิต ของเสีย ปรับยอดให้ตรง หรือคืนแล้ว') + ' · มีสรุปรวมต่อวัสดุ พร้อมยอดคงเหลือตอนนี้';
            if (f.jobBad) setErr('เลขใบงานที่ค้นไว้ยังไม่ครบ เช่น 255/14');
        }
        $('expModal').classList.add('active');
    }
    async function go() {
        if (busy) return;
        const b = $('expGo'), old = b.textContent;
        let f = null;
        if (cur !== 'stock') {
            const x = logFilters(cur); f = { clean: x.clean, job: x.job, start: $('expStart').value, end: $('expEnd').value };
            if (x.jobBad) return setErr('เลขใบงานที่ค้นไว้ยังไม่ครบ เช่น 255/14');
            if (!f.clean && !f.job && (!f.start || !f.end)) return setErr('เลือกวันที่เริ่มและวันที่สิ้นสุดก่อน');
            if (f.start && f.end && f.start > f.end) return setErr('วันที่เริ่มอยู่หลังวันที่สิ้นสุด');
        }
        busy = true; b.disabled = true; b.textContent = '⏳ กำลังทำไฟล์...'; setErr('');
        try {
            await loadLib();
            const n = cur === 'stock' ? await makeStock($('expZero').checked) : await makeLogs(cur, f);
            close(); showToast('⬇️ ทำไฟล์แล้ว ' + num(n) + ' รายการ — ดูในโฟลเดอร์ดาวน์โหลด', 'success');
        } catch (e) {
            console.error('export', e);
            setErr('❌ ' + (e && e.code === '57014' ? 'ฐานข้อมูลใช้เวลานานเกินไป — เลือกช่วงวันให้สั้นลง' : (e && e.message) || e));
        } finally { busy = false; b.disabled = false; b.textContent = old; }
    }
    window.openStockExport = open;
    // ชิ้นส่วนทำไฟล์ให้หน้าอื่นใช้ร่วม (หน้า 💰 มูลค่าสต็อก) — ไม่พึ่ง stock_management.js
    window.ccgaXlsx = { loadLib, newBook, addSheet, headRow, bodyRow, lockHead, signRow, save, colLetter, beDate, nowText, FONT };
})();
