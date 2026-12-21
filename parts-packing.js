// 📦 วัสดุแพ็ก เบิกให้แผนกแพ็ก + สถิติการใช้ — แท็บในหน้า 🔩 อะไหล่ QC (เจ้าของสั่ง 20/12/2569)
//   กระดาษคราฟปะหน้า · แรปใส · กระดาษหุ้มขอบ · กระดาษฉากแข็ง · สายรัดพลาสติก
//   กด 📤 เบิก = ระบบตัดยอดคลังให้เอง (ไม่ต้องลดยอดที่หน้าคลังวัสดุ)
//   ช่วงจากเบิกครั้งนี้ → ครั้งถัดไป = 1 ม้วนอยู่ได้กี่วัน · แพ็กได้กี่ชุด (ชุด = ใบงานที่ผลิตเสร็จ ทุกแบบ)
//   ทุนต่อชุด CEO ดูที่หน้า 🧮 ต้นทุน (แท็บนี้ไม่มีตัวเลขเงิน)
//   ใช้ตัวช่วยของหน้า parts.html (db, openModal, closeModal, runModal, esc, n, toast, fmtDate, fmtTime, uuid, nameField, readName ฯลฯ)
(function () {
    'use strict';
    const DAY = 864e5;
    const ICON = { 'PK-KRAFT': '📜', 'PK-WRAP': '🎞️', 'PK-EDGE': '📏', 'PK-CORNER': '📐', 'PK-STRAP': '🎗️', 'PK-TAPE': '🩹', 'PK-FRAGILE': '⚠️', 'PK-BUBBLE': '🫧', 'PK-FOAM': '🧽' };
    let S = { loading: false, err: '', items: [], issues: [], canIssue: false, canSet: false, at: 0 };
    let open = new Set();          // การ์ดที่เปิดดูประวัติ
    let timer = null;

    // ── ตัวช่วย ──
    function num(v, d) { const x = Number(v) || 0; return x.toLocaleString('th-TH', { maximumFractionDigits: d == null ? 1 : d, minimumFractionDigits: 0 }); }
    function daysText(d) { return d < 1 ? Math.max(1, Math.round(d * 24)) + ' ชม.' : num(d, 1) + ' วัน'; }
    function dateShort(t) { return new Date(t).toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' }); }
    function itemOf(id) { return S.items.find(i => i.item_id === id) || null; }
    function errBox(msg) { const el = document.getElementById('pkErr'); if (el) el.textContent = msg || ''; if (msg) toast('❌ ' + msg, 5000); }

    // ── โหลด ──
    async function load() {
        if (typeof db === 'undefined' || !db || S.loading) return;
        S.loading = true;
        try {
            const { data, error } = await db.rpc('rpc_pack_boot');
            if (error) throw error;
            const d = data || {};
            S = { loading: false, err: '', items: Array.isArray(d.items) ? d.items : [], issues: Array.isArray(d.issues) ? d.issues : [],
                  canIssue: d.can_issue === true, canSet: d.can_set === true, at: Date.now() };
        } catch (e) {
            const msg = String(e && e.message || e);
            S.err = /rpc_pack_boot|pack_|does not exist|schema cache|Could not find/i.test(msg)
                ? 'ฐานข้อมูลยังไม่มีระบบวัสดุแพ็ก (ต้องรัน SQL ก่อน)' : 'โหลดไม่ได้: ' + msg;
        }
        S.loading = false;
        render();
        clearInterval(timer);   // อยู่แท็บนี้ → ดึงใหม่ทุก 2 นาที (งานผลิตเสร็จเพิ่มตลอดวัน)
        timer = setInterval(() => { if (!document.hidden && typeof tab !== 'undefined' && tab === 'pack') load(); }, 120000);
    }

    // ── สถิติของแต่ละรายการ ──
    function stats(it) {
        const all = S.issues.filter(x => x.item_id === it.item_id)
            .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
        const now = Date.now();
        const periods = all.filter(x => !x.voided_at).map(x => ({
            issue: x, closed: !!x.next_at, s: Number(x.sets) || 0, units: Number(x.qty) || 0,
            days: ((x.next_at ? new Date(x.next_at).getTime() : now) - new Date(x.created_at).getTime()) / DAY
        }));
        const closed = periods.filter(p => p.closed).slice(-6);      // 6 ครั้งล่าสุดที่ใช้หมดแล้ว
        let learn = null;
        if (closed.length) {
            const U = closed.reduce((t, p) => t + p.units, 0), D = closed.reduce((t, p) => t + p.days, 0), St = closed.reduce((t, p) => t + p.s, 0);
            learn = { n: closed.length, daysPerUnit: U ? D / U : null, sPerUnit: U ? St / U : null };
        }
        const cur = periods.length && !periods[periods.length - 1].closed ? periods[periods.length - 1] : null;
        let est = null;
        if (cur && learn && learn.sPerUnit > 0) {
            const used = cur.s / learn.sPerUnit, left = cur.units - used;
            const perDay = cur.days >= 1 && used > 0 ? used / cur.days : (learn.daysPerUnit ? 1 / learn.daysPerUnit : null);
            const daysLeft = perDay && left > 0 ? left / perDay : null;
            est = { used, left, eta: daysLeft != null ? now + daysLeft * DAY : null };
        }
        return { all, periods, cur, learn, est };
    }

    // ── วาด ──
    function render() {
        const el = document.getElementById('pkBody');
        if (!el) return;
        if (S.err) { el.innerHTML = `<div class="empty">❌ ${esc(S.err)}</div>`; return; }
        if (!S.items.length) { el.innerHTML = '<div class="empty">' + (S.at ? 'ยังไม่ได้ตั้งวัสดุแพ็ก' : 'กำลังโหลด...') + '</div>'; return; }
        el.innerHTML = `<div class="meta" style="margin-bottom:10px;">แผนกแพ็กมาเอาของ → กด <b>📤 เบิก</b> (ลงชื่อคนจ่าย + คนรับ) ระบบตัดยอดคลังให้เอง ·
                ระบบนับว่า 1 ม้วนแพ็กได้กี่ชุด อยู่ได้กี่วัน จากงานที่ผลิตเสร็จจริง · ซื้อของเข้า = ฝ่ายสต็อกลงรับเข้าที่หน้าคลังวัสดุตามปกติ ·
                <span>อัปเดต ${esc(fmtTime(S.at))}</span>
                <button type="button" class="btn" data-act="pk-reload" style="padding:3px 9px; font-size:.78rem;">🔄</button></div>
            <div class="cs-grid">${S.items.map(renderCard).join('')}</div>`;
    }
    function renderCard(it) {
        const st = stats(it), u = it.unit || 'หน่วย', dq = Number(it.dq) || 1, stock = Number(it.stock) || 0;
        let cur = '';
        if (!st.cur) {
            cur = `<div class="cs-box">${st.all.length ? 'ไม่มีของที่กำลังใช้ (รายการล่าสุดถูกยกเลิก)' : 'ยังไม่เคยเบิก'} — กด <b>📤 เบิก</b> ระบบจะเริ่มนับวันให้</div>`;
        } else {
            const x = st.cur.issue, e = st.est;
            const frac = e ? Math.max(0, Math.min(1, e.used / Math.max(st.cur.units, 1))) : 0;
            cur = `<div class="cs-box">
                <div>📦 <b>ที่ใช้อยู่ตอนนี้</b> — เบิก ${esc(fmtDate(x.created_at))} · <b>${n(x.qty)} ${esc(u)}</b> · รับโดย ${esc(x.receiver)}</div>
                <div>ผ่านมา <b>${daysText(st.cur.days)}</b> · แพ็กไป <b class="cs-big">${num(st.cur.s, 0)}</b> ชุด</div>
                ${e ? `<div class="cs-bar${frac >= .85 ? ' hot' : frac >= .6 ? ' warm' : ''}"><i style="width:${(frac * 100).toFixed(0)}%"></i></div>
                    <div>ใช้ไปประมาณ <b>${num(e.used, 1)}</b> / ${n(st.cur.units)} ${esc(u)} ·
                        ${e.left > 0 ? `เหลือประมาณ <b>${num(e.left, 1)}</b> ${esc(u)}${e.eta ? ` · น่าจะหมดราว <b>${esc(dateShort(e.eta))}</b>` : ''}`
                                     : '<b style="color:#dc2626">น่าจะใกล้หมดแล้ว — เตรียมเบิกใหม่</b>'}</div>
                    <div class="meta">ประมาณจากจำนวนชุดเฉลี่ยต่อ${esc(u)}ของครั้งก่อน ๆ</div>`
                  : `<div class="meta">ยังบอกไม่ได้ว่าเหลือเท่าไหร่ — รอใช้หมดครั้งแรก (เบิกครั้งถัดไป ระบบคิดให้เอง)</div>`}
            </div>`;
        }
        let learn = '';
        if (st.learn) {
            const L = st.learn;
            // ของชิ้นเล็ก (ฉากแข็ง) 1 ชุดใช้หลายชิ้น → บอกเป็น "1 ชุดใช้กี่ชิ้น" อ่านง่ายกว่า "1 ชิ้นได้ 0.3 ชุด"
            const per = L.sPerUnit > 0 && L.sPerUnit < 1
                ? `1 ชุดใช้ประมาณ <b>${num(1 / L.sPerUnit, 1)}</b> ${esc(u)}`
                : `1 ${esc(u)}แพ็กได้ <b>${num(L.sPerUnit, 1)}</b> ชุด · อยู่ได้ประมาณ <b>${num(L.daysPerUnit, 1)} วัน</b>`;
            learn = `<div class="cs-box learn">📈 <b>เฉลี่ยจาก ${n(L.n)} ครั้งที่ใช้หมดแล้ว</b>: ${per}
                ${dq > 1 || L.sPerUnit < 1 ? ` · เบิกครั้งละ ${n(dq)} ${esc(u)} อยู่ได้ประมาณ <b>${num(L.daysPerUnit * dq, 1)} วัน</b>` : ''}</div>`;
        }
        const low = stock < dq || (it.reorder != null && stock <= Number(it.reorder));
        return `<div class="cs-card pk-card">
            <div class="cs-head">
                <div><div class="cs-title">${ICON[it.code] || '📦'} ${esc(it.name)}</div><div class="cs-item">ให้แผนกแพ็ก</div></div>
                <div class="cs-acts">
                    ${S.canIssue ? `<button type="button" class="btn btn-main" data-act="pk-issue" data-id="${esc(it.item_id)}">📤 เบิก ${n(dq)} ${esc(u)}</button>` : ''}
                    ${S.canSet ? `<button type="button" class="btn" data-act="pk-set" data-id="${esc(it.item_id)}" title="ตั้งยอดเบิกต่อครั้ง">⚙️</button>` : ''}
                </div>
            </div>
            <div class="meta">คลังเหลือ <b style="color:${low ? '#dc2626' : 'inherit'}">${n(stock)}</b> ${esc(u)} · เบิกครั้งละ ${n(dq)} ${esc(u)}${it.reorder != null ? ' · เตือนเมื่อเหลือ ' + n(it.reorder) : ''}</div>
            ${low ? `<div class="warn-box">ของในคลังใกล้หมด (${n(stock)} ${esc(u)}) — แจ้งฝ่ายสต็อกสั่งซื้อ / ลงรับเข้าที่หน้าคลังวัสดุ</div>` : ''}
            ${cur}${learn}
            ${st.all.length ? `<div style="margin-top:8px;"><button type="button" class="btn" data-act="pk-hist" data-id="${esc(it.item_id)}">📊 ประวัติเบิก (${n(st.all.length)}) ${open.has(it.item_id) ? '▴' : '▾'}</button></div>` : ''}
            ${open.has(it.item_id) ? renderHist(it, st) : ''}
        </div>`;
    }
    function renderHist(it, st) {
        const u = it.unit || 'หน่วย';
        const per = new Map(st.periods.map(p => [p.issue.id, p]));
        const inv = !!(st.learn && st.learn.sPerUnit > 0 && st.learn.sPerUnit < 1);   // ฉากแข็ง: โชว์ "ชิ้นต่อชุด" แทน
        const rows = st.all.slice().reverse().map(x => {
            const p = per.get(x.id);
            const canVoid = !x.voided_at && S.canIssue && Date.now() - new Date(x.created_at).getTime() < 7 * DAY;
            if (x.voided_at) {
                return `<tr class="void"><td>${esc(fmtDate(x.created_at))}</td><td class="n">${n(x.qty)}</td>
                    <td colspan="3">↩️ ยกเลิกแล้ว · ${esc(x.void_reason || '')} · ${esc(x.voided_by || '')}</td><td>${esc(x.dispatcher)} → ${esc(x.receiver)}</td><td></td></tr>`;
            }
            return `<tr><td>${esc(fmtDate(x.created_at))}</td><td class="n">${n(x.qty)}</td>
                <td class="n">${p ? (p.closed ? daysText(p.days) : 'กำลังใช้ (' + daysText(p.days) + ')') : '-'}</td>
                <td class="n">${p ? num(p.s, 0) : '-'}</td>
                <td class="n">${p && p.closed && p.units && (!inv || p.s) ? num(inv ? p.units / p.s : p.s / p.units, 1) : '-'}</td>
                <td>${esc(x.dispatcher)} → ${esc(x.receiver)}${x.note ? '<div class="meta">' + esc(x.note) + '</div>' : ''}</td>
                <td>${canVoid ? `<button type="button" class="btn btn-x" data-act="pk-void" data-id="${x.id}" style="padding:3px 8px; font-size:.78rem;">↩️ ยกเลิก</button>` : ''}</td></tr>`;
        }).join('');
        return `<div class="cs-wrap"><table class="cs-hist">
            <thead><tr><th>เบิกเมื่อ</th><th class="n">${esc(u)}</th><th class="n">อยู่ได้</th><th class="n">ชุดที่แพ็ก</th><th class="n">${inv ? esc(u) + 'ต่อชุด' : 'ชุดต่อ' + esc(u)}</th><th>จ่าย → รับ</th><th></th></tr></thead>
            <tbody>${rows}</tbody></table></div>
            <div class="meta">"อยู่ได้" = ตั้งแต่เบิกครั้งนั้นจนถึงเบิกครั้งถัดไป (ถือว่าของเดิมใช้หมดแล้ว) · ยกเลิกได้ภายใน 7 วัน (คืนยอดเข้าคลัง)</div>`;
    }

    // ── 📤 เบิกให้แผนกแพ็ก ──
    function askIssue(id) {
        const it = itemOf(id);
        if (!it) { load(); return; }
        if (!S.canIssue) { toast('บัญชีนี้ไม่มีสิทธิ์เบิก (ต้องมีสิทธิ์จ่ายอะไหล่ 🔩)'); return; }
        const u = it.unit || 'หน่วย', dq = Number(it.dq) || 1, stock = Number(it.stock) || 0;
        const st = stats(it), e = st.est;
        const early = e && st.cur && e.left > st.cur.units * 0.3
            ? `<div class="warn-box">ที่เบิกครั้งก่อน (${esc(fmtDate(st.cur.issue.created_at))}) น่าจะยังเหลือประมาณ <b>${num(e.left, 1)} ${esc(u)}</b> — ถ้าแผนกแพ็กยังไม่หมดจริง ไม่ต้องเบิก (ถ้าเบิก ระบบถือว่าของเดิมหมดแล้ว)</div>` : '';
        const ck = uuid();
        openModal('📤 เบิก' + it.name + ' ให้แผนกแพ็ก', `
            <div class="info-box">${ICON[it.code] || '📦'} <b>${esc(it.name)}</b> → แผนกแพ็ก
                <div class="meta">คลังเหลือ ${n(stock)} ${esc(u)} · ตั้งไว้ครั้งละ ${n(dq)} ${esc(u)}</div></div>
            ${early}
            <div class="dg-step"><div class="h">จำนวน (${esc(u)}) *</div>
                <div class="dg-qty"><button type="button" class="btn" id="pkMinus">−</button>
                    <input id="pkQty" type="number" inputmode="numeric" min="1" max="1000" value="${Math.min(dq, Math.max(stock, 1))}">
                    <button type="button" class="btn" id="pkPlus">＋</button></div></div>
            ${nameField('ชื่อคนจ่าย')}
            <div class="f"><label for="pkRecv">ชื่อคนรับ (แผนกแพ็ก) *</label><input id="pkRecv" type="text" maxlength="60" list="pkNames" placeholder="ชื่อเล่น" autocomplete="off"></div>
            <datalist id="pkNames">${recentNames().map(x => `<option value="${esc(x)}">`).join('')}</datalist>
            <div class="f"><label for="pkNote">หมายเหตุ</label><input id="pkNote" type="text" maxlength="200" placeholder="ไม่ใส่ก็ได้"></div>
            <div class="dg-err" id="pkErr"></div>`,
            '📤 เบิก', () => runModal(async () => {
                errBox('');
                const qty = intOf('pkQty');
                if (!Number.isInteger(qty) || qty < 1 || qty > 1000) { errBox('จำนวนต้องเป็นเลข 1–1,000'); return; }
                if (qty > stock) { errBox(`ในคลังมี ${n(stock)} ${u} ไม่พอเบิก ${n(qty)} ${u} — ให้ฝ่ายสต็อกลงรับเข้าก่อน`); return; }
                const name = readName();
                if (!name) return;
                const recv = (document.getElementById('pkRecv').value || '').trim();
                if (!recv) { errBox('กรุณาใส่ชื่อคนรับของแผนกแพ็ก'); document.getElementById('pkRecv').focus(); return; }
                const note = (document.getElementById('pkNote').value || '').trim();
                const { data, error } = await db.rpc('rpc_pack_issue', {
                    p_item_id: it.item_id, p_qty: qty, p_dispatcher: name, p_receiver: recv, p_note: note || null, p_client_key: ck
                });
                if (error) { errBox(error.message); return; }
                rememberName(recv);
                closeModal();
                toast(`✅ เบิก${it.name} ${n(qty)} ${u} ให้แผนกแพ็กแล้ว · คลังเหลือ ${n(data && data.stock_after)} ${u}`, 5000);
                load();
            }));
        const q = document.getElementById('pkQty');
        const step = d => { q.value = Math.min(1000, Math.max(1, (parseInt(q.value, 10) || 0) + d)); };
        document.getElementById('pkMinus').addEventListener('click', () => step(-1));
        document.getElementById('pkPlus').addEventListener('click', () => step(1));
        setTimeout(() => { const r = document.getElementById('mName'); if (r && r.value) document.getElementById('pkRecv').focus(); }, 80);
    }

    // ── ⚙️ ยอดเบิกต่อครั้ง ──
    function askSet(id) {
        const it = itemOf(id);
        if (!it) { load(); return; }
        const u = it.unit || 'หน่วย';
        openModal('⚙️ ' + it.name, `
            <div class="f"><label for="pkDq">เบิกครั้งละ (${esc(u)}) *</label><input id="pkDq" class="num-in" type="number" inputmode="numeric" min="1" max="1000" value="${Number(it.dq) || 1}"></div>
            <div class="meta">ตอนกดเบิกยังแก้จำนวนเองได้ทุกครั้ง · ยอดเตือนใกล้หมด / หน่วยนับ แก้ที่หน้าคลังวัสดุ</div>
            <div class="dg-err" id="pkErr"></div>`,
            'บันทึก', () => runModal(async () => {
                errBox('');
                const dq = intOf('pkDq');
                if (!Number.isInteger(dq) || dq < 1 || dq > 1000) { errBox('เบิกครั้งละต้องเป็นเลข 1–1,000'); return; }
                const { error } = await db.rpc('rpc_pack_set', { p_item_id: it.item_id, p_default_qty: dq });
                if (error) { errBox(error.message); return; }
                closeModal();
                toast('✅ บันทึกแล้ว');
                load();
            }));
    }

    // ── ↩️ ยกเลิกรายการที่เบิกผิด ──
    function askVoid(id) {
        const x = S.issues.find(i => String(i.id) === String(id));
        if (!x || x.voided_at) { load(); return; }
        const it = itemOf(x.item_id) || { name: '-' }, u = x.unit || it.unit || 'หน่วย';
        openModal('↩️ ยกเลิกรายการเบิก', `
            <div class="info-box">${esc(it.name)} · <b>${n(x.qty)} ${esc(u)}</b>
                <div class="meta">เบิกเมื่อ ${esc(fmtDate(x.created_at))} · ${esc(x.dispatcher)} → ${esc(x.receiver)}</div></div>
            <div class="meta" style="margin-top:8px;">ยอด ${n(x.qty)} ${esc(u)} คืนเข้าคลัง · ใช้เมื่อกดผิดเท่านั้น (ของยังไม่ได้ไปถึงแผนกแพ็ก)</div>
            <div class="f"><label for="pkWhy">เหตุผล *</label><input id="pkWhy" type="text" maxlength="200" placeholder="เช่น กดผิดรายการ / ใส่จำนวนผิด"></div>
            ${nameField('ชื่อคนยกเลิก')}
            <div class="dg-err" id="pkErr"></div>`,
            '↩️ ยกเลิกรายการ', () => runModal(async () => {
                errBox('');
                const why = (document.getElementById('pkWhy').value || '').trim();
                if (why.length < 3) { errBox('กรุณาพิมพ์เหตุผล (อย่างน้อย 3 ตัวอักษร)'); return; }
                const name = readName();
                if (!name) return;
                const { error } = await db.rpc('rpc_pack_void', { p_issue_id: x.id, p_reason: why, p_name: name });
                if (error) { errBox(error.message); return; }
                closeModal();
                toast('↩️ ยกเลิกแล้ว · คืน ' + n(x.qty) + ' ' + u + 'เข้าคลัง', 4000);
                load();
            }));
    }

    function act(b) {
        const a = b.dataset.act;
        if (busy) return;
        if (a === 'pk-issue') askIssue(b.dataset.id);
        if (a === 'pk-set') askSet(b.dataset.id);
        if (a === 'pk-void') askVoid(b.dataset.id);
        if (a === 'pk-reload') load();
        if (a === 'pk-hist') { const k = b.dataset.id; if (open.has(k)) open.delete(k); else open.add(k); render(); }
    }

    // สไตล์เฉพาะแท็บนี้ (การ์ด/กล่องใช้ของแท็บ 🧵 ร่วมกัน · เปลี่ยนแค่สีขอบ)
    const css = document.createElement('style');
    css.textContent = `.cs-card.pk-card { border-left-color:#b45309; } .pk-card .cs-item { color:#b45309; }`;
    document.head.appendChild(css);

    window.PK = { load, act };
})();
