/* 🪟 กระจกเสีย: ส่วนที่ยังดี (กว้าง × ยาว) → ระบบเลือกว่าตัดเก็บเป็นขนาดไหน (เจ้าของสั่ง 16/12/2569)
 * - เลือกเฉพาะขนาดสีเดียวกัน กลุ่มเดียวกัน ที่ยังขายอยู่หรือมีของในสต็อก (ฐานส่งมาให้: rpc_damage_glass_sizes)
 * - ให้คะแนน: ขนาดที่ขาด (ใกล้หมด) ก่อน → ขายดีเก็บเผื่อได้ → ขายอยู่แต่มีพอ → ไม่ขายแต่มีของ · ขายบ่อยกว่าได้ก่อน
 *   แล้วดูว่าใช้เนื้อกระจกได้มากสุด โดยเอาชิ้นใหญ่ชิ้นเดียวก่อนซอยเป็นหลายชิ้นเล็ก (ตัดน้อยรอบ ขายง่ายกว่า)
 *   เกณฑ์ "ขาด/เผื่อ" ตัวเดียวกับหน้า ✂️ ตัดกระจกส่วนเกิน (GlassRecut.analyze)
 * - ตัดแบบตรงทะลุทีละเส้น · ขอบที่ต้องหักทิ้งต้องเป็น 0 หรือกว้างพอหักออก (1 ซม. — บทเรียนใบ RC-0005)
 *   ยกเว้นด้านที่ติดกับส่วนเสีย: หักรวมไปกับส่วนเสียได้ ขอบแคบแค่ไหนก็ได้
 * - ไม่มีแบบไหนหักขอบออกได้เลย → ยังแนะนำขนาดที่ลงได้ แต่บอก trim = ขอบแคบที่ต้องเจียร/หนีบทิ้ง (ซม.) (เจ้าของทัก 16/12/2569)
 * หน่วยข้างใน = มม. (ชิ้นปัดขึ้น ส่วนดีปัดลง กันเกิน) · ผลลัพธ์เป็น ซม.
 * ต้องโหลด glass-recut-engine.js ก่อน · ใช้ได้ทั้งเบราว์เซอร์ (window.GlassSalvage) และ node (ไว้เทส)
 */
