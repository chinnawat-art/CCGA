/* ============================================================
   alu-cut-plan.js — ตัวจัดเส้นอลูมิเนียม (สั่งตัดโรงงานโมดูลาร่า)
   โจทย์: มีขนาดท่อนที่ต้องการ × จำนวน → จัดลงเส้นเต็มให้ใช้เส้นน้อยที่สุด และใช้แบบตัดน้อย
          (แบบตัดเดียวกันตัดซ้ำหลายเส้น = ช่างตั้งระยะครั้งเดียว)
   สูตรเนื้อที่ (ตรงกับแอปโมดูลาร่า calcCutPlan):  ใช้ = หัวเส้น + Σ ยาวท่อน + ใบตัด × จำนวนท่อน
       → 1 ท่อนกินที่ (ยาว + ใบตัด) · ที่ว่างต่อเส้น = ยาวเส้น − หัวเส้น
   หน่วย: มิลลิเมตรจำนวนเต็มทั้งหมด
   ไม่ใช้นาฬิกาหรือสุ่ม → ใส่ข้อมูลเดิมได้ผลเดิมทุกครั้งทุกเครื่อง

   เปิดใช้: เว็บ <script src="alu-cut-plan.js"></script> → window.AluCutPlan
            node const AluCutPlan = require('./alu-cut-plan.js')
   ============================================================ */
