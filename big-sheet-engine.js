/* ตัวจัดผังตัดกระจกแผ่นใหญ่ 96×72 นิ้ว (เจ้าของสั่ง 01/12/2569)
 * - ชิ้นที่ "ต้องได้" (ชิ้นลูกค้า + ขนาดในสต็อกที่เลือกเอง) วางก่อน ให้ใช้แผ่นน้อยสุด
 * - ที่ว่างที่เหลือ เติมด้วยขนาดในสต็อกสีเดียวกันที่ใกล้หมด (ไม่เกินระดับที่ควรเก็บ)
 *   ขนาดเดียวกันส่งมาได้หลายชั้น (key ต่างกัน · code เดียวกัน) เช่น เติมปกติก่อน แล้วค่อยเติมเผื่อขายดี (ความสำคัญต่ำกว่า)
 * - ตัดแบบกิโยติน (ตัดตรงทะลุทีละเส้น แบบที่ช่างตัดกระจกทำจริง)
 * - เศษขอบที่ต้องหักทิ้งต้องเป็น 0 พอดี หรือกว้างพอหักออก (minStrip ซม.) — บทเรียนจากใบ RC-0005 ขอบ 4 มม. หักไม่ออก
 * หน่วยข้างใน = มม. (จำนวนเต็ม · ชิ้นปัดขึ้น แผ่นปัดลง กันเกินแผ่น) · ผลลัพธ์เป็น ซม.
 * ใช้ได้ทั้งในเบราว์เซอร์ (window.BigSheet) และ node (ไว้เทส)
 */
