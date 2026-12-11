/* ตัวคิดตัดอลูมิเนียมส่วนเกินเป็นท่อนสั้นที่ขาด (เจ้าของสั่ง 11/12/2569 — หลักการเดียวกับตัดกระจกส่วนเกิน)
 * - "เกิน"   = ยอดที่มี − ที่จองในใบสั่งตัด − ที่เก็บไว้ (พอใช้ keepDays วัน แต่ไม่ต่ำกว่า minKeep ท่อน)
 * - "ขาด"    = ให้มีพอใช้ targetDays วัน (นับของที่รอโรงงานส่ง + ใบตัดที่ยังไม่ตัดแล้ว)
 * - ความต้องการต่อวันมาจาก rpc_alu_recut_demand = ออเดอร์ย้อนหลัง × สูตรวัสดุ
 * - รุ่นที่เพิ่งเริ่มขาย (ขายครั้งแรกไม่ถึง newDays วัน) ยังไม่แตะ
 * - ตัดได้เฉพาะชนิดชิ้นที่เปิดไว้ (ชิ้นเจาะ/บากแล้วห้ามตัด) · ชิ้น/สีเดียวกัน
 *   เปิดตัดข้ามรุ่น = ใช้เส้นโรงงานเดียวกัน (เช่น ขวางบนประตู ↔ ขวางบนหน้าต่าง) ตามแท็บ 📏 หน้าสั่งตัดอลู
 * - 1 ท่อนตัดได้หลายชิ้น (ชิ้นรวม + รอยเลื่อยระหว่างชิ้น ≤ ความยาวท่อน) · เลือกท่อนสั้นสุดที่เหลือเศษน้อย
 * ใช้ได้ทั้งในเบราว์เซอร์ (window.AluRecut) และ node (ไว้เทส)
 */
