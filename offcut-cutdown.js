/* ♻️ แผ่นเศษกระจกครบ 7 วันไม่มีใครใช้ → ระบบจัดผังลงขนาดสต็อกให้เอง (เจ้าของเคาะ 11/12/2569)
 * ใช้ที่: หน้าจัดเตรียมวัสดุ (จอแผนกจัดของ) + หน้า 📐 ตัดแผ่นใหญ่ — เครื่องไหนเปิดก่อนก็สร้างใบให้ (ฐานกันสร้างซ้ำ)
 * ขั้นตอน: rpc_offcut_due (แผ่นเศษครบกำหนดที่ยังไม่มีใบ) → จัดผังด้วย BigSheet.plan เติมขนาดใกล้หมดก่อน
 *          (เกณฑ์เดียวกับหน้า 📐/✂️: GlassRecut.analyze) → rpc_offcut_cutdown_create → ขึ้นการ์ดที่จอแผนกจัดของ
 * ลำดับขนาด: 1) ขาดอยู่ (เติมถึงเกณฑ์) 2) ขายอยู่ เติมเผื่อได้ถึง fillDays 3) ที่เหลือ: ขนาดที่ขายอยู่ก่อน แล้วขนาดใหญ่ก่อน
 * ต้องโหลด glass-recut-engine.js + big-sheet-engine.js ก่อนไฟล์นี้ · ไม่มีสิทธิ์/ยังไม่รัน SQL = เงียบ ไม่ทำอะไร
 */
