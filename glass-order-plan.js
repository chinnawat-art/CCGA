/* glass-order-plan.js — ตัวคิด "กระจกขนาดไหนควรเก็บเยอะ ขนาดไหนควรเก็บน้อย" จากยอดใช้จริง (เจ้าของสั่ง 16/12/2569)
 * หน้า 🧾 สั่งกระจก เรียกใช้ · คิดจากข้อมูลที่ส่งเข้ามาเท่านั้น ไม่เรียกฐานข้อมูลเอง ไม่แตะเครื่องจัดผัง (glass-order-engine.js)
 * - ยอดใช้  = ออเดอร์ย้อนหลัง × สูตรวัสดุ (rpc_glass_demand) ต่อรหัสกระจกใน ERP
 * - ที่มี    = สต็อก ERP (rpc_glass_stock_for_order) + กระจกที่สั่งไว้แล้วรอของ (ใบสั่งที่ยังไม่กดรับ)
 * - ควรเก็บ  = ใช้ต่อวัน × จำนวนวัน + เผื่อขายเป็นก้อน (ลูกค้าสั่งทีละหลายชุด ไม่ได้มาเท่ากันทุกวัน)
 * - หยุดเติม = ใช้ต่อวัน × วันสูงสุด (เครื่องจัดผังยืดให้อีกไม่เกิน 20%) — กันของขายช้าถูกสั่งเข้ามากอง
 * รหัสกระจกใน ERP: SLWD-กระจก-ใส-47.5x87.5 / SLD-… = โรงบานเลื่อน · GLS-C-109.1x39.7 = โรงบานกระทุ้ง/บานเปิด (C ใส G เขียว B ชาดำ F ฝ้า) · หน่วย ซม.
 * ใช้ได้ทั้งในเบราว์เซอร์ (window.GlassPlan) และ node (ไว้เทส)
 */