(function (root) {
    'use strict';

    var SHEET = { a: 243.84, b: 182.88 };          // 96 × 72 นิ้ว
    var DEFAULTS = { minStrip: 1, trim: 0, fill: true, extraSheets: 0, maxFill: 30, shrink: 0.2 };
    // กระจกที่ยาวเกินด้านสั้นของแผ่น (72 นิ้ว = ตัดได้ 1828 มม.) นิดเดียว → ตัดเท่าด้านสั้น ให้วางตั้งเต็มแผ่นได้
    // เมย์ขอ 08/12/2569 (กระจกประตูสูง 1830 → ตัด 1828) · เจ้าของเคาะ "ลดได้ไม่เกิน 2 มม."
    var SHRINK_MAX = 2;   // มม.
    var KIND = { c: 'ชิ้นลูกค้า', n: 'ขนาดที่ต้องได้', f: 'เติมเข้าสต็อก', o: 'แผ่นเศษเก็บไว้' };
    var OFF_KEY = '♻️';   // key ของแผ่นเศษในผัง (ไม่ใช่ตัวอักษรชิ้นลูกค้า · ไม่ใช่รหัสสต็อก)

    function upMM(cm) { return Math.ceil(Number(cm) * 10 - 0.01); }
    function downMM(cm) { return Math.floor(Number(cm) * 10 + 0.01); }
    function fmt(n) { return String(Math.round(Number(n) * 100) / 100); }
    function mm(cm) { return String(Math.round(Number(cm) * 100) / 10); }   // ซม. → ข้อความ มม.
    function okStrip(d, ms) { return d === 0 || d >= ms; }

    // ตัวอักษรชิ้นลูกค้า A, B, … Z, AA, AB …
    function letter(i) {
        var s = '';
        i = i + 1;
        while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
        return s;
    }

    // ───────── 1) วางชิ้นที่ต้องได้ (กิโยติน หลายสูตร เลือกแบบใช้แผ่นน้อยสุด) ─────────
    var SORTS = [
        function (p, q) { return q.w * q.h - p.w * p.h || Math.max(q.w, q.h) - Math.max(p.w, p.h); },
        function (p, q) { return Math.max(q.w, q.h) - Math.max(p.w, p.h) || q.w * q.h - p.w * p.h; },
        function (p, q) { return (q.w + q.h) - (p.w + p.h) || q.w * q.h - p.w * p.h; },
        function (p, q) { return Math.min(q.w, q.h) - Math.min(p.w, p.h) || Math.max(q.w, q.h) - Math.max(p.w, p.h); }
    ];
    var FITS = [
        function (fw, fh, pw, ph) { return Math.min(fw - pw, fh - ph); },   // ด้านสั้นเหลือน้อยสุด
        function (fw, fh, pw, ph) { return fw * fh - pw * ph; },            // พื้นที่เหลือน้อยสุด
        function (fw, fh, pw, ph) { return Math.max(fw - pw, fh - ph); }    // ด้านยาวเหลือน้อยสุด
    ];
    // true = ตัดขวางเต็มความกว้างก่อน (ชิ้นล่างกว้างเต็ม)
    var SPLITS = [
        function (fw, fh, pw, ph) { return (fw - pw) <= (fh - ph); },
        function (fw, fh, pw, ph) { return (fw - pw) > (fh - ph); },
        function (fw, fh, pw, ph) { return pw * (fh - ph) > (fw - pw) * ph; },
        function (fw, fh, pw, ph) { return pw * (fh - ph) <= (fw - pw) * ph; }
    ];

    function packOnce(W, H, pieces, ms, sortFn, fitFn, splitFn) {
        var order = pieces.slice().sort(sortFn);
        var sheets = [];
        for (var k = 0; k < order.length; k++) {
            var p = order[k], best = null;
            for (var s = 0; s < sheets.length; s++) best = cand(sheets[s], s, p, best);
            if (!best) {
                sheets.push({ free: [{ x: 0, y: 0, w: W, h: H }], rects: [] });
                best = cand(sheets[sheets.length - 1], sheets.length - 1, p, null);
            }
            if (!best) return null;
            place(best, p);
        }
        return sheets;

        function cand(sh, s, p, best) {
            for (var f = 0; f < sh.free.length; f++) {
                var F = sh.free[f];
                for (var r = 0; r < 2; r++) {
                    if (r === 1 && p.w === p.h) break;
                    var pw = r ? p.h : p.w, ph = r ? p.w : p.h;
                    if (pw > F.w || ph > F.h || !okStrip(F.w - pw, ms) || !okStrip(F.h - ph, ms)) continue;
                    var sc = fitFn(F.w, F.h, pw, ph);
                    if (!best || sc < best.sc || (sc === best.sc && s < best.s)) best = { sc: sc, s: s, f: f, pw: pw, ph: ph };
                }
            }
            return best;
        }
        function place(b, p) {
            var sh = sheets[b.s], F = sh.free[b.f];
            sh.free.splice(b.f, 1);
            sh.rects.push({ x: F.x, y: F.y, w: b.pw, h: b.ph, p: p });
            var lw = F.w - b.pw, lh = F.h - b.ph, R, B;
            if (splitFn(F.w, F.h, b.pw, b.ph)) {
                R = { x: F.x + b.pw, y: F.y, w: lw, h: b.ph };
                B = { x: F.x, y: F.y + b.ph, w: F.w, h: lh };
            } else {
                R = { x: F.x + b.pw, y: F.y, w: lw, h: F.h };
                B = { x: F.x, y: F.y + b.ph, w: b.pw, h: lh };
            }
            if (R.w > 0 && R.h > 0) sh.free.push(R);
            if (B.w > 0 && B.h > 0) sh.free.push(B);
        }
    }

    // keep(F) = ที่ว่างนี้เก็บเป็นแผ่นเศษได้ไหม (♻️ โหมดเก็บแผ่นเศษ) · ไม่ส่ง = แบบเดิม
    function packMust(W, H, pieces, ms, keep) {
        var best = null, tol = keep ? W * H * 0.02 : 0;   // ♻️ เก็บแผ่นเศษได้มากกว่าเกิน 2% ของแผ่น ถึงยอมแตกเป็นหลายแผ่นเล็ก
        for (var a = 0; a < SORTS.length; a++) for (var b = 0; b < FITS.length; b++) for (var c = 0; c < SPLITS.length; c++) {
            var r = packOnce(W, H, pieces, ms, SORTS[a], FITS[b], SPLITS[c]);
            if (!r) continue;
            // ใช้แผ่นน้อยสุดก่อน · ♻️ เท่ากัน = เก็บแผ่นเศษได้มากสุด (เศษทิ้งน้อยสุด) · เท่ากัน = ที่ว่างรวมเป็นก้อนใหญ่ (เติมขนาดอื่นได้มากกว่า)
            var frag = 0, kept = 0;
            r.forEach(function (sh) { sh.free.forEach(function (F) { frag += (F.w * F.h) * (F.w * F.h); if (keep && keep(F)) kept += F.w * F.h; }); });
            if (!best || r.length < best.sheets.length
                || (r.length === best.sheets.length && (kept > best.kept + tol || (kept >= best.kept - tol && frag > best.frag)))) best = { sheets: r, frag: frag, kept: kept };
        }
        return best ? best.sheets : null;
    }

    // ───────── 2) เติมที่ว่าง: แถบตัดตรง 2 ชั้น (ตัดแถบ → ตัดชิ้น → หักขอบ) หาค่ามากสุด ─────────
    function stripFill(L, T, cands, ms) {
        var orient = [];
        cands.forEach(function (c, ci) {
            if (c.w <= L && c.h <= T) orient.push({ ci: ci, l: c.w, h: c.h, v: c.v });
            if (c.w !== c.h && c.h <= L && c.w <= T) orient.push({ ci: ci, l: c.h, h: c.w, v: c.v });
        });
        if (!orient.length) return { value: 0, rects: [] };
        var ds = [];
        orient.forEach(function (o) { if (ds.indexOf(o.h) < 0) ds.push(o.h); });
        var sVal = {}, sSeq = {};
        var best = new Float64Array(L + 1), ch = new Int16Array(L + 1);
        ds.forEach(function (d) {
            var its = orient.filter(function (o) { return o.h <= d && okStrip(d - o.h, ms); });
            best.fill(-1); best[0] = 0;
            for (var c = 1; c <= L; c++) {
                var bv = -1, bi = -1;
                for (var i = 0; i < its.length; i++) {
                    var o = its[i];
                    if (o.l > c) continue;
                    var pv = best[c - o.l];
                    if (pv < 0) continue;
                    var v = pv + o.v;
                    if (v > bv) { bv = v; bi = i; }
                }
                best[c] = bv; ch[c] = bi;
            }
            var bc = -1, bvv = 0;
            for (var c2 = L; c2 >= 1; c2--) if (best[c2] > bvv && okStrip(L - c2, ms)) { bvv = best[c2]; bc = c2; }
            if (bc < 0) return;
            var seq = [], cc = bc;
            while (cc > 0) { var o2 = its[ch[cc]]; seq.push(o2); cc -= o2.l; }
            sVal[d] = bvv; sSeq[d] = seq;
        });
        var sd = ds.filter(function (d) { return sVal[d] > 0; });
        if (!sd.length) return { value: 0, rects: [] };
        var b2 = new Float64Array(T + 1).fill(-1), c2a = new Int32Array(T + 1);
        b2[0] = 0;
        for (var t = 1; t <= T; t++) {
            var bv2 = -1, bd = -1;
            for (var j = 0; j < sd.length; j++) {
                var d = sd[j];
                if (d > t || b2[t - d] < 0) continue;
                var v2 = b2[t - d] + sVal[d];
                if (v2 > bv2) { bv2 = v2; bd = d; }
            }
            b2[t] = bv2; c2a[t] = bd;
        }
        var bt = -1, bv3 = 0;
        for (var t2 = T; t2 >= 1; t2--) if (b2[t2] > bv3 && okStrip(T - t2, ms)) { bv3 = b2[t2]; bt = t2; }
        if (bt < 0) return { value: 0, rects: [] };
        var strips = [], tt = bt;
        while (tt > 0) { strips.push(c2a[tt]); tt -= c2a[tt]; }
        strips.sort(function (p, q) { return q - p; });   // แถบกว้างไว้บน ช่างตัดง่าย
        var rects = [], y = 0;
        strips.forEach(function (d) {
            var x = 0;
            sSeq[d].slice().sort(function (p, q) { return q.l - p.l; }).forEach(function (o) {
                rects.push({ x: x, y: y, w: o.l, h: o.h, ci: o.ci });
                x += o.l;
            });
            y += d;
        });
        return { value: bv3, rects: rects };
    }

    function fillRect(Wr, Hr, cands, ms) {
        var a = stripFill(Wr, Hr, cands, ms);
        var b = stripFill(Hr, Wr, cands, ms);
        if (b.value > a.value) {
            b.rects = b.rects.map(function (r) { return { x: r.y, y: r.x, w: r.h, h: r.w, ci: r.ci }; });
            return b;
        }
        return a;
    }

    function fillSheets(sheets, items, ms, maxCands) {
        var caps = {}, codeOf = {};
        items.forEach(function (f) { caps[f.key] = f.cap; codeOf[f.key] = f.code || f.key; });
        var queue = [];
        sheets.forEach(function (sh, s) { sh.free.forEach(function (F) { queue.push({ s: s, x: F.x, y: F.y, w: F.w, h: F.h }); }); });
        var guard = 0;
        while (queue.length && guard++ < 3000) {
            queue.sort(function (p, q) { return q.w * q.h - p.w * p.h; });
            var Q = queue.shift();
            // เฉพาะขนาดที่ใส่ช่องนี้ได้ · สำคัญก่อน แล้วชิ้นใหญ่ก่อน (จำกัดจำนวนกันคิดนาน)
            var cands = items.filter(function (f) {
                return caps[f.key] > 0 && ((f.w <= Q.w && f.h <= Q.h) || (f.h <= Q.w && f.w <= Q.h));
            }).slice(0, maxCands).map(function (f) { return { key: f.key, w: f.w, h: f.h, v: f.w * f.h * f.wt }; });
            if (!cands.length) continue;
            var res = fillRect(Q.w, Q.h, cands, ms);
            if (!res.rects.length) continue;
            var used = {};
            res.rects.forEach(function (r) {
                var k = cands[r.ci].key;
                if ((used[k] || 0) < caps[k]) {
                    used[k] = (used[k] || 0) + 1;
                    sheets[Q.s].rects.push({ x: Q.x + r.x, y: Q.y + r.y, w: r.w, h: r.h, fill: codeOf[k], fk: k });
                } else {
                    queue.push({ s: Q.s, x: Q.x + r.x, y: Q.y + r.y, w: r.w, h: r.h });   // เกินที่ควรเก็บ → เว้นให้ขนาดอื่น
                }
            });
            Object.keys(used).forEach(function (k) { caps[k] -= used[k]; });
        }
    }

    /* วางแผน
     * input = { sheet:{a,b} ซม., settings:{minStrip, trim, fill, extraSheets},
     *           must:[{key, kind:'c'|'n', w, h, qty, label}],   // ต้องได้
     *           fill:[{key, code?, w, h, cap, wt}],               // เติมได้ (cap = ได้ไม่เกิน · wt = ความสำคัญ · code = รหัสสต็อกถ้าไม่ใช่ key)
     *           offcutSizes?:[{w, h}], offcutMinArea? }            // ♻️ แผ่นเศษ (ดูใน plan)
     * คืน { sheets, layouts:[{count, rects, util}], counts:{key:n}, fillCounts:{fill key:n}, util, area, sheetArea } */
    function plan(input) {
        var s = Object.assign({}, DEFAULTS, input.settings || {});
        var sheet = input.sheet || SHEET;
        var ms = Math.max(0, upMM(s.minStrip || 0));
        var trim = Math.max(0, upMM(s.trim || 0));
        var W = downMM(sheet.a) - 2 * trim, H = downMM(sheet.b) - 2 * trim;
        if (W <= 0 || H <= 0) throw new Error('ตัดขอบแผ่นมากเกินไป');
        var shrink = Math.max(0, Math.min(SHRINK_MAX, downMM(s.shrink || 0)));

        var real = {};     // ขนาดที่ตัดจริง (ซม.) ไว้เขียนบนผัง
        var shrunk = {};   // ขนาดที่ระบบลดให้พอดีแผ่น: key → { w, h (ตัดจริง), ow, oh (ขนาดเดิม) } ซม.
        // ลดเฉพาะชิ้นที่วางในแผ่นได้อยู่แล้ว (ฐานข้อมูลตรวจด้วยขนาดเดิม) และยาวเกินด้านสั้นไม่เกิน shrink มม.
        //   ด้านยาว 96 นิ้วไม่ต้อง: ชิ้นที่ยาวเกินด้านนั้นวางในแผ่นไม่ได้อยู่แล้ว
        function fits(w, h) { return (w <= W && h <= H) || (h <= W && w <= H); }
        function cutSide(v) { return v > H && v - H <= shrink ? H : v; }
        function sizeOf(key, cw, ch, w, h) {
            var c = { w: Number(cw), h: Number(ch) }, nw = cutSide(w), nh = cutSide(h);
            if (nw !== w || nh !== h) {
                shrunk[key] = { w: nw !== w ? nw / 10 : c.w, h: nh !== h ? nh / 10 : c.h, ow: c.w, oh: c.h };
                c = { w: shrunk[key].w, h: shrunk[key].h };
            }
            real[key] = c;
            return { w: nw, h: nh };
        }
        var pieces = [];
        (input.must || []).forEach(function (m) {
            var w = upMM(m.w), h = upMM(m.h), q = Math.max(0, Math.floor(Number(m.qty) || 0));
            if (!(w > 0 && h > 0)) throw new Error('ขนาดชิ้น ' + (m.label || m.key) + ' ไม่ถูกต้อง');
            if (!fits(w, h)) throw new Error('ชิ้น ' + (m.label || m.key) + ' (' + mm(m.w) + '×' + mm(m.h) + ' มม.) ใหญ่กว่าแผ่น');
            var z = sizeOf(m.key, m.w, m.h, w, h);
            for (var i = 0; i < q; i++) pieces.push({ key: m.key, kind: m.kind || 'c', w: z.w, h: z.h });
        });
        if (pieces.length > 400) throw new Error('ชิ้นที่ต้องได้เยอะเกิน 400 ชิ้นต่อใบ — แบ่งเป็นหลายใบ');

        // ♻️ แผ่นเศษ: ที่ว่างที่ยังตัดเป็นขนาดสต็อกได้อย่างน้อย 1 ขนาด (ดูด้านล่าง)
        //   input.offcutMinArea (ซม.²) = เก็บเฉพาะที่ว่างที่ใหญ่เกินค่านี้ · ที่ว่างที่เล็กกว่า เติมขนาดสต็อกแทน (ต้องเปิดเติม)
        //   เจ้าของเคาะ 12/12/2569: เก็บแผ่นเศษเฉพาะแผ่นที่ใหญ่เกินครึ่งแผ่นใหญ่ · เล็กกว่านั้นย่อยเป็นขนาดที่มีในสต็อก
        //   ไม่ส่ง = แบบ 11/12 (ใช้ตอนไม่เติม · ที่ว่างที่ตัดเป็นขนาดสต็อกได้ เก็บเป็นแผ่นเศษทั้งหมด)
        var offMin = Math.max(0, Number(input.offcutMinArea) || 0) * 100;   // ซม.² → มม.²
        var offMM = (s.fill === false || offMin > 0) && Array.isArray(input.offcutSizes) ? input.offcutSizes.map(function (z) { return { w: upMM(z.w), h: upMM(z.h) }; })
            .filter(function (z) { return z.w > 0 && z.h > 0; }) : [];
        function keepOff(F) { return F.w * F.h > offMin && offMM.some(function (z) { return (z.w <= F.w && z.h <= F.h) || (z.h <= F.w && z.w <= F.h); }); }
        var sheets = [];
        if (pieces.length) {
            sheets = packMust(W, H, pieces, ms, offMM.length ? keepOff : null);
            if (!sheets) throw new Error('วางชิ้นลงแผ่นไม่ได้ (ลองลดขอบเศษขั้นต่ำ)');
        }
        var extra = Math.max(0, Math.min(50, Math.floor(Number(s.extraSheets) || 0)));
        for (var e = 0; e < extra; e++) sheets.push({ free: [{ x: 0, y: 0, w: W, h: H }], rects: [] });

        // ♻️ แผ่นเศษ: แยกที่ว่างที่จะเก็บเป็นแผ่นเศษออกก่อน → เติมขนาดสต็อกเฉพาะที่ว่างที่เหลือ
        //   input.offcutSizes = [{w, h}] ซม. (ขนาดสต็อกสีเดียวกัน) · ที่ว่างในผัง = ชิ้นที่เหลือจริงหลังตัดตรงทะลุ
        //   ที่ว่างที่เล็กกว่าทุกขนาด (และไม่ได้เติม) = เศษทิ้ง
        if (offMM.length) sheets.forEach(function (sh) {
            sh.off = sh.free.filter(keepOff);
            sh.free = sh.free.filter(function (F) { return !keepOff(F); });
        });

        var fillMM = [];
        if (s.fill !== false) {
            (input.fill || []).forEach(function (f) {
                var w = upMM(f.w), h = upMM(f.h), cap = Math.floor(Number(f.cap) || 0), code = f.code || f.key;
                if (!(w > 0 && h > 0) || cap <= 0) return;
                if (!fits(w, h)) return;
                var z = sizeOf(code, f.w, f.h, w, h);
                fillMM.push({ key: f.key, code: code, w: z.w, h: z.h, cap: cap, wt: Number(f.wt) || 1 });
            });
            fillMM.sort(function (p, q) { return q.wt - p.wt || q.w * q.h - p.w * p.h; });
            if (fillMM.length && sheets.length) fillSheets(sheets, fillMM, ms, Math.max(1, s.maxFill || 30));
        }

        // ผลลัพธ์เป็น ซม.
        var sheetArea = sheet.a * sheet.b, totalArea = 0, counts = {}, fillCounts = {}, offArea = 0, offAgg = {};
        var out = sheets.map(function (sh) {
            var area = 0, oa = 0;
            var rects = sh.rects.map(function (r) {
                var key = r.p ? r.p.key : r.fill, kind = r.p ? r.p.kind : 'f';
                var rl = real[key] || { w: r.w / 10, h: r.h / 10 };
                var rotated = !(upMM(rl.w) === r.w && upMM(rl.h) === r.h);
                var w = rotated ? rl.h : rl.w, h = rotated ? rl.w : rl.h;
                area += w * h;
                counts[key] = (counts[key] || 0) + 1;
                if (r.fk) fillCounts[r.fk] = (fillCounts[r.fk] || 0) + 1;
                var o = { x: (r.x + trim) / 10, y: (r.y + trim) / 10, w: w, h: h, key: key, kind: kind };
                var sk = shrunk[key];
                if (sk) { o.ow = rotated ? sk.oh : sk.ow; o.oh = rotated ? sk.ow : sk.oh; }   // ขนาดเดิม (แนวเดียวกับ w/h) = ชิ้นนี้ถูกลดให้พอดีแผ่น
                return o;
            }).concat((sh.off || []).map(function (F) {
                var o = { x: (F.x + trim) / 10, y: (F.y + trim) / 10, w: F.w / 10, h: F.h / 10, key: OFF_KEY, kind: 'o' };
                var a = Math.max(o.w, o.h), b = Math.min(o.w, o.h), k = a + 'x' + b;
                oa += o.w * o.h;
                (offAgg[k] = offAgg[k] || { w: a, h: b, qty: 0 }).qty++;
                return o;
            })).sort(function (p, q) { return p.y - q.y || p.x - q.x; });
            totalArea += area;
            offArea += oa;
            return { rects: rects, util: area / sheetArea, offUtil: oa / sheetArea };
        });

        // จับแผ่นที่ผังเหมือนกันเป็นแบบเดียว (พิมพ์สั้นลง)
        var layouts = [];
        out.forEach(function (sh) {
            var sig = sh.rects.map(function (r) { return [r.x, r.y, r.w, r.h, r.key].join(','); }).join(';');
            var same = layouts.find(function (l) { return l.sig === sig; });
            if (same) same.count++;
            else layouts.push({ sig: sig, count: 1, rects: sh.rects, util: sh.util, offUtil: sh.offUtil });
        });
        layouts.forEach(function (l) { delete l.sig; });

        return {
            sheets: out, layouts: layouts, counts: counts, fillCounts: fillCounts,
            area: totalArea, sheetArea: sheetArea,
            util: out.length ? totalArea / (sheetArea * out.length) : 0,
            // ♻️ แผ่นเศษที่จะเก็บ [{w, h, qty}] ซม. (ด้านยาวก่อน) · offUtil = สัดส่วนเนื้อกระจกที่เก็บเป็นแผ่นเศษ
            offcuts: Object.keys(offAgg).map(function (k) { return offAgg[k]; }).sort(function (p, q) { return q.w * q.h - p.w * p.h; }),
            offUtil: out.length ? offArea / (sheetArea * out.length) : 0,
            shrunk: shrunk,
            settings: { minStrip: s.minStrip, trim: s.trim, shrink: shrink / 10 }
        };
    }

    /* ชิ้นที่ถูกลดให้พอดีแผ่น: ข้อความสั้นไว้ต่อท้ายป้ายบนผัง เช่น "(ลด 2 มม.)" · r = rect ที่มี ow/oh */
    function shrinkText(r) {
        if (!r || !(r.ow > 0)) return '';
        var d = Math.round(Math.max(Number(r.ow) - Number(r.w), Number(r.oh) - Number(r.h)) * 10);
        return d > 0 ? '(ลด ' + d + ' มม.)' : '';
    }
    /* ขนาดที่ตัดจริงในแนวเดียวกับขนาดเดิม (w × h) · r = rect หรือรายการ shrunk · ไม่ได้ลด = null */
    function cutSize(r, w, h) {
        if (!r || !(r.ow > 0)) return null;
        w = Number(w); h = Number(h);
        var same = Math.abs(r.ow - w) + Math.abs(r.oh - h) <= Math.abs(r.ow - h) + Math.abs(r.oh - w);
        return same ? { w: r.w, h: r.h } : { w: r.h, h: r.w };
    }

    /* ผังตัด 1 แผ่นเป็น SVG · labelOf(rect) = ข้อความบนชิ้น */
    function svg(sheet, rects, opts) {
        opts = opts || {};
        sheet = sheet || SHEET;
        var maxW = opts.width || 520, sc = maxW / sheet.a;
        var W = sheet.a * sc, H = sheet.b * sc, print = !!opts.print;
        var col = { c: '#ea580c', n: '#2563eb', f: '#16a34a', o: '#0d9488' };
        var parts = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ' + (W + 2).toFixed(1) + ' ' + (H + 2).toFixed(1) + '" width="' + (W + 2).toFixed(1) + '" height="' + (H + 2).toFixed(1) + '" style="max-width:100%;height:auto">',
            '<rect x="0" y="0" width="' + W.toFixed(1) + '" height="' + H.toFixed(1) + '" fill="' + (print ? '#fff' : 'rgba(148,163,184,.22)') + '" stroke="' + (print ? '#000' : '#64748b') + '" stroke-dasharray="5 3"/>'];
        (rects || []).forEach(function (r) {
            var c = col[r.kind] || '#64748b';
            var x = r.x * sc, y = r.y * sc, w = r.w * sc, h = r.h * sc;
            // ♻️ แผ่นเศษเก็บไว้ = เส้นประ พื้นอ่อน (ไม่ใช่ชิ้นที่ต้องได้)
            var fill = print ? (r.kind === 'c' ? '#d4d4d4' : r.kind === 'o' ? '#fff' : '#f2f2f2') : c + (r.kind === 'o' ? '1a' : '2e');
            parts.push('<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" fill="' + fill + '" stroke="' + (print ? '#000' : c) + '" stroke-width="' + (r.kind === 'c' ? 2.2 : r.kind === 'o' ? 1.8 : 1.3) + '"' + (r.kind === 'o' ? ' stroke-dasharray="7 4"' : '') + '/>');
            var label = opts.labelOf ? opts.labelOf(r) : mm(r.w) + '×' + mm(r.h);
            var lines = String(label).split('\n');
            var longest = Math.max.apply(null, lines.map(function (t) { return t.length; }));
            var fs = Math.max(7, Math.min(opts.maxFont || 14, Math.min(w / (longest * 0.6), h / (lines.length * 1.35))));
            if (w > 16 && h > 10) {
                lines.forEach(function (t, i) {
                    var ty = y + h / 2 + (i - (lines.length - 1) / 2) * fs * 1.15;
                    parts.push('<text x="' + (x + w / 2).toFixed(1) + '" y="' + ty.toFixed(1) + '" font-size="' + fs.toFixed(1) + '" text-anchor="middle" dominant-baseline="middle" font-family="Kanit,sans-serif" font-weight="' + (i === 0 ? 700 : 500) + '" fill="' + (print ? '#000' : c) + '">' + String(t).replace(/[&<>]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]; }) + '</text>');
                });
            }
        });
        parts.push('</svg>');
        return parts.join('');
    }

    var api = { SHEET: SHEET, DEFAULTS: DEFAULTS, KIND: KIND, OFF_KEY: OFF_KEY, SHRINK_MAX: SHRINK_MAX, plan: plan, svg: svg, letter: letter, fmt: fmt, mm: mm,
                shrinkText: shrinkText, cutSize: cutSize,
                _packMust: packMust, _fillRect: fillRect, _okStrip: okStrip, _upMM: upMM, _downMM: downMM };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.BigSheet = api;
})(typeof window !== 'undefined' ? window : this);
