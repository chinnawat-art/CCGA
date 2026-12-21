// ---------- 📗 นำเข้าไฟล์ PEAK (หน้า 📥 ลงบิลซื้อ) — เจ้าของสั่ง 21/12/2569 ----------
// ไฟล์จาก PEAK: รายจ่าย → บันทึกซื้อสินค้า → พิมพ์รายงาน → ประเภท "แสดงรายละเอียด" (ติ๊ก ข้อมูลราคาและภาษี)
// ขั้น 1 จับคู่ชื่อในบิล ↔ วัสดุ (ระบบจำ 🧠 / เดา 🤔) — ทุกคนที่มีสิทธิ์ 📥 · กด 💾 จำไว้ใช้ครั้งหน้า
// ขั้น 2 ราคาล่าสุดของแต่ละวัสดุ เทียบทุนตอนนี้ → ติ๊ก → ยืนยันครั้งเดียว = ลงบิลในหน้า 🧮 + ตั้งทุน (CEO เท่านั้น · ใช้ rpc_cost_bill_save ตัวเดิม)
// กติกา: บิลเก่ากว่าทุนที่ตั้งไว้ = ไม่ติ๊กให้เอง · ราคาต่างจากทุนเกิน 30% = ไม่ติ๊กให้เอง (ให้ CEO ดูก่อน)
// ต้องรัน bill-peak-20261221.sql ก่อน (rpc_bill_map_save + rpc_cost_bill_find)

