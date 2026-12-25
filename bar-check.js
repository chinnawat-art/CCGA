// ============================================================
// 📷 ตรวจของ (เจ้าของสั่ง 25/12/2569) — ถ่ายหัวมัด → AI อ่านหน้าตัดว่ามีรุ่นไหนกี่เส้น → เทียบกับใบขายในการ์ด 🛍️ รอหยิบให้ลูกค้า (หน้า 🧱)
//   • เตือนอย่างเดียว ไม่ล็อกปุ่ม ✅ หยิบแล้ว · AI ไม่รู้ว่าใบขายสั่งอะไร · อ่านไม่ชัด = ❓ ให้นับเอง ห้ามขึ้น ✅
//   • รูปบอกได้แค่ "รุ่น + จำนวน" · ความยาวดูจากหน้าตัดไม่ได้ · สีเตือนเฉพาะขาวสลับดำ
//   • เลือกรุ่น AI / เปิดให้ฝ่ายสต๊อก / จำนวนรูปต่อวัน = CEO ตั้งในแท็บ "ฉัน" · ฐาน: bar-check-20261225.sql · ตัวอ่านรูป: bar-check-edge/index.ts
// ============================================================
(function () {
    'use strict';
    const BUCKET = 'bar-checks', PER_SHEET = 30, MAX_REFS = 150, CATALOG_MAX = 60, THB = 35;
    const nk = s => String(s || '').toLowerCase().replace(/[\s-]+/g, '');
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const tone = c => /ดำ/.test(c || '') ? 'ดำ' : /ขาว/.test(c || '') ? 'ขาว' : '';

    // ---------- เทียบรูปกับใบขาย (คิดล้วน ๆ ไม่แตะจอ) ----------
    // want = [{item_id, label, color, bar, len, n}] · checks = รูปทั้งหมดของใบ · คืน {state, head, rows:[{state, name, text}], extra:[{state, text}]}
    function compare(want, checks) {
        const read = checks.filter(c => c.status === 'ok' && c.result), waiting = checks.filter(c => c.status === 'asking').length;
        const keyOf = id => { for (const c of checks) { const r = (c.refs || []).find(x => (x.items || []).includes(id)); if (r) return r.key; } return ''; };
        const rows = new Map(), label = {}, sure = {}, tones = {}, vague = [];
        let unread = 0;
        want.filter(w => w.n > 0).forEach(w => {
            const k = keyOf(w.item_id), id = k || '?' + (w.item_id || w.label);
            if (!rows.has(id)) rows.set(id, { key: k, names: [], colors: new Set(), lens: new Set(), units: new Set(), need: 0 });
            const r = rows.get(id);
            r.need += Number(w.n); r.colors.add(w.color || ''); r.lens.add(String(w.len || '')); r.units.add(w.bar ? 'ท่อน' : 'เส้น');
            if (!r.names.includes(w.label)) r.names.push(w.label);
        });
        read.forEach(c => {
            const by = new Map((c.refs || []).map(r => [r.n, r]));
            (c.result.groups || []).forEach(g => {
                const r = by.get(g.ref); if (!r) { unread += g.count; return; }
                label[r.key] = r.label;
                if (g.conf === 'sure') { sure[r.key] = (sure[r.key] || 0) + g.count; const t = tones[r.key] = tones[r.key] || {}; t[g.color] = (t[g.color] || 0) + g.count; }
                else vague.push({ k: r.key, alts: (g.alts || []).map(n => (by.get(n) || {}).key).filter(Boolean), n: g.count });
            });
            unread += (c.result.unreadable || []).reduce((n, u) => n + Number(u.count || 1), 0);
        });
        const out = [], extra = [];
        rows.forEach(r => {
            const unit = r.units.size === 1 ? [...r.units][0] : 'ชิ้น', name = r.names.join(' + '), need = r.need;
            const add = (state, text) => out.push({ state, name, text });
            if (!r.key) { add('ask', 'ไม่มีรูปหน้าตัดให้เทียบ นับเอง ' + need + ' ' + unit); return; }
            const s = sure[r.key] || 0, gap = need - s;
            const mine = vague.filter(v => v.k === r.key).reduce((n, v) => n + v.n, 0);
            const maybe = vague.filter(v => v.k !== r.key && v.alts.includes(r.key) && !rows.has(v.k)).reduce((n, v) => n + v.n, 0);
            const other = vague.filter(v => v.k !== r.key && v.alts.includes(r.key) && rows.has(v.k)).reduce((n, v) => n + v.n, 0);
            const wantTone = r.colors.size === 1 ? tone([...r.colors][0]) : '', bad = wantTone === 'ดำ' ? 'ขาว' : wantTone === 'ขาว' ? 'ดำ' : '';
            if (gap < 0) add('warn', 'เห็น ' + s + ' ' + unit + ' ใบขายสั่ง ' + need + ' (เกิน ' + -gap + ')');
            else if (bad && (tones[r.key] || {})[bad]) add('warn', 'สีในรูปดูเป็นสี' + bad + ' แต่ใบขายสั่งสี' + wantTone);
            else if (!gap) {
                if (mine + maybe) add('ask', 'เห็นชัด ' + need + ' ' + unit + ' แต่มีอีก ' + (mine + maybe) + ' เส้นที่ไม่แน่ใจ นับเอง');
                else if (r.colors.size > 1) add('ask', 'ครบ ' + need + ' ' + unit + ' แต่ใบนี้มีหลายสี แยกสีเอง');
                else add('ok', 'ครบ ' + need + ' ' + unit + (r.lens.size > 1 ? ' (มีหลายความยาว วัดเอง)' : ''));
            } else {
                const could = mine + maybe + other + unread;
                if (waiting) add('wait', s ? 'เห็นแล้ว ' + s + ' จาก ' + need + ' ' + unit : 'รอผลอ่านรูป');
                else if (mine === gap && !maybe && !unread) add('ask', 'น่าจะครบ ' + need + ' ' + unit + ' แต่ ' + gap + ' ' + unit + 'ไม่ชัด นับเอง');
                else if (could >= gap) add('ask', (s ? 'เห็นชัด ' + s + ' จาก ' + need + ' ' + unit : 'ยังดูไม่ออก (ต้องมี ' + need + ' ' + unit + ')') + ' ที่เหลือไม่ชัด นับเอง');
                else if (!s && !could) add('warn', 'ยังไม่เห็นในรูป (ต้องมี ' + need + ' ' + unit + ')');
                else add('warn', 'เห็น ' + s + ' จาก ' + need + ' ' + unit + (could ? ' (ไม่ชัดอีก ' + could + ')' : ' ขาด ' + gap));
            }
        });
        const keys = new Set([...rows.values()].map(r => r.key).filter(Boolean));
        const blind = [...rows.values()].some(r => !r.key);   // ใบนี้มีรุ่นที่ไม่มีรูปแบบ → เส้นนอกใบอาจเป็นรุ่นนั้นก็ได้ ห้ามฟันธงว่าหยิบผิด
        Object.keys(sure).filter(k => !keys.has(k)).forEach(k => extra.push(blind ? { state: 'ask', text: 'มี ' + sure[k] + ' เส้นที่คล้าย ' + label[k] + ' (ไม่มีในใบขาย) อาจเป็นรุ่นที่ไม่มีรูปให้เทียบ ดูเอง' } : { state: 'warn', text: label[k] + ' ' + sure[k] + ' เส้น ไม่มีในใบขาย' }));
        vague.filter(v => !keys.has(v.k) && !v.alts.some(a => keys.has(a))).forEach(v => extra.push({ state: 'ask', text: 'มี ' + v.n + ' เส้นที่ไม่แน่ใจ อาจเป็น ' + label[v.k] + ' (ไม่มีในใบขาย)' }));
        if (unread) extra.push({ state: 'ask', text: 'มีอีกประมาณ ' + unread + ' เส้นที่อ่านไม่ออก' });
        const all = out.concat(extra), has = s => all.some(x => x.state === s);
        const state = !read.length ? (waiting ? 'wait' : 'none') : has('warn') ? 'warn' : waiting ? 'wait' : has('ask') ? 'ask' : 'ok';
        const head = { wait: 'กำลังอ่านรูป ประมาณ 1–2 นาที ไปทำอย่างอื่นก่อนได้', warn: 'ไม่ตรงกับใบขาย เช็กก่อนกดหยิบแล้ว', ask: 'บางรุ่นดูจากรูปไม่ชัด นับเองตามนี้', ok: 'รุ่นและจำนวนตรงกับใบขาย', none: '' }[state];
        return { state, head, rows: read.length ? out : [], extra };
    }

    // ---------- เตรียมรูป ----------
    const openImg = blob => new Promise((ok, no) => {
        const u = URL.createObjectURL(blob), im = new Image();
        im.onload = () => { setTimeout(() => URL.revokeObjectURL(u), 60000); ok(im); };
        im.onerror = () => { URL.revokeObjectURL(u); no(new Error('เปิดรูปนี้ไม่ได้ — ถ่ายใหม่อีกครั้ง')); };
        im.src = u;
    });
    function cut(im, x, y, w, h, max, zoom) {
        const z = Math.min(max / Math.max(w, h), zoom || 1), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * z)); c.height = Math.max(1, Math.round(h * z));
        const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(im, x, y, w, h, 0, 0, c.width, c.height);
        return c;
    }
    const done = c => { c.width = c.height = 0; };   // คืนแรมทันที (iPhone จำกัดแรมของแคนวาส)
    const b64 = (c, type, q) => { const s = c.toDataURL(type, q).split(',')[1]; done(c); return s; };
    const toBlob = (c, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('เตรียมรูปไม่สำเร็จ — ถ่ายใหม่อีกครั้ง')), 'image/jpeg', q));
    // รูปเก็บเป็นหลักฐาน + รูปเต็มให้ AI + รูปซูมซ้อนเหลื่อม 18% (หน้าตัดเล็ก ต้องเห็นเขี้ยว/ตะขอ)
    async function prepare(file) {
        const im = await openImg(file), W = im.naturalWidth, H = im.naturalHeight;
        if (Math.min(W, H) < 500) throw new Error('รูปเล็กเกินไป อ่านหน้าตัดไม่ออก — ถ่ายใหม่ด้วยกล้องมือถือ');
        const k = cut(im, 0, 0, W, H, 3200);
        let keep = await toBlob(k, .85); if (keep.size > 4.8e6) keep = await toBlob(k, .6); done(k);
        const photo = b64(cut(im, 0, 0, W, H, 2000), 'image/jpeg', .85);
        const cols = W / H > 1.6 ? 3 : 2, rows = H / W > 1.6 ? 3 : 2, ov = .18, tw = W / (cols - (cols - 1) * ov), th = H / (rows - (rows - 1) * ov), zooms = [];
        const vn = rows === 3 ? ['บน', 'กลาง', 'ล่าง'] : ['บน', 'ล่าง'], hn = cols === 3 ? ['ซ้าย', 'กลาง', 'ขวา'] : ['ซ้าย', 'ขวา'];
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
            const x = Math.floor(c * tw * (1 - ov)), y = Math.floor(r * th * (1 - ov));
            zooms.push({ name: 'แถว' + vn[r] + ' ด้าน' + hn[c], data: b64(cut(im, x, y, Math.min(W - x, tw), Math.min(H - y, th), 1800, 2), 'image/jpeg', .82) });
        }
        return { keep, photo, zooms };
    }
    async function getPic(url) {
        for (let i = 0; i < 2; i++) {
            const c = new AbortController(), t = setTimeout(() => c.abort(), 12000);
            try { const r = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal: c.signal }); if (r.ok) return await openImg(await r.blob()); }
            catch (e) { /* ลองอีกครั้ง */ } finally { clearTimeout(t); }
        }
        return null;
    }
    function trim(im) {   // ตัดขอบขาวรอบหน้าตัด
        const c = cut(im, 0, 0, im.naturalWidth || 400, im.naturalHeight || 400, 900), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
        for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; if (d[i] + d[i + 1] + d[i + 2] < 690) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
        return x1 < 0 ? null : { c, x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
    }
    async function drawSheets(list) {   // แผ่นรูปแบบ: ช่องละรุ่น มีเลข # มุมบนซ้าย
        const CW = 256, CH = 236, COL = 6, sheets = [];
        for (let s = 0; s < list.length; s += PER_SHEET) {
            const part = list.slice(s, s + PER_SHEET), c = document.createElement('canvas');
            c.width = CW * COL; c.height = CH * Math.ceil(part.length / COL);
            const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.font = 'bold 26px Arial, sans-serif'; g.textBaseline = 'top';
            part.forEach((r, i) => {
                const x = i % COL * CW, y = Math.floor(i / COL) * CH, p = r.pic, z = Math.min((CW - 28) / p.w, (CH - 54) / p.h), w = p.w * z, h = p.h * z;
                g.strokeStyle = '#999'; g.strokeRect(x + .5, y + .5, CW - 1, CH - 1);
                g.drawImage(p.c, p.x, p.y, p.w, p.h, x + (CW - w) / 2, y + 40 + (CH - 50 - h) / 2, w, h);
                g.fillStyle = '#c00000'; g.fillText('#' + r.n, x + 8, y + 6);
            });
            sheets.push(b64(c, 'image/png'));
        }
        list.forEach(r => { done(r.pic.c); delete r.pic; });
        return sheets;
    }
    const uuid = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16));

    // ---------- ส่วนที่ต่อกับหน้า 🧱 ----------
    // ctx: { db, rpc, esc, num, fmtDate, who, items(), item(id), itemName(x), pic(id), loadPics(), models(brand), dlg, openDlg, ask, toast, repaint() }
    function create(ctx) {
        // เบราว์เซอร์แจ้ง "กล่องปิดแล้ว" ช้า (จอดับ/สลับแอประหว่างรอ AI = ช้าเป็นนาที) → ปิดเองให้จบก่อน และไม่รับแจ้งที่ค้างจากกล่องเก่า
        const shut = () => { const d = ctx.dlg; if (!d.open) return; const f = d.onclose; d.close(); d.onclose = null; if (f) f.call(d); };
        const openDlg = html => { shut(); ctx.openDlg(html); };
        const closed = fn => { ctx.dlg.onclose = () => { if (ctx.dlg.open) return; ctx.dlg.onclick = ctx.dlg.onclose = null; fn(); }; };
        const { esc, num } = ctx, sheetCache = {}, busy = {}, polling = new Set();
        let cfg = null, off = false, checks = [];
        const ICON = { ok: '✅', warn: '⚠️', ask: '❓', wait: '⏳', none: '' };
        const mine = sale => checks.filter(c => c.sale_id === sale);
        const canAct = () => !!(cfg && cfg.show);

        async function boot() {
            if (off) return;
            try { cfg = await ctx.rpc('rpc_bar_check_boot'); }
            catch (e) { if (/rpc_bar_check_boot|does not exist|schema cache/i.test(e.message)) off = true; cfg = cfg && !off ? cfg : null; return; }   // ยังไม่ได้รัน SQL = ไม่มีปุ่ม หน้าอื่นใช้ได้ตามเดิม
            const old = checks; checks = (cfg.open || []).map(c => { const o = old.find(x => x.id === c.id); return o && o.status === 'error' && c.status === 'asking' ? o : c; });
            checks.filter(c => c.status === 'asking').forEach(c => poll(c));
        }
        // ผลอ่านมาทีหลัง → ถามทุก 3 วิ (ไม่เกิน 5 นาทีครึ่ง) · ปิดหน้าไปแล้วเปิดใหม่ก็ถามต่อเอง
        async function poll(c) {
            if (polling.has(c.id)) return; polling.add(c.id);
            try {
                for (let end = Date.now() + 330000, last = false; !last;) {
                    await sleep(3000); last = Date.now() > end;   // จอดับนานจนเลยเวลา → ตื่นมาถามอีก 1 ครั้งก่อนเลิก
                    let r = null; try { r = (await ctx.rpc('rpc_bar_check_get', { p_sale: null, p_id: c.id }))[0]; } catch (e) { continue; }   // เน็ตหลุดชั่วคราว = ถามใหม่
                    if (!r) return;                       // ถูกเอาออก/ถ่ายใหม่แทนแล้ว
                    if (r.status === 'asking') continue;
                    put(r); if (!r.sale_id) return r;
                    const v = verdict(r.sale_id);
                    ctx.repaint();
                    ctx.toast((nameOf[r.sale_id] || '📷') + ': ' + (r.status !== 'ok' ? 'AI อ่านรูปไม่สำเร็จ นับเองได้เลย' : ICON[v.state] + ' ' + (v.head || 'อ่านรูปแล้ว')), 6000);
                    return r;
                }
                const x = checks.find(y => y.id === c.id); if (x) x.status = 'error'; ctx.repaint();
            } finally { polling.delete(c.id); }
        }
        function put(r) { const i = checks.findIndex(x => x.id === r.id); if (i >= 0) checks[i] = r; else if (r.sale_id) checks.push(r); }

        // เส้นที่ต้องหยิบ: การ์ดที่เปิดอยู่ใช้ยอดสด · ใบเก่าใช้ยอดที่จดไว้ตอนถ่าย
        const wantOf = l => { const x = ctx.item(l.item_id); return { item_id: l.item_id, label: x ? ctx.itemName(x) : ctx.clean(l.name), color: x ? x.color : l.name, len: x ? x.length_cm : '', bar: l.kind === 'bar', n: l.n }; };
        const live = {}, nameOf = {};
        function verdict(sale) { return compare((live[sale] || []).map(wantOf), mine(sale)); }

        const li = x => '<li class="' + x.state + '"><i>' + ICON[x.state] + '</i><span>' + (x.name ? '<b>' + esc(x.name) + '</b> ' : '') + esc(x.text) + '</span></li>';
        const verdictHtml = v => (v.head ? '<p class="bch ' + v.state + '">' + ICON[v.state] + ' ' + esc(v.head) + '</p>' : '') + (v.rows.length || v.extra.length ? '<ul class="bcl">' + v.rows.concat(v.extra).map(li).join('') + '</ul>' : '');
        const picState = c => c.status === 'asking' ? 'กำลังอ่าน…' : c.status === 'ok' ? 'อ่านแล้ว' : 'อ่านไม่สำเร็จ';
        const picBtns = (cs, act) => '<div class="chips">' + cs.map((c, i) => '<button class="chip" type="button" data-' + act + ' data-id="' + c.id + '">📷 รูป ' + (i + 1) + ' · ' + picState(c) + '</button>').join('') + '</div>';

        // ส่วนในการ์ด (เรียกตอนวาดการ์ด)
        function html(b) {
            nameOf[b.sale_id] = b.customer;
            live[b.sale_id] = b.lines.filter(l => l.can > 0).map(l => ({ item_id: l.item_id, name: l.name, kind: l.kind, n: l.can }));
            const cs = mine(b.sale_id), up = busy[b.sale_id];
            if (!cfg || (!cfg.show && !cs.length)) return '';
            const btn = !canAct() ? '' : '<button class="cb sec" type="button" data-a="bcshoot" data-id="' + esc(b.sale_id) + '"' + (up ? ' disabled' : '') + '>' + (up ? '⏳ ' + esc(up) : cs.length ? '📷 ถ่ายกองอื่นเพิ่ม' : '📷 ตรวจของ') + '</button>';
            return '<div class="bck">' + (cs.length ? verdictHtml(verdict(b.sale_id)) + picBtns(cs, 'a="bcopen"')
                    + '<p class="hint">อ่านจากรูปอาจผิดได้ ให้นับของจริงเป็นหลัก · รูปไม่บอกความยาว</p>' + btn
                : btn + '<p class="hint">ถ่ายหัวมัดทีละกอง ใกล้ ๆ ให้ตรงหน้าปลายเส้น เอาฟิล์มหรือกระดาษที่บังปลายออกก่อน</p>') + '</div>';
        }

        // ---------- ถ่าย → ส่ง ----------
        function choose(camera) {
            return new Promise(ok => {
                document.querySelectorAll('.bc-file').forEach(x => x.remove());
                const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.className = 'bc-file'; f.hidden = true; if (camera) f.setAttribute('capture', 'environment');
                f.onchange = () => { const x = f.files && f.files[0]; f.remove(); ok(x || null); };
                document.body.appendChild(f); f.click();
            });
        }
        // แผ่นรูปแบบของยี่ห้อที่อยู่ในใบ: ทุกรุ่นที่มีในสต็อก + รุ่นอื่นในแค็ตตาล็อก (รวมไม่เกิน 60 รุ่น) → หยิบผิดรุ่นก็รู้
        function sheetsFor(brands) {
            const keys = [...new Set(brands.map(nk))].sort(), id = keys.join('|') + '#' + ctx.items().length;
            if (!sheetCache[id]) sheetCache[id] = (async () => {
                await ctx.loadPics();
                const map = new Map(), many = keys.length > 1;
                const add = (url, brand, name, item) => { if (!map.has(url)) map.set(url, { names: [], items: [] }); const r = map.get(url), n = (many ? brand + ' ' : '') + name; if (!r.names.includes(n)) r.names.push(n); if (item) r.items.push(item); };
                ctx.items().filter(x => keys.includes(nk(x.brand))).forEach(x => { const u = ctx.pic(x.item_id); if (u) add(u, x.brand, x.model, x.item_id); });
                for (const k of keys) {
                    const ms = (await ctx.models(k).catch(() => [])).filter(m => m.img && !map.has(m.img));
                    if (map.size + new Set(ms.map(m => m.img)).size <= CATALOG_MAX) ms.forEach(m => add(m.img, m.brand, m.value));
                }
                const all = [...map].map(([key, r]) => ({ key, label: r.names.join(' / ').slice(0, 90), items: r.items })).sort((a, b) => a.label < b.label ? -1 : 1).slice(0, MAX_REFS);
                let i = 0; await Promise.all(Array.from({ length: 8 }, async () => { while (i < all.length) { const r = all[i++], im = await getPic(r.key); r.pic = im && trim(im); } }));
                const refs = all.filter(r => r.pic); refs.forEach((r, n) => { r.n = n + 1; });
                if (!refs.length) throw new Error(all.length ? 'โหลดรูปหน้าตัดไม่ได้ — เช็กเน็ตแล้วลองใหม่' : 'รุ่นในใบนี้ยังไม่มีรูปหน้าตัดในระบบ นับเองครับ');
                return { sheets: await drawSheets(refs), refs };
            })().catch(e => { delete sheetCache[id]; throw e; });
            return sheetCache[id];
        }
        async function submit(file, sale, brands, replace, say) {
            const name = await ctx.who(); if (!name) return null;
            say('กำลังเตรียมรูป…');
            const [ref, p] = await Promise.all([sheetsFor(brands), prepare(file)]);
            say('กำลังส่งรูป…');
            const d = new Date(Date.now() + 7 * 3600e3).toISOString(), path = d.slice(0, 4) + d.slice(5, 7) + '/' + uuid() + '.jpg', st = ctx.db.storage.from(BUCKET);
            const up = await st.upload(path, p.keep, { contentType: 'image/jpeg', upsert: false });
            if (up.error) throw new Error('ส่งรูปไม่สำเร็จ — เช็กเน็ตแล้วลองใหม่');
            let c;
            try { c = await ctx.rpc('rpc_bar_check_begin', { p: { sale_id: sale, path, name, refs: ref.refs, replace: replace || null } }); }
            catch (e) { st.remove([path]).catch(() => {}); throw e; }
            if (replace) checks = checks.filter(x => x.id !== replace);
            put(c);
            // รูปถูกเก็บไว้กับใบแล้ว · จากนี้ถ้า AI มีปัญหา รูปยังอยู่ นับเองต่อได้
            try {
                const { data: { session } } = await ctx.db.auth.getSession(), conf = window.SUPABASE_CONFIG;
                if (!session) throw new Error('ล็อกอินหมดอายุ — รีเฟรชหน้าแล้วล็อกอินใหม่');
                const r = await fetch(conf.URL + '/functions/v1/bar-check', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: conf.KEY, Authorization: 'Bearer ' + session.access_token }, body: JSON.stringify({ id: c.id, sheets: ref.sheets, photo: p.photo, zooms: p.zooms }) });
                const o = await r.json().catch(() => ({}));
                if (!o.ok) throw new Error(o.error || (r.status === 404 ? 'ตัวอ่านรูปยังไม่ได้ติดตั้ง — แจ้งผู้ดูแลระบบ' : 'ตัวอ่านรูปขัดข้อง'));
            } catch (e) {
                const m = /fetch|network|load failed/i.test(e.message || '') ? 'ต่อตัวอ่านรูปไม่ได้' : e.message;
                c.status = 'error'; c.why = m; throw new Error('เก็บรูปไว้แล้ว แต่ให้ AI อ่านไม่ได้: ' + m + ' · นับเองไปก่อนได้เลย');
            }
            return c;
        }
        const brandsOf = sale => [...new Set((live[sale] || []).map(l => (ctx.item(l.item_id) || {}).brand).filter(Boolean))];
        async function shoot(sale, replace, blob) {
            if (busy[sale]) return;
            const file = blob || await choose(true); if (!file || busy[sale]) return;
            const say = t => { busy[sale] = t; ctx.repaint(); };
            try {
                const brands = brandsOf(sale); if (!brands.length) throw new Error('รุ่นในใบนี้ยังไม่มีรูปหน้าตัดในระบบ นับเองครับ');
                const c = await submit(file, sale, brands, replace, say); if (c) poll(c);
            } catch (e) { ctx.toast('❌ ' + e.message, 8000); }
            finally { delete busy[sale]; ctx.repaint(); }
        }

        // ---------- ดูรูป + ที่อ่านได้ ----------
        async function show(c, title, editable) {
            const by = new Map((c.refs || []).map(r => [r.n, r])), r = c.result || {};
            const row = g => { const x = by.get(g.ref) || {}; return '<div class="row st"><span class="th"><img src="' + esc(x.key || '') + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()"></span><span class="g"><strong>' + esc(x.label || '') + '</strong><small>' + esc(g.where) + '</small><small>' + (g.conf === 'sure' ? '<span class="plus">เห็นชัด</span>' : '<b class="bcu">ไม่แน่ใจ</b>' + (g.alts || []).map(n => ' หรือ ' + esc((by.get(n) || {}).label || '')).join('')) + ' · ' + esc(g.why) + '</small></span><span class="qty"><b>' + num(g.count) + '</b><small>เส้น</small></span></div>'; };
            openDlg('<h2>' + esc(title) + '</h2><p class="muted">' + esc(c.who) + ' ถ่ายเมื่อ ' + esc(ctx.fmtDate(c.at)) + '</p><div class="bcimg"><span class="muted">กำลังโหลดรูป…</span></div>'
                + (c.status === 'asking' ? '<p class="bch wait">⏳ กำลังอ่านรูป ประมาณ 1–2 นาที</p>' : c.status !== 'ok' ? '<p class="bch ask">❓ AI อ่านรูปนี้ไม่สำเร็จ' + (c.why ? ' (' + esc(c.why) + ')' : '') + ' นับเองได้เลย</p>'
                    : '<h3 class="bct">ที่อ่านได้จากรูปนี้</h3>' + ((r.groups || []).length ? '<div class="list">' + r.groups.map(row).join('') + '</div>' : '<p>ไม่เห็นปลายเส้นในรูปนี้</p>')
                        + (r.unreadable || []).map(u => '<p class="hint">❓ อ่านไม่ออกประมาณ ' + num(u.count) + ' เส้น: ' + esc(u.where) + (u.why ? ' (' + esc(u.why) + ')' : '') + '</p>').join('') + (r.advice ? '<div class="said"><b>ถ่ายใหม่ให้ชัดขึ้น</b> ' + esc(r.advice) + '</div>' : ''))
                + '<div class="bcb">' + (editable ? '<button class="cb" type="button" data-d="again">📷 ถ่ายใหม่แทนรูปนี้</button>' + (c.status !== 'ok' && c.status !== 'asking' ? '<button class="cb sec" type="button" data-d="retry">ให้ AI อ่านรูปเดิมอีกครั้ง</button>' : '') + '<button class="cb dng" type="button" data-d="del">เอารูปนี้ออก</button>' : '') + '<button class="cb sec" type="button" data-d="no">ปิด</button></div>');
            const dlg = ctx.dlg, box = dlg.querySelector('.bcimg'), h = dlg.querySelector('h2'); h.tabIndex = -1; h.style.outline = 'none'; h.focus(); dlg.scrollTop = 0;   // กล่องยาว เบราว์เซอร์เลื่อนไปที่ปุ่มแรกเอง
            const act = await new Promise(ok => {
                let a = '';
                dlg.onclick = e => { const b = e.target.closest('[data-d]'); if (b) { a = b.dataset.d; if (a === 'again') { const f = choose(true); dlg.close(); f.then(x => x && shoot(c.sale_id, c.id, x)); a = ''; return; } dlg.close(); } };
                closed(() => ok(a));
                ctx.db.storage.from(BUCKET).createSignedUrl(c.path, 3600).then(({ data, error }) => { if (!box.isConnected) return; box.innerHTML = error || !data ? '<span class="muted">เปิดรูปไม่ได้</span>' : '<a href="' + esc(data.signedUrl) + '" target="_blank" rel="noopener"><img src="' + esc(data.signedUrl) + '" alt="รูปหัวมัดที่ถ่ายไว้"></a>'; });
            });
            if (act === 'retry') {
                const { data, error } = await ctx.db.storage.from(BUCKET).download(c.path);
                if (error || !data) ctx.toast('❌ เปิดรูปเดิมไม่ได้ ถ่ายใหม่แทน', 6000); else await shoot(c.sale_id, c.id, data);
            }
            if (act === 'del' && await ctx.ask({ title: 'เอารูปนี้ออกจากการตรวจไหม', msg: 'ใช้ตอนถ่ายผิดกองหรือถ่ายซ้ำกองเดิม จำนวนในรูปนี้จะไม่ถูกนับรวม', ok: 'เอาออก', danger: true })) {
                try { const name = await ctx.who(); if (!name) return; await ctx.rpc('rpc_bar_check_remove', { p_id: c.id, p_name: name }); checks = checks.filter(x => x.id !== c.id); ctx.repaint(); ctx.toast('เอารูปออกแล้ว'); }
                catch (e) { ctx.toast('❌ ' + e.message, 6000); }
            }
        }
        function open(id) {
            const c = checks.find(x => x.id === id); if (!c) return;
            const n = mine(c.sale_id).findIndex(x => x.id === id) + 1;
            return show(c, 'รูป ' + n, canAct());
        }
        async function past(sale) {   // ใบที่หยิบไปแล้ว: ดูย้อนหลังอย่างเดียว
            const cs = await ctx.rpc('rpc_bar_check_get', { p_sale: sale, p_id: null }); if (!cs.length) { ctx.toast('ไม่มีรูปของใบนี้แล้ว'); return; }
            const p = (cfg.past || []).find(x => x.sale_id === sale) || {};
            openDlg('<h2>📷 รูปตรวจของ ' + esc(p.sale_no || '') + '</h2><p class="muted">' + esc(p.customer || '') + '</p>' + verdictHtml(compare(cs[cs.length - 1].want.map(wantOf), cs)) + picBtns(cs, 'p') + '<div class="dacts one"><button class="cb sec" type="button" data-d="no">ปิด</button></div>');
            const id = await new Promise(ok => { let v = 0; ctx.dlg.onclick = e => { const b = e.target.closest('[data-p]'); if (b) v = Number(b.dataset.id); if (b || e.target.closest('[data-d]')) ctx.dlg.close(); }; closed(() => ok(v)); });
            if (id) { await show(cs.find(x => x.id === id), 'รูป ' + (cs.findIndex(x => x.id === id) + 1) + ' · ' + (p.sale_no || ''), false); return past(sale); }
        }

        // ---------- แท็บ "ฉัน": ประวัติรูป + ตั้งค่า (CEO) ----------
        const pastBtn = no => { const x = cfg && (cfg.past || []).find(y => y.sale_no === no); return x ? '<button class="lnk sm" type="button" data-a="bcpast" data-id="' + esc(x.sale_id) + '">📷 ดูรูปตรวจของ</button>' : ''; };   // รายการหยิบแล้วมีแต่เลขใบขาย
        function meHtml() {
            if (!cfg) return '';
            const a = cfg.admin, ps = cfg.past || [];
            return (a ? '<h3 class="sect">📷 ตรวจของด้วยรูป (เห็นเฉพาะ CEO)</h3><div class="card"><p>' + (cfg.enabled ? '<b class="plus">เปิดให้ฝ่ายสต๊อกใช้แล้ว</b>' : '<b>ยังปิดอยู่</b> ตอนนี้เห็นปุ่มคนเดียวคือ CEO') + '</p>'
                    + '<p class="muted">เดือนนี้อ่าน ' + num(a.n) + ' รูป ค่า AI ประมาณ ' + num(Math.round(a.usd * THB * 100) / 100) + ' บาท' + (a.n ? ' (รูปละ ' + num(Math.round(a.usd * THB / a.n * 100) / 100) + ' บาท)' : '') + (a.fail ? ' · อ่านไม่สำเร็จ ' + num(a.fail) + ' รูป' : '') + '</p>'
                    + (a.last_err && a.fail ? '<p class="hint">ครั้งล่าสุดที่อ่านไม่สำเร็จ: ' + esc(a.last_err) + '</p>' : '')
                    + '<div class="bcb"><button class="cb" type="button" data-a="bctry">📷 ลองอ่านรูป</button><button class="cb sec" type="button" data-a="bctoggle">' + (cfg.enabled ? '⏸ ปิดไว้ก่อน' : 'เปิดให้ฝ่ายสต๊อกใช้') + '</button><button class="cb sec" type="button" data-a="bcdaily">จำกัดวันละ ' + num(a.daily) + ' รูป (เปลี่ยน)</button></div></div>' : '')
                + (ps.length ? '<details class="card"><summary>รูปตรวจของ ' + num(ps.length) + ' ใบล่าสุด</summary>' + ps.map(x => '<div class="move"><div>' + esc(x.customer) + ' · ' + esc(x.sale_no) + '<small>' + num(x.n) + ' รูป · ' + esc(x.who) + ' · ' + esc(ctx.fmtDate(x.at)) + '</small></div>' + pastBtn(x.sale_no) + '</div>').join('') + '</details>' : '');
        }
        const set = async p => { await ctx.rpc('rpc_bar_check_settings', { p }); await boot(); };
        async function tryIt() {   // CEO ลองกับรูปอะไรก็ได้ ไม่ผูกกับใบขาย
            const brands = [...new Set(ctx.items().map(x => x.brand))].sort();
            openDlg('<h2>ลองอ่านรูป</h2><p>เลือกยี่ห้อของเส้นในรูป แล้วเลือกรูปจากเครื่องหรือถ่ายใหม่</p><div class="chips">' + brands.map(b => '<button class="chip" type="button" data-b="' + esc(b) + '">' + esc(b) + '</button>').join('') + '</div><p class="hint">ผลที่ลองไม่ผูกกับใบขายและไม่แตะสต็อก แต่คิดค่า AI ตามจริง</p><div class="dacts one"><button class="cb sec" type="button" data-d="no">ปิด</button></div>');
            const file = await new Promise(ok => { let f = null; ctx.dlg.onclick = e => { const b = e.target.closest('[data-b]'); if (b) { const brand = b.dataset.b; f = choose(false).then(x => x && { x, brand }); } if (b || e.target.closest('[data-d]')) ctx.dlg.close(); }; closed(() => ok(f)); });
            if (!file) return;
            const say = t => openDlg('<h2>ลองอ่านรูป</h2><p class="bch wait">⏳ ' + esc(t) + '</p><p class="muted">อ่านเสร็จแล้วผลขึ้นตรงนี้เอง</p>');
            try {
                const c = await submit(file.x, null, [file.brand], null, say); if (!c) return;
                say('กำลังอ่านรูป ประมาณ 1–2 นาที');
                const r = await poll(c); if (!r) throw new Error('รอนานเกินไป ลองใหม่อีกครั้ง');
                await boot(); ctx.repaint(); if (r.status !== 'ok' && cfg.admin) r.why = cfg.admin.last_err;
                await show(r, 'ผลลองอ่าน · ' + file.brand, false);
            } catch (e) { shut(); ctx.toast('❌ ' + e.message, 8000); }
        }
        // กด ✅ หยิบแล้ว ทั้งที่รูปไม่ตรง → ถามย้ำ 1 ครั้ง (ไม่ล็อก)
        async function okToPick(sale) {
            const v = mine(sale).length ? verdict(sale) : null; if (!v || v.state !== 'warn') return true;
            return ctx.ask({ title: 'รูปยังไม่ตรงกับใบขาย', msg: v.rows.concat(v.extra).filter(x => x.state === 'warn').map(x => (x.name ? x.name + ' ' : '') + x.text).join(' · ') + ' — นับของจริงแล้วครบไหม', ok: 'นับแล้ว ครบ', no: 'กลับไปดูก่อน' });
        }
        return { boot, html, pastBtn, meHtml, okToPick, ready: () => !!cfg,
            act: { bcshoot: b => shoot(b.dataset.id), bcopen: b => open(Number(b.dataset.id)), bcpast: b => past(b.dataset.id), bctry: tryIt,
                bctoggle: async () => {
                    const on = !cfg.enabled;
                    if (!await ctx.ask(on ? { title: 'เปิดให้ฝ่ายสต๊อกใช้ไหม', msg: 'คนที่มีสิทธิ์จัดการสต็อกเส้นจะเห็นปุ่ม 📷 ตรวจของ ในการ์ดรอหยิบ ปิดได้ทุกเมื่อ', ok: 'เปิดใช้' } : { title: 'ปิดปุ่ม 📷 ตรวจของไหม', msg: 'ฝ่ายสต๊อกจะไม่เห็นปุ่ม รูปที่ถ่ายไว้แล้วยังดูได้', ok: 'ปิดไว้ก่อน' })) return;
                    await set({ enabled: on }); ctx.repaint(); ctx.toast(on ? '✅ เปิดให้ฝ่ายสต๊อกใช้แล้ว' : 'ปิดแล้ว');
                },
                bcdaily: async () => { const v = await ctx.askText({ title: 'อ่านได้วันละกี่รูป', msg: 'รวมทุกคนทั้งโรงงาน กันค่า AI บานปลาย', label: 'จำนวนรูปต่อวัน', value: String(cfg.admin.daily), min: 1, max: 3, ok: 'บันทึก' }); if (v == null) return; const n = Number(v); if (!(n >= 1 && n <= 500 && Number.isInteger(n))) throw new Error('ใส่เลข 1–500'); await set({ daily: n }); ctx.repaint(); ctx.toast('✅ จำกัดวันละ ' + n + ' รูป'); } } };
    }
    window.BarCheck = { create, compare };
})();