(function (root) {
  'use strict';

  const DEFAULTS = { mode: 'auto', hist_days: 90, days: 35, cap_days: 100, alert_days: 21 };
  const BUFFER = 1.3;      // เผื่อกี่เท่าของความแกว่ง
  const LUMP = 5;          // ยอดใช้จริงแกว่งราว 5 เท่าของยอดเฉลี่ย (วัดจากออเดอร์ 17 สัปดาห์)
  const FLOOR = 8;         // ขนาดที่ขายช้ามาก/ไม่ขาย ยอมให้มีได้อย่างน้อยเท่านี้ ไม่งั้นผังแทบทุกแบบใช้ไม่ได้
  const MIN_WIN = 30;      // รุ่นเพิ่งเริ่มขาย: คิดจากอย่างน้อย 30 วัน กันยอดช่วงเปิดตัวดันตัวเลขสูงเกินจริง
  const EPS = 1e-9;
  const GLS_COLOR = { C: 'ใส', G: 'เขียว', B: 'ชาดำ', F: 'ฝ้า' };

  /* ช่วงที่ตั้งได้ (กันพิมพ์ 350 แทน 35 แล้วระบบสั่งของเข้าครึ่งล้าน) — หน้า ⚙️ ใช้ชุดเดียวกันตรวจก่อนบันทึก */
  const LIMITS = { hist_days: [14, 365], days: [7, 90], cap_days: [14, 365], alert_days: [1, 60] };
  const numOr = (v, d, lo, hi) => { const n = Number(v); return v != null && v !== '' && isFinite(n) && n >= lo && n <= hi ? Math.round(n) : d; };

  /* เกณฑ์ที่ตั้งไว้ (glass_settings.glass_plan) → ตัวเลขที่ใช้ได้แน่ ๆ · ค่าเพี้ยน/ไม่มี = ค่าเริ่มต้น */
  function policy(raw) {
    const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const p = {
      mode: r.mode === 'manual' ? 'manual' : 'auto',
      hist_days: numOr(r.hist_days, DEFAULTS.hist_days, LIMITS.hist_days[0], LIMITS.hist_days[1]),
      days: numOr(r.days, DEFAULTS.days, LIMITS.days[0], LIMITS.days[1]),
      cap_days: numOr(r.cap_days, DEFAULTS.cap_days, LIMITS.cap_days[0], LIMITS.cap_days[1]),
      alert_days: numOr(r.alert_days, DEFAULTS.alert_days, LIMITS.alert_days[0], LIMITS.alert_days[1])
    };
    if (p.cap_days < p.days) p.cap_days = p.days;
    if (p.alert_days > p.days) p.alert_days = p.days;
    return p;
  }

  /* โรงงานของชิ้นงาน → กลุ่มรหัสกระจกใน ERP ('' = ไม่รู้ ใช้ได้ทุกกลุ่ม) */
  function groupOfFactory(key) {
    const s = String(key || '');
    if (/เลื่อน/.test(s)) return 'SLIDE';
    if (/กระทุ้ง|บานเปิด/.test(s)) return 'GLS';
    return '';
  }

  /* รหัส (และชื่อ) กระจกใน ERP → {group, color, a_mm, b_mm} ด้านสั้น×ด้านยาว เป็น มม. · อ่านไม่ออก = null */
  function parseCode(code, name) {
    const c = String(code || '');
    let m = /^(?:SLWD|SLD)-กระจก-([^-\d]+)-(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(c), group = 'SLIDE', color = m && m[1];
    if (!m) { m = /^GLS-([CGBF])-(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(c); group = 'GLS'; color = m && GLS_COLOR[m[1]]; }
    if (!m) {   // รหัสแบบอื่น: อ่านจากชื่อแบบเดิม (ไม่รู้กลุ่ม)
      m = /กระจก-?(?:สี)?(ใส|เขียว|ชาดำ|ฝ้า)[^\d]*?(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)/.exec(c + ' ' + String(name || ''));
      group = /^(?:SLWD|SLD)-/.test(c) ? 'SLIDE' : /^GLS-/.test(c) ? 'GLS' : ''; color = m && m[1];
    }
    if (!m) return null;
    const x = Math.round(Number(m[2]) * 10), y = Math.round(Number(m[3]) * 10);
    if (!(x > 0) || !(y > 0)) return null;
    return { group, color, a_mm: Math.min(x, y), b_mm: Math.max(x, y) };
  }

  /* ชิ้นในทะเบียนที่ตรงกับกระจก ERP ตัวนี้ (ต่างด้านละไม่เกิน 2 มม. · เฉพาะชิ้นของโรงเดียวกัน) */
  function matcher(pieces, findSame) {
    const by = { SLIDE: [], GLS: [], '': [] };
    (pieces || []).forEach(p => {
      if (!p || p.active === false) return;
      const g = groupOfFactory(p.factory);
      by[''].push(p);
      if (g !== 'GLS') by.SLIDE.push(p);
      if (g !== 'SLIDE') by.GLS.push(p);
    });
    return g => findSame({ a_mm: g.a_mm, b_mm: g.b_mm }, by[g.group] || by['']);
  }

  /* กระจกที่สั่งไว้แล้วยังไม่รับ → {cells:{'ชิ้น|สี':จำนวน}, orders:[{id,status,pieces,at,old}]}
     นับใบ รออนุมัติ/อนุมัติแล้ว/ส่งแล้ว (ร่าง/ตีกลับ/ยกเลิก/รับของแล้ว ไม่นับ) */
  const WAIT_STATES = ['รออนุมัติ', 'อนุมัติแล้ว', 'ส่งแล้ว'];
  function incomingOf(orders, opts) {
    const o = opts || {}, cells = {}, list = [];
    (orders || []).forEach(x => {
      if (!x || WAIT_STATES.indexOf(x.status) < 0 || (o.except && x.id === o.except)) return;
      if (o.factory && x.factory && String(x.factory) !== String(o.factory)) return;
      let n = 0;
      (Array.isArray(x.after) ? x.after : []).forEach(r => {
        const q = Math.round(Number(r && r.produced) || 0);
        if (!(q > 0)) return;
        const k = String(r.piece_id) + '|' + String(r.color);
        cells[k] = (cells[k] || 0) + q; n += q;
      });
      if (n) list.push({ id: x.id, status: x.status, pieces: n, at: x.sent_at || x.approved_at || x.submitted_at || x.created_at || null });
    });
    return { cells, orders: list };
  }

  /* ระดับของหนึ่งช่อง จากยอดใช้ต่อวัน (เป็นเลขเต็มเสมอ) */
  function levelOf(rate, used, pol) {
    const P = pol.days, d = rate * P;
    const min = used > 0 ? Math.ceil(d + BUFFER * Math.sqrt(LUMP * d) - EPS) : 0;
    const max = Math.max(FLOOR, Math.ceil(rate * pol.cap_days - EPS), min);
    return { min, max };
  }
  /* เก็บเยอะ / ปานกลาง / น้อย / ไม่ต้องเก็บ */
  function sizeLabelOf(min) { return min >= 20 ? 'เยอะ' : min >= 9 ? 'กลาง' : min > 0 ? 'น้อย' : 'ไม่ต้อง'; }

  /* สถานะของหนึ่งช่องเมื่อมีของ have ชิ้น (รวมที่กำลังมา)
     none ไม่มีคนใช้ · low พอใช้ไม่ถึงวันที่เตือน · top ยังไม่ถึงที่ควรเก็บ · over มีเกินเส้นหยุดเติม · ok พอดี
     days = พอใช้กี่วันจนรหัสแรกหมด (ไม่ส่ง = have ÷ ยอดใช้ต่อวัน) */
  function stateOf(c, have, pol, days) {
    if (c.off) return have > c.stop ? 'over' : 'none';
    if (!(c.rate > 0)) return 'none';
    const low = days == null ? have < c.rate * pol.alert_days - EPS : days < pol.alert_days - EPS;
    return low ? 'low' : have < c.min ? 'top' : have > c.stop ? 'over' : 'ok';
  }

  /* ของที่ฝ่ายผลิตเบิกได้จริงในช่องนี้ (c.stock) เทียบกับยอดใน ERP ทุกรหัสรวมกัน (c.erp)
     ขนาดเดียวกันมีได้หลายรหัสใน ERP (107.5x47.7 กับ 107.5x47.566667) แต่ตอนเริ่มผลิตเบิกตามรหัสในสูตรเท่านั้น ของในรหัสอื่นใช้แทนกันไม่ได้
     · รหัสที่ไม่มีออเดอร์ใช้เลยในช่วงที่ดู = ไม่นับ (ขนาดที่ไม่มีใครใช้สักรหัส = นับตามปกติ)
     · ออเดอร์ใช้หลายรหัส = จำนวนที่ควรเก็บแบ่งให้แต่ละรหัสพอใช้เท่า ๆ กัน รหัสที่เกินไม่เอาไปกลบรหัสที่ขาด
     กติกาแบ่งเดียวกับตอนรับของเข้า (glass-order-erp.js): เติมทีละชิ้นให้รหัสที่จะหมดก่อน */
  function usable(c) {
    const real = c.codes.filter(x => x.has), sum = a => a.reduce((s, x) => s + x, 0), u = real.filter(x => x.used > 0);
    c.erp = sum(real.map(x => x.qty));
    c.stock = u.length ? sum(u.map(x => x.qty)) : c.erp;
    c.days = c.rate > 0 ? (c.stock + c.inc) / c.rate : Infinity;
    if (u.length < 2) return;
    const fill = (a, n) => { for (; n > 0; n--) { let b = 0; u.forEach((x, i) => { if (a[i] * u[b].used < a[b] * x.used) b = i; }); a[b]++; } return a; };
    const want = fill(u.map(() => 0), c.min), got = fill(u.map(x => x.qty), c.inc), short = sum(want.map((n, i) => Math.max(0, n - got[i])));
    if (short > 0) c.stock = Math.max(0, c.min - short - c.inc);
    c.days = Math.min.apply(null, u.map((x, i) => got[i] / x.rate));
  }

  /* คิดทั้งหมด
     input = {pieces, colors:['ใส',…], stock:[{product_code,product_name,quantity}], demand:[{product_code,demand,window_days,first_order_at}],
              incoming:{'ชิ้น|สี':n}, policy, now, findSame, stretch(max)→เส้นหยุดจริง}
     → {cells:{'ชิ้น|สี':{…}}, outside:[…]} */
  function build(input) {
    const pol = policy(input.policy), now = input.now ? new Date(input.now).getTime() : Date.now();
    const cols = (input.colors || []).map(c => typeof c === 'string' ? c : c.key), colSet = new Set(cols);
    const find = matcher(input.pieces, input.findSame), inc = input.incoming || {};
    const stretch = typeof input.stretch === 'function' ? input.stretch : m => Math.floor(m * 1.2);
    const cells = {}, out = new Map();
    (input.pieces || []).forEach(p => {
      if (!p || p.active === false) return;
      cols.forEach(c => {
        const lv = (p.levels || {})[c] || {};   // ตั้ง 0/0 ที่หน้า 📐 = คนบอกว่าไม่ใช้ขนาดนี้ในสีนี้ → ไม่สั่งเด็ดขาดแม้มียอดใช้
        const off = lv.min != null && lv.max != null && lv.min !== '' && lv.max !== '' && Number(lv.min) === 0 && Number(lv.max) === 0;
        cells[p.id + '|' + c] = { pid: p.id, ck: c, used: 0, rate: 0, stock: 0, erp: 0, inc: Math.max(0, Math.round(Number(inc[p.id + '|' + c]) || 0)), codes: [], young: false, off };
      });
    });
    const byOf = r => (r.out.by[r.ck] = r.out.by[r.ck] || { used: 0, stock: 0, rate: 0 });
    const seen = new Map();   // รหัส → ช่อง (ให้ยอดใช้กับสต็อกลงช่องเดียวกันแน่ ๆ)
    const place = (code, name) => {
      if (seen.has(code)) return seen.get(code);
      const g = parseCode(code, name); let r = null;
      if (g && colSet.has(g.color)) {
        const p = find(g), c = p && cells[p.id + '|' + g.color];
        if (c) { const it = { code, qty: 0, used: 0, rate: 0, has: false }; c.codes.push(it); r = { cell: c, it }; }
        else if (g.group) {
          const k = g.group + '|' + g.a_mm + 'x' + g.b_mm;
          if (!out.has(k)) out.set(k, { key: k, id: k, group: g.group, a_mm: g.a_mm, b_mm: g.b_mm, used: 0, stock: 0, rate: 0, by: {} });
          r = { out: out.get(k), ck: g.color };
        }
      }
      seen.set(code, r);
      return r;
    };
    (input.stock || []).forEach(s => {
      const r = place(String(s.product_code || ''), s.product_name), q = Math.max(0, Math.round(Number(s.quantity) || 0));
      if (!r) return;
      if (r.cell) { r.it.qty += q; r.it.has = true; }
      else { r.out.stock += q; byOf(r).stock += q; }
    });
    (input.demand || []).forEach(d => {
      const used = Math.max(0, Math.round(Number(d.demand) || 0));
      if (!used) return;
      const r = place(String(d.product_code || ''));
      if (!r) return;
      const first = d.first_order_at ? new Date(d.first_order_at).getTime() : NaN, hist = Math.max(1, Number(d.window_days) || pol.hist_days);
      const age = isFinite(first) ? (now - first) / 864e5 : hist;
      const win = Math.min(hist, Math.max(MIN_WIN, age));
      if (r.cell) { r.cell.used += used; r.it.used += used; r.cell.rate += used / win; r.it.rate += used / win; if (age < hist) r.cell.young = true; }
      else { const b = byOf(r); r.out.used += used; b.used += used; r.out.rate += used / win; b.rate += used / win; }
    });
    Object.keys(cells).forEach(k => {
      const c = cells[k], L = levelOf(c.rate, c.used, pol);
      /* ไม่มีรหัสนี้ใน ERP เลย (เช่นรุ่นใหม่ที่ลงรหัสไว้สีเดียว) = ไม่มีสินค้าไหนใช้ และรับเข้าสต็อกไม่ได้ → ไม่สั่ง ไม่ให้ติดแผ่นมาด้วย */
      if (!c.off && !c.used && !c.codes.some(x => x.has)) { c.off = true; c.noCode = true; }
      c.min = c.off ? 0 : L.min;
      c.codes.sort((x, y) => y.used - x.used || y.qty - x.qty || (x.code < y.code ? -1 : 1));   // รหัสที่ใช้จริงมากสุดอยู่หน้า
      usable(c);
      /* ของที่อยู่คนละรหัสไม่ช่วยให้ฝ่ายผลิตมีของ แต่ก็วางอยู่บนชั้นแล้ว → หักออกจากเพดาน ไม่ให้ชิ้นขนาดนี้ติดแผ่นมาเพิ่มอีกเกินที่ขาด */
      c.max = c.off ? L.max : Math.max(c.min, L.max - Math.max(0, c.erp - c.stock)); c.stop = Math.max(c.max, Number(stretch(c.max)) || 0);
      c.have = c.stock + c.inc;
      c.need = Math.max(0, c.min - c.have);
      c.size = sizeLabelOf(c.min);
      c.st = stateOf(c, c.have, pol, c.days);
    });
    /* ขนาดนอกทะเบียน: ต่างกันไม่เกิน 2 มม. = ขนาดเดียวกัน (ใช้ตัวที่ขายมากสุดเป็นชื่อ) */
    const outside = [], bySize = (a, b) => b.used - a.used || b.stock - a.stock || a.a_mm - b.a_mm || a.b_mm - b.b_mm;
    Array.from(out.values()).sort(bySize).forEach(o => {
      const same = input.findSame({ a_mm: o.a_mm, b_mm: o.b_mm }, outside.filter(x => x.group === o.group));
      if (!same) { outside.push(o); return; }
      same.used += o.used; same.stock += o.stock; same.rate += o.rate;
      Object.keys(o.by).forEach(ck => { const t = same.by[ck] = same.by[ck] || { used: 0, stock: 0, rate: 0 }; t.used += o.by[ck].used; t.stock += o.by[ck].stock; t.rate += o.by[ck].rate; });
    });
    for (let i = outside.length - 1; i >= 0; i--) if (!(outside[i].used > 0)) outside.splice(i, 1);
    outside.sort(bySize);
    return { policy: pol, cells, outside };
  }

  /* สำเนาชิ้นงานที่ขั้นต่ำ/เพดานเป็นเลขที่ระบบคิด (ทะเบียนจริงไม่ถูกแตะ)
     off = คนตั้ง 0/0 ไว้ว่าไม่ใช้ขนาดนี้ในสีนี้ → เครื่องจัดผัง (skip_hard) ไม่เลือกแบบตัดที่ให้ขนาดนี้ติดมาเลย */
  function applyLevels(pieces, plan, colors) {
    const cols = (colors || []).map(c => typeof c === 'string' ? c : c.key);
    return (pieces || []).map(p => {
      if (!p || p.active === false) return p;
      const lv = Object.assign({}, p.levels || {}); let hit = false;
      cols.forEach(ck => { const c = plan && plan.cells[p.id + '|' + ck]; if (c) { lv[ck] = c.off ? { min: 0, max: 0, off: true } : { min: c.min, max: c.max }; hit = true; } });
      return hit ? Object.assign({}, p, { levels: lv }) : p;
    });
  }

  /* แบบตัดที่ร้านเคยตัดจริง → {pattern_id: กี่ใบ} · นับเฉพาะใบที่ส่งร้านแล้ว/รับของแล้ว ใบละครั้งไม่ว่ากี่สี (ใบร่าง/ยกเลิก = ร้านไม่ได้ตัด) */
  const CUT_STATES = ['ส่งแล้ว', 'รับของแล้ว'];
  function usesOf(orders) {
    const m = {};
    (orders || []).forEach(o => {
      if (!o || CUT_STATES.indexOf(o.status) < 0 || !Array.isArray(o.lines)) return;
      new Set(o.lines.filter(l => l && l.pattern_id && Number(l.sheets) > 0).map(l => String(l.pattern_id))).forEach(id => { m[id] = (m[id] || 0) + 1; });
    });
    return m;
  }

  /* คิดใบสั่ง แล้วเลือกแบบที่ร้านเคยตัดก่อน เมื่อราคาใกล้กัน (เจ้าของสั่ง 16 ธ.ค. 69)
     เริ่มจากทางถูกสุดของเครื่องจัดผัง → มีแบบที่ร้านไม่เคยตัดอยู่ = หาทางที่เลี่ยงแบบนั้นได้ โดยของที่ขาดต้องไม่มากขึ้น
     ของที่ล้นต้องไม่มากขึ้น และแพงขึ้นไม่เกิน PREFER.pct % · เลี่ยงไม่ได้ = ใช้ทางถูกสุดเหมือนเดิม
     ยังไม่มีประวัติเลย = ไม่มีอะไรให้เทียบ ใช้ทางถูกสุด · แต่ละสีคิดแยกกันได้ จึงคิดซ้ำเฉพาะสีที่ใช้แบบนั้น ไม่เกิน PREFER.tries แบบ (มือถือไม่ค้าง)
     → ผลหน้าตาเดียวกับ computeOptions · res.pref = {more: แพงกว่าถูกสุดกี่สตางค์, less: เลี่ยงแบบใหม่ได้กี่แบบ} เมื่อเปลี่ยนทาง */
  const PREFER = { pct: 0.5, tries: 3 };
  function prefer(E, inp, uses) {
    const r0 = E.computeOptions(inp), b = (r0.options || [])[0];
    if (!b || !Object.keys(uses || {}).length) return r0;
    const fresh = op => Array.from(new Set(op.lines.map(l => l.pattern_id))).filter(id => !uses[id]);
    const ok = op => op.short_total <= b.short_total && op.violations <= b.violations && op.total_satang * 100 <= b.total_satang * (100 + PREFER.pct);
    const better = (x, y) => (fresh(x).length - fresh(y).length || x.total_satang - y.total_satang || x.excess_mm2 - y.excess_mm2) < 0;
    const top = list => list.filter(ok).reduce((m, x) => !m || better(x, m) ? x : m, null);
    const mix = lines => E.applyLines(lines.map(l => ({ pattern_id: l.pattern_id, color: l.color, sheets: l.sheets })), inp);
    let best = top(r0.options) || b, ban = new Set(), n = 0;
    const tried = new Set(), sheets = id => best.lines.reduce((s, l) => s + (l.pattern_id === id ? l.sheets : 0), 0);
    while (n < PREFER.tries) {                      // แบบที่ใช้น้อยแผ่นก่อน — แทนง่ายสุด
      const id = fresh(best).filter(x => !tried.has(x)).sort((x, y) => sheets(x) - sheets(y) || (x < y ? -1 : 1))[0];
      if (!id) break;
      tried.add(id); n++;
      const t = new Set(ban), cs = new Set(best.lines.filter(l => l.pattern_id === id).map(l => l.color)); t.add(id);
      const r = E.computeOptions(Object.assign({}, inp, { colors: inp.colors.filter(x => cs.has(x.key)), patterns: inp.patterns.filter(p => !t.has(p.id)) }));
      const c = top((r.options || []).map(op => mix(best.lines.filter(l => !cs.has(l.color)).concat(op.lines))));
      if (c && better(c, best)) { best = c; ban = t; }
    }
    if (best === b) return r0;
    /* คิดตัวเลขกับเหตุผลใหม่จากทะเบียนเต็ม (ตอนลองตัดบางแบบออก เหตุที่ขาดจะเพี้ยนเป็น "ไม่มีแบบตัด") แล้วจัดเป็นทางที่ 1 */
    const full = mix(best.lines), one = {};
    Object.keys(b).forEach(k => { one[k] = k in full ? full[k] : b[k]; });
    if (one.total_satang !== best.total_satang || one.short_total !== best.short_total) return r0;
    const key = op => JSON.stringify(op.lines.map(l => [l.pattern_id, l.color, l.sheets])), k1 = key(one);
    const options = [one].concat(r0.options.filter(op => key(op) !== k1)).slice(0, Math.max(2, r0.options.length)).map((op, i) => Object.assign({}, op, { rank: i + 1 }));
    options.forEach(op => { op.reasons = E.explain(op, inp, op.rank === 1 ? undefined : options[0]); op.summary = E.summarize(op, inp, op.rank === 1 ? undefined : options[0]); });
    return Object.assign({}, r0, { options, optimal_proven: false, pref: { more: one.total_satang - b.total_satang, less: fresh(b).length - fresh(one).length } });
  }

  /* ✨ หาแบบตัดเพิ่ม ให้ชิ้นที่ยังขาดสั่งได้ครบ (ไม่แตะฐานข้อมูล — คืนแบบที่เสนอให้คนดูก่อน)
     วิธี: ชิ้นที่ยังขาด 1 ขนาด + ขนาดที่ยังเติมได้ในสีเดียวกัน (เอาตัวที่รอบนี้ต้องเติมอยู่แล้วก่อน) → ให้เครื่องจัดผังลองทุกขนาดแผ่นที่มีราคา
           เก็บเฉพาะแบบที่ "ตัดจนครบแล้วชิ้นอื่นไม่ล้น" → คิดใบสั่งใหม่ · วนจนครบหรือหาเพิ่มไม่ได้
     E = GlassEngine · inp = ข้อมูลชุดเดียวกับที่ส่งให้ computeOptions · o = {fillers, rounds, qs, factory, calc: ตัวคิดใบที่หน้าเว็บใช้จริง, base: ทางที่ 1 ที่อยู่บนจอ}
     → {base:ทางที่ 1 เดิม|null, best:ทางที่ 1 เมื่อรวมแบบใหม่|null, res, patterns:[แบบใหม่ที่ใบสั่งใช้จริง], tried} */
  function suggest(E, inp, o) {
    o = Object.assign({ fillers: 7, rounds: 3, qs: [1, 2, 3, 4, 6], factory: '' }, o || {});
    const run = extra => E.computeOptions(Object.assign({}, inp, { patterns: inp.patterns.concat(extra) }));
    const over = inp.rules && inp.rules.over_pct != null ? inp.rules.over_pct : E.OPT_OVER_PCT;
    const P = new Map(inp.pieces.map(p => [String(p.id), p]));
    const have = new Map(inp.stock.map(s => [s.piece_id + '|' + s.color, Number(s.onhand) || 0]));
    const shut = new Set(inp.rules && inp.rules.skip_hard ? inp.stock.filter(s => s.skip === true).map(s => s.piece_id + '|' + s.color) : []);   // ปิดรอบนี้ = ห้ามติดมาในแบบใหม่ด้วย
    const cols = (inp.colors || []).filter(c => c.active !== false).map(c => c.key);
    const priced = new Set(inp.sheets.filter(r => r.active !== false && r.price_satang > 0).map(r => r.sheet_size_id + '|' + r.color));
    const sizes = inp.sizes.filter(s => s.active !== false && cols.some(c => priced.has(s.id + '|' + c)));
    // ช่องนี้รับเพิ่มได้อีกกี่ชิ้นก่อนชนเส้นหยุด (-1 = ไม่ใช้ชิ้นนี้ในสีนี้)
    const room = (id, c) => {
      const p = P.get(String(id)), lv = p && p.levels && p.levels[c];
      return lv && lv.max > 0 && lv.off !== true && !shut.has(id + '|' + c) ? E.capOfMax(lv.max, over) - (have.get(id + '|' + c) || 0) : -1;
    };
    const sigOf = (size_id, yl) => size_id + JSON.stringify(yl);
    const seen = new Set(inp.patterns.map(p => sigOf(p.sheet_size_id, E.patternYield(p.layout))));
    const shortOf = (op, r) => op ? op.uncovered : (r.needs || []).map(n => ({ piece_id: n.piece_id, color: n.color, need: n.need }));
    const sum = list => list.reduce((s, u) => s + (Number(u.need) || 0), 0);

    let res = run([]), best = res.options[0] || null, seq = 0;
    const fin = extra => o.calc(Object.assign({}, inp, { patterns: inp.patterns.concat(extra) }));
    const base = o.base || (o.calc ? fin([]).options[0] || null : best), added = [];
    for (let round = 0; round < o.rounds; round++) {
      const by = new Map();
      shortOf(best, res).forEach(u => { if (!by.has(u.piece_id)) by.set(u.piece_id, []); by.get(u.piece_id).push(u); });
      if (!by.size) break;
      const needNow = new Map((res.needs || []).map(n => [n.piece_id + '|' + n.color, n.need]));
      let got = 0;
      Array.from(by.keys()).sort((a, b) => sum(by.get(b)) - sum(by.get(a)) || (a < b ? -1 : 1)).forEach(id => {
        const me = P.get(String(id));
        if (!me) return;
        const need = new Map(by.get(id).map(u => [u.color, u.need]));
        const tryFor = cs => {
          const fill = inp.pieces.filter(p => p.active !== false && p.id !== id)
            .map(p => ({ p, r: Math.min.apply(null, cs.map(c => room(p.id, c))), n: cs.reduce((s, c) => s + (needNow.get(p.id + '|' + c) || 0), 0) }))
            .filter(x => x.r >= 2).sort((a, b) => b.n - a.n || b.r - a.r || (a.p.id < b.p.id ? -1 : 1)).slice(0, o.fillers).map(x => x.p);
          const row = (p, qty) => ({ piece_id: p.id, a_mm: p.a_mm, b_mm: p.b_mm, rotatable: p.rotatable !== false, qty });
          const out = [], dup = new Set();
          sizes.forEach(sz => {
            if (!cs.every(c => priced.has(sz.id + '|' + c))) return;
            o.qs.forEach(q => {
              const g = E.generatePatterns({ sheet: sz, pieces: [row(me, q)].concat(fill.map(p => row(p, 0))), registry: inp.pieces, rules: inp.rules }, { fill: true, max_results: 2 });
              (g.results || []).forEach(r => {
                const y = r.yield, n = (y.find(v => v.piece_id === id) || { qty: 0 }).qty, sig = sigOf(sz.id, y);
                if (!n || dup.has(sig) || seen.has(sig)) return;
                dup.add(sig);
                if (cs.every(c => { const k = Math.ceil(need.get(c) / n); return y.every(v => k * v.qty <= room(v.piece_id, c)); })) out.push({ sz, r, n, sig });
              });
            });
          });
          out.sort((a, b) => b.r.used_pct - a.r.used_pct || b.n - a.n || (a.sz.id < b.sz.id ? -1 : 1));
          return out[0] || null;
        };
        const keep = b => {
          seen.add(b.sig); got++; seq++;
          added.push({ id: 'NEW-' + seq, code: 'ใหม่' + seq, sheet_size_id: b.sz.id, layout: b.r.layout, yield: b.r.yield, used_pct: b.r.used_pct, active: true, factory: o.factory, for_piece: id });
        };
        const all = Array.from(need.keys()), hit = tryFor(all);
        if (hit) keep(hit);
        else if (all.length > 1) all.forEach(c => { const h = tryFor([c]); if (h) keep(h); });
      });
      if (!got) break;
      const r = run(added);
      if (!r.options[0]) break;
      res = r; best = r.options[0];
    }
    // เก็บเฉพาะแบบที่ใบใช้จริง แล้วคิดซ้ำด้วยชุดที่เหลือ — ตัวเลขที่บอกคนดูต้องเป็นเลขเดียวกับที่จะได้หลังเพิ่มแบบ
    let keep = added;
    for (let g = 0; g < 6 && best && keep.length; g++) {
      const use = new Set(best.lines.map(l => l.pattern_id)), less = keep.filter(p => use.has(p.id));
      if (less.length === keep.length) break;
      const r = run(less);
      if (!r.options[0]) break;
      keep = less; res = r; best = r.options[0];
    }
    // หน้าเว็บคิดด้วยตัวที่เลือกแบบที่ร้านเคยตัดก่อน → คิดรอบสุดท้ายด้วยตัวนั้น แบบใหม่ที่เลี่ยงได้ไม่ต้องเพิ่ม
    for (let g = 0; o.calc && g < 3 && best && keep.length; g++) {
      const r = fin(keep);
      if (!r.options[0]) break;
      res = r; best = r.options[0];
      const use = new Set(best.lines.map(l => l.pattern_id)), less = keep.filter(p => use.has(p.id));
      if (less.length === keep.length) break;
      keep = less;
    }
    return { base, best, res, patterns: best ? keep : [], tried: added.length };
  }

  const api = { DEFAULTS, LIMITS, WAIT_STATES, policy, groupOfFactory, parseCode, matcher, incomingOf, levelOf, sizeLabelOf, stateOf, build, applyLevels, suggest, usesOf, prefer, PREFER };
  root.GlassPlan = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
