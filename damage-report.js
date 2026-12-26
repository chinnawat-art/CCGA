// ⚠️ หน้าต่างรายงานวัสดุเสียหาย (ใช้ร่วม: หน้าฝ่ายผลิต + หน้าจัดเตรียมวัสดุ) — เจ้าของสั่ง 14/12/2569
//   • ชิ้นส่วนที่เสีย = พิมพ์ค้นหา (แทนเมนูเลื่อนลง)
//   • อลู = รูปเส้นให้แตะบริเวณที่เสีย (หัว / กลาง / ท้าย / ทั้งเส้น) + พิมพ์ความยาวส่วนที่ยังดี
//     → ระบบบอกเลยว่าส่วนดีตัดลงเป็นไซส์ไหนได้ (การ์ด ♻️ ไปขึ้นที่หน้าจัดเตรียมวัสดุ)
//   • ใบงาน + อลู = ชิ้นทดแทนต้องปิดผ่านการ์ด 🔁 ที่หน้าจัดเตรียม (กดผลิตสำเร็จไม่ได้จนกว่าจะปิด)
//   • ไม่ผูกออเดอร์ (ของในสต็อก เสียจากขนส่ง ฯลฯ) = ตัดยอดของเสียออกทันที
// ฐาน: rpc_damage_report · rpc_damage_salvage_preview (damage-report-cards-20261214.sql)
// ใช้: DamageReport.open({ order, source, extraCodes, fallbackCodes, onDone })
// 🔄 15/12/2569 เจ้าของสั่ง "เปลี่ยนชิ้นเสียให้ฝ่ายผลิต" — mode 'return' (หน้าจัดเตรียม): ชิ้นที่ฝ่ายผลิตส่งคืน
//      เลือกชิ้น → เลือกใบที่กำลังผลิต (ใบที่ใช้ชิ้นนี้ขึ้นก่อน) → แจ้งเสียผูกใบงาน · สาเหตุได้แค่ ตอนตัด/ตอนประกอบ/อื่น ๆ
//      แจ้งของเสียในสต็อกกับชิ้นที่ใบกำลังผลิตใช้อยู่ → เตือน + ปุ่มสลับมาแบบนี้ (เดิมพนักงานแจ้งเป็น "เสียในที่เก็บ" ไม่ผูกใบงาน)
//      DamageReport.open({ mode: 'return', source: 'prep_order', onDone, onReturnDone })
//      DamageBar.svg({ len, color, spots, good, interactive }) — รูปเส้น (การ์ดในหน้าจัดเตรียมใช้ด้วย)
// 🪟 16/12/2569 เจ้าของสั่ง "ระบบจัดการกระจกเสียหาย": กระจก = เลือกว่าเสียแบบไหน (รอยขีด / ขึ้นฝ้า / แตก) + เหลือส่วนดี กว้าง × ยาว เท่าไร
//      → ระบบเลือกให้ว่าตัดเก็บเป็นขนาดไหน (glass-salvage-engine.js) แล้วขึ้นการ์ด ♻️ ที่หน้าจัดเตรียม
//      ฐาน: rpc_damage_glass_sizes · rpc_damage_glass_report (glass-damage-20261216.sql) — ยังไม่รัน = แจ้งกระจกแบบเดิมได้ปกติ
//      DamageReport.open({ glassOnly: true, … }) = ปุ่ม 🪟 แจ้งกระจกเสียหาย (ค้นเฉพาะกระจก) · DamageGlass = ชิ้นส่วนหน้าจอที่การ์ดใช้ร่วม
// 🪟 20/12/2569 เจ้าของสั่ง "ปุ่มกระจกไซส์พิเศษ" (มูย่าเปลี่ยนกระจกไซส์พิเศษที่ตัดสดให้ใบงานแล้วมีรอย ค้นรหัสไม่เจอ)
//      โหมด 🔄 มีปุ่ม "🪟 กระจกไซส์พิเศษ" → รายการการ์ดตัดสดกระจกของใบที่กำลังผลิต (rpc_damage_special_glass_list · damage-special-glass-20261220.sql)
//      แตะการ์ด = ผูกใบงานให้เอง + เลือกแผ่นที่ตัดชิ้นนี้ครั้งก่อนเป็น "แผ่นที่จะหัก" (ไม่มี/หมด = เลือกแผ่นสีเดียวกันที่ใหญ่พอ)
//      บันทึกด้วย rpc_damage_glass_report ตัวเดิม: ของเสีย = แผ่นต้นทาง 1 แผ่น (หักทันที รอยืนยันจ่าย) + หมายเหตุบอกรหัสชิ้นไซส์พิเศษ
// ✏️ 26/12/2569 เจ้าของสั่ง "ทำให้กลับไปกรอกข้อมูลใหม่" — ปุ่ม ✏️ กรอกใหม่ บนการ์ดอลู (damage-cut-board.js)
//      DamageReport.redo({ job, damage_id, onStale }) = เปิดหน้าต่างเดิมพร้อมของที่กรอกไว้ → rpc_damage_redo (damage-redo-20261226.sql)
//      รหัส+จำนวนเดิม = แก้การ์ดใบเดิม ยอดไม่ขยับ · เปลี่ยนรหัส/จำนวน = คืนยอดเดิมแล้วแจ้งใหม่ ในครั้งเดียว
(function () {
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const db = () => window.auth?.supabase || null;
    const toast = (m, t) => (typeof window.showToast === 'function' ? window.showToast(m, t) : alert(m));
    const cm = n => (Math.round(Number(n) * 10) / 10).toLocaleString('th-TH', { maximumFractionDigits: 1 });
    const NAME_KEY = 'ccga.damageReporter';
    const SPOTS = ['head', 'middle', 'tail'];
    const SPOT_TH = { head: 'หัว', middle: 'กลาง', tail: 'ท้าย', all: 'ทั้งเส้น' };
    const CAUSES = [
        ['transport', '🚚 เสียจากการขนส่ง'], ['cutting', '✂️ เสียตอนตัด'], ['assembly', '🔧 เสียตอนประกอบ'],
        ['storage', '📦 เสียในที่เก็บ'], ['other', '❓ อื่น ๆ']
    ];
    const RET_CAUSES = ['cutting', 'assembly', 'other'];   // 🔄 ชิ้นที่ฝ่ายผลิตส่งคืน — ไม่ใช่ขนส่ง/ที่เก็บ
    const PRODUCING = 'กำลังผลิต';
    const lenOf = code => { const m = String(code || '').match(/^[^-]+-.+-[^-]+-([0-9]+(?:\.[0-9]+)?)$/); return m ? Number(m[1]) : null; };
    const isAlu = it => it && it.category === 'aluminum' && lenOf(it.product_code) != null;
    const isGlass = it => Boolean(it && it.category === 'glass');
    const GLASS_KINDS = [['scratch', '〰️ เป็นรอยขีด'], ['haze', '🌫️ ขึ้นฝ้า'], ['broken', '💥 แตก / บิ่น']];
    const notReady = e => /Could not find the function|PGRST202|does not exist/i.test(String(e?.message || e || ''));

    // ── บริเวณที่เสีย → ท่อนที่ยังดี ──
    function normSpots(sp) {
        const s = Array.isArray(sp) ? sp : [];
        if (s.includes('all')) return ['all'];
        const r = SPOTS.filter(x => s.includes(x));
        return r.length === 3 ? ['all'] : r;
    }
    // ท่อนที่ยังดี (ช่วงโซนที่ไม่เสียติดกัน) — จำนวนตรงกับฐาน: กลางอย่างเดียว = 2 · ทั้งเส้น = 0 · อื่น = 1
    function goodSlots(sp) {
        const s = normSpots(sp);
        if (!s.length || s[0] === 'all') return [];
        const runs = [];
        SPOTS.forEach((z, i) => {
            if (s.includes(z)) return;
            const last = runs[runs.length - 1];
            if (last && last.to === i - 1) last.to = i; else runs.push({ from: i, to: i });
        });
        return runs.map(r => Object.assign(r, {
            label: r.from === 0 && r.to < 2 ? 'ฝั่งหัว' : (r.to === 2 && r.from > 0 ? 'ฝั่งท้าย' : 'ตรงกลาง')
        }));
    }
    const spotText = sp => { const s = normSpots(sp); return s.length ? s.map(x => SPOT_TH[x]).join(' + ') : '-'; };

    // ── รูปเส้นอลู ──
    function barSvg(o) {
        const len = Number(o.len) || 0;
        const dark = /ดำ|^B$|อบดำ/.test(String(o.color || ''));
        const s = normSpots(o.spots);
        const all = s[0] === 'all';
        const dmg = z => all || s.includes(z);
        const X0 = 34, X1 = 606, W = (X1 - X0) / 3, Y = 62, H = 34;
        const slots = o.good === false ? [] : goodSlots(s);   // good: false = ไม่วาดป้ายส่วนดี (การ์ด 🔁)
        const good = Array.isArray(o.good) ? o.good : [];
        const uid = 'drh' + Math.random().toString(36).slice(2, 8);
        let g = `<svg class="dr-bar${o.interactive ? ' is-int' : ''}" viewBox="0 0 640 ${o.interactive ? 150 : 128}" role="img" aria-label="รูปเส้นอลู ยาว ${cm(len)} ซม. บริเวณที่เสีย ${esc(spotText(s))}">`
            + `<defs><pattern id="${uid}" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="rgba(239,68,68,.55)"/><line x1="0" y1="0" x2="0" y2="8" stroke="#b91c1c" stroke-width="3"/></pattern></defs>`
            + `<text x="${X0}" y="18" class="dr-bt">◀ หัว</text><text x="${X1}" y="18" text-anchor="end" class="dr-bt">ท้าย ▶</text>`
            + `<text x="320" y="18" text-anchor="middle" class="dr-bt dr-bt-len">ยาว ${cm(len)} ซม.</text>`
            + `<rect x="${X0}" y="${Y}" width="${X1 - X0}" height="${H}" rx="4" fill="${dark ? '#3f3f46' : '#e5e7eb'}" stroke="${dark ? '#18181b' : '#64748b'}" stroke-width="2"/>`
            + `<rect x="${X0 + 2}" y="${Y + 5}" width="${X1 - X0 - 4}" height="5" fill="${dark ? '#71717a' : '#ffffff'}" opacity=".8"/>`
            + `<line x1="${X0 + W}" y1="${Y}" x2="${X0 + W}" y2="${Y + H}" stroke="${dark ? '#a1a1aa' : '#94a3b8'}" stroke-dasharray="3 3"/>`
            + `<line x1="${X0 + 2 * W}" y1="${Y}" x2="${X0 + 2 * W}" y2="${Y + H}" stroke="${dark ? '#a1a1aa' : '#94a3b8'}" stroke-dasharray="3 3"/>`;
        SPOTS.forEach((z, i) => {
            const x = X0 + i * W;
            if (dmg(z)) {
                g += `<rect x="${x + 1}" y="${Y + 1}" width="${W - 2}" height="${H - 2}" fill="url(#${uid})"/>`
                   + `<text x="${x + W / 2}" y="${Y + H / 2 + 6}" text-anchor="middle" class="dr-bx">✕ เสีย</text>`;
            }
            if (o.interactive) {
                g += `<g class="dr-zone${dmg(z) ? ' on' : ''}" data-spot="${z}" tabindex="0" role="button" aria-pressed="${dmg(z)}" aria-label="${SPOT_TH[z]}">`
                   + `<rect x="${x}" y="${Y - 8}" width="${W}" height="${H + 40}" fill="transparent"/>`
                   + `<text x="${x + W / 2}" y="${Y + H + 26}" text-anchor="middle" class="dr-bz">${dmg(z) ? '☑' : '☐'} ${SPOT_TH[z]}</text></g>`;
            } else {
                g += `<text x="${x + W / 2}" y="${Y + H + 22}" text-anchor="middle" class="dr-bz${dmg(z) ? ' on' : ''}">${SPOT_TH[z]}</text>`;
            }
        });
        slots.forEach((r, k) => {
            const a = X0 + r.from * W + 4, b = X0 + (r.to + 1) * W - 4, v = good[k];
            g += `<path d="M${a} ${Y - 6} V${Y - 14} H${b} V${Y - 6}" fill="none" stroke="#16a34a" stroke-width="3"/>`
               + `<text x="${(a + b) / 2}" y="${Y - 20}" text-anchor="middle" class="dr-bg">ดี ${v != null && v !== '' ? cm(v) + ' ซม.' : '? ซม.'}</text>`;
        });
        return g + '</svg>';
    }

    // ── 🪟 กระจก: ช่องกรอกส่วนดี + รูปแผ่น + "ระบบเลือกเก็บเป็น…" (หน้าต่างแจ้ง กับ การ์ด ♻️ ใช้ร่วมกัน) ──
    const GS = () => window.GlassSalvage || null;
    const dim = n => String(Math.round(Number(n) * 100) / 100);
    const MAX_PARTS = 4;
    const DamageGlass = {
        async info(itemId) {
            const { data, error } = await db().rpc('rpc_damage_glass_sizes', { p_item_id: itemId });
            if (error) throw error;
            return data;
        },
        // แถวกรอก [{w, h}] → { parts, err, empty } · ตรวจแบบเดียวกับฐาน
        parse(raw, info) {
            const parts = [], a = Number(info.a), b = Number(info.b);
            let area = 0;
            for (const r of raw) {
                const bw = String(r.w == null ? '' : r.w).trim(), bh = String(r.h == null ? '' : r.h).trim();
                if (!bw && !bh) continue;
                if (!bw || !bh) return { parts, err: 'ใส่ให้ครบทั้ง กว้าง และ ยาว', part: true };
                const w = Number(bw), h = Number(bh);
                if (!(w > 0) || !(h > 0)) return { parts, err: 'กว้าง/ยาว ต้องเป็นตัวเลขมากกว่า 0' };
                if (!((w <= a + 0.15 && h <= b + 0.15) || (w <= b + 0.15 && h <= a + 0.15)))
                    return { parts, err: `ส่วนดี ${dim(w)}×${dim(h)} ใหญ่กว่าแผ่นเดิม (${dim(a)}×${dim(b)} ซม.) — วัดเป็น ซม. หรือเปล่า` };
                area += w * h;
                parts.push({ w, h });
            }
            if (!parts.length) return { parts, empty: true };
            if (area >= a * b * 0.999) return { parts, err: 'ส่วนดีรวมกันเท่าหรือเกินทั้งแผ่น — ต้องหักส่วนที่เสียออก' };
            return { parts };
        },
        plans(info, parts, n) {
            if (!GS() || !parts.length) return [];
            try { return GS().plan({ sheet: { a: info.a, b: info.b }, parts, sizes: info.sizes || [], windowDays: info.window_days, options: n || 1 }); }
            catch (e) { console.warn('glass salvage plan:', e); return []; }
        },
        fitting(info, parts) {
            if (!GS() || !parts.length) return [];
            return GS().fitting({ sheet: { a: info.a, b: info.b }, parts, sizes: info.sizes || [], windowDays: info.window_days });
        },
        // ขอบแคบที่หักไม่ออกของผังนี้ → ข้อความเตือน ('' = หักได้หมด)
        trimText(sheet, parts, layouts) {
            const t = GS()?.trimOf ? GS().trimOf(sheet, parts, layouts) : 0;
            return t > 0 ? `⚠️ มีขอบเกินแค่ ${dim(t * 10)} มม. หักตรง ๆ ไม่ออก — ต้องเจียรหรือหนีบขอบทิ้ง` : '';
        },
        payload: plan => plan ? { outputs: plan.outputs.map(o => ({ code: o.code, qty: o.n })), layouts: plan.layouts } : null,
        pic: (sheet, parts, layouts, kind, none) => GS() ? GS().svg(sheet, parts, layouts || [], { kind, none }) : '',
        rows(raw) {
            return raw.map((r, k) => `<div class="dr-gp"><span class="dr-gpn">${raw.length > 1 ? 'ก้อนที่ ' + (k + 1) : 'ส่วนดี'}</span>`
                + `<input type="number" class="dr-in" data-gp="w" data-k="${k}" min="0" max="999" step="0.1" inputmode="decimal" aria-label="กว้าง ซม. ก้อนที่ ${k + 1}" placeholder="กว้าง" value="${esc(r.w)}"><b>×</b>`
                + `<input type="number" class="dr-in" data-gp="h" data-k="${k}" min="0" max="999" step="0.1" inputmode="decimal" aria-label="ยาว ซม. ก้อนที่ ${k + 1}" placeholder="ยาว" value="${esc(r.h)}"><span>ซม.</span>`
                + (raw.length > 1 ? `<button type="button" class="dr-x" data-gpact="del" data-k="${k}" aria-label="เอาก้อนที่ ${k + 1} ออก">✕</button>` : '') + '</div>').join('')
                + (raw.length < MAX_PARTS ? '<button type="button" class="dr-btn dr-sm" data-gpact="add">➕ มีส่วนดีอีกก้อน</button>' : '');
        },
        // กล่อง "ระบบเลือกเก็บเป็น" · qty = จำนวนแผ่นที่เสีย (เหลือเท่ากันทุกแผ่น)
        result(info, parsed, plan, qty) {
            if (parsed.empty) return { kind: 'wait', html: '✏️ วัดส่วนที่ยังดีเป็นสี่เหลี่ยม แล้วใส่ กว้าง × ยาว (ซม.) — ระบบจะเลือกให้ว่าเก็บเป็นขนาดไหน' };
            if (parsed.err) return { kind: parsed.part ? 'wait' : 'err', html: '⚠️ ' + esc(parsed.err) };
            if (!GS()) return { kind: 'wait', html: '♻️ บันทึกแล้วแผนกจัดเตรียมเลือกขนาดที่จะเก็บบนการ์ด' };
            if (!plan) {
                if (DamageGlass.fitting(info, parsed.parts).length) return { kind: 'wait', html: '♻️ ขึ้นการ์ดให้แผนกจัดเตรียมเลือกขนาดเอง' };
                const all = (info.sizes || []).slice().sort((x, y) => x.a * x.b - y.a * y.b);   // บอกว่าขนาดที่ใช้อยู่มีอะไรบ้าง จะได้รู้ว่าทำไมไม่แนะนำ
                return { kind: 'none', html: '✂️ ส่วนดีเล็กกว่าขนาดที่ใช้อยู่ทุกขนาด — ไม่ขึ้นการ์ด ทิ้งได้'
                    + `<div class="dr-in2">${all.length ? 'ขนาดที่ใช้อยู่ (สีและชนิดบานเดียวกัน) เล็กสุด: ' + all.slice(0, 3).map(s => dim(s.a) + '×' + dim(s.b)).join(' · ') + ' ซม.' : 'กระจกสีและชนิดบานนี้ ไม่มีขนาดที่เล็กกว่าแผ่นนี้ใช้อยู่'}</div>` };
            }
            const L = GS().LEVEL, trim = DamageGlass.trimText(info, parsed.parts, plan.layouts);
            return { kind: 'ok', html: '<div class="dr-gres-h">♻️ ระบบเลือกให้เก็บเป็น</div>'
                + plan.outputs.map(o => `<div class="dr-gout"><b>${dim(o.a)}×${dim(o.b)} ซม.</b> <span class="dr-gq">× ${o.n * qty} แผ่น</span> <small>${L[o.level] || ''} · มี ${o.qty}${o.loc ? ' · 📍 ' + esc(o.loc) : ''}</small></div>`).join('')
                + (trim ? `<div class="dr-trim">${trim}</div>` : '')
                + `<div class="dr-in2">ใช้ส่วนดีได้ ${Math.round(plan.util * 100)}% · เลือกจากขนาดที่ใกล้หมดและขายดีก่อน · คนตัดเปลี่ยนขนาดบนการ์ดได้</div>` };
        }
    };

    // ── วัสดุทั้งหมด (โหลดครั้งเดียว จำไว้ 10 นาที) ──
    let allCache = null, allAt = 0;
    const COLS = 'id,product_code,product_name,quantity,category,storage_location';
    async function loadAll() {
        if (allCache && Date.now() - allAt < 10 * 60e3) return allCache;
        let rows = [];
        for (let p = 0; p < 10; p++) {
            const { data, error } = await db().from('stock_items').select(COLS).order('product_code').range(p * 1000, p * 1000 + 999);
            if (error) throw error;
            rows = rows.concat(data || []);
            if (!data || data.length < 1000) break;
        }
        allCache = rows; allAt = Date.now();
        return rows;
    }
    async function loadByCodes(codes) {
        const list = [...new Set(codes.map(c => String(c || '').trim()).filter(Boolean))];
        let rows = [];
        for (let i = 0; i < list.length; i += 150) {
            const { data, error } = await db().from('stock_items').select(COLS).in('product_code', list.slice(i, i + 150));
            if (error) throw error;
            rows = rows.concat(data || []);
        }
        return rows;
    }

    // ── 🔄 ใบที่กำลังผลิต + ชิ้นที่แต่ละใบใช้ (order_components ก่อน ไม่มีค่อยใช้สูตร stock_bom ตาม SKU — แบบเดียวกับหน้าฝ่ายผลิต) ──
    async function pageAll(build) {
        let rows = [];
        for (let p = 0; p < 30; p++) {
            const { data, error } = await build().range(p * 1000, p * 1000 + 999);
            if (error) throw error;
            rows = rows.concat(data || []);
            if (!data || data.length < 1000) break;
        }
        return rows;
    }
    async function loadProducing() {
        const { data, error } = await db().from('stock_orders')
            .select('id,order_number,production_number,product_code,product_name,production_started_at')
            .eq('tracking_status', PRODUCING).eq('stock_deducted', true)
            .order('production_started_at', { ascending: false }).limit(500);
        if (error) throw error;
        const canSee = typeof window.canViewOrderSku === 'function' ? window.canViewOrderSku : () => true;   // จุดที่ 2 เห็นเฉพาะ SKU ตัวเอง
        const orders = (data || []).filter(o => canSee(o.product_code));
        const codes = new Map(orders.map(o => [o.id, new Set()]));
        const ids = orders.map(o => o.id);
        for (let i = 0; i < ids.length; i += 100) {
            const part = ids.slice(i, i + 100);
            const oc = await pageAll(() => db().from('order_components').select('order_id,component_product_code').in('order_id', part).order('order_id'));
            oc.forEach(r => codes.get(r.order_id)?.add(r.component_product_code));
        }
        const skus = [...new Set(orders.filter(o => !codes.get(o.id).size && o.product_code).map(o => o.product_code))];
        const bom = new Map();
        for (let i = 0; i < skus.length; i += 100) {
            const part = skus.slice(i, i + 100);
            const b = await pageAll(() => db().from('stock_bom').select('product_code,component_product_code').in('product_code', part).order('product_code'));
            b.forEach(r => { if (!bom.has(r.product_code)) bom.set(r.product_code, new Set()); bom.get(r.product_code).add(r.component_product_code); });
        }
        orders.forEach(o => { if (!codes.get(o.id).size && bom.has(o.product_code)) codes.set(o.id, bom.get(o.product_code)); });
        return { orders, codes };
    }
    const usesCode = (p, o, code) => Boolean(p && p.codes.get(o.id) && p.codes.get(o.id).has(code));

    // ── 🪟 กระจกไซส์พิเศษจากการ์ดตัดสด (20/12/2569) ──
    const glassDims = code => { const m = String(code || '').match(/-([0-9]+(?:\.[0-9]+)?)x([0-9]+(?:\.[0-9]+)?)$/); return m ? [Number(m[1]), Number(m[2])] : null; };
    const glassColor = code => {
        const c = String(code || ''), m = c.match(/^[A-Z]+-กระจก-([^-]+)-/);
        if (m) return m[1];
        const g = c.match(/^GLS-([CGBF])-/);
        return g ? { C: 'ใส', G: 'เขียว', B: 'ชาดำ', F: 'ฝ้า' }[g[1]] : null;
    };
    const spgDimTxt = c => (Number(c.a) > 0 && Number(c.b) > 0 ? dim(c.a) + '×' + dim(c.b) + ' ซม.' : (c.item_name || c.item_code || '-'));
    async function loadSpg() {
        const { data, error } = await db().rpc('rpc_damage_special_glass_list');
        if (error) throw error;
        const canSee = typeof window.canViewOrderSku === 'function' ? window.canViewOrderSku : () => true;   // จุดที่ 2 เห็นเฉพาะ SKU ตัวเอง
        return (Array.isArray(data) ? data : []).filter(c => canSee(c.product_code));
    }
    // แผ่นสีเดียวกันที่ใหญ่พอตัดชิ้นนี้ และยังมีในสต็อก — เล็กสุดก่อน (เปลืองน้อยสุด) · ไม่เอาแผ่นใหญ่ BIG- (ตัดผ่านหน้า 📐)
    function spgSheets(card) {
        const col = glassColor(card.item_code), a = Number(card.a), b = Number(card.b), known = a > 0 && b > 0;
        const area = it => { const d = glassDims(it.product_code); return d ? d[0] * d[1] : 1e9; };
        return (st.all || []).filter(it => {
            if (!isGlass(it) || it.product_code === card.item_code || /^BIG-/.test(it.product_code || '') || !((Number(it.quantity) || 0) > 0)) return false;
            if (col && glassColor(it.product_code) !== col) return false;
            if (!known) return true;
            const d = glassDims(it.product_code);
            return Boolean(d && ((d[0] >= a && d[1] >= b) || (d[0] >= b && d[1] >= a)));
        }).sort((x, y) => area(x) - area(y));
    }
    const whenTxt = t => {
        if (!t) return '-';
        const d = new Date(t);
        return d.toDateString() === new Date().toDateString()
            ? d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
            : d.toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    };

    // ── หน้าต่าง ──
    let st = null;   // สถานะของหน้าต่างที่เปิดอยู่
    function ensureDom() {
        if (document.getElementById('drOverlay')) return;
        const el = document.createElement('div');
        el.id = 'drOverlay';
        el.className = 'dr-ov';
        el.hidden = true;
        el.innerHTML = `
<div class="dr-box" role="dialog" aria-modal="true" aria-labelledby="drTitle">
  <div class="dr-head"><h3 id="drTitle">⚠️ รายงานวัสดุเสียหาย</h3><button type="button" class="dr-x" data-act="close" aria-label="ปิด">✕</button></div>
  <div class="dr-info" id="drInfo"></div>
  <div class="dr-spgsel" id="drSpgSel" hidden></div>
  <label class="dr-l" for="drSearch">ชิ้นส่วนที่เสียหาย <b>*</b></label>
  <div id="drSpgSheets" hidden></div>
  <div id="drPickBox">
    <input type="search" id="drSearch" class="dr-in" autocomplete="off" placeholder="🔍 พิมพ์ชื่อหรือรหัส เช่น เฟรมข้าง ขาว 120">
    <div class="dr-spg" id="drSpgBox" hidden>
      <button type="button" class="dr-btn dr-sm dr-spg-btn" data-act="spg">🪟 กระจกไซส์พิเศษ / กระจกที่ตัดสดให้ใบงาน — ค้นไม่เจอ กดตรงนี้</button>
      <div class="dr-ords" id="drSpgList" hidden></div>
    </div>
    <label class="dr-wide" id="drWideBox" hidden><input type="checkbox" id="drWide"> ค้นจากวัสดุทั้งหมด (ไม่เจอในรายการของใบงานนี้)</label>
    <div class="dr-res" id="drRes" role="listbox" aria-label="ผลค้นหา"></div>
  </div>
  <div class="dr-sel" id="drSel" hidden></div>
  <div class="dr-warn" id="drWarn" hidden></div>
  <div id="drOrdBox" hidden>
    <label class="dr-l">ใบงานที่ได้ชิ้นนี้ไป <b>*</b> <small>แตะเลือก 1 ใบ</small></label>
    <div class="dr-ords" id="drOrds" role="listbox" aria-label="ใบที่กำลังผลิต"></div>
  </div>
  <label class="dr-l" for="drQty">จำนวนที่เสียหาย <b>*</b></label>
  <input type="number" id="drQty" class="dr-in dr-qty" min="1" max="1000" value="1" inputmode="numeric">
  <div id="drBarBox" hidden>
    <label class="dr-l">บริเวณที่เสีย <b>*</b> <small>แตะบนรูปเส้น เลือกได้หลายช่วง</small></label>
    <div id="drBar"></div>
    <div class="dr-chips" id="drSpotBtns"></div>
    <div id="drGood"></div>
    <div class="dr-salv" id="drSalv"></div>
  </div>
  <div id="drGlassBox" hidden>
    <label class="dr-l">กระจกเสียแบบไหน <b>*</b></label>
    <div class="dr-chips" id="drGKinds">${GLASS_KINDS.map(([k, t]) => `<button type="button" class="dr-chip" data-gkind="${k}">${t}</button>`).join('')}</div>
    <label class="dr-l">เหลือส่วนที่ยังดีไหม <b>*</b></label>
    <div class="dr-chips" id="drGGood"><button type="button" class="dr-chip" data-ggood="yes">✅ เหลือส่วนดี ตัดใช้ได้</button><button type="button" class="dr-chip" data-ggood="no">✕ ใช้ไม่ได้ทั้งแผ่น</button></div>
    <div id="drGParts" hidden>
      <label class="dr-l">ส่วนที่ยังดี กว้าง × ยาว <b>*</b> <small id="drGSheet"></small></label>
      <div id="drGRows"></div>
    </div>
    <div class="dr-gpic" id="drGPic"></div>
    <div class="dr-salv" id="drGRes"></div>
  </div>
  <label class="dr-l">สาเหตุ <b>*</b></label>
  <div class="dr-chips" id="drCauses">${CAUSES.map(([k, t]) => `<button type="button" class="dr-chip" data-cause="${k}">${t}</button>`).join('')}</div>
  <label class="dr-l" for="drNote">หมายเหตุ <small id="drNoteReq">(ไม่บังคับ)</small></label>
  <input type="text" id="drNote" class="dr-in" maxlength="300" placeholder="เช่น บุบ งอ รอยขีด มุมแตก">
  <label class="dr-l" for="drName">ชื่อผู้รายงาน <b>*</b></label>
  <input type="text" id="drName" class="dr-in" maxlength="60" autocomplete="off" placeholder="ระบุชื่อผู้รายงาน...">
  <div class="dr-plan" id="drPlan"></div>
  <div class="dr-err" id="drErr" hidden></div>
  <div class="dr-act">
    <button type="button" class="dr-btn" data-act="close">ยกเลิก</button>
    <button type="button" class="dr-btn dr-go" id="drGo" data-act="go">⚠️ ยืนยันวัสดุเสียหาย</button>
  </div>
</div>`;
        document.body.appendChild(el);
        el.addEventListener('click', onClick);
        el.addEventListener('keydown', e => {
            if (e.key === 'Escape') close();
            if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('.dr-zone')) { e.preventDefault(); toggleSpot(e.target.closest('.dr-zone').dataset.spot); }
        });
        el.querySelector('#drSearch').addEventListener('input', () => { renderResults(); if (st && st.spgOpen) renderSpgList(); });
        el.querySelector('#drWide').addEventListener('change', async e => {
            if (e.target.checked) await ensureAll();
            renderResults();
        });
        el.querySelector('#drQty').addEventListener('input', () => { renderPlan(); if (st && st.ginfo) renderGlassRes(); });
        el.querySelector('#drGRows').addEventListener('input', e => {
            const i = e.target.closest('[data-gp]');
            if (!i || !st) return;
            st.gparts[Number(i.dataset.k)][i.dataset.gp] = i.value;
            setErr('');
            scheduleGlass();
        });
        el.querySelector('#drNote').addEventListener('input', () => setErr(''));
    }

    function onClick(e) {
        const t = e.target;
        if (t.id === 'drOverlay') return close();
        const act = t.closest('[data-act]')?.dataset.act;
        if (act === 'close') return close();
        if (act === 'go') return submit();
        if (act === 'change') { st.item = null; if (st.mode === 'return') st.order = null; paintItem(); document.getElementById('drSearch').focus(); return; }
        if (act === 'toreturn') return switchToReturn();
        if (act === 'allord') { st.showAllOrd = true; renderOrders(); return; }
        if (act === 'spg') return toggleSpg();
        if (act === 'spgclear') return clearSpg();
        if (act === 'spgsheet') { st.spgPick = !st.spgPick; paintItem(); paintSpg(); return; }
        const spgBtn = t.closest('[data-spg]');
        if (spgBtn) return pickSpg(spgBtn.dataset.spg);
        const sheetBtn = t.closest('[data-spgsheet]');
        if (sheetBtn) return pickSpgSheet(sheetBtn.dataset.spgsheet);
        const ordBtn = t.closest('[data-ord]');
        if (ordBtn) return pickOrder(ordBtn.dataset.ord);
        const pick = t.closest('[data-pick]');
        if (pick) return selectItem(pick.dataset.pick);
        const zone = t.closest('.dr-zone,[data-spotbtn]');
        if (zone) return toggleSpot(zone.dataset.spot || zone.dataset.spotbtn);
        const gk = t.closest('[data-gkind]');
        if (gk) { st.gkind = gk.dataset.gkind; setErr(''); paintGlass(); return; }
        const gg = t.closest('[data-ggood]');
        if (gg) {
            st.ggood = gg.dataset.ggood;
            setErr('');
            paintGlass();
            if (st.ggood === 'yes') document.querySelector('#drGRows input')?.focus();
            return;
        }
        const gp = t.closest('#drGRows [data-gpact]');
        if (gp) {
            if (gp.dataset.gpact === 'add') st.gparts.push({ w: '', h: '' }); else st.gparts.splice(Number(gp.dataset.k), 1);
            paintGlass();
            if (gp.dataset.gpact === 'add') document.querySelectorAll('#drGRows [data-gp="w"]')[st.gparts.length - 1]?.focus();
            return;
        }
        const cause = t.closest('[data-cause]');
        if (cause) {
            st.cause = cause.dataset.cause;
            document.querySelectorAll('#drCauses .dr-chip').forEach(b => b.classList.toggle('on', b.dataset.cause === st.cause));
            document.getElementById('drNoteReq').textContent = st.cause === 'other' ? '* (ต้องพิมพ์ เพราะเลือก "อื่น ๆ")' : '(ไม่บังคับ)';
            setErr('');
            renderPlan();
        }
    }

    function close() {
        const el = document.getElementById('drOverlay');
        if (el) el.hidden = true;
        document.body.classList.remove('dr-lock');
        st = null;
    }

    function setErr(m) {
        const el = document.getElementById('drErr');
        if (!el) return;
        el.hidden = !m;
        el.textContent = m || '';
    }

    async function ensureAll() {
        if (st.all) return;
        const res = document.getElementById('drRes');
        res.innerHTML = '<div class="dr-empty">⏳ กำลังโหลดวัสดุทั้งหมด...</div>';
        try { st.all = await loadAll(); }
        catch (err) { res.innerHTML = `<div class="dr-empty">❌ โหลดไม่สำเร็จ: ${esc(err.message)}</div>`; st.all = []; }
    }

    function pool() {
        const list = (st.mode !== 'order' || document.getElementById('drWide').checked) ? (st.all || st.own || []) : (st.own || []);
        return st.glassOnly ? list.filter(isGlass) : st.redo ? list.filter(x => !isGlass(x)) : list;
    }

    function renderResults() {
        if (!st) return;
        const res = document.getElementById('drRes');
        const q = document.getElementById('drSearch').value.trim().toLowerCase().replace(/[×*]/g, 'x');
        const toks = q.split(/\s+/).filter(Boolean);
        const own = new Set((st.own || []).map(x => x.id));
        const list = pool().filter(it => {
            if (!toks.length) return true;
            const hay = (String(it.product_name || '') + ' ' + String(it.product_code || '')).toLowerCase();
            return toks.every(t => hay.includes(t));
        });
        list.sort((a, b) => (own.has(b.id) - own.has(a.id)) || ((Number(b.quantity) > 0) - (Number(a.quantity) > 0)) || String(a.product_name || '').localeCompare(String(b.product_name || ''), 'th'));
        if (!list.length) {
            res.innerHTML = `<div class="dr-empty">${st.loading ? '⏳ กำลังโหลด...' : (toks.length ? 'ไม่เจอ "' + esc(q) + '"' + (st.mode === 'order' && !document.getElementById('drWide').checked ? ' — ลองติ๊ก "ค้นจากวัสดุทั้งหมด"' : '') : 'ไม่มีรายการ')}</div>`;
            return;
        }
        const max = 40;
        res.innerHTML = list.slice(0, max).map(it => `
<button type="button" class="dr-item" role="option" data-pick="${esc(it.id)}">
  <span class="dr-in1">${isAlu(it) ? '📐' : (it.category === 'glass' ? '🪟' : '🔩')} ${esc(it.product_name || '-')}</span>
  <span class="dr-in2"><span class="dr-code">${esc(it.product_code || '')}</span> · มี ${Number(it.quantity) || 0}${it.storage_location ? ' · 📍 ' + esc(it.storage_location) : ''}</span>
</button>`).join('') + (list.length > max ? `<div class="dr-empty">แสดง ${max} จาก ${list.length} รายการ — พิมพ์เพิ่มให้แคบลง</div>` : '');
    }

    function selectItem(id) {
        const it = pool().find(x => String(x.id) === String(id)) || (st.all || []).find(x => String(x.id) === String(id));
        if (!it) return;
        setItem(it);
    }
    function setItem(it) {
        st.item = it;
        st.spots = [];
        st.good = [];
        st.preview = null;
        st.ginfo = null; st.gkind = null; st.ggood = null; st.gparts = [{ w: '', h: '' }]; st.gparsed = null; st.gplan = null; st.gload = false;
        setErr('');
        if (st.mode === 'return' && !st.spg) { st.order = null; st.showAllOrd = false; }   // 🪟 ไซส์พิเศษ = ใบงานมาจากการ์ด ไม่ล้าง
        st.spgPick = false;
        paintItem();
        paintSpg();
        if (isAlu(it)) loadPreview(null);
        if (isGlass(it)) loadGlass(it);
        if (st.mode === 'return' && !st.spg) renderOrders();
        else if (st.mode === 'stock' && !st.redo) checkReturnHint(it);
    }

    // ── 🪟 กระจกไซส์พิเศษจากการ์ดตัดสด (20/12/2569) ──
    async function toggleSpg() {
        if (!st || st.mode !== 'return') return;
        st.spgOpen = !st.spgOpen;
        const box = document.getElementById('drSpgList');
        box.hidden = !st.spgOpen;
        document.getElementById('drRes').hidden = st.spgOpen;
        if (!st.spgOpen) return;
        if (st.spgList) { renderSpgList(); return; }
        const mine = st;
        box.innerHTML = '<div class="dr-empty">⏳ กำลังหากระจกที่ตัดสดให้ใบที่กำลังผลิต...</div>';
        try {
            const [list] = await Promise.all([loadSpg(), ensureAll()]);
            if (st !== mine) return;
            st.spgList = list;
            st.spgErr = null;
        } catch (err) {
            if (st !== mine) return;
            st.spgList = null;
            st.spgErr = notReady(err) ? 'ระบบยังไม่พร้อม — ต้องรัน SQL ปุ่มกระจกไซส์พิเศษก่อน (damage-special-glass-20261220.sql)' : (err.message || String(err));
        }
        renderSpgList();
    }
    function renderSpgList() {
        const box = document.getElementById('drSpgList');
        if (!box || !st || !st.spgOpen) return;
        if (st.spgErr) { box.innerHTML = `<div class="dr-empty">❌ ${esc(st.spgErr)}</div>`; return; }
        const all = st.spgList || [];
        const toks = document.getElementById('drSearch').value.trim().toLowerCase().replace(/[×*]/g, 'x').split(/\s+/).filter(Boolean);
        const list = all.filter(c => {
            if (!toks.length) return true;
            const hay = [c.production_number, c.order_number, c.item_name, c.item_code, c.product_name, c.product_code,
                c.custom_width != null ? c.custom_width + 'x' + c.custom_height : ''].join(' ').toLowerCase();
            return toks.every(t => hay.includes(t));
        });
        if (!list.length) {
            box.innerHTML = `<div class="dr-empty">${all.length ? 'ไม่เจอที่ตรงกับคำค้น — ลบคำค้นแล้วดูทั้งหมด' : 'ไม่มีกระจกที่ตัดสดให้ใบที่กำลังผลิต (60 วันล่าสุด)'}</div>`;
            return;
        }
        const max = 40;
        box.innerHTML = '<div class="dr-hint">แตะกระจกที่ฝ่ายผลิตส่งคืน — ระบบผูกใบงานให้เอง</div>' + list.slice(0, max).map(c => {
            const from = c.source ? '🟨 ตัดจาก ' + esc(c.source_name || c.source) : c.big_jobs ? '📐 ตัดจากแผ่นใหญ่ ' + esc(c.big_jobs) : c.cut_from === 'raw' ? '📐 ตัดจากแผ่นใหญ่' : c.shelf > 0 && !(c.fresh > 0) ? '🧺 หยิบจากชั้น' : 'ไม่ได้จดแผ่นที่ตัด';
            return `<button type="button" class="dr-ord" role="option" data-spg="${esc(c.id)}">`
                + `<span class="dr-in1">🧾 ${esc(c.production_number || 'ยังไม่มีเลขที่ผลิต')} <small>· ${esc(c.order_number || '-')}</small></span>`
                + `<span class="dr-in1">🪟 ${esc(spgDimTxt(c))} <small>${esc(c.item_name || c.item_code || '')}</small></span>`
                + `<span class="dr-in2">${esc(c.product_name || c.product_code || '-')}${c.custom_width != null ? ` · ✂️ ขนาดพิเศษ ${esc(dim(c.custom_width))}×${esc(dim(c.custom_height))} ซม.` : ''}</span>`
                + `<span class="dr-in2">ตัดสด ${esc(whenTxt(c.at))} · ${from}</span></button>`;
        }).join('') + (list.length > max ? `<div class="dr-empty">แสดง ${max} จาก ${list.length} — พิมพ์เลขที่ผลิตในช่องค้นหาให้แคบลง</div>` : '');
    }
    function pickSpg(id) {
        const c = (st.spgList || []).find(x => String(x.id) === String(id));
        if (!c) return;
        st.spg = c;
        st.spgOpen = false;
        document.getElementById('drSpgList').hidden = true;
        document.getElementById('drRes').hidden = false;
        st.order = { id: c.order_id, order_number: c.order_number, production_number: c.production_number, product_code: c.product_code, product_name: c.product_name };
        const all = st.all || [];
        const byId = x => x ? all.find(it => String(it.id) === String(x)) : null;
        const own = byId(c.item_id), src = byId(c.source_id);
        // แผ่นที่จะหัก: ชิ้นนี้มีบนชั้น → หยิบเลย · ไม่มี → แผ่นที่ตัดครั้งก่อน · หมด/ไม่รู้ → ให้เลือก
        const it = own && (Number(own.quantity) || 0) > 0 ? own
            : src && (Number(src.quantity) || 0) > 0 && !/^BIG-/.test(src.product_code || '') ? src : null;
        if (it) { setItem(it); return; }
        st.item = null;
        st.spgPick = true;
        setErr('');
        paintItem();
        paintSpg();
    }
    function pickSpgSheet(id) {
        const it = (st.all || []).find(x => String(x.id) === String(id));
        if (it) setItem(it);
    }
    function clearSpg() {
        if (!st) return;
        st.spg = null; st.spgPick = false; st.item = null; st.order = null; st.showAllOrd = false;
        setErr('');
        paintItem();
        paintSpg();
        document.getElementById('drSearch').focus();
    }
    function paintSpg() {
        const box = document.getElementById('drSpgSel');
        if (!box || !st) return;
        const c = st.spg;
        box.hidden = !c;
        document.querySelector('label[for="drSearch"]').innerHTML = c ? '✂️ แผ่นที่จะเอามาตัดชิ้นใหม่ <b>*</b>' : 'ชิ้นส่วนที่เสียหาย <b>*</b>';
        if (!c) { box.innerHTML = ''; const sb = document.getElementById('drSpgSheets'); sb.hidden = true; sb.innerHTML = ''; return; }
        const from = c.source ? 'ครั้งก่อนตัดจาก ' + esc(c.source_name || c.source) : c.big_jobs ? 'ครั้งก่อนตัดจากแผ่นใหญ่ ' + esc(c.big_jobs) : c.cut_from === 'raw' ? 'ครั้งก่อนตัดจากแผ่นใหญ่' : '';
        let h = `<div class="dr-spgh"><div><b>🪟 กระจกไซส์พิเศษ ${esc(spgDimTxt(c))}</b> <small class="dr-code">${esc(c.item_code || '')}</small>`
            + `<div class="dr-in2">🧾 ${esc(c.production_number || '-')} · ${esc(c.order_number || '-')} — ${esc(c.product_name || c.product_code || '-')}${c.custom_width != null ? ` · ✂️ ขนาดพิเศษ ${esc(dim(c.custom_width))}×${esc(dim(c.custom_height))}` : ''}</div>`
            + `<div class="dr-in2">ตัดสด ${esc(whenTxt(c.at))}${from ? ' · ' + from : ''}</div></div>`
            + `<button type="button" class="dr-btn dr-sm" data-act="spgclear">✕ ไม่ใช่ชิ้นนี้</button></div>`
            + (st.item && st.item.product_code === c.item_code
                ? '<div class="dr-in2">ชิ้นนี้มีบนชั้น — หยิบชิ้นใหม่จากชั้นได้เลย (หักยอดชิ้นนี้)</div>'
                : '<div class="dr-in2">ชิ้นนี้ไม่มีบนชั้น → ของเสียลงเป็น <b>แผ่นที่เอามาตัดชิ้นใหม่</b> (หักยอดแผ่นนั้น) + หมายเหตุบอกรหัสชิ้นไซส์พิเศษให้เอง</div>');
        box.innerHTML = h;
        const sb = document.getElementById('drSpgSheets');
        sb.hidden = !(st.spgPick || !st.item);
        h = '';
        if (!sb.hidden) {
            const list = spgSheets(c), max = 12;
            h += `<div class="dr-in2">สีเดียวกัน ใหญ่พอ มีในสต็อก · เล็กสุดก่อน (เปลืองน้อยสุด)</div>`;
            h += list.length ? '<div class="dr-ords">' + list.slice(0, max).map(it =>
                `<button type="button" class="dr-ord${st.item && st.item.id === it.id ? ' on' : ''}" data-spgsheet="${esc(it.id)}"><span class="dr-in1">🪟 ${esc(it.product_name || '-')}</span>`
                + `<span class="dr-in2"><span class="dr-code">${esc(it.product_code)}</span> · มี ${Number(it.quantity) || 0}${it.storage_location ? ' · 📍 ' + esc(it.storage_location) : ''}</span></button>`).join('') + '</div>'
                : `<div class="dr-empty">ไม่มีกระจกสีเดียวกันที่ใหญ่พอในสต็อก — ${c.big_jobs || c.cut_from === 'raw' ? 'ต้องตัดจากแผ่นใหญ่ผ่านหน้า 📐 (แผ่นใหญ่ไม่หักทั้งแผ่นที่นี่)' : 'ค้นหาแผ่นอื่นในช่องด้านล่าง หรือให้ฝ่ายสต๊อกตรวจยอด'}</div>`;
            if (list.length > max) h += `<div class="dr-empty">แสดง ${max} จาก ${list.length} — หรือพิมพ์ค้นในช่องด้านล่าง</div>`;
        }
        sb.innerHTML = h;
    }

    // ── 🔄 โหมดเปลี่ยนชิ้นเสียให้ฝ่ายผลิต ──
    function ensureProducing() {
        if (!st.prodP) {
            const mine = st;
            st.prodP = loadProducing().catch(err => { mine.prodErr = err; return { orders: [], codes: new Map() }; })
                .then(p => { mine.prod = p; return p; });
        }
        return st.prodP;
    }
    const goText = () => (st && st.redo ? '✏️ บันทึก' : st && st.mode === 'return' ? '🔄 ยืนยัน → เลือกชิ้นใหม่' : '⚠️ ยืนยันวัสดุเสียหาย');
    function paintMode() {
        const ret = st.mode === 'return', order = st.mode === 'order' ? st.order : null, gl = st.glassOnly;
        document.querySelector('#drOverlay .dr-box').classList.toggle('dr-ret', ret);
        document.getElementById('drTitle').textContent = ret ? '🔄 เปลี่ยนชิ้นเสียให้ฝ่ายผลิต' : (order ? '⚠️ รายงานวัสดุเสียหาย' : gl ? '🪟 แจ้งกระจกเสียหาย' : '⚠️ แจ้งของเสียในสต็อก');
        document.getElementById('drSearch').placeholder = gl ? '🔍 พิมพ์สีหรือขนาดแผ่นที่เสีย เช่น เขียว 97.5' : '🔍 พิมพ์ชื่อหรือรหัส เช่น เฟรมข้าง ขาว 120';
        document.getElementById('drInfo').innerHTML = ret
            ? '🔄 <b>ชิ้นที่ฝ่ายผลิตส่งคืนเพราะเสีย</b> — เลือกชิ้นที่ถือมา → เลือกใบงาน → กดยืนยัน แล้วเลือกว่าชิ้นใหม่เอามาจากไหน (ระบบหักยอดตามนั้น)'
            : order
                ? `📦 ออเดอร์: <b>${esc(order.order_number || '-')}</b>${order.production_number ? ` · 🧾 ${esc(order.production_number)}` : ''}${order.product_name ? ` — ${esc(order.product_name)}` : ''}`
                : gl ? '🪟 <b>กระจกในสต็อก</b> (ไม่ผูกออเดอร์) — เลือกแผ่นที่เสีย → เสียแบบไหน → ถ้าเหลือส่วนดีใส่ กว้าง × ยาว แล้วระบบเลือกให้ว่าเก็บเป็นขนาดไหน'
                : '📦 <b>ของในสต็อก</b> (ไม่ผูกออเดอร์ เช่น เสียจากขนส่ง / ตกหล่น) — ระบบจะตัดยอดของเสียออกจากสต็อก';
        document.getElementById('drWideBox').hidden = st.mode !== 'order';
        if (ret && st.cause && !RET_CAUSES.includes(st.cause)) {
            st.cause = null;
            document.getElementById('drNoteReq').textContent = '(ไม่บังคับ)';
        }
        document.querySelectorAll('#drCauses .dr-chip').forEach(b => {
            b.hidden = ret && !RET_CAUSES.includes(b.dataset.cause);
            b.classList.toggle('on', b.dataset.cause === st.cause);
        });
        document.getElementById('drGo').textContent = goText();
        if (st.redo) paintRedo();
    }
    function renderOrders() {
        const box = document.getElementById('drOrds');
        if (!box || !st || st.mode !== 'return' || !st.item) return;
        const it = st.item, mine = st;
        if (!st.prod) {
            box.innerHTML = '<div class="dr-empty">⏳ กำลังหาใบที่กำลังผลิต...</div>';
            ensureProducing().then(() => { if (st === mine && st.item === it) { renderOrders(); renderPlan(); } });
            return;
        }
        if (st.prodErr) {
            box.innerHTML = `<div class="dr-empty">❌ โหลดใบงานไม่สำเร็จ: ${esc(st.prodErr.message || st.prodErr)} — ปิดหน้าต่างแล้วเปิดใหม่</div>`;
            return;
        }
        const all = st.prod.orders;
        if (!all.length) {
            box.innerHTML = '<div class="dr-empty">ไม่มีใบที่กำลังผลิตอยู่ — ถ้าเป็นของที่เสียบนชั้น ใช้ปุ่ม ⚠️ แจ้งของเสียในสต็อก</div>';
            return;
        }
        const hit = new Set(all.filter(o => usesCode(st.prod, o, it.product_code)).map(o => o.id));
        const showAll = st.showAllOrd || !hit.size;
        const list = (showAll ? all : all.filter(o => hit.has(o.id))).slice()
            .sort((a, b) => (hit.has(b.id) - hit.has(a.id)) || (new Date(b.production_started_at || 0) - new Date(a.production_started_at || 0)));
        const max = 60;
        let h = hit.size ? '' : '<div class="dr-hint">ไม่เจอใบที่กำลังผลิตและใช้ชิ้นนี้ตามสูตร (อาจได้ชิ้นแทน/ตัดสดไป) — เลือกจากทุกใบที่กำลังผลิต</div>';
        h += list.slice(0, max).map(o => {
            const on = Boolean(st.order && st.order.id === o.id);
            return `<button type="button" class="dr-ord${on ? ' on' : ''}" role="option" aria-selected="${on}" data-ord="${esc(o.id)}">`
                + `<span class="dr-in1">${on ? '✅ ' : ''}🧾 ${esc(o.production_number || 'ยังไม่มีเลขที่ผลิต')} <small>· ${esc(o.order_number || '-')}</small></span>`
                + `<span class="dr-in2">${esc(o.product_name || o.product_code || '-')} · เริ่มผลิต ${esc(whenTxt(o.production_started_at))}${hit.has(o.id) ? ' · <b class="dr-hit">ใช้ชิ้นนี้</b>' : ''}</span></button>`;
        }).join('');
        if (list.length > max) h += `<div class="dr-empty">แสดง ${max} จาก ${list.length} ใบ</div>`;
        if (!showAll && all.length > hit.size) h += `<button type="button" class="dr-btn dr-sm dr-allord" data-act="allord">ไม่ใช่ใบเหล่านี้ — แสดงทุกใบที่กำลังผลิต (${all.length})</button>`;
        box.innerHTML = h;
    }
    function pickOrder(id) {
        const o = (st.prod?.orders || []).find(x => String(x.id) === String(id));
        if (!o) return;
        st.order = { id: o.id, order_number: o.order_number, production_number: o.production_number, product_code: o.product_code, product_name: o.product_name };
        setErr('');
        renderOrders();
        renderPlan();
    }
    // แจ้งของเสียในสต็อก แต่ใบที่กำลังผลิตใช้ชิ้นนี้อยู่ → เตือนว่าถ้าฝ่ายผลิตส่งคืน ให้ใช้แบบเปลี่ยนชิ้น
    function checkReturnHint(it) {
        const box = document.getElementById('drWarn');
        box.hidden = true;
        box.innerHTML = '';
        const mine = st;
        ensureProducing().then(p => {
            if (st !== mine || st.item !== it || st.mode !== 'stock') return;
            const hits = p.orders.filter(o => usesCode(p, o, it.product_code));
            if (!hits.length) return;
            box.innerHTML = `<div>⚠️ ใบที่กำลังผลิตใช้ชิ้นนี้อยู่ <b>${hits.length} ใบ</b> (${hits.slice(0, 3).map(o => esc(o.production_number || o.order_number || '-')).join(', ')}${hits.length > 3 ? ' …' : ''})</div>`
                + '<div>ถ้าชิ้นนี้ <b>ฝ่ายผลิตส่งคืนมาเพราะเสีย</b> อย่าแจ้งเป็นของเสียในสต็อก — ให้แจ้งแบบเปลี่ยนชิ้น จะผูกกับใบงาน และหักยอดตามที่หยิบชิ้นใหม่จริง</div>'
                + '<button type="button" class="dr-btn dr-sm dr-ret-go" data-act="toreturn">🔄 เปลี่ยนเป็น "เปลี่ยนชิ้นเสียให้ฝ่ายผลิต"</button>';
            box.hidden = false;
        });
    }
    function switchToReturn() {
        if (!st || st.mode !== 'stock') return;
        st.mode = 'return';
        st.glassOnly = false;
        st.source = 'prep_order';
        st.order = null;
        st.showAllOrd = false;
        setErr('');
        paintMode();
        paintItem();
        renderOrders();
    }

    function paintItem() {
        const it = st.item;
        document.getElementById('drPickBox').hidden = !!it;
        const sel = document.getElementById('drSel');
        sel.hidden = !it;
        if (it) {
            sel.innerHTML = `<div><b>${esc(it.product_name || '-')}</b><div class="dr-in2"><span class="dr-code">${esc(it.product_code)}</span> · ในสต็อก ${Number(it.quantity) || 0}${it.storage_location ? ' · 📍 ' + esc(it.storage_location) : ''}</div></div>`
                + (st.spg ? `<button type="button" class="dr-btn dr-sm" data-act="spgsheet">${st.spgPick ? 'ปิดรายการ' : 'เปลี่ยนแผ่น'}</button>`
                          : `<button type="button" class="dr-btn dr-sm" data-act="change">เปลี่ยน</button>`);
        } else {
            renderResults();
        }
        document.getElementById('drSpgBox').hidden = !(st.mode === 'return' && !st.spg && !it);
        document.getElementById('drOrdBox').hidden = !(it && st.mode === 'return' && !st.spg);
        if (!it || st.mode !== 'stock') { const w = document.getElementById('drWarn'); w.hidden = true; w.innerHTML = ''; }
        document.getElementById('drBarBox').hidden = !(it && isAlu(it));
        if (st.redo && st.redo.locked) sel.querySelector('[data-act="change"]')?.remove();
        if (it && isAlu(it)) paintBar();
        paintGlass();
        renderPlan();
    }

    // ── 🪟 กระจก ──
    async function loadGlass(it) {
        const mine = st;
        st.gload = true;
        let info = null;
        try { info = await DamageGlass.info(it.id); }
        catch (err) { if (!notReady(err)) console.warn('glass sizes:', err); mine.gerr = notReady(err) ? null : err; }
        if (st !== mine || st.item !== it) return;
        st.gload = false;
        st.ginfo = info && info.glass ? info : null;
        const sp = st.spg, sa = Number(sp && sp.a), sb = Number(sp && sp.b);
        if (st.ginfo && sa > 0 && sb > 0 && it.product_code !== sp.item_code
            && ((sa <= st.ginfo.a && sb <= st.ginfo.b) || (sa <= st.ginfo.b && sb <= st.ginfo.a))) {
            st.ginfo = Object.assign({}, st.ginfo, { a: sa, b: sb, piece: true });   // 🪟 ส่วนดีวัดบนชิ้นไซส์พิเศษที่เสีย ไม่ใช่แผ่นที่เอามาตัด
        }   // ฐานยังไม่มี / รหัสอ่านขนาดไม่ได้ = แจ้งแบบเดิม (ตัดยอดอย่างเดียว)
        paintGlass();
        renderPlan();
    }
    function paintGlass() {
        const box = document.getElementById('drGlassBox');
        box.hidden = !(st.item && isGlass(st.item) && st.ginfo);
        if (box.hidden) return;
        document.querySelectorAll('#drGKinds .dr-chip').forEach(b => b.classList.toggle('on', b.dataset.gkind === st.gkind));
        document.querySelectorAll('#drGGood .dr-chip').forEach(b => b.classList.toggle('on', b.dataset.ggood === st.ggood));
        document.getElementById('drGParts').hidden = st.ggood !== 'yes';
        document.getElementById('drGSheet').textContent = `${st.ginfo.piece ? 'ชิ้นไซส์พิเศษที่เสีย' : 'แผ่นเดิม'} ${dim(st.ginfo.a)}×${dim(st.ginfo.b)} ซม.`;
        document.getElementById('drGRows').innerHTML = DamageGlass.rows(st.gparts);
        calcGlass();
    }
    let gTimer = null;
    function scheduleGlass() { clearTimeout(gTimer); gTimer = setTimeout(() => { if (st && st.ginfo) calcGlass(); }, 300); }
    function calcGlass() {
        st.gparsed = st.ggood === 'yes' ? DamageGlass.parse(st.gparts, st.ginfo) : { parts: [] };
        st.gplan = st.ggood === 'yes' && !st.gparsed.err ? (DamageGlass.plans(st.ginfo, st.gparsed.parts, 1)[0] || null) : null;
        document.getElementById('drGPic').innerHTML = st.ggood ? DamageGlass.pic(st.ginfo, st.gparsed.err ? [] : st.gparsed.parts, st.gplan?.layouts, st.gkind, st.ggood === 'no') : '';
        renderGlassRes();
        renderPlan();
    }
    function renderGlassRes() {
        const box = document.getElementById('drGRes');
        if (st.ggood !== 'yes') { box.innerHTML = ''; return; }
        const qty = Math.max(1, parseInt(document.getElementById('drQty').value, 10) || 1);
        const r = DamageGlass.result(st.ginfo, st.gparsed, st.gplan, qty);
        box.className = 'dr-salv dr-salv-' + r.kind;
        box.innerHTML = r.html + (qty > 1 ? `<div class="dr-in2">⚠️ แจ้ง ${qty} แผ่นพร้อมกัน = ทุกแผ่นเหลือส่วนดีเท่ากัน · เหลือไม่เท่ากันให้แจ้งทีละแผ่น</div>` : '');
    }

    function paintBar() {
        const it = st.item;
        const len = lenOf(it.product_code);
        const color = st.preview?.color || (it.product_name || '');
        document.getElementById('drBar').innerHTML = barSvg({ len, color, spots: st.spots, good: st.good, interactive: true });
        const s = normSpots(st.spots);
        document.getElementById('drSpotBtns').innerHTML = SPOTS.concat(['all']).map(z =>
            `<button type="button" class="dr-chip${(s.includes(z) || (z !== 'all' && s[0] === 'all')) ? ' on' : ''}${z === 'all' ? ' dr-chip-all' : ''}" data-spotbtn="${z}">${z === 'all' ? '💥 ทั้งเส้นเสีย' : SPOT_TH[z]}</button>`).join('');
        const slots = goodSlots(s);
        const box = document.getElementById('drGood');
        if (!s.length) {
            box.innerHTML = '<div class="dr-hint">👆 แตะบนรูปเส้นตรงที่เสีย (หัว / กลาง / ท้าย)</div>';
        } else if (!slots.length) {
            box.innerHTML = '<div class="dr-hint">ทั้งเส้นใช้ไม่ได้ — ไม่ต้องใส่ส่วนที่ยังดี</div>';
        } else {
            box.innerHTML = slots.map((r, k) => `
<label class="dr-gl">ส่วนที่ยังดี${slots.length > 1 || r.label === 'ตรงกลาง' ? ' (' + r.label + ')' : ' (' + r.label + ')'} ยาวกี่ ซม. <b>*</b>
  <input type="number" class="dr-in dr-good" data-k="${k}" min="0" max="${len}" step="0.1" inputmode="decimal" value="${st.good[k] != null ? esc(st.good[k]) : ''}" placeholder="วัดจริง (ไม่เหลือใส่ 0)">
</label>`).join('');
            box.querySelectorAll('.dr-good').forEach(inp => inp.addEventListener('input', () => {
                st.good[Number(inp.dataset.k)] = inp.value === '' ? null : Number(inp.value);
                document.getElementById('drBar').innerHTML = barSvg({ len, color, spots: st.spots, good: st.good, interactive: true });
                setErr('');
                schedulePreview();
                renderPlan();
            }));
        }
        renderSalv();
    }

    function toggleSpot(z) {
        if (!st || !st.item) return;
        let s = normSpots(st.spots);
        if (z === 'all') s = s[0] === 'all' ? [] : ['all'];
        else {
            if (s[0] === 'all') s = SPOTS.slice();
            s = s.includes(z) ? s.filter(x => x !== z) : s.concat([z]);
            s = normSpots(s);
        }
        const before = goodSlots(st.spots).map(r => r.label).join();
        st.spots = s;
        if (goodSlots(s).map(r => r.label).join() !== before) st.good = [];
        setErr('');
        paintBar();
        schedulePreview();
        renderPlan();
    }

    let pvTimer = null;
    function schedulePreview() {
        clearTimeout(pvTimer);
        pvTimer = setTimeout(() => {
            const g = (st?.good || []).filter(v => v != null && !isNaN(v));
            loadPreview(g.length ? Math.max(...g) : null);
        }, 300);
    }
    async function loadPreview(maxGood) {
        if (!st || !st.item) return;
        const it = st.item, seq = (st.pvSeq = (st.pvSeq || 0) + 1);
        try {
            const { data, error } = await db().rpc('rpc_damage_salvage_preview', { p_item_id: it.id, p_max_good: maxGood });
            if (error) throw error;
            if (!st || st.item !== it || st.pvSeq !== seq) return;
            st.preview = data;
            st.pvGood = maxGood;
            if (maxGood == null) paintBar(); else renderSalv();
            renderPlan();
        } catch (err) {
            if (!st) return;
            st.preview = { error: notReady(err) ? 'ระบบยังไม่พร้อม (ยังไม่ได้รัน SQL รายงานวัสดุเสียหายแบบใหม่)' : err.message };
            renderSalv();
        }
    }

    // ♻️ ส่วนดีตัดเป็นอะไรได้
    function salvInfo() {
        const p = st.preview;
        const s = normSpots(st.spots);
        const slots = goodSlots(s);
        if (!s.length) return null;
        if (!slots.length) return { kind: 'none', text: '💥 ทั้งเส้นเสีย — ไม่มีส่วนให้ตัดลง (ทิ้งได้)' };
        const g = st.good.slice(0, slots.length);
        if (g.length < slots.length || g.some(v => v == null || isNaN(v))) return { kind: 'wait', text: '✏️ ใส่ความยาวส่วนที่ยังดี แล้วระบบจะบอกว่าตัดลงเป็นไซส์ไหนได้' };
        if (!p || p.error) return p?.error ? { kind: 'err', text: '⚠️ ' + p.error } : { kind: 'wait', text: '⏳ กำลังดู...' };
        if (p.cuttable === false) return { kind: 'none', text: '🚫 ชิ้นชนิดนี้ห้ามตัดลง (เจาะ/บากแล้ว) — ไม่ขึ้นการ์ดตัดลง' };
        const maxG = Math.max(...g);
        if (st.pvGood !== maxG) return { kind: 'wait', text: '⏳ กำลังดู...' };
        const t = p.targets || [];
        if (!t.length) return { kind: 'none', text: `✂️ ส่วนดีสั้นเกิน (ไซส์สั้นสุดของชิ้นนี้ ${p.min_len != null ? cm(p.min_len) + ' ซม.' : '-'} + เผื่อตัด ${cm(p.allow_cm || 2)} ซม.) — ไม่ขึ้นการ์ดตัดลง ทิ้งได้` };
        return { kind: 'ok', targets: t, text: '♻️ ส่วนดีตัดลงได้ → ระบบจะขึ้นการ์ดให้แผนกจัดเตรียมตัดเข้าสต็อก' };
    }
    function renderSalv() {
        const box = document.getElementById('drSalv');
        if (!box || !st || !st.item || !isAlu(st.item)) return;
        const si = salvInfo();
        if (!si) { box.innerHTML = ''; box.className = 'dr-salv'; return; }
        box.className = 'dr-salv dr-salv-' + si.kind;
        // ไซส์ของอีกแบบ (ประตู↔หน้าต่าง) ที่ตัดจากเส้นโรงงานเดียวกัน → ติดป้ายให้รู้ว่าเข้าสต็อกไหน (15/12/2569)
        const mdl = c => String(c || '').split('-')[0], srcM = mdl(st.item.product_code);
        const kin = t => mdl(t.code) === srcM ? '' : ` <b class="dr-kin">${mdl(t.code) === 'SLWD' ? '🪟 หน้าต่าง' : mdl(t.code) === 'SLD' ? '🚪 ประตู' : esc(mdl(t.code))}</b>`;
        const shown = (si.targets || []).slice(0, 8);
        box.innerHTML = `<div>${esc(si.text)}</div>` + (si.targets ? `<div class="dr-tg">${shown.map(t =>
            `<span class="dr-tgc${t.low ? ' low' : ''}">${t.low ? '⭐ ' : ''}${cm(t.len)} ซม.${kin(t)} <small>(มี ${Number(t.qty) || 0})</small></span>`).join('')}</div>`
            + `<div class="dr-in2">เรียงเศษน้อยสุดก่อน · ⭐ = ใกล้หมด${shown.some(t => kin(t)) ? ' · 🪟/🚪 = ของอีกแบบที่ตัดจากเส้นโรงงานเดียวกัน ใช้แทนกันได้' : ''} · เผื่อตัดชิ้นละ ${cm(st.preview.allow_cm || 2)} ซม.</div>` : '');
    }

    function renderPlan() {
        const box = document.getElementById('drPlan');
        if (!box || !st) return;
        const it = st.item;
        const qty = Math.max(1, parseInt(document.getElementById('drQty').value, 10) || 1);
        if (!it) { box.innerHTML = ''; return; }
        const lines = [];
        if (st.redo) { box.innerHTML = '<div class="dr-plan-h">หลังกดบันทึก ระบบจะ:</div>' + redoPlan(it, qty).map(l => `<div>${l}</div>`).join(''); return; }
        const ret = st.mode === 'return';
        const ordTxt = st.order ? esc(st.order.production_number || st.order.order_number || '-') : '';
        if (ret && !st.order) {
            lines.push('👆 แตะเลือก <b>ใบงานที่ได้ชิ้นนี้ไป</b> ก่อน');
        } else if (ret && isAlu(it)) {
            lines.push(`🔁 ผูกกับใบ <b>${ordTxt}</b> · กดยืนยันแล้ว<b>เลือกว่าชิ้นใหม่ ${qty} ชิ้นเอามาจากไหน</b>: 🧺 หยิบจากชั้น (มี ${Number(it.quantity) || 0}) · 🟨 ตัดจากท่อนที่ยาวกว่า · 🧱 เส้นเต็ม · ♻️ เศษ — ระบบหักยอดตามที่เลือก`);
            lines.push('⛔ ฝ่ายผลิตกดผลิตสำเร็จได้หลังเลือกที่มาของชิ้นใหม่ (ทำต่อในหน้าต่างถัดไปได้เลย)');
        } else if (ret && st.spg) {
            const own = it.product_code === st.spg.item_code;
            lines.push(`🪟 ผูกกับใบ <b>${ordTxt}</b> · กระจกไซส์พิเศษ <b>${esc(spgDimTxt(st.spg))}</b> เสีย ${qty} แผ่น`);
            lines.push(own ? `📦 หยิบชิ้นใหม่จากชั้น <b>${qty} แผ่น</b> หักสต็อกทันที (มี ${Number(it.quantity) || 0}) แล้วยืนยันว่าจ่ายให้ฝ่ายผลิตแล้ว ในหน้าต่างถัดไป`
                : `✂️ ชิ้นใหม่ตัดจาก <b>${esc(it.product_name || it.product_code)}</b> → หัก <b>${qty} แผ่น</b> จากสต็อกทันที (มี ${Number(it.quantity) || 0}) แล้วยืนยันว่าจ่ายให้ฝ่ายผลิตแล้ว ในหน้าต่างถัดไป`);
            if ((Number(it.quantity) || 0) < qty) lines.push('⚠️ แผ่นนี้ในสต็อกไม่พอ — กด "เปลี่ยนแผ่น" เลือกแผ่นอื่น หรือให้ฝ่ายสต๊อกตรวจยอด');
        } else if (ret) {
            lines.push(`📦 ผูกกับใบ <b>${ordTxt}</b> · หักชิ้นใหม่ <b>${qty} ชิ้น</b> จากสต็อกทันที (มี ${Number(it.quantity) || 0}) แล้วยืนยันว่าจ่ายให้ฝ่ายผลิตแล้ว ในหน้าต่างถัดไป`);
            if ((Number(it.quantity) || 0) < qty) lines.push('⚠️ ในสต็อกไม่พอเป็นชิ้นใหม่ — บันทึกไม่ได้ ให้ฝ่ายสต๊อกตรวจยอดก่อน');
        } else if (st.order) {
            if (isAlu(it)) {
                lines.push(`🔁 ขึ้นการ์ด <b>ตัดชิ้นทดแทน ${qty} ชิ้น</b> ที่หน้าจัดเตรียมวัสดุ (ยังไม่หักสต็อกตอนนี้ — หักตอนปิดการ์ดตามที่หยิบ/ตัดจริง)`);
                lines.push('⛔ ใบนี้กด ✅ ผลิตสำเร็จไม่ได้ จนกว่าแผนกจัดเตรียมจะปิดการ์ด');
            } else {
                lines.push(`📦 หักชิ้นทดแทน <b>${qty} ชิ้น</b> จากสต็อกทันที (มี ${Number(it.quantity) || 0}) แล้วรอแผนกจัดเตรียมกด ✔️ จ่ายของแล้ว`);
                if ((Number(it.quantity) || 0) < qty) lines.push('⚠️ ในสต็อกไม่พอเป็นชิ้นทดแทน — บันทึกไม่ได้ ให้ฝ่ายสต๊อกตรวจยอดก่อน');
            }
        } else {
            lines.push(`🗑️ ตัดยอดของเสียออกจากสต็อก <b>${qty} ชิ้น</b> ทันที (มี ${Number(it.quantity) || 0} → ${(Number(it.quantity) || 0) - qty}) · ลงประวัติเป็น "ของเสีย"`);
            if ((Number(it.quantity) || 0) < qty) lines.push('⚠️ แจ้งเสียเกินยอดในระบบ — บันทึกไม่ได้ ให้ฝ่ายสต๊อกนับก่อน');
        }
        if (isAlu(it)) {
            const si = salvInfo();
            if (si && si.kind === 'ok') lines.push(`♻️ ส่วนที่ยังดีขึ้นการ์ด <b>ตัดลงไซส์เข้าสต็อก</b> (ห้ามทิ้งเงียบ ๆ)`);
        }
        if (isGlass(it) && st.ginfo && st.gplan) {
            lines.push(`♻️ ขึ้นการ์ดให้แผนกจัดเตรียมตัดเก็บเป็น <b>${st.gplan.outputs.map(o => dim(o.a) + '×' + dim(o.b) + ' × ' + o.n * qty + ' แผ่น').join(' + ')}</b> · ยอดเข้าสต็อกตอนตัดเสร็จกด ✅ บนการ์ด`);
        }
        box.innerHTML = '<div class="dr-plan-h">หลังกดยืนยัน ระบบจะ:</div>' + lines.map(l => `<div>${l}</div>`).join('');
    }

    function newKey() {
        return 'dr-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
    }

    async function submit() {
        if (!st || st.busy) return;
        const it = st.item;
        const qty = parseInt(document.getElementById('drQty').value, 10);
        const note = document.getElementById('drNote').value.trim();
        const spgTag = st.spg && it && it.product_code !== st.spg.item_code
            ? '🪟 ไซส์พิเศษ ' + (st.spg.item_code || spgDimTxt(st.spg)) + ' ใบ ' + (st.spg.production_number || st.spg.order_number || '-') + ' (การ์ดตัดสด #' + st.spg.id + ')' : '';
        const sendNote = [spgTag, note].filter(Boolean).join(' · ');
        const name = document.getElementById('drName').value.trim();
        const fail = (m, focusId) => { setErr('⚠️ ' + m); if (focusId) document.getElementById(focusId)?.focus(); };
        if (!it) return fail('เลือกชิ้นส่วนที่เสียหายก่อน (พิมพ์ค้นหาแล้วแตะรายการ)', 'drSearch');
        if (st.mode === 'return' && !st.order) return fail('แตะเลือกใบงานที่ได้ชิ้นนี้ไปก่อน');
        if (!qty || qty < 1) return fail('ใส่จำนวนที่เสียหาย', 'drQty');
        let spots = null, good = null;
        if (isAlu(it)) {
            spots = normSpots(st.spots);
            if (!spots.length) return fail('แตะรูปเส้นเพื่อเลือกบริเวณที่เสีย');
            const n = goodSlots(spots).length;
            good = st.good.slice(0, n);
            if (good.length < n || good.some(v => v == null || isNaN(v) || v < 0)) return fail('ใส่ความยาวส่วนที่ยังดีให้ครบ (ไม่เหลือส่วนดี ใส่ 0)', 'drGood');
            const len = lenOf(it.product_code);
            if (good.reduce((a, b) => a + b, 0) >= len) return fail(`ส่วนที่ยังดีรวมต้องสั้นกว่าเส้นทั้งเส้น (${cm(len)} ซม.)`);
        }
        const useGlass = isGlass(it) && Boolean(st.ginfo);
        let gParts = [];
        if (isGlass(it) && st.gload) return fail('กำลังโหลดขนาดกระจก รอสักครู่แล้วกดใหม่');
        if (useGlass) {
            if (!st.gkind) return fail('เลือกว่ากระจกเสียแบบไหน (รอยขีด / ขึ้นฝ้า / แตก)');
            if (!st.ggood) return fail('เลือกว่าเหลือส่วนดีไหม');
            clearTimeout(gTimer);
            calcGlass();
            if (st.ggood === 'yes') {
                if (st.gparsed.empty) { document.querySelector('#drGRows input')?.focus(); return fail('ใส่ กว้าง × ยาว ของส่วนที่ยังดี — ถ้าไม่เหลือ กด "ใช้ไม่ได้ทั้งแผ่น"'); }
                if (st.gparsed.err) return fail(st.gparsed.err);
                gParts = st.gparsed.parts;
            }
            if (sendNote.length > 180) return fail(spgTag ? `หมายเหตุยาวเกินไป — ระบบใส่รหัสชิ้นไซส์พิเศษให้แล้ว ${spgTag.length} ตัว พิมพ์เพิ่มได้อีก ${Math.max(0, 177 - spgTag.length)} ตัว` : 'หมายเหตุยาวเกินไป (ไม่เกิน 180 ตัวอักษร)', 'drNote');
        }
        if (!st.cause) return fail('เลือกสาเหตุที่เสีย');
        if (st.mode === 'return' && !RET_CAUSES.includes(st.cause)) return fail('เลือกสาเหตุ: เสียตอนตัด / ตอนประกอบ / อื่น ๆ');
        if (st.cause === 'other' && note.length < 3) return fail('เลือก "อื่น ๆ" ต้องพิมพ์หมายเหตุ', 'drNote');
        if (name.length < 2) return fail('ใส่ชื่อผู้รายงาน', 'drName');
        setErr('');
        st.busy = true;
        const btn = document.getElementById('drGo');
        btn.disabled = true;
        btn.textContent = '⏳ กำลังบันทึก...';
        if (st.redo) return submitRedo({ it, qty, note, name, spots, good, btn });
        try {
            const base = { p_item_id: it.id, p_qty: qty, p_order_id: st.order ? st.order.id : null,
                p_cause: st.cause, p_note: sendNote || null, p_reporter: name, p_source: st.source, p_key: st.key };
            const { data, error } = useGlass
                ? await db().rpc('rpc_damage_glass_report', Object.assign(base, { p_kind: st.gkind, p_parts: gParts, p_plan: DamageGlass.payload(st.gplan) }))
                : await db().rpc('rpc_damage_report', Object.assign(base, { p_spots: spots, p_good_cm: good }));
            if (error) throw error;
            try { localStorage.setItem(NAME_KEY, name); } catch (e) { /* ไม่เป็นไร */ }
            const msg = st.mode === 'return' && data.status === 'card' ? '✅ ผูกกับใบงานแล้ว — เลือกว่าชิ้นใหม่เอามาจากไหน'
                : st.mode === 'return' && data.status === 'pending' ? `✅ หักชิ้นใหม่ ${qty} ชิ้นแล้ว — ยืนยันว่าจ่ายให้ฝ่ายผลิตแล้ว`
                : data.status === 'card' ? '✅ บันทึกแล้ว — ขึ้นการ์ด 🔁 ตัดชิ้นทดแทนที่หน้าจัดเตรียมวัสดุ'
                : data.status === 'pending' ? `✅ บันทึกแล้ว — หักชิ้นทดแทน ${qty} ชิ้น รอจ่ายของ`
                : `✅ ตัดยอดของเสียแล้ว (เหลือ ${data.quantity})`;
            toast(msg + (data.salvage_job ? (useGlass ? ' · ♻️ ขึ้นการ์ดตัดเก็บที่หน้าจัดเตรียมวัสดุ' : ' · ♻️ ขึ้นการ์ดตัดลงไซส์') : ''), 'success');
            const cb = st.mode === 'return' && typeof st.onReturnDone === 'function' ? st.onReturnDone : st.onDone;
            allCache = null;   // ยอดเปลี่ยนแล้ว — เปิดครั้งหน้าโหลดยอดใหม่
            close();
            window.dispatchEvent(new CustomEvent('damage-report-saved', { detail: data }));
            if (typeof cb === 'function') cb(data);
        } catch (err) {
            setErr('❌ ' + (notReady(err) ? 'ระบบยังไม่พร้อม — ต้องรัน SQL รายงานวัสดุเสียหายแบบใหม่ก่อน (damage-report-cards)' : (err.message || err)));
        } finally {
            if (st) {
                st.busy = false;
                btn.disabled = false;
                btn.textContent = goText();
            }
        }
    }

    // ── ✏️ กรอกใหม่ (การ์ดอลูที่ยังรออยู่) ──
    // เหตุผลที่เก็บไว้ = "สาเหตุ · บริเวณที่เสีย: … · ส่วนดี … ซม. · หมายเหตุ · ✏️ ร่องรอยการแก้" → เอาเฉพาะหมายเหตุกลับมาใส่ช่อง
    function noteOf(reason) {
        const m = String(reason || '').replace(/ · ✏️ [\s\S]*$/, '').match(/ · บริเวณที่เสีย: [^·]*?(?: · ส่วนดี [\d.+]+ ซม\.)?(?: · ([\s\S]*))?$/);
        return m && m[1] ? m[1].trim() : '';
    }
    async function redo(o) {
        if (!db()) { alert('❌ ยังเชื่อมต่อฐานข้อมูลไม่ได้'); return; }
        try {
            const { data: d, error } = await db().from('damaged_materials')
                .select('id,item_id,item_name,item_code,quantity,reason,cause,spots,good_cm,source,order_id,order_number,reported_by,damage_cut_jobs(id,kind,state),stock_orders(id,order_number,production_number,product_code,product_name)')
                .eq('id', o.damage_id).maybeSingle();
            if (error) throw error;
            const jobs = (d && d.damage_cut_jobs) || [], me = jobs.find(x => String(x.id) === String(o.job));
            if (!d || !me || me.state !== 'wait') {
                toast('การ์ดนี้ปิดหรือถูกแก้ไปแล้ว — โหลดการ์ดให้ใหม่', 'error');
                if (typeof o.onStale === 'function') o.onStale();
                return;
            }
            const { data: item, error: e2 } = await db().from('stock_items').select(COLS).eq('id', d.item_id).maybeSingle();
            if (e2) throw e2;
            await open({
                order: d.order_id ? (d.stock_orders || { id: d.order_id, order_number: d.order_number }) : null,
                source: d.source, extraCodes: d.item_code ? [d.item_code] : [],
                redo: Object.assign({}, d, { job: o.job, item, note: noteOf(d.reason), locked: jobs.some(x => x.state !== 'wait'),
                    salvDone: jobs.some(x => x.kind === 'salvage' && x.state !== 'wait') })
            });
        } catch (err) {
            toast('❌ เปิดข้อมูลเดิมไม่สำเร็จ: ' + (err.message || err), 'error');
        }
    }
    function paintRedo() {
        const r = st.redo, o = st.order;
        document.getElementById('drTitle').textContent = '✏️ กรอกข้อมูลของเสียใหม่';
        document.getElementById('drInfo').innerHTML = (o
            ? `📦 ออเดอร์: <b>${esc(o.order_number || '-')}</b>${o.production_number ? ` · 🧾 ${esc(o.production_number)}` : ''}` : '📦 <b>ของในสต็อก</b> (ไม่ผูกออเดอร์)')
            + '<br>แก้ช่องที่กรอกผิด แล้วกดบันทึก · ปิดหน้าต่างโดยไม่บันทึก = ของเดิมอยู่ครบ'
            + (r.salvDone ? '<br>🔒 การ์ด ♻️ ของชิ้นนี้ปิดไปแล้ว — แก้ได้เฉพาะสาเหตุ หมายเหตุ และชื่อ'
                : r.locked ? '<br>🔒 เอาชิ้นใหม่ให้ฝ่ายผลิตไปแล้ว — เปลี่ยนชิ้นหรือจำนวนไม่ได้ แก้อย่างอื่นได้' : '');
    }
    function fillRedo() {
        const r = st.redo, nameEl = document.getElementById('drName');
        st.item = r.item || null;
        st.spots = normSpots(r.spots);
        st.good = (r.good_cm || []).map(Number);
        st.cause = CAUSES.some(c => c[0] === r.cause) ? r.cause : null;
        document.getElementById('drQty').value = r.quantity;
        document.getElementById('drQty').disabled = Boolean(r.locked);
        document.getElementById('drNote').value = r.note;
        document.getElementById('drNoteReq').textContent = st.cause === 'other' ? '* (ต้องพิมพ์ เพราะเลือก "อื่น ๆ")' : '(ไม่บังคับ)';
        if (!nameEl.value.trim()) nameEl.value = r.reported_by || '';
        paintMode();
        paintItem();
        if (st.item && isAlu(st.item)) loadPreview(null).then(() => { if (st && st.redo === r) schedulePreview(); });
    }
    const redoSame = (it, qty) => String(it.id) === String(st.redo.item_id) && qty === Number(st.redo.quantity);
    function redoPlan(it, qty) {
        const r = st.redo, lines = [], have = Number(it.quantity) || 0, back = Number(r.quantity) || 0;
        const si = isAlu(it) ? salvInfo() : null;
        if (redoSame(it, qty)) {
            lines.push('✏️ แก้ข้อมูลบนการ์ดใบเดิม · ยอดสต็อก <b>ไม่เปลี่ยน</b>' + (st.order ? '' : ' (ตัดไปแล้วตั้งแต่ตอนแจ้ง)'));
            if (!r.salvDone && si && si.kind === 'ok') lines.push('♻️ การ์ด <b>ตัดลงไซส์เข้าสต็อก</b> ใช้ความยาวใหม่นี้');
            if (!r.salvDone && si && si.kind === 'none') lines.push('♻️ ไม่มีส่วนดีให้ตัด — การ์ดตัดลงไซส์ของชิ้นนี้จะหายไป');
            return lines;
        }
        if (!st.order) {
            const same = String(it.id) === String(r.item_id), avail = have + (same ? back : 0);
            lines.push(`↩️ คืนยอดที่ตัดไว้: <b>${esc(r.item_name || r.item_code)}</b> +${back} ชิ้น`);
            lines.push(`🗑️ ตัดยอดใหม่: <b>${esc(it.product_name || it.product_code)}</b> −${qty} ชิ้น (มี ${avail} → ${avail - qty})`);
            if (avail < qty) lines.push('⚠️ แจ้งเสียเกินยอดในระบบ — บันทึกไม่ได้ ให้ฝ่ายสต๊อกนับก่อน');
        } else if (isAlu(it)) {
            lines.push(`🔁 ยกเลิกรายงานเดิม แล้วขึ้นการ์ดใหม่ ให้ทำชิ้นทดแทน <b>${esc(it.product_name || it.product_code)} × ${qty}</b> (ยังไม่หักสต็อก)`);
        } else {
            lines.push(`📦 ยกเลิกรายงานเดิม แล้วหักชิ้นทดแทน <b>${esc(it.product_name || it.product_code)} × ${qty}</b> จากสต็อกทันที (มี ${have}) รอกดจ่ายของแล้ว`);
            if (have < qty) lines.push('⚠️ ในสต็อกไม่พอเป็นชิ้นทดแทน — บันทึกไม่ได้');
        }
        if (si && si.kind === 'ok') lines.push('♻️ ส่วนที่ยังดีขึ้นการ์ด <b>ตัดลงไซส์เข้าสต็อก</b> ใบใหม่');
        return lines;
    }
    async function submitRedo(x) {
        const r = st.redo, mine = st;
        try {
            const { data, error } = await db().rpc('rpc_damage_redo', {
                p_job: r.job, p_item_id: x.it.id, p_qty: x.qty, p_cause: st.cause, p_note: x.note || null,
                p_spots: x.spots, p_good_cm: x.good, p_reporter: x.name, p_key: st.key });
            if (error) throw error;
            try { localStorage.setItem(NAME_KEY, x.name); } catch (e) { /* ไม่เป็นไร */ }
            toast(data.redo === 'same' ? 'ข้อมูลเหมือนเดิม — ไม่มีอะไรเปลี่ยน'
                : data.redo === 'edited' ? '✅ แก้การ์ดแล้ว · ยอดสต็อกไม่เปลี่ยน' + (data.salvage_none ? ' · ไม่มีส่วนดีให้ตัด การ์ดตัดลงไซส์หายไป' : '')
                : '✅ แจ้งใหม่แล้ว' + (data.returned ? ` · คืนยอดเดิม +${data.returned}` : '') + (data.salvage_job ? ' · ♻️ ขึ้นการ์ดใหม่' : ''), 'success');
            allCache = null;
            close();
            window.dispatchEvent(new CustomEvent('damage-report-saved', { detail: data }));   // บอร์ดการ์ดฟังตัวนี้แล้วโหลดใหม่เอง
        } catch (err) {
            if (st === mine) setErr('❌ ' + (notReady(err) ? 'ปุ่มนี้ยังใช้ไม่ได้ — ต้องรัน SQL ก่อน (damage-redo)' : (err.message || err)));
        } finally {
            if (st === mine) { st.busy = false; x.btn.disabled = false; x.btn.textContent = goText(); }
        }
    }

    // opts.redo         = ข้อมูลเดิมของการ์ด (เรียกผ่าน DamageReport.redo เท่านั้น)
    // opts.order        = { id, order_number, product_code, product_name, production_number } หรือว่าง (ของในสต็อก)
    // opts.source       = 'production' | 'prep_order' | 'prep_stock'
    // opts.extraCodes   = รหัสวัสดุเพิ่ม (เช่น ที่หักไปแล้วของใบนี้)
    // opts.fallbackCodes = async () => [รหัส] ใช้เมื่อหาสูตรไม่เจอ
    // opts.mode         = 'return' → 🔄 เปลี่ยนชิ้นเสียให้ฝ่ายผลิต (ไม่ต้องส่ง order — ให้เลือกในหน้าต่าง)
    // opts.glassOnly    = true → 🪟 แจ้งกระจกเสียหาย (ค้นเฉพาะกระจก · ของในสต็อก)
    // opts.onReturnDone = ฟังก์ชันหลังบันทึกแบบเปลี่ยนชิ้น (รวมกรณีสลับมาจากแจ้งของเสียในสต็อก) — ไม่ส่ง = ใช้ onDone
    async function open(opts) {
        opts = opts || {};
        if (!db()) { alert('❌ ยังเชื่อมต่อฐานข้อมูลไม่ได้'); return; }
        ensureDom();
        const ret = opts.mode === 'return';
        const order = !ret && opts.order && opts.order.id ? opts.order : null;
        st = { mode: ret ? 'return' : (order ? 'order' : 'stock'), order,
               source: opts.source || (ret ? 'prep_order' : (order ? 'production' : 'prep_stock')),
               onDone: opts.onDone, onReturnDone: opts.onReturnDone, showAllOrd: false, prod: null, prodP: null, prodErr: null,
               glassOnly: Boolean(opts.glassOnly), ginfo: null, gparts: [{ w: '', h: '' }],
               spg: null, spgOpen: false, spgList: null, spgErr: null, spgPick: false,
               key: newKey(), item: null, spots: [], good: [], cause: null, own: null, all: null, loading: true, redo: opts.redo || null };
        const el = document.getElementById('drOverlay');
        document.getElementById('drSearch').value = '';
        document.getElementById('drWide').checked = false;
        document.getElementById('drQty').value = 1;
        document.getElementById('drQty').disabled = false;
        document.getElementById('drNote').value = '';
        document.getElementById('drNoteReq').textContent = '(ไม่บังคับ)';
        const spl = document.getElementById('drSpgList'); spl.hidden = true; spl.innerHTML = ''; document.getElementById('drRes').hidden = false;
        let nm = '';
        try { nm = localStorage.getItem(NAME_KEY) || ''; } catch (e) { /* ไม่เป็นไร */ }
        document.getElementById('drName').value = nm;
        document.querySelectorAll('#drCauses .dr-chip').forEach(b => b.classList.remove('on'));
        setErr('');
        document.getElementById('drGo').disabled = false;   // บันทึกสำเร็จครั้งก่อน หน้าต่างปิดไปก่อนปลดปุ่ม → เปิดใหม่ต้องปลดเอง (เดิมแจ้งครั้งที่ 2 ต้องรีเฟรชหน้า)
        paintMode();
        paintItem();
        paintSpg();
        el.hidden = false;
        document.body.classList.add('dr-lock');
        if (st.redo) fillRedo();
        else setTimeout(() => document.getElementById('drSearch')?.focus(), 60);
        const mine = st;
        if (ret) ensureProducing();   // โหลดใบที่กำลังผลิตรอไว้ระหว่างพิมพ์ค้นหา
        try {
            if (order) {
                let codes = [];
                if (order.product_code) {
                    const { data, error } = await db().from('stock_bom').select('component_product_code').eq('product_code', order.product_code);
                    if (error) throw error;
                    codes = (data || []).map(r => r.component_product_code);
                }
                if (!codes.length && typeof opts.fallbackCodes === 'function') {
                    try { codes = (await opts.fallbackCodes()) || []; } catch (e) { codes = []; }
                }
                codes = codes.concat(opts.extraCodes || []);
                const rows = codes.length ? await loadByCodes(codes) : [];
                if (st !== mine) return;
                st.own = rows;
                if (!rows.length) {   // หาชิ้นส่วนของใบนี้ไม่เจอ → ค้นจากทั้งหมด
                    document.getElementById('drWide').checked = true;
                    await ensureAll();
                }
            } else {
                await ensureAll();
                if (st !== mine) return;
                st.own = st.all;
            }
        } catch (err) {
            if (st !== mine) return;
            document.getElementById('drRes').innerHTML = `<div class="dr-empty">❌ โหลดรายการไม่สำเร็จ: ${esc(err.message)}</div>`;
        }
        if (st !== mine) return;
        st.loading = false;
        renderResults();
    }

    const css = `
body.dr-lock { overflow: hidden; }
.dr-ov { position: fixed; inset: 0; z-index: 10050; background: rgba(15,23,42,.55); display: flex; align-items: flex-start; justify-content: center; padding: 16px; overflow-y: auto; }
.dr-ov[hidden] { display: none; }
.dr-box [hidden] { display: none !important; }
.dr-box { width: min(100%, 620px); background: linear-gradient(var(--modal-bg, #fff), var(--modal-bg, #fff)), var(--bg-body, #fff);   /* ทึบ ไม่เห็นหน้าเว็บข้างหลัง */ color: var(--text, #111827); border-radius: 18px; padding: 18px 20px; box-shadow: 0 20px 50px rgba(0,0,0,.35); font-family: Kanit, Tahoma, sans-serif; margin: auto 0; }
.dr-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 10px; }
.dr-head h3 { margin: 0; color: #dc2626; font-size: 1.25rem; }
.dr-x { border: 0; background: transparent; font-size: 1.3rem; cursor: pointer; color: var(--muted, #556077); padding: 4px 8px; }
.dr-info { background: rgba(239,68,68,.12); border: 1px solid rgba(239,68,68,.35); border-radius: 10px; padding: 10px 12px; font-size: .92rem; margin-bottom: 8px; }
.dr-l { display: block; margin: 12px 0 5px; font-weight: 600; font-size: .95rem; }
.dr-l b, .dr-gl b { color: #ef4444; }
.dr-l small { font-weight: 400; color: var(--muted, #556077); }
.dr-in { width: 100%; box-sizing: border-box; padding: 11px 12px; border-radius: 10px; border: 1px solid var(--border-strong, #94a3b8); background: var(--input-bg, #fff); color: inherit; font: inherit; font-size: 1rem; }
.dr-in:focus { outline: 3px solid var(--focus-ring, rgba(99,102,241,.25)); border-color: var(--primary, #6366f1); }
.dr-qty { max-width: 160px; }
.dr-wide { display: flex; gap: 6px; align-items: center; font-size: .85rem; color: var(--muted, #556077); margin: 6px 0 0; cursor: pointer; }
.dr-res { margin-top: 6px; max-height: 300px; overflow-y: auto; border: 1px solid var(--border, rgba(15,23,42,.1)); border-radius: 10px; }
.dr-item { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; width: 100%; text-align: left; border: 0; border-bottom: 1px solid var(--border, rgba(15,23,42,.1)); background: transparent; color: inherit; font: inherit; padding: 9px 12px; cursor: pointer; }
.dr-item:hover, .dr-item:focus { background: var(--surface-strong, #eff6ff); outline: none; }
.dr-in1 { font-weight: 600; }
.dr-in2 { font-size: .8rem; color: var(--muted, #556077); overflow-wrap: anywhere; }
.dr-code { font-family: ui-monospace, Consolas, monospace; }
.dr-empty { padding: 12px; color: var(--muted, #556077); font-size: .9rem; }
.dr-sel { display: flex; justify-content: space-between; align-items: center; gap: 10px; border: 2px solid #16a34a; background: rgba(22,163,74,.08); border-radius: 10px; padding: 9px 12px; }
.dr-btn { border: 1px solid var(--border-strong, #94a3b8); background: var(--surface, #f8fafc); color: inherit; font: inherit; font-weight: 600; padding: 10px 18px; border-radius: 12px; cursor: pointer; }
.dr-btn.dr-sm { padding: 6px 12px; font-size: .85rem; white-space: nowrap; }
.dr-go { background: rgba(239,68,68,.15); border-color: rgba(239,68,68,.45); color: #dc2626; }
.dr-go:disabled { opacity: .6; cursor: wait; }
.dr-act { display: flex; justify-content: flex-end; gap: 10px; margin-top: 16px; flex-wrap: wrap; }
.dr-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.dr-chip { border: 1px solid var(--border-strong, #94a3b8); background: var(--surface, #f8fafc); color: inherit; font: inherit; font-size: .9rem; padding: 7px 12px; border-radius: 99px; cursor: pointer; }
.dr-chip.on { background: #dc2626; border-color: #dc2626; color: #fff; }
#drCauses .dr-chip.on { background: #2563eb; border-color: #2563eb; color: #fff; }
.dr-chip-all.on { background: #7f1d1d; border-color: #7f1d1d; }
.dr-bar { width: 100%; height: auto; display: block; background: #f8fafc; border-radius: 10px; border: 1px solid #cbd5e1; }   /* พื้นสว่างเสมอ (โหมดมืดก็อ่านรูปเส้นได้) */
.dr-bar text { font-family: Kanit, Tahoma, sans-serif; }
.dr-bt { font-size: 16px; fill: #475569; font-weight: 600; }
.dr-bt-len { fill: #0f172a; font-weight: 700; }
.dr-bx { font-size: 16px; font-weight: 800; fill: #fff; paint-order: stroke; stroke: #7f1d1d; stroke-width: 3px; }
.dr-bz { font-size: 17px; fill: #334155; font-weight: 600; }
.dr-bz.on { fill: #dc2626; font-weight: 800; }
.dr-bg { font-size: 16px; font-weight: 800; fill: #15803d; }
.dr-zone { cursor: pointer; }
.dr-zone:hover rect, .dr-zone:focus rect { fill: rgba(239,68,68,.08); }
.dr-zone:focus { outline: none; }
.dr-zone.on .dr-bz { fill: #dc2626; font-weight: 800; }
.dr-hint { margin-top: 8px; font-size: .9rem; color: var(--muted, #556077); }
.dr-gl { display: block; margin-top: 8px; font-size: .92rem; font-weight: 600; }
.dr-gl .dr-in { margin-top: 4px; max-width: 220px; }
.dr-salv { margin-top: 8px; font-size: .9rem; border-radius: 10px; padding: 8px 10px; }
.dr-salv:empty { display: none; }
.dr-salv-ok { background: rgba(22,163,74,.1); border: 1px solid rgba(22,163,74,.4); }
.dr-salv-none, .dr-salv-err { background: rgba(148,163,184,.15); border: 1px solid rgba(148,163,184,.4); }
.dr-salv-wait { color: var(--muted, #556077); }
.dr-tg { display: flex; flex-wrap: wrap; gap: 5px; margin: 6px 0 3px; }
.dr-tgc { background: #fff; border: 1px solid #16a34a; color: #166534; border-radius: 8px; padding: 2px 8px; font-weight: 700; font-size: .88rem; }
.dr-tgc.low { background: #fef3c7; border-color: #f59e0b; color: #92400e; }
.dr-kin { color: #1d4ed8; font-weight: 800; }
.dr-plan { margin-top: 14px; background: var(--surface, #f8fafc); border: 1px dashed var(--border-strong, #94a3b8); border-radius: 10px; padding: 9px 12px; font-size: .88rem; line-height: 1.55; }
.dr-plan:empty { display: none; }
.dr-plan-h { font-weight: 700; margin-bottom: 2px; }
/* 🔄 เปลี่ยนชิ้นเสียให้ฝ่ายผลิต (15/12/2569) */
.dr-box.dr-ret .dr-head h3 { color: #1d4ed8; }
.dr-box.dr-ret .dr-info { background: rgba(37,99,235,.1); border-color: rgba(37,99,235,.35); }
.dr-box.dr-ret .dr-go { background: rgba(37,99,235,.14); border-color: rgba(37,99,235,.5); color: #1d4ed8; }
.dr-warn { margin-top: 8px; background: rgba(245,158,11,.14); border: 1px solid rgba(245,158,11,.6); border-radius: 10px; padding: 9px 12px; font-size: .9rem; line-height: 1.5; display: flex; flex-direction: column; gap: 6px; align-items: flex-start; }
.dr-ret-go { border-color: #2563eb; color: #1d4ed8; }
.dr-ords { display: grid; gap: 6px; max-height: 300px; overflow-y: auto; }
.dr-ord { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; width: 100%; text-align: left; border: 1px solid var(--border-strong, #94a3b8); border-radius: 10px; background: var(--surface, #f8fafc); color: inherit; font: inherit; padding: 9px 12px; cursor: pointer; }
.dr-ord:hover, .dr-ord:focus { border-color: #2563eb; outline: none; }
.dr-ord.on { border: 2px solid #16a34a; background: rgba(22,163,74,.1); }
.dr-ord small { font-weight: 400; color: var(--muted, #556077); }
.dr-hit { color: var(--status-success-text, #15803d); }
.dr-allord { justify-self: start; }
/* 🪟 กระจกไซส์พิเศษจากการ์ดตัดสด (20/12/2569) */
.dr-spg { margin-top: 8px; display: grid; gap: 6px; }
.dr-spg-btn { justify-self: start; border-color: #0284c7; color: #0369a1; background: rgba(14,165,233,.1); white-space: normal; text-align: left; }
.dr-spgsel { margin-top: 10px; border: 2px solid #0284c7; background: rgba(14,165,233,.08); border-radius: 10px; padding: 9px 12px; display: grid; gap: 4px; }
.dr-spgh { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
#drSpgSheets { margin: 4px 0 8px; display: grid; gap: 6px; }
/* 🪟 กระจก (16/12/2569) */
#drGKinds .dr-chip.on { background: #b91c1c; border-color: #b91c1c; }
#drGGood .dr-chip.on { background: #15803d; border-color: #15803d; }
#drGGood .dr-chip.on[data-ggood="no"] { background: #475569; border-color: #475569; }
.dr-gp { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.dr-gp .dr-in { flex: 1 1 0; min-width: 0; max-width: 150px; padding: 11px 4px; font-size: 1.15rem; text-align: center; }
.dr-gpn { font-size: .88rem; white-space: nowrap; min-width: 52px; }
.dr-gpic { margin-top: 10px; text-align: center; }
.dr-gpic:empty { display: none; }
.gs-svg { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 10px; display: inline-block; }   /* พื้นสว่างเสมอ */
.dr-gres-h { font-weight: 700; }
.dr-gout { margin: 4px 0; font-size: 1.05rem; }
.dr-gout b { font-size: 1.2rem; }
.dr-trim { margin: 6px 0; padding: 6px 10px; border-radius: 8px; background: #fef3c7; color: #78350f; font-weight: 600; }
.dr-gout small { color: var(--muted, #556077); }
.dr-gq { font-weight: 700; }
.dr-err { margin-top: 10px; background: rgba(239,68,68,.12); border: 1px solid rgba(239,68,68,.45); color: #b91c1c; border-radius: 10px; padding: 9px 12px; font-weight: 600; }
@media (max-width: 640px) {
  .dr-ov { padding: 0; align-items: stretch; }
  .dr-box { border-radius: 0; min-height: 100%; padding: 14px; }
  .dr-act { position: sticky; bottom: 0; background: linear-gradient(var(--modal-bg, #fff), var(--modal-bg, #fff)), var(--bg-body, #fff); padding: 10px 0 4px; }
  .dr-act .dr-btn { flex: 1; }
}`;
    const styleEl = document.createElement('style');
    styleEl.id = 'damage-report-css';
    styleEl.textContent = css;
    document.head.appendChild(styleEl);

    window.DamageBar = { svg: barSvg, goodSlots, spotText, normSpots };
    window.DamageGlass = DamageGlass;
    window.DamageReport = { open, close, redo };
    window.addEventListener('damage-card-closed', () => { allCache = null; });   // ปิดการ์ดแล้วยอดเปลี่ยน — โชว์ "มี N" ให้ตรง
})();
