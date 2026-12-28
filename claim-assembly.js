// 🛠️ งานประกอบบานเคลม บนหน้าฝ่ายผลิต (เจ้าของสั่ง 15/12/2569)
//   ลูกค้าเคลมบานที่ไม่มีในสต๊อกบาน → แอดมินกด 🏭 ที่หน้าเคลม → ชิ้นส่วนตามสูตรบานขึ้นหน้าเตรียมวัสดุ/ตู้ QC/การ์ดตัดสด (ป้าย 🏭)
//   ฝ่ายผลิตเห็นการ์ดนี้ ประกอบบาน แล้วกด ✅ → ใบเคลมขึ้นว่าบานพร้อมส่ง (ไม่แตะสต็อก · ไม่ใช่ใบผลิต)
//   ใช้กับ production.html (ต้องมี panel-picker.js + กล่อง #claimAsmBox)
(function () {
    'use strict';

    var PANEL_LABEL = { fixed: 'บานตาย (กลาง)', slide: 'บานเลื่อน', slide_left: 'บานเลื่อนซ้าย', slide_right: 'บานเลื่อนขวา',
        fixed_left: 'บาน 1 ตายซ้าย', slide_plain: 'บาน 2 เลื่อนฝั่งจับเรียบ', slide_handle: 'บาน 3 เลื่อนฝั่งจับล็อค',
        fixed_right: 'บาน 4 ตายขวา', net: 'บานมุ้ง' };
    var db = null, jobs = [], busy = false;

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }
    function whatOf(j) {
        return (j.assemble || []).map(function (a) { return (PANEL_LABEL[a.type] || a.type) + ' × ' + a.qty; }).join(' · ');
    }
    // 📐 บานที่ให้ลดขนาด (28/12/2569): {w:[เดิม,ใหม่],h:[เดิม,ใหม่]} → "บานมุ้ง สูง 137.9 → 137.4 ซม."
    function sizeOf(j) {
        return (j.assemble || []).filter(function (a) { return a.resize; }).map(function (a) {
            return (PANEL_LABEL[a.type] || a.type) + ' ' + [['w', 'กว้าง'], ['h', 'สูง']].filter(function (k) { return Array.isArray(a.resize[k[0]]); })
                .map(function (k) { return k[1] + ' ' + a.resize[k[0]][0] + ' → ' + a.resize[k[0]][1]; }).join(' · ') + ' ซม.';
        }).join(' / ');
    }

    function injectCss() {
        if (document.getElementById('ca-css')) return;
        var st = document.createElement('style');
        st.id = 'ca-css';
        st.textContent = ''
            + '.ca-wrap{margin:0 0 14px;padding:12px 14px;border:2px solid #7c3aed;border-radius:14px;background:rgba(124,58,237,.06)}'
            + '.ca-title{font-weight:800;color:#7c3aed;font-size:1.05rem;margin-bottom:4px}'
            + '.ca-meta{font-size:.82rem;color:var(--muted,#64748b);line-height:1.45}'
            + '.ca-job{background:var(--bg-card,#fff);color:var(--text,#0f172a);border:1px solid var(--border,#e2e8f0);border-radius:12px;padding:10px 12px;margin-top:10px}'
            + '.ca-head{display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline;margin-bottom:2px}'
            + '.ca-no{font-weight:800;color:#7c3aed}'
            + '.ca-what{font-weight:800}'
            + '.ca-parts{margin:4px 0 0;padding-left:20px;font-size:.88rem;line-height:1.55}'
            + '.ca-ok{color:#16a34a;font-weight:700}.ca-wait{color:#d97706;font-weight:700}'
            + '.ca-size{background:#6d28d9;color:#fff;border-radius:10px;padding:8px 11px;margin:8px 0 2px;font-weight:700;font-size:1rem;line-height:1.5}'
            + '.ca-new{color:#6d28d9;font-weight:800}html.dark-theme .ca-new{color:#c4b5fd}'
            + '.ca-btn{font-family:inherit;font-weight:700;font-size:.95rem;border:0;border-radius:10px;padding:10px 16px;background:#16a34a;color:#fff;cursor:pointer;margin-top:10px}'
            + '.ca-btn:disabled{opacity:.6;cursor:wait}';
        document.head.appendChild(st);
    }

    function jobHtml(j) {
        var asm = {};
        (j.assemble || []).forEach(function (a) { asm[a.type] = (asm[a.type] || 0) + (Number(a.qty) || 0); });
        var pic = '';
        if (window.PanelPicker && PanelPicker.positions(j.product_code)) {
            pic = PanelPicker.html(j.product_code, function (type) {
                return asm[type] ? '<div class="pp-extra" style="color:#7c3aed;font-weight:800;font-size:.95rem">🏭 ประกอบ ' + asm[type] + ' บาน</div>' : null;
            }, 'มองจากรูปสินค้า ซ้าย → ขวา · บานที่ไม่จาง = บานที่ต้องประกอบ');
        }
        var parts = j.parts || [];
        var ready = parts.filter(function (p) { return p.ready; }).length;
        return '<div class="ca-job" data-net="' + (asm.net ? 1 : 0) + '">'
            + '<div class="ca-head"><span class="ca-no">' + esc(j.claim_no) + '</span><span class="ca-what">🏭 ประกอบ ' + esc(whatOf(j)) + '</span></div>'
            + '<div class="ca-meta">🧾 เลขที่ผลิตเดิม <b>' + esc(j.production_number || '-') + '</b> · ' + esc(j.product_name || j.product_code || '-')
            + ' · ' + esc(j.product_code || '') + '<br>ออเดอร์ ' + esc(j.order_number || '-') + ' · ' + esc(j.buyer_name || '-')
            + ' · ' + esc(j.cause_label || '') + (j.cause_note ? ' — ' + esc(j.cause_note) : '') + '</div>'
            + (sizeOf(j) ? '<div class="ca-size">📐 ขนาดใหม่: ' + esc(sizeOf(j)) + '<br><small style="font-weight:400">ประกอบเสร็จแล้ววัดบานก่อนส่งคนแพ็ก</small></div>' : '')
            + pic
            + '<div class="ca-meta" style="margin-top:6px">ชิ้นส่วนจากแผนกจัดของ (พร้อมแล้ว ' + ready + '/' + parts.length + ')</div>'
            + '<ul class="ca-parts">' + parts.map(function (p) {
                return '<li>' + esc(p.name || p.code) + (p.size ? ' <span class="ca-new">📐 ตัดเหลือ ' + esc(String(p.size).replace('x', '×')) + ' ซม.</span>' : '') + ' × ' + p.qty + ' — '
                    + (p.ready ? '<span class="ca-ok">✅ ' + (p.from === 'cut' ? 'ตัดแล้ว' : 'จ่ายแล้ว') + '</span>'
                               : '<span class="ca-wait">⏳ ' + (p.from === 'cut' ? 'รอตัดสด' : 'รอแผนกจัดของจ่าย') + '</span>') + '</li>';
            }).join('') + '</ul>'
            + '<button type="button" class="ca-btn" data-ca-done="' + esc(j.id) + '">✅ ประกอบเสร็จ → ส่งคนแพ็กเคลม</button>'
            + '</div>';
    }

    function render() {
        var box = document.getElementById('claimAsmBox');
        if (!box) return;
        if (!jobs.length) { box.innerHTML = ''; box.style.display = 'none'; return; }
        box.style.display = '';
        box.innerHTML = '<div class="ca-wrap"><div class="ca-title">🛠️ งานประกอบบานเคลม (' + jobs.length + ' ใบ)</div>'
            + '<div class="ca-meta">ลูกค้าเคลมบานที่ไม่มีในสต๊อกบาน → ประกอบบานใหม่จากชิ้นส่วนที่แผนกจัดของส่งมา (ป้าย 🏭) · '
            + 'ประกอบเสร็จกด ✅ แล้วส่งบานให้คนแพ็กเคลม · ไม่ต้องกดผลิตสำเร็จ ไม่ต้องผ่าน QC ใบงาน</div>'
            + jobs.map(jobHtml).join('') + '</div>';
        // ไม่ได้ประกอบบานมุ้ง → ซ่อนช่องบานมุ้งในภาพ (ลดของรก)
        Array.prototype.forEach.call(box.querySelectorAll('.ca-job[data-net="0"] .pp-netrow'), function (el) { el.remove(); });
        if (window.PanelPicker) PanelPicker.loadPhotos(db, box);
    }

    async function load() {
        if (!db || busy) return;
        busy = true;
        try {
            var r = await db.rpc('rpc_claim_assembly_list');
            if (!r.error) { jobs = r.data || []; render(); }
        } catch (e) { /* เน็ตหลุด รอรอบหน้า */ }
        finally { busy = false; }
    }

    async function done(id, btn) {
        var j = jobs.find(function (x) { return x.id === id; });
        if (!j) return;
        var notReady = (j.parts || []).filter(function (p) { return !p.ready; }).length;
        if (!confirm('✅ ประกอบบานเคลม ' + j.claim_no + ' เสร็จแล้ว?\n' + whatOf(j) + (sizeOf(j) ? '\n📐 ขนาดใหม่: ' + sizeOf(j) + '\nวัดบานแล้วใช่ไหม?' : '')
            + (notReady ? '\n\n⚠️ ระบบยังเห็นชิ้นส่วนค้าง ' + notReady + ' รายการ (แผนกจัดของยังไม่กดจ่าย/ยังไม่ตัด)\nถ้าได้ของครบจริง กดตกลงได้' : '')
            + '\n\nกดตกลง = ส่งบานให้คนแพ็กเคลม')) return;
        btn.disabled = true;
        var r = await db.rpc('rpc_claim_assembly_done', { p_id: id, p_note: null });
        if (r.error) { alert('❌ ' + r.error.message); btn.disabled = false; load(); return; }
        jobs = jobs.filter(function (x) { return x.id !== id; });
        render();
    }

    window.addEventListener('auth-ready', function () {
        db = window.auth && window.auth.supabase;
        if (!db) return;
        injectCss();
        var box = document.getElementById('claimAsmBox');
        if (box) box.addEventListener('click', function (e) {
            var b = e.target.closest('[data-ca-done]');
            if (b) done(b.getAttribute('data-ca-done'), b);
        });
        load();
        // ประหยัดเน็ต: ดึงใหม่ทุก 2 นาทีเฉพาะตอนเปิดดูจอ + ตอนกลับมาที่หน้า
        setInterval(function () { if (!document.hidden) load(); }, 120000);
        document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
    });
})();
