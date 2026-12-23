// 🪟 ย้อนใบที่ใช้บานเก่าจากสต๊อกบาน → ถามก่อนว่าบานที่หยิบมา ดีหรือเสีย (เจ้าของสั่ง 23/12/2569)
//   ที่มา: ใบ 441/23 ย้อนเพราะบานที่หยิบมาเสีย แต่ระบบคืนเข้าสต๊อกบานเป็นของดี
//   ดี  → คืนเข้าสต๊อกบานเหมือนเดิม · เสีย → ไม่คืน + จดเหตุผลในประวัติสต๊อกบาน
//   คำตอบส่งเข้าฐานข้อมูลก่อนย้อน (rpc_panel_revert_mark) ตัวคืนบานอัตโนมัติอ่านแล้วทำเอง
(function () {
    'use strict';
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const CHIPS = ['กระจกแตก', 'กระจกเป็นรอย', 'เสา/ขวางเบี้ยว', 'ขนาดไม่ตรง'];

    function label(t) {
        try { if (typeof PANEL_LABEL !== 'undefined' && PANEL_LABEL[t]) return PANEL_LABEL[t]; } catch (_) { /* ไม่มีก็ใช้ชื่อเดิม */ }
        return t;
    }

    function injectStyle() {
        if (document.getElementById('praStyle')) return;
        const el = document.createElement('style');
        el.id = 'praStyle';
        el.textContent = `
.pra-modal .modal-content{max-width:520px}
.pra-modal .pra-sub{font-size:.86rem;color:var(--muted);margin:.2rem 0 .8rem;line-height:1.5}
.pra-modal .pra-row{border:1px solid var(--border);border-radius:12px;padding:.75rem .8rem;margin-bottom:.6rem;background:var(--input-bg)}
.pra-modal .pra-name{font-weight:600;color:var(--text);font-size:.95rem}
.pra-modal .pra-name small{display:block;font-weight:400;color:var(--muted);font-size:.75rem;word-break:break-all}
.pra-modal .pra-pick{display:flex;gap:.5rem;margin-top:.55rem}
.pra-modal .pra-pick button{flex:1 1 0;min-height:46px;border-radius:10px;border:1px solid var(--border);background:transparent;color:var(--text);font:inherit;font-weight:600;cursor:pointer}
.pra-modal .pra-pick button.good.on{background:#15803d;border-color:#15803d;color:#fff}
.pra-modal .pra-pick button.bad.on{background:#dc2626;border-color:#dc2626;color:#fff}
.pra-modal .pra-n{display:flex;gap:.5rem;align-items:center;margin-top:.55rem;font-size:.88rem;color:var(--text)}
.pra-modal input{font:inherit;font-size:1rem;padding:.6rem .7rem;border-radius:10px;border:1px solid var(--border);background:var(--input-bg);color:var(--text);box-sizing:border-box}
.pra-modal .pra-n input{width:84px;text-align:center}
.pra-modal .pra-why label{display:block;font-weight:600;color:var(--text);font-size:.9rem;margin:.8rem 0 .4rem}
.pra-modal .pra-why input{width:100%}
.pra-modal .pra-chips{display:flex;flex-wrap:wrap;gap:.4rem;margin-top:.45rem}
.pra-modal .pra-chips button{border:1px solid var(--border);background:transparent;color:var(--text);border-radius:999px;padding:.4rem .75rem;font:inherit;font-size:.82rem;cursor:pointer}
.pra-modal .pra-sum{font-size:.88rem;line-height:1.6;padding:.65rem .8rem;border-radius:10px;margin:.8rem 0 0;background:var(--bg-card-strong,rgba(148,163,184,.08));color:var(--text)}
.pra-modal .modal-actions .btn:disabled{opacity:.4;cursor:not-allowed;box-shadow:none}
.pra-modal .pra-err{font-size:.88rem;padding:.65rem .8rem;border-radius:10px;margin:.7rem 0 0;background:#dc2626;color:#fff}
@media (max-width:640px){
 .pra-modal.modal-overlay{padding:.5rem}
 .pra-modal .modal-content{padding:1.1rem;max-height:94vh}
 .pra-modal .modal-actions{flex-direction:column-reverse}
 .pra-modal .modal-actions .btn{width:100%}
}`;
        document.head.appendChild(el);
    }

    // คืน true = ย้อนต่อได้ (ไม่มีบานเก่า หรือตอบครบแล้ว) · false = ไม่ย้อน
    async function ask(db, order) {
        const { data, error } = await db.from('stock_orders').select('panels_used,product_code,production_number,order_number').eq('id', order.id).maybeSingle();
        if (error || !data) {
            alert('❌ เช็คบานเก่าของใบนี้ไม่สำเร็จ — ยังไม่ได้ย้อนกลับ ลองใหม่อีกครั้ง' + (error ? '\n' + error.message : ''));
            return false;
        }
        const by = new Map();      // บานประเภทเดียวกันจาก SKU เดียวกัน = แถวเดียว
        (Array.isArray(data.panels_used) ? data.panels_used : []).forEach(p => {
            const n = Number(p && p.qty) || 0;
            if (!p || !p.type || n <= 0) return;
            const sku = String(p.sku || '').trim() || data.product_code;
            const k = p.type + '|' + sku;
            const r = by.get(k) || { type: p.type, sku, qty: 0, pick: null, bad: 0 };
            r.qty += n;
            by.set(k, r);
        });
        const rows = [...by.values()];
        if (!rows.length) return true;
        injectStyle();

        return new Promise(resolve => {
            const el = document.createElement('div');
            el.className = 'modal-overlay pra-modal';
            el.style.display = 'flex';
            let why = '', busy = false, err = '';
            const badN = () => rows.reduce((s, r) => s + (r.pick === 'bad' ? r.bad : 0), 0);
            const allN = rows.reduce((s, r) => s + r.qty, 0);
            const ready = () => rows.every(r => r.pick === 'good' || (r.pick === 'bad' && r.bad >= 1 && r.bad <= r.qty)) && (badN() === 0 || why.trim().length >= 3);

            const done = ok => {
                document.removeEventListener('keydown', onKey, true);
                el.remove();
                resolve(ok);
            };
            const onKey = e => { if (e.key === 'Escape' && !busy) { e.stopPropagation(); done(false); } };

            const foot = () => {
                const b = badN(), missing = rows.some(r => !r.pick);
                const sum = missing ? 'กดตอบให้ครบทุกบานก่อน'
                    : (allN - b > 0 ? `✅ ดี ${allN - b} บาน → กลับเข้าสต๊อกบาน<br>` : '')
                    + (b > 0 ? `❌ เสีย ${b} บาน → ไม่คืนเข้าสต๊อกบาน (ไม่ต้องไปหักเองอีก)` : '');
                el.querySelector('.pra-sum').innerHTML = sum;
                el.querySelector('.pra-why').style.display = b > 0 ? '' : 'none';
                const e = el.querySelector('.pra-err');
                e.style.display = err ? '' : 'none';
                e.textContent = err;
                const go = el.querySelector('[data-pra="go"]');
                go.disabled = busy || !ready();
                go.textContent = busy ? '⏳ กำลังบันทึก...' : '↩ ยืนยันย้อนใบ';
                el.querySelector('.btn[data-pra="close"]').disabled = busy;
            };
            const paint = () => {
                rows.forEach((r, i) => {
                    const box = el.querySelector(`[data-row="${i}"]`);
                    const g = box.querySelector('.good'), b = box.querySelector('.bad');
                    g.classList.toggle('on', r.pick === 'good');
                    b.classList.toggle('on', r.pick === 'bad');
                    g.setAttribute('aria-pressed', r.pick === 'good');
                    b.setAttribute('aria-pressed', r.pick === 'bad');
                    const n = box.querySelector('.pra-n');
                    if (n) n.style.display = r.pick === 'bad' ? '' : 'none';
                });
                foot();
            };

            el.innerHTML = `<div class="modal-content" role="dialog" aria-modal="true" aria-labelledby="praTitle">
                <div class="modal-header">
                    <h3 class="modal-heading-alert" id="praTitle">🪟 บานเก่าที่หยิบมา ดีหรือเสีย?</h3>
                    <button type="button" class="modal-close-btn" data-pra="close" aria-label="ปิด">✕</button>
                </div>
                <div class="pra-sub">ใบเลขที่ผลิต ${esc(data.production_number || '-')} (#${esc(data.order_number || '-')}) หยิบบานจากสต๊อกบานไป ${allN} บาน — ดูบานจริงแล้วกดตอบ</div>
                ${rows.map((r, i) => `<div class="pra-row" data-row="${i}">
                    <div class="pra-name">${esc(label(r.type))} × ${r.qty}<small>${esc(r.sku)}</small></div>
                    <div class="pra-pick">
                        <button type="button" class="good" data-pra="good">✅ ดี ใช้ต่อได้</button>
                        <button type="button" class="bad" data-pra="bad">❌ เสีย</button>
                    </div>
                    ${r.qty > 1 ? `<div class="pra-n" style="display:none">เสีย <input type="number" inputmode="numeric" min="1" max="${r.qty}" value="${r.qty}" aria-label="จำนวนบานที่เสีย"> จาก ${r.qty} บาน</div>` : ''}
                </div>`).join('')}
                <div class="pra-why" style="display:none">
                    <label for="praWhy">เสียตรงไหน <span style="color:#ef4444">*</span></label>
                    <input type="text" id="praWhy" maxlength="200" autocomplete="off" placeholder="เช่น กระจกแตก">
                    <div class="pra-chips">${CHIPS.map(c => `<button type="button" data-pra="chip">${esc(c)}</button>`).join('')}</div>
                </div>
                <div class="pra-sum"></div>
                <div class="pra-err" style="display:none" role="alert"></div>
                <div class="modal-actions">
                    <button type="button" class="btn btn-outline" data-pra="close">ไม่ย้อนแล้ว</button>
                    <button type="button" class="btn btn-primary" data-pra="go">↩ ยืนยันย้อนใบ</button>
                </div>
            </div>`;

            el.addEventListener('input', e => {
                if (e.target.id === 'praWhy') why = e.target.value;
                else if (e.target.type === 'number') {
                    const r = rows[Number(e.target.closest('[data-row]').dataset.row)];
                    r.bad = /^\d+$/.test(e.target.value) ? Number(e.target.value) : 0;
                }
                err = '';
                foot();
            });
            el.addEventListener('click', async e => {
                const b = e.target.closest('[data-pra]');
                if (!b || busy) return;
                const act = b.dataset.pra;
                if (act === 'close') return done(false);
                if (act === 'chip') { why = b.textContent; el.querySelector('#praWhy').value = why; err = ''; return foot(); }
                if (act === 'good' || act === 'bad') {
                    const box = b.closest('[data-row]'), r = rows[Number(box.dataset.row)];
                    const inp = box.querySelector('input[type="number"]');
                    r.pick = act;
                    r.bad = act === 'bad' ? (inp ? Number(inp.value) || r.qty : r.qty) : 0;
                    if (inp && act === 'bad') inp.value = r.bad;
                    err = '';
                    return paint();
                }
                if (act !== 'go' || !ready()) return;
                busy = true; err = ''; foot();
                const broken = rows.filter(r => r.pick === 'bad').map(r => ({ type: r.type, sku: r.sku, qty: r.bad }));
                try {
                    const { error: e2 } = await db.rpc('rpc_panel_revert_mark', { p_order_id: order.id, p_broken: broken, p_reason: broken.length ? why.trim() : null });
                    if (e2) throw e2;
                    done(true);
                } catch (ex) {
                    busy = false;
                    err = 'บันทึกคำตอบไม่สำเร็จ — ยังไม่ได้ย้อนใบ: ' + (ex && ex.message || ex);
                    foot();
                }
            });
            document.addEventListener('keydown', onKey, true);
            document.body.appendChild(el);
            paint();
        });
    }

    window.PanelRevertAsk = { ask };
})();