(function (root) {
    'use strict';
    var RUN_GAP = 5 * 60e3;          // เช็คซ้ำได้ทุก 5 นาที
    var last = 0, running = null;

    function settingsOf(key) {
        try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) { return {}; }
    }
    function isGlassCode(code) { return !/^BIG-/.test(String(code || '')); }

    async function fetchItems(db) {
        var out = [], from = 0;
        for (;;) {
            var r = await db.from('stock_items').select('product_code, product_name, quantity, storage_location')
                .eq('category', 'glass').order('product_code').range(from, from + 999);
            if (r.error) throw r.error;
            out = out.concat(r.data || []);
            if (!r.data || r.data.length < 1000) return out;
            from += 1000;
        }
    }

    // ยอดขายย้อนหลังต่อขนาด — ดึงทีละ 1,000 แถวจนครบ (ฐานส่งได้ครั้งละ 1,000 แถว · กระจกมี ~1,600 ขนาด)
    //   เดิมเรียกครั้งเดียว → ขนาดที่เรียงท้าย (กระจกหน้าต่างเขียว/ใส) ไม่มียอดขาย เลือกขนาดลงผิด · แก้ 12/12/2569
    //   หน้าถัดไปดึงไม่สำเร็จ = ใช้เท่าที่ได้ (ไม่ทิ้งของที่ได้แล้ว)
    async function fetchDemand(db, days) {
        var out = [], from = 0;
        for (;;) {
            var r = await db.rpc('rpc_glass_demand', { p_days: days }).order('product_code').range(from, from + 999);
            if (r.error) { if (out.length) return out; throw r.error; }
            out = out.concat(r.data || []);
            if (!r.data || r.data.length < 1000) return out;
            from += 1000;
        }
    }

    // ผังลงขนาด 1 แผ่นเศษ → {layouts, outputs, settings} หรือ null (ไม่มีขนาดไหนลงได้)
    function planOf(off, stats, bigSet) {
        var B = root.BigSheet;
        var fill = [];
        stats.filter(function (x) { return x.color === off.color && isGlassCode(x.code); }).forEach(function (x) {
            var cap1 = Math.max(0, x.room || 0);
            var cap2 = Math.max(0, (x.roomMax || 0) - cap1);
            if (cap1 > 0) fill.push({ key: x.code, w: x.a, h: x.b, cap: cap1, wt: x.need > 0 ? 1 : 0.35 });
            if (cap2 > 0) fill.push({ key: x.code + '#ขายดี', code: x.code, w: x.a, h: x.b, cap: cap2, wt: 0.2 });
            // ชั้นสุดท้าย: แผ่นเศษต้องลงขนาดให้หมด → ขนาดที่ขายอยู่ก่อน (0.05) ไม่ขายเลย (0.01)
            fill.push({ key: x.code + '#ลงขนาด', code: x.code, w: x.a, h: x.b, cap: 99, wt: x.daily > 0 ? 0.05 : 0.01 });
        });
        if (!fill.length) return null;
        var set = { minStrip: Number(bigSet.minStrip) >= 0 ? Number(bigSet.minStrip) : 1, trim: 0, shrink: 0, fill: true, extraSheets: 1, maxFill: 40 };
        var P = B.plan({ sheet: { a: Number(off.w), b: Number(off.h) }, settings: set, must: [], fill: fill });
        var codes = Object.keys(P.counts || {});
        if (!codes.length || !P.layouts.length) return null;
        var rd = function (v) { return Math.round(v * 100) / 100; };
        return {
            settings: { minStrip: set.minStrip, trim: 0, shrink: 0 },
            layouts: P.layouts.map(function (l) {
                return { count: l.count, util: Math.round(l.util * 1000) / 1000,
                    rects: l.rects.map(function (x) { return { x: rd(x.x), y: rd(x.y), w: x.w, h: x.h, key: x.key, kind: x.kind }; }) };
            }),
            outputs: codes.map(function (code) { return { code: code, qty: P.counts[code], kind: 'f' }; })
        };
    }

    /* opts = { db, pending: [{source, sheets, outputs:[{code, qty}]}] (ใบ 📐 ที่รอตัด ถ้ามี), force }
     * คืนจำนวนใบที่สร้าง */
    async function run(opts) {
        opts = opts || {};
        var db = opts.db, G = root.GlassRecut, B = root.BigSheet;
        if (!db || !G || !B) return 0;
        if (running) return running;
        if (!opts.force && Date.now() - last < RUN_GAP) return 0;
        last = Date.now();
        running = (async function () {
            var due = await db.rpc('rpc_offcut_due');
            if (due.error || !Array.isArray(due.data) || !due.data.length) return 0;   // ยังไม่รัน SQL / ไม่มีสิทธิ์ / ไม่มีแผ่นครบกำหนด
            var rs = Object.assign({}, G.DEFAULTS, settingsOf('ccga.glassRecut.settings'));
            var bigSet = Object.assign({ minStrip: 1 }, settingsOf('ccga.bigSheet.settings'));
            var items = await fetchItems(db);
            var demand = [];
            try { demand = await fetchDemand(db, rs.histDays); } catch (e) { demand = []; }
            var pending = [];
            try {
                var rc = await db.from('glass_recut_jobs').select('lines').eq('status', 'pending').limit(300);
                if (!rc.error) pending = rc.data || [];
            } catch (e) { pending = []; }
            (opts.pending || []).forEach(function (j) {
                var n = Math.max(1, Number(j.sheets) || 1);
                pending.push({ lines: [{ source: j.source, sheets: Number(j.sheets) || 0,
                    outputs: (Array.isArray(j.outputs) ? j.outputs : []).map(function (o) { return { code: o.code, per_sheet: (Number(o.qty) || 0) / n }; }) }] });
            });
            var stats = G.analyze(items, demand, pending, rs);
            var made = 0;
            for (var i = 0; i < due.data.length; i++) {
                var off = due.data[i], p = null;
                try { p = planOf(off, stats, bigSet); } catch (e) { p = null; }
                if (!p) { console.warn('♻️ แผ่นเศษ ' + off.offcut_no + ': จัดผังลงขนาดไม่ได้'); continue; }
                var r = await db.rpc('rpc_offcut_cutdown_create', { p_offcut_id: Number(off.id), p: p });
                if (r.error) { console.warn('♻️ สร้างใบลงขนาด ' + off.offcut_no + ' ไม่สำเร็จ:', r.error.message); continue; }
                if (r.data && r.data.status === 'ok') made++;
            }
            return made;
        })().catch(function (e) { console.warn('♻️ ลงขนาดแผ่นเศษ:', e && e.message || e); return 0; })
            .finally(function () { running = null; });
        return running;
    }

    root.OffcutCutdown = { run: run, planOf: planOf };
})(typeof window !== 'undefined' ? window : this);
