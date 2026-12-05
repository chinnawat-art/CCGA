// ✂️ งานตัดสดจากฝ่ายผลิต — การ์ดสีบนหน้าจัดเตรียมวัสดุ (เจ้าของเคาะ 05/12/2569)
// ฝ่ายผลิตกดเริ่มผลิต เลือก ✂️ ตัดสด + ตัดจากแผ่นใหญ่ / เส้นเต็ม / ชิ้นที่ใหญ่กว่า → งานมาที่นี่ แผนกจัดของเป็นคนตัด
//   🟦 กระจก·แผ่นใหญ่  = เข้าคิวหน้า 📐 ตัดแผ่นใหญ่ (กดจัดผัง → พิมพ์แพทเทิร์น → ตัด → ตัดเสร็จ ที่หน้า 📐)
//   🟧 อลู·เส้นเต็ม     = ใบตัดเส้นเต็ม (ยังไม่หักยอดเส้นเต็ม จนกว่าเส้นเต็มจะมาอยู่ที่ CGA)
//   🟨 ชิ้นที่ใหญ่กว่า   = หยิบชิ้นใหญ่/ยาวกว่าในสต็อกมาตัดลง → ตัดเสร็จเลือกรหัสชิ้นที่ใช้ ระบบหักชิ้นนั้น
//   🟥 ค้างเกิน LATE_H ชม. = การ์ดเปลี่ยนเป็นแดง
// ใช้ฐาน: rpc_fresh_cut_list · rpc_fresh_cut_done (production-skip-step4.sql) — ยังไม่รัน SQL = ไม่โชว์อะไร ไม่กระทบหน้าเดิม
(function () {
    const LATE_H = 4;
    let jobs = [], busy = false, again = false, srcCache = {};
    const SRC_TTL = 5 * 60e3;   // รายการชิ้นในสต็อกสำหรับ 🟨 จำไว้ 5 นาที (เปิดหน้าต่างตัดเสร็จ = โหลดใหม่เสมอ)

    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const num = n => (Number(n) || 0).toLocaleString('th-TH');
    const db = () => window.auth?.supabase || null;
    const canDo = () => Boolean(window.auth?.hasPermission?.('action_dispatch_material'));
    const toast = (m, t) => (typeof window.showToast === 'function' ? window.showToast(m, t) : alert(m));
    const hoursAgo = t => Math.max(0, (Date.now() - new Date(t).getTime()) / 36e5);
    const ageText = h => h < 1 ? Math.round(h * 60) + ' นาที' : (h < 24 ? Math.floor(h) + ' ชม.' : Math.floor(h / 24) + ' วัน');

    function typeOf(j) {
        if (j.cut_from === 'bigger') return { cls: 'yel', tag: '🟨 ตัดจากชิ้นที่ใหญ่กว่า' };
        return j.is_glass ? { cls: 'blu', tag: '🟦 แพทเทิร์นกระจก · แผ่นใหญ่' } : { cls: 'org', tag: '🟧 ใบตัดเส้นเต็ม' };
    }

    const leftOf = j => Number(j.left_qty == null ? j.need : j.left_qty) || 0;

    // ── 🟨 ชิ้นที่ใหญ่กว่า: เรียงแผ่น/เส้นที่ใกล้สุดขึ้นก่อน (เจ้าของสั่ง 05/12/2569 "ให้ขึ้นแผ่นใกล้สุดก่อน") ──
    // กติกาเดียวกับฐานข้อมูล (rpc_fresh_cut_done): กระจกสีเดียวกัน ใหญ่กว่าหรือเท่าทั้ง 2 ด้าน (หมุนได้)
    //   บานเลื่อน SLD/SLWD ข้ามกันได้ · บานกระทุ้ง/บานเปิด GLS แยก (เจ้าของ 13/11) · ไม่เอาแผ่นใหญ่ BIG (แผ่นใหญ่ตัดผ่านหน้า 📐)
    //   อลู SLD/SLWD/ALU-UNION = รุ่น/สีเดียวกัน ยาวกว่า · รหัสที่อ่านขนาดไม่ได้ = ให้พิมพ์เลือกเองแบบเดิม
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
    const KERF = 0.5;   // อลู: เผื่อคมใบเลื่อย 5 มม. ต่อรอยตัด (ใบตัดโรงงาน 5 มม.) · กระจกกรีดหัก ไม่ต้องเผื่อ
    function nearest(j, list) {
        const others = list.filter(s => s.product_code !== j.item_code);
        if (j.is_glass) {
            const t = glassOf(j.item_code);
            if (!t || !t.color) return null;
            return others.map(s => {
                const g = glassOf(s.product_code);
                if (!g || g.group === 'BIG' || g.color !== t.color || (t.group && g.group !== t.group)) return null;
                const per = Math.max(
                    g.a >= t.a && g.b >= t.b ? Math.floor(g.a / t.a + 1e-9) * Math.floor(g.b / t.b + 1e-9) : 0,
                    g.a >= t.b && g.b >= t.a ? Math.floor(g.a / t.b + 1e-9) * Math.floor(g.b / t.a + 1e-9) : 0);
                if (!per) return null;
                return Object.assign({}, s, { per, area: g.a * g.b, side: Math.max(g.a, g.b),
                    size: mmTxt(g.a) + '×' + mmTxt(g.b) + ' มม.', waste: Math.round((1 - Math.min(per, Math.max(1, leftOf(j))) * t.a * t.b / (g.a * g.b)) * 100) });
            }).filter(Boolean).sort((p, q) => p.area - q.area || p.side - q.side || String(p.product_code).localeCompare(q.product_code));
        }
        const re = /^(.+)-([0-9]+(?:\.[0-9]+)?)$/, t = String(j.item_code || '').match(re);
        if (!t || !/^(SLD|SLWD|ALU-UNION)-/.test(j.item_code)) return null;
        const tl = Number(t[2]);
        return others.map(s => {
            const m = String(s.product_code).match(re);
            if (!m || m[1] !== t[1] || !(Number(m[2]) > tl)) return null;
            const L = Number(m[2]), per = Math.max(1, Math.floor((L + KERF) / (tl + KERF) + 1e-9));
            return Object.assign({}, s, { per, area: L, side: L,
                size: 'ยาว ' + L + ' ซม.', waste: Math.round((1 - Math.min(per, Math.max(1, leftOf(j))) * tl / L) * 100) });
        }).filter(Boolean).sort((p, q) => p.area - q.area || String(p.product_code).localeCompare(q.product_code));
    }
    function nearText(s) {
        return '<b>' + esc(s.size) + '</b> (มี ' + num(s.quantity) + (s.storage_location ? ' · 📍 ' + esc(s.storage_location) : '')
            + (s.per > 1 ? ' · ตัดได้ ' + s.per + ' ชิ้น' : '') + ')';
    }
    function nearHtml(j) {
        const n = j._near;
        if (!Array.isArray(n)) return '';
        if (!n.length) return '<div class="fcb-near none">⚠️ ในระบบไม่มี' + (j.is_glass ? 'แผ่นสีเดียวกันที่ใหญ่กว่า' : 'เส้นรุ่น/สีเดียวกันที่ยาวกว่า')
            + ' (ยอดมากกว่า 0) — ถ้าในชั้นมีจริง ให้นับในหน้า 📋 ตรวจนับสต็อกก่อน</div>';
        return '<div class="fcb-near">⭐ ใกล้สุดในสต็อก: ' + nearText(n[0]) + '</div>'
            + (n.length > 1 ? '<div class="fcb-near next">ถัดไป: ' + n.slice(1, 3).map(s => esc(s.size) + ' (มี ' + num(s.quantity) + ')').join(' · ') + '</div>' : '');
    }
    function steps(j) {
        if (j.cut_from === 'bigger') return [
            'หา' + (j.is_glass ? 'แผ่นกระจกที่ใหญ่กว่า (สีเดียวกัน)' : 'เส้นท่อนที่ยาวกว่า (รุ่น/สีเดียวกัน)') + 'ในชั้น — หยิบอันที่ใกล้สุดก่อน' + nearHtml(j),
            'ตัดลงเป็น <b>' + esc(j.item_name || j.item_code) + '</b> ให้ครบ ' + num(leftOf(j)) + ' ชิ้น ส่งให้ฝ่ายผลิต',
            'กด <b>✅ ตัดเสร็จ</b> แล้วเลือกรหัสชิ้นที่หยิบมาตัด (ระบบหักชิ้นนั้นให้)'];
        if (j.is_glass) return [
            'เปิดหน้า <b>📐 ตัดแผ่นใหญ่</b> — ชิ้นนี้อยู่ในคิวแล้ว กด <b>จัดผัง</b> (รวมกับชิ้นอื่นได้)',
            'พิมพ์แพทเทิร์น แล้วตัดตามผัง ส่งชิ้นให้ฝ่ายผลิต',
            'กด <b>ตัดเสร็จ</b> ที่หน้า 📐 — ระบบหักแผ่นใหญ่ และปิดการ์ดนี้ให้เอง'];
        return [
            'หยิบเส้นเต็ม' + (j.bar_profile ? ' <b>' + esc(j.bar_profile) + '</b>' + (j.bar_name ? ' (' + esc(j.bar_name) + ')' : '') : ' รุ่น/สีเดียวกับชิ้นนี้'),
            'ตัดยาว <b>' + (j.cut_len_cm ? esc(Number(j.cut_len_cm)) + ' ซม.' : 'ตามชิ้น ' + esc(j.item_code)) + '</b> × ' + num(leftOf(j)) + ' ท่อน ส่งให้ฝ่ายผลิต',
            'กด <b>✅ ตัดเสร็จ</b> (ตอนนี้ยังไม่หักยอดเส้นเต็ม — เส้นเต็มยังนับที่โรงงาน)'];
    }

    function card(j) {
        const t = typeOf(j), h = hoursAgo(j.created_at), late = h >= LATE_H;
        const planned = j.is_glass && j.cut_from === 'raw' && j.bs_job_no;
        const left = leftOf(j), doneN = (Number(j.cut_fresh_qty) || 0) + (Number(j.cut_shelf_qty) || 0);
        const acts = [];
        if (j.is_glass && j.cut_from === 'raw') {
            acts.push('<a class="fcb-btn" href="big_sheet.html" target="_blank" rel="noopener">📐 เปิดหน้าตัดแผ่นใหญ่</a>');
            if (canDo() && left > 0) acts.push('<button type="button" class="fcb-btn ghost" data-fc="shelf" data-id="' + esc(j.id) + '">🧺 ใช้ชิ้นในชั้น / ไม่ต้องตัดแล้ว</button>');
        } else if (canDo()) {
            acts.push('<button type="button" class="fcb-btn ok" data-fc="done" data-id="' + esc(j.id) + '">✅ ตัดเสร็จ</button>');
            acts.push('<button type="button" class="fcb-btn ghost" data-fc="print" data-id="' + esc(j.id) + '">🖨 พิมพ์ใบตัด</button>');
        }
        return '<div class="fcb-card ' + t.cls + (late ? ' late' : '') + '">'
            + '<div class="fcb-top"><span class="fcb-tag">' + t.tag + '</span>'
            + '<span class="fcb-age">' + (late ? '🟥 ค้าง ' : '⏱ ') + ageText(h) + '</span></div>'
            + '<div class="fcb-what">' + esc(j.item_name || j.item_code) + ' <b>× ' + num(planned && !left ? j.need - doneN : left) + '</b>'
            + (doneN ? ' <small>(ทำแล้ว ' + num(doneN) + ' จาก ' + num(j.need) + ')</small>' : '') + '</div>'
            + '<div class="fcb-meta">ใบงาน <b>' + esc(j.production_number || '-') + '</b> · #' + esc(j.order_number || '-')
            + ' · รหัส ' + esc(j.item_code) + (j.location ? ' · 📍 ' + esc(j.location) : '')
            + ' · ในระบบมี ' + (j.stock_now == null ? '-' : num(j.stock_now)) + '</div>'
            + (planned ? '<div class="fcb-state">📄 อยู่ในใบตัด <b>' + esc(j.bs_job_no) + '</b> แล้ว ' + num(j.planned_qty) + ' ชิ้น — รอตัด'
                + (left ? ' · ยังไม่จัดผังอีก ' + num(left) : '') + '</div>' : '')
            + (j.note ? '<div class="fcb-state">📝 ' + esc(j.note) + '</div>' : '')
            + '<ol class="fcb-steps">' + steps(j).map((s, i) => '<li' + (planned && !left && i === 0 ? ' class="done"' : '') + '>' + s + '</li>').join('') + '</ol>'
            + (acts.length ? '<div class="fcb-act">' + acts.join('') + '</div>' : '<div class="fcb-ro">ดูอย่างเดียว (ไม่มีสิทธิ์จ่ายวัสดุ)</div>')
            + '</div>';
    }

    function render() {
        const box = document.getElementById('freshCutBoard');
        if (!box) return;
        box.hidden = jobs.length === 0;
        if (!jobs.length) { box.innerHTML = ''; return; }
        const late = jobs.filter(j => hoursAgo(j.created_at) >= LATE_H).length;
        box.innerHTML = '<div class="fcb-head">✂️ งานตัดสดจากฝ่ายผลิต <span class="fcb-n">' + jobs.length + '</span>'
            + (late ? ' <span class="fcb-n late">🟥 ค้างเกิน ' + LATE_H + ' ชม. ' + late + '</span>' : '')
            + '<div class="fcb-legend">ฝ่ายผลิตรอชิ้นอยู่ — แผนกจัดของเป็นคนตัด · 🟦 กระจกแผ่นใหญ่ · 🟧 อลูเส้นเต็ม · 🟨 ชิ้นที่ใหญ่กว่า · 🟥 ค้างนาน</div></div>'
            + '<div class="fcb-grid">' + jobs.map(card).join('') + '</div>';
    }

    async function load() {
        const c = db();
        if (!c) return;
        if (busy) { again = true; return; }
        busy = true;
        try {
            const { data, error } = await c.rpc('rpc_fresh_cut_list');
            if (error) throw error;
            jobs = (data || []).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
            for (const j of jobs.filter(x => x.cut_from === 'bigger' && leftOf(x) > 0)) {
                try { j._near = nearest(j, await sourceOptions(j)); } catch (e) { j._near = null; }
            }
        } catch (e) {
            jobs = [];   // ยังไม่รัน SQL / ไม่มีสิทธิ์ = ไม่โชว์
            if (!/rpc_fresh_cut_list|function|schema cache/i.test(String(e?.message || ''))) console.warn('fresh cut board:', e);
        } finally {
            busy = false;
            render();
            if (again) { again = false; load(); }
        }
    }

    // ── ✅ ตัดเสร็จ / 🧺 ใช้ชิ้นในชั้น ──
    async function sourceOptions(j, force) {
        const key = j.category || '-', c = srcCache[key];
        if (c && !force && Date.now() - c.t < SRC_TTL) return c.list;
        const out = [];
        for (let from = 0; from < 5000; from += 1000) {   // อ่านทีละ 1,000 แถว (ฐานส่งให้ครั้งละไม่เกิน 1,000)
            let q = db().from('stock_items').select('product_code, product_name, quantity, storage_location').gt('quantity', 0);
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

    async function openDone(j, shelfOnly) {
        closeModal();
        const bigger = j.cut_from === 'bigger' && !shelfOnly;
        const wrap = document.createElement('div');
        wrap.id = 'fcbModal';
        wrap.className = 'fcb-modal';
        wrap.innerHTML = '<div class="fcb-box" role="dialog" aria-modal="true">'
            + '<h3>' + (shelfOnly ? '🧺 ใช้ชิ้นในชั้น / ไม่ต้องตัดแล้ว' : '✅ ตัดเสร็จ') + '</h3>'
            + '<div class="fcb-info">' + esc(j.item_name || j.item_code) + ' · ยังต้องทำ ' + num(leftOf(j)) + ' ชิ้น · ใบงาน ' + esc(j.production_number || '-') + '</div>'
            + (shelfOnly ? '' : '<label>ตัดใหม่ (ชิ้น)<input type="number" id="fcbFresh" min="0" max="' + leftOf(j) + '" value="' + leftOf(j) + '" inputmode="numeric"></label>')
            + '<label>หยิบชิ้นสำเร็จจากชั้น (ชิ้น) <small>— ระบบหักชิ้นนี้ให้ · ในระบบมี ' + (j.stock_now == null ? '-' : num(j.stock_now)) + '</small><input type="number" id="fcbShelf" min="0" max="' + leftOf(j) + '" value="' + (shelfOnly ? leftOf(j) : 0) + '" inputmode="numeric"></label>'
            + (bigger ? '<label>' + (j.is_glass ? 'แผ่น' : 'ชิ้น') + 'ที่หยิบมาตัด <small>— ระบบหักชิ้นนี้ · ใกล้สุดอยู่บนสุด</small><span id="fcbSrcBox"><input type="text" id="fcbSrc" disabled placeholder="กำลังโหลดรายการ..."></span></label>'
                + '<label>ใช้ชิ้นนั้นกี่ชิ้น<input type="number" id="fcbSrcQty" min="1" value="1" inputmode="numeric"></label>' : '')
            + '<label>ชื่อคนตัด/คนจ่าย <span style="color:#dc2626">*</span><input type="text" id="fcbName" maxlength="60" autocomplete="off"></label>'
            + '<label>หมายเหตุ <small>(ใส่ 0 ชิ้นทั้งหมด = ไม่ต้องตัดแล้ว ต้องบอกเหตุผล)</small><input type="text" id="fcbNote" maxlength="200" autocomplete="off"></label>'
            + '<div class="fcb-err" id="fcbErr" hidden></div>'
            + '<div class="fcb-mact"><button type="button" class="fcb-btn ghost" data-fcm="close">ยกเลิก</button>'
            + '<button type="button" class="fcb-btn ok" data-fcm="save">บันทึก</button></div></div>';
        document.body.appendChild(wrap);
        const nameEl = wrap.querySelector('#fcbName');
        nameEl.value = localStorage.getItem('fcbName') || '';
        if (bigger) sourceOptions(j, true).then(list => {
            const box = wrap.querySelector('#fcbSrcBox');
            if (!box) return;
            const near = nearest(j, list);
            j._near = near;
            if (Array.isArray(near)) {
                // อ่านขนาดได้ = เลือกจากรายการที่ใช้ได้เท่านั้น เรียงใกล้สุดก่อน (เล็กกว่า/คนละสี ไม่อยู่ในรายการ)
                box.innerHTML = '<select id="fcbSrc"><option value="">' + (near.length ? '— เลือก' + (j.is_glass ? 'แผ่น' : 'เส้น') + 'ที่หยิบมาจริง —' : '— ไม่มีที่ใช้ได้ในระบบ —') + '</option>'
                    + near.map((s, i) => '<option value="' + esc(s.product_code) + '">' + (i === 0 ? '⭐ ใกล้สุด · ' : '') + esc(s.size) + ' · มี ' + num(s.quantity)
                        + (s.storage_location ? ' · 📍' + esc(s.storage_location) : '') + (s.per > 1 ? ' · ได้ ' + s.per + ' ชิ้น' : '') + ' · เศษ ~' + s.waste + '%</option>').join('') + '</select>'
                    + (near.length ? '' : '<small style="display:block;color:#dc2626;margin-top:4px;">ไม่มี' + (j.is_glass ? 'แผ่นสีเดียวกันที่ใหญ่กว่า' : 'เส้นรุ่น/สีเดียวกันที่ยาวกว่า') + 'ที่ยอดในระบบมากกว่า 0 — ถ้ามีจริงให้นับในหน้า 📋 ก่อน</small>');
                const sel = box.querySelector('#fcbSrc'), qty = wrap.querySelector('#fcbSrcQty'), fr = wrap.querySelector('#fcbFresh');
                const fillQty = () => {
                    const s = near.find(x => x.product_code === sel.value);
                    if (s && qty) qty.value = Math.max(1, Math.ceil((parseInt(fr?.value, 10) || 1) / Math.max(1, s.per)));
                };
                sel.addEventListener('change', fillQty);
                fr?.addEventListener('input', fillQty);
            } else {
                box.innerHTML = '<input type="text" id="fcbSrc" list="fcbSrcList" autocomplete="off" placeholder="พิมพ์ค้นรหัส"><datalist id="fcbSrcList">'
                    + list.filter(s => s.product_code !== j.item_code).map(s => '<option value="' + esc(s.product_code) + '">' + esc(s.product_name || '') + ' · มี ' + num(s.quantity) + '</option>').join('') + '</datalist>';
            }
        }).catch(e => {
            const box = wrap.querySelector('#fcbSrcBox');
            if (box) box.innerHTML = '<input type="text" id="fcbSrc" autocomplete="off" placeholder="โหลดรายการไม่ได้ — พิมพ์รหัสเอง">';
        });
        wrap.addEventListener('click', async ev => {
            const a = ev.target.closest('[data-fcm]')?.dataset.fcm || (ev.target === wrap ? 'close' : '');
            if (a === 'close') return closeModal();
            if (a !== 'save') return;
            const v = id => wrap.querySelector(id);
            const fresh = shelfOnly ? 0 : Math.max(0, parseInt(v('#fcbFresh').value, 10) || 0);
            const shelf = Math.max(0, parseInt(v('#fcbShelf').value, 10) || 0);
            const src = bigger ? v('#fcbSrc').value.trim() : '';
            const srcQty = bigger ? Math.max(0, parseInt(v('#fcbSrcQty').value, 10) || 0) : 0;
            const name = nameEl.value.trim(), note = v('#fcbNote').value.trim();
            const err = m => { const e = v('#fcbErr'); e.textContent = m; e.hidden = false; };
            if (!name) return err('ใส่ชื่อคนตัด/คนจ่าย');
            if (fresh + shelf > leftOf(j)) return err('รวมเกินที่ยังต้องทำ ' + num(leftOf(j)) + ' ชิ้น');
            if (fresh + shelf === 0 && note.length < 3) return err('ไม่ได้ตัด/ไม่ได้หยิบเลย — ใส่หมายเหตุว่าทำไม (อย่างน้อย 3 ตัวอักษร)');
            if (bigger && fresh > 0 && (!src || srcQty < 1)) return err('เลือกรหัสชิ้นที่หยิบมาตัด และจำนวน');
            const btn = v('[data-fcm="save"]');
            btn.disabled = true;
            try {
                const { data, error } = await db().rpc('rpc_fresh_cut_done', {
                    p_id: Number(j.id), p_fresh: fresh, p_shelf: shelf,
                    p_source: src || null, p_source_qty: srcQty || 0, p_name: name, p_note: note || null });
                if (error) throw error;
                localStorage.setItem('fcbName', name);
                closeModal();
                toast(data && data.resolved ? '✅ บันทึกแล้ว — ปิดรายการในหน้า 🔎 ให้เอง' : '✅ บันทึกแล้ว', 'success');
                load();
            } catch (e) {
                btn.disabled = false;
                err('❌ ' + (e?.message || e));
            }
        });
    }

    function printSlip(j) {
        const w = window.open('', '_blank', 'width=420,height=600');
        if (!w) return toast('เปิดหน้าพิมพ์ไม่ได้ (เบราว์เซอร์บล็อกหน้าต่างใหม่)', 'error');
        const t = typeOf(j);
        w.document.write('<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>ใบตัด ' + esc(j.production_number || '') + '</title>'
            + '<style>body{font-family:Kanit,Tahoma,sans-serif;padding:14px;font-size:15px}h2{margin:0 0 6px;font-size:19px}'
            + '.big{font-size:22px;font-weight:700;margin:8px 0}li{margin:5px 0}.m{color:#555;font-size:13px}'
            + '.sig{margin-top:26px;display:flex;justify-content:space-between;font-size:13px}@media print{button{display:none}}</style></head><body>'
            + '<h2>' + t.tag + '</h2>'
            + '<div class="m">ใบงาน ' + esc(j.production_number || '-') + ' · #' + esc(j.order_number || '-') + ' · ' + new Date(j.created_at).toLocaleString('th-TH') + '</div>'
            + '<div class="big">' + esc(j.item_name || j.item_code) + ' × ' + num(leftOf(j)) + '</div>'
            + '<div class="m">รหัส ' + esc(j.item_code) + (j.location ? ' · ช่อง ' + esc(j.location) : '') + '</div>'
            + '<ol>' + steps(j).map(s => '<li>' + s + '</li>').join('') + '</ol>'
            + '<div class="sig"><span>คนตัด ....................</span><span>ฝ่ายผลิตรับ ....................</span></div>'
            + '<button onclick="print()">🖨 พิมพ์</button></body></html>');
        w.document.close();
        setTimeout(() => { try { w.print(); } catch (_) {} }, 300);
    }

    document.addEventListener('click', ev => {
        const b = ev.target.closest('[data-fc]');
        if (!b) return;
        const j = jobs.find(x => String(x.id) === String(b.dataset.id));
        if (!j) return;
        if (b.dataset.fc === 'print') return printSlip(j);
        if (!canDo()) return toast('⛔ บัญชีนี้ไม่มีสิทธิ์จ่ายวัสดุ', 'error');
        openDone(j, b.dataset.fc === 'shelf');
    });

    const css = document.createElement('style');
    css.textContent = `
.fcb { margin: 0 0 16px; padding: 12px; border-radius: 14px; border: 2px solid #f59e0b; background: rgba(245,158,11,.08); }
.fcb[hidden] { display: none; }
.fcb-head { font-weight: 800; font-size: 1.05rem; margin-bottom: 10px; }
.fcb-n { display: inline-block; min-width: 24px; padding: 0 8px; border-radius: 99px; background: #f59e0b; color: #fff; font-size: .85rem; text-align: center; }
.fcb-n.late { background: #dc2626; }
.fcb-legend { font-weight: 500; font-size: .8rem; opacity: .8; margin-top: 3px; }
.fcb-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 10px; }
.fcb-card { border-radius: 12px; padding: 10px 12px; border: 2px solid; border-left-width: 8px; background: var(--card-bg, #fff); }
.fcb-card.blu { border-color: #2563eb; background: rgba(37,99,235,.07); }
.fcb-card.org { border-color: #ea580c; background: rgba(234,88,12,.07); }
.fcb-card.yel { border-color: #ca8a04; background: rgba(202,138,4,.09); }
.fcb-card.late { border-color: #dc2626; background: rgba(220,38,38,.09); box-shadow: 0 0 0 2px rgba(220,38,38,.25); }
.fcb-top { display: flex; justify-content: space-between; gap: 6px; font-size: .82rem; font-weight: 700; }
.fcb-card.blu .fcb-tag { color: #1d4ed8; } .fcb-card.org .fcb-tag { color: #c2410c; } .fcb-card.yel .fcb-tag { color: #a16207; }
.fcb-card.late .fcb-age { color: #dc2626; }
.fcb-what { font-size: 1.02rem; font-weight: 700; margin: 6px 0 2px; word-break: break-word; }
.fcb-meta, .fcb-state, .fcb-ro { font-size: .78rem; opacity: .85; word-break: break-word; }
.fcb-state { opacity: 1; margin-top: 4px; font-weight: 600; }
.fcb-steps { margin: 8px 0 8px 18px; padding: 0; font-size: .86rem; }
.fcb-steps li { margin: 3px 0; } .fcb-steps li.done { opacity: .45; text-decoration: line-through; }
.fcb-near { margin: 4px 0 2px; padding: 4px 8px; border-radius: 8px; background: rgba(202,138,4,.16); font-size: .84rem; }
.fcb-near.next { background: transparent; padding: 0 8px; font-size: .78rem; opacity: .85; }
.fcb-near.none { background: rgba(220,38,38,.1); color: #b91c1c; font-weight: 600; }
.fcb-act, .fcb-mact { display: flex; flex-wrap: wrap; gap: 6px; }
.fcb-btn { border: 1px solid #94a3b8; background: #fff; color: #0f172a; border-radius: 9px; padding: 7px 12px; font: inherit; font-size: .85rem; font-weight: 600; cursor: pointer; text-decoration: none; }
.fcb-btn.ok { background: #16a34a; border-color: #16a34a; color: #fff; }
.fcb-btn.ghost { background: transparent; color: inherit; }
.fcb-btn:disabled { opacity: .5; cursor: wait; }
.fcb-modal { position: fixed; inset: 0; background: rgba(15,23,42,.55); display: flex; align-items: center; justify-content: center; z-index: 9999; padding: 12px; }
.fcb-box { background: #fff; color: #0f172a; border-radius: 14px; padding: 16px; width: min(420px, 100%); max-height: 92vh; overflow: auto; }
.fcb-box h3 { margin: 0 0 6px; } .fcb-info { font-size: .85rem; margin-bottom: 10px; color: #475569; }
.fcb-box label { display: block; font-size: .85rem; font-weight: 600; margin: 8px 0; }
.fcb-box label small { font-weight: 400; color: #64748b; }
.fcb-box select { display: block; width: 100%; box-sizing: border-box; margin-top: 4px; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font: inherit; font-size: 16px; background: #fff; color: #0f172a; }
.fcb-box input { display: block; width: 100%; box-sizing: border-box; margin-top: 4px; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font: inherit; font-size: 16px; }
.fcb-err { color: #dc2626; font-size: .85rem; font-weight: 600; margin: 6px 0; }
.fcb-err[hidden] { display: none; }
.fcb-mact { justify-content: flex-end; margin-top: 10px; }`;
    document.head.appendChild(css);

    window.FreshCutBoard = { load, render, get jobs() { return jobs; } };
    window.addEventListener('auth-ready', load);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
    setInterval(() => { if (!document.hidden) load(); }, 60000);
    if (window.auth?.supabase) setTimeout(load, 0);
})();