const PKX = (() => {
    // ผังบัญชีที่อาจเป็นวัสดุ: 114102 สินค้า/วัตถุดิบ · 510101 ต้นทุนผลิตสินค้า (น้องใช้ตั้งแต่ ก.ย. 69) · 510103 · 510110 วัสดุแพ็ก · ว่าง
    // ผังอื่น (เงินเดือน น้ำมัน ค่าขนส่ง ดอกเบี้ย ฯลฯ) = ค่าใช้จ่าย ไม่เอามาจับคู่
    const MATA = new Set(['114102', '510101', '510103', '510110', '']);
    const nkx = s => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[\s().,/_"'-]+/g, '').slice(0, 200);   // = nk ของหน้า = _bi_nkey
    const SHOPX = new RegExp('ห้างหุ้นส่วน|บริษัท|บจก|หจก|จำกัด|มหาชน|ร้าน'.normalize('NFKC'), 'g');
    const skx = s => nkx(s).replace(SHOPX, '');                                                                      // = sk ของหน้า = _bi_skey
    const n = v => { if (typeof v === 'number') return isFinite(v) ? v : 0; const s = String(v ?? '').replace(/[,\s฿]/g, ''); if (/%$/.test(s)) return 0; const x = parseFloat(s); return isFinite(x) ? x : 0; };
    const r2 = x => Math.round(x * 100) / 100, r3 = x => Math.round(x * 1000) / 1000;
    const hk = s => String(s ?? '').replace(/\s+/g, '');

    function date(v) {   // 06/08/2026 (ค.ศ.) · 06/08/2569 · ช่องวันที่ของ Excel → ปปปป-ดด-วว · อ่านไม่ออก = null
        let y, m, d, a;
        if (typeof v === 'number' && v > 20000 && v < 80000) { const t = new Date(Math.round((v - 25569) * 864e5)); y = t.getUTCFullYear(); m = t.getUTCMonth() + 1; d = t.getUTCDate(); }
        else if (v instanceof Date && !isNaN(v)) { y = v.getFullYear(); m = v.getMonth() + 1; d = v.getDate(); }
        else {
            const s = String(v ?? '').trim();
            if ((a = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s))) { d = +a[1]; m = +a[2]; y = +a[3]; }
            else if ((a = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s))) { y = +a[1]; m = +a[2]; d = +a[3]; }
            else return null;
        }
        if (y > 2400) y -= 543;
        const r = y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'), t = new Date(r + 'T00:00:00Z');
        return !isNaN(t) && t.toISOString().slice(0, 10) === r ? r : null;
    }

    // ชื่อในบิล → ชื่อที่ใช้จับคู่ (ตัดของที่เปลี่ยนทุกบิล): "ต้นทุนผลิตสินค้า"/"สินค้าสำเร็จรูป" ข้างหน้า · "/1.82" ท้ายชื่อ (น้ำหนักต่อเส้น/แผ่นต่อลัง)
    // · "น้ำหนัก 30.20KGS" · ชื่อที่พิมพ์ซ้ำ 2 รอบ
    function clean(raw) {
        let s = String(raw ?? '').replace(/\s+/g, ' ').trim(), p;
        do { p = s; s = s.replace(/^(ต้นทุนผลิตสินค้า|สินค้าสำเร็จรูป)\s*/, ''); } while (s !== p);
        s = s.replace(/\(([^()]*มัด[^()]*)\)\s*(\d+\.\d+(?!\s*ม))?/g, ' ')
             .replace(/\d+\s*มัด\s*[*x×"]?\s*\d+\s*เส้น(\s*\+\s*\d+)?(\s*=\s*\d+\s*เส้น)?(\s*\d+\.\d+(?!\s*ม))?/g, ' ');
        s = s.replace(/\s*น้ำหนัก\s*[\d.,]+\s*(kgs?|กก\.?|กิโลกรัม|กิโล)?/ig, ' ').replace(/\s*\/\s*[\d.]+\s*$/, '').replace(/\s+/g, ' ').trim();
        const w = s.split(' ');
        for (let k = Math.floor(w.length / 2); k >= 1; k--) {
            const a = w.slice(0, k).join(' ');
            if (a.replace(/\s/g, '').length >= 4 && a === w.slice(k, 2 * k).join(' ')) { s = w.slice(0, k).concat(w.slice(2 * k)).join(' '); break; }
        }
        return (s || String(raw ?? '').trim()).slice(0, 300);
    }

    const HD = { no: 'เลขที่เอกสาร', date: 'วันที่ออก', ref: 'อ้างอิง', st: 'สถานะ', sup: 'ผู้ขาย/ผู้ให้บริการ', acct: 'ผังบัญชี', pname: 'ชื่อสินค้า/บริการ',
                 desc: 'คำอธิบาย', qty: 'จำนวน', price: 'ราคา', pre: 'มูลค่าก่อนภาษี', b0: 'ไม่มี VAT', b1: 'VAT 0%', b7: 'VAT 7%', vat: 'ยอด VAT', tot: 'ทั้งหมด' };
    // ตารางในไฟล์ (แถว × ช่อง) → บิลทีละใบ · ยอดท้ายบิล (ฐานภาษี / VAT / รวม) อยู่แถวแรกของแต่ละใบ
    function read(rows) {
        const hi = (rows || []).slice(0, 40).findIndex(r => Array.isArray(r) && r.some(c => hk(c) === 'เลขที่เอกสาร') && r.some(c => hk(c) === 'คำอธิบาย') && r.some(c => hk(c) === 'มูลค่าก่อนภาษี'));
        if (hi < 0) throw new Error('ไม่ใช่ไฟล์รายงานบันทึกซื้อจาก PEAK แบบ "แสดงรายละเอียด" (ไม่พบช่อง เลขที่เอกสาร / คำอธิบาย / มูลค่าก่อนภาษี) — ตอนส่งออกเลือกประเภทรายงาน "แสดงรายละเอียด" และติ๊ก "ข้อมูลราคาและภาษี"');
        const H = rows[hi], col = {};
        Object.entries(HD).forEach(([k, t]) => { const ix = H.map((c, i) => hk(c) === hk(t) ? i : -1).filter(i => i >= 0); if (ix.length) col[k] = k === 'vat' ? ix[ix.length - 1] : ix[0]; });   // "ยอด VAT" มี 2 ช่อง: ต่อรายการ / ทั้งใบ (เอาช่องหลัง)
        const miss = ['no', 'date', 'sup', 'qty', 'pre'].filter(k => !(k in col)).map(k => HD[k]);
        if (!('desc' in col) && !('pname' in col)) miss.push(HD.desc);
        if (miss.length) throw new Error('ไฟล์ PEAK ขาดช่อง: ' + miss.join(' · '));
        const meta = k => { for (const r of rows.slice(0, hi)) for (const c of r || []) { const s = String(c ?? ''); if (s.includes(k)) return s.split(':').slice(1).join(':').trim(); } return ''; };
        const docs = [], by = {}, skip = { draft: 0, cancel: 0, bad: 0 };
        for (const r of rows.slice(hi + 1)) {
            if (!Array.isArray(r)) continue;
            const g = k => k in col ? r[col[k]] : '', t = k => String(g(k) ?? '').trim();
            const no = t('no'); if (!no) continue;
            let D = by[no];
            if (!D) {
                const st = t('st');
                D = by[no] = { no, date: date(g('date')), ref: t('ref'), st, sup: t('sup').replace(/\s+/g, ' '), base: r2(n(g('b0')) + n(g('b1')) + n(g('b7'))), vat: r2(n(g('vat'))), tot: r2(n(g('tot'))), lines: [],
                               skip: /ร่าง/.test(st) ? 'draft' : /ยกเลิก|โมฆะ|ลบ/.test(st) ? 'cancel' : '' };
                docs.push(D);
            }
            const raw = (t('desc') || t('pname')).replace(/\s+/g, ' ');
            D.lines.push({ i: D.lines.length, acct: t('acct'), raw, name: clean(raw), qty: n(g('qty')), price: n(g('price')), pre: r2(n(g('pre'))) });
        }
        docs.forEach(D => {
            D.gpos = r2(D.lines.reduce((s, L) => s + (L.pre > 0 ? L.pre : 0), 0));
            if (!D.skip && (!D.date || !D.sup)) D.skip = 'bad';
            if (D.skip) skip[D.skip]++;
        });
        const ok = docs.filter(D => !D.skip);
        // เลขที่บิลที่ใช้ลงในหน้า 🧮: เลขอ้างอิง (เลขบิลของร้าน) — ไม่มี / สั้นไป / ซ้ำกันในไฟล์ = ใช้เลขเอกสาร PEAK แทน
        const seen = {};
        ok.forEach(D => { const k = skx(D.sup) + '|' + nkx(D.ref); seen[k] = (seen[k] || 0) + 1; });
        ok.forEach(D => { const k = skx(D.sup) + '|' + nkx(D.ref); D.bno = (nkx(D.ref).length >= 3 && D.ref.length <= 40 && seen[k] === 1 ? D.ref : D.no).slice(0, 40); D.sup80 = D.sup.slice(0, 80); });
        const ds = ok.map(D => D.date).sort();
        return { company: meta('ชื่อผู้ประกอบการ'), period: meta('ช่วงวันที่'), title: meta('ชื่อรายงาน'), docs: ok, skip, from: ds[0] || '', to: ds[ds.length - 1] || '' };
    }

    // ---------- ตัวเดาคู่ชื่อ ----------
    // เทียบแบบไม่สนวรรณยุกต์ (เตี ย / เตี้ย · ล็อค / ล็อก) · ต้องสีตรง · ชื่อในบิลมีคำบอกรุ่น (สวิง บานเปิด กระทุ้ง ประตู มุ้ง ...) ที่วัสดุไม่มี = ไม่ใช่
    // เจอหลายตัวเท่ากัน = ไม่เดา (ให้คนเลือก) · กระจกเดาเฉพาะ 5 มม. ที่มีขนาดแผ่น (ทุนกระจกในระบบคิดจาก 5 มม.)
    // คำสะกดผิดที่เจอในบิล PEAK จริง (เจ้าของสั่ง 21/12/2569 "สอนระบบอ่านคำสะกดผิด") → คำที่ถูก
    //   ใช้กับข้อความที่ตัดช่องว่าง/วรรณยุกต์แล้ว · ใช้ทั้งตอนเดาวัสดุ และตอนหาชื่อที่เคยจำไว้แบบสะกดต่าง (🧠 ชื่อคล้าย)
    //   T() = แปลงให้อยู่รูปเดียวกับ nkx (ตัว ำ ถูกแยกเป็น ํ + า) — ไม่แปลง คำว่า "ดำ" ในตารางจะไม่ตรงกับชื่อในบิล
    const T = s => String(s).normalize('NFKC'), R = s => new RegExp(T(s), 'g'), DAM = T('ดำ');
    const FIX = [
        [R('ฅ'), ''],                                           // ไฟเบอรฅ์ → ไฟเบอร์
        [R('ดำา+'), DAM],                                       // ดำา (สระเกิน)
        [R('(?:คำ|คา|ดา)ดาน'), T('ดำดาน')],                     // คำด้าน ค่าด้าน ด่าด้าน → ดำด้าน
        [R('ชา(?:คำ|คา|ลา|ดา)(?![ก-ฮ])'), T('ชาดำ')],           // กระจกสีชาค่า / ชาล่า / ชาด่า → ชาดำ
        [R('(สี|พน|อบ)(?:คำ|คา|ดา)(?![ก-ฮ])'), '$1' + DAM],     // สีพ่นด่า อบคำ → ดำ
        [R('(\\d)(?:คำ|คา|ดา)(?![ก-ฮ])'), '$1' + DAM],          // ยาง #02 ค่า SPP → ดำ
        [R('สีบขาว|สีอยขาว'), T('สีอบขาว')],
        [R('เ[ลผ]า(?=ตาย|กุญแจ|เกียว|กลาง)'), T('เสา')],        // เลาตาย เผากุญแจ → เสา
        [R('กุง(?=บาน|ลวด|ไฟเบอร)'), T('มุง')],                 // กรอบกุ้งบานเลื่อน → มุ้ง
        [R('เงียบ'), T('เรียบ')],                                // กล่องเงียบ → เรียบ
        [R('ชุป|ซุบ|ซุป'), T('ชุบ')],
        [R('บนเลือน'), T('บานเลือน')],                          // ขวางบนในบนเลื่อน → บานเลื่อน
        [R('^(?:นาง|บาง)(?=\\d)'), T('ยาง')],                   // นาง#02 บาง#10 → ยาง
        [R('บางคนยัง'), T('ยางกันยุง')]
    ];
    const gf = s => FIX.reduce((t, [a, b]) => t.replace(a, b), nkx(s).replace(/[\u0E47-\u0E4C]/g, '').replace(/[:*#+&]/g, '')).replace(/ลอค/g, 'ลอก').replace(/มุงลวด/g, 'มุง');
    // ชื่อเรียกในบิล ≠ ชื่อในคลัง (เจ้าของสั่ง 21/12/2569 "สอนชื่อยาง #02 = ยางหุ้มกระจก 02")
    //   สมใจโมลงยางเป็นม้วน (เจ้าของยืนยัน 21/12: 300 = 300 ม้วน · ซื้อทีละกระสอบ 30 ม้วน) → 1 หน่วยในบิล = 1 ม้วน
    const ALIAS = [
        [R('ยาง02(?!\\d)'), T('ยางหุมกระจก02')],                          // ยาง #02 ดำ SPP → ยางหุ้มกระจก 02
        [R('ยาง10(?!\\d)(?=.*(?:spp|กันยุง))'), T('ยางกันยุง10')],        // ยาง #10 SPP (ยางกันยุง) → ยางกันยุง 10
        [R('ฟิลมย[ืึ]ด(?:แรปใส)?'), T('แรปใส')],                        // ฟิล์มยืด… = แรปใส (เจ้าของยืนยัน 21/12 · ชื่อในคลังเปลี่ยนเป็น "ฟิล์มยืดแรปใส")
        [R('^(?:คิง|ลิง)(?=เทป)'), '']                                   // ยี่ห้อ "คิง เทประวังแตก" → เทประวังแตก
    ];
    const g = s => ALIAS.reduce((t, [a, b]) => t.replace(a, b), gf(s));
    const CW = ['เทาซาฮาร่า', 'เทาซาร่า', 'ซาฮาร่า', 'อบขาว', 'อบดำ', 'สีขาว', 'สีดำ', 'ขาวนม', 'ดำด้าน', 'พ่นขาว', 'พ่นดำ', 'ขาว', 'ดำ', 'เทา'].map(g);
    const COLW = [['ขาว', ['ขาว']], ['ดำ', ['ดำ']], ['เทา', ['เทา', 'ซาฮาร่า', 'ซาร่า']]].map(([c, w]) => [c, w.map(g)]);
    const FAM = ['สวิง', 'บานเปิด', 'กระทุ้ง', 'ประตู', 'มุ้ง', 'ยูโร', 'ช่องแสง', 'series', 'ยูเนี่ยน', 'ฟิกซ์'].map(g);
    const PRE = ['มือจับ', 'เส้น', 'อลูมิเนียม', 'อลู', 'ชุด'].map(g);
    const OTHB = /fuji|gsm|premier|alutop|อลูทอป|ฟูจิ/i, BRAND = /winprof|สมาร์ทพลัส/i;
    function color(s) {   // สีจากชื่อ = คำบอกสีที่เจอก่อน ("อบขาว หลังดำ" = ขาว)
        const t = g(s); let best = null, at = 1e9;
        COLW.forEach(([c, ws]) => ws.forEach(w => { const i = t.indexOf(w); if (i >= 0 && i < at) { at = i; best = c; } }));
        return best;
    }
    const nums = s => (String(s).match(/\d+(?:\.\d+)?/g) || []).map(Number);
    function barLen(s) {   // ยาวเส้นในชื่อ เช่น "5.90 ม." "6.10ม." (ไม่เอา "12.7 มม.")
        const a = /(?<![\d.])(\d{1,2}\.\d{1,2})\s*ม(?!\s*\.?\s*ม)/.exec(String(s ?? ''));
        const v = a ? +a[1] : 0;
        return v >= 1 && v <= 15 ? v : null;
    }
    // ขนาดแผ่นในชื่อ (นิ้ว) เช่น 72x96 · 84 × 120 · 72*96 → {gw, gh}
    function sizeOf(s) {
        const sz = /(?<!\d)(\d{2,3})\s*[x*×X]\s*(\d{2,3})(?!\d)/.exec(String(s ?? '')); if (!sz) return null;
        const w = +sz[1], h = +sz[2]; return w >= 10 && w <= 200 && h >= 10 && h <= 200 ? { gw: w, gh: h } : null;
    }
    function glassOf(s) {
        s = String(s ?? '');
        // หนา 5 มม. — รับ "5 มม." "5มม" "5.มม" (พิมพ์จุดเกิน) "5 มิล"
        const th = /(\d+(?:\.\d+)?)\s*\.?\s*(?:ม\s*\.?\s*ม|มิล)/.exec(s); if (!th || +th[1] !== 5) return null;
        const sz = sizeOf(s); if (!sz) return null;
        const w = sz.gw, h = sz.gh;
        const t = g(s), has = x => t.includes(g(x));
        if (['ลอน', 'ลาย', 'เทมเปอร์', 'ลามิเนต', 'สะท้อน', 'ฮีท', 'นิรภัย'].some(has)) return null;
        const col = has('ชาดำ') || has('ชาดา') ? 'ชาดำ' : has('ฝ้า') ? 'ฝ้า' : has('เขียว') ? 'เขียว' : has('ใส') ? 'ใส' : null;
        if (!col) return null;
        if (!has('กระจก') && !['ใส', 'เขียว', 'ชาดำ', 'ฝ้า'].some(c => t.startsWith(g(c)))) return null;
        return { k: 'glass', key: col, gmode: 'sheet', gw: w, gh: h };
    }
    function core(name, kind) {
        let s = String(name ?? '').replace(/\([^)]*\)/g, ' ');
        if (kind === 'stock') s = s.replace(/^เส้น\s+/, '').replace(/WINPROF|สมาร์ทพลัส/gi, ' ').replace(/\b[A-Z]{2,5}\s?[A-Z]?\d{3,4}\b/g, ' ').replace(/(?<!\d)\d{5}(?!\d)/g, ' ').replace(/สำหรับ\s*(ประตู|หน้าต่าง)/g, ' ');
        const forNum = s;
        s = s.replace(/\d+(?:\.\d+)?\s*(m|ม\.?)(?![ม\w])/gi, ' ');
        let t = g(s); CW.forEach(c => { t = t.split(c).join(''); });
        return { core: t, nums: nums(forNum) };
    }
    // alu = [{code, name, color, bar_m}] · items = [{id, name, unit}] → รายการให้เทียบ
    function cands(alu, items) {
        const C = [];
        (alu || []).forEach(a => { const c = core(a.name, 'alu'); C.push({ k: 'alu', key: a.code, full: g(a.name), color: a.color || color(a.name), bar_m: a.bar_m, core: c.core, nums: c.nums }); });
        (items || []).forEach(i => { const c = core(i.name, 'stock'); C.push({ k: 'stock', key: i.id, full: g(i.name), color: color(i.name), core: c.core, nums: c.nums, brand: BRAND.test(i.name), unit: i.unit || '' }); });
        return C;
    }
    function guess(name, C, sup) {   // sup = ชื่อร้าน (บิลร้านอลูทอป/ฟูจิ ไม่เดาเป็นเส้นยี่ห้อ WINPROF/สมาร์ทพลัส)
        const gl = glassOf(name); if (gl) return gl;
        const t = g(name), col = color(name), nm = nums(name), t0 = t.replace(/^[a-z]{1,2}\d{0,6}/, '');
        const lead = c => { const i = t0.indexOf(c.core); return i === 0 || (i > 0 && PRE.includes(t0.slice(0, i))); };
        let best = [], bl = 0;
        for (const c of C) {
            if (c.core.length < 3 || !t.includes(c.core) || !lead(c)) continue;
            if (c.color && c.color !== col) continue;
            if (c.brand && (OTHB.test(String(name)) || OTHB.test(String(sup ?? '')))) continue;
            if (FAM.some(f => t.includes(f) && !c.full.includes(f))) continue;
            if (c.core.length > bl) { bl = c.core.length; best = [c]; } else if (c.core.length === bl) best.push(c);
        }
        if (best.length > 1) {
            const sc = c => c.nums.filter(x => nm.some(y => Math.abs(x - y) < 1e-6)).length, top = Math.max(...best.map(sc));
            best = best.filter(c => sc(c) === top);
        }
        if (best.length !== 1) return null;
        const c = best[0], o = { k: c.k, key: c.key };
        if (c.k === 'stock') {
            o.unit = c.unit;
            // ร้านขายเป็นลัง เช่น "ฟิล์มยืด 17x50 (บรรจุ 6 ม้วน/ลัง)" ลังละ 821 บาท → 1 หน่วยในบิล = 6 ม้วน
            const pk = /บรรจุ\s*(\d{1,4})\s*ม้วน\s*\/\s*(?:ลัง|กล่อง)/.exec(String(name));
            if (pk && /ม้วน/.test(c.unit || '') && +pk[1] > 1) o.per = +pk[1];
        }
        if (c.k === 'alu') o.bar_m = barLen(name) || c.bar_m || 6.4;
        return o;
    }

    // ---------- จำนวน + ทุนต่อหน่วย ----------
    // จำนวนเส้นจริงของ 1 บรรทัด — ร้านอลูหลายร้านขายเป็น "กิโล" (จำนวนในบิล = น้ำหนัก) จำนวนเส้นอยู่ในชื่อ
    //   ชื่อบอก "(5 มัด * 6 เส้น = 30 เส้น)" / "(4 มัด * 8 เส้น + 7 = 39 เส้น)" = ใช้จำนวนเส้นในชื่อ (จำนวนในบิลเป็นกิโลหรือ 1 ล็อต)
    //     ถ้ามีน้ำหนักต่อเส้นตามหลัง เช่น ")2.20" แล้วจำนวนในบิล (กิโล) ไม่ใกล้ เส้น × น้ำหนัก (ต่างเกิน 15%) = ชื่อกับจำนวนขัดกัน ไม่ใช้
    //   ไม่บอก: จำนวนมีทศนิยม = กิโล · ราคาต่อหน่วยเกิน 3,000 = ราคาเหมาทั้งล็อต → ไม่รู้จำนวนเส้น ใช้คิดทุนไม่ได้
    //           strict (เส้นอลูในตารางตัด): ราคาต่อหน่วยต่ำกว่า 250 บาท และไม่มี "/0.89" (น้ำหนักต่อเส้น) ท้ายชื่อ = ราคาต่อกิโล (ร้านอลูทอป)
    function bars(raw, qty, pre, strict) {
        const s = String(raw ?? ''); let a, tot = 0;
        if ((a = /=\s*(\d+)\s*เส้น/.exec(s))) tot = +a[1];
        else if ((a = /(\d+)\s*มัด\s*[*x×X"]?\s*(\d+)\s*เส้น(?:\s*\+\s*(\d+))?/.exec(s))) tot = a[1] * a[2] + (+a[3] || 0);
        if (tot > 0) {
            const w = /เส้น\s*\)\s*(\d+\.\d+)(?!\s*ม)/.exec(s);
            if (w && qty > 0 && qty !== 1 && Math.abs(qty - tot) > 1e-9 && Math.abs(qty - tot * w[1]) > tot * w[1] * 0.15) return null;
            return { bars: tot, named: true };
        }
        if (!(qty > 0) || Math.abs(qty - Math.round(qty)) > 1e-9) return null;
        const up = n(pre) / qty, wt = /\/\s*\d*\.\d+\s*$/.test(s);
        if (pre != null && (up > 3000 || (strict && !wt && up < 250))) return null;
        return { bars: qty };
    }
    const barWhy = (L) => { const up = L.qty > 0 ? L.pre / L.qty : 0; return 'จำนวนในบิล ' + L.qty + (up > 3000 ? ' ราคาเหมาทั้งล็อต ไม่บอกจำนวนเส้น' : /มัด|=\s*\d+\s*เส้น/.test(L.raw) ? ' ไม่ตรงกับจำนวนเส้น×น้ำหนักในชื่อ' : ' ไม่ใช่จำนวนเส้น (ร้านน่าจะขายเป็นกิโล — ชื่อไม่บอกจำนวนเส้น)'); };
    // ทุนต่อหน่วยในระบบ ของ 1 บรรทัด: ก่อน VAT · หักส่วนลดท้ายบิลตามสัดส่วน · อลู = บาท/ม. (หักเผื่อเศษ) · กระจก = บาท/ตร.ฟุต · วัสดุ = บาท/หน่วยสต็อก
    function unit(L, D, m, waste) {
        if (!(L.pre > 0)) return { why: 'ราคา 0 (ของแถม)' };
        const fac = D.base > 0 && D.gpos > 0 ? D.base / D.gpos : 1, net = L.pre * fac;
        let q = 0, den = 0;
        if (m.k === 'alu') {
            const b = bars(L.raw, L.qty, L.pre, true); if (!b) return { why: barWhy(L) };
            const bm = n(m.bar_m); if (!(bm >= 1 && bm <= 15)) return { why: 'ไม่รู้ว่าเส้นยาวกี่เมตร' };
            q = r3(b.bars); den = q * bm * (1 - (n(waste) || 0) / 100);
        } else if (m.k === 'glass') {
            q = r3(m.gmode === 'sqft' ? L.qty : L.qty * n(m.gw) * n(m.gh) / 144); den = q;
            if (!(den > 0)) return { why: 'ไม่รู้ขนาดแผ่นกระจก' };
        } else {
            if (/เส้น/.test(m.unit || '') && !(n(m.per) > 0 && n(m.per) !== 1)) {   // วัสดุหน่วยเส้น (สต็อกเส้น) = นับเส้นแบบเดียวกับอลู
                const b = bars(L.raw, L.qty, L.pre); if (!b) return { why: barWhy(L) };
                q = r3(b.bars);
            } else q = r3(L.qty * (n(m.per) > 0 ? n(m.per) : 1));
            den = q;
        }
        if (!(den > 0)) return { why: 'จำนวนเป็น 0' };
        return { cost: net / den, qty: q, net, den };
    }
    // บิล 1 ใบ → ข้อมูลส่งเข้า rpc_cost_bill_save · mapOf(บรรทัด) = วัสดุที่จับคู่ · pick(วัสดุ) = เลขเอกสารที่เลือกใช้ตั้งทุน · waste(รหัสเส้น) = เผื่อเศษ %
    // ทุกบรรทัดที่ราคา > 0 ใส่ในบิล (ไม่ใช่วัสดุ = จดไว้เฉย ๆ) · บรรทัดติดลบ (ส่วนลด) รวมเป็นส่วนลดท้ายบิล
    function payload(D, mapOf, pick, waste) {
        const lines = [];
        D.lines.forEach(L => {
            if (!(L.pre > 0)) return;
            const m = mapOf(L); let o = null;
            if (m && m.k && m.k !== 'other') {
                const w = m.k === 'alu' ? n(waste(m.key)) : 0, u = unit(L, D, m, w);
                if (u.cost != null) {
                    o = { kind: m.k, qty: String(u.qty), amount: L.pre.toFixed(2), apply: pick(m.k + ':' + m.key) === D.no };
                    if (m.k === 'stock') o.item_id = m.key;
                    else if (m.k === 'glass') o.color = m.key;
                    else { o.profile_code = m.key; o.bar_m = String(r3(n(m.bar_m))); o.waste_pct = String(r2(w)); }
                }
            }
            if (!o) o = { kind: 'other', label: (L.name || L.raw || 'รายการ').slice(0, 200), unit: '', qty: String(L.qty > 0 ? Math.max(0.001, r3(L.qty)) : 1), amount: L.pre.toFixed(2) };
            lines.push(o);
        });
        if (!lines.length) return null;
        const gross = lines.reduce((s, o) => s + Math.round(+o.amount * 100), 0) / 100;
        const disc = D.base > 0 ? Math.max(0, r2(gross - D.base)) : 0;
        return { supplier: D.sup80, bill_no: D.bno, bill_date: D.date, vat_mode: D.vat > 0 ? 'excl' : 'none', discount: Math.min(disc, gross).toFixed(2),
                 note: ('นำเข้าจาก PEAK ' + D.no + (D.ref ? ' · อ้างอิง ' + D.ref : '')).slice(0, 300), photos: [], dry: false, lines };
    }
    return { MATA, nkx, skx, n, r2, r3, date, clean, read, g, color, barLen, sizeOf, glassOf, cands, guess, bars, unit, payload };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = PKX;


// ================= หน้าจอ (ใช้ตัวแปร/ฟังก์ชันของหน้า bill_inbox.html) =================
let PK = null;
const PK_KIND = { alu: '📏', glass: '🪟', stock: '🔧', other: '📝' };
const PK_SRC = { mem: ['🧠 ระบบจำไว้', ''], mem2: ['🧠 ร้านอื่นเคยจับคู่แบบนี้ — เช็คอีกที', 'amber'], memx: ['🧠 ชื่อคล้ายที่เคยจำ (สะกดต่างนิดหน่อย) — เช็คอีกที', 'amber'], guess: ['🤔 ระบบเดา — เช็คอีกที', 'amber'], ok: ['✓ ตรวจแล้ว', 'green'], hand: ['✋ เลือกเอง', 'green'] };
const PK_TABS = [['chk', '🤔 ต้องตรวจ'], ['none', '❓ ยังไม่จับคู่'], ['mat', '🔗 เป็นวัสดุ'], ['oth', '📝 ไม่ใช่วัสดุ'], ['all', 'ทั้งหมด']];
const pkNeed = m => !!m && (m.src === 'guess' || m.src === 'mem2' || m.src === 'memx');   // ระบบเดา / ร้านอื่น / ชื่อคล้าย = ต้องให้คนเช็ค
const pkTab = (G, t) => t === 'all' || (t === 'chk' ? pkNeed(G.m) : t === 'none' ? !G.m : t === 'mat' ? G.m && G.m.k !== 'other' : G.m && G.m.k === 'other');
const pkUnitOf = m => m.k === 'alu' ? 'ม.' : m.k === 'glass' ? 'ตร.ฟุต' : ((idxOf('stock', m.key) || {}).unit || 'หน่วย');
const pkThD = d => d ? thDate(d) : '-';
async function pkCall(fn, args) {   // คำสั่งใหม่ของไฟล์นี้: ยังไม่รัน SQL = บอกชื่อไฟล์ให้ถูก
    try { return await call(fn, args); }
    catch (e) {
        const m = (e && (e.message || '')) || '';
        if ((e && e.code === 'PGRST202') || /Could not find the function/i.test(m)) throw new Error('ยังไม่ได้เปิดใช้ปุ่ม PEAK — ต้องรันไฟล์ฐานข้อมูล bill-peak-20261221.sql ก่อน');
        throw e;
    }
}

function pkPick() {
    if (busy) return;
    if (PK && PK.dirty && !confirm('ไฟล์ PEAK ที่เปิดอยู่ มีคู่ชื่อที่เลือกไว้ยังไม่ได้กด 💾 จำ\nเปิดไฟล์ใหม่แทนเลยไหม?')) return;
    $('pkIn').value = ''; $('pkIn').click();
}
async function pkFile(file) {
    if (!file || busy) return;
    let res = null, okNew = false; busy = true; hold('⏳ กำลังอ่านไฟล์ PEAK...');
    try {
        if (file.size > 15728640) throw new Error('ไฟล์ใหญ่เกิน 15 MB — ส่งออกจาก PEAK ทีละช่วง (เช่น ทีละ 6 เดือน)');
        const buf = await file.arrayBuffer(); await within(xlsLib(), 45000, 'โหลดตัวอ่าน Excel ไม่สำเร็จ เช็คเน็ตแล้วลองใหม่');
        let wb; try { wb = XLSX.read(buf, { type: 'array' }); } catch (e) { throw new Error('เปิดไฟล์นี้ไม่ได้ ใช้ไฟล์ Excel (.xlsx) ที่ดาวน์โหลดจาก PEAK'); }
        let err = null;
        for (const sn of wb.SheetNames) { try { res = PKX.read(XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' })); break; } catch (e) { err = err || e; } }
        if (!res) throw err || new Error('ไฟล์ว่าง');
        if (!res.docs.length) throw new Error('ไม่มีบิลในไฟล์นี้ (หรือมีแต่ฉบับร่าง)');
        pkBuild(res, file.name || 'ไฟล์ PEAK'); okNew = true;
    } catch (e) { unhold(); alert('❌ ' + errText(e)); }
    finally { busy = false; unhold(); }
    if (okNew) { openModal(''); pkRender(); render(); }
}
function pkBuild(res, name) {
    const C = PKX.cands(B.alu || [], B.items || []), G = [], gi = {};
    res.docs.forEach(D => D.lines.forEach(L => {
        if (!PKX.MATA.has(L.acct) || !(L.pre > 0)) return;   // บรรทัดส่วนลด / ของแถมราคา 0 ไม่ต้องจับคู่
        const nn = PKX.nkx(L.name); if (!nn) return;
        const key = PKX.skx(D.sup) + '|' + nn;
        let x = gi[key];
        if (!x) { x = gi[key] = { key, s: PKX.skx(D.sup), nn, sup: D.sup, name: L.name, raws: new Set(), n: 0, amt: 0, last: null, m: null }; G.push(x); }
        x.raws.add(L.raw); x.n++; x.amt += Math.max(0, L.pre); L.gk = key;
        if (!x.last || D.date > x.last.D.date || (D.date === x.last.D.date && D.no > x.last.D.no)) x.last = { D, L };
    }));
    const MX = pkLoose();
    G.forEach(x => { x.m = pkMem(x, MX) || pkGuess(x, C); });
    G.sort((a, b) => b.amt - a.amt);
    PK = { name, res, groups: G, gi, tab: G.some(x => pkTab(x, 'chk')) ? 'chk' : 'none', q: '', more: 60, edit: -1, ep: '', lp: [], step: 'map', dirty: false };
}
// ชื่อที่เคยจำ เทียบแบบไม่สนวรรณยุกต์ + แก้คำสะกดผิด (PKX.g) · ชื่อเดียวกันแต่จำไว้คนละวัสดุ = ไม่ใช้ (false)
function pkLoose() {
    const s = {}, n = {}, put = (o, k, m) => { const v = o[k]; if (v === undefined) o[k] = m; else if (v && (v.kind !== m.kind || String(v.key) !== String(m.key))) o[k] = false; };
    ((B && B.maps) || []).forEach(m => { const l = PKX.g(m.n); if (l.length < 4) return; put(s, m.s + '|' + l, m); put(n, l, m); });
    return { s, n };
}
function pkMem(x, MX) {   // ระบบจำ: ร้านนี้ก่อน · ไม่เจอค่อยดูร้านอื่น (ต้องเช็ค) · ไม่เจอเลย ค่อยดูชื่อคล้ายที่สะกดต่าง (ต้องเช็ค)
    let m = MAP[x.s + '|' + x.nn] || MAPN[x.nn], src = m ? (m.s === x.s ? 'mem' : 'mem2') : '';
    if (!m && MX) { const l = PKX.g(x.nn); if (l.length >= 4) { m = MX.s[x.s + '|' + l] || MX.n[l] || null; src = 'memx'; } }
    if (!m) return null;
    if (m.kind === 'other') return { k: 'other', src };
    const i = idxOf(m.kind, m.key); if (!i) return null;   // วัสดุถูกลบไปแล้ว
    const o = { k: m.kind, key: i.key, label: i.name, src };
    if (m.kind === 'alu') o.bar_m = m.bar_m != null ? +m.bar_m : (PKX.barLen(x.name) || +aluBar(i));
    if (m.kind === 'glass') { const gl = PKX.sizeOf(x.name); o.gmode = m.gmode || 'sheet'; o.gw = m.gw != null ? +m.gw : gl ? gl.gw : 96; o.gh = m.gh != null ? +m.gh : gl ? gl.gh : 72; }
    if (m.kind === 'stock') { o.per = m.per != null ? +m.per : 1; o.unit = i.unit; }
    return o;
}
function pkGuess(x, C) {
    const r = PKX.guess(x.name, C, x.sup); if (!r) return null;
    const i = idxOf(r.k, r.key); if (!i) return null;
    return Object.assign({ per: 1 }, r, { key: i.key, label: i.name, unit: i.unit, src: 'guess' });
}

// ---------- ขั้น 1: จับคู่ชื่อ ----------
function pkCard() {
    if (!PK) return '';
    const G = PK.groups, nm = G.filter(x => x.m && x.m.k !== 'other').length;
    return '<div class="card" style="border-color:var(--bi-accent)"><div class="row"><b class="grow">📗 ' + esc(PK.name) + '</b>'
        + '<span class="badge">' + PK.res.docs.length + ' บิล · ' + G.length + ' ชื่อ · เป็นวัสดุ ' + nm + '</span>'
        + '<button class="btn sm pri" onclick="pkOpen()">เปิดต่อ</button><button class="btn sm" onclick="pkDrop()">ปิดไฟล์นี้</button></div></div>';
}
function pkOpen() { if (!PK) return; openModal(''); pkRender(); }
function pkDrop() { if (PK && PK.dirty && !confirm('มีคู่ชื่อที่เลือกไว้ยังไม่ได้กด 💾 จำ — ปิดไฟล์ทิ้งเลยไหม?')) return; PK = null; closeModal(); render(); }
function pkClose() { closeModal(); render(); }
function pkRender() {
    if (!PK) return;
    const m = $('modal'), st = m.scrollTop;
    $('sheet').innerHTML = PK.step === 'price' ? pkPriceHtml() : PK.step === 'done' ? pkDoneHtml() : pkMapHtml();
    m.scrollTop = st;
}
function pkList() {
    const q = String(PK.q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    return PK.groups.map((x, i) => [x, i]).filter(([x]) => pkTab(x, PK.tab) && (!q.length || q.every(w => (x.name + ' ' + x.sup + ' ' + (x.m && x.m.label || '')).toLowerCase().includes(w))));
}
function pkMapHtml() {
    const R = PK.res, G = PK.groups, cnt = t => G.filter(x => pkTab(x, t)).length, list = pkList(), ceo = !!(B.me && B.me.ceo);
    const sk = R.skip.draft + R.skip.cancel + R.skip.bad;
    let h = '<div class="mh"><h2>📗 นำเข้าไฟล์ PEAK · ขั้น 1 จับคู่ชื่อ</h2><button class="x" title="ปิด" onclick="pkClose()">✕</button></div>';
    h += '<div class="card small"><b>' + esc(PK.name) + '</b><div class="muted">' + (R.company ? esc(R.company) + ' · ' : '') + 'บิล ' + R.docs.length + ' ใบ (' + pkThD(R.from) + ' – ' + pkThD(R.to) + ')'
        + (sk ? ' · ข้าม ' + sk + ' ใบ (' + [R.skip.draft ? 'ฉบับร่าง ' + R.skip.draft : '', R.skip.cancel ? 'ยกเลิก ' + R.skip.cancel : '', R.skip.bad ? 'ไม่มีวันที่/ร้าน ' + R.skip.bad : ''].filter(Boolean).join(' · ') + ')' : '')
        + ' · ชื่อสินค้าในบิล ' + G.length + ' ชื่อ (ไม่นับเงินเดือน น้ำมัน ค่าขนส่ง ฯลฯ)</div>'
        + (R.company && !/ซีจีเอ|cga/i.test(R.company) ? '<div class="warn">⚠️ ไฟล์นี้เป็นของ ' + esc(R.company) + ' ไม่ใช่ CGA — เช็คก่อนว่าเลือกไฟล์ถูก</div>' : '')
        + '<ol class="steps"><li>ดูแท็บ <b>🤔 ต้องตรวจ</b> — ที่ระบบเดา / จำมาจากร้านอื่น / ชื่อคล้ายที่สะกดต่าง ถูกกด <b>✓</b> ผิดกด <b>เปลี่ยน</b></li>'
        + '<li>แท็บ <b>❓ ยังไม่จับคู่</b> — เลือกเฉพาะที่เป็นวัสดุในระบบ ที่เหลือ (เครื่องมือ ของใช้) ไม่ต้องทำ ถือว่าไม่ใช่วัสดุ</li>'
        + '<li>' + (ceo ? 'กด <b>ถัดไป: ดูราคา + ตั้งทุน</b>' : 'กด <b>💾 จำคู่ชื่อ</b> แล้วบอก CEO มาเปิดไฟล์เดียวกันที่หน้านี้ กดตั้งทุน') + ' · ครั้งหน้าระบบจำเอง 🧠</li></ol></div>';
    h += '<div class="seg" style="margin-bottom:8px">' + PK_TABS.map(([k, t]) => '<button class="btn' + (PK.tab === k ? ' on' : '') + '" onclick="PK.tab=\'' + k + '\';PK.more=60;PK.edit=-1;pkRender()">' + t + ' <span class="badge">' + cnt(k) + '</span></button>').join('') + '</div>';
    h += '<div class="row" style="margin-bottom:8px"><input class="inp grow" placeholder="ค้นชื่อในบิล / ร้าน / วัสดุ" value="' + esc(PK.q) + '" oninput="PK.q=this.value;PK.more=60;pkRelist()">'
        + (PK.tab === 'chk' ? '<button class="btn sm" onclick="pkOkAll()">✓ ที่เห็นในแท็บนี้ถูกทั้งหมด</button>' : '')
        + (PK.tab === 'none' ? '<button class="btn sm" onclick="pkOtherAll()">📝 ที่เห็นในแท็บนี้ = ไม่ใช่วัสดุ</button>' : '') + '</div>';
    h += '<div id="pkList">' + pkListHtml(list) + '</div>';
    const nSave = G.filter(x => x.m && (x.m.src === 'hand' || x.m.src === 'ok')).length;
    h += '<div class="foot"><button class="btn" onclick="pkDrop()">🗑 ปิดไฟล์</button><span style="flex:1"></span>'
        + '<button class="btn" onclick="pkSaveMap()"' + (nSave ? '' : ' disabled') + '>💾 จำคู่ชื่อ' + (nSave ? ' (' + nSave + ')' : '') + '</button>'
        + (ceo ? '<button class="btn pri" onclick="pkToPrice()">ถัดไป: ดูราคา + ตั้งทุน →</button>' : '') + '</div>';
    return h;
}
function pkRelist() { const e = $('pkList'); if (e) e.innerHTML = pkListHtml(pkList()); }
function pkListHtml(list) {
    if (!list.length) return '<div class="card empty">' + (PK.tab === 'chk' ? 'ไม่มีรายการต้องตรวจ 👍' : 'ไม่มีรายการ') + '</div>';
    return list.slice(0, PK.more).map(([x, i]) => pkRowHtml(x, i)).join('')
        + (list.length > PK.more ? '<button class="btn" style="width:100%" onclick="PK.more+=100;pkRelist()">แสดงเพิ่ม (เหลืออีก ' + (list.length - PK.more) + ')</button>' : '');
}
function pkRowHtml(x, i) {
    const L = x.last.L, D = x.last.D, up = L.qty > 0 ? L.pre / L.qty : 0, m = x.m;
    let h = '<div class="ln' + (m && !pkNeed(m) ? '' : ' need') + '" id="pg-' + i + '"><div class="nm"><b style="font-weight:500;overflow-wrap:anywhere">' + esc(x.name) + '</b>'
        + '<div class="small muted">' + esc(x.sup) + ' · ' + x.n + ' ครั้ง · ล่าสุด ' + pkThD(D.date) + ' · ' + f2(L.qty) + ' × ฿' + f2(up) + ' (ก่อน VAT)'
        + (x.raws.size > 1 ? ' · ชื่อในบิลมี ' + x.raws.size + ' แบบ' : '') + '</div></div>';
    if (PK.edit === i) {
        h += '<div class="mt none"><input class="inp" id="pkq" placeholder="ค้นวัสดุ / รหัส / เส้น P010 / กระจกใส" value="' + esc(PK.ep) + '" oninput="pkSearch(this.value)">'
            + '<div class="pr" id="pkpr">' + pkPickHtml(PK.ep) + '</div><div class="row" style="margin-top:6px"><button class="btn sm" onclick="PK.edit=-1;pkRelist()">ยกเลิก</button></div></div>';
    } else if (!m) {
        h += '<div class="mt none"><b class="warn">❓ ยังไม่จับคู่</b> <span class="small muted">(ถือว่าไม่ใช่วัสดุ ไม่ตั้งทุน)</span> '
            + '<button class="btn sm" onclick="pkEdit(' + i + ')">🔎 เลือกวัสดุ</button> <button class="btn sm" onclick="pkSetOther(' + i + ')">📝 ไม่ใช่วัสดุ</button></div>';
    } else {
        const sb = PK_SRC[m.src] || ['', ''];
        h += '<div class="mt' + (pkNeed(m) ? ' none' : '') + '">' + PK_KIND[m.k] + ' <b>' + (m.k === 'other' ? 'ไม่ใช่วัสดุ' : esc(m.label)) + '</b>'
            + (sb[0] ? ' <span class="badge ' + sb[1] + '">' + sb[0] + '</span>' : '')
            + (pkNeed(m) ? ' <button class="btn sm" onclick="pkOk(' + i + ')">✓ ถูก</button>' : '')
            + ' <button class="btn sm" onclick="pkEdit(' + i + ')">เปลี่ยน</button>'
            + (m.k !== 'other' ? ' <button class="btn sm" onclick="pkSetOther(' + i + ')">📝 ไม่ใช่วัสดุ</button>' : '');
        if (m.k === 'alu') {
            const b = PKX.bars(L.raw, L.qty, L.pre, true);
            h += '<div class="lf"><label>ยาวเส้น (ม.)<input class="inp" inputmode="decimal" value="' + esc(m.bar_m) + '" oninput="pkSet(' + i + ',\'bar_m\',this.value)"></label></div>'
                + '<div class="small ' + (b ? 'muted' : 'warn') + '">' + (b ? 'บิลล่าสุด = ' + fq(b.bars) + ' เส้น' + (b.named ? ' (นับจากชื่อในบิล)' : '') + ' · ฿' + f2(L.pre / b.bars) + '/เส้น' : '⚠️ บิลล่าสุด: จำนวน ' + fq(L.qty) + ' ไม่ใช่จำนวนเส้น (ร้านน่าจะขายเป็นกิโล ชื่อไม่บอกจำนวนเส้น) — บรรทัดแบบนี้ใช้ตั้งทุนไม่ได้') + '</div>';
        }
        if (m.k === 'glass') {
            h += '<div class="lf"><label>ในบิลขายเป็น<select class="inp" onchange="pkSet(' + i + ',\'gmode\',this.value,1)"><option value="sheet"' + (m.gmode !== 'sqft' ? ' selected' : '') + '>แผ่น</option><option value="sqft"' + (m.gmode === 'sqft' ? ' selected' : '') + '>ตร.ฟุต</option></select></label>'
                + (m.gmode !== 'sqft' ? '<label>แผ่นกว้าง (นิ้ว)<input class="inp" inputmode="decimal" value="' + esc(m.gw) + '" oninput="pkSet(' + i + ',\'gw\',this.value)"></label><label>แผ่นยาว (นิ้ว)<input class="inp" inputmode="decimal" value="' + esc(m.gh) + '" oninput="pkSet(' + i + ',\'gh\',this.value)"></label>' : '') + '</div>';
        }
        if (m.k === 'stock') {
            const su = (idxOf('stock', m.key) || {}).unit || 'หน่วย';
            h += '<div class="lf"><label>1 หน่วยในบิล = กี่ ' + esc(su) + '<input class="inp" inputmode="decimal" value="' + esc(m.per) + '" oninput="pkSet(' + i + ',\'per\',this.value)" onchange="pkRender()"></label></div>'
                + (num(m.per) > 0 ? '<div class="small muted">บิลล่าสุด ' + f2(L.qty) + ' หน่วย = ' + fq(L.qty * num(m.per)) + ' ' + esc(su) + ' เข้าสต็อก</div>'
                    : '<div class="small" style="color:var(--bi-bad,#c62828)">⚠️ ใส่ก่อน — บิลล่าสุด ' + f2(L.qty) + ' หน่วย ราคาหน่วยละ ' + f2(L.qty > 0 ? L.pre / L.qty : 0) + ' บาท (ร้านอาจขายเป็นกิโล: 1 ' + esc(su) + ' หนัก 8 กก. = ใส่ 0.125)</div>');
        }
        h += '</div>';
    }
    return h + '</div>';
}
function pkEdit(i) { PK.edit = i; PK.ep = ''; pkRelist(); const e = $('pkq'); if (e) e.focus(); }
function pkSearch(v) { PK.ep = v; const b = $('pkpr'); if (b) b.innerHTML = pkPickHtml(v); }
function pkPickHtml(q) {
    q = String(q || '').trim();
    if (!q) return '<span class="small muted">พิมพ์ชื่อหรือรหัส เช่น ขวางบน ดำ · P010 · กระจกเขียว · จับล็อก</span>';
    const res = findIdx(q); PK.lp = res;
    return res.map((x, j) => '<button onclick="pkChoose(' + j + ')">' + KIND[x.k] + ' · ' + esc(x.name) + '<small>' + (x.code ? esc(x.code) + ' · ' : '') + 'หน่วย ' + esc(x.k === 'alu' ? 'เส้น' : x.unit) + '</small></button>').join('')
        + (res.length ? '' : '<span class="small muted">ไม่พบวัสดุที่ตรง — ลองคำอื่น</span>');
}
function pkChoose(j) {
    const x = PK.lp[j], G = PK.groups[PK.edit]; if (!x || !G) return;
    const m = { k: x.k, key: x.key, label: x.name, src: 'hand' };
    if (x.k === 'alu') m.bar_m = PKX.barLen(G.name) || +aluBar(x);
    if (x.k === 'glass') { const gl = PKX.sizeOf(G.name); m.gmode = 'sheet'; m.gw = gl ? gl.gw : 96; m.gh = gl ? gl.gh : 72; }
    if (x.k === 'stock') { m.per = 1; m.unit = x.unit; }
    G.m = m; PK.edit = -1; PK.dirty = true; pkRender();
}
function pkSetOther(i) { PK.groups[i].m = { k: 'other', src: 'hand' }; PK.edit = -1; PK.dirty = true; pkRender(); }
function pkOk(i) { const m = PK.groups[i].m; if (m) { m.src = 'ok'; PK.dirty = true; } pkRender(); }
function pkSet(i, k, v, re) { const m = PK.groups[i].m; if (!m) return; m[k] = v; if (pkNeed(m) || m.src === 'mem') m.src = 'hand'; PK.dirty = true; if (re) pkRender(); }
function pkOkAll() {
    const L = pkList().filter(([x]) => pkNeed(x.m));
    if (!L.length) return;
    if (!confirm('ยืนยันว่าที่ระบบเดา ' + L.length + ' รายการที่เห็นในแท็บนี้ ถูกทั้งหมด?')) return;
    L.forEach(([x]) => { x.m.src = 'ok'; }); PK.dirty = true; pkRender();
}
function pkOtherAll() {
    const L = pkList().filter(([x]) => !x.m);
    if (!L.length) return;
    if (!confirm('ตั้ง ' + L.length + ' ชื่อที่เห็นในแท็บนี้ เป็น "ไม่ใช่วัสดุ" ทั้งหมด?\n(ครั้งหน้าระบบจำ ไม่ถามซ้ำ)')) return;
    L.forEach(([x]) => { x.m = { k: 'other', src: 'hand' }; }); PK.dirty = true; pkRender();
}
const pkMapItem = x => {
    const m = x.m, o = { supplier: x.sup.slice(0, 80), name: x.name, kind: m.k, key: m.k === 'other' ? null : m.key };
    if (m.k === 'alu') o.bar_m = String(PKX.r3(num(m.bar_m)));
    if (m.k === 'glass') { o.gmode = m.gmode === 'sqft' ? 'sqft' : 'sheet'; if (o.gmode === 'sheet') { o.gw = String(PKX.r2(num(m.gw))); o.gh = String(PKX.r2(num(m.gh))); } }
    if (m.k === 'stock') o.per = String(num(m.per) > 0 ? PKX.r3(num(m.per)) : 1);
    return o;
};
async function pkPutMap(list) {   // จำคู่ชื่อ (ทีละ 3,000) → คืนจำนวนที่จำได้
    let saved = 0, skipped = 0;
    for (let i = 0; i < list.length; i += 3000) {
        const r = await pkCall('rpc_bill_map_save', { p: { items: list.slice(i, i + 3000).map(pkMapItem) } });
        saved += r.saved || 0; skipped += r.skipped || 0;
    }
    list.forEach(x => { x.m.src = 'mem'; });
    return { saved, skipped };
}
function pkBadMap() {   // ค่าที่กรอกไม่ครบ
    for (const x of PK.groups) {
        const m = x.m; if (!m || m.k === 'other' || !(m.src === 'hand' || m.src === 'ok' || pkNeed(m))) continue;
        if (m.k === 'alu' && !(num(m.bar_m) >= 1 && num(m.bar_m) <= 15)) return '"' + x.name + '": ยาวเส้นต้องอยู่ระหว่าง 1–15 ม.';
        if (m.k === 'glass' && m.gmode !== 'sqft' && !(num(m.gw) > 0 && num(m.gh) > 0 && num(m.gw) <= 200 && num(m.gh) <= 200)) return '"' + x.name + '": ใส่ขนาดแผ่นกระจก (นิ้ว)';
        if (m.k === 'stock' && !(num(m.per) > 0)) return '"' + x.name + '": ใส่ว่า 1 หน่วยในบิล = กี่หน่วยสต็อก';
    }
    return null;
}
async function pkSaveMap() {
    const bad = pkBadMap(); if (bad) return alert('⚠️ ' + bad);
    const list = PK.groups.filter(x => x.m && (x.m.src === 'hand' || x.m.src === 'ok'));
    if (!list.length) return toast('ยังไม่มีคู่ชื่อที่เลือก/ตรวจใหม่');
    await run('กำลังจำคู่ชื่อ...', async () => {
        const r = await pkPutMap(list);
        PK.dirty = false;
        try { await load(); } catch (e) { /* */ }
        pkRender(); toast('💾 จำแล้ว ' + r.saved + ' ชื่อ' + (r.skipped ? ' (ข้าม ' + r.skipped + ' — วัสดุไม่มีในระบบแล้ว)' : ''));
    });
}

// ---------- ขั้น 2: ราคา + ตั้งทุน (CEO) ----------
const pkBkk = t => t ? new Date(new Date(t).getTime() + 7 * 3600e3).toISOString().slice(0, 10) : null;
function pkCur(k, key) {   // ทุนตอนนี้ + "ตั้งไว้เมื่อ" (ตั้งจากบิล = วันที่ในบิล · ตั้งเอง = วันที่ตั้ง)
    const C = PK.C || {}, x = k === 'alu' ? (C.alu || []).find(a => a.code === key) : k === 'glass' ? (C.glass || []).find(a => a.color === key) : (C.items || []).find(a => a.id === key);
    if (!x || x.cost == null) return { x, cost: null, eff: null };
    const lb = x.last_bill, fromBill = lb && String(x.note || '') === ('บิล ' + lb.supplier + ' ' + lb.bill_no).slice(0, 120);
    return { x, cost: Number(x.cost), eff: fromBill ? String(lb.bill_date).slice(0, 10) : pkBkk(x.updated_at), fromBill };
}
const pkWaste = code => { const a = ((PK.C || {}).alu || []).find(x => x.code === code); return a && a.waste_pct != null ? Number(a.waste_pct) : 0; };
function pkMapOfLine(L) { return PKX.MATA.has(L.acct) && L.gk && PK.gi[L.gk] ? PK.gi[L.gk].m : null; }
async function pkToPrice() {
    if (!(B.me && B.me.ceo)) return alert('ขั้นตั้งทุน CEO เท่านั้น');
    const bad = pkBadMap(); if (bad) return alert('⚠️ ' + bad);
    await run('กำลังดึงทุนตอนนี้...', async () => {
        PK.C = await call('rpc_cost_center');
        // ทุกบรรทัดที่เป็นวัสดุ → รวมตามบิล (หลายบรรทัดวัสดุเดียวกันในบิลเดียว = เฉลี่ย แบบเดียวกับหน้า 🧮)
        const T = {}, badL = {};
        PK.res.docs.forEach(D => {
            const per = {};
            D.lines.forEach(L => {
                const m = pkMapOfLine(L); if (!m || m.k === 'other') return;
                const tk = m.k + ':' + m.key, u = PKX.unit(L, D, m, m.k === 'alu' ? pkWaste(m.key) : 0);
                if (u.cost == null) { if (L.pre > 0) (badL[tk] = badL[tk] || { m, rows: [] }).rows.push({ D, L, why: u.why }); return; }
                const a = per[tk] = per[tk] || { D, net: 0, den: 0, qty: 0, lines: [] };
                a.net += u.net; a.den += u.den; a.qty += u.qty; a.lines.push(L);
                if (!T[tk]) T[tk] = { tk, k: m.k, key: m.key, label: m.label, hist: [] };
            });
            Object.entries(per).forEach(([tk, a]) => T[tk].hist.push(Object.assign(a, { cost: a.net / a.den })));
        });
        const list = Object.values(T);
        list.forEach(t => { t.hist.sort((a, b) => a.D.date < b.D.date ? 1 : a.D.date > b.D.date ? -1 : a.D.no < b.D.no ? 1 : -1); t.latest = t.hist[0]; t.bad = (badL[t.tk] || {}).rows || []; });
        PK.badOnly = Object.entries(badL).filter(([tk]) => !T[tk]).map(([, b]) => ({ label: b.m.label, n: b.rows.length, why: b.rows[0].why }));
        // บิลไหนลงในหน้า 🧮 ไปแล้ว (ร้าน + เลขที่ + วันที่ตรงกัน) · เลขที่ซ้ำแต่คนละวัน = บิลคนละใบที่ร้านใช้เลขซ้ำ → ใช้เลขเอกสาร PEAK แทน
        const lo = s => String(s || '').trim().toLowerCase(), had = new Set();
        const find = async ds => ds.length ? (await pkCall('rpc_cost_bill_find', { p: { bills: ds.map(D => ({ supplier: D.sup80, bill_no: D.bno })) } })) || [] : [];
        const ds = [...new Set(list.map(t => t.latest.D))], ex = await find(ds), again = [];
        ds.forEach(D => {
            const hit = ex.filter(b => lo(b.supplier) === lo(D.sup80) && lo(b.bill_no) === lo(D.bno));
            if (hit.some(b => String(b.bill_date).slice(0, 10) === D.date)) had.add(D);
            else if (hit.length && D.bno !== D.no) { D.bno = D.no.slice(0, 40); again.push(D); }
        });
        (await find(again)).forEach(b => again.forEach(D => { if (lo(b.supplier) === lo(D.sup80) && lo(b.bill_no) === lo(D.bno)) had.add(D); }));
        list.forEach(t => {
            const D = t.latest.D, c = pkCur(t.k, t.key);
            t.cur = c; t.d = c.cost ? (t.latest.cost - c.cost) / c.cost : null;
            t.done = had.has(D);
            t.why = t.done ? 'บิลนี้ลงในหน้า 🧮 ไปแล้ว'
                : c.eff && D.date < c.eff ? 'ทุนตอนนี้ตั้งไว้ ' + pkThD(c.eff) + (c.fromBill ? ' (จากบิลที่ใหม่กว่า)' : ' (ตั้งเอง)') + ' ใหม่กว่าบิลนี้'
                : t.d != null && Math.abs(t.d) > 0.3 ? 'ราคาต่างจากทุนตอนนี้เกิน 30% — เช็คว่าจับคู่ถูก / หน่วยถูก' : '';
            t.on = !t.done && !t.why;
        });
        list.sort((a, b) => (a.done - b.done) || (b.on - a.on) || (a.k < b.k ? -1 : a.k > b.k ? 1 : String(a.label).localeCompare(String(b.label), 'th')));
        PK.T = list; PK.step = 'price';
        pkRender();
    });
}
function pkPriceHtml() {
    const L = PK.T, on = L.filter(t => t.on && !t.done), nd = new Set(on.map(t => t.latest.D.no)).size;
    let h = '<div class="mh"><h2>📗 ขั้น 2 ราคาล่าสุด + ตั้งทุน</h2><button class="x" title="ปิด" onclick="pkClose()">✕</button></div>';
    h += '<div class="card small"><div>วัสดุที่จับคู่แล้วมีราคาในไฟล์ <b>' + L.length + '</b> รายการ · ใช้<b>บิลล่าสุด</b>ของแต่ละรายการ · ทุน = ราคาก่อน VAT หักส่วนลดท้ายบิลแล้ว (อลูหักเผื่อเศษตัดด้วย)</div>'
        + '<div class="muted">ระบบไม่ติ๊กให้เอง ถ้า: ทุนตอนนี้ตั้งไว้หลังวันที่ในบิล · ราคาต่างจากทุนเกิน 30% · บิลลงไปแล้ว — อยากใช้ก็ติ๊กเอง</div>'
        + '<div class="row" style="margin-top:6px"><button class="btn sm" onclick="pkTickAll(1)">ติ๊กทั้งหมด</button><button class="btn sm" onclick="pkTickAll(0)">ไม่ติ๊กเลย</button></div></div>';
    if (!L.length) h += '<div class="card empty">ยังไม่มีวัสดุที่จับคู่แล้วที่คิดทุนได้ — กลับไปจับคู่ชื่อก่อน</div>';
    if ((PK.badOnly || []).length) h += '<div class="card small"><b class="warn">⚠️ วัสดุ ' + PK.badOnly.length + ' รายการจับคู่แล้ว แต่ทุกบรรทัดในไฟล์ใช้คิดทุนไม่ได้</b><ul class="w">'
        + PK.badOnly.slice(0, 20).map(b => '<li>' + esc(b.label) + ' (' + b.n + ' บรรทัด) — ' + esc(b.why) + '</li>').join('') + (PK.badOnly.length > 20 ? '<li>…</li>' : '') + '</ul></div>';
    h += L.map((t, i) => {
        const a = t.latest, D = a.D, u = pkUnitOf(t), c = t.cur, d = t.d;
        const ln = a.lines.map(x => '"' + x.name + '" ' + fq(x.qty) + ' × ฿' + f2(x.qty > 0 ? x.pre / x.qty : 0)).join(' + ');
        return '<div class="ln' + (t.on ? '' : ' need') + '" style="display:flex;gap:10px;align-items:flex-start' + (t.done ? ';opacity:.6' : '') + '">'
            + '<input type="checkbox" style="width:22px;height:22px;margin-top:4px;flex:0 0 auto"' + (t.on ? ' checked' : '') + (t.done ? ' disabled' : '') + ' onchange="pkTick(' + i + ',this.checked)">'
            + '<div class="nm" style="flex:1;min-width:0"><b>' + PK_KIND[t.k] + ' ' + esc(t.label) + '</b>'
            + '<div class="num" style="margin-top:2px">ทุนตอนนี้ ' + (c.cost != null ? '฿' + f2(c.cost) + '/' + esc(u) + ' <span class="small muted">(ตั้ง ' + pkThD(c.eff) + ')</span>' : '<span class="muted">ยังไม่มี</span>')
            + ' → <b>฿' + f2(a.cost) + '/' + esc(u) + '</b>' + (d != null ? ' <span class="badge ' + (Math.abs(d) > 0.3 ? 'red' : Math.abs(d) < 0.005 ? 'gray' : d > 0 ? 'amber' : 'green') + '">' + (d > 0 ? '+' : '') + (d * 100).toFixed(1) + '%</span>' : '') + '</div>'
            + '<div class="small muted">จากบิล ' + esc(D.sup) + ' · ' + pkThD(D.date) + ' · เลขที่ ' + esc(D.bno) + (D.bno !== D.no ? ' (PEAK ' + esc(D.no) + ')' : '') + ' · ' + esc(ln) + ' (ก่อน VAT)'
            + (t.k === 'alu' ? ' · เส้นยาว ' + fq(num(PK.gi[a.lines[0].gk].m.bar_m)) + ' ม. เผื่อเศษ ' + fq(pkWaste(t.key)) + '%' : '') + '</div>'
            + (t.why ? '<div class="small warn">⚠️ ' + esc(t.why) + '</div>' : '')
            + (t.hist.length > 1 ? '<div class="small muted">ราคาในไฟล์: ' + t.hist.slice(0, 6).map(x => pkThD(x.D.date) + ' ฿' + f2(x.cost)).join(' · ') + (t.hist.length > 6 ? ' …' : '') + '</div>' : '')
            + (t.bad.length ? '<div class="small muted">อีก ' + t.bad.length + ' บรรทัดใช้คิดทุนไม่ได้: ' + esc(t.bad[0].why) + '</div>' : '')
            + '</div></div>';
    }).join('');
    h += '<div class="foot"><button class="btn" onclick="PK.step=\'map\';pkRender()">← แก้คู่ชื่อ</button><span style="flex:1"></span>'
        + '<span class="small muted">ติ๊ก ' + on.length + ' รายการ · ลงบิล ' + nd + ' ใบ</span>'
        + '<button class="btn pri" onclick="pkApply()"' + (on.length ? '' : ' disabled') + '>✅ ยืนยัน ตั้งทุน</button></div>';
    return h;
}
function pkTick(i, v) { const t = PK.T[i]; if (t && !t.done) t.on = !!v; pkRender(); }
function pkTickAll(v) { PK.T.forEach(t => { if (!t.done) t.on = !!v; }); pkRender(); }
async function pkApply() {
    if (busy || !PK || !PK.T) return;
    const sel = PK.T.filter(t => t.on && !t.done);
    if (!sel.length) return alert('ยังไม่ได้ติ๊กรายการไหนเลย');
    const pick = new Map(sel.map(t => [t.tk, t.latest.D.no]));
    const docs = [...new Set(sel.map(t => t.latest.D))].sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.no < b.no ? -1 : 1);
    if (!confirm('ยืนยันตั้งทุน ' + sel.length + ' รายการ?\n\n• ลงบิล ' + docs.length + ' ใบในหน้า 🧮 (หมายเหตุว่ามาจาก PEAK · ไม่มีรูปบิล — รูปดูใน PEAK)\n• ทุนเปลี่ยนตามราคาในบิล · ถ้าผิดยกเลิกบิลได้ในหน้า 🧮 (ทุนย้อนกลับ)\n• ระบบจำคู่ชื่อไว้ใช้ครั้งหน้าด้วย')) return;
    const res = { ok: [], skip: [], err: [], set: 0, newer: [], memo: '' }, setK = new Set();
    busy = true; hold('⏳ กำลังจำคู่ชื่อ...');
    try {
        // จำคู่ชื่อ: ที่เลือกเอง/ตรวจแล้ว + ที่เดาแล้วถูกใช้ตั้งทุนรอบนี้
        const used = new Set(); docs.forEach(D => D.lines.forEach(L => { const m = pkMapOfLine(L); if (m && m.k !== 'other' && pick.get(m.k + ':' + m.key) === D.no) used.add(L.gk); }));
        const mem = PK.groups.filter(x => x.m && (x.m.src === 'hand' || x.m.src === 'ok' || (pkNeed(x.m) && used.has(x.key))));
        try { if (mem.length) { const r = await pkPutMap(mem); res.memo = 'จำคู่ชื่อ ' + r.saved + ' ชื่อ'; } PK.dirty = false; }
        catch (e) { res.memo = '⚠️ จำคู่ชื่อไม่สำเร็จ: ' + errText(e); }
        for (let i = 0; i < docs.length; i++) {
            const D = docs[i]; hold('⏳ ลงบิล ' + (i + 1) + '/' + docs.length + ' · ' + D.sup + ' ...');
            const p = PKX.payload(D, pkMapOfLine, tk => pick.get(tk), pkWaste);
            if (!p) { res.err.push({ D, m: 'บิลนี้ไม่มีรายการที่มีราคา' }); continue; }
            try {
                const r = await call('rpc_cost_bill_save', { p });
                res.ok.push({ D, r });
                (r.lines || []).forEach(l => { if (l.applied) { setK.add(l.kind + '|' + l.label); res.set = setK.size; } else if (l.kind !== 'other' && l.skip_reason && !/เลือกไม่อัปเดต/.test(l.skip_reason)) res.newer.push(l.label + ' — ' + l.skip_reason); });
            } catch (e) {
                const m = errText(e); (/ลงไปแล้ว/.test(m) ? res.skip : res.err).push({ D, m });
                if (e.slow || !navigator.onLine) { res.err.push({ D: null, m: 'เน็ตหลุด หยุดไว้ที่ใบที่ ' + (i + 1) + ' — กดยืนยันอีกครั้ง ใบที่ลงแล้วจะไม่ลงซ้ำ' }); break; }
            }
        }
    } finally { busy = false; unhold(); }
    PK.out = res; PK.step = 'done'; pkRender();
    try { await load(); } catch (e) { /* */ }
}
function pkDoneHtml() {
    const r = PK.out;
    let h = '<div class="mh"><h2>📗 ตั้งทุนจากไฟล์ PEAK แล้ว</h2><button class="x" title="ปิด" onclick="pkClose()">✕</button></div>';
    h += '<div class="card"><div class="' + (r.err.length ? 'warn' : 'good') + '">' + (r.err.length ? '⚠️ เสร็จบางส่วน' : '✅ เสร็จแล้ว') + '</div>'
        + '<div>ลงบิลในหน้า 🧮 <b>' + r.ok.length + '</b> ใบ · ตั้งทุนแล้ว <b>' + r.set + '</b> รายการ' + (r.skip.length ? ' · ข้าม ' + r.skip.length + ' ใบ (ลงไปแล้ว)' : '') + '</div>'
        + (r.memo ? '<div class="small muted">' + esc(r.memo) + '</div>' : '')
        + (r.newer.length ? '<div class="small warn" style="margin-top:6px">ไม่ทับทุน (มีบิลที่ใหม่กว่าอยู่แล้ว):<ul class="w">' + [...new Set(r.newer)].map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div>' : '')
        + (r.err.length ? '<div class="small bad" style="margin-top:6px">ลงไม่สำเร็จ:<ul class="w">' + r.err.map(x => '<li>' + (x.D ? esc(x.D.sup + ' ' + x.D.bno) + ' — ' : '') + esc(x.m) + '</li>').join('') + '</ul></div>' : '')
        + '</div>';
    h += '<div class="foot"><span style="flex:1"></span><a class="btn" href="cost_center.html">🧮 ไปดูบิล/ทุนในหน้าต้นทุน</a>'
        + (r.err.length ? '<button class="btn" onclick="pkToPrice()">ลองใบที่ไม่สำเร็จอีกครั้ง</button>' : '') + '<button class="btn pri" onclick="pkDrop()">ปิด</button></div>';
    return h;
}

if (typeof document !== 'undefined' && document.getElementById('pkIn')) document.getElementById('pkIn').addEventListener('change', e => pkFile((e.target.files || [])[0]));
