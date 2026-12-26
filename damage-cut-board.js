// ⚠️ การ์ดวัสดุเสียหาย บนหน้าจัดเตรียมวัสดุ — เจ้าของสั่ง 14/12/2569 "ใช้การ์ดเป็นตัวบังคับตัด หรือตัดลงไซส์นั้น ๆ
//    ถ้าตัดได้แล้วเพิ่มเข้าสต็อกได้เลย"
//   ♻️ ตัดชิ้นเสียลงไซส์ = ส่วนที่ยังดีของอลูที่เสีย → ตัดเป็นรหัสที่สั้นกว่า (รุ่น-ชิ้น-สีเดียวกัน) → ✅ เข้าสต็อกทันที
//        ตัดไม่ได้จริง → 🗑️ ทิ้ง (ต้องบอกเหตุผล) · ⭐ = รหัสที่ใกล้หมด · เรียงเศษน้อยสุดก่อน · เผื่อตัดชิ้นละ 1 ซม.
//        ♻️ 26/12/2569 เจ้าของสั่ง: ส่วนดีหลายท่อน (39 + 120) = แนะนำไซส์แยกทีละท่อน · ท่อนยาวเลือกตัดเป็น 1 / 2 / 3 ท่อน (ถึง 6) ได้
//        ไซส์ประตู↔หน้าต่างที่ตัดจากเส้นโรงงานเดียวกันขึ้นด้วย ติดป้าย 🪟/🚪 (damage-salvage-same-line-20261215.sql)
//   🔁 ชิ้นทดแทน = อลูเสียในใบงาน → ต้องทำชิ้นใหม่ให้ฝ่ายผลิต: 🧺 หยิบจากชั้น · 🟨 ตัดจากท่อนที่ยาวกว่า · 🧱 เส้นเต็ม · ♻️ เศษ
//        ใบนั้นกด ✅ ผลิตสำเร็จไม่ได้จนกว่าการ์ดนี้ปิด · ใบถูกย้อนกลับ = ระบบปิดการ์ดเอง
// ฐาน: rpc_damage_cut_list · rpc_damage_cut_done (damage-report-cards-20261214.sql) — ยังไม่รัน = ไม่โชว์อะไร
// รูปเส้น: damage-report.js (DamageBar.svg) — โหลดก่อนไฟล์นี้
// 🔄 15/12/2569: openReplace(id) = เปิดการ์ด 🔁 เป็นหน้าต่างทันที หลังกด "เปลี่ยนชิ้นเสียให้ฝ่ายผลิต" (เลือกว่าชิ้นใหม่เอามาจากไหน)
// 🪟 16/12/2569: การ์ด ♻️ กระจกเสีย — ส่วนที่ยังดี กว้าง × ยาว → ระบบเลือกขนาดที่จะเก็บให้ (glass-salvage-engine.js)
//        ✅ ตัดเสร็จ = เข้าสต็อกทันที (เปลี่ยนขนาด/จำนวนตามที่ตัดได้จริงได้) · 📏 วัดใหม่ · 🗑️ ทิ้ง ต้องบอกเหตุผล
//        ฐาน: rpc_damage_glass_cards · rpc_damage_glass_done · rpc_damage_glass_edit (glass-damage-20261216.sql) — ยังไม่รัน = ไม่โชว์การ์ดกระจก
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

    // ── ♻️ ไซส์ทั้งหมดที่ตัดได้ + ชุดแนะนำ 1/2/3 ท่อน (26/12/2569) ──
    // ฐานส่งมาครั้งละ 12 ไซส์ยาวสุด → ไล่ถามต่อจนครบ (อ่านอย่างเดียว) · จำไว้ 10 นาที ไม่ให้ถามฐานซ้ำทุกนาที
    const PAGE = 12, SIZE_MS = 10 * 60000, EPS = 1e-6, MAX_PCS = 6, MAX_BINS = 8;
    const sizeCache = new Map();
    const need = len => Number(len) + allowCm;
    const goodsOf = j => (j.good_cm || []).map(Number).filter(v => v > 0);
    const pieceOf = c => String(c || '').split('-')[1] || '';
    const fitSizes = (j, g) => (j.sizes || []).filter(t => need(t.len) <= g + EPS);
    async function fetchSizes(c, j) {
        const all = (j.targets || []).slice(), seen = new Set(all.map(t => t.code));
        let page = all.slice();
        for (let k = 0; page.length >= PAGE && k < 12; k++) {
            const last = Number(page[page.length - 1].len);
            const { data, error } = await c.rpc('rpc_damage_salvage_preview', { p_item_id: j.item_id, p_max_good: Number((need(last) + 0.001).toFixed(3)) });
            if (error) throw error;
            page = data?.targets || [];
            const fresh = page.filter(t => !seen.has(t.code));
            if (!fresh.length) break;
            fresh.forEach(t => { seen.add(t.code); all.push(t); });
        }
        return all;
    }
    async function loadSizes(c, j) {
        const goods = goodsOf(j);
        if (j.sizes || j.kind !== 'salvage' || j.glass || !j.item_id || !goods.length) return;
        const key = j.item_id + '|' + Math.max(...goods);
        let hit = sizeCache.get(key);
        if (!hit || Date.now() - hit.at > SIZE_MS) {
            hit = { at: Date.now(), p: fetchSizes(c, j) };
            sizeCache.set(key, hit);
        }
        try {
            const now = new Map((j.targets || []).map(t => [t.code, t]));
            j.sizes = (await hit.p).map(t => now.get(t.code) || t);
        } catch (e) { sizeCache.delete(key); console.warn('damage cut sizes:', e); }   // โหลดไม่ได้ = ใช้แบบเดิม (12 ไซส์ยาวสุด)
    }
    // ไซส์เดียวกันมีหลายรหัส (กว้าง/สูง · ประตู/หน้าต่าง) → เลือกตัวที่ขาดกว่าให้ก่อน
    function codesFor(list, lens) {
        const add = {};
        return lens.map(l => {
            const t = list.filter(x => Number(x.len) === l).sort((a, b) => (b.low ? 1 : 0) - (a.low ? 1 : 0) || (Number(a.qty) + (add[a.code] || 0)) - (Number(b.qty) + (add[b.code] || 0)))[0];
            add[t.code] = (add[t.code] || 0) + 1;
            return t.code;
        });
    }
    // ชุดแนะนำ n ท่อนจากส่วนดียาว g: ไซส์หมด/ใกล้หมดก่อน แล้วเศษน้อยสุด (1 ท่อน = เศษน้อยสุดก่อน แบบเดิม)
    function combos(list, g, n, limit) {
        const lens = [...new Set(list.map(t => Number(t.len)))].sort((a, b) => b - a);
        if (!lens.length) return [];
        const min = need(lens[lens.length - 1]), out = [];
        const go = (i, left, pick) => {
            if (pick.length === n) { out.push({ lens: pick.slice(), left }); return; }
            for (let k = i; k < lens.length; k++) {
                const w = need(lens[k]);
                if (w > left + EPS || left - w + EPS < (n - pick.length - 1) * min) continue;
                pick.push(lens[k]); go(k, left - w, pick); pick.pop();
            }
        };
        go(0, g, []);
        const by = new Map(list.map(t => [t.code, t]));
        out.forEach(c => { c.codes = codesFor(list, c.lens); c.want = c.codes.reduce((a, x) => a + (Number(by.get(x).qty) <= 0 ? 2 : by.get(x).low ? 1 : 0), 0); });
        const tight = c => c.left <= 10 ? 0 : 1;   // เศษเกิน 10 ซม. ไปท้ายแถว
        out.sort((a, b) => n === 1 ? a.left - b.left : tight(a) - tight(b) || (tight(a) ? 0 : b.want - a.want) || a.left - b.left);
        return out.slice(0, limit);
    }
    const maxPcs = (list, g) => list.length ? Math.min(MAX_PCS, Math.floor((g + EPS) / Math.min(...list.map(t => need(t.len))))) : 0;
    // เริ่มต้น n ท่อน: ≤ 3 ใช้ชุดแนะนำตัวแรก · มากกว่านั้นแบ่งยาวใกล้เคียงกัน
    function startCodes(list, g, n) {
        if (n <= 3) return combos(list, g, n, 1)[0]?.codes || [];
        let left = g;
        const lens = [];
        for (let k = n; k > 0; k--) {
            const l = Math.max(...list.map(t => Number(t.len)).filter(x => need(x) <= left / k + EPS));
            lens.push(l); left -= need(l);
        }
        return codesFor(list, lens);
    }
    // เปลี่ยนไซส์ท่อนที่ k แล้วที่เหลือไม่พอ → หาไซส์ใหม่ให้ท่อนอื่น
    function refit(list, g, codes, k) {
        const by = new Map(list.map(t => [t.code, t])), use = codes.reduce((a, c) => a + need(by.get(c).len), 0);
        if (use <= g + EPS) return codes;
        const left = g - need(by.get(codes[k]).len), rest = startCodes(list.filter(t => need(t.len) <= left + EPS), left, codes.length - 1);
        return codes.map((c, i) => i === k ? c : rest.shift());
    }
    const lowMark = t => t.low ? '⭐' : '';
    const comboTxt = (c, by, j) => c.codes.map(x => { const t = by.get(x), k = kinTxt(x, j.item_code); return lowMark(t) + (k ? k.split(' ')[0] + ' ' : '') + cm(t.len); }).join(' + ') + (c.codes.length > 1 ? ' ซม.' : '');
    // การ์ด: ท่อนดีแต่ละท่อน → แถว 1 ท่อน / 2 ท่อน / 3 ท่อน
    function segHtml(j) {
        const goods = goodsOf(j), uniq = goods.filter((g, i) => goods.indexOf(g) === i);
        return uniq.map(g => {
            const list = fitSizes(j, g), by = new Map(list.map(t => [t.code, t])), n = goods.filter(x => x === g).length, mx = Math.min(3, maxPcs(list, g));
            const mixed = new Set(list.map(x => pieceOf(x.code)).concat(pieceOf(j.item_code))).size > 1;   // กว้าง/สูงปนกัน → บอกชื่อชิ้น
            let h = `<div class="dcb-seg"><div class="dcb-segh">✂️ ท่อนดี <b>${cm(g)} ซม.</b>${n > 1 ? ' (' + n + ' ท่อน)' : ''}${list.length ? '' : ' — สั้นเกินไป ไม่มีไซส์ให้ตัด'}</div>`;
            if (list.length) h += `<div class="dcb-nrow"><b class="dcb-nlab">1 ท่อน</b><div class="dcb-chips">${list.slice(0, 4).map(x => `<span class="dcb-tg${x.low ? ' low' : ''}">${x.low ? '⭐ ' : ''}${cm(x.len)} ซม.${kin(x.code, j.item_code)}${mixed ? ' <small class="dcb-pc">' + esc(pieceOf(x.code)) + '</small>' : ''} <small>มี ${Number(x.qty) || 0}</small></span>`).join('')}</div></div>`;
            for (let k = 2; k <= mx; k++) h += `<div class="dcb-nrow"><b class="dcb-nlab">${k} ท่อน</b><div class="dcb-chips">${combos(list, g, k, 3).map(c => `<span class="dcb-tg${c.want ? ' low' : ''}">${esc(comboTxt(c, by, j))} <small>เศษ ${cm(Math.max(0, c.left))}</small></span>`).join('')}</div></div>`;
            return h + '</div>';
        }).join('');
    }

    function head(j) {
        const h = hoursAgo(j.created_at);
        return `<div class="dcb-top"><span class="dcb-tag">${j.kind === 'salvage' ? '♻️ ตัดชิ้นเสียลงไซส์ → เข้าสต็อก' : '🔁 ทำชิ้นทดแทน ให้ฝ่ายผลิต'}</span>`
            + `<span class="dcb-age">${h >= LATE_H ? '🟥 ' : ''}${ageText(h)}</span></div>`
            + (j.order_id ? `<div class="dcb-ord">📦 ${esc(j.order_number || '-')}${j.production_number ? ' · 🧾 ' + esc(j.production_number) : ''}${j.order_live === false ? ' · <b class="dcb-dead">ใบถูกย้อนกลับ/ยกเลิกแล้ว</b>' : ''}</div>` : '<div class="dcb-ord">📦 ของในสต็อก (ไม่ผูกออเดอร์)</div>')
            + `<div class="dcb-item"><b>${esc(j.item_name || j.item_code)}</b> <span class="dcb-code">${esc(j.item_code || '')}</span></div>`
            + `<div class="dcb-meta">เสีย <b>${j.qty} ชิ้น</b> · บริเวณ ${esc(spotTxt(j))} · ${esc(j.cause_label || '')}${j.location ? ' · 📍 <span class="dcb-loc">' + esc(j.location) + '</span>' : ''}</div>`
            + '<div class="dcb-rep">' + (j.reported_by ? `<div class="dcb-who">แจ้งโดย ${esc(j.reported_by)}</div>` : '')
            + (window.DamageReport?.redo && j.damage_id ? `<button type="button" class="dcb-btn dcb-redo" data-dcb="redo" data-id="${j.id}">✏️ กรอกใหม่</button>` : '') + '</div>'
            + `<div class="dcb-pic">${bar(j)}</div>`;
    }

    function salvageCard(j) {
        const t = (j.targets || []);
        const good = (j.good_cm || []).filter(v => Number(v) > 0);
        return `<article class="dcb-card salv${hoursAgo(j.created_at) >= LATE_H ? ' late' : ''}">${head(j)}`
            + `<div class="dcb-take">ส่วนที่ยังดี ${good.length ? good.map(v => '<b>' + cm(v) + ' ซม.</b>').join(' + ') : '-'}${j.qty > 1 ? ' (ต่อชิ้น)' : ''} → ตัดเป็น:</div>`
            + (j.sizes && t.length ? segHtml(j) + '<div class="dcb-note">นี่คือไซส์แนะนำ — กด ✅ แล้วเลือกได้ว่าแต่ละท่อนตัดกี่ท่อน ไซส์ไหน (มีทุกไซส์) · ⭐ = ใกล้หมด/หมด · 🪟/🚪 = ของอีกแบบ เส้นโรงงานเดียวกัน ใช้แทนกันได้ · เผื่อตัดชิ้นละ ' + allowCm + ' ซม.</div>'
                : t.length ? `<div class="dcb-chips">${t.slice(0, 8).map(x => `<span class="dcb-tg${x.low ? ' low' : ''}">${x.low ? '⭐ ' : ''}${cm(x.len)} ซม.${kin(x.code, j.item_code)} <small>มี ${Number(x.qty) || 0}</small></span>`).join('')}</div>`
                    + '<div class="dcb-note">เรียงเศษน้อยสุดก่อน · ⭐ = ใกล้หมด' + (t.slice(0, 8).some(x => kinTxt(x.code, j.item_code)) ? ' · 🪟/🚪 = ของอีกแบบ เส้นโรงงานเดียวกัน ใช้แทนกันได้' : '') + ' · เผื่อตัดชิ้นละ ' + allowCm + ' ซม.</div>'
                    : '<div class="dcb-note">ไม่มีไซส์ที่สั้นพอให้ตัดลงแล้ว — กด 🗑️ ทิ้ง</div>')
            + (canDo() ? `<div class="dcb-act"><button type="button" class="dcb-btn ok" data-dcb="cut" data-id="${j.id}"${t.length ? '' : ' disabled'}>✅ ตัดเสร็จ → เข้าสต็อก</button>`
                + `<button type="button" class="dcb-btn ghost" data-dcb="scrap" data-id="${j.id}">🗑️ ทิ้ง (ตัดไม่ได้)</button></div>` : '<div class="dcb-note">ต้องมีสิทธิ์จ่ายวัสดุถึงจะกดปิดการ์ดได้</div>')
            + '</article>';
    }

    // ── 🪟 การ์ดกระจก ──
    const DG = () => window.DamageGlass || null;
    const dim = n => String(Math.round(Number(n) * 100) / 100);
    const partsTxt = p => (p || []).map(x => '<b>' + dim(x.w) + '×' + dim(x.h) + ' ซม.</b>').join(' + ') || '-';
    const codeDim = c => { const p = window.GlassRecut?.parse(c); return p ? dim(p.a) + '×' + dim(p.b) : String(c || '').split('-').pop(); };
    const KICON = { scratch: '〰️', haze: '🌫️', broken: '💥' };
    const gpic = (j, layouts) => DG() ? DG().pic({ a: j.a, b: j.b }, j.parts || [], layouts || [], j.glass_kind) : '';
    const gtrim = (j, parts, layouts) => { const t = DG()?.trimText ? DG().trimText({ a: j.a, b: j.b }, parts || [], layouts || []) : ''; return t ? `<div class="dcb-trim">${t}</div>` : ''; };
    function glassCard(j) {
        const h = hoursAgo(j.created_at), o = j.outputs || [];
        return `<article class="dcb-card salv glass${h >= LATE_H ? ' late' : ''}"><div class="dcb-top"><span class="dcb-tag">🪟 กระจกเสีย → ตัดส่วนดีเข้าสต็อก</span>`
            + `<span class="dcb-age">${h >= LATE_H ? '🟥 ' : ''}${ageText(h)}</span></div>`
            + (j.order_id ? `<div class="dcb-ord">📦 ${esc(j.order_number || '-')}${j.production_number ? ' · 🧾 ' + esc(j.production_number) : ''}</div>` : '<div class="dcb-ord">📦 ของในสต็อก (ไม่ผูกออเดอร์)</div>')
            + `<div class="dcb-item"><b>${esc(j.item_name || j.item_code)}</b> <span class="dcb-code">${esc(j.item_code || '')}</span></div>`
            + `<div class="dcb-meta">เสีย <b>${j.qty} แผ่น</b> · <b class="dcb-gk">${KICON[j.glass_kind] || ''} ${esc(j.glass_label || '')}</b> · ${esc(j.cause_label || '')}${j.location ? ' · 📍 <span class="dcb-loc">' + esc(j.location) + '</span>' : ''}</div>`
            + (j.reported_by ? `<div class="dcb-who">แจ้งโดย ${esc(j.reported_by)}</div>` : '')
            + `<div class="dcb-pic dcb-gpic">${gpic(j, j.layouts)}</div>` + gtrim(j, j.parts, j.layouts)
            + `<div class="dcb-take">ส่วนที่ยังดี ${partsTxt(j.parts)}${j.qty > 1 ? ' (ต่อแผ่น)' : ''}${o.length ? ' → ระบบเลือกเก็บเป็น:' : ''}</div>`
            + (o.length ? `<div class="dcb-chips">${o.map(x => `<span class="dcb-tg big">${codeDim(x.code)} × ${x.qty} <small>มี ${Number(x.stock) || 0}${x.loc ? ' · 📍 ' + esc(x.loc) : ''}</small></span>`).join('')}</div>`
                        : '<div class="dcb-note">ระบบจัดแบบตัดให้ไม่ได้ — กด ✅ แล้วเลือกขนาดเอง</div>')
            + (canDo() ? `<div class="dcb-act"><button type="button" class="dcb-btn ok" data-dcb="gcut" data-id="${j.id}">✅ ตัดเสร็จ → เข้าสต็อก</button>`
                + `<button type="button" class="dcb-btn" data-dcb="gedit" data-id="${j.id}">📏 วัดใหม่</button>`
                + `<button type="button" class="dcb-btn ghost" data-dcb="gscrap" data-id="${j.id}">🗑️ ทิ้ง (ตัดไม่ได้)</button></div>` : '<div class="dcb-note">ต้องมีสิทธิ์จ่ายวัสดุถึงจะกดปิดการ์ดได้</div>')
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
        const gls = jobs.filter(j => j.glass).length, salv = jobs.filter(j => j.kind === 'salvage' && !j.glass).length, repl = jobs.length - salv - gls;
        box.innerHTML = `<div class="dcb-head">⚠️ การ์ดวัสดุเสียหาย <span class="dcb-n">${jobs.length}</span>`
            + (repl ? ` <span class="dcb-n r">🔁 ชิ้นทดแทน ${repl}</span>` : '') + (salv ? ` <span class="dcb-n s">♻️ ตัดลงไซส์ ${salv}</span>` : '') + (gls ? ` <span class="dcb-n g">🪟 กระจก ${gls}</span>` : '')
            + '<div class="dcb-legend">🔁 = ฝ่ายผลิตรอชิ้นใหม่ (ทำก่อน) · ♻️ = ส่วนที่ยังดีของชิ้นเสีย ตัดเป็นไซส์สั้นแล้วเข้าสต็อกทันที · ลายแดงในรูป = บริเวณที่เสีย</div></div>'
            + '<div class="dcb-grid">' + jobs.map(j => j.glass ? glassCard(j) : j.kind === 'salvage' ? salvageCard(j) : replaceCard(j)).join('') + '</div>';
    }

    async function load() {
        const c = db();
        if (!c) return;
        if (busy) { again = true; return; }
        busy = true;
        try {
            const [cut, gl] = await Promise.all([c.rpc('rpc_damage_cut_list'), c.rpc('rpc_damage_glass_cards')]);
            if (cut.error) throw cut.error;
            if (gl.error && !/rpc_damage_glass_cards|schema cache|สิทธิ์/i.test(String(gl.error.message || ''))) console.warn('glass cards:', gl.error);
            jobs = [].concat(Array.isArray(cut.data) ? cut.data : [], Array.isArray(gl.data) ? gl.data : []).filter(j => mineSku(j.product_code))
                .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'replace' ? -1 : 1) || new Date(a.created_at) - new Date(b.created_at));
        } catch (e) {
            jobs = [];   // ยังไม่รัน SQL / ไม่มีสิทธิ์ = ไม่โชว์
            if (!/rpc_damage_cut_list|function|schema cache|สิทธิ์/i.test(String(e?.message || ''))) console.warn('damage cut board:', e);
        } finally {
            busy = false;
            render();
            const mine = jobs, wait = mine.filter(j => j.kind === 'salvage' && !j.glass && !j.sizes && j.item_id);
            if (wait.length) Promise.all(wait.map(j => loadSizes(c, j))).then(() => { if (jobs === mine) render(); });   // ไซส์ครบแล้ววาดใหม่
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
        let rows = '', pk = null;
        const bins0 = mode === 'cut' && j.sizes ? Array.from({ length: j.qty }, (_, q) => (j.good_cm || []).map((g, x, a) => ({ g: Number(g) || 0, q, bin: q * a.length + x + 1, n: fitSizes(j, Number(g) || 0).length ? null : 0, codes: [] })).filter(b => b.g > 0)).flat() : [];
        if (mode === 'cut' && j.sizes && bins0.length && bins0.length <= MAX_BINS) {
            pk = bins0;
            body += `<div class="dcb-mi">เลือกตามที่ตัดได้จริง: ท่อนดีแต่ละท่อน ตัดเป็นกี่ท่อน ไซส์ไหน</div>`;
            rows = '<div class="dcb-rows dcb-pk" id="dcbPk"></div><div class="dcb-sum" id="dcbSum"></div>';
        } else if (mode === 'cut') {
            const good = (j.good_cm || []).map(Number);
            body += `<div class="dcb-mi">ส่วนที่ยังดี ${good.filter(v => v > 0).map(v => cm(v) + ' ซม.').join(' + ') || '-'}${j.qty > 1 ? ' × ' + j.qty + ' ชิ้น' : ''} · ใส่จำนวนที่ตัดได้จริง</div>`;
            rows = '<div class="dcb-rows">' + (j.sizes || j.targets || []).map(t => `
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
        // ── ตัวเลือกทีละท่อนดี: กี่ท่อน → ไซส์ไหน ──
        const byAll = new Map((j.sizes || []).map(t => [t.code, t]));
        const optTxt = t => `${t.low ? '⭐ ' : ''}${cm(t.len)} ซม. · ${kinTxt(t.code, j.item_code) ? kinTxt(t.code, j.item_code) + ' ' : ''}${pieceOf(t.code)} · มี ${Number(t.qty) || 0}`;
        const leftOf = b => b.g - b.codes.reduce((a, c) => a + need(byAll.get(c).len), 0);
        const paintPk = keep => {
            const box = document.getElementById('dcbPk');
            if (!box || !pk) return;
            box.innerHTML = pk.map((b, i) => {
                const list = fitSizes(j, b.g), mx = maxPcs(list, b.g), min = list.length ? Math.min(...list.map(t => need(t.len))) : 0;
                let h = `<div class="dcb-bin${b.n == null ? ' todo' : ''}"><div class="dcb-segh">✂️ ${j.qty > 1 ? 'ชิ้นที่ ' + (b.q + 1) + ' · ' : ''}ท่อนดี <b>${cm(b.g)} ซม.</b></div>`;
                if (!list.length) return h + '<div class="dcb-note">สั้นเกินไป ไม่มีไซส์ให้ตัด</div></div>';
                h += '<div class="dcb-ns" role="group" aria-label="ตัดเป็นกี่ท่อน">' + Array.from({ length: mx + 1 }, (_, n) => `<button type="button" class="dcb-nb${b.n === n ? ' on' : ''}" aria-pressed="${b.n === n}" data-pk="n:${i}:${n}">${n ? n + ' ท่อน' : 'ไม่ตัด'}</button>`).join('') + '</div>';
                if (b.n === null) h += '<div class="dcb-note">👆 เลือกว่าตัดเป็นกี่ท่อน</div>';
                if (b.n === 0) h += '<div class="dcb-note">ท่อนนี้ทิ้ง ไม่เข้าสต็อก</div>';
                if (b.n > 1 && b.n <= 3) h += '<div class="dcb-chips dcb-sg"><small>แนะนำ:</small>' + combos(list, b.g, b.n, 4).map(c => `<button type="button" class="dcb-tg${c.want ? ' low' : ''}${c.codes.join() === b.codes.join() ? ' on' : ''}" data-pk="s:${i}:${esc(c.codes.join('|'))}">${esc(comboTxt(c, byAll, j))} <small>เศษ ${cm(Math.max(0, c.left))}</small></button>`).join('') + '</div>';
                if (b.n > 0) {
                    h += b.codes.map((code, k) => `<label class="dcb-ps"><span>ท่อนที่ ${k + 1}</span><select data-pk="c:${i}:${k}">${list.filter(t => need(t.len) + (b.n - 1) * min <= b.g + EPS).map(t => `<option value="${esc(t.code)}"${t.code === code ? ' selected' : ''}>${esc(optTxt(t))}</option>`).join('')}</select></label>`).join('');
                    h += `<div class="dcb-note">เศษเหลือ ${cm(Math.max(0, leftOf(b)))} ซม.</div>`;
                }
                return h + '</div>';
            }).join('');
            if (keep) [...box.querySelectorAll('[data-pk]')].find(x => x.dataset.pk === keep)?.focus();
        };
        // ส่งเลขท่อน (bin) ไปด้วย ฐานเช็คทีละท่อน (damage-cut-pieces-20261226.sql) — bin = ลำดับส่วนดีที่แจ้ง เสียหลายชิ้นนับต่อ
        const pkState = () => {
            const codes = pk.flatMap(b => b.codes), todo = pk.find(b => b.n == null);
            if (todo) return { err: `ท่อนดี ${cm(todo.g)} ซม.${j.qty > 1 ? ' (ชิ้นที่ ' + (todo.q + 1) + ')' : ''} ยังไม่ได้เลือก — ตัดเป็นกี่ท่อน หรือกด "ไม่ตัด"` };
            if (!codes.length) return { err: 'ไม่ได้ตัดเลยสักท่อน — กดยกเลิก แล้วใช้ปุ่ม 🗑️ ทิ้ง แทน' };
            const count = list => { const m = new Map(); list.forEach(c => m.set(c, (m.get(c) || 0) + 1)); return [...m].map(([code, qty]) => ({ code, qty })); };
            return { items: pk.flatMap(b => count(b.codes).map(x => ({ ...x, bin: b.bin }))), sum: count(codes), n: codes.length };
        };
        const paintSum = () => {
            const el = document.getElementById('dcbSum'), r = pkState();
            if (!el) return;
            el.className = 'dcb-sum ' + (r.items ? 'ok' : '');
            el.textContent = r.items ? `✓ เข้าสต็อก ${r.n} ชิ้น: ${r.sum.map(x => cm(byAll.get(x.code).len) + ' ' + pieceOf(x.code) + ' × ' + x.qty).join(' · ')}` : r.err;
        };
        const onPk = (kind, i, v) => {
            const b = pk[i], list = fitSizes(j, b.g);
            if (kind === 'n') { b.n = Number(v); b.codes = b.n ? startCodes(list, b.g, b.n) : []; }
            if (kind === 's') b.codes = v.split('|');
            document.getElementById('dcbErr').hidden = true;
        };
        if (pk) {
            paintPk();
            paintSum();
            const box = document.getElementById('dcbPk');
            box.addEventListener('click', e => {
                const b = e.target.closest('button[data-pk]');
                if (!b) return;
                const [kind, i, ...v] = b.dataset.pk.split(':');
                onPk(kind, Number(i), v.join(':'));
                paintPk(b.dataset.pk); paintSum();
            });
            box.addEventListener('change', e => {
                const s = e.target.closest('select[data-pk]');
                if (!s) return;
                const [, i, k] = s.dataset.pk.split(':').map(Number), b = pk[i];
                b.codes[k] = s.value;
                b.codes = refit(fitSizes(j, b.g), b.g, b.codes, k);
                document.getElementById('dcbErr').hidden = true;
                paintPk(s.dataset.pk); paintSum();
            });
            wrap.pkState = pkState;
        }
        // ใส่ชิ้นลงท่อนดีจริงทีละท่อน (ตรงกับฐาน: ชิ้นหนึ่งต้องอยู่ในท่อนเดียว · ชิ้นยาวก่อน ลงท่อนแรกที่พอ)
        const sum = () => {
            const el = document.getElementById('dcbSum');
            if (!el || pk) return;
            const bins = [];
            (j.good_cm || []).forEach(g => { for (let k = 0; k < j.qty; k++) if (Number(g) > 0) bins.push(Number(g)); });
            bins.sort((a, b) => b - a);
            const pcs = [];
            wrap.querySelectorAll('.dcb-q').forEach(i => { const q = parseInt(i.value, 10) || 0; for (let k = 0; k < q; k++) pcs.push(Number(i.dataset.len) + allowCm); });
            pcs.sort((a, b) => b - a);
            let fit = true;
            for (const p of pcs) { const i = bins.findIndex(b => b >= p - EPS); if (i < 0) { fit = false; break; } bins[i] -= p; }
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
        setTimeout(() => (wrap.querySelector('#dcbPk button') || wrap.querySelector('.dcb-q') || document.getElementById(lastName() ? 'dcbNote' : 'dcbName'))?.focus(), 50);
    }

    async function save(j, mode, needNote, btn) {
        const err = m => { const el = document.getElementById('dcbErr'); el.hidden = !m; el.textContent = m ? '⚠️ ' + m : ''; };
        const name = document.getElementById('dcbName').value.trim();
        const note = document.getElementById('dcbNote').value.trim();
        if (name.length < 2) { err('ใส่ชื่อ'); document.getElementById('dcbName').focus(); return; }
        if (needNote && note.length < 3) { err('บอกเหตุผลสั้น ๆ'); document.getElementById('dcbNote').focus(); return; }
        let items = null;
        const pick = document.getElementById('dcbModal').pkState?.();
        if (pick) {
            if (pick.err) { err(pick.err); return; }
            items = pick.items;
        } else if (mode === 'cut' || mode === 'bigger') {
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
            sizeCache.clear();   // ยอดเปลี่ยนแล้ว ถามฐานใหม่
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

    // ── 🪟 หน้าต่างปิดการ์ดกระจก / วัดใหม่ ──
    function glassModal(j, title, inner, saveText, wide) {
        closeModal();
        const wrap = document.createElement('div');
        wrap.id = 'dcbModal';
        wrap.className = 'dcb-modal';
        wrap.innerHTML = `<div class="dcb-box${wide ? ' dcb-wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="dcbTitle"><h3 id="dcbTitle">${title}</h3>`
            + `<div class="dcb-mi"><b>${esc(j.item_name || j.item_code)}</b> <span class="dcb-code">${esc(j.item_code)}</span> · เสีย ${j.qty} แผ่น${j.order_id ? ' · 📦 ' + esc(j.order_number || '-') : ''}</div>${inner}`
            + '<div class="dcb-err" id="dcbErr" hidden></div>'
            + `<div class="dcb-mact"><button type="button" class="dcb-btn ghost" data-dcm="close">ยกเลิก</button><button type="button" class="dcb-btn ok big" data-dcm="save">${saveText}</button></div></div>`;
        document.body.appendChild(wrap);
        wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-dcm="close"]')) closeModal(); });
        wrap.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
        return wrap;
    }
    const nameBox = label => `<label class="dcb-l">${label} <b>*</b><input type="text" id="dcbName" maxlength="60" autocomplete="off" value="${esc(lastName())}"></label>`;
    const noteBox = (label, req, ph) => `<label class="dcb-l">${label} ${req ? '<b>*</b>' : '<small>(ไม่บังคับ)</small>'}<input type="text" id="dcbNote" maxlength="300" autocomplete="off"${ph ? ` placeholder="${ph}"` : ''}></label>`;
    const mErr = m => { const el = document.getElementById('dcbErr'); if (el) { el.hidden = !m; el.textContent = m ? '⚠️ ' + m : ''; } };
    function readName() {
        const el = document.getElementById('dcbName'), v = el.value.trim();
        if (v.length < 2) { mErr('ใส่ชื่อ'); el.focus(); return null; }
        return v;
    }
    async function glassSend(btn, call, done) {
        btn.disabled = true;
        const old = btn.textContent;
        btn.textContent = '⏳ กำลังบันทึก...';
        try {
            const { data, error } = await call();
            if (error) throw error;
            try { localStorage.setItem(NAME_KEY, document.getElementById('dcbName').value.trim()); } catch (e) { /* ไม่เป็นไร */ }
            closeModal();
            done(data || {});
            load();
        } catch (e) {
            mErr(e.message || String(e));
            btn.disabled = false;
            btn.textContent = old;
            if (/ปิดไปแล้ว|ไม่พบการ์ด/.test(String(e.message))) load();
        }
    }
    const closed = (j, data) => {
        toast('✅ ' + (data.text || 'ปิดการ์ดแล้ว'), 'success');
        window.dispatchEvent(new CustomEvent('damage-card-closed', { detail: { job: j.id, state: data.state } }));
    };

    function openGlassScrap(j) {
        const w = glassModal(j, '🗑️ ทิ้งกระจกเสีย (ตัดใช้ไม่ได้)', nameBox('ชื่อคนตรวจ') + noteBox('ทำไมตัดใช้ไม่ได้', true, 'เช่น ร้าวลามถึงส่วนดี'), 'ยืนยันทิ้ง');
        w.querySelector('[data-dcm="save"]').addEventListener('click', e => {
            const name = readName();
            if (!name) return;
            const note = document.getElementById('dcbNote').value.trim();
            if (note.length < 3) { mErr('บอกเหตุผลสั้น ๆ'); document.getElementById('dcbNote').focus(); return; }
            glassSend(e.target, () => db().rpc('rpc_damage_glass_done', { p_job: j.id, p_mode: 'scrap', p_items: null, p_name: name, p_note: note }), d => closed(j, d));
        });
        setTimeout(() => document.getElementById(lastName() ? 'dcbNote' : 'dcbName')?.focus(), 50);
    }

    async function openGlassCut(j) {
        const w = glassModal(j, '✅ ตัดเสร็จ → เข้าสต็อก', '<div id="dcbG"><div class="dcb-note">⏳ กำลังดูขนาดที่ตัดได้...</div></div>' + nameBox('ชื่อคนตัด') + noteBox('หมายเหตุ', false), 'บันทึก เข้าสต็อก', true);
        const box = w.querySelector('#dcbG'), go = w.querySelector('[data-dcm="save"]');
        go.disabled = true;
        let info = null;
        try { if (j.item_id && DG()) info = await DG().info(j.item_id); } catch (e) { console.warn('glass sizes:', e); }
        if (!document.body.contains(w)) return;
        const parts = (j.parts || []).map(p => ({ w: Number(p.w), h: Number(p.h) }));
        const fit = info && info.glass ? DG().fitting(info, parts) : [];
        const byCode = new Map(fit.map(s => [s.code, s]));
        const sig = o => o.map(x => x.code + 'x' + x.qty).sort().join('|');
        const opts = [];
        const push = (outputs, layouts) => { if (outputs.length && !opts.some(o => sig(o.outputs) === sig(outputs))) opts.push({ outputs, layouts }); };
        push((j.outputs || []).map(x => ({ code: x.code, qty: Number(x.qty), stock: x.stock, loc: x.loc })), j.layouts);
        if (info && info.glass) DG().plans(info, parts, 3).forEach(p => push(p.outputs.map(o => ({ code: o.code, qty: o.n * j.qty, stock: o.qty, loc: o.loc })), p.layouts));
        const goodArea = parts.reduce((t, p) => t + p.w * p.h, 0) * j.qty;
        const L = window.GlassSalvage?.LEVEL || {};
        const row = (code, qty) => {
            const s = byCode.get(code), o = (opts.find(x => x.outputs.some(y => y.code === code))?.outputs || []).find(y => y.code === code) || {};
            const stock = s ? s.qty : o.stock, loc = s ? s.loc : o.loc;
            return `<label class="dcb-row${s && s.level === 'need' ? ' low' : ''}"><span><b>${codeDim(code)} ซม.</b> ${s ? (L[s.level] || '') : ''} <small>${esc(code)} · มี ${Number(stock) || 0}${loc ? ' · 📍 ' + esc(loc) : ''}</small></span>`
                + `<input type="number" min="0" max="999" step="1" inputmode="numeric" value="${qty}" data-code="${esc(code)}" class="dcb-q" aria-label="จำนวน ${codeDim(code)}"></label>`;
        };
        let cur = 0;
        function paint() {
            const o = opts[cur] || { outputs: [], layouts: [] }, used = new Set(o.outputs.map(x => x.code)), rest = fit.filter(s => !used.has(s.code));
            box.innerHTML = `<div class="dcb-mi">ส่วนที่ยังดี ${partsTxt(parts)}${j.qty > 1 ? ' × ' + j.qty + ' แผ่น' : ''}</div>`
                + (opts.length > 1 ? '<div class="dcb-opts" role="group" aria-label="แบบการตัด">' + opts.map((x, i) => `<button type="button" class="dcb-btn dcb-opt${i === cur ? ' on' : ''}" aria-pressed="${i === cur}" data-opt="${i}">${i === 0 ? '⭐ ที่ระบบเลือก' : 'แบบที่ ' + (i + 1)}<small>${x.outputs.map(y => codeDim(y.code) + ' × ' + y.qty).join(' + ')}</small></button>`).join('') + '</div>' : '')
                + `<div class="dcb-pic dcb-gpic">${gpic(j, o.layouts)}</div>` + gtrim(j, parts, o.layouts)
                + '<div class="dcb-mi">ใส่จำนวนที่<b>ตัดได้จริง</b> (ตัดแล้วแตก = ใส่น้อยลงได้)</div>'
                + '<div class="dcb-rows">' + o.outputs.map(x => row(x.code, x.qty)).join('') + '</div>'
                + (rest.length ? `<details class="dcb-more"${opts.length ? '' : ' open'}><summary>ตัดเป็นขนาดอื่น (${rest.length} ขนาดที่ตัดจากส่วนดีนี้ได้)</summary><div class="dcb-rows">${rest.map(s => row(s.code, 0)).join('')}</div></details>` : '')
                + '<div class="dcb-sum" id="dcbSum"></div>';
            sum();
        }
        function sum() {
            let n = 0, area = 0;
            box.querySelectorAll('.dcb-q').forEach(i => { const q = parseInt(i.value, 10) || 0, p = window.GlassRecut?.parse(i.dataset.code); n += q; if (p) area += p.a * p.b * q; });
            const el = document.getElementById('dcbSum'), over = area > goodArea * 1.005;
            el.className = 'dcb-sum ' + (!n ? '' : over ? 'bad' : 'ok');
            el.textContent = !n ? 'ใส่จำนวนอย่างน้อย 1 แผ่น' : over ? '✗ เกินเนื้อกระจกส่วนที่ยังดี — ตรวจจำนวนอีกที' : `✓ เข้าสต็อก ${n} แผ่น · ใช้ส่วนดีได้ ${Math.round(area / goodArea * 100)}%`;
            go.disabled = !n || over;
        }
        box.addEventListener('input', e => { if (e.target.matches('.dcb-q')) { mErr(''); sum(); } });
        box.addEventListener('click', e => { const b = e.target.closest('[data-opt]'); if (b) { cur = Number(b.dataset.opt); paint(); } });
        if (!opts.length && !fit.length) box.innerHTML = '<div class="dcb-sum bad">ไม่มีขนาดในสต็อกที่ตัดจากส่วนดีนี้ได้แล้ว — กด 🗑️ ทิ้ง หรือ 📏 วัดใหม่</div>';
        else paint();
        go.addEventListener('click', e => {
            const name = readName();
            if (!name) return;
            const items = [];
            box.querySelectorAll('.dcb-q').forEach(i => { const q = parseInt(i.value, 10) || 0; if (q > 0) items.push({ code: i.dataset.code, qty: q }); });
            if (!items.length) { mErr('ใส่จำนวนอย่างน้อย 1 แผ่น'); return; }
            const note = document.getElementById('dcbNote').value.trim();
            glassSend(e.target, () => db().rpc('rpc_damage_glass_done', { p_job: j.id, p_mode: 'cut', p_items: items, p_name: name, p_note: note || null }), d => closed(j, d));
        });
    }

    async function openGlassEdit(j) {
        const w = glassModal(j, '📏 วัดส่วนที่ยังดีใหม่', `<div class="dcb-mi">แผ่นเดิม ${dim(j.a)}×${dim(j.b)} ซม. · แจ้งไว้ ${partsTxt(j.parts)}</div><div id="dcbGR"></div><div class="dcb-pic dcb-gpic" id="dcbGP"></div><div class="dr-salv" id="dcbGS"></div>` + nameBox('ชื่อคนวัด'), 'บันทึกขนาดใหม่', true);
        const raw = (j.parts || []).map(p => ({ w: dim(p.w), h: dim(p.h) })), go = w.querySelector('[data-dcm="save"]'), rows = w.querySelector('#dcbGR');
        go.disabled = true;
        let info = null, parsed = null, plan = null, timer = null;
        try { if (j.item_id && DG()) info = await DG().info(j.item_id); } catch (e) { mErr(e.message || String(e)); }
        if (!document.body.contains(w)) return;
        if (!info || !info.glass) { mErr('ไม่พบกระจกขนาดนี้ในสต็อกแล้ว — วัดใหม่ไม่ได้'); return; }
        const calc = () => {
            parsed = DG().parse(raw, info);
            plan = parsed.err ? null : (DG().plans(info, parsed.parts, 1)[0] || null);
            w.querySelector('#dcbGP').innerHTML = DG().pic(info, parsed.err ? [] : parsed.parts, plan?.layouts, j.glass_kind);
            const r = DG().result(info, parsed, plan, j.qty), el = w.querySelector('#dcbGS');
            el.className = 'dr-salv dr-salv-' + r.kind;
            el.innerHTML = r.html;
            go.disabled = Boolean(parsed.err || parsed.empty);
        };
        const paint = () => { rows.innerHTML = DG().rows(raw); calc(); };
        rows.addEventListener('input', e => { const i = e.target.closest('[data-gp]'); if (!i) return; raw[Number(i.dataset.k)][i.dataset.gp] = i.value; mErr(''); go.disabled = true; clearTimeout(timer); timer = setTimeout(calc, 300); });
        rows.addEventListener('click', e => { const b = e.target.closest('[data-gpact]'); if (!b) return; if (b.dataset.gpact === 'add') raw.push({ w: '', h: '' }); else raw.splice(Number(b.dataset.k), 1); paint(); });
        paint();
        go.addEventListener('click', e => {
            const name = readName();
            if (!name || !parsed || parsed.err || parsed.empty) return;
            glassSend(e.target, () => db().rpc('rpc_damage_glass_edit', { p_job: j.id, p_parts: parsed.parts, p_plan: DG().payload(plan), p_name: name }),
                () => toast('✅ แก้ขนาดส่วนดีแล้ว — ระบบเลือกขนาดที่เก็บให้ใหม่', 'success'));
        });
    }

    document.addEventListener('click', e => {
        const b = e.target.closest?.('[data-dcb]');
        if (!b) return;
        const inPick = b.closest('#dcbPick');
        if (!inPick && !b.closest('#damageCutBoard')) return;
        const j = inPick ? pickJob : jobs.find(x => String(x.id) === String(b.dataset.id));
        if (inPick) closePick();
        if (!j) return;
        if (b.dataset.dcb === 'redo') {   // ✏️ กรอกผิด → เปิดหน้าต่างแจ้งของเสียพร้อมข้อมูลเดิม (26/12/2569)
            b.disabled = true;
            return window.DamageReport.redo({ job: j.id, damage_id: j.damage_id, onStale: load }).finally(() => { b.disabled = false; });
        }
        if (b.dataset.dcb === 'gcut') return openGlassCut(j);
        if (b.dataset.dcb === 'gedit') return openGlassEdit(j);
        if (b.dataset.dcb === 'gscrap') return openGlassScrap(j);
        if (b.dataset.dcb === 'cut' && !j.sizes && db()) {   // กดเร็วกว่าไซส์โหลดครบ → รอก่อน
            b.disabled = true;
            return loadSizes(db(), j).finally(() => { b.disabled = false; openModal(j, 'cut'); });
        }
        openModal(j, b.dataset.dcb);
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
.dcb-pc { font-weight: 600; color: #334155; }
.dcb-seg + .dcb-seg { border-top: 1px dashed #94a3b8; padding-top: 6px; }
.dcb-segh { font-weight: 700; margin: 2px 0 4px; color: #14532d; }
.dcb-nrow { display: grid; grid-template-columns: 54px 1fr; gap: 6px; align-items: start; margin-bottom: 6px; }
.dcb-nlab { font-size: .85rem; padding-top: 4px; color: #334155; }
.dcb-rows.dcb-pk { max-height: 52vh; }
.dcb-bin { border: 1px solid #cbd5e1; border-left: 5px solid #16a34a; border-radius: 10px; padding: 8px 10px; }
.dcb-bin.todo { border-left-color: #f59e0b; background: #fffbeb; }
.dcb-ns { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 6px; }
.dcb-nb { border: 1px solid #94a3b8; background: #fff; color: #0f172a; font: inherit; font-weight: 700; padding: 8px 12px; border-radius: 10px; cursor: pointer; }
.dcb-nb.on { background: #16a34a; border-color: #16a34a; color: #fff; }
.dcb-sg { align-items: center; margin-bottom: 6px; } button.dcb-tg { font: inherit; font-weight: 700; cursor: pointer; padding: 5px 9px; } button.dcb-tg.on { box-shadow: 0 0 0 2px #16a34a; }
.dcb-ps { display: grid; grid-template-columns: 62px 1fr; gap: 6px; align-items: center; margin-bottom: 5px; font-weight: 600; font-size: .9rem; }
.dcb-ps select { width: 100%; min-width: 0; font: inherit; padding: 8px; border: 1px solid #94a3b8; border-radius: 8px; background: #fff; color: #0f172a; }
.dcb-note { font-size: .82rem; color: #64748b; }
.dcb-trim { padding: 6px 10px; border-radius: 8px; background: #fef3c7; color: #78350f; font-size: .9rem; font-weight: 600; }
.dcb-act { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
.dcb-btn { border: 1px solid #94a3b8; background: #f8fafc; color: #0f172a; font: inherit; font-weight: 700; font-size: .92rem; padding: 8px 12px; border-radius: 10px; cursor: pointer; }
.dcb-btn.ok { background: #16a34a; border-color: #16a34a; color: #fff; }
.dcb-btn.ghost { background: transparent; }
.dcb-rep { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.dcb-btn.dcb-redo { font-size: .85rem; padding: 6px 12px; border-color: #2563eb; color: #1d4ed8; background: #eff6ff; }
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
/* 🪟 กระจก (16/12/2569) */
.dcb-n.g { background: #0e7490; }
.dcb-card.glass { border-color: #0891b2; } .dcb-card.glass .dcb-tag { color: #0e7490; }
.dcb-gk { color: #b91c1c; }
.dcb-pic.dcb-gpic { text-align: center; }
.dcb-pic.dcb-gpic svg { width: auto; max-width: 100%; display: inline-block; }
.dcb-tg.big { font-size: 1.12rem; padding: 4px 11px; } .dcb-tg.big small { font-weight: 500; font-size: .8rem; }
.dcb-wide { width: min(100%, 620px); }
.dcb-opts { display: grid; gap: 6px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr)); margin: 6px 0 8px; }
.dcb-opt { text-align: left; } .dcb-opt small { display: block; font-weight: 500; font-size: .82rem; color: #475569; }
.dcb-opt.on { border: 2px solid #16a34a; background: #dcfce7; }
.dcb-more { margin: 4px 0 8px; } .dcb-more summary { cursor: pointer; font-weight: 600; padding: 6px 0; }
#dcbModal .dr-btn, #dcbModal .dr-in { border: 1px solid #94a3b8; background: #fff; color: #0f172a; }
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
