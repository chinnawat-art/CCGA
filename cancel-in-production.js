// ❌ ยกเลิกระหว่างผลิต (27/11/2569)
// ใช้กับใบ กำลังผลิต / รอ QC / ตรวจเสร็จรอจัดส่ง ที่ลูกค้ายกเลิก
// กติกาโรงงาน: จ่ายวัสดุให้ช่างแล้ว = ผลิตให้เสร็จก่อน แล้วค่อยยกเลิกเก็บเป็นสต็อกสำรอง
//   · กำลังผลิต + ยังไม่จ่ายวัสดุ → คืนวัสดุทั้งหมดเข้าสต็อก
//   · กำลังผลิต + จ่ายแล้ว → ยังยกเลิกไม่ได้ (บอกให้ผลิตให้เสร็จก่อน)
//   · ผลิตเสร็จแล้ว → เก็บเป็นสต็อกสำรอง หรือ ไม่เข้าสต็อก (ขนาดพิเศษ / บานเสีย)
// ฐานข้อมูลตัดสินเองและทำทุกอย่างในฟังก์ชันเดียว (rpc_cancel_in_production) — พลาดข้อไหน = ไม่บันทึกอะไรเลย
// 15/12/2569 🔁 ยกให้ใบอื่น: ผลิตเสร็จแล้ว → ยกให้ใบใหม่ SKU เดียวกันในคลิกเดียว (rpc_transfer_cancelled_to_order)
//   ใบนี้ยกเลิก · ใบที่เลือกไปรอ QC ตรวจ · ไม่ตัด/ไม่คืนวัสดุ · ใบที่กดเริ่มผลิตแล้ว (ยังไม่จ่าย) ย้อนกลับด้วยปุ่มย้อนกลับตัวเดิมก่อน
(function () {
    'use strict';

    let st = null;   // { db, order, data, onDone, log, label, busy, choice, reason }

    function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }
    function num(n) { return Number(n || 0).toLocaleString('th-TH'); }
    function panelLabel(t) {
        try { if (typeof PANEL_LABEL !== 'undefined' && PANEL_LABEL[t]) return PANEL_LABEL[t]; } catch (_) { /* ไม่มีก็ใช้ชื่อเดิม */ }
        return t;
    }

    function injectStyle() {
        if (document.getElementById('cipStyle')) return;
        const css = `
#cipModal .modal-content{max-width:600px}
#cipModal .cip-step{font-weight:600;color:var(--text);margin:.9rem 0 .45rem;font-size:.95rem}
#cipModal .cip-mode{display:flex;gap:.6rem;align-items:flex-start;padding:.65rem .8rem;border:1px solid var(--border);border-radius:10px;margin-bottom:.45rem;cursor:pointer;background:var(--input-bg)}
#cipModal .cip-mode input{margin-top:.25rem;flex:0 0 auto;width:18px;height:18px}
#cipModal .cip-mode.on{border-color:rgba(239,68,68,.55);box-shadow:0 0 0 1px rgba(239,68,68,.35)}
#cipModal .cip-mode.off{opacity:.55;cursor:not-allowed}
#cipModal .cip-mode b{display:block;color:var(--text)}
#cipModal .cip-mode small{color:var(--muted);font-size:.8rem}
#cipModal .cip-row{display:flex;gap:.6rem;align-items:center;justify-content:space-between;padding:.45rem .1rem;border-bottom:1px dashed var(--border)}
#cipModal .cip-name{flex:1 1 auto;min-width:0;font-size:.86rem;color:var(--text);line-height:1.35}
#cipModal .cip-name code{font-size:.72rem;color:var(--muted);word-break:break-all}
#cipModal .cip-qty{flex:0 0 auto;font-size:.86rem;font-weight:600;color:var(--status-success-text)}
#cipModal .cip-meta{font-size:.75rem;color:var(--muted)}
#cipModal .cip-note{font-size:.8rem;color:var(--muted);margin:.4rem 0}
#cipModal .cip-ok{font-size:.88rem;padding:.65rem .8rem;border-radius:8px;margin:.7rem 0;background:var(--status-success-bg);color:var(--status-success-text)}
#cipModal .cip-stop{font-size:.9rem;padding:.8rem .9rem;border-radius:10px;margin:.7rem 0;background:var(--status-pending-bg);color:var(--status-pending-text);line-height:1.55}
#cipModal .cip-warn{font-size:.82rem;padding:.55rem .75rem;border-radius:8px;margin:.6rem 0;background:var(--status-pending-bg);color:var(--status-pending-text)}
#cipModal .cip-sum{font-size:.86rem;padding:.6rem .8rem;border-radius:8px;margin:.8rem 0;background:var(--bg-card-strong,rgba(148,163,184,.08));color:var(--text)}
#cipModal .cip-check{display:flex;gap:.5rem;align-items:flex-start;font-size:.86rem;margin:.6rem 0;color:var(--text)}
#cipModal .cip-check input{width:18px;height:18px;margin-top:.15rem}
#cipModal details summary{cursor:pointer;font-size:.84rem;color:var(--text);margin:.3rem 0}
#cipModal .cip-flag{font-size:.88rem;padding:.7rem .85rem;border-radius:10px;margin:.7rem 0;background:#dc2626;color:#fff;line-height:1.5}
#cipModal .cip-flag small{display:block;opacity:.95;font-size:.78rem}
#cipModal .cip-flag-form{border:1px dashed rgba(220,38,38,.55);border-radius:10px;padding:.75rem .85rem;margin:.7rem 0}
#cipModal .cip-flag-form .cip-step{margin-top:0}
#cipModal .cip-flag-form .btn{margin-top:.55rem}
#cipModal .cip-mode.cip-to.on{border-color:rgba(2,132,199,.7);box-shadow:0 0 0 1px rgba(2,132,199,.45)}
#cipModal .cip-link{background:none;border:0;padding:.2rem 0;color:var(--muted);text-decoration:underline;font-size:.8rem;cursor:pointer}
@media (max-width:640px){
 #cipModal.modal-overlay{padding:.5rem}
 #cipModal .modal-content{padding:1.1rem;max-height:94vh}
 #cipModal .modal-actions{flex-direction:column-reverse}
 #cipModal .modal-actions .btn{width:100%}
}`;
        const el = document.createElement('style');
        el.id = 'cipStyle';
        el.textContent = css;
        document.head.appendChild(el);
    }

    function ensureModal() {
        injectStyle();
        let el = document.getElementById('cipModal');
        if (el) return el;
        el = document.createElement('div');
        el.id = 'cipModal';
        el.className = 'modal-overlay';
        el.style.display = 'none';
        el.innerHTML = '<div class="modal-content" role="dialog" aria-modal="true" aria-labelledby="cipTitle"></div>';
        document.body.appendChild(el);
        el.addEventListener('click', onClick);
        el.addEventListener('input', onInput);
        el.addEventListener('change', onInput);
        return el;
    }

    function box() { return document.querySelector('#cipModal .modal-content'); }

    function header() {
        const t = st && st.choice === 'transfer' ? '🔁 ยกให้ใบอื่น (ลูกค้ายกเลิก)' : '❌ ยกเลิกออเดอร์ระหว่างผลิต';
        return `<div class="modal-header">
            <h3 class="modal-heading-alert" id="cipTitle">${t}</h3>
            <button type="button" class="modal-close-btn" data-cip="close" aria-label="ปิด">✕</button>
        </div>`;
    }

    const closeOnly = '<div class="modal-actions"><button type="button" class="btn btn-outline" data-cip="close">ปิด</button></div>';

    async function open(order, opts) {
        if (!order || !opts || !opts.db) return;
        st = { db: opts.db, order, data: null, onDone: opts.onDone, log: opts.log || function () {}, label: opts.label || order.production_number || '-', busy: false, choice: '', reason: '',
            preset: opts.preset || '', canRevert: opts.canRevert === true, revertToPending: opts.revertToPending, xfer: null, toId: '' };
        const el = ensureModal();
        box().innerHTML = header() + '<div class="cip-note">⏳ กำลังตรวจใบนี้...</div>';
        el.style.display = 'flex';
        document.addEventListener('keydown', onKey);
        try {
            const { data, error } = await st.db.rpc('rpc_cancel_in_production_preview', { p_order_id: order.id });
            if (error) throw error;
            if (!st || st.order.id !== order.id) return;
            st.data = data || {};
            const d = st.data;
            const canBackup = !d.custom_size && !!(d.order && d.order.product_code);
            st.choice = d.mode === 'finished' ? (canBackup ? 'backup' : 'nostock') : '';
            // 🔁 ผลิตเสร็จแล้ว → ดูว่ามีใบ SKU เดียวกันรอผลิตไหม (ยกให้ใบอื่น)
            if (d.mode === 'finished') {
                try {
                    const { data: xd, error: xe } = await st.db.rpc('rpc_transfer_cancelled_preview', { p_from_order_id: order.id });
                    if (xe) throw xe;
                    if (!st || st.order.id !== order.id) return;
                    st.xfer = xd || null;
                } catch (xe) {
                    if (!st || st.order.id !== order.id) return;
                    st.xfer = { ok: false, why: 'โหลดรายการใบไม่สำเร็จ: ' + ((xe && xe.message) || xe), candidates: [] };
                }
                if (st.preset === 'transfer' && xferSelectable().length) {
                    st.choice = 'transfer';
                    autoPickTarget();
                }
            }
            st.reason = d.cancel_request_reason || '';   // ติดป้ายไว้แล้ว → ใช้เหตุผลเดิม
            render();
        } catch (e) {
            if (!st) return;
            box().innerHTML = header() + `<div class="modal-info-box">❌ โหลดไม่สำเร็จ: ${esc(e.message || e)}</div>${closeOnly}`;
        }
    }

    // 🔁 ใบที่รับได้ / เลือกได้ (ใบที่กดเริ่มผลิตแล้ว ต้องมีสิทธิ์ย้อนกลับ)
    function xferList() {
        const x = st && st.xfer;
        return x && x.ok && Array.isArray(x.candidates) ? x.candidates : [];
    }
    function xferSelectable() { return xferList().filter(c => !c.need_revert || st.canRevert); }
    function xferTarget() { return xferSelectable().find(c => c.id === st.toId) || null; }
    function autoPickTarget() {
        const s = xferSelectable();
        if (!xferTarget()) st.toId = s.length === 1 ? s[0].id : '';
    }
    function fmtDay(v) {
        const dt = new Date(v);
        return isNaN(dt.getTime()) ? '' : dt.toLocaleDateString('th-TH', { day: 'numeric', month: 'short' });
    }

    function orderBox(o, sets) {
        return `<div class="modal-info-box">เลขที่ผลิต <b>${esc(st.label)}</b> · ออเดอร์ ${esc(o.order_number || '-')}<br>
            ${esc(o.product_name || '')} <code>${esc(o.product_code || '')}</code> × ${num(sets)}<br>
            สถานะตอนนี้: <b>${esc(o.tracking_status || '-')}</b></div>`;
    }

    function render() {
        const d = st.data;
        const o = d.order || {};
        const items = Array.isArray(d.items) ? d.items : [];
        const dmg = Array.isArray(d.damaged_pending) ? d.damaged_pending : [];
        const panels = (Array.isArray(d.panels_used) ? d.panels_used : []).filter(p => Number(p && p.qty) > 0);
        const sets = Math.max(Number(o.quantity) || 1, 1);
        const mode = d.mode || (d.allowed ? 'finished' : 'not_allowed');

        // 🚫 ป้ายลูกค้ายกเลิก (ติดไว้แล้ว → แสดง + เอาออกได้)
        let flagHtml = '';
        if (d.cancel_requested_at) {
            const fd = new Date(d.cancel_requested_at);
            const when = isNaN(fd.getTime()) ? '' : `${fd.toLocaleDateString('th-TH')} ${fd.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}`;
            flagHtml = `<div class="cip-flag">🚫 <b>ติดป้ายลูกค้ายกเลิกไว้แล้ว — ห้ามแพ็กส่ง</b>
                <small>เหตุผล: ${esc(d.cancel_request_reason || '-')} · ${esc(d.cancel_requested_by || '')}${when ? ' · ' + when : ''}</small></div>
                <button type="button" class="cip-link" data-cip="unflag">↩ เอาป้ายออก (ลูกค้าเปลี่ยนใจ / ติดผิดใบ)</button>`;
        }

        if (mode === 'must_finish') {
            const flagForm = d.cancel_requested_at ? '' : `
                <div class="cip-flag-form">
                    <div class="cip-step">🚫 ติดป้าย "ลูกค้ายกเลิกแล้ว ห้ามแพ็ก" ไว้ก่อน</div>
                    <div class="cip-note">ทุกคนจะเห็นป้ายแดงบนการ์ดใบนี้ และระบบจะไม่ให้กด 🚚 ส่งแล้ว</div>
                    <input type="text" id="cipFlagReason" class="form-field" maxlength="300" placeholder="เหตุผล เช่น ลูกค้ายกเลิกใน Shopee" value="${esc(st.flagReason || '')}">
                    <button type="button" class="btn btn-danger-soft" data-cip="flag" id="cipFlagBtn" disabled>🚫 ติดป้าย ลูกค้ายกเลิกแล้ว ห้ามแพ็ก</button>
                </div>`;
            box().innerHTML = header() + orderBox(o, sets) + `
                <div class="cip-stop">🔧 <b>ใบนี้จ่ายวัสดุให้ช่างแล้ว — ตามกติกาโรงงานต้องผลิตให้เสร็จก่อน</b><br>
                    ผลิตเสร็จแล้ว (กด "ผลิตสำเร็จ") ค่อยกลับมากด ❌ ยกเลิก อีกครั้ง → ระบบจะเก็บบานเป็นสต็อกสำรองให้</div>
                ${flagHtml}${flagForm}${closeOnly}`;
            updateFlagBtn();
            return;
        }
        if (mode !== 'return_all' && mode !== 'finished') {
            box().innerHTML = header() + `<div class="modal-info-box">ใบนี้อยู่สถานะ "${esc(o.tracking_status || '-')}" — ยกเลิกแบบนี้ได้เฉพาะใบ กำลังผลิต / รอ QC / ตรวจเสร็จรอจัดส่ง</div>${closeOnly}`;
            return;
        }

        let body = '';
        let step = 1;
        if (mode === 'return_all') {
            const pcs = items.reduce((a, it) => a + (Number(it.qty) || 0), 0);
            const missing = items.filter(it => it.found === false);
            body += items.length
                ? `<div class="cip-ok">↩ ยังไม่ได้จ่ายวัสดุให้ช่าง — ระบบจะ <b>คืนวัสดุทั้งหมดเข้าสต็อก</b> ${num(items.length)} รายการ ${num(pcs)} ชิ้น และเอาออกจากหน้าเตรียมวัสดุ</div>
                   <details><summary>ดูรายการวัสดุที่คืน</summary>${items.map(it => `<div class="cip-row">
                        <div class="cip-name">${esc(it.name || it.code)}<br><code>${esc(it.code)}</code>
                            ${it.location ? `<div class="cip-meta">📍 ${esc(it.location)}</div>` : ''}</div>
                        <div class="cip-qty">+${num(it.qty)} ${esc(it.unit || 'ชิ้น')}</div></div>`).join('')}</details>`
                : '<div class="cip-ok">ใบนี้ไม่มีวัสดุที่ตัดค้างไว้ (เช่น ใช้สต็อกสำรอง) — ไม่มีวัสดุให้คืน ยกเลิกใบได้เลย</div>';
            if (missing.length) {
                body += `<div class="cip-warn">⚠️ วัสดุ ${esc(missing.map(it => it.code).join(', '))} ไม่พบในสต็อกแล้ว — ยกเลิกไม่ได้ ให้แจ้งผู้ดูแลระบบ</div>`;
            }
            if (panels.length) {
                // บานประเภทเดียวกันอาจมาจาก 2 SKU (ของตัวเอง + คู่ที่ต่างแค่มุ้ง) → รวมยอด · ระบบคืนเข้า SKU ที่หยิบมาเอง
                const byType = {};
                panels.forEach(p => { byType[p.type] = (byType[p.type] || 0) + Number(p.qty); });
                const txt = Object.keys(byType).map(t => `${panelLabel(t)} × ${num(byType[t])}`).join(' · ');
                body += `<label class="cip-check"><input type="checkbox" id="cipPanels"${st.panels === false ? '' : ' checked'}>
                    <span>คืนบานเก็บที่ใบนี้เบิกไป กลับเข้าสต๊อกบาน (${esc(txt)})<br><small class="cip-meta">ถ้าบานยังไม่ได้หยิบออกจากชั้น ให้ติ๊กไว้</small></span></label>`;
            }
        } else {
            const canBackup = !d.custom_size && !!o.product_code;
            const why = d.custom_size
                ? `งานขนาดพิเศษ ${esc(d.custom_width)} x ${esc(d.custom_height)} ซม. — ขนาดไม่ตรง SKU เก็บเป็นสต็อกสำรองไม่ได้`
                : 'ใบนี้ไม่มีรหัสสินค้า';
            const opt = (k, icon, title, sub, disabled) => `<label class="cip-mode${st.choice === k ? ' on' : ''}${disabled ? ' off' : ''}">
                <input type="radio" name="cipChoice" value="${k}"${st.choice === k ? ' checked' : ''}${disabled ? ' disabled' : ''}>
                <span><b>${icon} ${esc(title)}</b><small>${sub}</small></span></label>`;
            body += `<div class="cip-step">${step++}. บานที่ผลิตเสร็จแล้ว เอาไปไหน <span style="color:#ef4444">*</span></div>`
                + opt('backup', '📦', `เก็บเป็นสต็อกสำรอง ${num(sets)} ชุด`,
                    canBackup ? 'ออเดอร์ SKU เดียวกันครั้งหน้าดึงไปใช้ได้ · ไม่คืนวัสดุ ไม่ตัดวัสดุซ้ำ' : why, !canBackup)
                + opt('nostock', '🗑️', 'ไม่เข้าสต็อก', 'ใช้กับงานขนาดพิเศษ หรือบานเสียใช้ต่อไม่ได้ · ไม่คืนวัสดุ', false);
            // 🔁 ยกให้ใบอื่น (15/12/2569)
            const xf = st.xfer || {};
            const xl = xferList();
            const xs = xferSelectable();
            const xsub = !xf.ok ? esc(xf.why || 'ยกให้ใบอื่นไม่ได้')
                : (xl.length ? `มีใบ SKU เดียวกันรอผลิต ${num(xl.length)} ใบ · ใบนี้ยกเลิก · ใบที่เลือกไปรอ QC ตรวจ · ไม่ตัดวัสดุ ไม่คืนวัสดุ`
                    : 'ตอนนี้ไม่มีใบ SKU เดียวกันที่รอผลิต');
            body += opt('transfer', '🔁', 'ยกให้ใบอื่น (SKU เดียวกัน)', xsub, !xs.length);
            if (st.choice === 'transfer') {
                body += `<div class="cip-step">${step++}. ยกให้ใบไหน <span style="color:#ef4444">*</span></div>`
                    + xl.map(c => {
                        const dis = !!c.need_revert && !st.canRevert;
                        const ship = c.ship_by_date ? ` · ส่งภายใน ${esc(fmtDay(c.ship_by_date))}` : '';
                        const sub = c.need_revert
                            ? (dis ? '🔨 กดเริ่มผลิตไปแล้ว — ให้คนที่มีสิทธิ์ ↩ ย้อนกลับ ย้อนใบนี้เป็นรอผลิตก่อน'
                                : '🔨 กดเริ่มผลิตไปแล้ว (ยังไม่จ่ายวัสดุ) — ระบบจะย้อนกลับเป็นรอผลิตให้ก่อน (คืนวัสดุ)')
                            : '⏳ รอผลิต';
                        return `<label class="cip-mode cip-to${st.toId === c.id ? ' on' : ''}${dis ? ' off' : ''}">
                            <input type="radio" name="cipTo" value="${esc(c.id)}"${st.toId === c.id ? ' checked' : ''}${dis ? ' disabled' : ''}>
                            <span><b>เลขที่ผลิต ${esc(c.production_number || '-')} · ออเดอร์ ${esc(c.order_number || '-')}</b>
                            <small>${esc(c.platform || '-')} · ${num(c.quantity)} ชุด${ship} · ${sub}</small></span></label>`;
                    }).join('')
                    + (Number(xf.hidden_dispatched) > 0
                        ? `<div class="cip-note">มีอีก ${num(xf.hidden_dispatched)} ใบ SKU เดียวกันที่จ่ายวัสดุให้ช่างแล้ว — ไม่ขึ้นให้เลือก (ให้ผลิตใบนั้นต่อ)</div>` : '');
            }
        }

        if (dmg.length) {
            body += `<div class="cip-warn">⚠️ มีคำขอวัสดุเสียที่ยังไม่ได้จ่าย ${dmg.length} รายการ (${esc(dmg.map(x => `${x.item} × ${x.qty}`).join(', '))}) — ระบบจะคืนชิ้นทดแทนเข้าสต็อกและยกเลิกคำขอให้เอง</div>`;
        }

        box().innerHTML = header() + orderBox(o, sets) + flagHtml + body + `
            <div class="cip-step">${step}. เหตุผล <span style="color:#ef4444">*</span></div>
            <input type="text" id="cipReason" class="form-field" maxlength="300" placeholder="เช่น ลูกค้ายกเลิกใน Shopee" value="${esc(st.reason)}">
            <div class="cip-sum" id="cipSum"></div>
            <div class="modal-actions">
                <button type="button" class="btn btn-outline" data-cip="close">ปิด</button>
                <button type="button" class="btn btn-danger-soft" data-cip="submit" id="cipSubmit" disabled>${submitLabel()}</button>
            </div>`;
        updateSummary();
    }

    function submitLabel() {
        return st && st.choice === 'transfer' ? '🔁 ยืนยันยกให้ใบนี้' : '❌ ยืนยันยกเลิกออเดอร์';
    }

    // อ่านค่าจากหน้าต่าง → ตรวจครบไหม
    function readForm() {
        const d = st.data;
        const items = Array.isArray(d.items) ? d.items : [];
        const reasonEl = document.getElementById('cipReason');
        const pc = document.getElementById('cipPanels');
        return {
            mode: d.mode,
            choice: st.choice,
            reason: reasonEl ? reasonEl.value.trim() : '',
            panels: !!(pc && pc.checked),
            retN: items.length,
            retPcs: items.reduce((a, it) => a + (Number(it.qty) || 0), 0),
            missingStock: items.some(it => it.found === false)
        };
    }

    function outcomeText(f) {
        const sets = Math.max(Number(st.data.order && st.data.order.quantity) || 1, 1);
        const dmgN = (st.data.damaged_pending || []).length;
        let txt;
        if (f.mode === 'return_all') {
            txt = f.retN ? `คืนวัสดุเข้าสต็อก ${num(f.retPcs)} ชิ้น (${num(f.retN)} รายการ)` : 'ไม่มีวัสดุให้คืน';
            if (f.panels) txt += ' · คืนบานเก็บเข้าสต๊อกบาน';
        } else if (f.choice === 'transfer') {
            const t = xferTarget();
            if (!t) {
                txt = 'ยกให้ใบอื่น — ยังไม่ได้เลือกใบ';
            } else {
                const pn = t.production_number || '-';
                const left = sets - Math.max(Number(t.quantity) || 1, 1);
                txt = `ยกให้ใบ ${pn} (${num(t.quantity)} ชุด) · ใบนี้ → ยกเลิก · ใบ ${pn} → รอ QC ตรวจ · ไม่ตัดวัสดุ ไม่คืนวัสดุ`
                    + (left > 0 ? ` · เหลือเก็บสต็อกสำรอง ${num(left)} ชุด` : '')
                    + (t.need_revert ? ` · ย้อนใบ ${pn} กลับเป็นรอผลิตก่อน (คืนวัสดุ)` : '');
            }
        } else if (f.choice === 'backup') {
            txt = `เก็บเป็นสต็อกสำรอง ${num(sets)} ชุด · ไม่คืนวัสดุ`;
        } else {
            txt = 'ไม่เข้าสต็อก · ไม่คืนวัสดุ';
        }
        if (dmgN) txt += ` · คืนวัสดุเสียที่ยังไม่จ่าย ${dmgN} รายการ`;
        return txt;
    }

    function updateSummary() {
        const sumEl = document.getElementById('cipSum');
        const btn = document.getElementById('cipSubmit');
        if (!sumEl || !btn) return;
        const f = readForm();
        let warn = '';
        if (f.mode === 'finished' && !f.choice) warn = 'เลือกข้อ 1 ก่อน';
        else if (f.mode === 'finished' && f.choice === 'transfer' && !xferTarget()) warn = 'เลือกใบที่จะยกให้ก่อน';
        else if (f.mode === 'return_all' && f.missingStock) warn = 'มีวัสดุที่ไม่พบในสต็อก ยกเลิกไม่ได้';
        else if (f.reason.length < 3) warn = 'ใส่เหตุผลอย่างน้อย 3 ตัวอักษร';
        sumEl.innerHTML = esc(outcomeText(f)) + (warn ? `<br><span style="color:#f59e0b">⚠️ ${esc(warn)}</span>` : '');
        btn.disabled = !!warn || st.busy;
    }

    function onClick(e) {
        if (!st) return;
        // แตะพื้นหลังไม่ปิด (กันเหตุผลที่พิมพ์ไว้หาย) — ปิดด้วยปุ่ม ✕ / ปิด / Esc
        const b = e.target.closest('[data-cip]');
        if (!b) return;
        const a = b.dataset.cip;
        if (a === 'close') { if (!st.busy) close(); return; }
        if (a === 'submit') submit();
        if (a === 'flag') flag(b);
        if (a === 'unflag') unflag(b);
    }

    function updateFlagBtn() {
        const inp = document.getElementById('cipFlagReason');
        const btn = document.getElementById('cipFlagBtn');
        if (inp && btn) btn.disabled = st.busy || inp.value.trim().length < 3;
    }

    // รันคำสั่งฐานข้อมูลแบบสั้น (ติด/เอาป้ายออก) → ปิดหน้าต่าง + โหลดใหม่ · พลาด = แจ้งแล้วอยู่หน้าต่างเดิม
    async function quickRpc(btn, fn, args, okMsg) {
        if (!st || st.busy) return;
        st.busy = true;
        const old = btn.textContent;
        btn.disabled = true;
        btn.textContent = '⏳ กำลังบันทึก...';
        try {
            const { error } = await st.db.rpc(fn, args);
            if (error) throw error;
            st.log(okMsg, 'success');
            const done = st.onDone;
            st.busy = false;
            close();
            if (typeof done === 'function') await done({});
        } catch (e) {
            st.busy = false;
            const msg = (e && e.message) ? e.message : String(e);
            st.log('บันทึกไม่สำเร็จ: ' + msg, 'error');
            alert('❌ บันทึกไม่สำเร็จ: ' + msg + '\n\nยังไม่ได้บันทึกอะไร');
            btn.textContent = old;
            btn.disabled = false;
            updateFlagBtn();
        }
    }

    function flag(btn) {
        const inp = document.getElementById('cipFlagReason');
        const reason = inp ? inp.value.trim() : '';
        if (reason.length < 3) { updateFlagBtn(); return; }
        quickRpc(btn, 'rpc_flag_customer_cancel', { p_order_id: st.order.id, p_reason: reason },
            `🚫 ติดป้ายลูกค้ายกเลิก ห้ามแพ็ก ${st.label} (${st.order.order_number || st.order.id})`);
    }

    function unflag(btn) {
        if (!confirm(`เอาป้าย "ลูกค้ายกเลิกแล้ว ห้ามแพ็ก" ออกจากใบ ${st.label}?\n\nใบนี้จะกลับมาแพ็กส่งได้ตามปกติ`)) return;
        quickRpc(btn, 'rpc_unflag_customer_cancel', { p_order_id: st.order.id },
            `↩ เอาป้ายลูกค้ายกเลิกออก ${st.label} (${st.order.order_number || st.order.id})`);
    }

    function onInput(e) {
        if (!st || !st.data) return;
        if (e.target.id === 'cipFlagReason') { st.flagReason = e.target.value; updateFlagBtn(); return; }
        if (e.target.name === 'cipTo') {
            const r = document.getElementById('cipReason');
            if (r) st.reason = r.value;
            st.toId = e.target.value;
            render();
            const r2 = document.getElementById('cipReason');
            if (r2 && !r2.value) r2.focus();
            return;
        }
        if (e.target.name === 'cipChoice') {
            const r = document.getElementById('cipReason');
            if (r) st.reason = r.value;
            st.choice = e.target.value;
            if (st.choice === 'transfer') autoPickTarget();
            render();
            const r2 = document.getElementById('cipReason');
            if (r2 && !r2.value) r2.focus();
            return;
        }
        if (e.target.id === 'cipPanels') st.panels = e.target.checked;
        updateSummary();
    }

    function onKey(e) {
        if (e.key === 'Escape' && st && !st.busy) close();
    }

    async function submit() {
        if (!st || st.busy) return;
        const f = readForm();
        const btn = document.getElementById('cipSubmit');
        if (!btn || btn.disabled) { updateSummary(); return; }
        if (f.mode === 'finished' && f.choice === 'transfer') { await submitTransfer(f, btn); return; }
        const o = st.data.order || {};
        const ok = confirm(`ยืนยันยกเลิกออเดอร์\n\nเลขที่ผลิต: ${st.label}\nออเดอร์: ${o.order_number || '-'}\n${outcomeText(f)}\nเหตุผล: ${f.reason}\n\nยกเลิกแล้วย้อนกลับไม่ได้`);
        if (!ok) return;

        st.busy = true;
        btn.disabled = true;
        btn.textContent = '⏳ กำลังบันทึก...';
        const order = st.order;
        try {
            const { data, error } = await st.db.rpc('rpc_cancel_in_production', {
                p_order_id: order.id,
                p_reason: f.reason,
                p_keep_backup: f.mode === 'finished' && f.choice === 'backup',
                p_return_panels: f.mode === 'return_all' && f.panels
            });
            if (error) throw error;
            const r = data || {};
            const parts = [];
            if (Number(r.returned_pcs) > 0) parts.push(`คืนวัสดุ ${num(r.returned_pcs)} ชิ้น`);
            if (Number(r.damaged_returned) > 0) parts.push(`คืนวัสดุเสียที่ยังไม่จ่าย ${num(r.damaged_returned)} รายการ`);
            if (Number(r.panels_returned) > 0) parts.push(`คืนบานเก็บ ${num(r.panels_returned)} บาน`);
            if (Number(r.backup_qty) > 0) parts.push(`เก็บสต็อกสำรอง ${num(r.backup_qty)} ชุด`);
            st.log(`❌ ยกเลิกระหว่างผลิต ${st.label} (${order.order_number || order.id})${parts.length ? ' · ' + parts.join(' · ') : ''}`, 'success');
            const done = st.onDone;
            st.busy = false;
            close();
            if (typeof done === 'function') await done(r);
        } catch (e) {
            st.busy = false;
            const msg = (e && e.message) ? e.message : String(e);
            st.log('ยกเลิกไม่สำเร็จ: ' + msg, 'error');
            alert('❌ ยกเลิกไม่สำเร็จ: ' + msg + '\n\nยังไม่ได้บันทึกอะไร');
            btn.textContent = '❌ ยืนยันยกเลิกออเดอร์';
            updateSummary();
        }
    }

    // 🔁 ยกให้ใบอื่น — ใบรับที่กดเริ่มผลิตแล้ว ย้อนกลับเป็นรอผลิตก่อน (ปุ่มย้อนกลับตัวเดิม) แล้วฐานข้อมูลยกให้ในครั้งเดียว
    async function submitTransfer(f, btn) {
        const t = xferTarget();
        if (!t) { updateSummary(); return; }
        const o = st.data.order || {};
        const pn = t.production_number || '-';
        const ok = confirm(`ยืนยันยกให้ใบอื่น\n\nจาก: เลขที่ผลิต ${st.label} (ออเดอร์ ${o.order_number || '-'}) → ยกเลิก\nให้: เลขที่ผลิต ${pn} (ออเดอร์ ${t.order_number || '-'}) → ไปรอ QC ตรวจ\n`
            + (t.need_revert ? `\n⚠️ ใบ ${pn} กดเริ่มผลิตไปแล้ว — ระบบจะย้อนกลับเป็นรอผลิตก่อน (คืนวัสดุ) แล้วค่อยยกให้\n` : '')
            + `\nไม่ตัดวัสดุ · ไม่คืนวัสดุ\nเหตุผล: ${f.reason}\n\nยกแล้วย้อนกลับไม่ได้`);
        if (!ok) return;

        st.busy = true;
        btn.disabled = true;
        btn.textContent = '⏳ กำลังบันทึก...';
        const order = st.order;
        const label = st.label;
        let reverted = false;
        try {
            if (t.need_revert) {
                if (typeof st.revertToPending !== 'function') throw new Error(`หน้านี้ย้อนใบให้ไม่ได้ — กด ↩ ย้อนกลับ ที่การ์ดใบ ${pn} ก่อน`);
                reverted = await st.revertToPending(t.id);
                if (!st) return;
                if (!reverted) throw new Error(`ยังไม่ได้ย้อนใบ ${pn} กลับเป็นรอผลิต`);
                t.need_revert = false;   // ย้อนแล้ว · กดยกอีกครั้งไม่ต้องย้อนซ้ำ
            }
            const { data, error } = await st.db.rpc('rpc_transfer_cancelled_to_order', {
                p_from_order_id: order.id,
                p_to_order_id: t.id,
                p_reason: f.reason
            });
            if (error) throw error;
            const r = data || {};
            st.log(`🔁 ยกใบ ${label} (${order.order_number || order.id}) ให้ใบ ${r.to_production_number || pn} ${num(r.qty || t.quantity)} ชุด · ใบ ${r.to_production_number || pn} ไปรอ QC ตรวจ`
                + (Number(r.left_in_backup) > 0 ? ` · เหลือเก็บสต็อกสำรอง ${num(r.left_in_backup)} ชุด` : ''), 'success');
            const done = st.onDone;
            st.busy = false;
            close();
            if (typeof done === 'function') await done(r);
        } catch (e) {
            if (!st) return;
            st.busy = false;
            const msg = (e && e.message) ? e.message : String(e);
            st.log('ยกให้ใบอื่นไม่สำเร็จ: ' + msg, 'error');
            alert('❌ ยกให้ใบอื่นไม่สำเร็จ: ' + msg + (reverted
                ? `\n\nใบ ${pn} ย้อนกลับเป็นรอผลิตแล้ว (คืนวัสดุแล้ว) แต่ยังไม่ได้ยกให้ — กดยืนยันอีกครั้งได้`
                : '\n\nยังไม่ได้บันทึกอะไร'));
            btn.textContent = submitLabel();
            updateSummary();
        }
    }

    function close() {
        const el = document.getElementById('cipModal');
        if (el) el.style.display = 'none';
        document.removeEventListener('keydown', onKey);
        st = null;
    }

    window.CancelInProduction = { open, close };
})();
