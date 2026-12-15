// ⚠️ การ์ดวัสดุเสียหาย บนหน้าจัดเตรียมวัสดุ — เจ้าของสั่ง 14/12/2569 "ใช้การ์ดเป็นตัวบังคับตัด หรือตัดลงไซส์นั้น ๆ
//    ถ้าตัดได้แล้วเพิ่มเข้าสต็อกได้เลย"
//   ♻️ ตัดชิ้นเสียลงไซส์ = ส่วนที่ยังดีของอลูที่เสีย → ตัดเป็นรหัสที่สั้นกว่า (รุ่น-ชิ้น-สีเดียวกัน) → ✅ เข้าสต็อกทันที
//        ตัดไม่ได้จริง → 🗑️ ทิ้ง (ต้องบอกเหตุผล) · ⭐ = รหัสที่ใกล้หมด · เรียงเศษน้อยสุดก่อน · เผื่อตัดชิ้นละ 1 ซม.
//        ไซส์ประตู↔หน้าต่างที่ตัดจากเส้นโรงงานเดียวกันขึ้นด้วย ติดป้าย 🪟/🚪 (damage-salvage-same-line-20261215.sql)
//   🔁 ชิ้นทดแทน = อลูเสียในใบงาน → ต้องทำชิ้นใหม่ให้ฝ่ายผลิต: 🧺 หยิบจากชั้น · 🟨 ตัดจากท่อนที่ยาวกว่า · 🧱 เส้นเต็ม · ♻️ เศษ
//        ใบนั้นกด ✅ ผลิตสำเร็จไม่ได้จนกว่าการ์ดนี้ปิด · ใบถูกย้อนกลับ = ระบบปิดการ์ดเอง
// ฐาน: rpc_damage_cut_list · rpc_damage_cut_done (damage-report-cards-20261214.sql) — ยังไม่รัน = ไม่โชว์อะไร
// รูปเส้น: damage-report.js (DamageBar.svg) — โหลดก่อนไฟล์นี้
// 🔄 15/12/2569: openReplace(id) = เปิดการ์ด 🔁 เป็นหน้าต่างทันที หลังกด "เปลี่ยนชิ้นเสียให้ฝ่ายผลิต" (เลือกว่าชิ้นใหม่เอามาจากไหน)
(function () {
    const LATE_H = 4;
    const NAME_KEY = 'ccga.damageCutter';
    let jobs = [], busy = false, again = false;

    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const cm = n => (Math.round(Number(n) * 10) / 10).toLocaleString('th-TH', { maximumFractionDigits: 1 });
    const db = () => window.auth?.supabase || null;
    const canDo = () => Boolean(window.auth?.hasPermission?.('action_dispatch_material'));
    const mineSku = sku => !String(sku || '').trim() || typeof window.canViewOrderSku !== 'function' || window.canViewOrderSku(sku);
    const toast = (m, t) => (typeof window.showToast === 'function' ? window.showToast(m, t) : alert(m));
    const hoursAgo = t => Math.max(0, (Date.now() - new Date(t).getTime()) / 36e5);
    const ageText = h => h < 1 ? Math.round(h * 60) + ' นาที' : (h < 24 ? Math.floor(h) + ' ชม.' : Math.floor(h / 24) + ' วัน');
    const bar = j => window.DamageBar ? window.DamageBar.svg({ len: j.item_len, color: j.item_code, spots: j.spots || [], good: j.kind === 'salvage' ? (j.good_cm || []) : false }) : '';
    const spotTxt = j => window.DamageBar ? window.DamageBar.spotText(j.spots || []) : (j.spots || []).join(',');
    const allowCm = 1;   // ต้องตรงกับ damage_salvage_allow_cm() ในฐาน · เจ้าของเคาะ 1 ซม. 15/12/2569 (เดิม 2)
    // ชิ้นของอีกแบบ (ประตู↔หน้าต่าง) ที่ตัดจากเส้นโรงงานเดียวกัน → ติดป้ายให้รู้ว่าเข้าสต็อก/หักสต็อกไหน (15/12/2569)
    const mdl = c => String(c || '').split('-')[0];
    const kinTxt = (code, base) => mdl(code) === mdl(base) ? '' : (mdl(code) === 'SLWD' ? '🪟 หน้าต่าง' : mdl(code) === 'SLD' ? '🚪 ประตู' : mdl(code));
    const kin = (code, base) => { const t = kinTxt(code, base); return t ? ` <b class="dcb-kin">${esc(t)}</b>` : ''; };

    function head(j) {
        const h = hoursAgo(j.created_at);
        return `<div class="dcb-top"><span class="dcb-tag">${j.kind === 'salvage' ? '♻️ ตัดชิ้นเสียลงไซส์ → เข้าสต็อก' : '🔁 ทำชิ้นทดแทน ให้ฝ่ายผลิต'}</span>`
            + `<span class="dcb-age">${h >= LATE_H ? '🟥 ' : ''}${ageText(h)}</span></div>`
            + (j.order_id ? `<div class="dcb-ord">📦 ${esc(j.order_number || '-')}${j.production_number ? ' · 🧾 ' + esc(j.production_number) : ''}${j.order_live === false ? ' · <b class="dcb-dead">ใบถูกย้อนกลับ/ยกเลิกแล้ว</b>' : ''}</div>` : '<div class="dcb-ord">📦 ของในสต็อก (ไม่ผูกออเดอร์)</div>')
            + `<div class="dcb-item"><b>${esc(j.item_name || j.item_code)}</b> <span class="dcb-code">${esc(j.item_code || '')}</span></div>`
            + `<div class="dcb-meta">เสีย <b>${j.qty} ชิ้น</b> · บริเวณ ${esc(spotTxt(j))} · ${esc(j.cause_label || '')}${j.location ? ' · 📍 <span class="dcb-loc">' + esc(j.location) + '</span>' : ''}</div>`
            + (j.reported_by ? `<div class="dcb-who">แจ้งโดย ${esc(j.reported_by)}</div>` : '')
            + `<div class="dcb-pic">${bar(j)}</div>`;
    }

    function salvageCard(j) {
        const t = (j.targets || []);
        const good = (j.good_cm || []).filter(v => Number(v) > 0);
        return `<article class="dcb-card salv${hoursAgo(j.created_at) >= LATE_H ? ' late' : ''}">${head(j)}`
            + `<div class="dcb-take">ส่วนที่ยังดี ${good.length ? good.map(v => '<b>' + cm(v) + ' ซม.</b>').join(' + ') : '-'}${j.qty > 1 ? ' (ต่อชิ้น)' : ''} → ตัดเป็น:</div>`
            + (t.length ? `<div class="dcb-chips">${t.slice(0, 8).map(x => `<span class="dcb-tg${x.low ? ' low' : ''}">${x.low ? '⭐ ' : ''}${cm(x.len)} ซม.${kin(x.code, j.item_code)} <small>มี ${Number(x.qty) || 0}</small></span>`).join('')}</div>`
                    + '<div class="dcb-note">เรียงเศษน้อยสุดก่อน · ⭐ = ใกล้หมด' + (t.slice(0, 8).some(x => kinTxt(x.code, j.item_code)) ? ' · 🪟/🚪 = ของอีกแบบ เส้นโรงงานเดียวกัน ใช้แทนกันได้' : '') + ' · เผื่อตัดชิ้นละ ' + allowCm + ' ซม.</div>'
                    : '<div class="dcb-note">ไม่มีไซส์ที่สั้นพอให้ตัดลงแล้ว — กด 🗑️ ทิ้ง</div>')
            + (canDo() ? `<div class="dcb-act"><button type="button" class="dcb-btn ok" data-dcb="cut" data-id="${j.id}"${t.length ? '' : ' disabled'}>✅ ตัดเสร็จ → เข้าสต็อก</button>`
                + `<button type="button" class="dcb-btn ghost" data-dcb="scrap" data-id="${j.id}">🗑️ ทิ้ง (ตัดไม่ได้)</button></div>` : '<div class="dcb-note">ต้องมีสิทธิ์จ่ายวัสดุถึงจะกดปิดการ์ดได้</div>')
            + '</article>';
    }

    function replaceCard(j) {
        const live = j.order_live !== false;
        const enough = (Number(j.shelf_qty) || 0) >= j.qty;
        const src = j.sources || [];
        let act = '';
        if (!canDo()) act = '<div class="dcb-note">ต้องมีสิทธิ์จ่ายวัสดุถึงจะกดปิดการ์ดได้</div>';
        else if (!live) act = `<div class="dcb-act"><button type="button" class="dcb-btn ghost" data-dcb="cancel" data-id="${j.id}">✖ ปิดการ์ด (ไม่ต้องทำแล้ว)</button></div>`;
        else act = '<div class="dcb-act">'
            + `<button type="button" class="dcb-btn ok" data-dcb="shelf" data-id="${j.id}"${enough ? '' : ' disabled'}>🧺 หยิบจากชั้น <small>(มี ${Number(j.shelf_qty) || 0})</small></button>`
            + (src.length ? `<button type="button" class="dcb-btn" data-dcb="bigger" data-id="${j.id}">🟨 ตัดจากท่อนที่ยาวกว่า</button>` : '')
            + `<button type="button" class="dcb-btn" data-dcb="raw" data-id="${j.id}">🧱 ตัดจากเส้นเต็ม</button>`
            + `<button type="button" class="dcb-btn" data-dcb="scrapsrc" data-id="${j.id}">♻️ ตัดจากเศษ</button>`
            + `<button type="button" class="dcb-btn ghost" data-dcb="cancel" data-id="${j.id}">✖ ไม่ต้องทำ</button></div>`;
        return `<article class="dcb-card repl${hoursAgo(j.created_at) >= LATE_H ? ' late' : ''}${live ? '' : ' dead'}">${head(j)}`
            + `<div class="dcb-take">ต้องการชิ้นใหม่ <b>${esc(j.item_code)} × ${j.qty}</b>${live ? '' : ' — ไม่ต้องทำแล้ว'}</div>`
            + (live && !enough ? `<div class="dcb-note">ในชั้นมี ${Number(j.shelf_qty) || 0} ไม่พอ${src.length ? ' — ตัดจากท่อนที่ยาวกว่า: ' + src.slice(0, 3).map(s => cm(s.len) + (kinTxt(s.code, j.item_code) ? ' ' + kinTxt(s.code, j.item_code) : '') + ' (มี ' + s.qty + ')').join(', ') : ''}</div>` : '')
            + (live ? '<div class="dcb-note">⛔ ใบนี้กดผลิตสำเร็จไม่ได้จนกว่าจะปิดการ์ด</div>' : '')
            + act + '</article>';
    }

    function render() {
        const box = document.getElementById('damageCutBoard');
        if (!box) return;
        box.hidden = jobs.length === 0;
        if (!jobs.length) { box.innerHTML = ''; return; }
        const salv = jobs.filter(j => j.kind === 'salvage').length, repl = jobs.length - salv;
        box.innerHTML = `<div class="dcb-head">⚠️ การ์ดวัสดุเสียหาย <span class="dcb-n">${jobs.length}</span>`
            + (repl ? ` <span class="dcb-n r">🔁 ชิ้นทดแทน ${repl}</span>` : '') + (salv ? ` <span class="dcb-n s">♻️ ตัดลงไซส์ ${salv}</span>` : '')
            + '<div class="dcb-legend">🔁 = ฝ่ายผลิตรอชิ้นใหม่ (ทำก่อน) · ♻️ = ส่วนที่ยังดีของชิ้นเสีย ตัดเป็นไซส์สั้นแล้วเข้าสต็อกทันที · ลายแดงในรูป = บริเวณที่เสีย</div></div>'
            + '<div class="dcb-grid">' + jobs.map(j => j.kind === 'salvage' ? salvageCard(j) : replaceCard(j)).join('') + '</div>';
    }

    async function load() {
        const c = db();
        if (!c) return;
        if (busy) { again = true; return; }
        busy = true;
        try {
            const { data, error } = await c.rpc('rpc_damage_cut_list');
            if (error) throw error;
            jobs = (Array.isArray(data) ? data : []).filter(j => mineSku(j.product_code))
                .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'replace' ? -1 : 1) || new Date(a.created_at) - new Date(b.created_at));
        } catch (e) {
            jobs = [];   // ยังไม่รัน SQL / ไม่มีสิทธิ์ = ไม่โชว์
            if (!/rpc_damage_cut_list|function|schema cache|สิทธิ์/i.test(String(e?.message || ''))) console.warn('damage cut board:', e);
        } finally {
            busy = false;
            render();
            if (again) { again = false; load(); }
        }
    }

    // ── หน้าต่างปิดการ์ด ──
    function closeModal() { document.getElementById('dcbModal')?.remove(); }
    // 🔄 การ์ด 🔁 ที่เพิ่งสร้าง → เปิดเป็นหน้าต่างให้เลือกเลย (ไม่เลือก = การ์ดรออยู่บนหน้าเหมือนเดิม)
    let pickJob = null;
    function closePick() { document.getElementById('dcbPick')?.remove(); pickJob = null; }
    async function openReplace(id) {
        const c = db();
        if (!c) return false;
        let j = null;
        try {
            const { data, error } = await c.rpc('rpc_damage_cut_list');
            if (error) throw error;
            j = (Array.isArray(data) ? data : []).find(x => String(x.id) === String(id) && x.kind === 'replace') || null;
        } catch (e) {
            console.warn('damage cut board openReplace:', e);
        }
        load();
        if (!j) return false;
        closePick();
        closeModal();
        pickJob = j;
        const wrap = document.createElement('div');
        wrap.id = 'dcbPick';
        wrap.className = 'dcb-modal';
        wrap.innerHTML = '<div class="dcb-box dcb-pickbox" role="dialog" aria-modal="true" aria-labelledby="dcbPickTitle">'
            + '<h3 id="dcbPickTitle">🔁 ชิ้นใหม่เอามาจากไหน?</h3>'
            + '<div class="dcb-mi">เลือกตามที่ทำจริง — ระบบหักยอดตามนั้น แล้วฝ่ายผลิตกดผลิตสำเร็จได้</div>'
            + replaceCard(j)
            + '<div class="dcb-mact"><button type="button" class="dcb-btn ghost" data-dcm="later">ไว้ทีหลัง (การ์ดรออยู่บนหน้านี้)</button></div></div>';
        document.body.appendChild(wrap);
        wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-dcm="later"]')) closePick(); });
        wrap.addEventListener('keydown', e => { if (e.key === 'Escape') closePick(); });
        setTimeout(() => wrap.querySelector('[data-dcb]:not([disabled])')?.focus(), 50);
        return true;
    }
    function lastName() { try { return localStorage.getItem(NAME_KEY) || ''; } catch (e) { return ''; } }

    function openModal(j, mode) {
        closeModal();
        const T = {
            cut: ['✅ ตัดเสร็จ → เข้าสต็อก', 'บันทึก เข้าสต็อก'],
            scrap: ['🗑️ ทิ้งชิ้นเสีย (ตัดลงไม่ได้)', 'ยืนยันทิ้ง'],
            shelf: ['🧺 หยิบชิ้นทดแทนจากชั้น', 'ยืนยัน หักจากชั้น'],
            bigger: ['🟨 ตัดชิ้นทดแทนจากท่อนที่ยาวกว่า', 'ยืนยัน หักท่อนที่ใช้'],
            raw: ['🧱 ตัดชิ้นทดแทนจากเส้นเต็ม', 'ยืนยัน'],
            scrapsrc: ['♻️ ตัดชิ้นทดแทนจากเศษ', 'ยืนยัน'],
            cancel: ['✖ ปิดการ์ด ไม่ต้องทำชิ้นทดแทน', 'ยืนยันปิดการ์ด']
        }[mode];
        const live = j.order_live !== false;
        let body = `<div class="dcb-mi"><b>${esc(j.item_name || j.item_code)}</b> <span class="dcb-code">${esc(j.item_code)}</span> · ${j.qty} ชิ้น${j.order_id ? ' · 📦 ' + esc(j.order_number || '-') : ''}</div>`;
        let rows = '';
        if (mode === 'cut') {
            const good = (j.good_cm || []).map(Number);
            body += `<div class="dcb-mi">ส่วนที่ยังดี ${good.filter(v => v > 0).map(v => cm(v) + ' ซม.').join(' + ') || '-'}${j.qty > 1 ? ' × ' + j.qty + ' ชิ้น' : ''} · ใส่จำนวนที่ตัดได้จริง</div>`;
            rows = '<div class="dcb-rows">' + (j.targets || []).map(t => `
<label class="dcb-row${t.low ? ' low' : ''}"><span>${t.low ? '⭐ ' : ''}<b>${cm(t.len)} ซม.</b>${kin(t.code, j.item_code)} <small>${esc(t.code)} · มี ${Number(t.qty) || 0}</small></span>
<input type="number" min="0" max="200" step="1" inputmode="numeric" value="0" data-code="${esc(t.code)}" data-len="${Number(t.len)}" class="dcb-q"></label>`).join('') + '</div>'
                + '<div class="dcb-sum" id="dcbSum"></div>';
        } else if (mode === 'bigger') {
            body += `<div class="dcb-mi">เลือกท่อนที่ใช้ตัด (รวมไม่เกิน ${j.qty} ท่อน) · ระบบหักท่อนนั้นออกจากสต็อก</div>`;
            rows = '<div class="dcb-rows">' + (j.sources || []).map((s, i) => `
<label class="dcb-row"><span><b>${cm(s.len)} ซม.</b>${kin(s.code, j.item_code)} <small>${esc(s.code)} · มี ${Number(s.qty) || 0}${s.len - j.item_len > 0 ? ' · เศษ ' + cm(s.len - j.item_len) + ' ซม.' : ''}</small></span>
<input type="number" min="0" max="${Math.min(j.qty, Number(s.qty) || 0)}" step="1" inputmode="numeric" value="${i === 0 ? Math.min(j.qty, Number(s.qty) || 0) : 0}" data-code="${esc(s.code)}" class="dcb-q"></label>`).join('') + '</div>';
        } else if (mode === 'shelf') {
            body += `<div class="dcb-mi">หักจากชั้น ${esc(j.item_code)} ${j.qty} ชิ้น (มี ${Number(j.shelf_qty) || 0} → ${(Number(j.shelf_qty) || 0) - j.qty})${j.location ? ' · 📍 ' + esc(j.location) : ''}</div>`;
        } else if (mode === 'raw') {
            body += '<div class="dcb-mi">ตัดจากเส้นเต็ม — ยังไม่หักยอดเส้นเต็ม (เหมือนการ์ดตัดสด 🧱)</div>';
        } else if (mode === 'scrapsrc') {
            body += '<div class="dcb-mi">ตัดจากเศษที่ไม่มีในระบบ — ไม่ต้องหักยอด</div>';
        }
        const needNote = mode === 'scrap' || (mode === 'cancel' && live);
        const wrap = document.createElement('div');
        wrap.id = 'dcbModal';
        wrap.className = 'dcb-modal';
        wrap.innerHTML = `<div class="dcb-box" role="dialog" aria-modal="true" aria-labelledby="dcbTitle"><h3 id="dcbTitle">${T[0]}</h3>${body}${rows}`
            + `<label class="dcb-l">${mode === 'cut' ? 'ชื่อคนตัด' : 'ชื่อคนจ่าย/คนตัด'} <b>*</b><input type="text" id="dcbName" maxlength="60" autocomplete="off" value="${esc(lastName())}"></label>`
            + `<label class="dcb-l">${needNote ? (mode === 'scrap' ? 'ทำไมตัดลงไม่ได้' : 'ทำไมไม่ต้องทำ') + ' <b>*</b>' : 'หมายเหตุ <small>(ไม่บังคับ)</small>'}<input type="text" id="dcbNote" maxlength="300" autocomplete="off"${mode === 'scrap' ? ' placeholder="เช่น ส่วนดีงอ/บุบด้วย"' : ''}></label>`
            + '<div class="dcb-err" id="dcbErr" hidden></div>'
            + `<div class="dcb-mact"><button type="button" class="dcb-btn ghost" data-dcm="close">ยกเลิก</button><button type="button" class="dcb-btn ok big" data-dcm="save">${T[1]}</button></div></div>`;
        document.body.appendChild(wrap);
        // ใส่ชิ้นลงท่อนดีจริงทีละท่อน (ตรงกับฐาน: ชิ้นหนึ่งต้องอยู่ในท่อนเดียว · ชิ้นยาวก่อน ลงท่อนแรกที่พอ)
        const sum = () => {
            const el = document.getElementById('dcbSum');
            if (!el) return;
            const bins = [];
            (j.good_cm || []).forEach(g => { for (let k = 0; k < j.qty; k++) if (Number(g) > 0) bins.push(Number(g)); });
            bins.sort((a, b) => b - a);
            const pcs = [];
            wrap.querySelectorAll('.dcb-q').forEach(i => { const q = parseInt(i.value, 10) || 0; for (let k = 0; k < q; k++) pcs.push(Number(i.dataset.len) + allowCm); });
            pcs.sort((a, b) => b - a);
            let fit = true;
            for (const p of pcs) { const i = bins.findIndex(b => b >= p); if (i < 0) { fit = false; break; } bins[i] -= p; }
            el.className = 'dcb-sum ' + (!pcs.length ? '' : fit ? 'ok' : 'bad');
            el.textContent = !pcs.length ? 'ใส่จำนวนอย่างน้อย 1 ชิ้น'
                : fit ? `✓ ตัดได้ ${pcs.length} ชิ้น · เศษเหลือ ${bins.filter(b => b > 0).map(cm).join(' + ') || '0'} ซม.`
                : '✗ ตัดไม่ได้ครบ — ชิ้นหนึ่งต้องอยู่ในท่อนดีท่อนเดียว (เผื่อตัดชิ้นละ ' + allowCm + ' ซม.)';
        };
        wrap.addEventListener('input', sum);
        sum();
        wrap.addEventListener('click', e => {
            if (e.target === wrap || e.target.closest('[data-dcm="close"]')) return closeModal();
            if (e.target.closest('[data-dcm="save"]')) save(j, mode, needNote, e.target.closest('button'));
        });
        wrap.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
        setTimeout(() => (wrap.querySelector('.dcb-q') || document.getElementById(lastName() ? 'dcbNote' : 'dcbName'))?.focus(), 50);
    }

    async function save(j, mode, needNote, btn) {
        const err = m => { const el = document.getElementById('dcbErr'); el.hidden = !m; el.textContent = m ? '⚠️ ' + m : ''; };
        const name = document.getElementById('dcbName').value.trim();
        const note = document.getElementById('dcbNote').value.trim();
        if (name.length < 2) { err('ใส่ชื่อ'); document.getElementById('dcbName').focus(); return; }
        if (needNote && note.length < 3) { err('บอกเหตุผลสั้น ๆ'); document.getElementById('dcbNote').focus(); return; }
        let items = null;
        if (mode === 'cut' || mode === 'bigger') {
            items = [];
            document.querySelectorAll('#dcbModal .dcb-q').forEach(i => { const q = parseInt(i.value, 10) || 0; if (q > 0) items.push({ code: i.dataset.code, qty: q }); });
            if (!items.length) { err('ใส่จำนวนอย่างน้อย 1 ชิ้น'); return; }
        }
        const pMode = { cut: 'cut', scrap: 'scrap', shelf: 'shelf', bigger: 'bigger', raw: 'raw', scrapsrc: 'scrap', cancel: 'cancel' }[mode];
        btn.disabled = true;
        const old = btn.textContent;
        btn.textContent = '⏳ กำลังบันทึก...';
        try {
            const { data, error } = await db().rpc('rpc_damage_cut_done', { p_job: j.id, p_mode: pMode, p_items: items, p_name: name, p_note: note || null });
            if (error) throw error;
            try { localStorage.setItem(NAME_KEY, name); } catch (e) { /* ไม่เป็นไร */ }
            closeModal();
            toast('✅ ' + (data?.text || 'ปิดการ์ดแล้ว'), 'success');
            window.dispatchEvent(new CustomEvent('damage-card-closed', { detail: { job: j.id, state: data?.state } }));
            load();
        } catch (e) {
            err(e.message || String(e));
            btn.disabled = false;
            btn.textContent = old;
            if (/ปิดไปแล้ว|ไม่พบการ์ด/.test(String(e.message))) load();
        }
    }

    document.addEventListener('click', e => {
        const b = e.target.closest?.('[data-dcb]');
        if (!b) return;
        const inPick = b.closest('#dcbPick');
        if (!inPick && !b.closest('#damageCutBoard')) return;
        const j = inPick ? pickJob : jobs.find(x => String(x.id) === String(b.dataset.id));
        if (inPick) closePick();
        if (j) openModal(j, b.dataset.dcb);
    });

    const CSS = `
.dcb { margin: 0 0 16px; padding: 12px; border-radius: 14px; border: 2px solid #dc2626; background: rgba(239,68,68,.06); }
.dcb[hidden] { display: none; }
.dcb-head { font-weight: 800; font-size: 1.1rem; margin-bottom: 10px; }
.dcb-n { display: inline-block; min-width: 24px; padding: 0 8px; border-radius: 99px; background: #dc2626; color: #fff; font-size: .85rem; text-align: center; }
.dcb-n.r { background: #7c2d12; } .dcb-n.s { background: #15803d; }
.dcb-legend { font-weight: 500; font-size: .8rem; opacity: .85; margin-top: 3px; }
.dcb-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 430px), 1fr)); gap: 12px; align-items: start; }
.dcb-card { border-radius: 12px; padding: 10px 12px; border: 2px solid; border-left-width: 9px; background: #fff; color: #0f172a; display: flex; flex-direction: column; gap: 6px; min-width: 0; }   /* การ์ดพื้นขาวเสมอ (โหมดมืดก็อ่านได้) */
.dcb-card.repl { border-color: #ea580c; }
.dcb-card.salv { border-color: #16a34a; }
.dcb-card.dead { border-color: #94a3b8; opacity: .85; }
.dcb-card.late { box-shadow: 0 0 0 3px rgba(220,38,38,.35); }
.dcb-top { display: flex; justify-content: space-between; gap: 6px; font-weight: 800; }
.dcb-card.repl .dcb-tag { color: #c2410c; } .dcb-card.salv .dcb-tag { color: #15803d; }
.dcb-age { font-size: .82rem; font-weight: 700; white-space: nowrap; }
.dcb-card.late .dcb-age { color: #dc2626; }
.dcb-ord { font-size: .9rem; }
.dcb-dead { color: #dc2626; }
.dcb-item { font-size: 1.02rem; overflow-wrap: anywhere; }
.dcb-code { font-family: ui-monospace, Consolas, monospace; font-size: .82rem; color: #475569; }
.dcb-meta { font-size: .88rem; }
.dcb-loc { display: inline-block; background: #0f172a; color: #fff; border-radius: 6px; padding: 0 7px; }
.dcb-who { align-self: flex-start; font-size: .8rem; color: #1d4ed8; background: rgba(37,99,235,.1); border-radius: 6px; padding: 2px 8px; }
.dcb-pic svg { width: 100%; height: auto; display: block; }
.dcb-take { background: rgba(148,163,184,.16); border-radius: 10px; padding: 7px 10px; font-size: 1rem; line-height: 1.5; }
.dcb-chips { display: flex; flex-wrap: wrap; gap: 5px; }
.dcb-tg { background: #fff; border: 1px solid #16a34a; color: #166534; border-radius: 8px; padding: 2px 9px; font-weight: 700; }
.dcb-tg.low { background: #fef3c7; border-color: #f59e0b; color: #92400e; }
.dcb-kin { color: #1d4ed8; font-weight: 800; }
.dcb-note { font-size: .82rem; color: #64748b; }
.dcb-act { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
.dcb-btn { border: 1px solid #94a3b8; background: #f8fafc; color: #0f172a; font: inherit; font-weight: 700; font-size: .92rem; padding: 8px 12px; border-radius: 10px; cursor: pointer; }
.dcb-btn.ok { background: #16a34a; border-color: #16a34a; color: #fff; }
.dcb-btn.ghost { background: transparent; }
.dcb-btn.big { padding: 10px 18px; font-size: 1rem; }
.dcb-btn:disabled { opacity: .45; cursor: not-allowed; }
.dcb-modal { position: fixed; inset: 0; z-index: 10060; background: rgba(15,23,42,.55); display: flex; align-items: flex-start; justify-content: center; padding: 16px; overflow-y: auto; }
.dcb-box { width: min(100%, 520px); background: #fff; color: #0f172a; border-radius: 16px; padding: 16px 18px; box-shadow: 0 20px 50px rgba(0,0,0,.35); margin: auto 0; font-family: Kanit, Tahoma, sans-serif; }
.dcb-box h3 { margin: 0 0 8px; }
.dcb-mi { font-size: .92rem; margin-bottom: 6px; }
.dcb-pickbox { width: min(100%, 560px); }
.dcb-pickbox .dcb-card { margin: 8px 0 4px; }
.dcb-rows { display: grid; gap: 6px; margin: 8px 0; max-height: 46vh; overflow-y: auto; }
.dcb-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; border: 1px solid #cbd5e1; border-radius: 10px; padding: 6px 10px; }
.dcb-row.low { border-color: #f59e0b; background: #fffbeb; }
.dcb-row small { color: #64748b; display: block; }
.dcb-row input { width: 84px; padding: 8px; font: inherit; font-size: 1.05rem; text-align: center; border-radius: 8px; border: 1px solid #94a3b8; }
.dcb-sum { font-size: .86rem; border-radius: 8px; padding: 6px 9px; background: #f1f5f9; color: #334155; }
.dcb-sum.ok { background: #dcfce7; color: #166534; } .dcb-sum.bad { background: #fee2e2; color: #991b1b; }
.dcb-l { display: block; margin-top: 10px; font-weight: 600; font-size: .92rem; }
.dcb-l b { color: #dc2626; } .dcb-l small { font-weight: 400; color: #64748b; }
.dcb-l input { display: block; width: 100%; box-sizing: border-box; margin-top: 4px; padding: 10px; font: inherit; border-radius: 10px; border: 1px solid #94a3b8; }
.dcb-err { margin-top: 8px; background: #fee2e2; color: #991b1b; border-radius: 8px; padding: 7px 10px; font-weight: 600; }
.dcb-err[hidden] { display: none; }
.dcb-mact { display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px; flex-wrap: wrap; }
@media (max-width: 640px) { .dcb-modal { padding: 0; } .dcb-box { border-radius: 0; min-height: 100%; } .dcb-act .dcb-btn { flex: 1 1 calc(50% - 6px); } }
@media print { .dcb { display: none !important; } }`;
    const css = document.createElement('style');
    css.textContent = CSS;
    document.head.appendChild(css);

    window.DamageCutBoard = { load, render, openReplace, get jobs() { return jobs; } };
    window.addEventListener('auth-ready', load);
    window.addEventListener('damage-report-saved', load);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
    setInterval(() => { if (!document.hidden && !document.getElementById('dcbModal') && !document.getElementById('dcbPick')) load(); }, 60000);
})();