(function (root) {
    'use strict';

    var DEFAULTS = { histDays: 90, keepDays: 90, minKeep: 10, targetDays: 45, newDays: 30, minUtil: 50 };
    var EPS = 1e-6;
    var KIND = { SLD: 'ประตู', SLWD: 'หน้าต่าง', ALU: 'ยูเนี่ยน' };
    var COLOR = { W: 'ขาว', B: 'ดำ' };

    // SLWD-ขวางบน-ขาว-46.2 → {group:'SLWD-ขวางบน-ขาว', piece:'SLWD-ขวางบน', part:'ขวางบน', color:'ขาว', len:46.2}
    function parse(code) {
        code = String(code || '');
        var m = code.match(/^([^-]+-.+-[^-]+)-([0-9]+(?:\.[0-9]+)?)$/);
        if (!m) return null;
        var group = m[1];
        var piece = group.replace(/-[^-]+$/, '');
        var c = group.slice(piece.length + 1);
        var model = piece.split('-')[0];
        return {
            group: group, piece: piece, model: model, kind: KIND[model] || model,
            part: piece.slice(model.length + 1), color: COLOR[c] || c, len: Number(m[2])
        };
    }

    function fmt(n) { return String(Math.round(Number(n) * 100) / 100); }
    function pieceLabel(piece) {   // SLWD-ขวางบน → หน้าต่าง ขวางบน
        var model = String(piece).split('-')[0];
        return (KIND[model] || model) + ' ' + String(piece).slice(model.length + 1);
    }

    /* วิเคราะห์ยอด: items = [{product_code, product_name, quantity, storage_location}]
     * demand = [{product_code, demand, window_days, first_order_at, in_bom, incoming}]
     * pending = ใบสั่งตัดที่ยังไม่ได้ตัด [{lines:[{source, pieces, outputs:[{code, per_piece}]}]}] */
    function analyze(items, demand, pending, settings, now) {
        var s = Object.assign({}, DEFAULTS, settings || {});
        var t = now ? new Date(now).getTime() : Date.now();
        var dem = {};
        (demand || []).forEach(function (d) { dem[d.product_code] = d; });
        var reserved = {}, recutIn = {};
        (pending || []).forEach(function (j) {
            (j.lines || []).forEach(function (l) {
                var n = Number(l.pieces) || 0;
                reserved[l.source] = (reserved[l.source] || 0) + n;
                (l.outputs || []).forEach(function (o) {
                    recutIn[o.code] = (recutIn[o.code] || 0) + (Number(o.per_piece) || 0) * n;
                });
            });
        });
        var out = [];
        (items || []).forEach(function (it) {
            var p = parse(it.product_code);
            if (!p) return;
            var d = dem[it.product_code] || {};
            var win = Number(d.window_days) || s.histDays;
            var daily = (Number(d.demand) || 0) / Math.max(win, 1);
            var first = d.first_order_at ? new Date(d.first_order_at).getTime() : null;
            var isNew = !!d.in_bom && (first == null || (t - first) < s.newDays * 864e5);
            var qty = Math.max(0, Number(it.quantity) || 0);
            var keep = Math.max(Math.ceil(daily * s.keepDays - EPS), s.minKeep);
            var target = Math.ceil(daily * s.targetDays - EPS);
            var res = reserved[it.product_code] || 0;
            var aoIn = Math.max(0, Number(d.incoming) || 0);
            var inc = aoIn + (recutIn[it.product_code] || 0);
            var active = !isNew && daily > 0;
            out.push({
                code: it.product_code, name: it.product_name || it.product_code, loc: it.storage_location || '',
                group: p.group, piece: p.piece, model: p.model, kind: p.kind, part: p.part, color: p.color, len: p.len,
                qty: qty, demand: Number(d.demand) || 0, windowDays: win, daily: daily,
                daysLeft: daily > 0 ? (qty + inc) / daily : Infinity,
                inBom: !!d.in_bom, isNew: isNew, keep: keep, target: target,
                reserved: res, incoming: inc, aoIncoming: aoIn, recutIncoming: recutIn[it.product_code] || 0,
                excess: isNew ? 0 : Math.max(0, qty - res - keep),
                need: active ? Math.max(0, target - qty - inc) : 0,
                room: active ? Math.max(0, keep - qty - inc) : 0      // เติมได้ถึงระดับเก็บ (keepDays)
            });
        });
        return out;
    }

    /* แบบตัดดีที่สุดของท่อนยาว L: ต้องมี "first" อย่างน้อย 1 ชิ้น · ชิ้นอื่นจาก cands (จำนวนไม่เกิน cap)
     * ชิ้นรวม + รอยเลื่อย (ระหว่างชิ้น) ≤ L · ค่า = ความยาว × น้ำหนัก (ชิ้นที่ขาด 1 · เติมถึงระดับเก็บ 0.35) */
    function pack(L, first, cands, cap, weight, kerf) {
        var list = cands.filter(function (c) { return (cap[c.code] || 0) > 0 && c.len <= L + EPS; })
            .sort(function (a, b) { return b.len - a.len; });
        var cnt = {}; cnt[first.code] = 1;
        var rem0 = L - first.len;
        if (rem0 < -EPS) return null;
        var best = { val: -1, cnt: null };
        var steps = 0;
        function used(c) { return cnt[c.code] || 0; }
        function dfs(i, rem, val) {
            if (++steps > 20000) return;
            if (val > best.val + EPS) best = { val: val, cnt: Object.assign({}, cnt) };
            if (i >= list.length) return;
            if (val + Math.max(0, rem) <= best.val + EPS) return;   // ค่าสูงสุดต่อ ซม. = 1
            var c = list[i];
            var room = (cap[c.code] || 0) - used(c);
            var fit = Math.floor((rem + EPS) / (c.len + kerf));
            var maxN = Math.max(0, Math.min(room, fit));
            for (var n = maxN; n >= 0; n--) {
                if (n) cnt[c.code] = used(c) + n;
                dfs(i + 1, rem - n * (c.len + kerf), val + n * c.len * (weight[c.code] || 0));
                if (n) { cnt[c.code] -= n; if (!cnt[c.code]) delete cnt[c.code]; }
            }
        }
        cnt[first.code] = 1;
        dfs(0, rem0, first.len * (weight[first.code] || 0));
        if (!best.cnt) return null;
        var usedLen = 0, n = 0;
        Object.keys(best.cnt).forEach(function (k) {
            var c = cands.find(function (x) { return x.code === k; }) || first;
            usedLen += c.len * best.cnt[k]; n += best.cnt[k];
        });
        return { cnt: best.cnt, usedLen: usedLen, pieces: n, waste: L - usedLen - Math.max(0, n - 1) * kerf, util: usedLen / L };
    }

    /* rules = { allowed: [ชนิดชิ้น], cross: bool, kerf: ซม., profiles: {กลุ่ม: เส้นโรงงาน} }
     * → { suggestions:[{source, pieces, outputs:[{code, len, per_piece}], waste, util, …}], leftovers, unmet } */
    function plan(stats, settings, rules) {
        var s = Object.assign({}, DEFAULTS, settings || {});
        rules = rules || {};
        var allowed = new Set(rules.allowed || []);
        var kerf = Math.max(0, Number(rules.kerf) || 0);
        var minUtil = (Number(s.minUtil) || 0) / 100;
        var profiles = rules.profiles || {};
        function fam(x) { return rules.cross && profiles[x.group] ? 'P:' + profiles[x.group] : x.group; }
        var byCode = {};
        stats.forEach(function (x) { byCode[x.code] = x; });
        var fams = {};
        stats.forEach(function (x) {
            if (!allowed.has(x.piece)) return;
            var f = fam(x);
            var g = fams[f] = fams[f] || { src: [], tgt: [] };
            if (x.excess > 0) g.src.push(x);
            if (x.room > 0) g.tgt.push(x);
        });
        var cap = {}, need = {}, avail = {};
        stats.forEach(function (x) { cap[x.code] = x.room; need[x.code] = x.need; avail[x.code] = x.excess; });
        var suggestions = [], unmetSet = {};
        Object.keys(fams).sort().forEach(function (f) {
            var g = fams[f];
            if (!g.src.length || !g.tgt.some(function (t) { return need[t.code] > 0; })) return;
            var lines = {}, blocked = {}, guard = 0;
            while (guard++ < 400) {
                // ชิ้นยาวก่อน (ตัดได้จากท่อนน้อยแบบกว่า) · ยาวเท่ากัน = ใกล้หมดก่อน
                var T = g.tgt.filter(function (t) { return need[t.code] > 0 && !blocked[t.code]; })
                    .sort(function (a, b) {
                        return b.len - a.len || (a.qty + a.incoming) / a.daily - (b.qty + b.incoming) / b.daily || b.daily - a.daily;
                    });
                if (!T.length) break;
                var t = T[0];
                var weight = {};
                g.tgt.forEach(function (x) { weight[x.code] = need[x.code] > 0 ? 1 : 0.35; });
                var opts = [];
                g.src.filter(function (x) { return avail[x.code] > 0 && x.len >= t.len - EPS && x.code !== t.code; })
                    .sort(function (a, b) { return a.len - b.len; })
                    .forEach(function (src) {
                        var cands = g.tgt.filter(function (x) { return x.code !== src.code && x.len <= src.len + EPS; });
                        var p = pack(src.len, t, cands, cap, weight, kerf);
                        if (p) opts.push({ src: src, p: p });
                    });
                // ใช้เนื้อท่อนมากสุด แต่ถ้าท่อนสั้นกว่าใช้เนื้อพอ ๆ กัน (ห่างไม่เกิน 5%) เลือกท่อนสั้น — เก็บท่อนยาวไว้ทำชิ้นยาว
                var topU = opts.reduce(function (m, o) { return Math.max(m, o.p.util); }, 0);
                var best = opts.find(function (o) { return o.p.util >= topU - 0.05 - EPS; }) || null;
                if (!best || best.p.util + EPS < minUtil) { blocked[t.code] = true; continue; }
                var src = best.src, cnt = best.p.cnt;
                // จำนวนท่อน: จนขนาดที่ขาดมากสุดในแบบนี้ครบ · ทุกขนาดไม่เกินระดับเก็บ · ไม่เกินท่อนที่เกิน
                var k = avail[src.code], kNeed = 0;
                Object.keys(cnt).forEach(function (c) {
                    k = Math.min(k, Math.floor(cap[c] / cnt[c]));
                    if (need[c] > 0) kNeed = Math.max(kNeed, Math.ceil(need[c] / cnt[c]));
                });
                k = Math.min(k, kNeed);
                if (k <= 0) { blocked[t.code] = true; continue; }
                var outs = Object.keys(cnt).map(function (c) { return { code: c, len: byCode[c].len, per_piece: cnt[c] }; })
                    .sort(function (a, b) { return b.len - a.len; });
                var sig = src.code + '|' + outs.map(function (o) { return o.code + '*' + o.per_piece; }).join(',');
                if (lines[sig]) lines[sig].pieces += k;
                else lines[sig] = { source: src.code, pieces: k, outputs: outs, waste: best.p.waste, util: best.p.util, usedLen: best.p.usedLen };
                avail[src.code] -= k;
                Object.keys(cnt).forEach(function (c) {
                    cap[c] -= cnt[c] * k;
                    need[c] = Math.max(0, need[c] - cnt[c] * k);
                });
            }
            Object.keys(lines).forEach(function (k) {
                var l = lines[k], x = byCode[l.source];
                suggestions.push({
                    source: l.source, sourceName: x.name, group: x.group, piece: x.piece, color: x.color, model: x.model, family: f,
                    len: x.len, qty: x.qty, keep: x.keep, excess: x.excess, reserved: x.reserved, loc: x.loc,
                    pieces: l.pieces, maxPieces: l.pieces, outputs: l.outputs, waste: l.waste, util: l.util
                });
            });
        });
        suggestions.sort(function (a, b) { return a.group < b.group ? -1 : a.group > b.group ? 1 : b.len - a.len || b.pieces - a.pieces; });
        var leftovers = stats.filter(function (x) { return allowed.has(x.piece) && avail[x.code] > 0; })
            .map(function (x) { return { code: x.code, left: avail[x.code], qty: x.qty, keep: x.keep }; });
        var unmet = stats.filter(function (x) { return x.need > 0 && need[x.code] > 0; })
            .map(function (x) { return { code: x.code, left: need[x.code], need: x.need, allowed: allowed.has(x.piece) }; });
        return { suggestions: suggestions, leftovers: leftovers, unmet: unmet };
    }

    /* ท่อน 1 ท่อนเป็น SVG แนวนอน: ชิ้นที่ได้ + เศษ (ตัวเลข ซม.) */
    function svg(L, outputs, opts) {
        opts = opts || {};
        var W = opts.width || 260, H = opts.height || 30, print = !!opts.print;
        var sc = W / Math.max(L, 1);
        var colors = ['#2563eb', '#16a34a', '#d97706', '#9333ea', '#dc2626', '#0891b2'];
        var parts = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ' + (W + 2) + ' ' + (H + 2) + '" width="' + (W + 2) + '" height="' + (H + 2) + '">',
            '<rect x="0" y="0" width="' + W + '" height="' + H + '" rx="3" fill="' + (print ? '#fff' : 'rgba(148,163,184,.18)') + '" stroke="' + (print ? '#000' : '#64748b') + '" stroke-dasharray="4 3"/>'];
        var x = 0, ci = 0, kerf = Number(opts.kerf) || 0;
        (outputs || []).forEach(function (o) {
            var col = colors[ci++ % colors.length];
            for (var i = 0; i < (Number(o.per_piece) || 0); i++) {
                var w = o.len * sc;
                parts.push('<rect x="' + x.toFixed(2) + '" y="0" width="' + w.toFixed(2) + '" height="' + H + '" rx="2" fill="' + (print ? '#e5e5e5' : col + '33') + '" stroke="' + (print ? '#000' : col) + '" stroke-width="1.5"/>');
                var label = fmt(o.len);
                var fs = Math.max(8, Math.min(13, w / (label.length * 0.62)));
                if (w > 18) parts.push('<text x="' + (x + w / 2).toFixed(2) + '" y="' + (H / 2) + '" font-size="' + fs.toFixed(1) + '" text-anchor="middle" dominant-baseline="middle" font-family="Kanit,sans-serif" font-weight="700" fill="' + (print ? '#000' : col) + '">' + label + '</text>');
                x += w + kerf * sc;
            }
        });
        parts.push('</svg>');
        return parts.join('');
    }

    var api = { DEFAULTS: DEFAULTS, parse: parse, analyze: analyze, plan: plan, pack: pack, svg: svg, fmt: fmt, pieceLabel: pieceLabel };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.AluRecut = api;
})(typeof window !== 'undefined' ? window : this);
