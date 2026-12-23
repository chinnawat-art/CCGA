// 🧵 ของเบิกให้แผนก + สถิติการใช้ — แท็บในหน้า 🔩 อะไหล่ QC
//   17/12/2569 ยาง/สักหลาด: แผนกได้ทีละกระสอบ (ยาง 30 ม้วน · สักหลาด ทีละม้วน · ปรับยอดต่อครั้งได้)
//     ช่วงจากเบิกครั้งนี้ → ครั้งถัดไป = 1 กระสอบอยู่ได้กี่วัน · ทำได้กี่ชุด · ใช้ไปกี่เมตร (คิดจากขนาดกระจก/กรอบมุ้ง/เส้นอลู)
//   21/12/2569 รีเวท · มุ้งไฟเบอร์ · ➕ เพิ่มของเอง (สกรู ฯลฯ) — "นับจำนวนงาน" ไม่คิดเมตร
//     แผนกหน้าต่าง = ชุดหน้าต่าง · ประตู = ชุดประตู · มุ้ง = บานมุ้ง · จัดเตรียม = ทุกชุด · หน่วยตามของ (กล่อง/ถุง/ม้วน)
//   23/12/2569 แผนก "ส่วนกลาง" (ใครมาเบิกก็ได้ เช่น ซิลิโคนใสติดลายบาน) — นับทุกชุด หรือเฉพาะชุดที่มีลาย เลือกใน ⚙️
//   ใช้ตัวช่วยของหน้า parts.html (db, openModal, closeModal, runModal, esc, n, toast, fmtDate, uuid, nameField, readName ฯลฯ)
(function () {
    'use strict';
    const CENTRAL = 'ส่วนกลาง';
    const DEPT_ORDER = ['หน้าต่าง', 'ประตู', 'มุ้ง', 'จัดเตรียม', CENTRAL];
    const ICON = { 'หน้าต่าง': '🪟', 'ประตู': '🚪', 'มุ้ง': '🕸️', 'จัดเตรียม': '📦', [CENTRAL]: '👥' };
    const UNIT_S = { glass: 'ชุด', net_spline: 'บานมุ้ง', net_side: 'บานมุ้ง', pile: 'ชุด' };
    const HOW = {
        glass: 'คิดเมตรจากเส้นรอบกระจกทุกแผ่นของงานที่เริ่มผลิต',
        net_spline: 'คิดเมตรจากรอบกรอบมุ้ง (กว้าง 2 + สูง 2 ต่อมุ้ง 1 บาน)',
        net_side: 'คิดเมตรจากด้านสูงข้างเดียวต่อมุ้ง 1 บาน',
        pile: 'คิดเมตรจากเส้นอลูที่ติดสักหลาด × จำนวนแถว'
    };
    const HOW_COUNT = {
        'หน้าต่าง': 'นับชุดหน้าต่างที่เริ่มผลิต',
        'ประตู': 'นับชุดประตูที่เริ่มผลิต',
        'มุ้ง': 'นับบานมุ้งที่ทำ (หน้าต่าง + ประตู)',
        'จัดเตรียม': 'นับทุกชุดที่เริ่มผลิต (หน้าต่าง + ประตู)',
        [CENTRAL]: 'นับทุกชุดที่เริ่มผลิต (หน้าต่าง + ประตู)'
    };
    const UNITS = ['กล่อง', 'ถุง', 'ม้วน', 'แพ็ก', 'ห่อ', 'ขวด', 'หลอด', 'กระป๋อง', 'ชิ้น', 'กิโล', 'ลัง'];
    const DAY = 864e5;
    let S = { loading: false, err: '', items: {}, cards: [], pile: [], issues: [], segs: [], cutIdx: new Map(), at: 0, central: false };
    let open = new Set();          // การ์ดที่เปิดดูประวัติ
    let fdept = '';                // กรองแผนก ('' = ทุกแผนก)
    let timer = null;

    // ── ตัวช่วย ──
    function num(v, d) { const x = Number(v) || 0; return x.toLocaleString('th-TH', { maximumFractionDigits: d == null ? 1 : d, minimumFractionDigits: 0 }); }
    function meters(m) { return m >= 100 ? num(m, 0) : num(m, 1); }
    function daysText(d) { return d < 1 ? Math.max(1, Math.round(d * 24)) + ' ชม.' : num(d, 1) + ' วัน'; }
    function dateShort(t) { return new Date(t).toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short' }); }
    function key(c) { return c.item_id + '|' + c.dept; }
    function cardOf(k) { return S.cards.find(c => key(c) === k) || null; }
    function pileOn() { return S.pile.length > 0; }
    function isCount(c) { return c.measure === 'count'; }
    function byPat(c) { return c.dept === CENTRAL && c.count_by === 'pattern'; }     // ส่วนกลาง: นับเฉพาะชุดที่มีลาย
    function U(c) { return c.unit || 'ม้วน'; }                                   // หน่วยเบิก: ม้วน / กล่อง / ถุง
    function lot(c) { return isCount(c) ? 'รอบเบิก' : 'กระสอบ'; }               // ยางมาเป็นกระสอบ · ของอื่นเรียก "รอบเบิก"
    function unitS(c) { return isCount(c) ? (c.dept === 'มุ้ง' ? 'บานมุ้ง' : byPat(c) ? 'ชุดที่มีลาย' : 'ชุด') : (UNIT_S[c.measure] || 'ชุด'); }
    function howText(c) { return byPat(c) ? 'นับเฉพาะชุดที่มีลาย ที่เริ่มผลิต (หน้าต่าง + ประตู)' : isCount(c) ? (HOW_COUNT[c.dept] || '') : (HOW[c.measure] || ''); }
    function hasM(c) { return !isCount(c) && (c.measure !== 'pile' || pileOn()); }   // คิดเมตรได้ไหม
    function errBox(msg) { const el = document.getElementById('csErr'); if (el) el.textContent = msg || ''; if (msg) toast('❌ ' + msg, 5000); }
    function needSql(msg) { return /consumable_add|consumable_item_set|consumable_remove|consumable_count_by|schema cache|Could not find/i.test(String(msg || '')); }

    // ── โหลด ──
    async function load() {
        if (typeof db === 'undefined' || !db || S.loading) return;
        S.loading = true;
        try {
            const since = new Date(Date.now() - 365 * DAY).toISOString();
            const [it, dp, pp, is] = await Promise.all([
                db.from('consumable_items').select('item_id, measure, roll_m, sort, stock_items(product_code, product_name, quantity, unit)'),
                db.from('consumable_depts').select('*'),      // * = ใช้ได้ทั้งก่อน/หลังรัน SQL ส่วนกลาง (ช่อง count_by)
                db.from('consumable_pile_parts').select('prefix, part, rows'),
                db.from('consumable_issues')
                    .select('id, item_id, dept, qty, dispatcher, receiver, note, stock_after, created_at, created_by, voided_at, voided_by, void_reason')
                    .gte('created_at', since).order('created_at', { ascending: false }).limit(1000)
            ]);
            for (const r of [it, dp, pp, is]) if (r.error) throw r.error;
            const items = {};
            (it.data || []).forEach(r => {
                const s = r.stock_items || {};
                items[r.item_id] = { item_id: r.item_id, measure: r.measure, roll_m: r.roll_m == null ? null : Number(r.roll_m), sort: r.sort || 0,
                                     code: s.product_code || '', name: s.product_name || '-', stock: Number(s.quantity) || 0, unit: s.unit || 'ม้วน' };
            });
            const cards = (dp.data || []).filter(d => items[d.item_id]).map(d => Object.assign({}, items[d.item_id], { dept: d.dept, dq: Number(d.default_qty) || 1, count_by: d.count_by || 'all' }))
                .sort((a, b) => (DEPT_ORDER.indexOf(a.dept) - DEPT_ORDER.indexOf(b.dept)) || (a.sort - b.sort));
            const issues = is.data || [];
            // เวลาเบิก (ไม่นับที่ยกเลิก) = จุดแบ่งช่วง · ใหม่สุด 400 ครั้ง · ฐานข้อมูลเรียงซ้ำให้แบบเดียวกัน
            const cuts = [...new Set(issues.filter(x => !x.voided_at).map(x => x.created_at))]
                .sort((a, b) => new Date(a) - new Date(b)).slice(-400);
            let segs = [];
            if (cuts.length) {
                const u = await db.rpc('rpc_consumable_usage', { p_cuts: cuts });
                if (u.error) throw u.error;
                segs = Array.isArray(u.data) ? u.data : [];
            }
            S = { loading: false, err: '', items, cards, pile: pp.data || [], issues, segs,
                  cutIdx: new Map(cuts.map((t, i) => [t, i + 1])), at: Date.now(),
                  central: (dp.data || []).some(d => 'count_by' in d) };      // ฐานข้อมูลมีแผนกส่วนกลางแล้ว
        } catch (e) {
            const msg = String(e && e.message || e);
            S.err = /consumable_|does not exist|schema cache|Could not find/i.test(msg)
                ? 'ฐานข้อมูลยังไม่มีระบบเบิกของให้แผนก (ต้องรัน SQL ก่อน)' : 'โหลดไม่ได้: ' + msg;
        }
        S.loading = false;
        render();
        clearInterval(timer);   // อยู่แท็บนี้ → ดึงใหม่ทุก 2 นาที (งานผลิตเพิ่มตลอดวัน)
        timer = setInterval(() => { if (!document.hidden && typeof tab !== 'undefined' && tab === 'rub') load(); }, 120000);
    }

    // ── คิดสถิติของการ์ด (ของ × แผนก) ──
    function pick(c, segs) {
        let m = 0, s = 0;
        segs.forEach(g => {
            if (c.measure === 'glass') {
                if (g.p !== (c.dept === 'ประตู' ? 'SLD' : 'SLWD')) return;
                m += Number(g.glass_m) || 0; s += Number(g.gsets) || 0;
            } else if (c.measure === 'net_spline') { m += Number(g.spline_m) || 0; s += Number(g.nets) || 0; }
            else if (c.measure === 'net_side') { m += Number(g.side_m) || 0; s += Number(g.nets) || 0; }
            else if (c.measure === 'count') {            // นับจำนวนงานอย่างเดียว ตามแผนกที่ใช้
                if (c.dept === 'มุ้ง') s += Number(g.nets) || 0;
                else if (c.dept === 'หน้าต่าง') { if (g.p === 'SLWD') s += Number(g.sets) || 0; }
                else if (c.dept === 'ประตู') { if (g.p === 'SLD') s += Number(g.sets) || 0; }
                else s += Number(byPat(c) ? g.lsets : g.sets) || 0;
            }
            else { m += Number(g.pile_m) || 0; s += Number(pileOn() ? g.psets : g.sets) || 0; }
        });
        return { m, s };
    }
    function stats(c) {
        const all = S.issues.filter(x => x.item_id === c.item_id && x.dept === c.dept)
            .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
        const live = all.filter(x => !x.voided_at && S.cutIdx.has(x.created_at));
        const now = Date.now();
        const periods = live.map((x, k) => {
            const next = live[k + 1];
            const a = S.cutIdx.get(x.created_at), b = next ? S.cutIdx.get(next.created_at) : Infinity;
            const r = pick(c, S.segs.filter(g => g.i >= a && g.i < b));
            const days = ((next ? new Date(next.created_at).getTime() : now) - new Date(x.created_at).getTime()) / DAY;
            return { issue: x, closed: !!next, days, m: r.m, s: r.s, rolls: Number(x.qty) || 0 };
        });
        const closed = periods.filter(p => p.closed).slice(-6);      // 6 รอบล่าสุดที่ใช้หมดแล้ว
        let learn = null;
        if (closed.length) {
            const R = closed.reduce((t, p) => t + p.rolls, 0), D = closed.reduce((t, p) => t + p.days, 0);
            const M = closed.reduce((t, p) => t + p.m, 0), St = closed.reduce((t, p) => t + p.s, 0);
            learn = { n: closed.length, daysPerRoll: R ? D / R : null, mPerRoll: R && M > 0 ? M / R : null, sPerRoll: R ? St / R : null };
        }
        const cur = periods.length ? periods[periods.length - 1] : null;
        let est = null;
        if (cur) {
            const usePile = c.measure !== 'pile' || pileOn();
            const mPerRoll = isCount(c) ? null : (c.roll_m || (learn && learn.mPerRoll) || null);
            let used = null, basis = '';
            if (usePile && mPerRoll && cur.m > 0) { used = cur.m / mPerRoll; basis = c.roll_m ? 'ความยาวต่อม้วนที่ตั้งไว้' : 'เมตรเฉลี่ยต่อม้วนของกระสอบก่อน ๆ'; }
            else if (usePile && mPerRoll && cur.m === 0) { used = 0; basis = 'ยังไม่มีงานผลิต'; }
            else if (learn && learn.sPerRoll > 0) { used = cur.s / learn.sPerRoll; basis = 'จำนวน' + unitS(c) + 'เฉลี่ยต่อ' + U(c) + 'ของ' + lot(c) + 'ก่อน ๆ'; }
            if (used != null) {
                const left = cur.rolls - used;
                let perDay = cur.days >= 1 && used > 0 ? used / cur.days : (learn && learn.daysPerRoll ? 1 / learn.daysPerRoll : null);
                const daysLeft = perDay && left > 0 ? left / perDay : null;
                est = { used, left, basis, eta: daysLeft != null ? now + daysLeft * DAY : null };
            }
        }
        return { all, periods, cur, learn, est };
    }

    // ── วาด ──
    function render() {
        const el = document.getElementById('csBody');
        if (!el) return;
        if (S.err) { el.innerHTML = `<div class="empty">❌ ${esc(S.err)}</div>`; return; }
        if (!S.at) { el.innerHTML = '<div class="empty">กำลังโหลด...</div>'; return; }
        const cnt = d => S.cards.filter(c => c.dept === d).length;
        const depts = DEPT_ORDER.filter(d => cnt(d));
        if (fdept && !depts.includes(fdept)) fdept = '';
        const shown = S.cards.filter(c => !fdept || c.dept === fdept);
        const groups = DEPT_ORDER.filter(d => shown.some(c => c.dept === d));
        el.innerHTML = `<div class="meta" style="margin-bottom:8px;">แผนกได้ของทีละกระสอบ/ทีละกล่อง → กด <b>📤 เบิก</b> ทุกครั้งที่ให้ของ (ลงชื่อคนจ่าย + คนรับ) ·
                ระบบนับว่าเบิกแต่ละรอบอยู่ได้กี่วัน ทำได้กี่ชุด (ยางคิดเมตรให้ด้วย) จากงานที่ผลิตจริง ·
                ไม่นับบานกระทุ้ง/บานเปิด/ช่องแสง (จุดที่ 2) · <span id="csAge">อัปเดต ${esc(fmtTime(S.at))}</span>
                <button type="button" class="btn" data-act="cs-reload" style="padding:3px 9px; font-size:.78rem;">🔄</button></div>
            <div class="cs-bar-top">
                <div class="cs-chips">
                    <button type="button" class="chip${fdept ? '' : ' on'}" data-act="cs-fdept" data-d="">ทุกแผนก (${n(S.cards.length)})</button>
                    ${depts.map(d => `<button type="button" class="chip${fdept === d ? ' on' : ''}" data-act="cs-fdept" data-d="${esc(d)}">${ICON[d] || ''} ${esc(d)} (${n(cnt(d))})</button>`).join('')}
                </div>
                ${canSetting() ? '<button type="button" class="btn btn-main" data-act="cs-add">➕ เพิ่มของเบิก</button>' : ''}
            </div>
            ${S.cards.length ? groups.map(d => `<div class="cs-sec">${ICON[d] || ''} แผนก${esc(d)}${d === CENTRAL ? ' <span class="meta">— ใครมาเบิกก็ได้ทุกแผนก</span>' : ''}</div>
                <div class="cs-grid">${shown.filter(c => c.dept === d).map(renderCard).join('')}</div>`).join('')
              : '<div class="empty">ยังไม่ได้ตั้งของ/แผนก</div>'}`;
    }
    function renderCard(c) {
        const k = key(c), st = stats(c), u = unitS(c), un = U(c), lt = lot(c);
        const isPile = c.measure === 'pile';
        const mOk = hasM(c);
        let cur = '';
        if (!st.cur) {
            cur = `<div class="cs-box">ยังไม่เคยเบิกให้แผนกนี้ — กด <b>📤 เบิก</b> ครั้งแรก ระบบจะเริ่มนับวันให้</div>`;
        } else {
            const x = st.cur.issue, e = st.est;
            const frac = e ? Math.max(0, Math.min(1, e.used / Math.max(st.cur.rolls, 1))) : 0;
            cur = `<div class="cs-box">
                <div>🧺 <b>${lt}ตอนนี้</b> — เบิก ${esc(fmtDate(x.created_at))} · <b>${n(x.qty)} ${esc(un)}</b> · รับโดย ${esc(x.receiver)}</div>
                <div>ผ่านมา <b>${daysText(st.cur.days)}</b> · ทำไป <b class="cs-big">${num(st.cur.s, 1)}</b> ${u}${mOk ? ` · ใช้ไปประมาณ <b class="cs-big">${meters(st.cur.m)}</b> ม.` : ''}</div>
                ${e ? `<div class="cs-bar${frac >= .85 ? ' hot' : frac >= .6 ? ' warm' : ''}"><i style="width:${(frac * 100).toFixed(0)}%"></i></div>
                    <div>ใช้ไปประมาณ <b>${num(e.used, 1)}</b> / ${n(st.cur.rolls)} ${esc(un)} ·
                        ${e.left > 0 ? `เหลือประมาณ <b>${num(e.left, 1)}</b> ${esc(un)}${e.eta ? ` · น่าจะหมดราว <b>${esc(dateShort(e.eta))}</b>` : ''}`
                                     : `<b style="color:#dc2626">น่าจะใกล้หมดแล้ว — เตรียมเบิก${lt}ใหม่</b>`}</div>
                    <div class="meta">ประมาณจาก${esc(e.basis)}</div>`
                  : `<div class="meta">ยังบอกไม่ได้ว่าเหลือกี่${esc(un)} — ${mOk ? 'ใส่ "1 ม้วนยาวกี่เมตร" ใน ⚙️ หรือ' : ''}รอใช้หมด${lt}แรก (เบิกครั้งถัดไป ระบบคิดให้เอง)</div>`}
            </div>`;
        }
        let learn = '';
        if (st.learn) {
            const L = st.learn;
            const waste = c.roll_m && L.mPerRoll && mOk ? 1 - L.mPerRoll / c.roll_m : null;
            learn = `<div class="cs-box learn">📈 <b>เฉลี่ยจาก ${n(L.n)} ${lt}ที่ใช้หมดแล้ว</b>:
                เบิกครั้งละ ${n(c.dq)} ${esc(un)} อยู่ได้ประมาณ <b>${num(L.daysPerRoll * c.dq, 1)} วัน</b>
                · 1 ${esc(un)}ทำได้ <b>${num(L.sPerRoll, 1)}</b> ${u}${L.mPerRoll && mOk ? ` · ≈ <b>${meters(L.mPerRoll)}</b> ม.` : ''}
                ${waste == null ? '' : waste >= 0
                    ? `<div class="meta">ม้วนยาว ${meters(c.roll_m)} ม. ใช้เป็นงานได้จริงประมาณ ${meters(L.mPerRoll)} ม. → เศษ/เสีย ประมาณ <b>${num(waste * 100, 0)}%</b></div>`
                    : `<div class="meta" style="color:#b45309">คิดจากขนาดงานได้มากกว่าความยาวม้วน — ตรวจ "1 ม้วนยาวกี่เมตร" ใน ⚙️ อีกครั้ง</div>`}
            </div>`;
        }
        const pileCnt = { SLWD: S.pile.filter(p => p.prefix === 'SLWD').length, SLD: S.pile.filter(p => p.prefix === 'SLD').length };
        const low = c.stock < c.dq;
        return `<div class="cs-card${isCount(c) ? ' cnt' : ''}">
            <div class="cs-head">
                <div><div class="cs-title">${esc(c.name)}</div><div class="cs-item">${ICON[c.dept] || ''} แผนก${esc(c.dept)}</div></div>
                <div class="cs-acts">
                    ${canDispatch() ? `<button type="button" class="btn btn-main" data-act="cs-issue" data-k="${esc(k)}">📤 เบิก ${n(c.dq)} ${esc(un)}</button>` : ''}
                    ${canSetting() ? `<button type="button" class="btn" data-act="cs-set" data-k="${esc(k)}" title="ตั้งยอดเบิกต่อครั้ง${isCount(c) ? ' / แก้ชื่อ-หน่วย / เอาออก' : ' / ความยาวต่อม้วน'}">⚙️</button>` : ''}
                </div>
            </div>
            <div class="meta">คลังเหลือ <b style="color:${low ? '#dc2626' : 'inherit'}">${n(c.stock)}</b> ${esc(un)} · เบิกครั้งละ ${n(c.dq)} ${esc(un)}${c.roll_m && !isCount(c) ? ' · 1 ม้วนยาว ' + meters(c.roll_m) + ' ม.' : ''} · ${esc(howText(c))}</div>
            ${low ? `<div class="warn-box">ของในคลังไม่พอ 1 ครั้ง (${n(c.stock)} จาก ${n(c.dq)} ${esc(un)}) — แจ้งฝ่ายสต็อกลงรับเข้าที่หน้าคลังวัสดุ</div>` : ''}
            ${isPile ? `<div class="${pileOn() ? 'meta' : 'warn-box'}" style="margin-top:6px;">${pileOn()
                    ? `เส้นที่ติดสักหลาด: หน้าต่าง ${n(pileCnt.SLWD)} เส้น · ประตู ${n(pileCnt.SLD)} เส้น`
                    : 'ยังไม่ได้ตั้งว่าสักหลาดติดเส้นอลูเส้นไหน — ตอนนี้นับเป็นจำนวนชุดหน้าต่าง+ประตูไปก่อน'}
                ${canSetting() ? ' <button type="button" class="btn" data-act="cs-pile" style="padding:4px 10px; font-size:.8rem;">⚙️ เส้นที่ติดสักหลาด</button>' : ''}</div>` : ''}
            ${cur}${learn}
            ${st.all.length ? `<div style="margin-top:8px;"><button type="button" class="btn" data-act="cs-hist" data-k="${esc(k)}">📊 ประวัติเบิก (${n(st.all.length)}) ${open.has(k) ? '▴' : '▾'}</button></div>` : ''}
            ${open.has(k) ? renderHist(c, st) : ''}
        </div>`;
    }
    function renderHist(c, st) {
        const u = unitS(c), un = U(c), mOk = hasM(c);
        const per = new Map(st.periods.map(p => [p.issue.id, p]));
        const rows = st.all.slice().reverse().map(x => {
            const p = per.get(x.id);
            const canVoid = !x.voided_at && canDispatch() && Date.now() - new Date(x.created_at).getTime() < 7 * DAY;
            if (x.voided_at) {
                return `<tr class="void"><td>${esc(fmtDate(x.created_at))}</td><td class="n">${n(x.qty)}</td>
                    <td colspan="${mOk ? 4 : 3}">↩️ ยกเลิกแล้ว · ${esc(x.void_reason || '')} · ${esc(x.voided_by || '')}</td><td>${esc(x.dispatcher)} → ${esc(x.receiver)}</td><td></td></tr>`;
            }
            return `<tr><td>${esc(fmtDate(x.created_at))}</td><td class="n">${n(x.qty)}</td>
                <td class="n">${p ? (p.closed ? daysText(p.days) : 'กำลังใช้ (' + daysText(p.days) + ')') : '-'}</td>
                <td class="n">${p ? num(p.s, 1) : '-'}</td>
                ${mOk ? `<td class="n">${p ? meters(p.m) : '-'}</td>` : ''}
                <td class="n">${p && p.closed && p.rolls ? num(p.s / p.rolls, 1) + (mOk && p.m > 0 ? ' · ' + meters(p.m / p.rolls) + ' ม.' : '') : '-'}</td>
                <td>${esc(x.dispatcher)} → ${esc(x.receiver)}${x.note ? '<div class="meta">' + esc(x.note) + '</div>' : ''}</td>
                <td>${canVoid ? `<button type="button" class="btn btn-x" data-act="cs-void" data-id="${x.id}" style="padding:3px 8px; font-size:.78rem;">↩️ ยกเลิก</button>` : ''}</td></tr>`;
        }).join('');
        return `<div class="cs-wrap"><table class="cs-hist">
            <thead><tr><th>เบิกเมื่อ</th><th class="n">${esc(un)}</th><th class="n">อยู่ได้</th><th class="n">${u}</th>${mOk ? '<th class="n">เมตร</th>' : ''}<th class="n">ต่อ${esc(un)}</th><th>จ่าย → รับ</th><th></th></tr></thead>
            <tbody>${rows}</tbody></table></div>
            <div class="meta">"อยู่ได้" = ตั้งแต่เบิกครั้งนั้นจนถึงเบิกครั้งถัดไป (ถือว่า${lot(c)}เดิมใช้หมดแล้ว) · ยกเลิกได้ภายใน 7 วัน (คืนยอดเข้าคลัง)</div>`;
    }

    // ── 📤 เบิกให้แผนก ──
    function askIssue(k) {
        const c = cardOf(k);
        if (!c) { load(); return; }
        if (!canDispatch()) { toast('บัญชีนี้ไม่มีสิทธิ์เบิก (ต้องมีสิทธิ์จ่ายอะไหล่ 🔩)'); return; }
        const un = U(c), lt = lot(c);
        const st = stats(c), e = st.est;
        const early = e && e.left > st.cur.rolls * 0.3
            ? `<div class="warn-box">${lt}เดิม (เบิก ${esc(fmtDate(st.cur.issue.created_at))}) น่าจะยังเหลือประมาณ <b>${num(e.left, 1)} ${esc(un)}</b> — ถ้าแผนกยังไม่หมดจริง ไม่ต้องเบิก (ถ้าเบิก ระบบถือว่า${lt}เดิมหมดแล้ว)</div>` : '';
        const ck = uuid();
        openModal('📤 เบิก' + c.name + ' ให้แผนก' + c.dept, `
            <div class="info-box">${ICON[c.dept] || ''} แผนก<b>${esc(c.dept)}</b> · ${esc(c.name)}
                <div class="meta">คลังเหลือ ${n(c.stock)} ${esc(un)} · ตั้งไว้ครั้งละ ${n(c.dq)} ${esc(un)}</div></div>
            ${early}
            <div class="dg-step"><div class="h">จำนวน (${esc(un)}) *</div>
                <div class="dg-qty"><button type="button" class="btn" id="csMinus">−</button>
                    <input id="csQty" type="number" inputmode="numeric" min="1" max="500" value="${c.dq}">
                    <button type="button" class="btn" id="csPlus">＋</button></div></div>
            ${nameField('ชื่อคนจ่าย')}
            <div class="f"><label for="csRecv">${c.dept === CENTRAL ? 'ชื่อคนมาเบิก *' : 'ชื่อคนรับ (แผนก) *'}</label><input id="csRecv" type="text" maxlength="60" list="csNames" placeholder="${c.dept === CENTRAL ? 'ชื่อเล่น + แผนก เช่น เอ หน้าต่าง' : 'ชื่อเล่น'}" autocomplete="off"></div>
            <datalist id="csNames">${recentNames().map(x => `<option value="${esc(x)}">`).join('')}</datalist>
            <div class="f"><label for="csNote">หมายเหตุ</label><input id="csNote" type="text" maxlength="200" placeholder="ไม่ใส่ก็ได้"></div>
            <div class="dg-err" id="csErr"></div>`,
            '📤 เบิก', () => runModal(async () => {
                errBox('');
                const qty = intOf('csQty');
                if (!Number.isInteger(qty) || qty < 1 || qty > 500) { errBox('จำนวนต้องเป็นเลข 1–500'); return; }
                if (qty > c.stock) { errBox(`ในคลังมี ${n(c.stock)} ${un} ไม่พอเบิก ${n(qty)} ${un} — ให้ฝ่ายสต็อกลงรับเข้าก่อน`); return; }
                const name = readName();
                if (!name) return;
                const recv = (document.getElementById('csRecv').value || '').trim();
                if (!recv) { errBox(c.dept === CENTRAL ? 'กรุณาใส่ชื่อคนมาเบิก' : 'กรุณาใส่ชื่อคนรับของแผนก'); document.getElementById('csRecv').focus(); return; }
                const note = (document.getElementById('csNote').value || '').trim();
                const { data, error } = await db.rpc('rpc_consumable_issue', {
                    p_item_id: c.item_id, p_dept: c.dept, p_qty: qty, p_dispatcher: name, p_receiver: recv,
                    p_note: note || null, p_client_key: ck
                });
                if (error) { errBox(error.message); return; }
                rememberName(recv);
                closeModal();
                toast(`✅ เบิก${c.name} ${n(qty)} ${un} ให้แผนก${c.dept} แล้ว · คลังเหลือ ${n(data && data.stock_after)} ${un}`, 5000);
                load();
            }));
        const q = document.getElementById('csQty');
        const step = d => { const v = Math.min(500, Math.max(1, (parseInt(q.value, 10) || 0) + d)); q.value = v; };
        document.getElementById('csMinus').addEventListener('click', () => step(-1));
        document.getElementById('csPlus').addEventListener('click', () => step(1));
        setTimeout(() => { const r = document.getElementById('mName'); if (r && r.value) document.getElementById('csRecv').focus(); }, 80);
    }

    // ── ⚙️ ยอดเบิกต่อครั้ง + ความยาวต่อม้วน (ยาง) · ชื่อ/หน่วย/เอาออก (ของที่เพิ่มด้วย ➕) ──
    function unitSelect(id, val) {
        const list = UNITS.includes(val) ? UNITS : [val].concat(UNITS);
        return `<select id="${id}" class="cs-sel">${list.map(u => `<option value="${esc(u)}"${u === val ? ' selected' : ''}>${esc(u)}</option>`).join('')}</select>`;
    }
    function askSet(k) {
        const c = cardOf(k);
        if (!c) { load(); return; }
        const un = U(c), cnt = isCount(c);
        let by = c.count_by;
        const others = S.cards.filter(x => x.item_id === c.item_id && x.dept !== c.dept).map(x => 'แผนก' + x.dept);
        openModal('⚙️ ' + c.name + ' · แผนก' + c.dept, `
            ${cnt ? `<div class="f"><label for="csName">ชื่อ/ขนาด *</label><input id="csName" type="text" maxlength="80" value="${esc(c.name)}"></div>
                <div class="f"><label for="csUnit">หน่วยที่เบิก *</label>${unitSelect('csUnit', un)}</div>
                <div class="meta">ชื่อ/หน่วยใช้ร่วมกันทุกแผนก${others.length ? ' (' + esc(others.join(', ')) + ')' : ''} · ชื่อเดียวกับในหน้าคลังวัสดุ</div>` : ''}
            <div class="f"><label for="csDq">เบิกครั้งละ (${esc(un)}) *</label><input id="csDq" class="num-in" type="number" inputmode="numeric" min="1" max="500" value="${c.dq}"></div>
            <div class="meta">เฉพาะแผนก${esc(c.dept)} · เช่น เดิม ${cnt ? '1 กล่อง ถ้าแผนกมาเบิกบ่อย ตั้ง 2' : '30 ม้วน ถ้าแผนกมาเบิกบ่อย ตั้ง 40'} ได้ · ตอนกดเบิกยังแก้จำนวนเองได้ทุกครั้ง</div>
            ${c.dept === CENTRAL ? `<div class="dg-step"><div class="h">1 ${esc(un)}ทำได้กี่ชุด — นับจาก</div>
                <div class="cs-chips" id="csBy">${[['all', 'ทุกชุด'], ['pattern', 'เฉพาะชุดที่มีลาย']].map(([v, t]) =>
                    `<button type="button" class="chip${v === by ? ' on' : ''}" data-by="${v}">${t}</button>`).join('')}</div>
                <div class="meta">มีลาย = ท้ายรหัสสินค้าเป็น L1 ขึ้นไป (L0 = ไม่มีลาย) · เปลี่ยนแล้วระบบคิดย้อนหลังให้ใหม่ทั้งหมด</div></div>` : ''}
            ${cnt ? '' : `<div class="f"><label for="csRoll">1 ม้วนยาว (เมตร)</label><input id="csRoll" class="num-in" type="number" inputmode="decimal" step="0.1" min="0" value="${c.roll_m || ''}" placeholder="ไม่รู้ เว้นว่าง"></div>
            <div class="meta">ดูจากฉลากม้วน${others.length ? ' · ใช้ร่วมกับ' + esc(others.join(', ')) : ''} · ถ้าไม่ใส่ ระบบคิดเมตรต่อม้วนจากกระสอบที่ใช้หมดแล้ว</div>`}
            ${cnt ? `<div class="cs-del"><button type="button" class="btn btn-x" id="csDel">🗑️ เอาออกจากแผนก${esc(c.dept)}</button>
                <div class="meta">${others.length ? 'แผนกอื่นยังเบิกได้ตามเดิม' : 'นี่คือแผนกสุดท้าย — ถ้ายังไม่เคยเบิกและยอดเป็น 0 ระบบลบรายการนี้ออกจากคลังด้วย (ไว้แก้กรณีเพิ่มผิด) · ถ้าเคยเบิกแล้ว ประวัติยังอยู่ กด ➕ ชื่อเดิมเพื่อเอากลับมาได้'}</div></div>` : ''}
            <div class="dg-err" id="csErr"></div>`,
            'บันทึก', () => runModal(async () => {
                errBox('');
                const dq = intOf('csDq');
                if (!Number.isInteger(dq) || dq < 1 || dq > 500) { errBox('เบิกครั้งละต้องเป็นเลข 1–500'); return; }
                let roll = null;
                if (!cnt) {
                    const raw = String(document.getElementById('csRoll').value || '').trim();
                    roll = raw === '' ? null : Number(raw);
                    if (roll != null && !(roll > 0 && roll <= 10000)) { errBox('ความยาวต่อม้วนต้องมากกว่า 0 (ไม่รู้ให้เว้นว่าง)'); return; }
                } else {
                    const nm = (document.getElementById('csName').value || '').trim().replace(/\s+/g, ' ');
                    const uu = document.getElementById('csUnit').value;
                    if (nm.length < 2 || nm.length > 80) { errBox('ชื่อ/ขนาดต้องยาว 2–80 ตัวอักษร'); return; }
                    if (nm !== c.name || uu !== un) {
                        const r = await db.rpc('rpc_consumable_item_set', { p_item_id: c.item_id, p_name: nm, p_unit: uu });
                        if (r.error) { errBox(needSql(r.error.message) ? 'ต้องรัน SQL รอบใหม่ก่อน (consumables-more)' : r.error.message); return; }
                    }
                }
                const { error } = await db.rpc('rpc_consumable_set', { p_item_id: c.item_id, p_dept: c.dept, p_default_qty: dq, p_roll_m: roll });
                if (error) { errBox(error.message); return; }
                if (by !== c.count_by) {
                    const r = await db.rpc('rpc_consumable_count_by', { p_item_id: c.item_id, p_dept: c.dept, p_count_by: by });
                    if (r.error) { errBox(needSql(r.error.message) ? 'ต้องรัน SQL รอบใหม่ก่อน (consumables-central)' : r.error.message); return; }
                }
                closeModal();
                toast('✅ บันทึกแล้ว');
                load();
            }));
        document.querySelectorAll('#csBy [data-by]').forEach(b => b.addEventListener('click', () => {
            by = b.dataset.by;
            document.querySelectorAll('#csBy [data-by]').forEach(x => x.classList.toggle('on', x === b));
        }));
        const del = document.getElementById('csDel');
        if (del) del.addEventListener('click', async () => {
            if (busy) return;
            if (!confirm(`เอา "${c.name}" ออกจากแผนก${c.dept}?\n(ประวัติเบิกที่ผ่านมาไม่หาย)`)) return;
            await runModal(async () => {
                errBox('');
                const { data, error } = await db.rpc('rpc_consumable_remove', { p_item_id: c.item_id, p_dept: c.dept });
                if (error) { errBox(needSql(error.message) ? 'ต้องรัน SQL รอบใหม่ก่อน (consumables-more)' : error.message); return; }
                closeModal();
                toast(data && data.stock_deleted ? `🗑️ ลบ "${c.name}" ออกแล้ว (ยังไม่เคยใช้)` : `🗑️ เอา "${c.name}" ออกจากแผนก${c.dept} แล้ว`, 4000);
                load();
            });
        });
    }

    // ── ➕ เพิ่มของเบิกให้แผนก (สกรู · รีเวท · ซิลิโคน ฯลฯ) ──
    function askAdd() {
        if (!canSetting()) { toast('บัญชีนี้ไม่มีสิทธิ์เพิ่มของ (ต้องมีสิทธิ์จ่ายอะไหล่ 🔩 หรือหน้าคลังวัสดุ)'); return; }
        const pick = new Set(fdept ? [fdept] : []);
        openModal('➕ เพิ่มของเบิกให้แผนก', `
            <div class="meta">ของที่ไม่อยู่ในสูตรผลิต แผนกมาเบิกไปใช้เป็นกล่อง/ถุง/ม้วน เช่น สกรู รีเวท ซิลิโคน · ระบบนับว่าเบิกแต่ละรอบอยู่ได้กี่วัน ทำได้กี่ชุด
                · <b>สกรู: ใช้ชื่อให้ตรงกับในบิล</b> (ระบบจับคู่บิลกับวัสดุได้เอง ทุนเข้าเอง)</div>
            <div class="f"><label for="csName">ชื่อ/ขนาด *</label><input id="csName" type="text" maxlength="80" placeholder="เช่น สกรูปลายสว่าน 7x1/2" autocomplete="off"></div>
            <div class="meta">ถ้ามีชื่อนี้ในคลังอยู่แล้ว ระบบใช้ของเดิม (ไม่สร้างซ้ำ)</div>
            <div class="f"><label for="csUnit">หน่วยที่เบิก *</label>${unitSelect('csUnit', 'กล่อง')}</div>
            <div class="dg-step"><div class="h">แผนกที่ใช้ * (เลือกได้หลายแผนก)</div>
                <div class="cs-chips" id="csDepts">${DEPT_ORDER.filter(d => d !== CENTRAL || S.central).map(d => `<button type="button" class="chip${pick.has(d) ? ' on' : ''}" data-dd="${esc(d)}">${ICON[d] || ''} ${esc(d)}</button>`).join('')}</div>
                <div class="meta">หน้าต่าง = นับชุดหน้าต่าง · ประตู = นับชุดประตู · มุ้ง = นับบานมุ้ง · จัดเตรียม = นับทุกชุด${S.central ? ' · ส่วนกลาง = ใครมาเบิกก็ได้ นับทุกชุด (เปลี่ยนเป็นเฉพาะชุดที่มีลายได้ที่ ⚙️)' : ''}</div></div>
            <div class="f"><label for="csDq">เบิกครั้งละ *</label><input id="csDq" class="num-in" type="number" inputmode="numeric" min="1" max="500" value="1"></div>
            <div class="meta">ยอดเริ่ม 0 — ฝ่ายสต็อกลงรับเข้าที่หน้าคลังวัสดุก่อนถึงจะเบิกได้</div>
            <div class="dg-err" id="csErr"></div>`,
            '➕ เพิ่ม', () => runModal(async () => {
                errBox('');
                const nm = (document.getElementById('csName').value || '').trim().replace(/\s+/g, ' ');
                const uu = document.getElementById('csUnit').value;
                const dq = intOf('csDq');
                if (nm.length < 2 || nm.length > 80) { errBox('ชื่อ/ขนาดต้องยาว 2–80 ตัวอักษร'); document.getElementById('csName').focus(); return; }
                if (!pick.size) { errBox('เลือกแผนกที่ใช้อย่างน้อย 1 แผนก'); return; }
                if (!Number.isInteger(dq) || dq < 1 || dq > 500) { errBox('เบิกครั้งละต้องเป็นเลข 1–500'); return; }
                const { data, error } = await db.rpc('rpc_consumable_add', { p_name: nm, p_unit: uu, p_depts: [...pick], p_qty: dq });
                if (error) { errBox(needSql(error.message) ? 'ฐานข้อมูลยังไม่มีปุ่ม ➕ (ต้องรัน SQL รอบใหม่ก่อน)' : error.message); return; }
                closeModal();
                const d = data || {};
                toast(d.created ? `✅ เพิ่ม "${d.name}" (${d.unit}) ${n(d.added_depts)} แผนกแล้ว · ยอดเริ่ม 0 รอฝ่ายสต็อกรับเข้า`
                    : d.added_depts > 0 ? `✅ ใช้ "${d.name}" ที่มีในคลังอยู่แล้ว · เพิ่ม ${n(d.added_depts)} แผนก (หน่วย ${d.unit})`
                    : `"${d.name}" มีครบทุกแผนกที่เลือกอยู่แล้ว`, 5000);
                load();
            }));
        document.getElementById('csDepts').querySelectorAll('[data-dd]').forEach(b => b.addEventListener('click', () => {
            const d = b.dataset.dd;
            if (pick.has(d)) pick.delete(d); else pick.add(d);
            b.classList.toggle('on', pick.has(d));
        }));
        setTimeout(() => { const x = document.getElementById('csName'); if (x) x.focus(); }, 80);
    }

    // ── ⚙️ เส้นที่ติดสักหลาด (แยกหน้าต่าง/ประตู · 0 = ไม่ติด) ──
    async function askPile() {
        if (!canSetting()) return;
        const parts = { SLWD: new Set(), SLD: new Set() };
        for (const pre of ['SLWD', 'SLD']) {
            const { data, error } = await db.from('stock_items').select('product_code').eq('category', 'aluminum').like('product_code', pre + '-%').limit(3000);
            if (error) { toast('❌ ' + error.message, 5000); return; }
            (data || []).forEach(r => { const p = String(r.product_code).split('-')[1]; if (p) parts[pre].add(p); });
        }
        const cur = {};
        S.pile.forEach(p => { cur[p.prefix + '|' + p.part] = Number(p.rows) || 0; });
        const pick = {};
        const sec = pre => {
            const list = [...parts[pre]].sort((a, b) => a.localeCompare(b, 'th'));
            return `<div class="sec-h"><span>${pre === 'SLWD' ? '🪟 หน้าต่าง' : '🚪 ประตู'}</span></div>
                <div class="cs-parts">${list.map(p => {
                    const v = cur[pre + '|' + p] || 0;
                    return `<div class="cs-prow"><span>${esc(p)}</span><span class="cs-chips">${[0, 1, 2, 3].map(r =>
                        `<button type="button" class="chip${r === v ? ' on' : ''}" data-cs-pile="${esc(pre + '|' + p)}" data-r="${r}">${r === 0 ? 'ไม่ติด' : r + ' แถว'}</button>`).join('')}</span></div>`;
                }).join('') || '<div class="meta">ไม่พบเส้น</div>'}</div>`;
        };
        openModal('⚙️ สักหลาดติดเส้นไหนบ้าง', `
            <div class="meta">เลือกจำนวนแถวสักหลาดของแต่ละเส้น (1 เส้นยาวเท่าไหร่ คิดจากขนาดในใบงาน) · ระบบเอาไปคิดว่าสักหลาดใช้ไปกี่เมตร</div>
            ${sec('SLWD')}${sec('SLD')}<div class="dg-err" id="csErr"></div>`,
            'บันทึก', () => runModal(async () => {
                errBox('');
                const changes = Object.entries(pick).filter(([k, r]) => (cur[k] || 0) !== r);
                for (const [k, r] of changes) {
                    const [pre, part] = k.split('|');
                    const { error } = await db.rpc('rpc_consumable_pile_set', { p_prefix: pre, p_part: part, p_rows: r });
                    if (error) { errBox(part + ': ' + error.message); load(); return; }
                }
                closeModal();
                toast(changes.length ? '✅ บันทึก ' + changes.length + ' เส้นแล้ว' : 'ไม่มีอะไรเปลี่ยน');
                load();
            }));
        document.getElementById('mBody').querySelectorAll('[data-cs-pile]').forEach(b => b.addEventListener('click', () => {
            const k = b.dataset.csPile, r = Number(b.dataset.r);
            pick[k] = r;
            b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
        }));
    }

    // ── ↩️ ยกเลิกรายการที่เบิกผิด ──
    function askVoid(id) {
        const x = S.issues.find(i => String(i.id) === String(id));
        if (!x || x.voided_at) { load(); return; }
        const c = S.items[x.item_id] || { name: '-', unit: 'ม้วน' };
        const un = U(c);
        openModal('↩️ ยกเลิกรายการเบิก', `
            <div class="info-box">${esc(c.name)} · แผนก${esc(x.dept)} · <b>${n(x.qty)} ${esc(un)}</b>
                <div class="meta">เบิกเมื่อ ${esc(fmtDate(x.created_at))} · ${esc(x.dispatcher)} → ${esc(x.receiver)}</div></div>
            <div class="meta" style="margin-top:8px;">ยอด ${n(x.qty)} ${esc(un)} คืนเข้าคลัง · ใช้เมื่อกดผิดเท่านั้น (ของยังไม่ได้ไปถึงแผนก)</div>
            <div class="f"><label for="csWhy">เหตุผล *</label><input id="csWhy" type="text" maxlength="200" placeholder="เช่น กดผิดแผนก / ใส่จำนวนผิด"></div>
            ${nameField('ชื่อคนยกเลิก')}
            <div class="dg-err" id="csErr"></div>`,
            '↩️ ยกเลิกรายการ', () => runModal(async () => {
                errBox('');
                const why = (document.getElementById('csWhy').value || '').trim();
                if (why.length < 3) { errBox('กรุณาพิมพ์เหตุผล (อย่างน้อย 3 ตัวอักษร)'); return; }
                const name = readName();
                if (!name) return;
                const { error } = await db.rpc('rpc_consumable_void', { p_issue_id: x.id, p_reason: why, p_name: name });
                if (error) { errBox(error.message); return; }
                closeModal();
                toast('↩️ ยกเลิกแล้ว · คืน ' + n(x.qty) + ' ' + un + 'เข้าคลัง', 4000);
                load();
            }));
    }

    function act(b) {
        const a = b.dataset.act;
        if (busy) return;
        if (a === 'cs-issue') askIssue(b.dataset.k);
        if (a === 'cs-set') askSet(b.dataset.k);
        if (a === 'cs-add') askAdd();
        if (a === 'cs-pile') askPile();
        if (a === 'cs-void') askVoid(b.dataset.id);
        if (a === 'cs-reload') load();
        if (a === 'cs-fdept') { fdept = b.dataset.d || ''; render(); }
        if (a === 'cs-hist') { const k = b.dataset.k; if (open.has(k)) open.delete(k); else open.add(k); render(); }
    }

    // สไตล์เฉพาะแท็บนี้
    const css = document.createElement('style');
    css.textContent = `
        .cs-bar-top { display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px; }
        .cs-sec { font-weight:800; font-size:.98rem; margin:14px 0 6px; padding-bottom:4px; border-bottom:2px solid var(--border-strong,#e2e8f0); }
        .cs-grid { display:grid; gap:12px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr)); }
        .cs-card { border:1px solid var(--border-strong,#e2e8f0); border-left:5px solid #0d9488; border-radius:14px; padding:12px; min-width:0; }
        .cs-card.cnt { border-left-color:#7c3aed; }
        .cs-head { display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap; align-items:flex-start; margin-bottom:4px; }
        .cs-title { font-weight:800; font-size:1.05rem; overflow-wrap:anywhere; }
        .cs-item { font-size:.88rem; font-weight:600; color:#0f766e; }
        .cs-card.cnt .cs-item { color:#6d28d9; }
        .cs-acts { display:flex; gap:6px; flex-wrap:wrap; }
        .cs-box { margin-top:8px; padding:9px 11px; border-radius:11px; background: rgba(13,148,136,.08); font-size:.9rem; line-height:1.65; }
        .cs-box.learn { background: rgba(37,99,235,.07); }
        .cs-big { font-size:1.12rem; color:#0f766e; }
        .cs-bar { height:10px; border-radius:99px; background: rgba(148,163,184,.25); overflow:hidden; margin:6px 0 2px; }
        .cs-bar > i { display:block; height:100%; background:#0d9488; }
        .cs-bar.warm > i { background:#d97706; }
        .cs-bar.hot > i { background:#dc2626; }
        .cs-wrap { overflow-x:auto; margin-top:8px; }
        .cs-hist { width:100%; border-collapse:collapse; font-size:.82rem; min-width:560px; }
        .cs-hist th, .cs-hist td { padding:5px 6px; border-bottom:1px solid var(--border-strong,#e2e8f0); text-align:left; vertical-align:top; }
        .cs-hist th.n, .cs-hist td.n { text-align:right; white-space:nowrap; }
        .cs-hist tr.void td { opacity:.55; }
        .cs-sel { width:100%; font-family:inherit; font-size:1rem; padding:9px 11px; border:1px solid var(--border-strong,#cbd5e1); border-radius:10px;
                  background: var(--surface,#fff); color: inherit; }
        .cs-del { margin-top:14px; padding-top:10px; border-top:1px dashed var(--border-strong,#e2e8f0); }
        /* รายการเส้นยาว: เลื่อนทั้งหน้าต่างทีเดียว (ไม่ซ้อนแถบเลื่อน) + ปุ่มบันทึกติดล่างเสมอ */
        .modal:has(.cs-parts) .modal-acts { position:sticky; bottom:-16px; margin:10px -16px -16px; padding:10px 16px 14px; background: var(--surface, #fff); box-shadow: 0 -6px 14px rgba(15,23,42,.12); border-radius:0 0 16px 16px; }
        .cs-prow { display:flex; justify-content:space-between; align-items:center; gap:8px; padding:5px 2px; border-bottom:1px dashed var(--border-strong,#e2e8f0); font-size:.9rem; }
        .cs-chips { display:flex; gap:4px; flex-wrap:wrap; }
        .cs-prow .cs-chips { justify-content:flex-end; }
        .cs-chips .chip { padding:4px 9px; font-size:.78rem; }
        .cs-bar-top .cs-chips .chip, #csDepts .chip, #csBy .chip { padding:6px 11px; font-size:.86rem; }
    `;
    document.head.appendChild(css);

    window.CS = { load, act };
})();