(function (root) {
    'use strict';

    var MIN_STRIP = 1;        // ซม.
    var FULL_TOL = 0.15;      // ซม. — ส่วนดีเท่าด้านเดิมของแผ่น (วัดคลาดได้นิดหน่อย)
    // น้ำหนัก = [พื้น, บวกเพิ่มเมื่อขายบ่อย (เต็มที่ 30 แผ่น/90 วัน)]
    var WT = { need: [0.75, 0.35], room: [0.7, 0.2], hold: [0.6, 0.2], sell: [0.45, 0.1], idle: [0.1, 0] };
    var BIG_POW = 0.25;       // ชิ้นที่กินเนื้อส่วนดีมากกว่า ได้คะแนนต่อพื้นที่มากกว่า
    var CUT_COST = 60;        // ซม.² ต่อชิ้น — เท่ากันเลือกตัดน้อยชิ้นกว่า
    var KIND = {
        scratch: { icon: '〰️', label: 'เป็นรอยขีด', short: 'รอยขีด' },
        haze: { icon: '🌫️', label: 'ขึ้นฝ้า', short: 'ขึ้นฝ้า' },
        broken: { icon: '💥', label: 'แตก / บิ่น', short: 'แตก' }
    };

    function recut() { return root.GlassRecut || (typeof require === 'function' ? require('./glass-recut-engine.js') : null); }
    function up(cm) { return Math.ceil(Number(cm) * 10 - 0.01); }
    function down(cm) { return Math.floor(Number(cm) * 10 + 0.01); }
    function fmt(n) { return String(Math.round(Number(n) * 100) / 100); }
    function sizeText(w, h) { return fmt(w) + '×' + fmt(h); }

    // ด้านไหนของส่วนดี = ขอบเดิมของแผ่น (ไม่มีส่วนเสียติดอยู่) → ขอบแคบ ๆ หักไม่ออก
    function edges(sheet, p) {
        var a = Number(sheet.a), b = Number(sheet.b), w = Number(p.w), h = Number(p.h);
        function same(x, y) { return Math.abs(x - y) <= FULL_TOL; }
        function near(x, y) { return same(x, y) ? 1 + FULL_TOL - Math.abs(x - y) : 0; }   // ตรงขอบเดิมมากกว่า = แนวนั้น
        var o1 = w <= a + FULL_TOL && h <= b + FULL_TOL ? { x: same(w, a), y: same(h, b), rot: false } : null;
        var o2 = w <= b + FULL_TOL && h <= a + FULL_TOL ? { x: same(w, b), y: same(h, a), rot: true } : null;
        if (!o1 && !o2) return null;
        if (!o1 || !o2) return o1 || o2;
        return near(w, b) + near(h, a) > near(w, a) + near(h, b) ? o2 : o1;
    }

    // สถานะของแต่ละขนาด (เกณฑ์เดียวกับหน้า ✂️) → คะแนน
    function rate(sizes, windowDays, settings) {
        var G = recut(), by = {};
        if (G) {
            var items = sizes.map(function (s) { return { product_code: s.code, product_name: s.name, quantity: s.qty }; });
            var dem = sizes.map(function (s) { return { product_code: s.code, demand: s.demand, window_days: windowDays || 90 }; });
            G.analyze(items, dem, [], settings || {}).forEach(function (x) { by[x.code] = x; });
        }
        return sizes.map(function (s) {
            var x = by[s.code] || {};
            var lv = x.need > 0 ? 'need' : x.room > 0 ? 'room' : x.roomMax > 0 ? 'hold' : Number(s.demand) > 0 ? 'sell' : 'idle';
            var sold = Number(s.demand) * 90 / (Number(windowDays) || 90) || 0;
            return Object.assign({}, s, { level: lv, wt: WT[lv][0] + WT[lv][1] * Math.min(1, sold / 30), daysLeft: x.daysLeft });
        });
    }

    // ผังดีสุดของส่วนดี 1 ก้อน W×H (มม.) · fx/fy = ด้านขวา/ด้านล่างติดส่วนเสีย (ขอบแคบได้)
    function best(W, H, fx, fy, pcs, ms, budget) {
        var memo = new Map(), calls = 0, minD = Infinity;
        pcs.forEach(function (p) { minD = Math.min(minD, p.w, p.h); });
        function ok(d, free) { return d === 0 || free || d >= ms; }
        function solve(w, h, ex, ey) {
            if (w < minD || h < minD) return 0;
            var k = w * 40000 + h * 4 + (ex ? 2 : 0) + (ey ? 1 : 0), m = memo.get(k);
            if (m) return m.v;
            if (++calls > budget) throw new Error('budget');
            var bv = 0, bc = null;
            for (var i = 0; i < pcs.length; i++) {
                var p = pcs[i];
                for (var r = 0; r < 2; r++) {
                    if (r && p.w === p.h) break;
                    var pw = r ? p.h : p.w, ph = r ? p.w : p.h;
                    if (pw > w || ph > h || !ok(w - pw, ex) || !ok(h - ph, ey)) continue;
                    var rw = w - pw, th = h - ph;
                    // A = ตัดขวางก่อน (แถบบนสูง ph) · B = ตัดตั้งก่อน (แถบซ้ายกว้าง pw)
                    var A = solve(rw, ph, ex, false) + solve(w, th, ex, ey);
                    var B = solve(rw, h, ex, ey) + solve(pw, th, false, ey);
                    var v = p.v + Math.max(A, B);
                    if (v > bv + 1e-6) { bv = v; bc = { i: i, pw: pw, ph: ph, a: A >= B }; }
                }
            }
            memo.set(k, { v: bv, c: bc });
            return bv;
        }
        var total = solve(W, H, !!fx, !!fy), rects = [];
        (function walk(w, h, ex, ey, x, y) {
            if (w < minD || h < minD) return;
            var m = memo.get(w * 40000 + h * 4 + (ex ? 2 : 0) + (ey ? 1 : 0));
            if (!m || !m.c) return;
            var c = m.c;
            rects.push({ x: x, y: y, w: c.pw, h: c.ph, i: c.i });
            if (c.a) { walk(w - c.pw, c.ph, ex, false, x + c.pw, y); walk(w, h - c.ph, ex, ey, x, y + c.ph); }
            else { walk(w - c.pw, h, ex, ey, x + c.pw, y); walk(c.pw, h - c.ph, false, ey, x, y + c.ph); }
        })(W, H, !!fx, !!fy, 0, 0);
        return { value: total, rects: rects };
    }

    function partMM(sheet, p, e) {
        // ด้านที่เท่าขอบเดิม → ใช้ขนาดเดิมของแผ่น (พิมพ์ 43 แทน 42.975 ก็ยังตัดชิ้นที่กว้าง 42.975 ได้)
        var sx = e.rot ? sheet.b : sheet.a, sy = e.rot ? sheet.a : sheet.b;
        return { w: e.x ? up(sx) : down(p.w), h: e.y ? up(sy) : down(p.h) };
    }

    // ขอบแคบที่หักไม่ออก (ซม.) ของผังนี้ · 0 = หักออกได้หมด
    function trimOf(sheet, parts, layouts, minStrip) {
        var ms = up(minStrip == null ? MIN_STRIP : minStrip), worst = 0;
        (layouts || []).forEach(function (l) {
            var p = (parts || [])[Number(l.part)], e = p && edges(sheet, p);
            if (!e || !Array.isArray(l.rects)) return;
            var z = partMM(sheet, p, e), rs = l.rects.map(function (r) {
                var x = Math.round(r.x * 10), y = Math.round(r.y * 10);
                return { x: x, y: y, X: x + up(r.w), Y: y + up(r.h) };
            });
            // ระยะจากขอบขวา/ล่างของชิ้น ถึงชิ้นถัดไปหรือขอบส่วนดี (ด้านที่ติดส่วนเสียไม่นับ)
            rs.forEach(function (r) {
                var gx = e.x ? z.w - r.X : Infinity, gy = e.y ? z.h - r.Y : Infinity;
                rs.forEach(function (q) {
                    if (q.x >= r.X && q.y < r.Y && q.Y > r.y) gx = Math.min(gx, q.x - r.X);
                    if (q.y >= r.Y && q.x < r.X && q.X > r.x) gy = Math.min(gy, q.y - r.Y);
                });
                if (gx > 0 && gx < ms) worst = Math.max(worst, gx);
                if (gy > 0 && gy < ms) worst = Math.max(worst, gy);
            });
        });
        return worst / 10;
    }

    function planWith(input, rated, skip) {
        var ms = up(input.minStrip == null ? MIN_STRIP : input.minStrip);
        var layouts = [], cnt = {}, area = 0, good = 0;
        (input.parts || []).forEach(function (p, pi) {
            var e = edges(input.sheet, p);
            good += Number(p.w) * Number(p.h);
            if (!e) return;
            var z = partMM(input.sheet, p, e);
            var pcs = rated.filter(function (s) {
                if (skip && skip[s.code]) return false;
                var w = up(s.a), h = up(s.b);
                return (w <= z.w && h <= z.h) || (h <= z.w && w <= z.h);
            }).map(function (s) {
                return { code: s.code, w: up(s.a), h: up(s.b), a: s.a, b: s.b, v: Math.max(1, s.a * s.b * s.wt * Math.pow(Math.min(1, s.a * s.b / (z.w * z.h / 100)), BIG_POW) - CUT_COST) };
            }).sort(function (x, y) { return y.v - x.v; });
            if (!pcs.length) return;
            function run(strip) {
                var r = null;
                for (var n = Math.min(pcs.length, 60); n >= 5 && !r; n = Math.floor(n / 2)) {
                    try { r = best(z.w, z.h, !e.x, !e.y, pcs.slice(0, n), strip, 60000); } catch (x) { r = null; }
                }
                if (!r) { try { r = best(z.w, z.h, !e.x, !e.y, pcs.slice(0, 3), strip, 400000); } catch (x) { return null; } }
                return r.rects.length ? r : null;
            }
            var res = run(ms) || run(0);   // หักขอบออกไม่ได้สักแบบ → แนะนำแบบที่ต้องเจียรขอบ (trim บอกกี่ ซม.)
            if (!res) return;
            layouts.push({
                part: pi, rects: res.rects.map(function (r) {
                    var pc = pcs[r.i], rot = !(up(pc.a) === r.w && up(pc.b) === r.h);
                    cnt[pc.code] = (cnt[pc.code] || 0) + 1;
                    area += pc.a * pc.b;
                    return { x: r.x / 10, y: r.y / 10, w: rot ? pc.b : pc.a, h: rot ? pc.a : pc.b, code: pc.code };
                })
            });
        });
        var by = {};
        rated.forEach(function (s) { by[s.code] = s; });
        var outs = Object.keys(cnt).map(function (c) { return Object.assign({ n: cnt[c] }, by[c]); })
            .sort(function (p, q) { return q.a * q.b - p.a * p.b; });
        return { outputs: outs, layouts: layouts, area: area, good: good, util: good > 0 ? area / good : 0,
                 trim: trimOf(input.sheet, input.parts, layouts, input.minStrip) };
    }

    /* input = { sheet:{a,b}, parts:[{w,h}], sizes:[{code,name,a,b,qty,demand}], windowDays, settings?, minStrip?, options? }
     * คืน [ {outputs:[{code,n,a,b,qty,level,…}], layouts:[{part, rects:[{x,y,w,h,code}]}], area, good, util, trim} ] — ตัวแรก = ที่ระบบเลือก
     * (options = จำนวนแบบที่อยากได้ ปกติ 1 · แบบถัดไป = ไม่ใช้ขนาดของแบบก่อนหน้า) */
    function plan(input) {
        var src = input.sheet, rated = rate((input.sizes || []).map(function (s) {
            return Object.assign({}, s, { a: Number(s.a), b: Number(s.b), qty: Number(s.qty) || 0, demand: Number(s.demand) || 0 });
        }).filter(function (s) { return s.a > 0 && s.b > 0 && s.a * s.b < src.a * src.b - 0.01; }), input.windowDays, input.settings);
        var out = [], skip = {};
        for (var i = 0; i < Math.max(1, input.options || 1); i++) {
            var p = planWith(input, rated, skip);
            if (!p.outputs.length) break;
            out.push(p);
            p.outputs.forEach(function (o) { skip[o.code] = true; });
        }
        return out;
    }

    // ขนาดทั้งหมดที่ตัดจากส่วนดีได้ (ก้อนใดก้อนหนึ่ง) — ไว้ให้คนตัดเลือกเอง
    function fitting(input) {
        var zs = (input.parts || []).map(function (p) {
            var e = edges(input.sheet, p);
            return e ? partMM(input.sheet, p, e) : null;
        }).filter(Boolean);
        return rate((input.sizes || []).map(function (s) {
            return Object.assign({}, s, { a: Number(s.a), b: Number(s.b), qty: Number(s.qty) || 0, demand: Number(s.demand) || 0 });
        }), input.windowDays, input.settings).filter(function (s) {
            var w = up(s.a), h = up(s.b);
            return zs.some(function (z) { return (w <= z.w && h <= z.h) || (h <= z.w && w <= z.h); });
        }).sort(function (x, y) { return y.wt - x.wt || y.a * y.b - x.a * x.b; });
    }

    var LEVEL = { need: '⭐ ใกล้หมด', room: 'ขายดี', hold: 'ขายดี', sell: 'ขายอยู่', idle: 'ช่วงนี้ไม่ขาย' };

    // ── รูปแผ่น: ลายแดง = ส่วนเสีย · พื้นเขียว = ส่วนดี · กรอบในส่วนดี = ชิ้นที่จะตัด ──
    function svg(sheet, parts, layouts, opts) {
        opts = opts || {};
        var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
        var a = Math.max(Number(sheet.a), Number(sheet.b)), b = Math.min(Number(sheet.a), Number(sheet.b));
        var maxW = opts.width || 520, maxH = opts.height || 230, sc = Math.min(maxW / a, maxH / b);
        var W = a * sc, H = b * sc, pad = 22, FW = Math.max(W + 2 * pad, 330), ox = (FW - W) / 2, uid = 'gs' + Math.random().toString(36).slice(2, 8);
        var land = { a: a, b: b };
        // วางส่วนดีลงในแผ่น (วางให้ดูเฉย ๆ ไม่ได้บอกตำแหน่งจริง): ต่อกันแนวนอนก่อน ไม่พอค่อยแนวตั้ง
        var pos = [], okAll = true, cx = 0, cy = 0, rowH = 0;
        (parts || []).forEach(function (p) {
            var e = edges(land, p);
            if (!e) { okAll = false; pos.push(null); return; }
            var w = Math.min(e.rot ? Number(p.h) : Number(p.w), a), h = Math.min(e.rot ? Number(p.w) : Number(p.h), b);
            if (cx + w > a + 0.5) { cx = 0; cy += rowH; rowH = 0; }
            if (cy + h > b + 0.5) { okAll = false; pos.push(null); return; }
            pos.push({ x: cx, y: cy, w: w, h: h, rot: e.rot });
            cx += w; rowH = Math.max(rowH, h);
        });
        var kind = opts.kind, hatch = kind === 'haze'
            ? '<rect width="10" height="10" fill="#fca5a5"/><circle cx="3" cy="3" r="2.2" fill="#fff" opacity=".85"/><circle cx="8" cy="8" r="2" fill="#fff" opacity=".7"/>'
            : kind === 'broken'
                ? '<rect width="10" height="10" fill="#fca5a5"/><path d="M0 2 L4 6 L2 10 M4 6 L10 3 M6 10 L10 7" stroke="#b91c1c" stroke-width="1.3" fill="none"/>'
                : '<rect width="10" height="10" fill="#fca5a5"/><path d="M0 10 L10 0" stroke="#b91c1c" stroke-width="1.6"/>';
        var g = '<svg class="gs-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + FW.toFixed(0) + ' ' + (H + 2 * pad).toFixed(0) + '" width="' + FW.toFixed(0) + '" style="max-width:100%;height:auto" role="img" aria-label="รูปแผ่นกระจก ' + sizeText(sheet.a, sheet.b) + ' ซม. ส่วนที่ยังดี '
            + esc((parts || []).map(function (p) { return sizeText(p.w, p.h); }).join(' และ ') || 'ไม่มี') + '" font-family="Kanit,Tahoma,sans-serif">'
            + '<defs><pattern id="' + uid + '" width="10" height="10" patternUnits="userSpaceOnUse">' + hatch + '</pattern></defs>'
            + '<text x="' + (FW / 2).toFixed(0) + '" y="15" text-anchor="middle" font-size="13" font-weight="700" fill="#334155">แผ่นเดิม ' + sizeText(sheet.a, sheet.b) + ' ซม.</text>'
            + '<rect x="' + ox.toFixed(1) + '" y="' + pad + '" width="' + W.toFixed(1) + '" height="' + H.toFixed(1) + '" fill="url(#' + uid + ')" stroke="#b91c1c" stroke-width="2"/>';
        if (!(parts || []).length) {
            g += '<text x="' + (FW / 2).toFixed(0) + '" y="' + (pad + H / 2 + 6).toFixed(0) + '" text-anchor="middle" font-size="20" font-weight="800" fill="#fff" stroke="#7f1d1d" stroke-width="4" paint-order="stroke">✕ ' + (opts.none ? 'ใช้ไม่ได้ทั้งแผ่น' : 'ส่วนดีเหลือเท่าไร?') + '</text>';
        }
        (parts || []).forEach(function (p, pi) {
            var q = pos[pi];
            if (!q) return;
            var X = ox + q.x * sc, Y = pad + q.y * sc;
            g += '<rect x="' + X.toFixed(1) + '" y="' + Y.toFixed(1) + '" width="' + (q.w * sc).toFixed(1) + '" height="' + (q.h * sc).toFixed(1) + '" fill="#dcfce7" stroke="#15803d" stroke-width="2.5"/>';
            var lay = (layouts || []).find(function (l) { return Number(l.part) === pi; });
            var rects = lay && Array.isArray(lay.rects) ? lay.rects : [];
            rects.forEach(function (r) {
                var rx = Number(q.rot ? r.y : r.x), ry = Number(q.rot ? r.x : r.y), rw = Number(q.rot ? r.h : r.w), rh = Number(q.rot ? r.w : r.h);
                if (![rx, ry, rw, rh].every(isFinite)) return;
                var w = rw * sc, h = rh * sc, pc = recut() ? recut().parse(r.code) : null;
                var t = pc ? sizeText(pc.a, pc.b) : sizeText(r.w, r.h), vert = h > w * 1.4;
                var fs = Math.max(8, Math.min(15, (vert ? h : w) / (t.length * 0.62), (vert ? w : h) / 1.5));
                g += '<rect x="' + (X + rx * sc).toFixed(1) + '" y="' + (Y + ry * sc).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" fill="#86efac" stroke="#166534" stroke-width="1.6"/>';
                var tx = X + (rx + rw / 2) * sc, ty = Y + (ry + rh / 2) * sc;
                g += '<text x="' + tx.toFixed(1) + '" y="' + ty.toFixed(1) + '" text-anchor="middle" dominant-baseline="middle" font-size="' + fs.toFixed(1) + '" font-weight="700" fill="#14532d"' + (vert ? ' transform="rotate(-90 ' + tx.toFixed(1) + ' ' + ty.toFixed(1) + ')"' : '') + '>' + esc(t) + '</text>';
            });
            if (!rects.length) g += '<text x="' + (X + q.w * sc / 2).toFixed(1) + '" y="' + (Y + q.h * sc / 2 + 5).toFixed(1) + '" text-anchor="middle" font-size="14" font-weight="800" fill="#15803d">ดี ' + sizeText(p.w, p.h) + '</text>';
        });
        g += '<text x="' + (FW / 2).toFixed(0) + '" y="' + (H + 2 * pad - 6).toFixed(0) + '" text-anchor="middle" font-size="12" font-weight="600" fill="#475569">ลายแดง = ส่วนเสีย · เขียว = ส่วนดี' + ((layouts || []).length ? ' (กรอบ = ชิ้นที่จะตัด)' : '') + (okAll ? '' : ' · วาดได้ไม่ครบทุกก้อน') + '</text>';
        return g + '</svg>';
    }

    var api = { plan: plan, fitting: fitting, trimOf: trimOf, svg: svg, edges: edges, sizeText: sizeText, fmt: fmt, KIND: KIND, LEVEL: LEVEL, WT: WT, MIN_STRIP: MIN_STRIP };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.GlassSalvage = api;
})(typeof window !== 'undefined' ? window : this);