(function (root) {
  'use strict';

  const DEFAULTS = { trim: 50, kerf: 5 };
  const EPS = 1e-9;

  /* ---------- ตรวจ + รวมขนาดซ้ำ ---------- */
  function normDemand(list) {
    const m = new Map();
    for (const it of list || []) {
      const len = Math.round(Number(it && it.len));
      const qty = Math.round(Number(it && it.qty));
      if (!(len > 0) || !(qty > 0)) continue;
      m.set(len, (m.get(len) || 0) + qty);
    }
    return [...m.entries()].map(([len, qty]) => ({ len, qty })).sort((a, b) => b.len - a.len);
  }

  function lowerBound(sizes, need, cap) {
    let mat = 0;
    for (let i = 0; i < sizes.length; i++) mat += sizes[i].w * need[i];
    return Math.ceil(mat / cap - EPS);
  }

  /* ---------- กระเป๋าเป้แบบจำกัดจำนวน (DP ตามความยาว) ----------
     เลือกจำนวน a[i] ≤ bound[i] ให้ Σ w[i]·a[i] ≤ cap และ Σ val[i]·a[i] มากสุด
     แตกจำนวนเป็นก้อน 1,2,4,… เพื่อให้ DP เร็ว · เสมอกัน → เอาที่ยาวรวมมากกว่า (เศษน้อย) */
  function knapsack(w, val, bound, cap) {
    const parts = [];
    for (let i = 0; i < w.length; i++) {
      let b = Math.min(bound[i], Math.floor(cap / w[i]));
      for (let k = 1; b > 0; k <<= 1) {
        const t = Math.min(k, b);
        parts.push({ i, t, w: w[i] * t, v: val[i] * t });
        b -= t;
      }
    }
    const best = new Float64Array(cap + 1);
    const used = new Int32Array(cap + 1);
    const take = parts.map(() => new Uint8Array(cap + 1));
    for (let p = 0; p < parts.length; p++) {
      const pw = parts[p].w, pv = parts[p].v, tk = take[p];
      for (let c = cap; c >= pw; c--) {
        const nv = best[c - pw] + pv, nu = used[c - pw] + pw;
        if (nv > best[c] + EPS || (nv > best[c] - EPS && nu > used[c])) {
          best[c] = nv; used[c] = nu; tk[c] = 1;
        }
      }
    }
    const a = new Array(w.length).fill(0);
    let c = cap;
    for (let p = parts.length - 1; p >= 0; p--) {
      if (take[p][c]) { a[parts[p].i] += parts[p].t; c -= parts[p].w; }
    }
    let value = 0, usedLen = 0;
    for (let i = 0; i < w.length; i++) { value += val[i] * a[i]; usedLen += w[i] * a[i]; }
    return { a, value, used: usedLen };
  }

  /* ---------- LP หลัก: min Σx  s.t.  A x ≥ d , x ≥ 0 ----------
     แก้ผ่านโจทย์คู่ (dual): max d·y  s.t.  patternᵀy ≤ 1 , y ≥ 0  → เริ่มจาก y = 0 ได้ทันที ไม่ต้องหาจุดเริ่ม
     ค่า x ของแต่ละแบบตัด = ราคาเงาของแถวแบบตัดนั้นในตารางสุดท้าย */
  function solveMaster(pats, need) {
    const n = pats.length, m = need.length, cols = m + n;
    const T = [];
    for (let r = 0; r < n; r++) {
      const row = new Float64Array(cols + 1);
      for (let i = 0; i < m; i++) row[i] = pats[r][i];
      row[m + r] = 1;
      row[cols] = 1;
      T.push(row);
    }
    const z = new Float64Array(cols + 1);
    for (let i = 0; i < m; i++) z[i] = -need[i];
    const basis = [];
    for (let r = 0; r < n; r++) basis.push(m + r);
    for (let iter = 0; iter < 5000; iter++) {
      // Bland: คอลัมน์แรกที่ยังทำให้ดีขึ้นได้ (กันวนซ้ำตอนเสื่อม)
      let e = -1;
      for (let j = 0; j < cols; j++) if (z[j] < -1e-9) { e = j; break; }
      if (e < 0) break;
      let lv = -1, bestRatio = Infinity;
      for (let r = 0; r < n; r++) {
        const a = T[r][e];
        if (a > 1e-12) {
          const ratio = T[r][cols] / a;
          if (ratio < bestRatio - 1e-12 || (Math.abs(ratio - bestRatio) <= 1e-12 && basis[r] < basis[lv])) {
            bestRatio = ratio; lv = r;
          }
        }
      }
      if (lv < 0) break; // ไม่มีขอบเขต (ไม่ควรเกิด)
      const pr = T[lv], pv = pr[e];
      for (let j = 0; j <= cols; j++) pr[j] /= pv;
      for (let r = 0; r < n; r++) {
        if (r === lv) continue;
        const f = T[r][e];
        if (Math.abs(f) > 1e-15) { const row = T[r]; for (let j = 0; j <= cols; j++) row[j] -= f * pr[j]; }
      }
      const f = z[e];
      for (let j = 0; j <= cols; j++) z[j] -= f * pr[j];
      basis[lv] = e;
    }
    const y = new Array(m).fill(0);
    for (let r = 0; r < n; r++) if (basis[r] < m) y[basis[r]] = T[r][cols];
    const x = new Array(n);
    for (let r = 0; r < n; r++) x[r] = Math.max(0, z[m + r]);
    return { x, y, obj: z[cols] };
  }

  /* ---------- Column generation: หา LP ที่ดีที่สุดของความต้องการที่เหลือ ---------- */
  function columnGen(sizes, need, cap, seedPats) {
    const m = sizes.length, w = sizes.map(s => s.w);
    const key = a => a.join(',');
    const seen = new Set();
    const pats = [];
    const add = a => { const k = key(a); if (!seen.has(k) && a.some(v => v > 0)) { seen.add(k); pats.push(a.slice()); } };
    for (let i = 0; i < m; i++) {
      if (need[i] <= 0) continue;
      const a = new Array(m).fill(0);
      a[i] = Math.min(need[i], Math.floor(cap / w[i]));
      add(a);
    }
    for (const p of seedPats || []) if (p.every((v, i) => v <= Math.max(need[i], 0))) add(p);
    let lp;
    for (let it = 0; it < 300; it++) {
      lp = solveMaster(pats, need.map(v => Math.max(v, 0)));
      const kn = knapsack(w, lp.y, need.map(v => Math.max(v, 0)), cap);
      if (kn.value <= 1 + 1e-7) break;
      const before = pats.length;
      add(kn.a);
      if (pats.length === before) break;
    }
    return { pats, x: lp.x, obj: lp.obj };
  }

  /* ---------- วิธี A: LP + ปัดเศษทีละขั้น (เน้นเส้นน้อยสุด) ---------- */
  function solveByLP(sizes, need0, cap) {
    const m = sizes.length;
    const need = need0.slice();
    const out = [];
    let pool = [];
    for (let guard = 0; guard < 200 && need.some(v => v > 0); guard++) {
      const cg = columnGen(sizes, need, cap, pool);
      pool = cg.pats;
      let progressed = false;
      cg.pats.forEach((p, k) => {
        const t = Math.floor(cg.x[k] + 1e-7);
        if (t > 0) {
          out.push({ a: p.slice(), times: t });
          for (let i = 0; i < m; i++) need[i] -= p[i] * t;
          progressed = true;
        }
      });
      if (!progressed) {
        // ไม่มีแบบไหนเต็มเส้น → ใช้แบบที่ x มากสุด 1 เส้น (ปัดขึ้น)
        let k = 0;
        cg.x.forEach((v, j) => { if (v > cg.x[k] + 1e-12) k = j; });
        const p = cg.pats[k];
        out.push({ a: p.slice(), times: 1 });
        for (let i = 0; i < m; i++) need[i] -= p[i];
      }
    }
    return out;
  }

  /* ---------- วิธี B: ตั้งแบบเดียวตัดซ้ำให้มากที่สุด (เน้นแบบตัดน้อย · แบบที่คนจัดทำ) ----------
     ทุกรอบ: ลองความถี่ F จากมากไปน้อย หาแบบตัดที่ตัดซ้ำได้ F เส้นโดยไม่เกินที่ต้องการ และเศษไม่เกินเพดาน
     เพดานเศษค่อย ๆ ผ่อน (เศษน้อยมาก่อน) */
  const WASTE_STEPS = [0.004, 0.008, 0.015, 0.025, 0.04, 0.06, 0.1, 1];
  function solveBySHP(sizes, need0, cap, wasteSteps) {
    const m = sizes.length, w = sizes.map(s => s.w);
    const need = need0.slice();
    const out = [];
    for (let guard = 0; guard < 500 && need.some(v => v > 0); guard++) {
      const rem = need.map(v => Math.max(v, 0));
      const lb = lowerBound(sizes, rem, cap);
      let pick = null;
      // หางานสุดท้ายที่ใส่เส้นเดียวได้หมด
      if (lb <= 1) {
        const all = rem.reduce((s, v, i) => s + v * w[i], 0);
        if (all <= cap) pick = { a: rem.slice(), times: 1 };
      }
      for (const ws of (pick ? [] : (wasteSteps || WASTE_STEPS))) {
        const maxWaste = ws >= 1 ? cap : Math.floor(cap * ws);
        for (let F = lb; F >= 1 && !pick; F = F > 8 ? Math.floor(F * 0.85) : F - 1) {
          const bound = rem.map(v => Math.floor(v / F));
          if (!bound.some(v => v > 0)) continue;
          const kn = knapsack(w, w, bound, cap); // ให้ยาวรวมมากสุด = เศษน้อยสุด
          if (!kn.a.some(v => v > 0)) continue;
          if (cap - kn.used <= maxWaste) {
            let times = Infinity;
            kn.a.forEach((c, i) => { if (c > 0) times = Math.min(times, Math.floor(rem[i] / c)); });
            pick = { a: kn.a, times: Math.max(1, times) };
          }
        }
        if (pick) break;
      }
      if (!pick) break;
      out.push(pick);
      for (let i = 0; i < m; i++) need[i] -= pick.a[i] * pick.times;
    }
    return out;
  }

  /* ---------- วิธี C: รู้แล้วว่าใช้ได้ B เส้น → ค้นหาแบบตัดน้อยสุดที่ยังใช้ไม่เกิน B เส้น ----------
     ทุกขั้นเลือก "แบบตัด × จำนวนเส้น" จากผู้สมัคร (ตัดซ้ำได้มาก/แบบจากวิธี LP) แล้วไล่ลึกแบบตัดกิ่ง
     ตัดกิ่งเมื่อ เส้นที่ใช้แล้ว + เส้นขั้นต่ำของที่เหลือ > B หรือ จำนวนแบบ ≥ ดีที่สุดที่เจอ
     งบนับงาน (ไม่ใช้นาฬิกา) → ผลเหมือนเดิมทุกครั้ง */
  function solveByTarget(sizes, need0, cap, B, seedPats, budget) {
    const m = sizes.length, w = sizes.map(s => s.w);
    const knCache = new Map();
    const kn = bound => {
      const k = bound.join(',');
      if (!knCache.has(k)) knCache.set(k, knapsack(w, w, bound, cap));
      return knCache.get(k);
    };
    let work = 0, best = null;
    const path = [];
    const K = 4;
    function cands(rem, used) {
      const lb = lowerBound(sizes, rem, cap);
      const list = [], seen = new Set();
      const push = (a, t) => {
        if (!(t > 0) || !a.some(v => v > 0)) return;
        const k = a.join(',') + '|' + t;
        if (seen.has(k)) return;
        seen.add(k);
        const after = rem.map((v, i) => v - a[i] * t);
        const afterPos = after.map(v => Math.max(v, 0));
        const lbA = lowerBound(sizes, afterPos, cap);
        if (used + t + lbA > B) return;
        const waste = cap - a.reduce((s, c, i) => s + c * w[i], 0);
        list.push({ a, t, after: afterPos, waste });
      };
      // งานสุดท้ายใส่เส้นเดียวได้หมด
      if (rem.reduce((s, v, i) => s + v * w[i], 0) <= cap) push(rem.slice(), 1);
      const seenB = new Set();
      for (let F = lb; F >= 1; F = F > 8 ? Math.floor(F * 0.85) : F - 1) {
        const bound = rem.map(v => Math.floor(v / F));
        const bk = bound.join(',');
        if (seenB.has(bk) || !bound.some(v => v > 0)) continue;
        seenB.add(bk);
        work++;
        const r = kn(bound);
        let t = Infinity;
        r.a.forEach((c, i) => { if (c > 0) t = Math.min(t, Math.floor(rem[i] / c)); });
        if (t !== Infinity) push(r.a, t);
      }
      for (const p of seedPats || []) {
        if (!p.every((c, i) => c <= rem[i])) continue;
        let t = Infinity;
        p.forEach((c, i) => { if (c > 0) t = Math.min(t, Math.floor(rem[i] / c)); });
        if (t !== Infinity && t > 0) push(p, t);
      }
      // ตัดซ้ำได้หลายเส้นก่อน · เสมอกัน → เศษน้อยก่อน
      list.sort((x, y) => y.t - x.t || x.waste - y.waste);
      return list.slice(0, K);
    }
    function dfs(rem, used) {
      if (work > budget) return;
      if (!rem.some(v => v > 0)) {
        if (!best || path.length < best.length) best = path.map(p => ({ a: p.a.slice(), times: p.t }));
        return;
      }
      if (best && path.length + 1 >= best.length) return;
      for (const c of cands(rem, used)) {
        path.push(c);
        dfs(c.after, used + c.t);
        path.pop();
        if (work > budget) return;
      }
    }
    dfs(need0.map(v => Math.max(v, 0)), 0);
    return best;
  }

  /* ---------- 🎯 จัดให้ลงตัว (เจ้าของเคาะ 11/12/2569 · เคส AO-0007 P002 กล่องเรียบ ดำ) ----------
     ต่างจากเติมเศษ: เติมเศษใส่ได้แค่ในเศษของแบบเดิม · ตัวนี้รื้อแบบตัดใหม่ทั้งกลุ่ม
       จับคู่ขนาดในใบกับขนาดอื่นของเส้นเดียวกัน + ยอมตัดขนาดในใบเกินที่สั่ง (ไม่เกินเพดานที่ให้มา)
     โจทย์ (จำนวนเส้น B คงที่): เลือกจำนวนท่อน lo[i] ≤ ได้[i] ≤ hi[i] ที่จัดลง B เส้นได้ ให้เศษรวมน้อยสุด
       (B คงที่ → เศษน้อยสุด = ได้ของยาวรวมมากสุด) · เสมอ → แบบตัดน้อยกว่า
     วิธี: สร้างแบบตัดที่เต็มเส้น (ใส่ขนาดไหนเพิ่มไม่ได้แล้ว) แล้วลอง 3 ทาง เอาที่เศษน้อยสุด
       1) ค้นลึก: เรียงแบบเศษน้อยก่อน เลือกจำนวนเส้นของแต่ละแบบ (ตัดกิ่ง) — เก่งกับใบเล็ก
       2) LP: หาสัดส่วนแบบตัดที่ดีที่สุด ปัดลง แล้วค้นลึกเฉพาะไม่กี่เส้นที่เหลือ — เก่งกับใบใหญ่
       3) สำรอง: แบบปกติ + เติมที่ว่างทุกเส้น — หาได้เสมอ
       แบบไหนใช้แล้วเกินเพดาน → เอาขนาดที่เต็มเพดานออกจากแบบนั้นก่อนใช้ · งบนับงาน ไม่ใช้นาฬิกา → ผลเดิมทุกครั้ง */
  const FIT_GEN_NODES = 300000, FIT_TOP = 160, FIT_PER_SIZE = 12, FIT_BUDGET = 15000;
  function fitPatterns(w, cpb, cap, need, seeds) {
    const m = w.length, all = [], a = new Array(m).fill(0);
    let nodes = 0;
    (function rec(i, room) {
      if (++nodes > FIT_GEN_NODES) return;
      if (i === m) {
        for (let j = 0; j < m; j++) if (a[j] < cpb[j] && w[j] <= room) return;   // ยังใส่เพิ่มได้ = ไม่เต็ม
        if (a.some(v => v > 0)) all.push({ a: a.slice(), waste: room });
        return;
      }
      for (let c = Math.min(cpb[i], Math.floor(room / w[i])); c >= 0; c--) {
        a[i] = c;
        rec(i + 1, room - c * w[i]);
        if (nodes > FIT_GEN_NODES) break;
      }
      a[i] = 0;
    })(0, cap);
    const key = p => p.a.join(',');
    const cmp = (p, q) => p.waste - q.waste || q.a.reduce((s, v) => s + v, 0) - p.a.reduce((s, v) => s + v, 0) || (key(p) < key(q) ? -1 : key(p) > key(q) ? 1 : 0);
    all.sort(cmp);
    const pick = new Map();
    all.slice(0, FIT_TOP).forEach(p => pick.set(key(p), p));
    for (let i = 0; i < m; i++) if (need[i] > 0) all.filter(p => p.a[i] > 0).slice(0, FIT_PER_SIZE).forEach(p => pick.set(key(p), p));
    for (const s of seeds || []) {
      const used = s.reduce((t, c, i) => t + c * w[i], 0);
      if (used <= cap && s.some(v => v > 0)) pick.set(s.join(','), { a: s.slice(), waste: cap - used });
    }
    return [...pick.values()].sort(cmp);
  }
  function fitFixed(w, lo, hi, cap, B, pats, budget) {
    const m = w.length, k = pats.length;
    const suf = new Array(k + 1);
    suf[k] = new Array(m).fill(0);
    for (let j = k - 1; j >= 0; j--) suf[j] = suf[j + 1].map((v, i) => Math.max(v, pats[j].a[i]));
    const prod = new Array(m).fill(0), chosen = [];
    let best = null, work = 0;
    (function dfs(j, left, waste) {
      if (++work > budget) return;
      let needLen = 0;
      for (let i = 0; i < m; i++) {
        const r = lo[i] - prod[i];
        if (r > 0) { if (left * suf[j][i] < r) return; needLen += r * w[i]; }
      }
      if (needLen > left * cap) return;
      if (left === 0) {
        if (!best || waste < best.waste || (waste === best.waste && chosen.length < best.raw.length))
          best = { waste, raw: chosen.map(c => ({ a: c.a.slice(), times: c.t })) };
        return;
      }
      if (j >= k) return;
      const lb = waste + left * pats[j].waste;
      if (best && (lb > best.waste || (lb === best.waste && chosen.length + 1 >= best.raw.length))) return;
      const a = pats[j].a.map((c, i) => Math.min(c, hi[i] - prod[i]));
      let used = 0, maxT = left;
      for (let i = 0; i < m; i++) if (a[i] > 0) { used += a[i] * w[i]; maxT = Math.min(maxT, Math.floor((hi[i] - prod[i]) / a[i])); }
      if (used > 0) {
        for (let t = maxT; t >= 1; t--) {
          for (let i = 0; i < m; i++) prod[i] += a[i] * t;
          chosen.push({ a, t });
          dfs(j + 1, left - t, waste + t * (cap - used));
          chosen.pop();
          for (let i = 0; i < m; i++) prod[i] -= a[i] * t;
          if (work > budget) return;
        }
      }
      dfs(j + 1, left, waste);
    })(0, B, 0);
    return best;
  }
  // ตั้งโจทย์จาก input → ขนาด (ยาวก่อน) + lo/hi + แบบตัด
  function fitSetup(opt) {
    const barLen = Math.round(Number(opt.barLen)), cap = barLen - opt.trim, errors = [];
    if (!(barLen > 0)) errors.push('ไม่มีความยาวเส้น');
    const lo = new Map(), hi = new Map();
    for (const d of opt.demand || []) {
      const len = Math.round(Number(d && d.len)), q = Math.round(Number(d && d.qty)), more = Math.max(0, Math.round(Number(d && d.more) || 0));
      if (!(len > 0) || !(q > 0)) continue;
      lo.set(len, (lo.get(len) || 0) + q);
      hi.set(len, (hi.get(len) || 0) + q + more);
    }
    if (!lo.size) errors.push('ไม่มีขนาดที่ต้องตัด');
    for (const f of opt.extras || []) {
      const len = Math.round(Number(f && f.len)), mx = Math.round(Number(f && f.max));
      if (!(len > 0) || !(mx > 0) || lo.has(len) || len + opt.kerf > cap) continue;
      hi.set(len, (hi.get(len) || 0) + mx);
    }
    for (const len of lo.keys()) if (len + opt.kerf > cap) errors.push(`ท่อน ${len} มม. ยาวเกินเส้น (ใส่ได้ไม่เกิน ${cap - opt.kerf} มม.)`);
    if (errors.length) return { errors };
    const lens = [...hi.keys()].sort((a, b) => b - a);
    const sizes = lens.map(len => ({ len, w: len + opt.kerf }));
    const w = sizes.map(s => s.w);
    const L = lens.map(len => lo.get(len) || 0), H = lens.map(len => hi.get(len));
    return { barLen, cap, sizes, w, lo: L, hi: H, errors: [] };
  }
  /* LP ทั่วไป (2 ขั้น · Bland กันวน): max c·x  s.t. แถว {a, op:'<='|'>='|'=', b≥0} , x ≥ 0 → x หรือ null (ไม่มีทาง) */
  function lpMax(c, rows) {
    const n = c.length, m = rows.length;
    let ns = 0, na = 0;
    const sCol = rows.map(r => r.op === '=' ? -1 : n + ns++);
    const aCol = rows.map(r => r.op === '<=' ? -1 : n + ns + na++);
    const N = n + ns + na, A0 = n + ns;
    const T = rows.map((r, i) => {
      const row = new Float64Array(N + 1);
      for (let j = 0; j < n; j++) row[j] = r.a[j];
      if (sCol[i] >= 0) row[sCol[i]] = r.op === '<=' ? 1 : -1;
      if (aCol[i] >= 0) row[aCol[i]] = 1;
      row[N] = r.b;
      return row;
    });
    const basis = rows.map((r, i) => aCol[i] >= 0 ? aCol[i] : sCol[i]);
    function pivot(lv, e, d) {
      const pr = T[lv], pv = pr[e];
      for (let j = 0; j <= N; j++) pr[j] /= pv;
      for (let r = 0; r < m; r++) {
        if (r === lv) continue;
        const f = T[r][e];
        if (Math.abs(f) > 1e-15) { const row = T[r]; for (let j = 0; j <= N; j++) row[j] -= f * pr[j]; }
      }
      if (d) { const f = d[e]; if (f) for (let j = 0; j <= N; j++) d[j] -= f * pr[j]; }
      basis[lv] = e;
    }
    function run(cost, colEnd) {
      const d = new Float64Array(N + 1);
      for (let j = 0; j <= N; j++) {
        let s = 0;
        for (let r = 0; r < m; r++) { const cb = cost[basis[r]]; if (cb) s += cb * T[r][j]; }
        d[j] = s - (j < N ? cost[j] : 0);
      }
      for (let it = 0; it < 20000; it++) {
        let e = -1;
        for (let j = 0; j < colEnd; j++) if (d[j] < -1e-9) { e = j; break; }
        if (e < 0) return d;
        let lv = -1, best = Infinity;
        for (let r = 0; r < m; r++) {
          const a = T[r][e];
          if (a > 1e-9) {
            const ratio = T[r][N] / a;
            if (ratio < best - 1e-12 || (Math.abs(ratio - best) <= 1e-12 && basis[r] < basis[lv])) { best = ratio; lv = r; }
          }
        }
        if (lv < 0) return null;
        pivot(lv, e, d);
      }
      return d;
    }
    if (na) {
      const c1 = new Float64Array(N);
      for (let j = A0; j < N; j++) c1[j] = -1;
      const d1 = run(c1, N);
      if (!d1 || d1[N] < -1e-6) return null;
      for (let r = 0; r < m; r++) if (basis[r] >= A0) {
        let e = -1;
        for (let j = 0; j < A0; j++) if (Math.abs(T[r][j]) > 1e-9) { e = j; break; }
        if (e >= 0) pivot(r, e, null);
      }
    }
    const c2 = new Float64Array(N);
    for (let j = 0; j < n; j++) c2[j] = c[j];
    if (!run(c2, A0)) return null;
    const x = new Float64Array(n);
    for (let r = 0; r < m; r++) if (basis[r] < n) x[basis[r]] = Math.max(0, T[r][N]);
    return x;
  }
  // ทาง LP: หาสัดส่วนแบบตัดที่ได้ของยาวรวมมากสุดใน B เส้น → ปัดลง → ส่วนที่เหลือ (ไม่กี่เส้น) ค้นละเอียด
  function fitLP(S, B, pats, budget) {
    const m = S.w.length, rows = [{ a: pats.map(() => 1), op: '<=', b: B }];
    for (let i = 0; i < m; i++) {
      const col = pats.map(p => p.a[i]);
      if (S.lo[i] > 0) rows.push({ a: col, op: '>=', b: S.lo[i] });
      rows.push({ a: col, op: '<=', b: S.hi[i] });
    }
    const x = lpMax(pats.map(p => S.cap - p.waste), rows);
    if (!x) return null;
    const raw = [], prod = new Array(m).fill(0);
    let used = 0;
    x.forEach((v, k) => {
      const t = Math.floor(v + 1e-7);
      if (t > 0) { raw.push({ a: pats[k].a.slice(), times: t }); used += t; pats[k].a.forEach((c, i) => { prod[i] += c * t; }); }
    });
    for (let back = 0; back < 6; back++) {
      const R = B - used, lo2 = S.lo.map((v, i) => Math.max(0, v - prod[i])), hi2 = S.hi.map((v, i) => v - prod[i]);
      if (R === 0 && !lo2.some(v => v > 0)) return raw;
      if (R > 0) {
        const res = fitFixed(S.w, lo2, hi2, S.cap, R, pats, Math.ceil(budget / 3));
        if (res) return raw.concat(res.raw);
      }
      // ส่วนที่เหลือจัดไม่ลง → ถอยแบบที่ใช้มากสุดออก 1 เส้น แล้วลองใหม่
      let k = -1;
      raw.forEach((r, j) => { if (r.times > 0 && (k < 0 || r.times > raw[k].times)) k = j; });
      if (k < 0) return null;
      raw[k].times--; used--;
      raw[k].a.forEach((c, i) => { prod[i] -= c; });
    }
    return null;
  }
  // ทางสำรอง (หาได้เสมอถ้าแบบปกติใช้ ≤ B เส้น): แบบปกติ + เส้นว่างที่เพิ่ม → เติมที่ว่างทุกเส้นด้วยขนาดที่ยังไม่เต็มเพดาน (ที่ว่างมากเติมก่อน)
  function fitGreedy(S, B, seedRaw) {
    const m = S.w.length, prod = new Array(m).fill(0), groups = seedRaw.map(r => ({ a: r.a.slice(), times: r.times }));
    const n = groups.reduce((s, g) => s + g.times, 0);
    if (n > B) return null;
    if (B > n) groups.push({ a: new Array(m).fill(0), times: B - n });
    groups.forEach(g => g.a.forEach((c, i) => { prod[i] += c * g.times; }));
    if (prod.some((v, i) => v < S.lo[i])) return null;
    const room = a => S.cap - a.reduce((s, c, i) => s + c * S.w[i], 0);
    groups.sort((g, h) => room(h.a) - room(g.a));
    const out = [];
    for (const g of groups) {
      let T = g.times;
      while (T > 0) {
        const rm = room(g.a);
        const kn = knapsack(S.w, S.w, S.w.map((w, i) => Math.max(0, Math.min(Math.floor(rm / w), S.hi[i] - prod[i]))), rm);
        let q = T;
        kn.a.forEach((c, i) => { if (c > 0) q = Math.min(q, Math.floor((S.hi[i] - prod[i]) / c)); });
        const a = g.a.map((c, i) => c + kn.a[i]);
        if (!a.some(v => v > 0)) return null;   // เส้นว่าง = ใช้เส้นน้อยกว่านี้ดีกว่า
        kn.a.forEach((c, i) => { prod[i] += c * q; });
        out.push({ a, times: q });
        T -= q;
      }
    }
    return out;
  }
  function rawWaste(S, raw) { return raw.reduce((s, r) => s + r.times * (S.cap - r.a.reduce((t, c, i) => t + c * S.w[i], 0)), 0); }
  function fitSolve(S, B, P, opt, method) {
    const budget = opt.budget || FIT_BUDGET, cands = [];
    const d = fitFixed(S.w, S.lo, S.hi, S.cap, B, P.pats, budget);
    if (d) cands.push(d.raw);
    const l = fitLP(S, B, P.pats, budget);
    if (l) cands.push(l);
    for (const sr of P.seedRaws) { const g = fitGreedy(S, B, sr); if (g) cands.push(g); }
    let best = null;
    for (const raw of cands) {
      const r = summarize(S.sizes, S.lo, S.cap, raw, S.barLen, opt);
      if (!r.ok || r.bars !== B || !S.sizes.every((s, i) => r.patterns.reduce((t, p) => t + p.bars * ((p.cuts.find(c => c.len === s.len) || {}).count || 0), 0) <= S.hi[i])) continue;
      if (!best || r.wasteMm < best.wasteMm || (r.wasteMm === best.wasteMm && r.patternCount < best.patternCount)) best = r;
    }
    return best ? Object.assign(best, { method }) : null;
  }
  /* fit({ barLen, trim?, kerf?, demand:[{len, qty, more?}], extras:[{len, max}], bars })
       demand.more = ขนาดในใบ ตัดเกินที่สั่งได้อีกกี่ท่อน · extras = ขนาดอื่นของเส้นเดียวกัน ไม่เกิน max ท่อน
     fitOptions(เหมือนกัน ไม่ต้องใส่ bars) → { ok, base(แบบปกติ), same(เส้นเท่าเดิม), plus1(+1 เส้น), best(เศษน้อยสุด) }
       ทางที่ไม่ดีกว่าแบบปกติ/ทางก่อนหน้า = null */
  function fitPrep(input) {
    const opt = Object.assign({}, DEFAULTS, input || {});
    const S = fitSetup(opt);
    if (S.errors.length) return { opt, S, errors: S.errors };
    const base = plan({ barLen: S.barLen, trim: opt.trim, kerf: opt.kerf, demand: S.sizes.map((s, i) => ({ len: s.len, qty: S.lo[i] })).filter(d => d.qty > 0) });
    if (!base.ok) return { opt, S, errors: base.errors || ['จัดเส้นไม่ได้'] };
    const toA = p => S.sizes.map(s => { const c = p.cuts.find(x => x.len === s.len); return c ? c.count : 0; });
    const seeds = base.patterns.map(toA);
    const seedRaws = [base].concat(base.alternatives || []).map(r => r.patterns.map(p => ({ a: toA(p), times: p.bars })));
    const cpb = S.w.map((w, i) => Math.min(S.hi[i], Math.floor(S.cap / w)));
    return { opt, S, base, pats: fitPatterns(S.w, cpb, S.cap, S.lo, seeds), seedRaws, errors: [] };
  }
  function fit(input) {
    const P = fitPrep(input);
    if (P.errors.length) return { ok: false, errors: P.errors };
    const B = Math.round(Number(P.opt.bars)) || P.base.bars;
    return fitSolve(P.S, B, P, P.opt, 'จัดให้ลงตัว') || { ok: false, errors: ['จัดลง ' + B + ' เส้นไม่ได้'] };
  }
  // current = ผลที่หน้าเว็บโชว์อยู่ (เช่น แบบปกติ+เติมเศษ) ใช้เทียบว่า "เส้นเท่าเดิม" ดีขึ้นจริงไหม · ไม่ใส่ = เทียบแบบปกติ
  //   เศษน้อยสุด: ลองเพิ่มเส้นได้ถึง 2 เท่า (ไม่เกิน +FIT_MORE_BARS) → เอา % เศษต่ำสุด · เสมอ → เส้นน้อยกว่า
  const FIT_MORE_BARS = 12;
  function fitOptions(input) {
    const P = fitPrep(input);
    if (P.errors.length) return { ok: false, errors: P.errors };
    const { S, base, opt } = P, B0 = base.bars, cur = (input && input.current) || base;
    const same = fitSolve(S, B0, P, opt, 'เส้นเท่าเดิม');
    const plus1 = fitSolve(S, B0 + 1, P, opt, '+1 เส้น');
    const mat = S.w.reduce((t, w, i) => t + w * S.hi[i], 0);
    const bMax = Math.min(B0 * 2, B0 + FIT_MORE_BARS, Math.max(B0, Math.ceil(mat / S.cap)));
    let best = null;
    for (let B = B0; B <= bMax; B++) {
      const r = B === B0 ? same : B === B0 + 1 ? plus1 : fitSolve(S, B, P, opt, 'เศษน้อยสุด');
      if (r && (!best || r.wastePct < best.wastePct)) best = r;
    }
    const out = { ok: true, base, same: null, plus1: null, best: null };
    if (same && (same.wasteMm < cur.wasteMm || (same.wasteMm === cur.wasteMm && same.patternCount < cur.patternCount))) out.same = same;
    const floor0 = Math.min(cur.wastePct, out.same ? out.same.wastePct : Infinity);
    if (plus1 && plus1.wastePct < floor0) out.plus1 = plus1;
    if (best && best.bars > B0 + 1 && best.wastePct < Math.min(floor0, out.plus1 ? out.plus1.wastePct : Infinity))
      out.best = Object.assign({}, best, { method: 'เศษน้อยสุด' });
    return out;
  }
  /* fitAuto(เหมือน fitOptions + current) → { ok, base, same, plus1, minGain } · ใช้จัดให้ลงตัวอัตโนมัติ (ไม่คิดทางเศษน้อยสุด → เร็วกว่า)
       same  = เส้นเท่าเดิม ได้ท่อนเพิ่ม เศษ % ลดจากแบบที่โชว์อยู่ อย่างน้อย sameGain จุด (ปกติ 0.5 · ห้องทดสอบเสนอ 11/12 ดีขึ้นนิดเดียวไม่จัด) · ไม่ถึง = null
       plus1 = +1 เส้น เศษ % ลดจากทางที่ไม่เพิ่มเส้น (ปกติ/เส้นเท่าเดิม ที่น้อยกว่า แม้เส้นเท่าเดิมไม่ถึงเกณฑ์) อย่างน้อย minGain จุด (ปกติ 1) · ไม่ถึง = null
       หน้าเว็บตัดสินเองว่าเส้นเต็มที่โรงงานพอให้เพิ่มเส้นไหม */
  const FIT_MIN_GAIN = 1, FIT_SAME_GAIN = 0.5;
  function fitAuto(input) {
    const P = fitPrep(input);
    if (P.errors.length) return { ok: false, errors: P.errors };
    const { S, base, opt } = P, B0 = base.bars, cur = (input && input.current) || base;
    const nv = (v, d) => v != null && v !== '' && isFinite(Number(v)) ? Number(v) : d;
    const gain = nv(input && input.minGain, FIT_MIN_GAIN), sGain = nv(input && input.sameGain, FIT_SAME_GAIN);
    const same = fitSolve(S, B0, P, opt, 'เส้นเท่าเดิม');
    const plus1 = fitSolve(S, B0 + 1, P, opt, '+1 เส้น');
    const out = { ok: true, base, same: null, plus1: null, minGain: gain, sameGain: sGain };
    const better = !!same && (same.wasteMm < cur.wasteMm || (same.wasteMm === cur.wasteMm && same.patternCount < cur.patternCount));
    if (better && same.wastePct <= cur.wastePct - sGain + 1e-9) out.same = same;
    const floor0 = Math.min(cur.wastePct, better ? same.wastePct : Infinity);
    if (plus1 && plus1.wastePct <= floor0 - gain + 1e-9) out.plus1 = plus1;
    return out;
  }

  /* fitBundle(เหมือน fit + bars + bundle) → ตัดแบบเดียวทั้งมัด (เจ้าของ 14/12/2569: มัด 8 เส้นไม่ต้องแยกแบบ 5 เส้น + 3 เส้น)
       ทุกเส้นในมัดเดียวกันตัดเหมือนกัน → แบบตัดแต่ละแบบใช้เส้นเป็นทวีคูณของมัด (หลายมัด = แต่ละมัดเลือกแบบของตัวเอง)
       = โจทย์ย่อ: 1 "เส้น" ของโจทย์ย่อ = 1 มัด · ต่ำสุด ceil(ที่สั่ง ÷ มัด) · สูงสุด floor(เพดาน ÷ มัด)
       bars ต้องเป็นมัดเต็มพอดี · ทำไม่ได้ = { ok:false } · ขนาดในใบอาจได้เกินที่สั่ง (ไม่เกินเพดาน more) → extra */
  function fitBundle(input) {
    const opt = Object.assign({}, DEFAULTS, input || {});
    const b = Math.round(Number(opt.bundle)) || 0, B = Math.round(Number(opt.bars)) || 0;
    if (!(b > 1) || !(B >= b) || B % b) return { ok: false, errors: ['จำนวนเส้นไม่เป็นมัดเต็ม'] };
    const need = new Map(), hiM = new Map();
    for (const d of opt.demand || []) {
      const len = Math.round(Number(d && d.len)), q = Math.round(Number(d && d.qty)), more = Math.max(0, Math.round(Number(d && d.more) || 0));
      if (!(len > 0) || !(q > 0)) continue;
      need.set(len, (need.get(len) || 0) + q);
      hiM.set(len, (hiM.get(len) || 0) + q + more);
    }
    if (!need.size) return { ok: false, errors: ['ไม่มีขนาดที่ต้องตัด'] };
    const dem = [];
    for (const [len, q] of need) {
      const lo = Math.ceil(q / b), hi = Math.floor(hiM.get(len) / b);
      if (hi < lo) return { ok: false, errors: ['ท่อน ' + len + ' มม. ตัดเท่ากันทุกเส้นในมัดแล้วเกินเพดาน'] };
      dem.push({ len, qty: lo, more: hi - lo });
    }
    const ex = (opt.extras || []).map(e => ({ len: e && e.len, max: Math.floor((Math.round(Number(e && e.max)) || 0) / b) })).filter(e => e.max > 0);
    const r = fit(Object.assign({}, opt, { bars: B / b, demand: dem, extras: ex }));
    if (!r || !r.ok) return { ok: false, errors: (r && r.errors) || ['ตัดแบบเดียวทั้งมัดไม่ได้'] };
    const patterns = r.patterns.map(p => Object.assign({}, p, { bars: p.bars * b }));
    const made = new Map();
    let wasteMm = 0;
    patterns.forEach(p => { wasteMm += p.wasteMm * p.bars; p.cuts.forEach(c => made.set(c.len, (made.get(c.len) || 0) + c.count * p.bars)); });
    const extra = [...made].map(([len, n]) => ({ len, count: n - (need.get(len) || 0) })).filter(x => x.count > 0).sort((x, y) => y.len - x.len);
    return {
      barLen: r.barLen, trim: r.trim, kerf: r.kerf, bars: B, patternCount: patterns.length, patterns,
      wasteMm, wastePct: Math.round(wasteMm / (B * r.barLen) * 1000) / 10, extra,
      ok: [...need].every(([len, q]) => (made.get(len) || 0) >= q), method: 'แบบเดียวทั้งมัด', bundle: b,
    };
  }

  /* ---------- รวมแบบตัดซ้ำ + สรุปผล ---------- */
  function summarize(sizes, need0, cap, raw, barLen, opt) {
    const m = sizes.length;
    const byKey = new Map();
    for (const r of raw) {
      const k = r.a.join(',');
      if (byKey.has(k)) byKey.get(k).times += r.times; else byKey.set(k, { a: r.a.slice(), times: r.times });
    }
    const made = new Array(m).fill(0);
    let bars = 0, wasteMm = 0;
    const patterns = [];
    for (const p of byKey.values()) {
      const used = p.a.reduce((s, c, i) => s + c * sizes[i].w, 0);
      const waste = cap - used;
      bars += p.times; wasteMm += waste * p.times;
      p.a.forEach((c, i) => { made[i] += c * p.times; });
      patterns.push({
        bars: p.times,
        cuts: p.a.map((c, i) => ({ len: sizes[i].len, count: c })).filter(x => x.count > 0),
        pieces: p.a.reduce((s, c) => s + c, 0),
        wasteMm: waste,
      });
    }
    patterns.sort((a, b) => b.bars - a.bars || a.wasteMm - b.wasteMm);
    const extra = sizes.map((s, i) => ({ len: s.len, count: made[i] - need0[i] })).filter(x => x.count > 0);
    return {
      barLen, trim: opt.trim, kerf: opt.kerf,
      bars, patternCount: patterns.length, patterns,
      wasteMm, wastePct: bars ? Math.round(wasteMm / (bars * barLen) * 1000) / 10 : 0,
      extra,
      ok: made.every((v, i) => v >= need0[i]),
    };
  }

  /* ---------- ทางเข้าหลัก ----------
     plan({ barLen, trim?, kerf?, fill?, fillers?:[{len, max, pri?, first?}], demand:[{len, qty}] })   fill = เติมเศษเป็นท่อนเพิ่ม (ไม่เพิ่มเส้น)
       fillers = ขนาดอื่นที่ยอมให้ตัดจากเศษได้ (ใช้เมื่อ fill เปิด · ไม่เกิน max ท่อน · ไม่นับเป็นของที่ต้องได้)
                 pri   = ชั้น 0–2 (สูงได้ที่ก่อนเสมอ) · ไม่ใส่ = 0 · ขนาดเดียวกันใส่หลายรายการต่างชั้นได้
                 first = ใน max นั้น กี่ท่อนอยู่ชั้นสูงขึ้น 1 (แบบเก่า) · ไม่ใส่ = 0 = ทุกท่อนเท่ากัน (แบบเดิม)
     → { ok, bars, lowerBound, patternCount, patterns:[{bars, cuts:[{len,count}], pieces, wasteMm}], wastePct, extra, method, errors } */
  function plan(input) {
    const opt = Object.assign({}, DEFAULTS, input || {});
    const barLen = Math.round(Number(opt.barLen));
    const errors = [];
    if (!(barLen > 0)) errors.push('ไม่มีความยาวเส้น');
    const cap = barLen - opt.trim;
    const dem = normDemand(opt.demand);
    if (!dem.length) errors.push('ไม่มีขนาดที่ต้องตัด');
    for (const d of dem) if (d.len + opt.kerf > cap) errors.push(`ท่อน ${d.len} มม. ยาวเกินเส้น (ใส่ได้ไม่เกิน ${cap - opt.kerf} มม.)`);
    if (errors.length) return { ok: false, errors };
    const sizes = dem.map(d => ({ len: d.len, w: d.len + opt.kerf }));
    const need = dem.map(d => d.qty);
    const lb = lowerBound(sizes, need, cap);
    const cands = [];
    const lpRaw = solveByLP(sizes, need, cap);
    const lpRes = Object.assign(summarize(sizes, need, cap, lpRaw, barLen, opt), { method: 'เส้นน้อยสุด' });
    cands.push(lpRes);
    cands.push(Object.assign(summarize(sizes, need, cap, solveBySHP(sizes, need, cap), barLen, opt), { method: 'ตัดซ้ำมากสุด' }));
    const seeds = lpRaw.map(r => r.a);
    const tgt = solveByTarget(sizes, need, cap, lpRes.bars, seeds, opt.budget || 400);
    if (tgt) cands.push(Object.assign(summarize(sizes, need, cap, tgt, barLen, opt), { method: 'เส้นน้อยสุด+แบบน้อย' }));
    const okc = cands.filter(c => c.ok);
    okc.sort((a, b) => a.bars - b.bars || a.patternCount - b.patternCount || a.wasteMm - b.wasteMm);
    let best = okc[0];
    // เติมเศษ: ลองเติมทุกวิธีที่ใช้เส้นน้อยสุดเท่ากัน แล้วค่อยเลือก (11/12/2569)
    //   เดิมเลือกวิธีก่อนแล้วค่อยเติม → วิธีที่แบบตัดน้อยกว่าแต่เศษเติมไม่ได้ชนะ (P002 ได้ 1512 เพิ่ม 0 แทน +2)
    //   เส้นเท่ากัน → ได้ของมากกว่า (เศษน้อยกว่า) ก่อน · เสมอ → แบบตัดน้อยกว่า
    if (opt.fill) {
      let bf = null;
      for (const c of okc) {
        if (c.bars !== okc[0].bars) continue;
        const f = fillPlan(c);
        if (!bf || f.wasteMm < bf.wasteMm || (f.wasteMm === bf.wasteMm && f.patternCount < bf.patternCount)) bf = f;
      }
      best = bf;
    }
    return Object.assign({}, best, { lowerBound: lb, errors: [], alternatives: okc.filter(c => c !== okc[0]) });
    // เติมเศษ: เศษที่ยังยาวพอ → ตัดเป็นท่อนเพิ่ม (ไม่เพิ่มเส้น · ได้ของเกินที่สั่ง)
    //   ขั้น 1 ขนาดในใบเดียวกัน (ไม่จำกัดจำนวน · เหมือนเดิม)
    //   ขั้น 2 ที่ยังเหลือ → ขนาดอื่นของเส้นเดียวกัน (fillers: [{len, max, pri}]) ไม่เกิน max ท่อนรวมทั้งใบ
    //     โควต้าแยกชั้น: ชั้นสูง (เช่น ใกล้หมด) ได้ที่ก่อนเสมอ · ชั้นต่ำลงมาเติมที่ว่างที่ยังเหลือ
    //   เศษยาวสุดได้เลือกก่อน · ถ้าขนาดอื่นหมดโควต้ากลางแบบ → แยกแบบนั้นเป็น 2 แบบ (ส่วนที่ได้เติม / ส่วนที่ไม่ได้)
    function fillPlan(best) {
      const PMAX = 2;
      const inOrder = new Set(sizes.map(s => s.len)), fm = new Map();   // ยาว → Map(ชั้น → ท่อน)
      const addQ = (len, pri, n) => { if (!fm.has(len)) fm.set(len, new Map()); const t = fm.get(len); t.set(pri, (t.get(pri) || 0) + n); };
      for (const f of opt.fillers || []) {
        const len = Math.round(Number(f && f.len)), mx = Math.round(Number(f && f.max));
        if (!(len > 0) || !(mx > 0) || inOrder.has(len) || len + opt.kerf > cap) continue;
        const pri = Math.min(PMAX, Math.max(0, Math.round(Number(f && f.pri) || 0)));
        const fst = Math.min(mx, Math.max(0, Math.round(Number(f && f.first) || 0)));
        if (fst > 0) addQ(len, Math.min(PMAX, pri + 1), fst);
        if (mx - fst > 0) addQ(len, pri, mx - fst);
      }
      const fl = [...fm.keys()].sort((a, b) => b - a);
      const all = sizes.concat(fl.map(len => ({ len, w: len + opt.kerf })));
      const n0 = sizes.length, need2 = need.concat(fl.map(() => 0));
      const W = all.map(s => s.w), raw = [];
      // กระเป๋าขั้น 2: ของ = ขนาด × ชั้น (ชั้นสูงก่อน แล้วยาวก่อน) · ค่า = ยาว × M^ชั้น (M > ที่ว่างเต็มเส้น)
      //   → เลือกให้ชั้นสูงได้ยาวรวมมากสุดก่อนเสมอ แล้วค่อยชั้นถัดไป · ตัวเลขไม่เกิน ~1e13 ยังแม่นใน Float64
      const M = cap + 2, items = [];
      fl.forEach((len, k) => fm.get(len).forEach((n, pri) => items.push({ slot: n0 + k, pri, len, w: W[n0 + k], left: n })));
      items.sort((a, b) => b.pri - a.pri || b.len - a.len);
      const FW = items.map(x => x.w), FV = items.map(x => x.w * Math.pow(M, x.pri));
      const fminW = items.length ? Math.min(...FW) : Infinity;
      const pats = best.patterns.slice().sort((a, b) => b.wasteMm - a.wasteMm || b.bars - a.bars);
      for (const p of pats) {
        const base = all.map(s => { const c = p.cuts.find(x => x.len === s.len); return c ? c.count : 0; });
        let room = cap - base.reduce((s, c, i) => s + c * W[i], 0);
        if (room >= Math.min(...W.slice(0, n0))) {
          const k1 = knapsack(W, W, W.map((w, i) => i < n0 ? Math.floor(room / w) : 0), room);
          k1.a.forEach((c, i) => { base[i] += c; });
          room -= k1.used;
        }
        let T = p.bars;
        while (T > 0) {
          const a = base.slice();
          let q = T;
          if (items.length && room >= fminW) {
            const kn = knapsack(FW, FV, items.map(x => Math.min(Math.floor(room / x.w), x.left)), room);
            kn.a.forEach((c, j) => { if (c > 0) { a[items[j].slot] += c; q = Math.min(q, Math.floor(items[j].left / c)); } });
            kn.a.forEach((c, j) => { if (c > 0) items[j].left -= c * q; });
          }
          raw.push({ a, times: q });
          T -= q;
        }
      }
      return Object.assign(summarize(all, need2, cap, raw, barLen, opt), { method: best.method + '+เติมเศษ', filled: true });
    }
  }

  const api = { plan, fit, fitBundle, fitOptions, fitAuto, FIT: { minGain: FIT_MIN_GAIN, sameGain: FIT_SAME_GAIN }, DEFAULTS, _internal: { knapsack, solveMaster, columnGen, solveByLP, solveBySHP, lowerBound, normDemand, fitPatterns, fitFixed, lpMax, fitLP, fitGreedy } };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AluCutPlan = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
