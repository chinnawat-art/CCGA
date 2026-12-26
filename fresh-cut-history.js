// 📜 ประวัติงานตัดสด — ดูการ์ดตัดสดที่ปิดแล้วย้อนหลัง (เจ้าของสั่ง 24/12/2569 "ให้การ์ดตัดสดสามารถดูประวัติย้อนหลังได้")
// อ่านอย่างเดียว: ใครตัด เมื่อไร กี่ชิ้น หยิบอะไรมาตัด · ปุ่มอยู่หัวกล่อง ✂️ งานตัดสด (fresh-cut-board.js) ใส่ data-fch="open"
// ใช้ฐาน: rpc_fresh_cut_history (fresh-cut-history-20261224.sql) — ยังไม่รัน = หน้าต่างบอกให้รัน SQL ก่อน ส่วนอื่นของหน้าทำงานปกติ
// รูปตัดไม่ได้เก็บไว้ในฐาน → ประวัติบอกเป็นตัวหนังสือ + รูปสินค้า · รูปผังแผ่นใหญ่ 📐 ดูที่หน้า 📐 ตัดแผ่นใหญ่ แท็บ 📋 ใบตัด
(function () {
    const PAGE = 40, TZ = 'Asia/Bangkok';
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const num = n => (Number(n) || 0).toLocaleString('th-TH');
    const db = () => window.auth?.supabase || null;
    const ui = () => window.FreshCutBoard?.ui || {};

    // ── วันที่/เวลา = เวลาไทยเสมอ ──
    const dayKey = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));
    const addDays = (key, n) => { const d = new Date(key + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    const timeTh = d => new Intl.DateTimeFormat('th-TH', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(d));
    const dateTh = (key, long) => new Intl.DateTimeFormat('th-TH', Object.assign({ timeZone: 'UTC', day: 'numeric', month: 'short', year: '2-digit' }, long ? { weekday: 'long' } : {})).format(new Date(key + 'T12:00:00Z'));
    // เวลาอย่างเดียวถ้าเป็นวันเดียวกับวันที่ปิดการ์ด · คนละวัน = บอกวันด้วย
    const stamp = (d, ref) => (d ? (ref && dayKey(d) === dayKey(ref) ? '' : dateTh(dayKey(d)) + ' ') + timeTh(d) + ' น.' : '-');
    function spent(a, b) {
        const m = Math.round((new Date(b) - new Date(a)) / 60000);
        if (!Number.isFinite(m) || m < 0) return '';
        if (m < 1) return 'ไม่ถึง 1 นาที';
        const d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), mm = m % 60;
        return (d ? d + ' วัน ' : '') + (h ? h + ' ชม. ' : '') + (!d && mm ? mm + ' นาที' : '');
    }

    const RANGES = [['0', 'วันนี้'], ['1', 'เมื่อวาน'], ['7', '7 วัน'], ['30', '30 วัน']];
    const STATES = [['all', 'ทั้งหมด'], ['done', '✅ ตัดเสร็จ'], ['skip', '🚫 ไม่ต้องตัดแล้ว'], ['sys', '↩️ ระบบปิดเอง']];
    const FROM = { raw: '🧱 เส้นเต็ม', bigger: '🔽 ชิ้นที่ใหญ่กว่าในชั้น', scrap: '♻️ เศษ', own: '📐 ชิ้นของรุ่นที่ตัดยอดไปแล้ว' };
    const fromTxt = (k, glass) => (k === 'raw' && glass ? '📐 แผ่นใหญ่' : FROM[k] || '');

    let S = null, seq = 0, timer = null;
    const root = () => document.getElementById('fchModal');
    function rangeOf(k) {
        const t = dayKey(Date.now());
        return k === '1' ? [addDays(t, -1), addDays(t, -1)] : k === '7' ? [addDays(t, -6), t] : k === '30' ? [addDays(t, -29), t] : [t, t];
    }

    // ♻️ เศษที่ตัดเก็บ (26/12/2569): SLWD-เสากุญแจ-ขาว-35.5 → เสากุญแจ หน้าต่าง 355 มม.
    const keepTxt = c => { const m = String(c).match(/^(SLD|SLWD)-(.+)-[^-]+-([0-9.]+)$/); return m ? m[2] + (m[1] === 'SLD' ? ' ประตู ' : ' หน้าต่าง ') + num(Math.round(Number(m[3]) * 10)) + ' มม.' : String(c); };
    // ── ขั้นตอนในการ์ด 1 ใบ ──
    function stepText(e, r) {
        const by = e.by ? '<b>' + esc(e.by) + '</b> ' : '';
        const note = e.note ? ' <span class="fch-note">“' + esc(e.note) + '”</span>' : '';
        const f = Number(e.fresh) || 0, s = Number(e.shelf) || 0;
        if (e.set_from) return by + 'เลือกตัดจาก ' + esc(fromTxt(e.set_from, r.is_glass) || e.set_from);
        if (e.big_sheet) return by + 'ตัดจากแผ่นใหญ่ตามผัง 📐 ใบ <b>' + esc(e.big_sheet) + '</b>' + (f ? ' ได้ <b>' + num(f) + ' ชิ้น</b>' : '');
        if (e.superseded_by) return 'ระบบปิดใบนี้ เพราะฝ่ายผลิตกดเริ่มผลิตใหม่ มีการ์ดใหม่แทน' + note;
        if (e.carried_to) return 'ระบบยกชิ้นที่ทำไว้แล้ว ' + num(f + s) + ' ชิ้น ไปใช้กับการ์ดใหม่ของใบงานเดียวกัน';
        if (e.carried_from) return 'ใช้ชิ้นที่ทำไว้รอบก่อน ' + num(f + s) + ' ชิ้น ไม่ต้องตัดซ้ำ';
        if (e.revert) return '↩️ ' + esc(e.note || 'ใบถูกย้อนกลับ') + (e.by ? ' · คนย้อน ' + esc(e.by) : '');
        if (e.cancel) return by + 'กด 🚫 ไม่ต้องตัดแล้ว' + note;
        const p = [];
        if (f) p.push('✂️ ตัด <b>' + num(f) + ' ชิ้น</b>');
        if (s) p.push('🧺 หยิบจากชั้น <b>' + num(s) + ' ชิ้น</b>');
        if (e.source) p.push('หยิบ <b>' + esc(e.source_name || e.source) + '</b>' + (Number(e.source_qty) ? ' ' + num(e.source_qty) + ' ชิ้นมาตัด' : ' มาตัด')
            + (e.source_name && e.source_name !== e.source ? ' <small>' + esc(e.source) + '</small>' : ''));
        if (e.keep) p.push('♻️ เศษตัดเก็บเข้าสต็อก <b>' + esc(keepTxt(e.keep)) + ' +' + num(e.keep_qty) + '</b>');
        return by + (p.join(' · ') || 'บันทึก') + note;
    }

    const ST = { done: ['ok', '✅ ตัดเสร็จ'], skip: ['no', '🚫 ไม่ต้องตัดแล้ว'], sys: ['sy', '↩️ ระบบปิดเอง'] };
    function cardHtml(r) {
        const u = ui(), k = u.kindOf ? u.kindOf(r.item_code, r.is_glass) : { k: 'oth', label: '' };
        const st = ST[r.st] || ST.done, f = Number(r.fresh) || 0, s = Number(r.shelf) || 0;
        const src = r.log.some(e => e.big_sheet) ? '' : fromTxt(r.cut_from, r.is_glass);
        const steps = r.log.map(e => '<li><time>' + stamp(e.at, r.closed_at) + '</time><span>' + stepText(e, r) + '</span></li>').join('');
        // การ์ดที่ไม่มีบันทึกขั้นตอน (ปิดก่อนมีช่องเก็บ) = บอกแค่คนปิด
        const tail = r.log.length ? '' : '<li><time>' + stamp(r.closed_at, r.closed_at) + '</time><span>ปิดการ์ดโดย <b>' + esc(r.closed_by || '-') + '</b></span></li>';
        const time = r.st === 'done' ? spent(r.created_at, r.closed_at) : '';
        return '<article class="fch-card fk-' + k.k + '">'
            + '<div class="fch-top"><span class="fch-st ' + st[0] + '">' + st[1] + '</span>' + (u.kindPill ? u.kindPill(k) : '')
            + '<span class="fch-when">' + timeTh(r.closed_at) + ' น.</span></div>'
            + '<div class="fch-main">' + (u.picHtml ? u.picHtml(r.product_code) : '')
            + '<div class="fch-txt"><div class="fch-no">📄 ใบงาน <b>' + esc(r.production_number || '-') + '</b>'
            + (r.order_number ? ' <span>ออเดอร์ #' + esc(r.order_number) + '</span>' : '') + '</div>'
            + '<div class="fch-item"><b>' + esc(r.item_name || r.item_code) + '</b></div>'
            + (r.cust_size ? '<div class="fch-item">📐 ขนาดพิเศษ ลูกค้าสั่ง ' + esc(String(r.cust_size).replace('x', ' × ')) + ' ซม.'
                + (/^[0-9]/.test(r.cust_cut || '') ? ' → ชิ้นนี้ตัด <b>' + esc(String(r.cust_cut).split('x').map(v => Math.round(Number(v) * 100) / 100).join('×')) + ' ซม.</b>' : r.cust_cut ? ' → ชิ้นนี้วัดเอง' : '') + '</div>' : '')
            + '<div class="fch-code">' + esc(r.item_code) + (r.product_code ? ' <span>· สินค้า ' + esc(r.product_code) + '</span>' : '') + '</div></div></div>'
            + '<div class="fch-res">ต้องการ <b>' + num(r.need) + '</b> · ' + (f || r.st === 'done' ? 'ตัดใหม่ <b>' + num(f) + '</b>' : 'ไม่ได้ตัด') + (s ? ' · หยิบจากชั้น <b>' + num(s) + '</b>' : '')
            + (src && f ? ' · จาก ' + esc(src) + (r.cut_from === 'raw' && !r.is_glass && r.bar_profile ? ' <b>' + esc(r.bar_profile) + '</b>' + (r.bar_name ? ' ' + esc(r.bar_name) : '') : '') : '')
            + (time ? ' · <span class="fch-nw">ใช้เวลา ' + esc(time.trim()) + '</span>' : '') + '</div>'
            + '<ol class="fch-steps"><li><time>' + stamp(r.created_at, r.closed_at) + '</time><span>🔨 ' + (r.created_by ? '<b>' + esc(r.created_by) + '</b> ' : 'ฝ่ายผลิต')
            + ' กดเริ่มผลิต ส่งมาให้ตัด' + (r.reason === 'never_stocked' ? ' (ชิ้นนี้ไม่เคยมีในสต็อก)' : r.reason === 'custom_cut' ? ' (งานขนาดพิเศษ ต้องตัดลงตามขนาดลูกค้า)' : '') + (r.note ? ' <span class="fch-note">“' + esc(r.note) + '”</span>' : '') + '</span></li>'
            + steps + tail + '</ol></article>';
    }

    function rowsHtml(rows) {
        const t = dayKey(Date.now());
        let last = null, h = '', open = false;
        rows.forEach(r => {
            const d = r.closed_at ? dayKey(r.closed_at) : '-';
            if (d !== last) {
                if (open) h += '</div>';
                h += '<h4 class="fch-day">' + (d === '-' ? 'ไม่ทราบวันที่' : (d === t ? 'วันนี้ · ' : d === addDays(t, -1) ? 'เมื่อวาน · ' : '') + dateTh(d, true)) + '</h4><div class="fch-grid">';
                last = d; open = true;
            }
            h += cardHtml(r);
        });
        return h + (open ? '</div>' : '');
    }

    // ── วาดผล ──
    function paint() {
        const w = root(), d = S?.data;
        if (!w || !S) return;
        w.querySelectorAll('[data-fch-range]').forEach(b => b.classList.toggle('on', !S.q && b.dataset.fchRange === S.range));
        w.querySelector('.fch-dates').classList.toggle('off', !!S.q);
        w.querySelector('.fch-states').innerHTML = STATES.map(([k, t]) => '<button type="button" class="fch-chip' + (S.state === k ? ' on' : '') + '" data-fch-state="' + k + '">' + t
            + (d ? ' <b>' + num(d.n[k]) + '</b>' : '') + '</button>').join('');
        const sum = w.querySelector('.fch-sum'), body = w.querySelector('.fch-body');
        if (S.err) { sum.textContent = ''; body.innerHTML = '<div class="fch-empty err">' + S.err + '<br><button type="button" class="fcb-btn" data-fch="retry">🔄 ลองใหม่</button></div>'; return; }
        if (!d) { sum.textContent = ''; body.innerHTML = '<div class="fch-empty">⏳ กำลังโหลด…</div>'; return; }
        const span = S.q ? 'ค้น “' + esc(S.q) + '” จากทุกวัน' : (S.from === S.to ? dateTh(S.from) : dateTh(S.from) + ' – ' + dateTh(S.to));
        sum.innerHTML = '<b>' + span + '</b> · ปิดการ์ดแล้ว ' + num(d.n.all) + ' ใบ · ✂️ ตัดใหม่ ' + num(d.pcs.fresh) + ' ชิ้น' + (Number(d.pcs.shelf) ? ' · 🧺 หยิบจากชั้น ' + num(d.pcs.shelf) + ' ชิ้น' : '');
        const since = d.since ? dateTh(dayKey(d.since)) : '';
        body.innerHTML = S.rows.length
            ? rowsHtml(S.rows) + (S.rows.length < d.total ? '<div class="fch-more"><button type="button" class="fcb-btn" data-fch="more"' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? '⏳ กำลังโหลด…' : '⬇️ ดูเพิ่ม (เหลืออีก ' + num(d.total - S.rows.length) + ' ใบ)') + '</button></div>'
                : '<div class="fch-end">— ครบแล้ว ' + num(d.total) + ' ใบ —</div>')
            : '<div class="fch-empty">' + (S.q ? 'ไม่พบ “' + esc(S.q) + '” ในประวัติ' + (S.state !== 'all' ? ' (กรองอยู่: ' + STATES.find(x => x[0] === S.state)[1] + ')' : '') : 'ช่วงนี้ไม่มีการ์ดตัดสดที่ปิดแล้ว')
                + '<small>' + (since ? 'ประวัติเริ่มมีตั้งแต่ ' + since + ' · ' : '') + 'การ์ดที่ยังรอตัดอยู่ ดูที่หน้าหลัก</small></div>';
        ui().picLoad?.(body)?.catch?.(() => { });
    }

    async function fetchRows(more) {
        if (!S || !root()) return;
        const me = ++seq;
        S.busy = true; S.err = '';
        if (!more) { S.rows = []; S.data = null; }
        paint();
        try {
            const { data, error } = await db().rpc('rpc_fresh_cut_history', { p_from: S.from, p_to: S.to, p_q: S.q || null, p_state: S.state, p_limit: PAGE, p_offset: more ? S.rows.length : 0 });
            if (me !== seq || !S) return;   // กดเปลี่ยนช่วงวันระหว่างโหลด = ทิ้งผลเก่า
            if (error) throw error;
            const have = new Set(S.rows.map(r => r.id));   // มีการ์ดปิดเพิ่มระหว่างดู → แถวเลื่อน ไม่ให้ขึ้นซ้ำ
            S.rows = S.rows.concat((data?.rows || []).filter(r => !have.has(r.id)));
            S.data = data;
            if (more && !(data?.rows || []).length) S.data.total = S.rows.length;
        } catch (e) {
            if (me !== seq || !S) return;
            const m = String(e?.message || e);
            S.err = /rpc_fresh_cut_history|schema cache|PGRST202/i.test(m + (e?.code || '')) ? 'ยังเปิดดูไม่ได้ — ต้องรัน SQL “fresh-cut-history-20261224.sql” ก่อน'
                : e?.code === '42501' ? '⛔ ' + esc(m) : /fetch|network|load failed/i.test(m) ? 'เน็ตหลุดระหว่างโหลด' : 'โหลดประวัติไม่สำเร็จ: ' + esc(m);
        }
        S.busy = false;
        paint();
    }

    function setRange(from, to, key) {
        if (!from || !to) return;
        if (from > to) [from, to] = [to, from];
        Object.assign(S, { from, to, range: key || '', q: '' });
        const w = root();
        w.querySelector('#fchFrom').value = from; w.querySelector('#fchTo').value = to; w.querySelector('#fchQ').value = '';
        fetchRows();
    }

    function close() {
        const w = root();
        if (!w) return;
        seq++; clearTimeout(timer); S = null;
        w.remove();
        document.documentElement.classList.remove('fch-lock');
    }

    function open(q) {
        close();
        if (!db()) return;
        const [from, to] = rangeOf('7');
        S = { from, to, range: '7', q: String(q || '').trim(), state: 'all', rows: [], data: null, err: '', busy: false };
        const w = document.createElement('div');
        w.id = 'fchModal'; w.className = 'fch';
        w.innerHTML = '<div class="fch-box" role="dialog" aria-modal="true" aria-label="ประวัติงานตัดสด">'
            + '<div class="fch-head"><h3>📜 ประวัติงานตัดสด</h3><button type="button" class="fch-x" data-fch="close" aria-label="ปิด">✕</button></div>'
            + '<div class="fch-tools"><input type="search" id="fchQ" maxlength="80" autocomplete="off" placeholder="🔍 ค้นเลขใบงาน / ออเดอร์ / รหัสชิ้น / ชื่อคนตัด (ค้นจากทุกวัน)" value="' + esc(S.q) + '">'
            + '<div class="fch-dates">' + RANGES.map(([k, t]) => '<button type="button" class="fch-chip" data-fch-range="' + k + '">' + t + '</button>').join('')
            + '<span class="fch-pick"><input type="date" id="fchFrom" aria-label="ตั้งแต่วันที่" value="' + from + '" max="' + to + '"> ถึง <input type="date" id="fchTo" aria-label="ถึงวันที่" value="' + to + '" max="' + to + '"></span></div>'
            + '<div class="fch-states"></div></div><div class="fch-sum"></div><div class="fch-body"></div></div>';
        document.body.appendChild(w);
        document.documentElement.classList.add('fch-lock');
        w.addEventListener('click', ev => {
            if (ev.target === w) return close();
            const b = ev.target.closest('button');
            if (!b || !S) return;
            if (b.dataset.fch === 'close') close();
            else if (b.dataset.fch === 'more') { if (!S.busy) fetchRows(true); }
            else if (b.dataset.fch === 'retry') fetchRows();
            else if (b.dataset.fchRange) setRange(...rangeOf(b.dataset.fchRange), b.dataset.fchRange);
            else if (b.dataset.fchState && b.dataset.fchState !== S.state) { S.state = b.dataset.fchState; fetchRows(); }
        });
        w.querySelectorAll('input[type="date"]').forEach(i => i.addEventListener('change', () => {
            const a = w.querySelector('#fchFrom').value, z = w.querySelector('#fchTo').value;
            if (a && z) setRange(a, z, '');
        }));
        w.querySelector('#fchQ').addEventListener('input', ev => {
            clearTimeout(timer);
            timer = setTimeout(() => { if (!S) return; const v = ev.target.value.trim(); if (v !== S.q) { S.q = v; fetchRows(); } }, 400);
        });
        fetchRows();
    }

    document.addEventListener('click', ev => { if (ev.target.closest('[data-fch="open"]')) open(); });
    document.addEventListener('keydown', ev => {
        if (ev.key !== 'Escape' || !root()) return;
        const im = document.querySelector('.material-image-modal.open');   // เปิดรูปใหญ่ค้างอยู่ = ปิดรูปก่อน
        if (im) im.classList.remove('open'); else close();
    });

    const css = document.createElement('style');
    css.textContent = `
.fch { position: fixed; inset: 0; z-index: 9999; background: rgba(15,23,42,.55); display: flex; align-items: center; justify-content: center; padding: 14px; }
html.fch-lock { overflow: hidden; }
html.fch-lock #permission-page-navigation { visibility: hidden; }   /* ปุ่มเมนูลอย ไม่ให้ทับช่องค้น */
.fch-box { background: #f8fafc; color: #0f172a; border-radius: 14px; width: min(1080px, 100%); height: min(900px, 94vh); display: flex; flex-direction: column; overflow: hidden; }
.fch-head, .fch-tools, .fch-sum { flex: 0 0 auto; }
.fch-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px 16px 6px; }
.fch-head h3 { margin: 0; font-size: 1.2rem; color: #0f172a; }
.fch-x { border: 0; background: #e2e8f0; color: #0f172a; border-radius: 10px; width: 42px; height: 42px; font-size: 1.1rem; cursor: pointer; flex: 0 0 auto; }
.fch-tools { padding: 0 16px 8px; display: grid; gap: 8px; }
.fch-tools input { font: inherit; font-size: 16px; color: #0f172a; background: #fff; border: 1px solid #94a3b8; border-radius: 9px; padding: 8px 11px; box-sizing: border-box; min-width: 0; }
#fchQ { width: 100%; }
.fch-dates, .fch-states { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.fch-dates.off { opacity: .45; }
.fch-pick { display: inline-flex; align-items: center; gap: 6px; font-size: .88rem; }
.fch-pick input { padding: 5px 8px; font-size: 16px; }
.fch-chip { border: 1px solid #94a3b8; background: #fff; color: #0f172a; border-radius: 99px; padding: 7px 14px; font: inherit; font-size: .88rem; font-weight: 600; cursor: pointer; }
.fch-chip.on { background: #0f172a; border-color: #0f172a; color: #fff; }
.fch-sum { padding: 7px 16px; font-size: .92rem; background: #e2e8f0; color: #0f172a; min-height: 1.5em; line-height: 1.5; }
.fch-body { flex: 1 1 auto; overflow: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; padding: 4px 16px 18px; }
.fch-day { position: sticky; top: -4px; z-index: 1; margin: 0 -16px 8px; padding: 9px 16px 5px; background: #f8fafc; color: #334155; font-size: .95rem; }
.fch-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 400px), 1fr)); gap: 10px; align-items: start; margin-bottom: 8px; }
.fch-card { background: #fff; border: 1px solid #cbd5e1; border-left: 7px solid var(--kc, #cbd5e1); border-radius: 11px; padding: 9px 12px; display: grid; gap: 6px; min-width: 0; overflow-wrap: anywhere; }
.fch-top { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.fch-top .fcb-kind { font-size: .8rem; font-weight: 700; }
.fch-st { border-radius: 99px; padding: 2px 10px; font-size: .82rem; font-weight: 700; }
.fch-st.ok { background: #dcfce7; color: #166534; } .fch-st.no { background: #fee2e2; color: #991b1b; } .fch-st.sy { background: #e2e8f0; color: #334155; }
.fch-when { margin-left: auto; font-weight: 700; font-size: .9rem; color: #334155; }
.fch-main { display: flex; gap: 10px; align-items: center; }
.fch-main .fcb-ppic { border: 1px solid #e2e8f0; }
.fch-main .fcb-ppic:empty { background: #f1f5f9; }
.fch-txt { min-width: 0; }
.fch-no b { font-size: 1.1rem; } .fch-no span { color: #475569; font-size: .86rem; }
.fch-no span, .fch-code span { display: inline-block; }
.fch-code { font-size: .8rem; color: #64748b; }
.fch-res { background: #f1f5f9; border-radius: 8px; padding: 5px 9px; font-size: .9rem; }
.fch-nw { white-space: nowrap; }
.fch-steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; font-size: .87rem; line-height: 1.45; }
.fch-steps li { display: grid; grid-template-columns: auto 1fr; gap: 9px; }
.fch-steps time { color: #64748b; white-space: nowrap; font-variant-numeric: tabular-nums; }
.fch-steps small { color: #64748b; } .fch-note { color: #92400e; }
.fch-more, .fch-end, .fch-empty { text-align: center; padding: 14px 6px; color: #475569; }
.fch-empty { padding: 46px 10px; font-size: 1.02rem; } .fch-empty small { display: block; margin-top: 6px; } .fch-empty.err { color: #991b1b; line-height: 2.4; }
.fcb-hist { float: right; margin: -3px 0 4px 8px; }
.fcb-idle { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; font-weight: 600; font-size: .95rem; }
.fcb-idle .fcb-hist { float: none; margin: 0; }
.fcb.idle { padding: 7px 12px; border-width: 1px; border-color: #cbd5e1; background: transparent; }
@media print { .fch, .fcb-hist, .fcb-idle { display: none !important; } }
@media (max-width: 640px) {
  .fch { padding: 0; } .fch-box { width: 100%; height: 100%; height: 100dvh; border-radius: 0; }
  .fch-head { padding: 8px 12px 4px; } .fch-tools { padding: 0 12px 7px; gap: 7px; } .fch-sum { padding: 6px 12px; font-size: .86rem; } .fch-body { padding: 4px 10px 100px; } .fch-day { margin: 0 -10px 6px; padding: 8px 12px 4px; }
  .fch-chip { padding: 7px 11px; font-size: .84rem; } .fch-pick { width: 100%; } .fch-pick input { flex: 1 1 0; }
  .fch-states { flex-wrap: nowrap; overflow-x: auto; margin: 0 -12px; padding: 0 12px; scrollbar-width: none; } .fch-states .fch-chip { flex: 0 0 auto; }
}`;
    document.head.appendChild(css);
    window.FreshCutHistory = { open, close };
})();
