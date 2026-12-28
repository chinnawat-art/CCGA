// ✂️ งานตัดสดจากฝ่ายผลิต — การ์ดสีบนหน้าจัดเตรียมวัสดุ (เจ้าของเคาะ 05/12/2569)
// ฝ่ายผลิตกดเริ่มผลิต เลือก ✂️ ตัดสด + ตัดจากแผ่นใหญ่ / เส้นเต็ม / ชิ้นที่ใหญ่กว่า → งานมาที่นี่ แผนกจัดของเป็นคนตัด
// ขั้น 5 (เจ้าของเคาะ 05/12 "ให้จอแผนกจัดของแสดงแพทเทิร์นการตัด ทั้งอลูและกระจก ใช้แทนกระดาษ"):
//   จอวาดรูปให้ทุกแบบ — แผนกจัดของแค่หยิบ → ตัดตามรูป → กด ✅ (ไม่ต้องเลือก/คิดเอง)
//   📐 กระจก·แผ่นใหญ่  = ออฟฟิศจัดผังที่หน้า 📐 → ผังขึ้นที่นี่ → ✅ ตัดครบตามรูป / ⚠️ ไม่ตรงรูป แจ้งออฟฟิศ
//   🧱 อลู·เส้นเต็ม     = ระบบจัดเส้นให้ (รวมใบงานที่ใช้เส้นเดียวกัน) · ยังไม่หักยอดเส้นเต็ม จนกว่าเส้นเต็มจะมาอยู่ที่ CGA
//   🔽 ชิ้นที่ใหญ่กว่า   = ระบบเลือกแผ่น/ท่อนที่เหลือเศษรวมน้อยสุดให้ (12/12) + วาดรูป → ✅ หักชิ้นนั้น · ใช้ไม่ได้ → ขึ้นอันถัดไป
//   ❓ ไม่เคยมีในสต็อก (เจ้าของเคาะ 10/12) = ระบบไม่รู้ว่าตัดจากอะไร → แผนกจัดของตัดจากที่มี แล้วกด ✅ บอกว่าตัดจากอะไร
//        🔽 ท่อน/แผ่นที่ใหญ่กว่า (หักชิ้นนั้น) · 🧱 เส้นเต็ม (ยังไม่หัก) · ♻️ เศษ (ไม่ต้องหัก) · กระจกแผ่นใหญ่ = ส่งออฟฟิศจัดผัง 📐
//   📐 งานขนาดพิเศษ (เจ้าของสั่ง 25/12) = ของมีครบ ระบบตัดยอดแล้ว แต่ชิ้นที่หยิบยาวเท่าของรุ่น → 1 ใบ = 1 การ์ด บอกทีละชิ้นว่าตัดลงเหลือเท่าไร · ✅ ไม่ตัดยอดซ้ำ
//   🟥 ค้างเกิน LATE_H ชม. = การ์ดเปลี่ยนเป็นแดง
// 08/12 (เจ้าของเคาะหลังเคส 151/9 หยิบท่อนอื่นแต่กดตามที่ระบบเลือก):
//   ✅ ตัดเสร็จ 🔽 = กล่องยืนยันโชว์ขนาดแผ่น/ท่อนตัวใหญ่ + ปุ่ม 🔄 หยิบอื่นมา (เลือกอันที่หยิบจริง) ในกล่องเดียวกัน
//   🔁 แก้ชิ้นที่หยิบผิด = ฝ่ายสต๊อก (สิทธิ์ action_fresh_cut_fix) แก้ย้อนหลังได้ 3 วัน บอกบนจอว่าแก้ได้ถึงวันไหน
//   ฐาน: rpc_fresh_cut_fix_list · rpc_fresh_cut_fix_source (fresh-cut-fix-source-20261208.sql) — ยังไม่รัน = ไม่โชว์รายการ 🔁
// ใช้ฐาน: rpc_fresh_cut_list · rpc_fresh_cut_done (step4) · rpc_fresh_cut_sheets · rpc_big_sheet_done_as_planned · rpc_big_sheet_prep_note (step5)
//   · rpc_fresh_cut_done_from (fresh-cut-never-stocked-20261210.sql — ยังไม่รัน = ไม่มีการ์ด ❓ ขึ้น หน้านี้ทำงานแบบเดิม)
//   ยังไม่รัน step5 = ไม่มีรูปกระจกแผ่นใหญ่/เส้นเต็ม (การ์ดแบบเดิม) · ยังไม่รัน step4 = ไม่โชว์อะไร
// วาดรูป: big-sheet-engine.js (BigSheet.svg) + alu-cut-plan.js (AluCutPlan.plan) — โหลดก่อนไฟล์นี้
//   · rpc_custom_cut_list / rpc_custom_cut_done (custom-cut-cards-20261225.sql — ยังไม่รัน = ไม่มีการ์ดงานขนาดพิเศษ หน้าทำงานแบบเดิม)
(function () {
    const LATE_H = 4;
    let listed = false;   // โหลดรายการการ์ดได้แล้ว (มีสิทธิ์ + รัน SQL แล้ว)
    let custs = [], custRetryAt = 0;   // 📐 ชิ้นของงานขนาดพิเศษที่รอตัดลง (ใบละการ์ด)
    let jobs = [], sheets = [], groups = [], fixes = [], fixOpen = false, busy = false, again = false, srcCache = {};
    const SRC_TTL = 5 * 60e3;   // รายการชิ้นในสต็อกสำหรับ 🔽 จำไว้ 5 นาที (เปิดหน้าต่างตัดเสร็จ = โหลดใหม่เสมอ)

    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const num = n => (Number(n) || 0).toLocaleString('th-TH');
    const db = () => window.auth?.supabase || null;
    const canDo = () => Boolean(window.auth?.hasPermission?.('action_dispatch_material'));
    const canFix = () => Boolean(window.auth?.hasPermission?.('action_fresh_cut_fix'));   // 🔁 แก้ชิ้นที่หยิบผิด (ฝ่ายสต๊อก)
    // เห็นเฉพาะงานของรุ่นที่ตัวเองดูแล (สิทธิ์ SKU เดียวกับรายการจ่ายวัสดุ) — บัญชีโมดูลาร่าไม่เห็นงาน CGA
    const mineSku = sku => !String(sku || '').trim() || typeof window.canViewOrderSku !== 'function' || window.canViewOrderSku(sku);
    // ใบ 📐 กระจกแผ่นใหญ่ตัดที่ CGA (จุดที่ 1) — คนที่ดูแลแต่จุดที่ 2 ไม่ต้องเห็น
    const seesSite1 = () => {
        if (typeof window.configuredProductionSkus !== 'function' || typeof window.skuZone !== 'function') return true;
        const s = window.configuredProductionSkus();
        return !s.length || s.some(x => window.skuZone(x) === '1');
    };
    const toast = (m, t) => (typeof window.showToast === 'function' ? window.showToast(m, t) : alert(m));
    const hoursAgo = t => Math.max(0, (Date.now() - new Date(t).getTime()) / 36e5);
    // 🚨 ฝ่ายผลิตรออยู่ (15/12/2569 · เจ้าของเลือกแบบ ก): ฝ่ายผลิตกดผลิตสำเร็จแล้วติดการ์ด → การ์ดของใบนั้นเป็นสีแดง ขึ้นบนสุด + เสียงเตือน
    //   ฐาน: rpc_fresh_cut_waiting (fresh-cut-prod-wait-20261215.sql — ยังไม่รัน = ไม่มีการ์ดแดง หน้าทำงานแบบเดิม) · เช็คทุก 20 วิ
    let waits = [], waitSeen = new Set(), waitBusy = false, waitOff = false, actx = null;
    function waitIn(list) {
        if (!waits.length) return null;
        for (const j of (list || [])) {
            if (!j) continue;
            const w = waits.find(x => (j.order_id ? x.order_id === j.order_id
                : (j.production_number && x.production_number === j.production_number && (x.order_number || '') === (j.order_number || ''))));
            if (w) return w;
        }
        return null;
    }
    function waitBanner(w) {
        const m = Math.max(0, Math.round((Date.now() - new Date(w.first_at).getTime()) / 60000));
        return '<div class="fcb-pwait">🚨 ฝ่ายผลิตรออยู่ — ใบ ' + esc(w.production_number || '-') + ' กดผลิตสำเร็จไม่ได้จนกว่าจะปิดการ์ดนี้'
            + '<small>รอมา ' + (m < 60 ? m + ' นาที' : Math.floor(m / 60) + ' ชม. ' + (m % 60) + ' นาที')
            + (Number(w.tries) > 1 ? ' · กดไปแล้ว ' + num(w.tries) + ' ครั้ง' : '') + ' — ตัดเสร็จกด ✅ · หยิบชิ้นในชั้นกด 🧺</small></div>';
    }
    const isPw = c => (c.html.indexOf('fcb-pwait') >= 0 ? 1 : 0);
    function beep() {
        try {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (AC) {
                actx = actx || new AC();
                if (actx.state === 'suspended') actx.resume();
                const t0 = actx.currentTime + 0.05;
                [0, 0.35, 0.7].forEach(dt => {
                    const o = actx.createOscillator(), g = actx.createGain();
                    o.type = 'square'; o.frequency.value = 880;
                    g.gain.setValueAtTime(0.0001, t0 + dt);
                    g.gain.exponentialRampToValueAtTime(0.2, t0 + dt + 0.02);
                    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.25);
                    o.connect(g); g.connect(actx.destination);
                    o.start(t0 + dt); o.stop(t0 + dt + 0.3);
                });
            }
        } catch (_) { /* เบราว์เซอร์ไม่ให้เล่นเสียงก่อนแตะจอ = เงียบ (การ์ดแดงยังขึ้น) */ }
        try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate([200, 100, 200]); } catch (_) { }
    }
    async function loadWaiting(quiet) {
        const c = db();
        if (!c || waitBusy || waitOff) return;
        waitBusy = true;
        try {
            const { data, error } = await c.rpc('rpc_fresh_cut_waiting');
            if (error) throw error;
            const mine = (Array.isArray(data) ? data : []).filter(w => jobs.some(j => j.order_id === w.order_id) || custs.some(j => j.order_id === w.order_id));   // เฉพาะงานที่เห็นบนจอนี้
            const sig = a => a.map(w => w.order_id + ':' + w.tries).sort().join(',');
            const changed = sig(mine) !== sig(waits);
            const fresh = mine.filter(w => !waitSeen.has(w.order_id + '|' + w.first_at));
            fresh.forEach(w => waitSeen.add(w.order_id + '|' + w.first_at));
            waits = mine;
            if (fresh.length) {
                beep();
                if (typeof window.showToast === 'function') {
                    window.showToast('🚨 ฝ่ายผลิตรอการ์ดตัดสด ใบ ' + fresh.map(w => w.production_number || '-').join(', ') + ' — ปิดการ์ดสีแดงก่อน', 'error');
                }
            }
            if (!quiet && changed && !document.getElementById('fcbModal')) render();
        } catch (e) {
            if (/rpc_fresh_cut_waiting|schema cache|function/i.test(String(e?.message || ''))) waitOff = true;   // ยังไม่รัน SQL = เลิกถาม
            else console.warn('fresh cut waiting:', e);
        } finally {
            waitBusy = false;
        }
    }
    const ageText = h => h < 1 ? Math.round(h * 60) + ' นาที' : (h < 24 ? Math.floor(h) + ' ชม.' : Math.floor(h / 24) + ' วัน');
    const ddmm = d => { const m = String(d || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] : '-'; };
    const whenTxt = t => { const d = new Date(t); return isNaN(d) ? '-' : d.toLocaleString('th-TH', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' }); };
    // ตัดวันนี้ แก้ชิ้นที่หยิบผิดได้ถึงวันไหน (วันนี้ตามเวลาไทย + 3 · ตรงกับฐาน fresh_cut_fix_deadline)
    const fixUntilTxt = () => { const d = new Date(Date.now() + 7 * 36e5); d.setUTCDate(d.getUTCDate() + 3); return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0'); };

    function typeOf(j) {
        if (j.cut_from === 'bigger') return { tag: '🔽 ตัดจาก' + (j.is_glass ? 'แผ่นที่ใหญ่กว่า' : 'ท่อนที่ยาวกว่า') + 'ในชั้น' };
        return { tag: j.is_glass ? '📐 ตัดจากแผ่นใหญ่' : '🧱 ตัดจากเส้นเต็ม' };
    }

    const leftOf = j => Number(j.left_qty == null ? j.need : j.left_qty) || 0;
    // 🎨 สีการ์ด = ชนิดชิ้น (เจ้าของสั่ง 12/12/2569): กระจก ฟ้า · เสาเกี่ยว/เสากุญแจ/เสาตาย เหลือง · กรอบมุ้ง เทา · เฟรมบน/ล่าง/ข้าง เขียว
    //   ชิ้นอื่น (ขวางบน/ล่าง ชนกลาง ธรณี กล่องเรียบ ยูเนี่ยน) = การ์ดขาว · ทางตัด (แผ่นใหญ่/เส้นเต็ม/ชิ้นใหญ่กว่า/ไม่เคยมี) ดูจากหัวการ์ด
    //   เดิม (05/12) สีการ์ดบอกทางตัด 📐🧱🔽❓ → เปลี่ยนเป็นไอคอน 📐 🧱 🔽 ❓ ไม่ให้ชนกับสีชนิดชิ้น
    const UNION_TH = { BOX: 'กล่องก้าน', SASH: 'กรอบบาน', BEAD: 'คิ้ว', SIDE: 'แนวตั้ง', TOP: 'แนวนอน', NET: 'กรอบมุ้ง' };
    const partName = code => { const m = String(code || '').match(/^[^-]+-(.+)-[^-]+-[0-9.x]+$/); return m ? m[1] : ''; };   // SLWD-เสาเกี่ยว-ขาว-120.5 → เสาเกี่ยว
    const GLS_KIND = { k: 'gls', label: 'กระจก' };
    function kindOf(code, glass) {
        const p = partName(code);
        if (glass || /กระจก/.test(String(code || ''))) return GLS_KIND;
        if (/^เสา(เกี่ยว|กุญแจ|ตาย)/.test(p)) return { k: 'post', label: p };
        if (/^กรอบมุ้ง/.test(p) || /^UNION-NET/.test(p)) return { k: 'net', label: /^UNION/.test(p) ? 'กรอบมุ้ง ยูเนี่ยน' : p };
        if (/^เฟรม(บน|ล่าง|ข้าง)/.test(p)) return { k: 'frm', label: p };
        const u = p.match(/^UNION-(.+)$/);
        return { k: 'oth', label: u ? 'ยูเนี่ยน ' + u[1].split('-').map(w => UNION_TH[w] || w).join(' ') : p };
    }
    // การ์ดเส้นเต็มที่รวมหลายใบงาน: ชนิดเดียวกันหมด = สีนั้น · ปนกัน = การ์ดขาว
    function kindOfList(list) {
        const ks = (list || []).map(j => kindOf(j.item_code, j.is_glass));
        const k = ks.length && ks.every(x => x.k === ks[0].k) ? ks[0].k : 'oth';
        return { k, label: [...new Set(ks.map(x => x.label).filter(Boolean))].join(' · ') };
    }
    const kindPill = t => (t && t.label ? '<span class="fcb-kind fk-' + t.k + '">' + esc(t.label) + '</span>' : '');
    // ❓ ไม่เคยมีในสต็อก + ยังไม่เลือกตัดจากอะไร (กระจกที่ส่งออฟฟิศจัดผังแล้ว = cut_from 'raw' → การ์ด 📐 ตามเดิม)
    const isNs = j => j.reason === 'never_stocked' && !j.cut_from;
    // กระจกตัดสดที่ตั้งเป็น "แผ่นใหญ่" และออฟฟิศยังไม่จัดผัง → หยิบแผ่นอื่นในชั้นมาตัดแทนได้ (เจ้าของสั่ง 25/12/2569 · ฐาน glass-raw-other-20261225)
    const rawSwitch = j => j.reason === 'cut_fresh' && j.is_glass && j.cut_from === 'raw' && !Number(j.planned_qty);
    const nsWaitGlass = j => j.reason === 'never_stocked' && j.is_glass && j.cut_from === 'raw' && !Number(j.planned_qty);

    // ── 🔽 ชิ้นที่ใหญ่กว่า: เรียงแผ่น/เส้นที่เหลือเศษรวมน้อยสุดขึ้นก่อน ──
    //   เดิม (05/12) เรียงขนาดใกล้สุดทีละท่อน → เจ้าของสั่ง 12/12/2569 "อยากให้โชว์ตัวเลือกที่เศษน้อยสุดขึ้นมาก่อน"
    //   (เคส 200/12: ต้องตัด 40 ซม. × 2 · ระบบเดิมเลือกท่อน 60 ซม. 2 ท่อน เศษ ~40 ซม. ทั้งที่ท่อน 90 ซม. 1 ท่อน เศษแค่ ~10 ซม.)
    // กติกาเดียวกับฐานข้อมูล (rpc_fresh_cut_done): กระจกสีเดียวกัน ใหญ่กว่าหรือเท่าทั้ง 2 ด้าน (หมุนได้)
    //   บานเลื่อน SLD/SLWD ข้ามกันได้ · บานกระทุ้ง/บานเปิด GLS แยก (เจ้าของ 13/11) · ไม่เอาแผ่นใหญ่ BIG (แผ่นใหญ่ตัดผ่านหน้า 📐)
    //   อลู SLD/SLWD/ALU-UNION = รุ่น/สีเดียวกัน ยาวกว่า (หรือประตู↔หน้าต่างเส้นโรงงานเดียวกัน 15/12) · รหัสที่อ่านขนาดไม่ได้ = ให้พิมพ์เลือกเองแบบเดิม
    const GLS_COLOR = { C: 'ใส', G: 'เขียว', B: 'ชาดำ', F: 'ฝ้า' };
    function glassOf(code) {
        code = String(code || '');
        const d = code.match(/-([0-9]+(?:\.[0-9]+)?)x([0-9]+(?:\.[0-9]+)?)$/);
        if (!d) return null;
        const m1 = code.match(/^[A-Z]+-กระจก-([^-]+)-/), m2 = code.match(/^GLS-([CGBF])-/);
        return {
            a: Number(d[1]), b: Number(d[2]),
            color: m1 ? m1[1] : (m2 ? GLS_COLOR[m2[1]] : null),
            group: /^BIG-/.test(code) ? 'BIG' : /^GLS-/.test(code) ? 'GLS' : /^(SLWD|SLD)-/.test(code) ? 'SLIDE' : null
        };
    }
    const mmTxt = cm => String(Math.round(Number(cm) * 100) / 10);
    const mmInt = cm => Math.round(Number(cm) * 10);
    // 📐 งานขนาดพิเศษ (24/12/2569 · ใบ 452/24 ตัดตามการ์ดแล้วได้ขนาดของรุ่น): รหัสชิ้น = ขนาดของรุ่น · ขนาดที่ต้องตัดจริง = cust_cut จากฐาน
    //   ฐาน: custom-size-step3-20261224.sql (cust_size = ลูกค้าสั่ง · cust_cut = ชิ้นนี้ตัดเท่าไร · '?' = คำนวณไม่ได้ · ว่าง = เท่ารุ่น) — ยังไม่รัน = หน้าทำงานแบบเดิม
    const SIZE_TAIL = /-[0-9]+(?:\.[0-9]+)?(?:x[0-9]+(?:\.[0-9]+)?)?$/;
    const custCut = j => (/^[0-9]+(\.[0-9]+)?(x[0-9]+(\.[0-9]+)?)?$/.test(String((j && j.cust_cut) || '')) ? String(j.cust_cut) : '');
    const cutCode = j => { const c = custCut(j), code = String((j && j.item_code) || ''); return c ? code.replace(SIZE_TAIL, '-' + c) : code; };   // รหัสที่แทนขนาดด้วยขนาดลูกค้า (ใช้คิด/วาดเท่านั้น)
    const sizeMm = code => { const m = String(code || '').match(SIZE_TAIL); return m ? m[0].slice(1).split('x').map(v => mmTxt(v)).join('×') : ''; };
    // งานขนาดพิเศษบอกเป็น ซม. (เจ้าของสั่ง 24/12/2569 · ตรงกับเลขในรหัสชิ้น) · งานปกติและรูปที่รวมหลายใบงาน ยังเป็น มม. เหมือนเดิม
    const cmTxt = cm => String(Math.round(Number(cm) * 100) / 100);
    const sizeCm = code => { const m = String(code || '').match(SIZE_TAIL); return m ? m[0].slice(1).split('x').map(v => cmTxt(v)).join('×') : ''; };
    const isCust = j => !!(j && j.cust_size);
    const lenTxt = (j, cm) => isCust(j) ? cmTxt(cm) + ' ซม.' : mmInt(cm) + ' มม.';
    const areaTxt = (j, g) => isCust(j) ? cmTxt(g.a) + '×' + cmTxt(g.b) + ' ซม.' : mmTxt(g.a) + '×' + mmTxt(g.b) + ' มม.';
    const nameOf = j => esc(j.item_name || j.item_code) + (custCut(j) ? ' <b class="fcb-cutto">→ ตัด ' + sizeCm(cutCode(j)) + ' ซม.</b>' : '');
    const orderedTxt = s => esc(String(s || '').replace('x', ' × ')) + ' ซม.';
    // 🛠️📐 เคลมที่กรอกขนาดใหม่ (หน้าเคลม 28/12/2569): ขนาดเดิมอาจมีในชั้น แต่ต้องตัดลงก่อนส่ง · หมายเหตุการ์ด "📐 ขนาดใหม่ 137.4 (เดิม 137.9)"
    const isClaimSz = j => !!custCut(j) && String(j.note || '').startsWith('🛠️ เคลม') && String(j.note).includes('📐 ขนาดใหม่');
    const claimBase = j => (String(j.note || '').match(/\(เดิม ([0-9.]+(?:x[0-9.]+)?)\)/) || [])[1];
    // แถบม่วงบนการ์ด: บอกขนาดที่ลูกค้าสั่ง + ขนาดที่ต้องตัดชิ้นนี้ · หลายใบงานในการ์ดเดียว = บอกเลขใบงานด้วย
    function custBanner(list) {
        const js = (list || []).filter(j => j && j.cust_size);
        return js.map(j => {
            const c = custCut(j), who = list.length > 1 ? 'ใบ ' + esc(j.production_number || '-') + ' · ' : '';
            if (isClaimSz(j)) return '<div class="fcb-cust">📐 ' + who + 'เคลม — ลดขนาดจากเดิม ' + orderedTxt(claimBase(j) || sizeCm(j.item_code))
                + '<div>✂️ ตัดชิ้นนี้ <b>' + sizeCm(cutCode(j)) + ' ซม.</b> <small>(ไม่ใช่ ' + sizeCm(j.item_code) + ' ตามเลขในรหัส' + (j._grp ? ' · ในรูปเขียน ' + sizeMm(cutCode(j)) + ' มม.' : '') + ')</small></div></div>';
            return '<div class="fcb-cust' + (c || j.cust_cut ? '' : ' same') + '">📐 ' + who + 'งานขนาดพิเศษ ลูกค้าสั่ง <b>' + orderedTxt(j.cust_size) + '</b>'
                + (c ? '<div>✂️ ตัดชิ้นนี้ <b>' + sizeCm(cutCode(j)) + ' ซม.</b> <small>(ไม่ใช่ ' + sizeCm(j.item_code) + ' — เลขในรหัสเป็นขนาดของรุ่น' + (j._grp ? ' · ในรูปเขียน ' + sizeMm(cutCode(j)) + ' มม.' : '') + ')</small></div>'
                    : j.cust_cut ? '<div>⚠️ ชิ้นนี้ระบบคำนวณขนาดไม่ได้ — <b>วัดเอง/ถามหัวหน้าก่อนตัด</b> อย่าตัดตามเลขในรหัส</div>'
                        : '<div><small>ชิ้นนี้ขนาดเท่าของรุ่น ตัดตามการ์ดได้เลย</small></div>') + '</div>';
        }).join('');
    }
    const KERF = 0.5;   // อลู: เผื่อคมใบเลื่อย 5 มม. ต่อรอยตัด (ใบตัดโรงงาน 5 มม.) · กระจกกรีดหัก ไม่ต้องเผื่อ
    const ALU_RE = /^(.+)-([0-9]+(?:\.[0-9]+)?)$/;
    // กรอบมุ้งกว้าง ↔ กรอบมุ้งสูง ตัดจากเส้นโรงงานเดียวกัน (P027 ขาว · P028 ดำ) → ตัดลงแทนกันได้ (เจ้าของสั่ง 12/12/2569 · ฐาน fresh-cut-net-swap-20261212)
    //   ยังต้องรุ่นเดียวกัน (หน้าต่าง/ประตู) สีเดียวกัน และยาวกว่า · รายการบอกชื่อชิ้นเมื่อคนละชื่อ เช่น "กรอบมุ้งกว้าง ยาว 829 มม."
    const aluKey = pre => String(pre || '').replace(/-กรอบมุ้ง(กว้าง|สูง)-/, '-กรอบมุ้ง-');
    // ประตู ↔ หน้าต่าง ใช้แทนกันได้ ถ้าตัดจากเส้นโรงงานรหัสเดียวกัน (พี่จั๊บขอ 15/12/2569 · ฐาน fresh-cut-same-line-20261215)
    //   ตามตาราง "🧩 ชิ้นใน ERP ตัดจากเส้นไหน" หน้า 🪚 สั่งตัดอลูมิเนียม (แถวที่ยืนยันแล้ว) เช่น ขวางบน ขาว ประตู/หน้าต่าง = P009
    //   เฟรมบน ประตู P020 / หน้าต่าง P-034 คนละเส้น → ไม่ขึ้น · ฐานยังไม่รัน/โหลดไม่ได้ = เหมือนเดิม (รุ่นเดียวกันเท่านั้น)
    let lineMap = null, lineFailAt = 0;
    async function loadLineMap() {
        if (lineMap || Date.now() - lineFailAt < SRC_TTL) return lineMap;
        try {
            const { data, error } = await db().rpc('rpc_alu_line_map');
            if (error) throw error;
            lineMap = data && typeof data === 'object' ? data : {};
        } catch (_) { lineFailAt = Date.now(); }
        return lineMap;
    }
    const sameLine = (a, b) => aluKey(a) === aluKey(b) || !!(lineMap && lineMap[a] && lineMap[a] === lineMap[b]);
    // ท่อนคนละรุ่น/คนละชื่อกับที่ต้องการ → บอกในรายการให้หยิบถูกชั้น เช่น "🚪 ขวางบน ประตู ยาว 878 มม."
    function otherTxt(src, need) {
        const ms = String(src).split('-')[0], mn = String(need).split('-')[0];
        if (ms !== mn) return (ms === 'SLD' ? '🚪 ' : '🪟 ') + partName(src) + ' ' + (ms === 'SLD' ? 'ประตู' : ms === 'SLWD' ? 'หน้าต่าง' : ms) + ' ';
        return partName(src) !== partName(need) ? partName(src) + ' ' : '';
    }
    // เศษรวมของทั้งงาน = (ท่อน/แผ่นที่ต้องหยิบ × ขนาด) − (ชิ้นที่ได้ × ขนาดชิ้น) · อลูคิดเป็นความยาว กระจกคิดเป็นพื้นที่
    //   มีพอทำครบขึ้นก่อน → เศษรวมน้อยสุด → เศษเท่ากัน: ขนาดเล็กกว่าก่อน (เก็บอันใหญ่ไว้งานใหญ่)
    //   ไม่พอทำครบทุกอัน → อันที่ได้ชิ้นมากสุดก่อน แล้วค่อยดูเศษ
    // ♻️ ตัดเศษเก็บเข้าสต็อก (เจ้าของสั่ง 26/12/2569 · เคส 483/26: ท่อน 191 ตัด 145.5 เศษ 45 → ตัดต่อเป็น 35.5 ได้)
    //   เก็บเฉพาะขนาดที่มีใบใช้จริงใน 8 สัปดาห์ และเก็บแล้วไม่เกินที่ใช้ใน 8 สัปดาห์ (กันล้นชั้น)
    let useMap = null, allAlu = [];
    //   ถามได้เฉพาะการ์ดที่บันทึกพร้อมกันได้ (rpc_fresh_cut_done_keep) และรู้ขนาดที่ตัดจริง (ขนาดลูกค้า '?' = ไม่รู้ว่าเศษเหลือเท่าไร)
    const canKeep = j => !j.is_glass && !j.no_keep && !(j.cust_cut && !custCut(j));
    const useOf = code => Number(useMap && useMap[code]) || 0;
    function offcuts(s, tl, take, cut) {   // เศษของแต่ละท่อน (ซม.) หักรอยเลื่อยแล้ว
        const a = [];
        for (let i = 0, rest = cut; i < take; i++) { const k = Math.max(0, Math.min(s.per, rest)); rest -= k; a.push(Math.max(0, Math.round((s.sz - k * (tl + KERF)) * 100) / 100)); }
        return a;
    }
    function recutOf(s, tl, take, cut) {
        if (!useMap || !(take > 0) || !(cut > 0)) return null;
        const pre = String(s.product_code).match(ALU_RE), offs = offcuts(s, tl, take, cut);
        if (!pre) return null;
        let best = null, idle = null;
        allAlu.forEach(x => {
            if (!sameLine(x.pre, pre[1])) return;
            const each = offs.map(o => Math.max(0, Math.min(2, Math.floor((o + KERF) / (x.L + KERF) + 1e-9)))), fit = each.reduce((p, q) => p + q, 0);
            if (!fit) return;
            const used = useOf(x.code), room = Math.max(0, used - x.qty), qty = Math.min(fit, room);
            const c = { code: x.code, L: x.L, loc: x.loc, have: x.qty, used, qty, each, offs, len: qty * x.L };
            if (qty > 0) { if (!best || c.len > best.len || (c.len === best.len && c.have < best.have)) best = c; }
            else if (!idle || c.L > idle.L) idle = c;
        });
        if (best) { let r = best.qty; best.per = best.each.map(k => { const g = Math.min(k, r); r -= g; return g; }); best.toss = best.offs.map((o, i) => Math.max(0, Math.round((o - best.per[i] * (best.L + KERF)) * 100) / 100)); return best; }
        return { none: true, idle, offs };
    }
    function rankWaste(arr, left) {
        const n = Math.max(1, Number(left) || 1), r2 = x => Math.round(x * 100) / 100;
        return arr.map(s => {
            const per = Math.max(1, s.per), need = Math.ceil(n / per), have = Math.max(1, Number(s.quantity) || 0);
            const take = Math.min(need, have), cut = Math.min(n, take * per), scrap = r2(take * s.sz - cut * s.tsz);
            // ท่อนที่หยิบแล้วจะเหลือไม่ถึงจุดเตือน = ไม่นับแต้มเศษเก็บได้ (ไม่ดึงของใกล้หมดมาตัดลง)
            const rc = s.keep ? recutOf(s, s.tsz, take, cut) : null, low = Number(s.near_stock_point) > 0 && have - take < Number(s.near_stock_point);
            const net = rc && !rc.none ? r2(scrap - rc.len) : scrap;
            return Object.assign(s, { _ok: have >= need, _cut: cut, _scrap: scrap, _rc: rc, _low: low, _rank: low || (rc && Math.max(...rc.offs) > s.sz / 2) ? scrap : net,   // เศษยาวเกินครึ่งท่อน = เอาท่อนยาวมาตัดชิ้นสั้น ไม่นับแต้ม
                waste: Math.max(0, Math.round(net / (take * s.sz) * 100)) });
        }).sort((p, q) => (q._ok - p._ok) || (p._ok ? 0 : q._cut - p._cut) || (p._rank - q._rank) || (p.sz - q.sz)
            || String(p.product_code).localeCompare(q.product_code));
    }
    function nearest(j, list) {
        const others = list.filter(s => s.product_code !== j.item_code);
        if (j.is_glass) {
            const t = glassOf(cutCode(j));
            if (!t || !t.color) return null;
            return rankWaste(others.map(s => {
                const g = glassOf(s.product_code);
                if (!g || g.group === 'BIG' || g.color !== t.color || (t.group && g.group !== t.group)) return null;
                const per = Math.max(
                    g.a >= t.a && g.b >= t.b ? Math.floor(g.a / t.a + 1e-9) * Math.floor(g.b / t.b + 1e-9) : 0,
                    g.a >= t.b && g.b >= t.a ? Math.floor(g.a / t.b + 1e-9) * Math.floor(g.b / t.a + 1e-9) : 0);
                if (!per) return null;
                return Object.assign({}, s, { per, area: g.a * g.b, side: Math.max(g.a, g.b), sz: g.a * g.b, tsz: t.a * t.b,
                    size: areaTxt(j, g), waste: Math.round((1 - Math.min(per, Math.max(1, leftOf(j))) * t.a * t.b / (g.a * g.b)) * 100) });
            }).filter(Boolean), leftOf(j));
        }
        const t = cutCode(j).match(ALU_RE);
        if (!t || !/^(SLD|SLWD|ALU-UNION)-/.test(j.item_code)) return null;
        const tl = Number(t[2]), minL = custCut(j) ? tl - 0.05 : tl + 1e-9;   // ขนาดลูกค้า: ท่อนยาวเท่ากันพอดีก็ใช้ได้
        return rankWaste(others.map(s => {
            const m = String(s.product_code).match(ALU_RE);
            if (!m || !sameLine(m[1], t[1]) || !(Number(m[2]) >= minL)) return null;
            const L = Number(m[2]), per = Math.max(1, Math.floor((L + KERF) / (tl + KERF) + 1e-9));
            return Object.assign({}, s, { keep: canKeep(j), per, area: L, side: L, sz: L, tsz: tl,
                size: otherTxt(s.product_code, j.item_code) + 'ยาว ' + lenTxt(j, L), waste: Math.round((1 - Math.min(per, Math.max(1, leftOf(j))) * tl / L) * 100) });
        }).filter(Boolean), leftOf(j));
    }

    // ขนาดอ่านง่ายจากรหัส (กระจก = กว้าง×สูง มม. · อลู = ยาว มม.) · อ่านไม่ได้ = ''
    function sizeOf(code, glass) {
        if (glass) { const g = glassOf(code); return g ? mmTxt(g.a) + '×' + mmTxt(g.b) + ' มม.' : ''; }
        const m = String(code || '').match(ALU_RE);
        return m ? 'ยาว ' + mmInt(m[2]) + ' มม.' : '';
    }

    // อันที่ใช้ไม่ได้ (เจาะแล้ว/แตก/หาไม่เจอ) จำไว้ในเครื่องนี้ → ขึ้นอันถัดไป
    const skipKey = id => 'fcbSkip:' + id;
    const skipsOf = id => { try { const a = JSON.parse(localStorage.getItem(skipKey(id)) || '[]'); return Array.isArray(a) ? a : []; } catch (_) { return []; } };
    const setSkips = (id, a) => { try { if (a.length) localStorage.setItem(skipKey(id), JSON.stringify(a.slice(-40))); else localStorage.removeItem(skipKey(id)); } catch (_) {} };
    // แผ่น/ท่อนที่ระบบเลือกให้: เศษรวมน้อยสุดที่ยังไม่ถูกบอกว่าใช้ไม่ได้ (มีพอทำครบขึ้นก่อน · 12/12/2569)
    function pickOf(j) {
        const n = j._near;
        if (!Array.isArray(n)) return null;
        const sk = skipsOf(j.id), ok = n.filter(s => !sk.includes(s.product_code));
        if (!ok.length) return { none: true, skipped: n.length - ok.length };
        const left = leftOf(j);
        const s = rankWaste(ok, left)[0];
        const take = Math.max(1, Math.min(Number(s.quantity) || 0, Math.ceil(left / s.per))), cut = Math.min(left, take * s.per);
        return { s, take, cut, skipped: n.length - ok.length, rc: s.keep ? recutOf(s, s.tsz, take, cut) : null };
    }

    // ── วาดรูป ──
    const B = () => window.BigSheet || null;
    function sheetSvg(sheet, rects, labelOf) {
        const E = B();
        return E ? E.svg(sheet, rects, { width: 560, labelOf, maxFont: 15 }) : '';
    }
    // กระจกจากแผ่นที่ใหญ่กว่า: เรียงชิ้นเป็นตาราง (หมุนได้) · วาดแนวนอนเสมอ
    function glassBiggerSvg(j, s, n) {
        const t = glassOf(cutCode(j)), g = glassOf(s.product_code);
        if (!t || !g) return '';
        let A = g.a, Bb = g.b;
        if (Bb > A) { A = g.b; Bb = g.a; }
        const o1 = { pw: t.a, ph: t.b }, o2 = { pw: t.b, ph: t.a };
        const fit = o => o.pw <= A + 1e-9 && o.ph <= Bb + 1e-9 ? Math.floor(A / o.pw + 1e-9) * Math.floor(Bb / o.ph + 1e-9) : 0;
        const o = fit(o1) >= fit(o2) ? o1 : o2, cols = Math.max(1, Math.floor(A / o.pw + 1e-9));
        const rects = [];
        for (let i = 0; i < n; i++) rects.push({ x: (i % cols) * o.pw, y: Math.floor(i / cols) * o.ph, w: o.pw, h: o.ph, kind: 'c', key: '' });
        const tx = isCust(j) ? cmTxt : mmTxt;
        return sheetSvg({ a: A, b: Bb }, rects, r => tx(r.w) + '×' + tx(r.h));
    }
    // เส้นอลู: [หัวเส้น][ท่อน…][เศษ] · เส้นแดง = จุดเลื่อย · หน่วย มม.
    function barSvg(total, trim, kerf, pieces, note, cm, keep) {   // keep = ท่อนที่ตัดจากเศษ เก็บเข้าสต็อก (มม.)   // cm = เขียนเลขในรูปเป็น ซม. (งานขนาดพิเศษ)
        const u = v => cm ? cmTxt(v / 10) : v;
        const W = 560, y = 16, h = 36, sc = W / total;
        const p = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 0 ' + (W + 2) + ' ' + (y + h + 22) + '" style="max-width:100%;height:auto;display:block">'];
        p.push('<rect x="0" y="' + y + '" width="' + W + '" height="' + h + '" fill="rgba(148,163,184,.25)" stroke="#64748b" stroke-dasharray="5 3"/>');
        let x = 0;
        if (trim > 0) {
            p.push('<rect x="0" y="' + y + '" width="' + (trim * sc).toFixed(1) + '" height="' + h + '" fill="#94a3b8"/>');
            p.push('<text x="0" y="' + (y + h + 15) + '" font-size="11" fill="#475569" font-family="Kanit,Tahoma,sans-serif">↑ หัวเส้น ' + trim + ' (ตัดทิ้ง)</text>');
            x = trim;
        }
        pieces.concat(keep || []).forEach((len, i) => {
            const kp = i >= pieces.length, C = kp ? ['rgba(13,148,136,.22)', '#0d9488', '#0f766e', '#115e59'] : ['rgba(234,88,12,.18)', '#ea580c', '#c2410c', '#9a3412'];
            const cx = (x + len / 2) * sc, w = len * sc;
            p.push('<rect x="' + (x * sc).toFixed(1) + '" y="' + y + '" width="' + w.toFixed(1) + '" height="' + h + '" fill="' + C[0] + '" stroke="' + C[1] + '" stroke-width="1.6"/>');
            if (w > 26) p.push('<text x="' + cx.toFixed(1) + '" y="' + (y + h / 2 + 1) + '" font-size="' + (w > 60 ? 15 : 11) + '" font-weight="700" text-anchor="middle" dominant-baseline="middle" fill="' + C[2] + '" font-family="Kanit,Tahoma,sans-serif">' + u(len) + '</text>');
            if (w > 34) p.push('<text x="' + cx.toFixed(1) + '" y="' + (y - 4) + '" font-size="10.5" text-anchor="middle" fill="' + C[3] + '" font-family="Kanit,Tahoma,sans-serif">' + (kp ? '♻️ เก็บ' : 'ท่อน ' + (i + 1)) + '</text>');
            x += len;
            p.push('<line x1="' + ((x + kerf / 2) * sc).toFixed(1) + '" y1="' + (y - 5) + '" x2="' + ((x + kerf / 2) * sc).toFixed(1) + '" y2="' + (y + h + 5) + '" stroke="#dc2626" stroke-width="2"/>');
            x += kerf;
        });
        const left = Math.max(0, Math.round(total - x));
        if (left * sc > 30) p.push('<text x="' + ((x + left / 2) * sc).toFixed(1) + '" y="' + (y + h / 2 + 1) + '" font-size="' + (left * sc < 70 ? 11 : 13) + '" text-anchor="middle" dominant-baseline="middle" fill="#475569" font-family="Kanit,Tahoma,sans-serif">เศษ ' + u(left) + '</text>');
        p.push('<text x="' + W + '" y="' + (y + h + 15) + '" font-size="11" text-anchor="end" fill="#475569" font-family="Kanit,Tahoma,sans-serif">' + esc(note) + '</text>');
        p.push('</svg>');
        return p.join('');
    }

    // ── 🧱 อลูเส้นเต็ม: รวมใบงานที่ใช้เส้นเต็มรหัสเดียวกัน แล้วจัดเส้น (หัวเส้น 50 · ใบเลื่อย 5 มม. เหมือนใบสั่งตัด) ──
    function buildGroups() {
        const P = window.AluCutPlan, map = new Map();
        jobs.forEach(j => { j._grp = null; });
        if (!P) return [];
        jobs.filter(j => j.cut_from === 'raw' && !j.is_glass && leftOf(j) > 0 && j.bar_profile && Number(j.bar_mm) > 0 && Number(j.cut_len_cm) > 0)
            .forEach(j => { const k = j.bar_profile; if (!map.has(k)) map.set(k, []); map.get(k).push(j); });
        const out = [];
        for (const [prof, list] of map) {
            const barLen = Number(list[0].bar_mm);
            let plan = null;
            try { plan = P.plan({ barLen, demand: list.map(j => ({ len: mmInt(j.cut_len_cm), qty: leftOf(j) })) }); } catch (_) { plan = null; }
            if (!plan || !plan.ok || !Array.isArray(plan.patterns)) continue;   // จัดไม่ได้ (ท่อนยาวเกินเส้น) → การ์ดแบบเดิม
            const key = 'g' + out.length;
            list.forEach(j => { j._grp = key; });
            out.push({ key, prof, name: list[0].bar_name, barLen, plan, list,
                created_at: list.reduce((m, j) => (new Date(j.created_at) < new Date(m) ? j.created_at : m), list[0].created_at) });
        }
        return out;
    }

    // ── การ์ด ──
    function topRow(tag, t, kind) {
        const h = hoursAgo(t), late = h >= LATE_H;
        return { late, html: '<div class="fcb-top"><span class="fcb-tl">' + kindPill(kind) + '<span class="fcb-tag">' + tag + '</span></span><span class="fcb-age">' + (late ? '🟥 ค้าง ' : '⏱ ') + ageText(h) + '</span></div>' };
    }
    const printBtn = '<button type="button" class="fcb-btn ghost sm" data-fc="print">🖨 พิมพ์</button>';
    const roLine = '<div class="fcb-ro">ดูอย่างเดียว (ไม่มีสิทธิ์จ่ายวัสดุ)</div>';
    const jobRef = j => esc(j.production_number || '-') + (j.order_number ? ' <small>#' + esc(j.order_number) + '</small>' : '');
    // แถบเลขใบงาน + เลขออเดอร์ ตัวใหญ่ใต้หัวการ์ด (เจ้าของขอ 11/12/2569: เลขออเดอร์เดิมตัวเล็กอยู่ท้ายการ์ด หายาก)
    // + SKU สินค้าของใบงาน + SKU ชิ้นส่วน/วัสดุใน BOM (เจ้าของขอ 11/12/2569) · ใบงานเดียวกันหลายชิ้น = รวมเป็นแถวเดียว
    function jobBar(list) {
        const map = new Map();
        (list || []).forEach(j => {
            if (!j) return;
            const pn = j.production_number, on = j.order_number, sku = j.product_code, part = j.item_code;
            if (!pn && !on && !sku) return;
            const k = (pn || '') + '|' + (on || '') + '|' + (sku || '');
            if (!map.has(k)) map.set(k, { pn, on, sku, parts: [] });
            const pt = part ? esc(part) + (custCut(j) ? ' <span class="fcb-pcut">✂️ ตัดเหลือ ' + sizeCm(cutCode(j)) + ' ซม.</span>' : '') : '';
            if (pt && !map.get(k).parts.includes(pt)) map.get(k).parts.push(pt);
        });
        const rows = [...map.values()].map(r => '<span class="fcb-chip">' + picHtml(r.sku) + '<span class="fcb-chip-t">📄 ใบงาน <b>' + esc(r.pn || '-') + '</b>'
            + (r.on ? '<span class="fcb-ord">ออเดอร์ <b>#' + esc(r.on) + '</b></span>' : '')
            + (r.sku ? '<span class="fcb-sku">📦 สินค้า <b>' + esc(r.sku) + '</b></span>' : '')
            + (r.parts.length ? '<span class="fcb-part">🔩 ชิ้นส่วน/วัสดุ (BOM) <b>' + r.parts.join(', ') + '</b></span>' : '') + '</span></span>');
        const w = waitIn(list);
        return (w ? waitBanner(w) : '') + custBanner(list) + (rows.length ? '<div class="fcb-job">' + rows.join('') + '</div>' : '');
    }

    // 🖼️ รูปแบบบาน (รูปสินค้าในตาราง product_images) ขนาดเล็กหน้าแถบใบงาน (เจ้าของขอ 12/12/2569)
    // ใช้ตัวโหลดรูปของหน้าเตรียมวัสดุถ้ามี (จำรูปร่วมกับการ์ดออเดอร์ ไม่ดึงซ้ำ) · ไม่มีรูป = ไม่โชว์กล่อง
    const picCache = new Map();   // SKU → url · '' = ไม่มีรูป
    const picKey = s => String(s || '').trim().toUpperCase();
    const picImg = (k, u) => '<img src="' + esc(u) + '" alt="รูปแบบบาน ' + esc(k) + '" title="แตะเพื่อดูรูปใหญ่">';
    function picHtml(sku) {
        const k = picKey(sku);
        if (!k || picCache.get(k) === '') return '';
        const u = picCache.get(k);
        return '<span class="fcb-ppic" data-fcb-ppic="' + esc(k) + '">' + (u ? picImg(k, u) : '') + '</span>';
    }
    async function picLoad(root) {
        const boxes = [...root.querySelectorAll('[data-fcb-ppic]')].filter(b => !b.querySelector('img'));
        if (!boxes.length) return;
        const want = [...new Set(boxes.map(b => b.dataset.fcbPpic))].filter(k => !picCache.has(k));
        if (want.length && typeof window.getMaterialProductImage === 'function') {
            await Promise.all(want.map(async k => {
                let u = null;
                try { u = await window.getMaterialProductImage(k); } catch (_) { u = null; }
                picCache.set(k, u || '');
            }));
        } else if (want.length && db()) {
            const { data, error } = await db().from('product_images').select('sku, image_url').in('sku', want);
            if (error) return;   // โหลดไม่ได้ = ปล่อยกล่องว่างไว้ รอบหน้าลองใหม่
            const got = new Map((data || []).map(r => [picKey(r.sku), r.image_url || '']));
            want.forEach(k => picCache.set(k, got.get(k) || ''));
        }
        boxes.forEach(b => {
            if (!b.isConnected) return;
            const k = b.dataset.fcbPpic, u = picCache.get(k);
            if (u) b.innerHTML = picImg(k, u);
            else if (u === '') b.remove();
        });
    }

    // 📐 ใบ 📐 ที่ออฟฟิศจัดผังแล้ว
    // ใบจากแผ่นในสต็อก (เมย์ขอ 09/12): ออฟฟิศเลือกแผ่นหน้าต่าง/ประตูที่เหลือเศษน้อยสุดให้ → การ์ดสีเหลือง บอกขนาดชัด ห้ามหยิบแผ่นอื่น
    const isBigSrc = code => /^BIG-/.test(String(code || ''));
    const srcKind = code => (/^SLD-/.test(String(code || '')) ? 'ประตู' : /^SLWD-/.test(String(code || '')) ? 'หน้าต่าง' : '');
    function sheetCard(s) {
        const big = isBigSrc(s.source);
        // ♻️ แผ่นเศษ (11/12/2569): ใบที่ตัดจากแผ่นเศษ / ใบลงขนาดแผ่นเศษที่เก็บครบ 7 วัน (ระบบจัดผังให้)
        const off = s.offcut_id != null, cut = off && !!s.cutdown;
        const top = topRow((off ? (cut ? '♻️ ลงขนาดแผ่นเศษ (เก็บครบ 7 วัน)' : '♻️ ตัดจากแผ่นเศษ')
            : big ? '📐 ตัดจากแผ่นใหญ่' : '🔽 ตัดจากแผ่นในสต็อก') + ' · ใบ ' + esc(s.job_no), s.created_at, GLS_KIND);
        const g = off ? null : glassOf(s.source);
        const sheet = s.sheet && s.sheet.a ? s.sheet : (g ? { a: g.a, b: g.b } : null);
        // ขนาดที่ตัดได้จริง = ปัดลงเป็น มม. (72 นิ้ว = 1828 ไม่ใช่ 1829 · เจ้าของยืนยัน 08/12) · รหัส BIG เขียน 243.8x182.9 (ปัด ซม.) จึงใช้ขนาดแผ่นในใบก่อน
        const mmDown = cm => Math.floor(Number(cm) * 10 + 1e-6);
        // แผ่นในสต็อก = ขนาดตามรหัสจริง (เช่น 429.8) ไม่ปัดลง
        const size = sheet ? (big ? mmDown(sheet.a) + '×' + mmDown(sheet.b) : mmTxt(sheet.a) + '×' + mmTxt(sheet.b)) + ' มม.' : esc(s.source);
        const lays = Array.isArray(s.layouts) ? s.layouts : [];
        // ชิ้นที่ออฟฟิศให้ระบบลดให้พอดีแผ่น (rect มีขนาดเดิม ow/oh) → ตัดตามขนาดในรูป + "(ลด 2 มม.)"
        const shrinkTxt = r => (B() && B().shrinkText ? B().shrinkText(r) : '');
        const label = r => (r.kind === 'o' ? '♻️ เก็บเป็นแผ่นเศษ\n' : r.kind === 'c' ? (r.key ? r.key + '\n' : '') : '') + mmTxt(r.w) + '×' + mmTxt(r.h) + (shrinkTxt(r) ? '\n' + shrinkTxt(r) : '');
        const offPlan = (Array.isArray(s.offcuts) ? s.offcuts : []).reduce((a, o) => a + (Number(o.qty) || 0), 0);
        const hasOffRect = lays.some(l => (l.rects || []).some(r => r.kind === 'o'));
        const shr = {};
        lays.forEach(l => (l.rects || []).forEach(r => { if (r.ow > 0 && !shr[r.key]) shr[r.key] = r; }));
        const cutTxt = p => {
            const c = shr[p.letter] && B() && B().cutSize ? B().cutSize(shr[p.letter], p.w, p.h) : null;
            return c ? ' <b>→ ตัด ' + mmTxt(c.w) + '×' + mmTxt(c.h) + '</b> ' + shrinkTxt(shr[p.letter]) : '';
        };
        const ps = Array.isArray(s.pieces) ? s.pieces : [];
        const outs = (Array.isArray(s.outputs) ? s.outputs : []).reduce((a, o) => a + (Number(o.qty) || 0), 0);
        const short = !off && Number(s.source_qty) < Number(s.sheets);
        const what = off ? 'แผ่นเศษ ' + esc(s.source) : big ? 'แผ่นใหญ่' : 'แผ่น' + srcKind(s.source);
        const loc = off ? s.offcut_loc : s.source_loc;
        const custPs = ps.filter(p => /ขนาดลูกค้า [0-9]/.test(String(p.label || '')));
        let h = '<div class="fcb-card fk-gls' + (top.late ? ' late' : '') + '" data-card="bs' + esc(s.id) + '">' + top.html + jobBar(ps)
            + (custPs.length ? '<div class="fcb-cust">📐 งานขนาดพิเศษ — ' + custPs.map(p => 'ชิ้น <b>' + esc(p.letter) + '</b> ' + cmTxt(p.w) + '×' + cmTxt(p.h) + ' ซม.' + (p.production_number ? ' (ใบ ' + esc(p.production_number) + ')' : '')).join(' · ')
                + '<div><small>รูปด้านล่างเป็นขนาดของลูกค้าแล้ว ตัดตามรูปได้เลย (เลขในรูปเป็น มม.)</small></div></div>' : '')
            + '<div class="fcb-who">' + (cut ? '♻️ ระบบจัดผังลงขนาดให้ (แผ่นเศษเก็บครบ 7 วัน ไม่มีงานใช้) — ขนาดที่สต็อกใกล้หมดก่อน'
                : '📐 ออฟฟิศจัดผังให้แล้ว' + (s.created_by ? ' (' + esc(String(s.created_by).split('@')[0]) + ')' : '')) + '</div>'
            + '<div class="fcb-take">หยิบ <b>' + what + ' ' + esc(s.color) + ' ' + size + '</b>' + (off ? '' : ' × ' + num(s.sheets) + ' แผ่น')
            + (loc ? ' <span class="fcb-loc">📍 ' + esc(loc) + '</span>' : '') + '</div>'
            + (off ? '<div class="fcb-warn">⚠️ หาแผ่นที่เขียนเลข <b>' + esc(s.source) + '</b> ไว้ — วัดให้ได้ ' + size + ' ก่อนตัด</div>'
                : big ? '' : '<div class="fcb-warn">⚠️ หยิบ' + what + 'ขนาด ' + size + ' เท่านั้น — ออฟฟิศเลือกแผ่นที่ตัดแล้วเหลือเศษน้อยสุดไว้ให้ อย่าเอาแผ่นใหญ่กว่ามาตัด</div>')
            + (short ? '<div class="fcb-warn">⚠️ ในระบบมี' + what + 'ขนาดนี้แค่ ' + num(s.source_qty) + ' แผ่น — ถ้ามีจริงมากกว่านี้ แจ้งออฟฟิศให้ลงยอดก่อน</div>' : '')
            + lays.map((l, i) => '<div class="fcb-pic">' + (lays.length > 1 || Number(l.count) > 1 ? '<div class="fcb-pich">แบบที่ ' + (i + 1) + ' · ตัดแบบนี้ ' + num(l.count) + ' แผ่น</div>' : '')
                + (sheet ? sheetSvg(sheet, l.rects || [], label) : '') + '</div>').join('')
            + '<div class="fcb-legend2"><span><i style="background:#ea580c"></i>ชิ้นที่ต้องส่ง (ตัวอักษร)</span><span><i style="background:#2563eb"></i>ขนาดที่สต็อกขาด</span>'
            + '<span><i style="background:#16a34a"></i>เติมเข้าสต็อก</span>' + (hasOffRect ? '<span><i style="background:#0d9488"></i>♻️ เก็บเป็นแผ่นเศษ (เส้นประ)</span>' : '')
            + '<span>พื้นเทา = เศษทิ้ง</span><span>หน่วย มม.</span></div>'
            + (ps.length ? '<div class="fcb-meta">ชิ้นที่ต้องส่ง: ' + ps.map(p => '<b>' + esc(p.letter) + '</b> ' + mmTxt(p.w) + '×' + mmTxt(p.h) + cutTxt(p) + ' ×' + num(p.qty)
                + (p.production_number ? ' (ใบงาน ' + esc(p.production_number) + ')' : (p.label ? ' (' + esc(p.label) + ')' : ''))).join(' · ') + '</div>' : '')
            + (outs ? '<div class="fcb-meta">เข้าสต็อก ' + num(outs) + ' ชิ้น (ระบบเพิ่มยอดให้ตอนกดตัดครบ)</div>' : '')
            + (offPlan ? '<div class="fcb-meta">♻️ เก็บแผ่นเศษ ' + num(offPlan) + ' แผ่น — กดตัดครบแล้วระบบให้เลข <b>เขียนเลขบนแผ่น</b> แล้ววางที่ชั้นแผ่นเศษ</div>' : '')
            + (s.note && !cut ? '<div class="fcb-meta">📝 ' + esc(s.note) + '</div>' : '');
        if (s.prep_note) {
            h += '<div class="fcb-flag">⚠️ แจ้งออฟฟิศแล้ว: ' + esc(s.prep_note) + '<small> — ' + esc(String(s.prep_note_by || '').replace(/ \(.*\)$/, '')) + '</small>'
                + '<div>รอออฟฟิศลงยอดที่ตัดได้จริงที่หน้า 📐</div></div>'
                + '<div class="fcb-act">' + printBtn + '</div>';
        } else if (canDo()) {
            h += '<div class="fcb-act"><button type="button" class="fcb-btn ok big" data-fc="bsdone" data-sid="' + esc(s.id) + '">✅ ตัดครบตามรูป</button>'
                + '<button type="button" class="fcb-btn ghost" data-fc="bsnote" data-sid="' + esc(s.id) + '">⚠️ ตัดไม่ตรงรูป → แจ้งออฟฟิศ</button>' + printBtn + '</div>';
        } else h += roLine;
        return { t: s.created_at, html: h + '</div>' };
    }

    // 🧱 เส้นเต็ม (รวมใบงานเส้นเดียวกัน)
    function groupCard(g) {
        const gk = kindOfList(g.list), top = topRow('🧱 ตัดจากเส้นเต็ม', g.created_at, gk);
        const P = g.plan, lens = new Map();
        g.list.forEach(j => lens.set(mmInt(j.cut_len_cm), (lens.get(mmInt(j.cut_len_cm)) || 0) + leftOf(j)));
        let h = '<div class="fcb-card fk-' + gk.k + (top.late ? ' late' : '') + '" data-card="' + g.key + '">' + top.html + jobBar(g.list)
            + '<div class="fcb-who">📏 ระบบจัดเส้นให้แล้ว (หัวเส้น ' + P.trim + ' · ใบเลื่อย ' + P.kerf + ' มม.)</div>'
            + '<div class="fcb-take">หยิบ <b>เส้นเต็ม ' + esc(g.name || g.prof) + '</b> <small>(' + esc(g.prof) + ')</small> ยาว ' + num(g.barLen) + ' มม. × <b>' + num(P.bars) + ' เส้น</b></div>'
            + '<div class="fcb-into">ตัดเป็น ' + [...lens.entries()].sort((a, b) => b[0] - a[0]).map(([l, q]) => '<b>' + l + ' มม. × ' + num(q) + ' ท่อน</b>').join(' · ') + ' ส่งฝ่ายผลิต</div>'
            + P.patterns.map((pt, i) => {
                const pcs = [];
                pt.cuts.slice().sort((a, b) => b.len - a.len).forEach(c => { for (let k = 0; k < c.count; k++) pcs.push(c.len); });
                return '<div class="fcb-pic">' + (P.patterns.length > 1 || pt.bars > 1 ? '<div class="fcb-pich">' + (P.patterns.length > 1 ? 'แบบที่ ' + (i + 1) + ' · ' : '') + 'ตัดแบบนี้ ' + num(pt.bars) + ' เส้น</div>' : '')
                    + barSvg(g.barLen, P.trim, P.kerf, pcs, 'ยาวเส้น ' + g.barLen + ' มม. · เส้นแดง = จุดเลื่อย') + '</div>';
            }).join('')
            + '<div class="fcb-meta">ใบงาน ' + g.list.map(j => jobRef(j) + ' (' + mmInt(j.cut_len_cm) + '×' + num(leftOf(j)) + ')').join(' · ')
            + (g.list.length > 1 ? ' — รวมเส้นเดียวกัน' : '') + '</div>'
            + '<div class="fcb-meta">ยังไม่หักยอดเส้นเต็ม (เส้นเต็มยังนับที่โรงงาน)</div>';
        if (canDo()) {
            h += '<div class="fcb-act"><button type="button" class="fcb-btn ok big" data-fc="grpdone" data-grp="' + g.key + '">✅ ตัดเสร็จ</button>' + printBtn + '</div>'
                + '<div class="fcb-more">'   // โชว์บนการ์ดเลย ไม่ต้องกาง (เจ้าของสั่ง 12/12/2569)
                + g.list.map(j => '<button type="button" class="fcb-btn ghost" data-fc="done" data-id="' + esc(j.id) + '">✏️ ใบงาน ' + esc(j.production_number || j.id) + '</button>'
                    + '<button type="button" class="fcb-btn ghost" data-fc="shelf" data-id="' + esc(j.id) + '">🧺 ใบงาน ' + esc(j.production_number || j.id) + ' ไม่ต้องตัด / ใช้ท่อนในชั้น</button>').join('') + '</div>';
        } else h += roLine;
        return { t: g.created_at, html: h + '</div>' };
    }

    // ♻️ เศษตัดต่อเป็นอะไรได้
    const rcLen = (j, x) => (isCust(j) ? cmTxt(x) : mmInt(x)), rcU = j => (isCust(j) ? ' ซม.' : ' มม.');
    const rcName = (r, j) => esc(partName(r.code)) + ' ' + (/^SLD-/.test(r.code) ? 'ประตู' : 'หน้าต่าง') + ' ยาว <b>' + rcLen(j, r.L) + '</b>' + rcU(j);
    const rcWeek = r => { const w = Math.round(r.used / 8); return w >= 1 ? 'ใช้ราว ' + num(w) + ' ชิ้น/สัปดาห์' : 'ใช้ ' + num(r.used) + ' ชิ้นใน 8 สัปดาห์'; };
    const mmList = (a, j) => [...new Set(a.map(x => rcLen(j, x)))].join(' / ');
    function rcBox(r, j) {
        if (!r) return '';
        if (r.none) return r.idle ? '<div class="fcb-rcno">เศษท่อนละ ' + mmList(r.offs, j) + rcU(j) + ' <b>ไม่ต้องเก็บ</b> — ตัดเป็น ' + rcLen(j, r.idle.L) + rcU(j) + ' ได้ แต่ในชั้นมี ' + num(r.idle.have) + ' แล้ว '
            + (r.idle.used ? '(ใช้แค่ ' + num(r.idle.used) + ' ชิ้นใน 8 สัปดาห์)' : '(8 สัปดาห์นี้ไม่มีใบไหนใช้)') + '</div>' : '';
        return '<div class="fcb-rc"><div class="fcb-rct">♻️ อย่าเพิ่งทิ้งเศษ — ตัดต่อเก็บเข้าชั้นได้</div>'
            + '<div>ตัดเป็น ' + rcName(r, j) + ' ได้อีก <b>' + num(r.qty) + ' ชิ้น</b>' + (r.loc ? ' <span class="fcb-loc">📍 ' + esc(r.loc) + '</span>' : '') + '</div>'
            + '<small>ในชั้นมี ' + num(r.have) + ' · ' + rcWeek(r) + ' · เหลือทิ้งจริงท่อนละ ' + mmList(r.toss, j) + rcU(j) + ' (จากเดิม ' + mmList(r.offs, j) + ')</small></div>';
    }
    // ถามตอนบันทึก: ไม่เลือกให้ล่วงหน้า — คนตัดต้องกดเองว่าตัดเก็บจริงไหม (กันยอดลอย)
    let rcSeq = 0;
    function rcAsk(r, j) {
        if (!r || r.none) return '';
        const nm = 'fcbRc' + (++rcSeq);
        return '<div class="fcb-rcq" data-code="' + esc(r.code) + '" data-max="' + r.qty + '"><div class="fcb-rct">♻️ เศษ ' + num(r.offs.length) + ' ท่อน ทำยังไง <span style="color:#dc2626">*</span></div>'
            + '<label class="fcb-opt"><input type="radio" name="' + nm + '" value="keep"><span><div class="fcb-rcl"><b>ตัดเก็บแล้ว</b> <input type="number" class="fcbRcQty" min="1" max="' + r.qty + '" value="' + r.qty + '" inputmode="numeric" aria-label="ตัดเก็บกี่ชิ้น"> ชิ้น</div>'
            + '<small>' + rcName(r, j).replace(/<\/?b>/g, '') + ' → ระบบเพิ่มยอดให้เอง</small></span></label>'
            + '<label class="fcb-opt"><input type="radio" name="' + nm + '" value="toss"><span><b>ไม่ได้เก็บ</b><small>เศษเจาะแล้ว / บุบ / ทิ้งไปแล้ว → ยอดไม่เปลี่ยน</small></span></label></div>';
    }
    function rcRead(root) {   // { err } · { keep: null | { code, qty } }
        const q = root.querySelector('.fcb-rcq');
        if (!q) return { keep: null };
        const v = (q.querySelector('input[type=radio]:checked') || {}).value, max = Number(q.dataset.max), qty = parseInt(q.querySelector('.fcbRcQty').value, 10) || 0;
        if (!v) return { err: 'เลือกก่อนว่าเศษตัดเก็บแล้ว หรือไม่ได้เก็บ' };
        if (v === 'toss') return { keep: null };
        if (qty < 1 || qty > max) return { err: 'ชิ้นที่ตัดเก็บจากเศษ ใส่ได้ 1–' + num(max) };
        return { keep: { code: q.dataset.code, qty } };
    }
    const rcDone = k => (k ? ' · ♻️ เก็บ ' + partName(k.code) + ' ' + mmInt(k.code.match(ALU_RE)[2]) + ' มม. +' + num(k.qty) + ' เข้าสต็อก' : '');
    document.addEventListener('input', ev => { if (ev.target.classList && ev.target.classList.contains('fcbRcQty')) { const r = ev.target.closest('label').querySelector('input[type=radio]'); if (r) r.checked = true; } });

    // 🔽 ชิ้นที่ใหญ่กว่า (ระบบเลือก + วาดรูป)
    function biggerCard(j, pk) {
        const jk = kindOf(j.item_code, j.is_glass), top = topRow(typeOf(j).tag, j.created_at, jk), s = pk.s, n = Math.min(s.per, pk.cut);
        const unit = j.is_glass ? 'แผ่น' : 'ท่อน', glass = j.is_glass;
        let pic = '';
        if (glass) pic = glassBiggerSvg(j, s, n);
        else {
            const L = mmInt(String(s.product_code).match(ALU_RE)[2]), tl = mmInt(cutCode(j).match(ALU_RE)[2]);
            pic = barSvg(L, 0, KERF * 10, Array(n).fill(tl), 'ยาวท่อน ' + lenTxt(j, L / 10) + ' · เส้นแดง = จุดเลื่อย', isCust(j), pk.rc && !pk.rc.none ? Array(pk.rc.per[0]).fill(mmInt(pk.rc.L)) : null);
        }
        const t = glass ? glassOf(cutCode(j)) : null;
        const into = glass ? areaTxt(j, t) : lenTxt(j, cutCode(j).match(ALU_RE)[2]);
        let h = '<div class="fcb-card fk-' + jk.k + (top.late ? ' late' : '') + '" data-card="j' + esc(j.id) + '">' + top.html + jobBar([j])
            + '<div class="fcb-who">⭐ ระบบเลือก' + unit + (pk.rc && !pk.rc.none ? 'ที่เหลือทิ้งน้อยที่สุดให้แล้ว (นับเศษที่ตัดเก็บได้)' : 'ที่เหลือเศษน้อยที่สุดให้แล้ว') + (pk.skipped ? ' (ข้ามที่ใช้ไม่ได้ ' + pk.skipped + ' อัน)' : '') + '</div>'
            + '<div class="fcb-take">หยิบ <b>' + esc(s.product_name || s.product_code) + '</b> <small>(' + esc(s.size) + ')</small> × ' + num(pk.take) + ' ' + unit
            + (s.storage_location ? ' <span class="fcb-loc">📍 ' + esc(s.storage_location) + '</span>' : '') + '</div>'
            + '<div class="fcb-into">ตัดเป็น <b>' + into + ' × ' + num(pk.cut) + ' ชิ้น</b> ส่งฝ่ายผลิต'
            + (pk.take > 1 ? ' <small>(' + unit + 'ละ ' + num(s.per) + ' ชิ้น · รูปนี้ = ' + unit + 'แรก)</small>' : '') + '</div>'
            + '<div class="fcb-pic">' + pic + '</div>'
            + rcBox(pk.rc, j)
            + (pk.cut < leftOf(j) ? '<div class="fcb-warn">⚠️ ในระบบมีแค่ ' + num(s.quantity) + ' ' + unit + ' ได้ ' + num(pk.cut) + ' จาก ' + num(leftOf(j)) + ' ชิ้น — ที่เหลือกด "✏️ ใส่จำนวนเอง" ด้านล่าง</div>' : '')
            + (!glass ? '<div class="fcb-warn">⚠️ ดูก่อนว่าท่อนนี้ยังไม่เจาะ/บาก — ถ้าเจาะแล้วกด "ใช้ไม่ได้ → เลือกท่อนอื่น"</div>' : '')
            + '<div class="fcb-meta">' + nameOf(j) + (j.note ? ' · 📝 ' + esc(j.note) : '') + '</div>';
        if (canDo()) {
            h += '<div class="fcb-act"><button type="button" class="fcb-btn ok big" data-fc="bigdone" data-id="' + esc(j.id) + '">✅ ตัดเสร็จ</button>'
                + '<button type="button" class="fcb-btn ghost" data-fc="skipsrc" data-id="' + esc(j.id) + '">' + unit + 'นี้ใช้ไม่ได้ → เลือก' + unit + 'อื่น</button>' + printBtn + '</div>'
                + '<div class="fcb-more">'   // โชว์บนการ์ดเลย ไม่ต้องกาง (เจ้าของสั่ง 12/12/2569)
                + '<button type="button" class="fcb-btn ghost" data-fc="done" data-id="' + esc(j.id) + '">✏️ ใส่จำนวนเอง</button>'
                + '<button type="button" class="fcb-btn ghost" data-fc="shelf" data-id="' + esc(j.id) + '">🧺 ใช้ชิ้นในชั้น / ไม่ต้องตัดแล้ว</button>' + '</div>';
        } else h += roLine;
        return { t: j.created_at, html: h + '</div>' };
    }

    // ❓ ไม่เคยมีในสต็อก (เจ้าของเคาะ 10/12): ตอนเริ่มผลิตไม่มีใครรู้ว่าจะตัดจากอะไร → แผนกจัดของตัดจากที่มี แล้วกดบอกระบบ
    //   ระบบช่วยบอกว่าในสต็อกมีท่อน/แผ่นที่ใหญ่กว่าไหม (⭐ เศษน้อยสุด) แต่ไม่เลือกให้ — คนตัดเลือกเองตอนกด ✅
    function nsCard(j) {
        const glass = j.is_glass, unit = glass ? 'แผ่น' : 'ท่อน';
        // 🛠️ การ์ดเคลมหลังส่งของ (claims.html · 15/12/2569) — ชิ้นที่ส่งเคลมให้ลูกค้า ไม่ใช่งานผลิต
        const claim = String(j.note || '').startsWith('🛠️ เคลม');
        const asm = claim && String(j.note || '').includes('🏭 ประกอบบาน');   // 🏭 ชิ้นส่วนให้ฝ่ายผลิตประกอบบานเคลม
        const csz = isClaimSz(j), own = csz ? Number(j.stock_now) || 0 : 0;   // 📐 เคลมขนาดใหม่ · ขนาดเดิมในชั้นมีเท่าไร
        const jk = kindOf(j.item_code, glass), top = topRow(claim ? (asm ? '🛠️ เคลม 🏭 ประกอบบาน' : '🛠️ เคลม') + (csz ? ' 📐 ขนาดใหม่' : ' (ไม่มีในสต็อก)') : '❓ ไม่เคยมีในสต็อก', j.created_at, jk);
        const left = leftOf(j), doneN = (Number(j.cut_fresh_qty) || 0) + (Number(j.cut_shelf_qty) || 0);
        const near = Array.isArray(j._near) ? j._near : null;
        const t = glass ? glassOf(cutCode(j)) : null, m = glass ? null : cutCode(j).match(ALU_RE);
        const size = t ? areaTxt(j, t) : (m ? 'ยาว ' + lenTxt(j, m[2]) : '');
        const ownHint = own > 0 ? '<div class="fcb-take">⭐ หยิบชิ้น <b>' + sizeCm(j.item_code) + ' ซม.</b> จากชั้น มี ' + num(own)
            + (j.location ? ' <span class="fcb-loc">📍 ' + esc(j.location) + '</span>' : '') + ' → ตัดเหลือ <b>' + sizeCm(cutCode(j)) + ' ซม.</b></div>' : '';
        const hint = own >= left && own > 0 ? '' : near && near.length
            ? '<div class="fcb-take">⭐ ในสต็อกมี' + unit + 'ที่' + (glass ? 'ใหญ่' : 'ยาว') + 'กว่า: '
                + near.slice(0, 2).map(s => '<b>' + esc(s.size) + '</b> มี ' + num(s.quantity)
                    + (s.storage_location ? ' <span class="fcb-loc">📍 ' + esc(s.storage_location) + '</span>' : '')).join(' · ')
                + (near.length > 2 ? ' <small>(+อีก ' + (near.length - 2) + ' ขนาด)</small>' : '') + '</div>'
            : (near ? '<div class="fcb-meta">ในระบบไม่มี' + unit + (glass ? 'สีเดียวกันที่ใหญ่กว่า' : 'เส้น/สีเดียวกันที่ยาวกว่า') + ' — ตัดจาก'
                + (glass ? 'แผ่นใหญ่ หรือเศษ' : 'เส้นเต็ม หรือเศษ') + '</div>' : '');
        let h = '<div class="fcb-card fk-' + jk.k + (top.late ? ' late' : '') + '" data-card="j' + esc(j.id) + '">' + top.html + jobBar([j])
            + '<div class="fcb-who">✋ ตัดจากที่มีได้เลย — ตัดเสร็จแล้วกด ✅ บอกระบบว่าตัดจากอะไร</div>'
            + '<div class="fcb-what">' + (custCut(j) ? nameOf(j) : esc(j.item_name || j.item_code)) + (size && !custCut(j) ? ' <small>(' + esc(size) + ')</small>' : '') + ' <b>× ' + num(left) + '</b>'
            + (doneN ? ' <small>(ทำแล้ว ' + num(doneN) + ' จาก ' + num(j.need) + ')</small>' : '') + '</div>'
            + ownHint + hint
            + '<div class="fcb-meta">' + (csz ? 'ชิ้น ' + sizeCm(j.item_code) + ' ซม. ' : '') + 'ในระบบมี ' + (j.stock_now == null ? '-' : num(j.stock_now)) + '</div>'
            + (j.note ? '<div class="fcb-state">📝 ' + esc(j.note) + '</div>' : '')
            + '<ol class="fcb-steps">'
            + '<li>ตัดชิ้นนี้ ' + (csz ? '<b>' + sizeCm(cutCode(j)) + ' ซม.</b> ' : '') + num(left) + ' ชิ้น จาก' + (own > 0 ? 'ชิ้น ' + sizeCm(j.item_code) + ' ซม. ในชั้น หรือ' : '') + (glass ? 'แผ่นที่ใหญ่กว่า หรือเศษ' : 'ท่อนที่ยาวกว่า เส้นเต็ม หรือเศษ') + (claim ? (asm ? ' ส่งให้<b>ฝ่ายผลิตประกอบบานเคลม</b>' : ' ส่งให้<b>คนแพ็กเคลม</b> (ไม่ต้องผ่านฝ่ายผลิต)') : ' ส่งให้ฝ่ายผลิต') + '</li>'
            + (glass ? '<li>จะตัดจาก<b>แผ่นใหญ่</b>? กด <b>📐 ส่งให้ออฟฟิศจัดผัง</b> ก่อน (ยังไม่ต้องตัด) — รูปตัดจะขึ้นบนจอนี้</li>' : '')
            + '<li>ตัดเสร็จ กด <b>✅ ตัดเสร็จ</b> แล้วเลือกว่าตัดจากอะไร (ระบบหักชิ้นที่หยิบมาตัดให้)</li></ol>'
            + (!glass ? '<div class="fcb-warn">⚠️ ท่อนที่หยิบมาตัด ดูก่อนว่ายังไม่เจาะ/บาก</div>' : '');
        if (canDo()) {
            h += '<div class="fcb-act"><button type="button" class="fcb-btn ok big" data-fc="nsdone" data-id="' + esc(j.id) + '">✅ ตัดเสร็จ → บอกว่าตัดจากอะไร</button>'
                + (glass ? '<button type="button" class="fcb-btn ghost" data-fc="nsbig" data-id="' + esc(j.id) + '">📐 จะตัดจากแผ่นใหญ่ → ส่งให้ออฟฟิศจัดผัง</button>' : '')
                + '<button type="button" class="fcb-btn ghost" data-fc="shelf" data-id="' + esc(j.id) + '">🧺 ใช้ชิ้นในชั้น / ไม่ต้องตัดแล้ว</button>'
                + printBtn + '</div>';
        } else h += roLine;
        return { t: j.created_at, html: h + '</div>' };
    }

    // การ์ดแบบเดิม (ข้อความ) — กระจกรอออฟฟิศจัดผัง · อลูที่ไม่มีข้อมูลเส้น · ชิ้นที่ใหญ่กว่าที่อ่านขนาดไม่ได้/ไม่มีในระบบ
    function steps(j, pk) {
        if (j.cut_from === 'bigger') {
            if (pk && pk.none) return ['ไม่มี' + (j.is_glass ? 'แผ่นสีเดียวกันที่ใหญ่กว่า' : 'ท่อนเส้น/สีเดียวกันที่ยาวกว่า') + 'ที่ใช้ได้แล้ว'
                + (pk.skipped ? ' (บอกว่าใช้ไม่ได้ ' + pk.skipped + ' อัน)' : '') + ' — ถ้าในชั้นมีจริง ให้นับในหน้า 📋 ตรวจนับสต็อกก่อน หรือแจ้งออฟฟิศ'];
            if (Array.isArray(j._near) && !j._near.length) return ['ในระบบไม่มี' + (j.is_glass ? 'แผ่นสีเดียวกันที่ใหญ่กว่า' : 'ท่อนเส้น/สีเดียวกันที่ยาวกว่า')
                + ' (ยอดมากกว่า 0) — ถ้าในชั้นมีจริง ให้นับในหน้า 📋 ตรวจนับสต็อกก่อน หรือแจ้งออฟฟิศ'];
            return ['หา' + (j.is_glass ? 'แผ่นกระจกที่ใหญ่กว่า (สีเดียวกัน)' : 'ท่อนที่ยาวกว่า (รุ่น/สีเดียวกัน)') + 'ในชั้น',
                'ตัดลงเป็น <b>' + nameOf(j) + '</b> ให้ครบ ' + num(leftOf(j)) + ' ชิ้น ส่งให้ฝ่ายผลิต',
                'กด <b>✅ ตัดเสร็จ</b> แล้วเลือกรหัสชิ้นที่หยิบมาตัด (ระบบหักชิ้นนั้นให้)'];
        }
        if (j.is_glass) return ['ออฟฟิศยังไม่จัดผัง ' + num(leftOf(j)) + ' ชิ้น — ออฟฟิศกดจัดผังที่หน้า 📐 แล้วรูปตัดจะขึ้นบนจอนี้เอง']
            .concat(rawSwitch(j) && canDo() ? ['หยิบ<b>แผ่นอื่นในชั้น</b>มาตัดแทน? กด <b>↩ ไม่ใช้แผ่นใหญ่</b> แล้วเลือกแผ่นที่หยิบ (ระบบหักแผ่นนั้นให้)'] : []);
        return [
            'หยิบเส้นเต็ม' + (j.bar_profile ? ' <b>' + esc(j.bar_profile) + '</b>' + (j.bar_name ? ' (' + esc(j.bar_name) + ')' : '') : ' รุ่น/สีเดียวกับชิ้นนี้'),
            'ตัดยาว <b>' + (j.cut_len_cm ? lenTxt(j, j.cut_len_cm) : 'ตามชิ้น ' + esc(cutCode(j))) + '</b> × ' + num(leftOf(j)) + ' ท่อน ส่งให้ฝ่ายผลิต',
            'กด <b>✅ ตัดเสร็จ</b> (ตอนนี้ยังไม่หักยอดเส้นเต็ม — เส้นเต็มยังนับที่โรงงาน)'];
    }
    function card(j, pk) {
        const t = typeOf(j), jk = kindOf(j.item_code, j.is_glass), top = topRow(t.tag, j.created_at, jk);
        const left = leftOf(j), doneN = (Number(j.cut_fresh_qty) || 0) + (Number(j.cut_shelf_qty) || 0);
        const rawGlass = j.is_glass && j.cut_from === 'raw';
        const acts = [];
        if (canDo()) {
            if (rawGlass) {
                acts.push('<button type="button" class="fcb-btn ghost" data-fc="shelf" data-id="' + esc(j.id) + '">🧺 ใช้ชิ้นในชั้น / ไม่ต้องตัดแล้ว</button>');
                // ❓ ที่ส่งออฟฟิศจัดผังแล้ว แต่ออฟฟิศยังไม่จัด → เปลี่ยนใจตัดจากแผ่นที่ใหญ่กว่า/เศษได้
                if (nsWaitGlass(j)) acts.push('<button type="button" class="fcb-btn ghost" data-fc="nsdone" data-id="' + esc(j.id) + '">↩ ไม่ใช้แผ่นใหญ่แล้ว → ตัดเสร็จจากแผ่นอื่น/เศษ</button>');
                if (rawSwitch(j)) acts.push('<button type="button" class="fcb-btn ghost" data-fc="rawother" data-id="' + esc(j.id) + '">↩ ไม่ใช้แผ่นใหญ่ → เลือกแผ่นอื่นในชั้น</button>');
            } else {
                acts.push('<button type="button" class="fcb-btn ok" data-fc="done" data-id="' + esc(j.id) + '">✅ ตัดเสร็จ</button>');
                // 08/12 ห้องตรวจ: การ์ดอลู/ชิ้นใหญ่กว่าที่ไม่มีให้เลือก ปิดเองไม่ได้ → ปุ่มเดียวกับการ์ดกระจก
                acts.push('<button type="button" class="fcb-btn ghost" data-fc="shelf" data-id="' + esc(j.id) + '">🧺 ใช้ชิ้นในชั้น / ไม่ต้องตัดแล้ว</button>');
                if (pk && pk.none && pk.skipped) acts.push('<button type="button" class="fcb-btn ghost" data-fc="resetsrc" data-id="' + esc(j.id) + '">↩ ให้ระบบเลือกใหม่ตั้งแต่อันแรก</button>');
            }
        }
        acts.push(printBtn);
        const h = '<div class="fcb-card fk-' + jk.k + (top.late ? ' late' : '') + (rawGlass ? ' wait' : '') + '" data-card="j' + esc(j.id) + '">' + top.html + jobBar([j])
            + (rawGlass ? '<div class="fcb-who">⏳ รอออฟฟิศจัดผัง</div>' : '')
            + '<div class="fcb-what">' + nameOf(j) + ' <b>× ' + num(left) + '</b>'
            + (doneN ? ' <small>(ทำแล้ว ' + num(doneN) + ' จาก ' + num(j.need) + ')</small>' : '')
            + (Number(j.planned_qty) ? ' <small>(อยู่ในใบ ' + esc(j.bs_job_no || '📐') + ' แล้ว ' + num(j.planned_qty) + ')</small>' : '') + '</div>'
            + '<div class="fcb-meta">' + (j.location ? '📍 ' + esc(j.location) + ' · ' : '')   // รหัสชิ้นส่วนอยู่แถบบนแล้ว (🔩)
            + 'ในระบบมี ' + (j.stock_now == null ? '-' : num(j.stock_now)) + '</div>'
            + (j.note ? '<div class="fcb-state">📝 ' + esc(j.note) + '</div>' : '')
            + '<ol class="fcb-steps">' + steps(j, pk).map(s => '<li>' + s + '</li>').join('') + '</ol>'
            + (canDo() || !rawGlass ? '<div class="fcb-act">' + acts.join('') + '</div>' : '')
            + (canDo() ? '' : roLine);
        return { t: j.created_at, html: h + '</div>' };
    }

    // ── 📐 งานขนาดพิเศษ: ของมีครบ ตัดยอดไปแล้ว แต่ต้องตัดลงตามขนาดลูกค้าก่อนส่ง (เจ้าของสั่ง 25/12/2569 · ใบ 464/25) ──
    const custKey = j => j.order_id || j.production_number || j.id;
    const custWait = list => list.filter(j => (j.cut_state || 'wait') === 'wait');
    function custGroups() {
        const m = new Map();
        custs.forEach(j => { const k = custKey(j); if (!m.has(k)) m.set(k, []); m.get(k).push(j); });
        return [...m.values()].filter(l => custWait(l).length);
    }
    const CU_ORDER = ['เฟรมบน', 'เฟรมล่าง', 'เฟรมข้าง', 'ธรณี', 'กล่องเรียบบน', 'กล่องเรียบข้าง', 'ชนกลางข้าง', 'ขวางบน', 'ขวางล่าง', 'เสากุญแจ', 'เสาเกี่ยว', 'เสาตาย', 'กรอบมุ้งกว้าง', 'กรอบมุ้งสูง'];
    const custRank = j => { if (j.is_glass) return 99; const i = CU_ORDER.indexOf(partName(j.item_code)); return i < 0 ? 50 : i; };
    const custColor = code => { const m = String(code || '').match(/-(ขาว|ดำ|เขียว|ใส|ชาดำ|ฝ้า)-[0-9]/); return m ? m[1] : ''; };
    // แถบเส้น: ส่วนที่ใช้ (สี) | จุดตัด (แดง) | ส่วนที่ตัดทิ้ง (เทา)
    function custBar(j) {
        const c = custCut(j);
        if (!c) return '';
        if (j.is_glass) { const s = glassBiggerSvg(j, { product_code: j.item_code }, 1); return s ? '<div class="fcb-pic fcb-cugls">' + s + '</div>' : ''; }
        const b = Number((String(j.item_code).match(ALU_RE) || [])[2]), v = Number(c);
        if (!(b > v) || !(v > 0)) return '';
        return '<div class="fcb-cubar"><span class="u" style="flex:' + v + '">ใช้ ' + cmTxt(v) + '</span><span class="x" style="flex:' + Math.max(b - v, b * 0.12) + '">ตัดออก ' + cmTxt(b - v) + '</span></div>';
    }
    function custRow(j, canBtn) {
        const k = kindOf(j.item_code, j.is_glass), c = custCut(j), wait = (j.cut_state || 'wait') === 'wait', col = custColor(j.item_code);
        const unit = j.is_glass ? 'แผ่น' : 'ท่อน';
        if (!wait) return '<div class="fcb-cu done">' + kindPill(k) + ' <span>' + (j.cut_state === 'cancel' ? '🚫 ไม่ต้องตัด' : '✅ ตัดแล้ว ' + (c ? sizeCm(cutCode(j)) + ' ซม.' : '')) + ' × ' + num(j.need) + (j.cut_done_by ? ' <small>' + esc(j.cut_done_by) + '</small>' : '') + '</span></div>';
        return '<div class="fcb-cu">'
            + '<div class="fcb-cut1">' + kindPill(k) + (col ? '<span class="fcb-cucol">' + col + '</span>' : '')
            + (j.location ? '<span class="fcb-loc">📍 ' + esc(j.location) + '</span>' : '') + '</div>'
            + '<div class="fcb-cut2">หยิบ <b>' + (sizeCm(j.item_code) || esc(j.item_code)) + '</b> → '
            + (c ? 'ตัดเหลือ <b class="to">' + sizeCm(cutCode(j)) + '</b> ซม.' : '<b class="ask">วัดเอง / ถามหัวหน้าก่อนตัด</b>')
            + ' <span class="q">× ' + num(j.need) + ' ' + unit + '</span></div>'
            + custBar(j)
            + (c ? '' : '<div class="fcb-warn">⚠️ ระบบคำนวณขนาดชิ้นนี้ไม่ได้ — อย่าตัดตามเลขในรหัส</div>')
            + (j.note ? '<div class="fcb-state">📝 ' + esc(j.note) + '</div>' : '')
            + (canBtn ? '<div class="fcb-act"><button type="button" class="fcb-btn ok" data-fc="cuone" data-id="' + esc(j.id) + '">✅ ตัดแล้ว</button></div>' : '')
            + (c && canDo() ? '<div class="fcb-cuoth"><button type="button" class="fcb-btn ghost sm" data-fc="cuother" data-id="' + esc(j.id) + '">🧺 หยิบขนาดอื่นมาตัดแทน</button></div>' : '')
            + '</div>';
    }
    function custCard(list) {
        const w = custWait(list), a = list[0], t = w.reduce((m, j) => (new Date(j.created_at) < new Date(m) ? j.created_at : m), w[0].created_at);
        const top = topRow('📐 งานขนาดพิเศษ · ตัดลงจากชิ้นของรุ่น', t, null);
        const pcs = w.reduce((n, j) => n + (Number(j.need) || 0), 0), closed = list.length - w.length;
        const rows = list.slice().sort((x, y) => ((x.cut_state || 'wait') === 'wait' ? 0 : 1) - ((y.cut_state || 'wait') === 'wait' ? 0 : 1) || custRank(x) - custRank(y) || String(x.item_code).localeCompare(String(y.item_code)));
        let h = '<div class="fcb-card fk-cus' + (top.late ? ' late' : '') + '" data-card="cu' + esc(custKey(a)) + '">' + top.html
            + jobBar([{ order_id: a.order_id, production_number: a.production_number, order_number: a.order_number, product_code: a.product_code }]).replace(' · หยิบชิ้นในชั้นกด 🧺', '')
            + '<div class="fcb-cust">ลูกค้าสั่ง <b>' + orderedTxt(a.cust_size) + '</b>' + (Number(a.order_qty) > 1 ? ' × ' + num(a.order_qty) + ' ชุด' : '')
            + '<div>✂️ ต้องตัดลง <b>' + num(w.length) + ' รายการ ' + num(pcs) + ' ชิ้น</b>' + (closed ? ' <small>(ทำแล้ว ' + num(closed) + ' จาก ' + num(list.length) + ')</small>' : '') + '</div></div>'
            + '<div class="fcb-who">ชิ้นพวกนี้มีในสต็อก ระบบตัดยอดแล้ว (อยู่ในรายการจ่ายวัสดุด้านล่างด้วย) — หยิบมาแล้วตัดลงตามนี้ก่อนส่งฝ่ายผลิต' + (canDo() && w.some(custCut) ? '<br>ถ้าหยิบขนาดอื่นในชั้นมาตัดแทน กด <b>🧺</b> ที่ชิ้นนั้น ระบบสลับยอดให้' : '') + '</div>'
            + '<div class="fcb-culist">' + rows.map(j => custRow(j, canDo() && w.length > 1)).join('') + '</div>'
            + '<div class="fcb-warn">⚠️ ดูก่อนว่าท่อนยังไม่เจาะ/บาก — ถ้าเจาะแล้ว ถามหัวหน้าก่อนตัด · ชิ้นอื่นของใบนี้ที่ไม่อยู่ในการ์ด ใช้ขนาดเดิมได้เลย</div>';
        if (canDo()) {
            h += '<div class="fcb-act"><button type="button" class="fcb-btn ok big" data-fc="cuall" data-key="' + esc(custKey(a)) + '">✅ ตัดครบ' + (w.length > 1 ? 'ทุกรายการ' : 'แล้ว') + ' (' + num(pcs) + ' ชิ้น)</button>'
                + '<button type="button" class="fcb-btn ghost" data-fc="cuskip" data-key="' + esc(custKey(a)) + '">🚫 ไม่ต้องตัดแล้ว</button>' + printBtn + '</div>';
        } else h += roLine;
        return { t, html: h + '</div>' };
    }
    async function custDone(list, name, note, skip) {
        const { data, error } = await db().rpc('rpc_custom_cut_done', { p_ids: list.map(j => Number(j.id)), p_name: name, p_note: note || null, p_skip: Boolean(skip) });
        if (error) throw error;
        const left = Number(data && data.left) || 0, no = data?.production_number || list[0].production_number || '-';
        return (skip ? '🚫 ปิดการ์ดแล้ว — ใบ ' + no : '✅ ใบ ' + no + ' ตัดแล้ว ' + num(data?.closed) + ' รายการ') + (left ? ' · เหลืออีก ' + num(left) + ' รายการ' : ' · ครบแล้ว');
    }
    function custAsk(list, act) {
        const a = list[0], one = act === 'cuone', skip = act === 'cuskip';
        const lines = list.slice().sort((x, y) => custRank(x) - custRank(y)).map(j => esc(kindOf(j.item_code, j.is_glass).label || j.item_name || j.item_code) + ' '
            + (custCut(j) ? sizeCm(j.item_code) + ' → <b>' + sizeCm(cutCode(j)) + ' ซม.</b>' : '<b>วัดเอง</b>') + ' × ' + num(j.need)).join('<br>');
        openAsk({
            title: (skip ? '🚫 ไม่ต้องตัดแล้ว' : one ? '✅ ตัดแล้ว' : '✅ ตัดครบทุกรายการ') + ' · ใบ ' + esc(a.production_number || '-'),
            body: '📐 ลูกค้าสั่ง <b>' + orderedTxt(a.cust_size) + '</b><br>' + lines
                + '<br><small>' + (skip ? 'ปิดการ์ดโดยไม่ตัด — ระบบจดเหตุผลไว้ในประวัติใบงาน · ใช้เมื่อชิ้นตัดไว้แล้ว หรือช่างตัดเองเท่านั้น'
                    : 'วัดขนาดก่อนกด · ไม่ตัดยอดสต็อกซ้ำ (ตัดยอดตอนเริ่มผลิตแล้ว)' + (list.some(custCut) ? '<br>🧺 ชิ้นไหนหยิบขนาดอื่นมาตัด ให้ยกเลิกก่อน แล้วกด 🧺 ที่ชิ้นนั้น ยอดสต็อกจะได้ตรง' : '')) + '</small>',
            note: skip ? 'ทำไมไม่ต้องตัด' : '',
            okText: skip ? '🚫 ยืนยัน ไม่ต้องตัด' : '✅ ยืนยัน ' + (one ? 'ตัดแล้ว' : 'ตัดครบ'),
            onOk: (name, note) => custDone(list, name, note, skip)
        });
    }

    // 🧺 หยิบขนาดอื่นในชั้นมาตัดแทนชิ้นของรุ่น (เจ้าของสั่ง 25/12/2569 · ฐาน custom-cut-other-piece-20261225)
    //   ระบบคืนยอดชิ้นของรุ่น แล้วหักขนาดที่หยิบจริงในครั้งเดียว · ใส่ไม่ครบ = ที่เหลือใช้ชิ้นของรุ่น
    function custOther(j) {
        closeModal();
        const unit = j.is_glass ? 'แผ่น' : 'ท่อน', need = Number(j.need) || 0, base = sizeCm(j.item_code), to = sizeCm(cutCode(j));
        const src = Object.assign({}, j, { no_keep: true, left_qty: need, category: j.is_glass ? 'glass' : 'aluminum' });
        const wrap = document.createElement('div');
        wrap.id = 'fcbModal';
        wrap.className = 'fcb-modal';
        wrap.innerHTML = '<div class="fcb-box" role="dialog" aria-modal="true"><h3>🧺 หยิบขนาดอื่นมาตัดแทน · ใบ ' + esc(j.production_number || '-') + '</h3>'
            + '<div class="fcb-cust">' + esc(kindOf(j.item_code, j.is_glass).label || j.item_name || j.item_code) + ' ' + esc(custColor(j.item_code)) + ' · ต้องตัดเหลือ <b>' + to + ' ซม. × ' + num(need) + ' ' + unit + '</b>'
            + '<div><small>ของรุ่นคือ ' + base + ' ซม. (ตัดยอดไปแล้ว ' + num(need) + ') — กดบันทึกแล้วระบบคืนยอด ' + base + ' และหักขนาดที่เลือกแทน</small></div></div>'
            + srcRowsHtml(unit)
            + '<label>ชื่อคนตัด <span style="color:#dc2626">*</span><input type="text" id="fcbName" maxlength="60" autocomplete="off"></label>'
            + '<label>หมายเหตุ <small>(ถ้ามี)</small><input type="text" id="fcbNote" maxlength="200" autocomplete="off"></label>'
            + '<div class="fcb-err" id="fcbErr" hidden></div>'
            + '<div class="fcb-mact"><button type="button" class="fcb-btn ghost" data-fcm="close">ยกเลิก</button>'
            + '<button type="button" class="fcb-btn ok big" data-fcm="save">✅ ตัดแล้ว + สลับยอด</button></div></div>';
        document.body.appendChild(wrap);
        const v = id => wrap.querySelector(id), nameEl = v('#fcbName');
        nameEl.value = localStorage.getItem('fcbName') || '';
        const ctl = srcRows(wrap, src, () => need, false, n => ' · อีก <b>' + num(n) + ' ชิ้นใช้ชิ้นของรุ่น (' + base + ')</b> — ถ้าหยิบ' + unit + 'อีกขนาด กด ➕');
        wrap.addEventListener('click', async ev => {
            const a = ev.target.closest('[data-fcm]')?.dataset.fcm || (ev.target === wrap ? 'close' : '');
            if (a === 'close') return closeModal();
            if (a !== 'save') return;
            const err = m => { const e = v('#fcbErr'); e.textContent = m; e.hidden = false; };
            const name = nameEl.value.trim(), bad = ctl.check(true), picks = ctl.picked();
            if (bad) return err(bad);
            const over = picks.find(r => r.qty > r.cut);
            if (over) return err('ใช้ ' + num(over.qty) + ' ' + unit + ' แต่ได้แค่ ' + num(over.cut) + ' ชิ้น — ใส่จำนวนที่ใช้จริง');
            if (!name) return err('ใส่ชื่อคนตัด');
            const btn = v('[data-fcm="save"]');
            btn.disabled = true;
            try {
                const { data, error } = await db().rpc('rpc_custom_cut_other', { p_id: Number(j.id), p_picks: picks, p_name: name, p_note: v('#fcbNote').value.trim() || null });
                if (error) throw /schema cache|could not find the function/i.test(String(error.message || '')) ? new Error('ฐานข้อมูลยังไม่เปิดใช้ปุ่มนี้ — แจ้งหัวหน้า') : error;
                localStorage.setItem('fcbName', name);
                srcCache = {};
                closeModal();
                const left = Number(data && data.left) || 0;
                toast('✅ ใบ ' + (data?.production_number || j.production_number || '-') + ' สลับยอดแล้ว: หัก ' + picks.map(r => ctl.sizeTxt(r.code) + ' × ' + num(r.qty)).join(' + ')
                    + (Number(data?.returned) ? ' · คืน ' + base + ' × ' + num(data.returned) : '') + (left ? ' · เหลืออีก ' + num(left) + ' รายการ' : ' · ครบแล้ว'), 'success');
                load();
            } catch (e) {
                btn.disabled = false;
                err('❌ ' + (e?.message || e));
            }
        });
    }

    function cardsAll() {
        const out = [];
        custGroups().forEach(l => out.push(custCard(l)));
        sheets.forEach(s => out.push(sheetCard(s)));
        groups.forEach(g => out.push(groupCard(g)));
        jobs.forEach(j => {
            if (j._grp) return;                                                  // อยู่ในการ์ดเส้นเต็มแล้ว
            if (j.is_glass && j.cut_from === 'raw' && leftOf(j) <= 0) return;    // จัดผังครบแล้ว → อยู่ในการ์ดใบ 📐
            if (isNs(j)) return leftOf(j) > 0 ? out.push(nsCard(j)) : undefined;  // ❓ ไม่เคยมีในสต็อก
            if (j.cut_from === 'bigger' && leftOf(j) > 0) {
                const pk = pickOf(j);
                if (pk && !pk.none) return out.push(biggerCard(j, pk));
                return out.push(card(j, pk));
            }
            out.push(card(j, null));
        });
        return out.sort((a, b) => (isPw(b) - isPw(a)) || (new Date(a.t) - new Date(b.t)));   // 🚨 ฝ่ายผลิตรออยู่ ขึ้นก่อน
    }

    // 📜 ดูการ์ดที่ปิดแล้วย้อนหลัง (เจ้าของสั่ง 24/12/2569 · fresh-cut-history.js) · ไม่มีงานค้าง = เหลือแถบเล็กไว้ให้กดดูได้
    const histBtn = t => (window.FreshCutHistory ? '<button type="button" class="fcb-btn sm fcb-hist" data-fch="open">' + t + '</button>' : '');
    const idleHtml = () => (listed && window.FreshCutHistory ? '<div class="fcb-idle"><span>✂️ งานตัดสด — ไม่มีงานค้าง</span>' + histBtn('📜 ดูประวัติย้อนหลัง') + '</div>' : '');

    function render() {
        const box = document.getElementById('freshCutBoard');
        if (!box) return;
        groups = buildGroups();
        const cards = cardsAll(), fx = fixHtml();
        const none = !cards.length && !fx;
        box.classList.toggle('idle', none);
        if (none) { box.innerHTML = idleHtml(); box.hidden = !box.innerHTML; return; }
        box.hidden = false;
        const late = cards.filter(c => hoursAgo(c.t) >= LATE_H).length;
        const pw = cards.filter(isPw).length;
        box.innerHTML = (cards.length ? '<div class="fcb-head">' + histBtn('📜 ประวัติ') + '✂️ งานตัดสด — ดูรูปบนจอแล้วตัดตามได้เลย <span class="fcb-n">' + cards.length + '</span>'
            + (late ? ' <span class="fcb-n late">🟥 ค้างเกิน ' + LATE_H + ' ชม. ' + late + '</span>' : '')
            + (pw ? ' <span class="fcb-n pw">🚨 ฝ่ายผลิตรออยู่ ' + pw + ' การ์ด — ทำก่อน</span>' : '')
            + '<div class="fcb-legend fcb-legk">สีการ์ด = ชนิดชิ้น <span class="fcb-kind fk-gls">กระจก</span><span class="fcb-kind fk-post">เสาเกี่ยว · เสากุญแจ · เสาตาย</span><span class="fcb-kind fk-net">กรอบมุ้ง</span><span class="fcb-kind fk-frm">เฟรมบน · ล่าง · ข้าง</span><span class="fcb-kind fk-oth">ชิ้นอื่น</span>' + (custs.length ? '<span class="fcb-kind fk-cus">📐 งานขนาดพิเศษ</span>' : '') + '</div>'
            + '<div class="fcb-legend">หยิบตามที่การ์ดบอก → ตัดตามรูป → กด ✅ · หัวการ์ดบอกว่าตัดจากอะไร: 📐 แผ่นใหญ่ · ♻️ แผ่นเศษ · 🧱 เส้นเต็ม · 🔽 ชิ้นที่ใหญ่กว่าในชั้น · ❓ ไม่เคยมีในสต็อก (ตัดแล้วบอกว่าตัดจากอะไร) · 🟥 ค้างนาน · ตัวเลขในรูป = มม.</div></div>'
            + '<div class="fcb-grid">' + cards.map(c => c.html).join('') + '</div>' : '') + fx;
        picLoad(box);
    }

    async function load() {
        const c = db();
        if (!c) return;
        if (busy) { again = true; return; }
        busy = true;
        try {
            const [r1, r2, r3] = await Promise.all([c.rpc('rpc_fresh_cut_list'), c.rpc('rpc_fresh_cut_sheets'),
                canFix() ? c.rpc('rpc_fresh_cut_fix_list') : Promise.resolve({ data: [] })]);
            if (r1.error) throw r1.error;
            listed = true;
            const near0 = new Map(jobs.map(j => [j.id, j._near]));
            jobs = (r1.data || []).filter(j => mineSku(j.product_code))
                .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
            jobs.forEach(j => { if (near0.has(j.id)) j._near = near0.get(j.id); });   // ระหว่างโหลดยังกด ✅ ได้ (ฐานเช็คยอดซ้ำตอนบันทึก)
            sheets = !r2.error && Array.isArray(r2.data) && seesSite1() ? r2.data : [];
            if (Date.now() >= custRetryAt) {   // 📐 งานขนาดพิเศษ · ยังไม่รัน SQL = ถามใหม่ทุก 5 นาที
                const r3 = await c.rpc('rpc_custom_cut_list');
                if (!r3.error) custs = (r3.data || []).filter(j => mineSku(j.product_code));
                else if (/rpc_custom_cut_list|schema cache|function/i.test(String(r3.error.message || ''))) { custs = []; custRetryAt = Date.now() + 5 * 60e3; }
                else console.warn('custom cut list:', r3.error);   // เน็ตสะดุด = คงการ์ดเดิมไว้ รอบหน้าโหลดใหม่
            }
            await loadWaiting(true);   // 🚨 ใบที่ฝ่ายผลิตรออยู่ (render ข้างล่างวาดให้)   // ยังไม่รัน step5 = ไม่มีการ์ดใบ 📐
            fixes = !r3.error && Array.isArray(r3.data) ? r3.data.filter(f => mineSku(f.product_code)) : [];   // ยังไม่รัน SQL 🔁 = ไม่โชว์
            for (const j of jobs.filter(x => (x.cut_from === 'bigger' || isNs(x)) && leftOf(x) > 0)) {
                try { j._near = nearest(j, await sourceOptions(j)); } catch (e) { j._near = null; }
            }
        } catch (e) {
            listed = false; jobs = []; sheets = []; custs = []; fixes = [];   // ยังไม่รัน SQL / ไม่มีสิทธิ์ = ไม่โชว์
            if (!/rpc_fresh_cut_list|function|schema cache/i.test(String(e?.message || ''))) console.warn('fresh cut board:', e);
        } finally {
            busy = false;
            render();
            if (again) { again = false; load(); }
            else autoCutdown();
        }
    }

    // ♻️ แผ่นเศษเก็บครบ 7 วันไม่มีงานใช้ → ระบบจัดผังลงขนาดสต็อก แล้วขึ้นการ์ดที่จอนี้ (offcut-cutdown.js · เช็คทุก 5 นาที · ฐานกันสร้างซ้ำ)
    async function autoCutdown() {
        if (!window.OffcutCutdown || !seesSite1() || !canDo()) return;
        const made = await window.OffcutCutdown.run({ db: db(), pending: sheets });
        if (made > 0) load();
    }

    let rcAt = 0, rcP = null;
    function loadRecut(force) {   // ฐานยังไม่รัน = ไม่ขึ้นเรื่องเศษ การ์ดทำงานแบบเดิม
        if (rcP && !force && rcAt && Date.now() - rcAt < SRC_TTL) return rcP;
        rcAt = Date.now();
        return (rcP = fetchRecut());
    }
    async function fetchRecut() {
        try {
            const { data, error } = await db().rpc('rpc_fresh_cut_recut_sizes');
            if (error) throw error;
            const all = [], use = {};
            (Array.isArray(data) ? data : []).forEach(r => { const m = String(r.code).match(ALU_RE); if (!m) return; all.push({ code: r.code, pre: m[1], L: Number(m[2]), qty: Number(r.qty) || 0, loc: r.loc }); use[r.code] = Number(r.used) || 0; });
            allAlu = all; useMap = use;
        } catch (_) { useMap = null; allAlu = []; }
    }

    // ── รายการชิ้นในสต็อก (🔽) ──
    async function sourceOptions(j, force) {
        if (!j.is_glass) { await loadLineMap(); await loadRecut(force); }   // ประตู↔หน้าต่างเส้นเดียวกัน (15/12)
        const key = j.category || '-', c = srcCache[key];
        if (c && !force && Date.now() - c.t < SRC_TTL) return c.list;
        const out = [];
        for (let from = 0; from < 5000; from += 1000) {   // อ่านทีละ 1,000 แถว (ฐานส่งให้ครั้งละไม่เกิน 1,000)
            let q = db().from('stock_items').select('product_code, product_name, quantity, storage_location, near_stock_point').gt('quantity', 0);
            if (j.category) q = q.eq('category', j.category);
            const { data, error } = await q.order('product_code').range(from, from + 999);
            if (error) throw error;
            out.push(...(data || []));
            if (!data || data.length < 1000) break;
        }
        srcCache[key] = { t: Date.now(), list: out };
        return out;
    }

    function closeModal() { document.getElementById('fcbModal')?.remove(); }

    // ── หน้าต่างยืนยันสั้น ๆ (ชื่อคนตัด + ข้อความถ้าต้องมี) ──
    function openAsk(o) {
        closeModal();
        const wrap = document.createElement('div');
        wrap.id = 'fcbModal';
        wrap.className = 'fcb-modal';
        wrap.innerHTML = '<div class="fcb-box" role="dialog" aria-modal="true"><h3>' + o.title + '</h3>'
            + '<div class="fcb-info">' + o.body + '</div>' + (o.ask || '')
            + '<label>ชื่อคนตัด <span style="color:#dc2626">*</span><input type="text" id="fcbName" maxlength="60" autocomplete="off"></label>'
            + (o.note ? '<label>' + o.note + ' <span style="color:#dc2626">*</span><input type="text" id="fcbNote" maxlength="200" autocomplete="off"></label>' : '')
            + '<div class="fcb-err" id="fcbErr" hidden></div>'
            + '<div class="fcb-mact"><button type="button" class="fcb-btn ghost" data-fcm="close">ยกเลิก</button>'
            + '<button type="button" class="fcb-btn ok big" data-fcm="save">' + o.okText + '</button></div></div>';
        document.body.appendChild(wrap);
        const nameEl = wrap.querySelector('#fcbName');
        nameEl.value = localStorage.getItem('fcbName') || '';
        (o.ask ? null : o.note ? wrap.querySelector('#fcbNote') : nameEl.value ? null : nameEl)?.focus();
        wrap.addEventListener('click', async ev => {
            const a = ev.target.closest('[data-fcm]')?.dataset.fcm || (ev.target === wrap ? 'close' : '');
            if (a === 'close') return closeModal();
            if (a === 'alt') { closeModal(); if (o.onAlt) o.onAlt(); return; }
            if (a !== 'save') return;
            const errEl = wrap.querySelector('#fcbErr'), err = m => { errEl.textContent = m; errEl.hidden = false; };
            const name = nameEl.value.trim(), note = o.note ? wrap.querySelector('#fcbNote').value.trim() : '';
            const rcv = rcRead(wrap);
            if (rcv.err) return err(rcv.err);
            if (!name) return err('ใส่ชื่อคนตัด');
            if (o.note && note.length < 3) return err('บอกให้ชัดว่าเกิดอะไร (อย่างน้อย 3 ตัวอักษร)');
            const btn = wrap.querySelector('[data-fcm="save"]');
            btn.disabled = true;
            try {
                const r = await o.onOk(name, note, rcv.keep);
                localStorage.setItem('fcbName', name);
                closeModal();
                toast((r && r.msg) || r || '✅ บันทึกแล้ว', (r && r.type) || 'success');
                load();
            } catch (e) {
                btn.disabled = false;
                err('❌ ' + (e?.message || e));
            }
        });
    }

    // ♻️ ตัดเสร็จแล้วได้แผ่นเศษ → บอกเลขให้เขียนบนแผ่น (ค้างจอจนกดรับทราบ)
    function showOffcutNos(jobNo, made) {
        closeModal();
        const wrap = document.createElement('div');
        wrap.id = 'fcbModal';
        wrap.className = 'fcb-modal';
        wrap.innerHTML = '<div class="fcb-box" role="dialog" aria-modal="true"><h3>♻️ เขียนเลขบนแผ่นเศษ · ใบ ' + esc(jobNo) + '</h3>'
            + '<div class="fcb-info">ใช้ปากกาเขียนเลขบนแผ่น แล้ววางที่ชั้นแผ่นเศษ (หน่วย มม.)<div class="fcb-offnos">'
            + made.map(o => '<div><b>' + esc(o.no) + '</b> = ' + mmTxt(o.w) + ' × ' + mmTxt(o.h) + '</div>').join('') + '</div>'
            + '<small>ครบ 7 วันไม่มีงานใช้ ระบบจะจัดผังลงขนาดสต็อกให้เอง</small></div>'
            + '<div class="fcb-mact"><button type="button" class="fcb-btn ok big" data-fcm="close">✍️ เขียนเลขแล้ว</button></div></div>';
        document.body.appendChild(wrap);
        wrap.addEventListener('click', ev => { if (ev.target.closest('[data-fcm="close"]')) closeModal(); });
    }

    async function doneFresh(j, args, name) {
        const { data, error } = await db().rpc(args.p_keep ? 'rpc_fresh_cut_done_keep' : 'rpc_fresh_cut_done', Object.assign({
            p_id: Number(j.id), p_fresh: 0, p_shelf: 0, p_source: null, p_source_qty: 0, p_name: name, p_note: null }, args));
        if (error) throw error;
        setSkips(j.id, []);
        return data;
    }

    // ── ✅ ตัดเสร็จ / 🧺 ใช้ชิ้นในชั้น (แบบใส่จำนวนเอง — ตัดไม่ครบ/เลือกเอง) ──
    // 🧺 ตั้งต้นเท่าที่ยังต้องทำ แต่ไม่เกินยอดในระบบ (ยอด 0 → 0 = ไม่ต้องตัดแล้ว ใส่เหตุผล)
    function shelfStart(j) {
        const left = leftOf(j), have = Number(j.stock_now);
        return j.stock_now == null || !Number.isFinite(have) ? left : Math.max(0, Math.min(left, have));
    }

    // ── 🔽 แผ่น/ท่อนที่หยิบมาตัด ได้หลายขนาดในครั้งเดียว (เจ้าของสั่ง 12/12/2569) ──
    //   เคส: ต้องทำ 3 ชิ้น · หยิบแผ่นขนาด ก มาตัดได้ 2 · ขาดอีก 1 → กด ➕ เลือกแผ่นขนาด ข อีกแถว
    //   บันทึก = ส่งทีละแถว (แต่ละแถวหักแผ่น/ท่อนของตัวเอง) · แถวหลังไม่ผ่าน = แถวก่อนหน้าบันทึกแล้ว การ์ดยังอยู่ ชิ้นที่เหลือกด ✅ ใหม่
    //   ไม่เลือกขนาดให้ล่วงหน้า — คนตัดต้องเลือกเอง (กันหักผิด เหมือนเดิม)
    function srcRowsHtml(unit) {
        return '<div class="fcb-rows" id="fcbRows"><div class="fcb-rnote">กำลังโหลดรายการ…</div></div>'
            + '<button type="button" class="fcb-btn ghost fcb-addrow" data-fcm="addrow" hidden>➕ หยิบ' + unit + 'อีกขนาดมาเพิ่ม</button>'
            + '<div class="fcb-rsum" id="fcbRSum"></div>';
    }
    // room() = ชิ้นที่ทุกแถวรวมกันตัดได้ไม่เกิน (ยังต้องทำ − หยิบจากชั้น)
    function srcRows(wrap, j, room, keepNear, shortTxt) {
        const unit = j.is_glass ? 'แผ่น' : 'ท่อน';
        const box = wrap.querySelector('#fcbRows'), sumEl = wrap.querySelector('#fcbRSum'), addBtn = wrap.querySelector('.fcb-addrow');
        let near = null, list = [], ready = false;
        const els = () => [...box.querySelectorAll('.fcb-row')];
        const read = el => ({ code: String((el.querySelector('.fcbRSrc') || {}).value || '').trim(),
            qty: Math.max(0, parseInt(el.querySelector('.fcbRQty').value, 10) || 0), cut: Math.max(0, parseInt(el.querySelector('.fcbRCut').value, 10) || 0) });
        const info = code => Array.isArray(near) ? near.find(s => s.product_code === code) || null : null;
        const picked = () => els().map(el => Object.assign(read(el), { keep: rcRead(el).keep || null })).filter(r => r.code);
        const total = () => picked().reduce((a, r) => a + r.cut, 0);
        const sizeTxt = code => { const s = info(code); return s ? s.size : code; };
        const srcHtml = () => Array.isArray(near)
            ? '<select class="fcbRSrc"><option value="">— เลือก' + unit + 'ที่หยิบมาจริง —</option>'
                + near.map((s, i) => '<option value="' + esc(s.product_code) + '">' + (i === 0 ? (s.keep && useMap ? '⭐ แนะนำ · ' : '⭐ เศษน้อยสุด · ') : '') + esc(s.size) + ' · มี ' + num(s.quantity)
                    + (s.storage_location ? ' · 📍' + esc(s.storage_location) : '') + (s.per > 1 ? ' · ได้ ' + s.per + ' ชิ้น' : '') + (s._rc && !s._rc.none ? ' · ♻️ เศษตัดเก็บ ' + rcLen(j, s._rc.L) + ' ได้ ' + num(s._rc.qty) + ' · ทิ้ง ~' : ' · เศษ ~') + s.waste + '%' + (s._low && useMap && s._ok !== false ? ' · ใกล้หมด' : '') + (s._ok === false ? ' · มีไม่พอทำครบ' : '') + '</option>').join('') + '</select>'
            : '<input type="text" class="fcbRSrc"' + (list.length ? ' list="fcbSrcList" placeholder="พิมพ์ค้นรหัส"' : ' placeholder="โหลดรายการไม่ได้ — พิมพ์รหัสเอง"') + ' autocomplete="off">';
        const sync = () => {
            const rows = els(), t = total(), need = room();
            rows.forEach((el, i) => {
                el.querySelector('.fcb-rno').textContent = rows.length > 1 ? 'ขนาดที่ ' + (i + 1) : '';
                el.querySelector('.fcb-rdel').hidden = rows.length < 2;
            });
            if (!picked().length) { sumEl.innerHTML = ''; sumEl.className = 'fcb-rsum'; }
            else {
                sumEl.innerHTML = 'รวมตัดได้ <b>' + num(t) + '</b> / ต้องทำ ' + num(need) + ' ชิ้น'
                    + (t < need && shortTxt ? shortTxt(need - t) : t < need ? ' · <b>ยังขาด ' + num(need - t) + ' ชิ้น</b> → หยิบ' + unit + 'อีกขนาด กด ➕ (หรือบันทึกเท่านี้ก่อน การ์ดยังอยู่)'
                        : t > need ? ' · <b>เกิน ' + num(t - need) + ' ชิ้น</b>' : ' · ✅ ครบ');
                sumEl.className = 'fcb-rsum ' + (t > need ? 'bad' : t < need ? 'short' : 'ok');
            }
            addBtn.hidden = !ready || (Array.isArray(near) && !near.length) || (picked().length > 0 && t >= need);
        };
        const add = () => {
            const el = document.createElement('div');
            el.className = 'fcb-row';
            el.innerHTML = '<div class="fcb-rhead"><b>' + unit + 'ที่หยิบมาตัด <span class="fcb-rno"></span></b>'
                + '<button type="button" class="fcb-btn ghost sm fcb-rdel" data-fcm="delrow">✕ เอาออก</button></div>'
                + srcHtml()
                + '<div class="fcb-rnums"><label>ใช้กี่' + unit + '<input type="number" class="fcbRQty" min="1" value="1" inputmode="numeric"></label>'
                + '<label>ตัดได้กี่ชิ้น<input type="number" class="fcbRCut" min="1" value="' + Math.max(1, room() - total()) + '" inputmode="numeric"></label></div><div class="fcb-rrc"></div>';
            box.appendChild(el);
            sync();
            return el;
        };
        const recutRow = el => {   // วาดคำถามเรื่องเศษใหม่ เมื่อขนาด/จำนวนเปลี่ยน
            const r = read(el), s = info(r.code), b = el.querySelector('.fcb-rrc'), rc = s && s.keep ? recutOf(s, s.tsz, r.qty, r.cut) : null;
            const key = rc && !rc.none ? r.code + '|' + r.qty + '|' + r.cut : '';
            if (b.dataset.key === key && key) return;
            b.dataset.key = key;
            b.innerHTML = rc && rc.none ? rcBox(rc, j) : rcAsk(rc, j);
        };
        box.addEventListener('change', ev => {
            const el = ev.target.closest('.fcb-row');
            if (!el || ev.target.closest('.fcb-rrc')) return;
            setTimeout(() => { if (el.isConnected) recutRow(el); }, 0);
            const r = read(el), s = info(r.code), cls = ev.target.classList, cutEl = el.querySelector('.fcbRCut'), qtyEl = el.querySelector('.fcbRQty');
            const rest = Math.max(1, room() - (total() - (r.code ? r.cut : 0)));   // ที่ยังขาด ถ้าไม่นับแถวนี้
            if (s && cls.contains('fcbRSrc')) {          // เลือกขนาด → ตัดได้ = ที่ยังขาด (ไม่เกินที่แผ่นในระบบทำได้) · ใช้กี่แผ่นคิดให้
                const cut = Math.max(1, Math.min(rest, Math.max(1, Number(s.quantity) || 0) * s.per));
                cutEl.value = cut;
                qtyEl.value = Math.max(1, Math.ceil(cut / s.per));
            } else if (s && cls.contains('fcbRQty')) {   // แก้จำนวนแผ่น → ตัดได้ตามนั้น (ไม่เกินที่ยังขาด)
                cutEl.value = Math.max(1, Math.min(rest, r.qty * s.per));
            } else if (s && cls.contains('fcbRCut')) {   // แก้จำนวนชิ้น → ใช้กี่แผ่นคิดให้
                qtyEl.value = Math.max(1, Math.ceil(r.cut / s.per));
            }
            sync();
        });
        box.addEventListener('input', sync);
        wrap.addEventListener('click', ev => {
            const a = ev.target.closest('[data-fcm]')?.dataset.fcm;
            if (a === 'addrow') { const el = add(); el.querySelector('.fcbRSrc').focus(); }
            if (a === 'delrow') { const el = ev.target.closest('.fcb-row'); if (el && els().length > 1) el.remove(); sync(); }
        });
        sourceOptions(j, true).then(l => { list = l; near = nearest(j, l); }, () => { list = []; near = null; }).then(() => {
            if (!box.isConnected) return;
            if (keepNear) j._near = near;
            ready = true;
            box.innerHTML = Array.isArray(near)
                ? (near.length ? '<div class="fcb-rnote">' + (useMap && canKeep(j) ? 'อันที่แนะนำอยู่บนสุด' : 'เศษน้อยสุดอยู่บนสุด') + ' · หยิบมาหลายขนาด กด ➕ เพิ่มทีละขนาด</div>'
                    : '<small class="fcb-rnone">ไม่มี' + unit + (j.is_glass ? 'สีเดียวกันที่ใหญ่กว่า' : 'เส้น/สีเดียวกันที่ยาวกว่า') + 'ในระบบ — ถ้าในชั้นมีจริง ให้นับในหน้า 📋 ตรวจนับสต็อกก่อน หรือเลือกทางอื่น</small>')
                : (list.length ? '<datalist id="fcbSrcList">' + list.filter(s => s.product_code !== j.item_code).map(s => '<option value="' + esc(s.product_code) + '">' + esc(s.product_name || '') + ' · มี ' + num(s.quantity) + '</option>').join('') + '</datalist>' : '');
            if (!Array.isArray(near) || near.length) add();
            sync();
        });
        // ตรวจก่อนบันทึก (ยังไม่ส่งอะไรเลย) · need = ต้องมีอย่างน้อย 1 แถว
        const check = need => {
            if (!ready) return 'รอโหลดรายการ' + unit + 'สักครู่';
            const rows = els().map(read), seen = {};
            for (let i = 0; i < rows.length; i++) {
                const r = rows[i], no = rows.length > 1 ? ' (ขนาดที่ ' + (i + 1) + ')' : '';
                if (!r.code) { if (rows.length > 1) return 'เลือก' + unit + 'ที่หยิบมาตัด' + no + ' — ไม่ได้ใช้ กด ✕ เอาออก'; continue; }
                if (r.code === j.item_code) return unit + 'ที่หยิบมาตัดต้องเป็นคนละขนาดกับชิ้นที่ต้องการ' + no;
                if (seen[r.code]) return sizeTxt(r.code) + ' เลือกซ้ำ 2 แถว — รวมเป็นแถวเดียว';
                seen[r.code] = 1;
                if (r.qty < 1) return 'ใส่จำนวน' + unit + 'ที่ใช้' + no;
                if (r.cut < 1) return 'ใส่จำนวนชิ้นที่ตัดได้' + no;
                const rcv = rcRead(els()[i]);
                if (rcv.err) return rcv.err + no;
                const s = info(r.code);
                if (s && r.qty > (Number(s.quantity) || 0)) return 'ในระบบมี ' + s.size + ' แค่ ' + num(s.quantity) + ' ' + unit + ' (ใส่ ' + num(r.qty) + ') — ถ้ามีจริงให้นับในหน้า 📋 ก่อน';
            }
            if (need && !picked().length) return 'เลือก' + unit + 'ที่หยิบมาตัด';
            if (total() > room()) return 'รวมตัดได้ ' + num(total()) + ' ชิ้น เกินที่ยังต้องทำ ' + num(room()) + ' ชิ้น';
            return '';
        };
        return { picked, total, sync, check, sizeTxt };
    }
    // บันทึกทีละแถว · คืน { data: ผลแถวสุดท้าย, done: บันทึกแล้วกี่แถว, cut: กี่ชิ้น, err }
    async function saveRows(rows, call) {
        let data = null, done = 0, cut = 0;
        for (const r of rows) {
            try { data = await call(r, done); } catch (e) { return { data, done, cut, err: e }; }
            done++; cut += r ? r.cut : 0;
        }
        return { data, done, cut, err: null };
    }
    // แถวหลังไม่ผ่าน (แถวก่อนหน้าบันทึกแล้ว) → ปิดหน้าต่าง บอกชัด ๆ แล้วโหลดการ์ดใหม่
    function partialDone(res, rows, ctl) {
        const bad = rows[res.done];
        closeModal();
        srcCache = {}; rcAt = 0;
        toast('⚠️ บันทึกแล้ว ' + res.done + ' ขนาด (' + num(res.cut) + ' ชิ้น) · ' + (bad ? ctl.sizeTxt(bad.code) + ' ' : '') + 'ไม่ผ่าน: '
            + (res.err?.message || res.err) + ' — การ์ดยังอยู่ ชิ้นที่เหลือกด ✅ ใหม่', 'error');
        load();
    }

    async function openDone(j, shelfOnly) {
        closeModal();
        const bigger = j.cut_from === 'bigger' && !shelfOnly;
        const wrap = document.createElement('div');
        wrap.id = 'fcbModal';
        wrap.className = 'fcb-modal';
        wrap.innerHTML = '<div class="fcb-box" role="dialog" aria-modal="true">'
            + '<h3>' + (shelfOnly ? '🧺 ใช้ชิ้นในชั้น / ไม่ต้องตัดแล้ว' : '✏️ ใส่จำนวนเอง') + '</h3>'
            + custBanner([j]) + '<div class="fcb-info">' + nameOf(j) + ' · ยังต้องทำ ' + num(leftOf(j)) + ' ชิ้น · ใบงาน ' + esc(j.production_number || '-') + (j.order_number ? ' (ออเดอร์ #' + esc(j.order_number) + ')' : '') + '</div>'
            + (shelfOnly ? '<div class="fcb-info">ไม่ต้องตัดแล้ว (เช่น ชิ้นอยู่ที่ฝ่ายผลิตแล้ว) = ใส่ 0 แล้วเขียนเหตุผลในหมายเหตุ</div>' : '')
            + (shelfOnly ? '' : bigger ? '<div class="fcb-rtitle">ตัดใหม่ — ' + (j.is_glass ? 'แผ่น' : 'ท่อน') + 'ที่หยิบมาตัด <small>(ระบบหักให้ · ไม่ได้ตัดใหม่ ปล่อยว่างไว้)</small></div>' + srcRowsHtml(j.is_glass ? 'แผ่น' : 'ท่อน')
                : '<label>ตัดใหม่ (ชิ้น)<input type="number" id="fcbFresh" min="0" max="' + leftOf(j) + '" value="' + leftOf(j) + '" inputmode="numeric"></label>')
            + '<label>' + (custCut(j) ? 'หยิบชิ้นขนาดของรุ่น ' + sizeCm(j.item_code) + ' ซม. จากชั้น มาตัดเหลือ ' + sizeCm(cutCode(j)) + ' ซม. (ชิ้น)' : 'หยิบชิ้นสำเร็จจากชั้น (ชิ้น)') + ' <small>— ระบบหักชิ้นนี้ให้ · ในระบบมี ' + (j.stock_now == null ? '-' : num(j.stock_now)) + '</small><input type="number" id="fcbShelf" min="0" max="' + leftOf(j) + '" value="' + (shelfOnly ? shelfStart(j) : 0) + '" inputmode="numeric"></label>'
            + '<label>ชื่อคนตัด/คนจ่าย <span style="color:#dc2626">*</span><input type="text" id="fcbName" maxlength="60" autocomplete="off"></label>'
            + '<label>หมายเหตุ <small>(ใส่ 0 ชิ้นทั้งหมด = ไม่ต้องตัดแล้ว ต้องบอกเหตุผล)</small><input type="text" id="fcbNote" maxlength="200" autocomplete="off"></label>'
            + '<div class="fcb-err" id="fcbErr" hidden></div>'
            + '<div class="fcb-mact"><button type="button" class="fcb-btn ghost" data-fcm="close">ยกเลิก</button>'
            + '<button type="button" class="fcb-btn ok" data-fcm="save">บันทึก</button></div></div>';
        document.body.appendChild(wrap);
        const nameEl = wrap.querySelector('#fcbName');
        nameEl.value = localStorage.getItem('fcbName') || '';
        const shelfEl = wrap.querySelector('#fcbShelf');
        const rowsCtl = bigger ? srcRows(wrap, j, () => Math.max(0, leftOf(j) - (parseInt(shelfEl.value, 10) || 0)), true) : null;
        if (rowsCtl) shelfEl.addEventListener('input', rowsCtl.sync);
        wrap.addEventListener('click', async ev => {
            const a = ev.target.closest('[data-fcm]')?.dataset.fcm || (ev.target === wrap ? 'close' : '');
            if (a === 'close') return closeModal();
            if (a !== 'save') return;
            const v = id => wrap.querySelector(id);
            const picked = rowsCtl ? rowsCtl.picked() : [];
            const fresh = shelfOnly ? 0 : rowsCtl ? rowsCtl.total() : Math.max(0, parseInt(v('#fcbFresh').value, 10) || 0);
            const shelf = Math.max(0, parseInt(v('#fcbShelf').value, 10) || 0);
            const src = picked.length ? picked[0].code : '';
            const name = nameEl.value.trim(), note = v('#fcbNote').value.trim();
            const err = m => { const e = v('#fcbErr'); e.textContent = m; e.hidden = false; };
            if (!name) return err('ใส่ชื่อคนตัด/คนจ่าย');
            if (rowsCtl) { const m = rowsCtl.check(false); if (m) return err(m); }
            if (rowsCtl && !picked.length && !shelf && note.length < 3) return err('เลือก' + (j.is_glass ? 'แผ่น' : 'ท่อน') + 'ที่หยิบมาตัด · ไม่ได้ตัดเลย ให้ใช้ปุ่ม 🧺 ใช้ชิ้นในชั้น / ไม่ต้องตัดแล้ว');
            if (fresh + shelf > leftOf(j)) return err('รวมเกินที่ยังต้องทำ ' + num(leftOf(j)) + ' ชิ้น');
            if (fresh + shelf === 0 && note.length < 3) return err('ไม่ได้ตัด/ไม่ได้หยิบเลย — ใส่หมายเหตุว่าทำไม (อย่างน้อย 3 ตัวอักษร)');
            const btn = v('[data-fcm="save"]');
            btn.disabled = true;
            try {
                // หลายขนาด = ส่งทีละขนาด (หยิบจากชั้นส่งไปกับขนาดแรก) · ไม่ได้ตัดใหม่ = ส่งครั้งเดียวแบบเดิม
                const res = await saveRows(picked.length ? picked : [null], (r, i) => doneFresh(j, r
                    ? Object.assign({ p_fresh: r.cut, p_shelf: i ? 0 : shelf, p_source: r.code, p_source_qty: r.qty, p_note: note || null }, r.keep ? { p_keep: r.keep } : {})
                    : { p_fresh: fresh, p_shelf: shelf, p_source: null, p_source_qty: 0, p_note: note || null }, name));
                if (res.err && !res.done) throw res.err;
                if (res.err) { localStorage.setItem('fcbName', name); return partialDone(res, picked, rowsCtl); }
                const data = res.data;
                localStorage.setItem('fcbName', name);
                closeModal();
                srcCache = {}; rcAt = 0;
                toast((data && data.resolved ? '✅ บันทึกแล้ว — ปิดรายการในหน้า 🔎 ให้เอง' : '✅ บันทึกแล้ว') + picked.map(r => rcDone(r.keep)).join('')
                    + (bigger && fresh > 0 && src ? ' · ถ้าหยิบผิด ให้ฝ่ายสต๊อกกด 🔁 แก้ได้ถึง ' + fixUntilTxt() : ''), 'success');
                load();
            } catch (e) {
                btn.disabled = false;
                err('❌ ' + (e?.message || e));
            }
        });
    }

    // ── 🔁 แก้ชิ้นที่หยิบผิด: 🔽 ที่ตัดเสร็จแล้ว ภายใน 3 วัน (เห็นเฉพาะคนมีสิทธิ์) · แต่ละรายการบอก "แก้ได้ถึง" · เลยแล้วหายไป ──
    function fixHtml() {
        const now = Date.now();
        const list = fixes.filter(f => !(Date.parse(f.fix_deadline) <= now));
        if (!list.length) return '';
        const soon = list.map(f => String(f.fix_until || '')).sort()[0];
        return '<details class="fcb-fix"' + (fixOpen ? ' open' : '') + '><summary>🔁 แก้ชิ้นที่หยิบผิด — 🔽 ที่ตัดเสร็จแล้ว <span class="fcb-n">' + list.length + '</span>'
            + ' <span class="fcb-until">⏳ ใกล้หมดเวลาสุด: แก้ได้ถึง ' + ddmm(soon) + '</span></summary>'
            + '<div class="fcb-fixnote">หยิบแผ่น/ท่อนอื่นมาตัด แต่กดตามที่ระบบเลือก → กด 🔁 เลือกอันที่หยิบจริง ระบบคืนอันเดิมเข้าสต็อก แล้วหักอันใหม่แทน (ไม่ต้องย้อนใบงาน) · แก้ได้ 3 วันหลังตัด เลยวันที่บอก = แก้ที่นี่ไม่ได้แล้ว</div>'
            + list.map(f => {
                const unit = f.is_glass ? 'แผ่น' : 'ท่อน';
                const hist = (Array.isArray(f.fixes) ? f.fixes : []).map(x => '<div class="fcb-fixh">🔁 แก้แล้ว: '
                    + esc(sizeOf(x.from, f.is_glass) || x.from) + ' × ' + num(x.from_qty) + ' → ' + esc(sizeOf(x.to, f.is_glass) || x.to) + ' × ' + num(x.to_qty)
                    + ' · ' + esc(x.by) + ' ' + whenTxt(x.at) + ' — ' + esc(x.reason) + '</div>').join('');
                return '<div class="fcb-fixrow">'
                    + '<div><b>ใบงาน ' + esc(f.production_number || '-') + '</b> <small>(#' + esc(f.order_number || '-') + ')</small> · ' + esc(f.item_name || f.item_code) + ' × ' + num(f.fresh) + ' ชิ้น</div>'
                    + '<div>บันทึกว่าหยิบ <b class="fcb-fixsrc">' + esc(sizeOf(f.source, f.is_glass) || f.source) + '</b> × ' + num(f.source_qty) + ' ' + unit
                    + ' <small>(' + esc(f.source) + ')</small> · ' + esc(f.cut_by || '-') + ' ' + whenTxt(f.cut_at) + '</div>'
                    + hist
                    + '<div class="fcb-act"><span class="fcb-until">⏳ แก้ได้ถึง ' + ddmm(f.fix_until) + '</span>'
                    + '<button type="button" class="fcb-btn" data-fc="fix" data-fx="' + esc(f.id + ':' + f.idx) + '">🔁 แก้ชิ้นที่หยิบผิด</button></div></div>';
            }).join('') + '</details>';
    }

    function openFix(f) {
        closeModal();
        const unit = f.is_glass ? 'แผ่น' : 'ท่อน';
        const oldTxt = esc(sizeOf(f.source, f.is_glass) || f.source) + ' × ' + num(f.source_qty) + ' ' + unit;
        const wrap = document.createElement('div');
        wrap.id = 'fcbModal';
        wrap.className = 'fcb-modal';
        wrap.innerHTML = '<div class="fcb-box" role="dialog" aria-modal="true"><h3>🔁 แก้ชิ้นที่หยิบผิด</h3>'
            + '<div class="fcb-info">ใบงาน <b>' + esc(f.production_number || '-') + '</b> · ' + esc(f.item_name || f.item_code) + ' × ' + num(f.fresh) + ' ชิ้น<br>'
            + 'บันทึกไว้ว่าหยิบ <b>' + oldTxt + '</b> <small>(' + esc(f.source) + ')</small><br><span class="fcb-until">⏳ แก้ได้ถึง ' + ddmm(f.fix_until) + '</span></div>'
            + '<label>' + unit + 'ที่หยิบมาตัดจริง <span style="color:#dc2626">*</span><span id="fcbSrcBox"><input type="text" id="fcbSrc" disabled placeholder="กำลังโหลดรายการ..."></span></label>'
            + '<label>ใช้กี่' + unit + '<input type="number" id="fcbSrcQty" min="1" max="100" value="' + (Number(f.source_qty) || 1) + '" inputmode="numeric"></label>'
            + '<div class="fcb-info fcb-fixsum" id="fcbFixSum"></div>'
            + '<label>ชื่อคนแก้ <span style="color:#dc2626">*</span><input type="text" id="fcbName" maxlength="60" autocomplete="off"></label>'
            + '<label>เหตุผล <span style="color:#dc2626">*</span><input type="text" id="fcbNote" maxlength="200" autocomplete="off" placeholder="เช่น ของจริงหยิบท่อนสั้นกว่าที่ระบบเลือก"></label>'
            + '<div class="fcb-err" id="fcbErr" hidden></div>'
            + '<div class="fcb-mact"><button type="button" class="fcb-btn ghost" data-fcm="close">ยกเลิก</button>'
            + '<button type="button" class="fcb-btn ok" data-fcm="save">🔁 ยืนยันแก้</button></div></div>';
        document.body.appendChild(wrap);
        const nameEl = wrap.querySelector('#fcbName'), qtyEl = wrap.querySelector('#fcbSrcQty');
        nameEl.value = localStorage.getItem('fcbFixName') || '';
        const curSrc = () => (wrap.querySelector('#fcbSrc')?.value || '').trim();
        const sum = () => {
            const box = wrap.querySelector('#fcbFixSum'), sv = curSrc(), q = parseInt(qtyEl.value, 10) || 0;
            if (box) box.innerHTML = sv ? 'กดยืนยันแล้ว: คืน <b>' + oldTxt + '</b> เข้าสต็อก → หัก <b>' + esc(sizeOf(sv, f.is_glass) || sv) + ' × ' + num(q) + ' ' + unit + '</b> แทน · ใบงานไม่ต้องย้อน' : '';
        };
        qtyEl.addEventListener('input', sum);
        sourceOptions({ category: f.category }, true).then(list0 => {
            const box = wrap.querySelector('#fcbSrcBox');
            if (!box) return;
            // อันที่บันทึกไว้ต้องอยู่ในรายการเสมอ (ยอดในระบบอาจเป็น 0 แล้ว) — กรณีแก้แค่จำนวน
            const list = list0.some(x => x.product_code === f.source) ? list0
                : list0.concat([{ product_code: f.source, product_name: f.source_name || f.source, quantity: 0 }]);
            const near = nearest({ item_code: f.item_code, is_glass: f.is_glass, need: f.fresh, left_qty: f.fresh }, list);
            if (Array.isArray(near)) {
                box.innerHTML = '<select id="fcbSrc"><option value="">— เลือก' + unit + 'ที่หยิบมาจริง —</option>'
                    + near.map(x => '<option value="' + esc(x.product_code) + '">' + esc(x.size) + (x.product_code === f.source ? ' · (บันทึกไว้)' : '')
                        + ' · มี ' + num(x.quantity) + (x.storage_location ? ' · 📍' + esc(x.storage_location) : '') + (x.per > 1 ? ' · ได้ ' + x.per + ' ชิ้น' : '') + '</option>').join('') + '</select>';
                const sel = box.querySelector('#fcbSrc');
                sel.addEventListener('change', () => {
                    const x = near.find(y => y.product_code === sel.value);
                    if (x) qtyEl.value = Math.max(1, Math.ceil((Number(f.fresh) || 1) / Math.max(1, x.per)));
                    sum();
                });
            } else {
                box.innerHTML = '<input type="text" id="fcbSrc" list="fcbSrcList" autocomplete="off" placeholder="พิมพ์ค้นรหัส"><datalist id="fcbSrcList">'
                    + list.filter(x => x.product_code !== f.item_code).map(x => '<option value="' + esc(x.product_code) + '">' + esc(x.product_name || '') + ' · มี ' + num(x.quantity) + '</option>').join('') + '</datalist>';
                box.querySelector('#fcbSrc').addEventListener('input', sum);
            }
        }).catch(() => {
            const box = wrap.querySelector('#fcbSrcBox');
            if (!box) return;
            box.innerHTML = '<input type="text" id="fcbSrc" autocomplete="off" placeholder="โหลดรายการไม่ได้ — พิมพ์รหัสเอง">';
            box.querySelector('#fcbSrc').addEventListener('input', sum);
        });
        wrap.addEventListener('click', async ev => {
            const a = ev.target.closest('[data-fcm]')?.dataset.fcm || (ev.target === wrap ? 'close' : '');
            if (a === 'close') return closeModal();
            if (a !== 'save') return;
            const err = m => { const e = wrap.querySelector('#fcbErr'); e.textContent = m; e.hidden = false; };
            const src = curSrc(), q = parseInt(qtyEl.value, 10) || 0;
            const name = nameEl.value.trim(), reason = wrap.querySelector('#fcbNote').value.trim();
            if (!src) return err('เลือก' + unit + 'ที่หยิบมาตัดจริง');
            if (q < 1 || q > 100) return err('ใส่จำนวน 1–100');
            if (src === f.source && q === Number(f.source_qty)) return err('ยังเหมือนที่บันทึกไว้ — เลือก' + unit + 'ที่หยิบมาจริง');
            if (!name) return err('ใส่ชื่อคนแก้');
            if (reason.length < 3) return err('ใส่เหตุผล (อย่างน้อย 3 ตัวอักษร)');
            const btn = wrap.querySelector('[data-fcm="save"]');
            btn.disabled = true;
            try {
                const { error } = await db().rpc('rpc_fresh_cut_fix_source', { p_id: Number(f.id), p_idx: Number(f.idx), p_old_source: f.source,
                    p_new_source: src, p_new_qty: q, p_name: name, p_reason: reason });
                if (error) throw error;
                localStorage.setItem('fcbFixName', name);
                closeModal();
                srcCache = {};
                toast('🔁 แก้แล้ว — คืน ' + (sizeOf(f.source, f.is_glass) || f.source) + ' × ' + num(f.source_qty) + ' · หัก ' + (sizeOf(src, f.is_glass) || src) + ' × ' + num(q), 'success');
                load();
            } catch (e) {
                btn.disabled = false;
                err('❌ ' + (e?.message || e));
            }
        });
    }

    // ── ❓ ✅ ตัดเสร็จ → บอกว่าตัดจากอะไร (ไม่เคยมีในสต็อก · เจ้าของเคาะ 10/12) ──
    //   ไม่เลือกทางให้ล่วงหน้า — คนตัดต้องกดเลือกเอง (กันหักชิ้นผิด) · ตัดไม่ครบ = การ์ดยังอยู่ ชิ้นที่เหลือเลือกทางอื่นได้
    //   only = เลือกได้ทางเดียว 🔽 แผ่นในชั้น (การ์ดกระจกแผ่นใหญ่ กด ↩) · ตัดไม่ครบ = ที่เหลือยังรอออฟฟิศจัดผัง
    function openFrom(j, only) {
        closeModal();
        const glass = j.is_glass, unit = glass ? 'แผ่น' : 'ท่อน', left = leftOf(j);
        const opts = [['bigger', '🔽 ' + unit + 'ที่' + (glass ? 'ใหญ่' : 'ยาว') + 'กว่า ในชั้น', 'ระบบหัก' + unit + 'นั้นออกจากสต็อกให้ — เลือกขนาดที่หยิบมาด้านล่าง']];
        if (!glass) opts.push(['raw', '🧱 เส้นเต็ม', 'ยังไม่หักยอดเส้นเต็ม (เส้นเต็มยังนับที่โรงงาน)']);
        opts.push(['scrap', '♻️ เศษ (ไม่มีในระบบ)', 'ไม่ต้องหักอะไร']);
        const own = !only && isClaimSz(j) ? Number(j.stock_now) || 0 : 0;   // 🛠️📐 เคลมขนาดใหม่: หยิบขนาดเดิมในชั้นมาตัดลง
        if (own > 0) opts.unshift(['self', '✂️ ชิ้น ' + sizeCm(j.item_code) + ' ซม. ในชั้น (มี ' + num(own) + ')', 'ระบบหัก' + unit + 'นั้นออกจากสต็อกให้']);
        const wrap = document.createElement('div');
        wrap.id = 'fcbModal';
        wrap.className = 'fcb-modal';
        wrap.innerHTML = '<div class="fcb-box" role="dialog" aria-modal="true"><h3>' + (only ? '↩ ไม่ใช้แผ่นใหญ่ — หยิบแผ่นไหนมาตัด?' : '✅ ตัดเสร็จ — ตัดจากอะไร?') + '</h3>'
            + custBanner([j]) + '<div class="fcb-info">' + nameOf(j) + ' · ยังต้องทำ ' + num(left) + ' ชิ้น · ใบงาน ' + esc(j.production_number || '-') + (j.order_number ? ' (ออเดอร์ #' + esc(j.order_number) + ')' : '')
            + (glass && j.cut_from !== 'raw' ? '<br><small>ตัดจากแผ่นใหญ่ ใช้ปุ่ม 📐 ส่งให้ออฟฟิศจัดผัง บนการ์ดแทน</small>' : '')
            + (only ? '<br><small>กดหลังตัดเสร็จแล้ว · ระบบหักแผ่นที่เลือกออกจากสต็อก · ตัดไม่ครบ ชิ้นที่เหลือยังรอออฟฟิศจัดผัง</small>' : '') + '</div>'
            + (only ? '' : '<div class="fcb-from">' + opts.map(o => '<label class="fcb-opt"><input type="radio" name="fcbFrom" value="' + o[0] + '">'
                + '<span><b>' + o[1] + '</b><small>' + o[2] + '</small></span></label>').join('') + '</div>')
            + '<div id="fcbSrcWrap"' + (only ? '' : ' hidden') + '>' + srcRowsHtml(unit) + '</div>'
            + '<label id="fcbFreshWrap"' + (only ? ' hidden' : '') + '>ตัดได้กี่ชิ้น<input type="number" id="fcbFresh" min="1" max="' + left + '" value="' + left + '" inputmode="numeric"></label>'
            + '<label>ชื่อคนตัด <span style="color:#dc2626">*</span><input type="text" id="fcbName" maxlength="60" autocomplete="off"></label>'
            + '<label>หมายเหตุ <small>(ถ้ามี)</small><input type="text" id="fcbNote" maxlength="200" autocomplete="off"></label>'
            + '<div class="fcb-err" id="fcbErr" hidden></div>'
            + '<div class="fcb-mact"><button type="button" class="fcb-btn ghost" data-fcm="close">ยกเลิก</button>'
            + '<button type="button" class="fcb-btn ok big" data-fcm="save">✅ บันทึก ตัดจากที่เลือก</button></div></div>';
        document.body.appendChild(wrap);
        const v = id => wrap.querySelector(id);
        const nameEl = v('#fcbName');
        nameEl.value = localStorage.getItem('fcbName') || '';
        const fromOf = () => only ? 'bigger' : (wrap.querySelector('input[name="fcbFrom"]:checked') || {}).value || '';
        let rowsCtl = null;
        const loadSrc = () => { if (!rowsCtl) rowsCtl = srcRows(wrap, j, () => left, false); };
        if (only) loadSrc();
        wrap.addEventListener('change', ev => {
            if (ev.target.name === 'fcbFrom') {
                v('#fcbSrcWrap').hidden = fromOf() !== 'bigger';
                v('#fcbFreshWrap').hidden = fromOf() === 'bigger';   // 🔽 = จำนวนชิ้นอยู่ในแต่ละแถว
                if (fromOf() === 'bigger') loadSrc();
            }
        });
        wrap.addEventListener('click', async ev => {
            const a = ev.target.closest('[data-fcm]')?.dataset.fcm || (ev.target === wrap ? 'close' : '');
            if (a === 'close') return closeModal();
            if (a !== 'save') return;
            const err = m => { const e = v('#fcbErr'); e.textContent = m; e.hidden = false; };
            const from = fromOf();
            const picked = from === 'bigger' && rowsCtl ? rowsCtl.picked() : [];
            const fresh = from === 'bigger' ? (rowsCtl ? rowsCtl.total() : 0) : Math.max(0, parseInt(v('#fcbFresh').value, 10) || 0);
            const name = nameEl.value.trim(), note = v('#fcbNote').value.trim();
            if (!from) return err('เลือกก่อนว่าตัดจากอะไร (🔽 / ' + (glass ? '' : '🧱 / ') + '♻️)');
            if (from === 'bigger') { const m = rowsCtl ? rowsCtl.check(true) : 'รอโหลดรายการสักครู่'; if (m) return err(m); }
            if (fresh < 1) return err('ใส่จำนวนที่ตัด — ไม่ได้ตัด ให้ใช้ปุ่ม 🧺 ใช้ชิ้นในชั้น / ไม่ต้องตัดแล้ว');
            if (fresh > left) return err('เกินที่ยังต้องทำ ' + num(left) + ' ชิ้น');
            if (from === 'self' && fresh > own) return err('ในระบบมีชิ้น ' + sizeCm(j.item_code) + ' ซม. แค่ ' + num(own) + ' ' + unit + ' — ที่เหลือเลือกทางอื่น (กดบันทึกทีละทาง)');
            if (!name) return err('ใส่ชื่อคนตัด');
            const btn = v('[data-fcm="save"]');
            btn.disabled = true;
            try {
                // 🔽 หลายขนาด = ส่งทีละขนาด (แต่ละขนาดหักแผ่น/ท่อนของตัวเอง) · ทางอื่น = ส่งครั้งเดียวแบบเดิม
                const res = await saveRows(picked.length ? picked : [null], async r => {
                    if (from === 'self') return doneFresh(j, { p_shelf: fresh, p_note: note || null }, name);
                    const { data, error } = await db().rpc(r && r.keep ? 'rpc_fresh_cut_done_keep' : 'rpc_fresh_cut_done_from', {
                        p_id: Number(j.id), p_from: from, p_fresh: r ? r.cut : fresh, p_shelf: 0,
                        p_source: r ? r.code : null, p_source_qty: r ? r.qty : 0,
                        p_name: name, p_note: note || null, ...(r && r.keep ? { p_keep: r.keep } : {}) });
                    if (error) throw error;
                    return data;
                });
                if (res.err && !res.done) throw res.err;
                localStorage.setItem('fcbName', name);
                setSkips(j.id, []);
                srcCache = {}; rcAt = 0;
                if (res.err) return partialDone(res, picked, rowsCtl);
                const data = res.data;
                closeModal();
                toast((data && data.resolved ? '✅ บันทึกแล้ว — การ์ดนี้ครบแล้ว'
                    : '✅ บันทึกแล้ว — ยังเหลือ ' + num(data && data.left != null ? data.left : left - fresh) + ' ชิ้น (' + (only ? 'ยังรอออฟฟิศจัดผัง' : 'การ์ดยังอยู่') + ')') + picked.map(r => rcDone(r.keep)).join(''), 'success');
                load();
            } catch (e) {
                btn.disabled = false;
                err('❌ ' + (e?.message || e));
            }
        });
    }

    // ── 🖨 พิมพ์การ์ด (สำรองเวลาจอมีปัญหา) — พิมพ์รูปเดียวกับบนจอ ──
    function printCard(el) {
        const w = window.open('', '_blank', 'width=760,height=900');
        if (!w) return toast('เปิดหน้าพิมพ์ไม่ได้ (เบราว์เซอร์บล็อกหน้าต่างใหม่)', 'error');
        const c = el.cloneNode(true);
        c.querySelectorAll('.fcb-act, .fcb-more, .fcb-ro, .fcb-cuoth').forEach(x => x.remove());
        w.document.write('<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>ใบตัด</title><style>' + CSS
            + 'body{font-family:Kanit,Tahoma,sans-serif;padding:12px;color:#0f172a}.fcb-card{border-width:2px;background:#fff!important;box-shadow:none}'
            + '.sig{margin-top:22px;display:flex;justify-content:space-between;font-size:13px}@media print{button{display:none}}</style></head><body>'
            + c.outerHTML + '<div class="sig"><span>คนตัด ....................</span><span>ฝ่ายผลิตรับ ....................</span><span>วันที่ ..........</span></div>'
            + '<button onclick="print()">🖨 พิมพ์</button></body></html>');
        w.document.close();
        setTimeout(() => { try { w.print(); } catch (_) {} }, 300);
    }

    document.addEventListener('click', ev => {
        const im = ev.target.closest('.fcb-ppic img');
        if (im && typeof window.openMaterialProductImage === 'function') window.openMaterialProductImage(im.src, im.alt);
    });

    document.addEventListener('click', ev => {
        const b = ev.target.closest('[data-fc]');
        if (!b) return;
        const act = b.dataset.fc;
        if (act === 'print') { const el = b.closest('.fcb-card'); if (el) printCard(el); return; }
        if (act === 'fix') {
            if (!canFix()) return toast('⛔ บัญชีนี้ไม่มีสิทธิ์ 🔁 แก้ชิ้นที่หยิบผิด', 'error');
            const f = fixes.find(x => String(x.id) + ':' + String(x.idx) === b.dataset.fx);
            if (f) openFix(f);
            return;
        }
        if (!canDo()) return toast('⛔ บัญชีนี้ไม่มีสิทธิ์จ่ายวัสดุ', 'error');
        if (act === 'cuother') { const j = custs.find(x => String(x.id) === String(b.dataset.id)); if (j) custOther(j); return; }
        if (act === 'cuone') { const j = custs.find(x => String(x.id) === String(b.dataset.id)); if (j) custAsk([j], act); return; }
        if (act === 'cuall' || act === 'cuskip') {
            const l = custWait(custs.filter(x => String(custKey(x)) === String(b.dataset.key)));
            if (l.length) custAsk(l, act);
            return;
        }
        if (act === 'bsdone' || act === 'bsnote') {
            const s = sheets.find(x => String(x.id) === String(b.dataset.sid));
            if (!s) return;
            const off = s.offcut_id != null;
            const offPlan = (Array.isArray(s.offcuts) ? s.offcuts : []).reduce((a, o) => a + (Number(o.qty) || 0), 0);
            if (act === 'bsdone') return openAsk({
                title: '✅ ตัดครบตามรูป · ใบ ' + esc(s.job_no),
                body: (off ? 'ใช้แผ่นเศษ <b>' + esc(s.source) + '</b> ' + esc(s.color) + (s.sheet && s.sheet.a ? ' ' + mmTxt(s.sheet.a) + '×' + mmTxt(s.sheet.b) + ' มม.' : '')
                        + ' และได้ทุกชิ้นตามรูปครบ<br>ระบบจะปิดแผ่นเศษนี้ เพิ่มชิ้นเข้าสต็อก และปิดงานของฝ่ายผลิตให้เอง'
                    : 'ใช้' + (isBigSrc(s.source) ? 'แผ่นใหญ่' : 'แผ่น' + srcKind(s.source)) + ' ' + esc(s.color)
                    + (isBigSrc(s.source) ? '' : (g => g ? ' ' + mmTxt(g.a) + '×' + mmTxt(g.b) + ' มม.' : '')(glassOf(s.source))) + ' <b>' + num(s.sheets) + ' แผ่น</b> และได้ทุกชิ้นตามรูปครบ<br>ระบบจะหัก' + (isBigSrc(s.source) ? 'แผ่นใหญ่' : 'แผ่นนั้น') + ' เพิ่มชิ้นเข้าสต็อก และปิดงานของฝ่ายผลิตให้เอง')
                    + (offPlan ? '<br>♻️ เก็บแผ่นเศษ ' + num(offPlan) + ' แผ่น — กดแล้วระบบให้เลข ให้เขียนเลขบนแผ่น' : '')
                    + '<br><small>ถ้ามีชิ้นแตก/ไม่ครบ ให้กด "ยกเลิก" แล้วกด ⚠️ แจ้งออฟฟิศแทน</small>',
                okText: '✅ ยืนยัน ตัดครบ',
                onOk: async name => {
                    const { data, error } = await db().rpc('rpc_big_sheet_done_as_planned', { p_id: Number(s.id), p_name: name });
                    if (error) throw error;
                    const made = Array.isArray(data?.offcuts) ? data.offcuts : [];
                    if (made.length) setTimeout(() => showOffcutNos(data?.job_no || s.job_no, made), 60);   // หลังกล่องยืนยันปิด
                    return '✅ ' + (data?.job_no || s.job_no) + ' ตัดครบ — ' + (off ? 'ใช้แผ่นเศษ ' + s.source : (isBigSrc(s.source) ? 'แผ่นใหญ่' : 'แผ่น' + srcKind(s.source)) + ' −' + num(data?.sheets))
                        + ' · เข้าสต็อก ' + num(data?.pieces) + ' ชิ้น' + (made.length ? ' · ♻️ แผ่นเศษ ' + made.length + ' แผ่น' : '');
                }
            });
            return openAsk({
                title: '⚠️ ตัดไม่ตรงรูป · ใบ ' + esc(s.job_no),
                body: 'ออฟฟิศจะเห็นข้อความนี้ที่หน้า 📐 แล้วลงยอดที่ตัดได้จริงให้<br><small>ตัวอย่าง: ชิ้น A แตก 1 ชิ้น · ใช้แผ่นเพิ่ม 1 แผ่น · หาแผ่นใหญ่ไม่เจอ</small>',
                note: 'เกิดอะไรขึ้น',
                okText: '📨 ส่งให้ออฟฟิศ',
                onOk: async (name, note) => {
                    const { error } = await db().rpc('rpc_big_sheet_prep_note', { p_id: Number(s.id), p_note: note, p_name: name });
                    if (error) throw error;
                    return '📨 แจ้งออฟฟิศแล้ว — รอออฟฟิศลงยอดที่หน้า 📐';
                }
            });
        }
        if (act === 'grpdone') {
            const g = groups.find(x => x.key === b.dataset.grp);
            if (!g) return;
            return openAsk({
                title: '✅ ตัดเสร็จ · เส้นเต็ม ' + esc(g.name || g.prof),
                body: custBanner(g.list) + 'ตัดครบทุกท่อนตามรูป (' + num(g.plan.bars) + ' เส้น) ส่งฝ่ายผลิตแล้ว<br>ใบงาน ' + g.list.map(j => esc(j.production_number || j.id)).join(' · ')
                    + '<br><small>ยังไม่หักยอดเส้นเต็ม (เส้นเต็มยังนับที่โรงงาน)</small>',
                okText: '✅ ยืนยัน ตัดเสร็จ',
                onOk: async name => {
                    const bad = [];
                    for (const j of g.list) {
                        try { await doneFresh(j, { p_fresh: leftOf(j) }, name); } catch (e) { bad.push((j.production_number || j.id) + ': ' + (e?.message || e)); }
                    }
                    if (bad.length === g.list.length) throw new Error(bad.join(' · '));
                    if (bad.length) return { msg: '⚠️ บันทึกได้ ' + (g.list.length - bad.length) + ' ใบงาน · ไม่ได้: ' + bad.join(' · '), type: 'error' };
                    return '✅ บันทึกแล้ว ' + g.list.length + ' ใบงาน';
                }
            });
        }
        const j = jobs.find(x => String(x.id) === String(b.dataset.id));
        if (!j) return;
        if (act === 'nsdone') return openFrom(j);
        if (act === 'rawother') return openFrom(j, true);
        if (act === 'nsbig') return openAsk({
            title: '📐 ตัดจากแผ่นใหญ่ → ส่งให้ออฟฟิศจัดผัง',
            body: custBanner([j]) + nameOf(j) + ' × ' + num(leftOf(j)) + ' ชิ้น · ใบงาน ' + esc(j.production_number || '-') + (j.order_number ? ' (ออเดอร์ #' + esc(j.order_number) + ')' : '')
                + '<br>การ์ดนี้จะไปรอออฟฟิศจัดผังที่หน้า 📐 — <b>ยังไม่ต้องตัด</b> รอรูปตัดขึ้นบนจอนี้'
                + '<br><small>ระบบหักแผ่นใหญ่ตอนกด ✅ ตัดครบตามรูป (เหมือนการ์ด 📐 อื่น)</small>',
            okText: '📐 ยืนยัน ใช้แผ่นใหญ่',
            onOk: async name => {
                const { error } = await db().rpc('rpc_fresh_cut_done_from', {
                    p_id: Number(j.id), p_from: 'raw', p_fresh: 0, p_shelf: 0, p_source: null, p_source_qty: 0, p_name: name, p_note: null });
                if (error) throw error;
                return '📐 ส่งให้ออฟฟิศจัดผังแล้ว — รอรูปตัดขึ้นบนจอนี้';
            }
        });
        if (act === 'skipsrc' || act === 'resetsrc') {
            const pk = pickOf(j);
            setSkips(j.id, act === 'resetsrc' ? [] : skipsOf(j.id).concat(pk && pk.s ? [pk.s.product_code] : []));
            return render();
        }
        if (act === 'bigdone') {
            const pk = pickOf(j);
            if (!pk || pk.none) return render();
            const unit = j.is_glass ? 'แผ่น' : 'ท่อน';
            // 08/12 เคส 151/9: กล่องยืนยันโชว์ขนาดตัวใหญ่ให้เทียบกับของในมือ + ปุ่มหยิบอื่นอยู่ในกล่องเลย (ไม่ต้องยกเลิกก่อน)
            return openAsk({
                title: '✅ ตัดเสร็จ — ดู' + unit + 'ในมือก่อนกด',
                body: custBanner([j]) + '<div class="fcb-chk"><div class="fcb-chkq">' + unit + 'ที่หยิบมาตัด ต้องเป็น' + unit + 'นี้</div>'
                    + '<div class="fcb-chkbig">' + esc(pk.s.size || pk.s.product_code) + '</div>'
                    + '<div class="fcb-chksub">' + esc(pk.s.product_name || pk.s.product_code) + ' × ' + num(pk.take) + ' ' + unit
                    + (pk.s.storage_location ? ' · 📍 ' + esc(pk.s.storage_location) : '') + '</div>'
                    + '<button type="button" class="fcb-btn alt" data-fcm="alt">🔄 หยิบ' + unit + 'อื่นมา → เลือก' + unit + 'ที่หยิบจริง</button></div>'
                    + 'ตัดได้ <b>' + num(pk.cut) + ' ชิ้น</b> ส่งฝ่ายผลิตแล้ว · ระบบจะหัก' + unit + 'นี้ ' + num(pk.take) + ' ' + unit + ' · ใบงาน ' + esc(j.production_number || '-') + (j.order_number ? ' (ออเดอร์ #' + esc(j.order_number) + ')' : ''),
                ask: rcAsk(pk.rc, j),
                okText: '✅ ใช่' + unit + 'นี้ ตัดเสร็จ',
                onAlt: () => openDone(j, false),
                onOk: async (name, _n, keep) => {
                    const data = await doneFresh(j, Object.assign({ p_fresh: pk.cut, p_source: pk.s.product_code, p_source_qty: pk.take }, keep ? { p_keep: keep } : {}), name);
                    srcCache = {}; rcAt = 0;
                    return (data && data.resolved ? '✅ บันทึกแล้ว — ปิดรายการในหน้า 🔎 ให้เอง' : '✅ บันทึกแล้ว') + rcDone(keep)
                        + ' · ถ้าหยิบผิด ให้ฝ่ายสต๊อกกด 🔁 แก้ได้ถึง ' + fixUntilTxt();
                }
            });
        }
        openDone(j, act === 'shelf');
    });

    const CSS = `
.fcb { margin: 0 0 16px; padding: 12px; border-radius: 14px; border: 2px solid #f59e0b; background: rgba(245,158,11,.08); }
.fcb[hidden] { display: none; }
.fcb-head { font-weight: 800; font-size: 1.1rem; margin-bottom: 10px; }
.fcb-n { display: inline-block; min-width: 24px; padding: 0 8px; border-radius: 99px; background: #f59e0b; color: #fff; font-size: .85rem; text-align: center; }
.fcb-n.late { background: #dc2626; }
.fcb-legend { font-weight: 500; font-size: .8rem; opacity: .8; margin-top: 3px; }
.fcb-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 430px), 1fr)); gap: 12px; align-items: start; }
.fcb-card { border-radius: 12px; padding: 10px 12px; border: 2px solid; border-left-width: 9px; background: var(--card-bg, #fff); display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.fk-gls  { --kc: #2563eb; --kb: rgba(37,99,235,.08);   --kt: #1d4ed8; --kf: #fff; }
.fk-post { --kc: #eab308; --kb: rgba(234,179,8,.16);   --kt: #a16207; --kf: #422006; }
.fk-net  { --kc: #64748b; --kb: rgba(100,116,139,.17); --kt: #475569; --kf: #fff; }
.fk-frm  { --kc: #16a34a; --kb: rgba(22,163,74,.11);   --kt: #15803d; --kf: #fff; }
.fk-oth  { --kc: #cbd5e1; --kt: #475569; --kf: #334155; }
html.dark-theme .fk-gls { --kt: #93c5fd; } html.dark-theme .fk-post { --kt: #fde047; } html.dark-theme .fk-net { --kt: #cbd5e1; } html.dark-theme .fk-frm { --kt: #86efac; } html.dark-theme .fk-oth { --kt: #cbd5e1; }
.fcb-card[class*="fk-"] { border-color: var(--kc); background: var(--kb, var(--card-bg, #fff)); }
.fcb-card .fcb-tag { color: var(--kt, inherit); }
.fcb-tl { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-width: 0; }
.fcb-kind { display: inline-block; padding: 1px 10px; border-radius: 99px; background: var(--kc); color: var(--kf); font-weight: 800; font-size: .95rem; line-height: 1.5; white-space: nowrap; }
.fcb-kind.fk-oth { background: #e2e8f0; }
.fcb-legk { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; opacity: 1; }
.fcb-legk .fcb-kind { font-size: .78rem; font-weight: 700; }
@media print { .fcb-kind { border: 2px solid var(--kc); } }
.fcb-offnos { display: grid; gap: 6px; margin: 10px 0; font-size: 1.25rem; }
.fcb-offnos b { display: inline-block; min-width: 92px; padding: 2px 10px; border: 2px dashed #0d9488; border-radius: 8px; color: #0f766e; }
.fcb-card.wait { opacity: .9; }
.fcb-card.late { border-color: #dc2626; border-left-color: var(--kc, #dc2626); box-shadow: 0 0 0 2px rgba(220,38,38,.25); }
.fcb-top { display: flex; justify-content: space-between; gap: 6px; font-size: .84rem; font-weight: 700; }
.fcb-card.late .fcb-age { color: #dc2626; }
.fcb-job { display: flex; flex-wrap: wrap; gap: 6px; }
.fcb-chip { display: inline-flex; flex-wrap: nowrap; align-items: center; gap: 10px; background: #0f172a; color: #fff; border-radius: 8px; padding: 5px 11px; font-size: .95rem; line-height: 1.35; max-width: 100%; box-sizing: border-box; }
.fcb-chip b { font-size: 1.15rem; }
.fcb-chip-t { display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: 2px 12px; min-width: 0; }
.fcb-ppic { flex: 0 0 60px; width: 60px; height: 60px; box-sizing: border-box; padding: 3px; border-radius: 8px; background: #fff; display: flex; align-items: center; justify-content: center; }
.fcb-ppic:empty { background: rgba(255,255,255,.14); }
.fcb-ppic img { display: block; width: 100%; height: 100%; object-fit: contain; border-radius: 5px; cursor: zoom-in; }
@media (max-width: 640px) { .fcb-ppic { flex-basis: 52px; width: 52px; height: 52px; } }
@media print { .fcb-ppic { border: 1px solid #000; } }
.fcb-ord { color: #fde68a; flex-basis: 100%; }
.fcb-ord b { letter-spacing: .03em; overflow-wrap: anywhere; }
.fcb-sku, .fcb-part { flex-basis: 100%; font-size: .88rem; overflow-wrap: anywhere; }
.fcb-sku { color: #a5f3fc; }
.fcb-part { color: #bbf7d0; }
.fcb-sku b, .fcb-part b { font-size: 1rem; letter-spacing: .02em; }
@media print { .fcb-chip { background: #fff; color: #000; border: 2px solid #000; } .fcb-ord, .fcb-sku, .fcb-part { color: #000; } }
.fcb-cust { background: #6d28d9; color: #fff; border-radius: 10px; padding: 8px 11px; font-size: .95rem; line-height: 1.5; margin: 0 0 2px; }
.fcb-cust b { font-size: 1.12rem; }
.fcb-cust div b { font-size: 1.3rem; background: #fde047; color: #1e1b4b; border-radius: 6px; padding: 0 8px; }
.fcb-cust small { opacity: .95; }
.fcb-cust.same { background: rgba(109,40,217,.12); color: inherit; }
.fcb-box .fcb-cust { margin-bottom: 10px; }
.fcb-cutto { color: #6d28d9; white-space: nowrap; }
.fk-cus { --kc: #7c3aed; --kb: rgba(124,58,237,.08); --kt: #6d28d9; --kf: #fff; }
html.dark-theme .fk-cus { --kt: #c4b5fd; }
.fcb-culist { display: flex; flex-direction: column; gap: 7px; }
.fcb-cu { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 5px 10px; align-items: center; border: 1px solid rgba(124,58,237,.35); border-radius: 10px; padding: 7px 9px; background: #fff; color: #0f172a; }
.fcb-cu > * { grid-column: 1 / -1; min-width: 0; }
.fcb-cu > .fcb-cut1 { grid-column: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.fcb-cu > .fcb-act { grid-column: 2; grid-row: 1; padding: 0; }
.fcb-cucol { font-weight: 700; font-size: .9rem; }
.fcb-cut2 { font-size: 1.05rem; line-height: 1.5; }
.fcb-cut2 b { font-size: 1.12rem; }
.fcb-cut2 .to { font-size: 1.35rem; background: #fde047; color: #1e1b4b; border-radius: 6px; padding: 0 8px; }
.fcb-cut2 .ask { background: #fee2e2; color: #991b1b; border-radius: 6px; padding: 0 8px; }
.fcb-cut2 .q { font-weight: 800; white-space: nowrap; }
.fcb-cubar { display: flex; height: 24px; border: 1px solid #64748b; border-radius: 4px; overflow: hidden; font-size: .78rem; font-weight: 700; line-height: 22px; text-align: center; background: #fff; }
.fcb-cubar .u { background: #fdba74; color: #7c2d12; min-width: 0; }
.fcb-cubar .x { border-left: 3px solid #dc2626; color: #64748b; min-width: 74px; white-space: nowrap; background: repeating-linear-gradient(135deg, #f1f5f9 0 5px, #e2e8f0 5px 10px); }
.fcb-cugls { max-width: 260px; }
.fcb-cuoth .fcb-btn { background: #fff; color: #5b21b6; border: 1px solid #c4b5fd; }
.fcb-cu.done { display: flex; flex-wrap: wrap; gap: 6px; opacity: .65; padding: 4px 9px; font-size: .88rem; }
@media print { .fcb-cut2 .to { background: #fff; color: #000; border: 2px solid #000; } .fcb-cu { border: 1px solid #000; break-inside: avoid; } }
html.dark-theme .fcb-card .fcb-cutto { color: #c4b5fd; }
.fcb-pcut { color: #fde047; font-weight: 800; white-space: nowrap; }
@media print { .fcb-cust { background: #fff; color: #000; border: 3px solid #000; } .fcb-cust div b { background: #fff; color: #000; } .fcb-cutto, .fcb-pcut { color: #000; } }
.fcb-who { align-self: flex-start; font-size: .8rem; color: #1d4ed8; background: rgba(37,99,235,.1); border-radius: 6px; padding: 2px 8px; }
.fcb-take { background: rgba(148,163,184,.16); border-radius: 10px; padding: 7px 10px; font-size: 1.05rem; line-height: 1.5; word-break: break-word; }
.fcb-take b { font-size: 1.12rem; }
.fcb-loc { display: inline-block; background: #0f172a; color: #fff; border-radius: 6px; padding: 0 8px; font-size: .95rem; white-space: nowrap; }
.fcb-into { font-size: 1.02rem; line-height: 1.5; }
.fcb-into b { color: #c2410c; font-size: 1.1rem; }
.fcb-pic { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px; }
.fcb-pic svg { display: block; width: 100%; height: auto; }
.fcb-pich { font-size: .8rem; font-weight: 700; color: #334155; margin-bottom: 4px; }
.fcb-rc, .fcb-rcq { background: #f0fdfa; border: 2px solid #0d9488; border-radius: 10px; padding: 8px 11px; color: #134e4a; line-height: 1.55; }
.fcb-rc b { font-size: 1.12rem; } .fcb-rc small, .fcb-rcq small { display: block; color: #0f766e; font-weight: 500; }
.fcb-rct { font-weight: 800; }
.fcb-rcno { font-size: .84rem; color: #475569; background: rgba(148,163,184,.16); border-radius: 8px; padding: 5px 9px; } html.dark-theme .fcb-rcno { color: #cbd5e1; }
.fcb-rcq { margin: 8px 0; } .fcb-box .fcb-rcq label.fcb-opt { margin: 7px 0 0; background: #fff; }
.fcb-box .fcb-rcq input[type=number] { display: inline-block; width: 74px; height: auto; margin: 0 4px; padding: 5px 8px; text-align: center; font-weight: 800; }
.fcb-legend2 { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: .74rem; opacity: .85; }
.fcb-legend2 i { display: inline-block; width: 11px; height: 11px; border-radius: 3px; margin-right: 4px; vertical-align: -1px; }
.fcb-warn { background: #fef3c7; border: 1px solid #f59e0b; border-radius: 8px; padding: 5px 9px; font-size: .86rem; color: #92400e; font-weight: 600; }
.fcb-flag { background: rgba(220,38,38,.08); border: 1px solid #f87171; border-radius: 8px; padding: 6px 9px; font-size: .86rem; color: #991b1b; font-weight: 600; }
.fcb-flag div { font-weight: 500; font-size: .8rem; }
.fcb-what { font-size: 1.02rem; font-weight: 700; margin: 2px 0; word-break: break-word; }
.fcb-meta, .fcb-state, .fcb-ro { font-size: .78rem; opacity: .85; word-break: break-word; }
.fcb-state { opacity: 1; font-weight: 600; }
.fcb-steps { margin: 4px 0 4px 18px; padding: 0; font-size: .86rem; }
.fcb-steps li { margin: 3px 0; }
.fcb-act, .fcb-mact { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.fcb-act { padding-top: 4px; }
.fcb-btn { border: 1px solid #94a3b8; background: #fff; color: #0f172a; border-radius: 9px; padding: 7px 12px; font: inherit; font-size: .85rem; font-weight: 600; cursor: pointer; text-decoration: none; }
.fcb-btn.ok { background: #16a34a; border-color: #16a34a; color: #fff; }
.fcb-btn.big { font-size: 1.08rem; padding: 10px 18px; font-weight: 800; }
.fcb-btn.sm { font-size: .78rem; padding: 5px 9px; }
.fcb-btn.ghost { background: transparent; color: inherit; }
.fcb-btn:disabled { opacity: .5; cursor: wait; }
.fcb-more { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.fcb-modal { position: fixed; inset: 0; background: rgba(15,23,42,.55); display: flex; align-items: center; justify-content: center; z-index: 10050; padding: 12px; }   /* เหนือปุ่มลอย ☰ หน้าที่เข้าถึง (10000) */
.fcb-box { background: #fff; color: #0f172a; border-radius: 14px; padding: 16px; width: min(440px, 100%); max-height: 92vh; overflow: auto; }
.fcb-box h3 { margin: 0 0 6px; } .fcb-info { font-size: .9rem; margin-bottom: 10px; color: #334155; line-height: 1.55; }
.fcb-info small { color: #64748b; }
.fcb-box label { display: block; font-size: .85rem; font-weight: 600; margin: 8px 0; }
.fcb-box label small { font-weight: 400; color: #64748b; }
.fcb-box select { display: block; width: 100%; box-sizing: border-box; margin-top: 4px; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font: inherit; font-size: 16px; background: #fff; color: #0f172a; }
.fcb-box input { display: block; width: 100%; box-sizing: border-box; margin-top: 4px; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font: inherit; font-size: 16px; }
.fcb-err { color: #dc2626; font-size: .85rem; font-weight: 600; margin: 6px 0; }
.fcb-err[hidden] { display: none; }
.fcb-mact { justify-content: flex-end; margin-top: 10px; }
.fcb-chk { border: 3px solid #ca8a04; background: #fef9c3; border-radius: 12px; padding: 10px 12px; margin: 2px 0 10px; text-align: center; }
.fcb-chkq { font-size: .9rem; font-weight: 700; color: #854d0e; }
.fcb-chkbig { font-size: 2rem; font-weight: 900; color: #0f172a; line-height: 1.2; margin: 4px 0; word-break: break-word; }
.fcb-chksub { font-size: .85rem; color: #334155; margin-bottom: 8px; }
.fcb-btn.alt { background: #fff; border: 2px solid #ca8a04; color: #854d0e; font-weight: 800; }
.fcb-fix { margin-top: 12px; border-top: 2px dashed #ca8a04; padding-top: 8px; }
.fcb-fix > summary { cursor: pointer; font-weight: 800; font-size: .95rem; line-height: 1.8; }
.fcb-fixnote { font-size: .8rem; opacity: .85; margin: 6px 0; }
.fcb-fixrow { border: 1px solid #cbd5e1; border-radius: 10px; padding: 8px 10px; margin: 6px 0; background: rgba(148,163,184,.12); font-size: .86rem; line-height: 1.5; display: flex; flex-direction: column; gap: 2px; word-break: break-word; }
.fcb-fixsrc { font-size: 1rem; }
.fcb-fixh { font-size: .8rem; color: #16a34a; font-weight: 600; }
.fcb-until { display: inline-block; background: #fef3c7; border: 1px solid #f59e0b; color: #92400e; border-radius: 99px; padding: 1px 10px; font-weight: 700; font-size: .8rem; }
.fcb-fixsum { background: #f1f5f9; border-radius: 8px; padding: 6px 9px; }
.fcb-fixsum:empty { display: none; }
.fcb-from { display: flex; flex-direction: column; gap: 6px; margin: 4px 0 8px; }
.fcb-box label.fcb-opt { display: flex; gap: 10px; align-items: flex-start; margin: 0; padding: 9px 10px; border: 2px solid #cbd5e1; border-radius: 10px; cursor: pointer; }
.fcb-box label.fcb-opt:has(input:checked) { border-color: #7c3aed; background: rgba(124,58,237,.08); }
.fcb-box .fcb-opt input { width: 22px; height: 22px; margin: 2px 0 0; flex: none; display: inline-block; }
.fcb-opt span { display: flex; flex-direction: column; font-size: .95rem; }
.fcb-opt small { font-weight: 400; color: #64748b; font-size: .8rem; }
#fcbSrcWrap[hidden] { display: none; }
.fcb-rtitle { font-size: .85rem; font-weight: 600; margin: 8px 0 2px; }
.fcb-rtitle small { font-weight: 400; color: #64748b; }
.fcb-rows { display: flex; flex-direction: column; gap: 8px; margin: 6px 0; }
.fcb-row { border: 2px solid #cbd5e1; border-radius: 10px; padding: 8px 10px; background: #f8fafc; }
.fcb-rhead { display: flex; justify-content: space-between; align-items: center; gap: 6px; font-size: .85rem; }
.fcb-rno { color: #7c3aed; }
.fcb-rdel { white-space: nowrap; flex: none; }
.fcb-rnums { display: flex; gap: 8px; }
.fcb-box .fcb-rnums label { flex: 1; margin: 6px 0 0; }
.fcb-rnote { font-size: .8rem; color: #64748b; }
.fcb-rnone { display: block; color: #dc2626; }
.fcb-rsum { font-size: .85rem; border-radius: 8px; padding: 6px 9px; margin: 4px 0; line-height: 1.5; }
.fcb-rsum:empty { display: none; }
.fcb-rsum.short { background: #fef3c7; color: #92400e; }
.fcb-rsum.ok { background: #dcfce7; color: #166534; }
.fcb-rsum.bad { background: #fee2e2; color: #991b1b; }
.fcb-addrow { width: 100%; justify-content: center; margin: 2px 0 4px; border-style: dashed; }
.fcb-addrow[hidden], .fcb-rdel[hidden], #fcbFreshWrap[hidden] { display: none; }
.fcb-pwait { background: #dc2626; color: #fff; font-weight: 700; border-radius: 10px; padding: 8px 11px; margin: 4px 0 8px; line-height: 1.45; animation: fcbPw 1s ease-in-out 4; }
.fcb-pwait small { display: block; font-weight: 400; opacity: .95; }
.fcb-card:has(.fcb-pwait) { border: 3px solid #dc2626 !important; box-shadow: 0 0 0 4px rgba(220, 38, 38, .22); }
.fcb-n.pw { background: #dc2626; color: #fff; }
@keyframes fcbPw { 50% { background: #f87171; } }`;
    const css = document.createElement('style');
    css.textContent = CSS;
    document.head.appendChild(css);

    window.FreshCutBoard = { load, render, ui: { kindOf, kindPill, picHtml, picLoad }, get jobs() { return jobs; }, get custs() { return custs; }, get sheets() { return sheets; }, get groups() { return groups; }, get fixes() { return fixes; } };
    document.addEventListener('toggle', ev => { if (ev.target?.classList?.contains('fcb-fix')) fixOpen = ev.target.open; }, true);
    window.addEventListener('auth-ready', load);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
    setInterval(() => { if (!document.hidden && !document.getElementById('fcbModal')) load(); }, 60000);
    setInterval(() => { if (!document.hidden) loadWaiting(false); }, 20000);   // 🚨 ฝ่ายผลิตรออยู่ — เช็คถี่กว่าการ์ด
    // เบราว์เซอร์ให้เล่นเสียงได้หลังแตะจอครั้งแรก → ปลดล็อกเสียงไว้ก่อน
    document.addEventListener('pointerdown', () => {
        try { const AC = window.AudioContext || window.webkitAudioContext; if (AC) { actx = actx || new AC(); actx.resume(); } } catch (_) { }
    }, { once: true });
    if (window.auth?.supabase) setTimeout(load, 0);
})();
