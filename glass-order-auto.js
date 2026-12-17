/* glass-order-auto.js — หน้า 🧾 สั่งกระจก พ่วง ERP: ระบบคิดเองว่าขนาดไหนควรเก็บเยอะ/น้อย แล้วเสนอใบสั่งให้กด (เจ้าของสั่ง 16/12/2569)
 * - อ่านสต็อกกระจก + ยอดใช้จริงจาก ERP (อ่านอย่างเดียว) → ตัวคิดอยู่ที่ glass-order-plan.js · ตัวจัดผังยังเป็นเครื่องเดิม (glass-order-engine.js)
 * - โหมด "ระบบคิดให้" (ค่าเริ่มต้น) = ไม่ต้องกรอกยอด ไม่ใช้ขั้นต่ำ/เพดานที่ตั้งมือ · โหมด "กรอกเอง" = หน้าเดิมทุกอย่าง
 * - อ่าน ERP ไม่ได้ / ไฟล์นี้โหลดไม่ขึ้น = หน้าทำงานแบบเดิม (กรอกเอง)
 * - ใบที่ระบบเสนอเดินเส้นทางเดิมทุกขั้น (ร่าง → รออนุมัติ → เจ้าของอนุมัติ) ไม่มีอะไรถูกสั่งเองโดยไม่มีคนกด
 * ตัวแปร ord… / pieces / orders / settings … เป็นของหน้า glass_order.html (อ่านตอนเรียกใช้) */
(function () {
  'use strict';
  const P = window.GlassPlan;
  if (!P) return;                                  // ไม่มีตัวคิด = หน้าเดิม

  const FRESH = 10 * 60e3;                         // อ่านไว้นานกว่านี้ = อ่านใหม่ให้เองตอนเปิดหน้า
  const REG = 5 * 60e3;                            // เกณฑ์/ขนาด/แบบตัด/ราคา อ่านไว้นานกว่านี้ = อ่านใหม่พร้อมสต็อก (หน้าที่เปิดค้างไว้ทั้งวัน)
  const DAY = 864e5;                               // ยอดที่พิมพ์เอง/ที่ปิดไว้ ค้างนานกว่านี้ = ทิ้ง กลับไปใช้ ERP
  const RECHECK = 3 * 60e3;                        // กดสั่งจริง: อ่านไว้นานกว่านี้ต้องอ่านใหม่ก่อน
  const OLD_WAIT = 14;                             // อนุมัติ/ส่งแล้วเกินกี่วันยังไม่กดรับ = เตือน
  const LABELS = ['เยอะ', 'กลาง', 'น้อย', 'ไม่ต้อง'];
  const LABEL_TXT = { 'เยอะ': 'เก็บเยอะ', 'กลาง': 'เก็บกลาง', 'น้อย': 'เก็บน้อย', 'ไม่ต้อง': 'ไม่ต้องเก็บ' };
  const LABEL_CHIP = { 'เยอะ': 'c-blue', 'กลาง': 'c-done', 'น้อย': 'c-gray', 'ไม่ต้อง': 'c-gray' };
  const ST_TXT = { low: '🔴 ใกล้หมด', top: '🟡 ควรเติม', ok: '✅ พอใช้', over: '📦 มีเกิน', none: 'ไม่มีคนใช้' };

  let data = null, loadP = null, err = '', calcErr = '', failSig = '', filled = false, paintT = 0, partT = 0, prevT = 0;
  let pc = {}, lc = {}, sc = {}, polC = {}, froz = null, sug = null, buying = false, counting = false, cellOn = null;
  const open = { edit: false, more: false, out: false, lost: false, all: false };       // กล่องพับ (จำไว้นอกหน้าจอ วาดใหม่แล้วไม่หุบ)
  let reading = false, look2 = 0, regAt = Date.now(), handAt = 0, handS = '';                          // ทะเบียนอ่านล่าสุด · คนพิมพ์ยอด/ปิดขนาดครั้งล่าสุด
  let wasOn = false;                                                       // จอนี้เพิ่งอยู่โหมดระบบคิด (หรือดึงร่างของโหมดนั้นกลับมา) — สลับเป็นกรอกเองต้องเติมช่องว่างให้ก่อน
  let fSt = '', fLb = '', fQ = '';                                         // ตัวกรองตาราง

  const cli = () => (window.auth && window.auth.supabase) || sb;
  const nf = n => (Math.round(Number(n) || 0)).toLocaleString('th-TH');
  const sum = (a, f) => a.reduce((s, x) => s + (Number(f(x)) || 0), 0);
  const cntLink = (code, txt) => '<a href="stock_count.html' + (code ? '?q=' + encodeURIComponent(code) : '') + '" target="_blank" rel="noopener" onclick="GlassAuto.goCount()">' + txt + '</a>';
  const canOpen = p => { try { return !!(window.auth && typeof window.auth.canAccessPage === 'function' && window.auth.canAccessPage(p)); } catch (e) { return false; } };
  const hasLines = () => !!(ordLines && ordLines.length);
  const nameOf = p => p ? (p.name || pieceName(p.a_mm, p.b_mm)) : 'ชิ้นนอกทะเบียน';

  /* ---------- เกณฑ์ + สถานะข้อมูล ---------- */
  function pol() { if (polC.s !== settings) polC = { s: settings, p: P.policy((settings || {}).glass_plan) }; return polC.p; }
  const wants = () => pol().mode === 'auto';
  /* ข้อมูลยังใช้ได้ไหม — ใบที่ "กำลังมา" ตอนอ่าน ถูกกดรับไปแล้ว = สต็อกที่อ่านไว้เก่า (ของเข้าแล้วแต่ยังไม่อยู่ในยอด) ต้องอ่านใหม่ */
  function valid() {
    if (!data || data.hist !== pol().hist_days) return false;
    if (data.chk !== orders) { data.chk = orders; data.bad = orders.some(o => data.wait.has(o.id) && o.status === 'รับของแล้ว'); }
    return !data.bad;
  }
  const on = () => wants() && valid();
  /* กระจกของใบนี้อยู่ในสต็อก ERP แล้ว แต่ใบยังเปิดอยู่ (เน็ตหลุดตอนปิดใบ) = ไม่นับเป็นของที่กำลังมาอีก */
  const isIn = o => !!(data && data.in && data.in.has(o.id) && P.WAIT_STATES.indexOf(o.status) >= 0);
  const coming = () => data && data.in && data.in.size ? orders.filter(o => !isIn(o)) : orders;

  function plan() {
    if (pc.d === data && pc.p === pieces && pc.o === orders && pc.s === settings && pc.e === ordEditId) return pc.v;
    const inc = P.incomingOf(coming(), { except: ordEditId });
    Object.keys(inc.cells).forEach(k => {                                     // ขนาดที่ถูก 🔗 รวมไปแล้ว: ของที่กำลังมาในชื่อเดิม นับเป็นของขนาดปลายทาง
      const x = splitK(k), p = pieces.find(q => q.id === x[0]), to = p && p.active === false && typeof mergeTarget === 'function' ? mergeTarget(p) : null;
      if (to) { const n = to.id + '|' + x[1]; inc.cells[n] = (inc.cells[n] || 0) + inc.cells[k]; delete inc.cells[k]; }
    });
    const over = ordOverPct((settings || {}).glass_rules || {});
    const v = P.build({ pieces, colors: activeColors(), stock: data.stock, demand: data.demand, incoming: inc.cells, policy: pol(), now: data.at,
      findSame: GlassEngine.findSamePiece, stretch: m => GlassEngine.capOfMax(m, over) });
    v.inc = inc;
    pc = { d: data, p: pieces, o: orders, s: settings, e: ordEditId, v };
    return v;
  }
  const cellOf = (pid, ck) => plan().cells[pid + '|' + ck];
  /* ชิ้นงานของโรงที่เลือก พร้อมขั้นต่ำ/เพดานที่ระบบคิด (ทะเบียนจริงไม่ถูกแก้) */
  function levels(list) {
    const v = plan();
    if (lc.v !== v || lc.f !== ordFactory || lc.p !== pieces) lc = { v, f: ordFactory, p: pieces, a: P.applyLevels(list, v, activeColors()) };
    return lc.a;
  }
  /* ลายเซ็นของทุกอย่างที่ทำให้ใบสั่งเปลี่ยน นอกจากยอด (ระดับที่คิดได้ · แบบตัด · ราคา · ขนาดแผ่น) */
  function sig() {
    const v = plan();
    if (sc.v !== v || sc.a !== patterns || sc.b !== sheets || sc.c !== sizes || sc.f !== ordFactory || sc.o !== orders) {
      const t = Object.keys(v.cells).map(k => k + v.cells[k].min + ',' + v.cells[k].max).join(';') + '#' +
        patterns.map(p => [p.id, p.active, p.updated_at, p.factory, p.sheet_size_id].join(',')).join(';') + '#' +
        sheets.map(s => [s.id, s.active, s.price_satang, s.color, s.sheet_size_id].join(',')).join(';') + '#' +
        sizes.map(s => [s.id, s.active, s.w_mm, s.h_mm].join(',')).join(';') + '#' + Object.keys(patUses() || {}).sort().join(',');
      let a = 2166136261, b = 5381;
      for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 33) + c) | 0; }
      sc = { v, a: patterns, b: sheets, c: sizes, f: ordFactory, o: orders, s: (a >>> 0).toString(36) + (b >>> 0).toString(36) + t.length };
    }
    return sc.s;
  }

  /* ---------- อ่าน ERP ---------- */
  async function readAll(fn, args) {                // ฐานส่งกลับได้ครั้งละ 1,000 แถว (กระจกมี 1,600+ รหัส)
    const out = [], seen = new Set();
    for (let f = 0; f < 50000; f += 1000) {
      const r = await cli().rpc(fn, args).order('product_code').range(f, f + 999);
      if (r.error) throw r.error;
      const rows = r.data || [];
      let n = 0;                                    // รหัสละแถวเดียว — แถวซ้ำ (ฐานไม่รับการแบ่งหน้า/มีคนเพิ่มรหัสระหว่างอ่าน) ไม่นับสองรอบ ไม่งั้นยอดใช้บวมแล้วสั่งเกิน
      rows.forEach(x => { const k = String(x.product_code); if (!seen.has(k)) { seen.add(k); out.push(x); n++; } });
      if (rows.length < 1000 || !n) break;
    }
    return out;
  }
  const waitKey = list => list.map(o => o.id + '|' + o.status).sort().join('\n');
  const memWait = () => waitKey(orders.filter(o => P.WAIT_STATES.indexOf(o.status) >= 0));
  async function readWait() {
    const r = await cli().from('glass_pattern_orders').select('id,status').in('status', P.WAIT_STATES).limit(1000);
    if (r.error) throw r.error;
    return r.data || [];
  }
  async function readIn(w) {                        // ถามก่อนอ่านสต็อกเสมอ (เข้าแล้ว = อยู่ในยอดที่กำลังจะอ่าน) · ถามไม่ได้ = ถือว่ายังไม่เข้า
    const r = await Promise.all(w.filter(o => o.status !== 'รออนุมัติ').slice(0, 12).map(o => cli().rpc('rpc_glass_order_receipt', { p_ref: o.id }).then(x => !x.error && x.data && x.data.received ? o.id : '', () => '')));
    return new Set(r.filter(Boolean));
  }
  /* ใบที่ปิดแล้วใน 30 วัน แต่กระจกเข้าสต็อกน้อยกว่าที่สั่ง = ร้านอาจส่งตามมา ต้องถามก่อนสั่งใหม่ · ถามไม่ได้ = ไม่เตือน */
  const MISS_DAYS = 30, missOff = () => { try { return JSON.parse(localStorage.getItem('glass.missOk') || '[]'); } catch (e) { return []; } };
  async function readMiss() {
    const l = orders.filter(o => o.status === 'รับของแล้ว' && Date.now() - Date.parse(o.received_at || '') < MISS_DAYS * 864e5).slice(0, 12);
    const r = await Promise.all(l.map(o => cli().rpc('rpc_glass_order_receipt', { p_ref: o.id }).then(x => {
      const n = !x.error && x.data && x.data.received ? sum(o.after || [], y => Number(y.produced) || 0) - (Number(x.data.pieces) || 0) : 0;
      return n > 0 ? { id: o.id, n, at: o.received_at, f: String(o.factory || '') } : null;
    }, () => null)));
    return r.filter(Boolean);
  }
  const missHere = () => { const off = missOff(); return ((data && data.miss) || []).filter(x => off.indexOf(x.id) < 0 && (!ordFactory || !x.f || x.f === ordFactory)); };
  function missOk(id) { try { localStorage.setItem('glass.missOk', JSON.stringify(missOff().concat(id).slice(-50))); } catch (e) {} if (data && data.miss) data.miss = data.miss.filter(x => x.id !== id); render(); }
  function why(e) {
    const m = String((e && e.message) || e || '');
    if (String((e && e.code) || '') === '42501' || /ไม่มีสิทธิ์/.test(m)) return 'บัญชีนี้ยังไม่มีสิทธิ์ดูยอดใช้กระจก — ให้ CEO ติ๊กหน้า "ตัดกระจกส่วนเกิน" ให้บัญชีนี้ ที่หน้าจัดการสมาชิก';
    return dbErr(e);
  }
  /* อ่านสต็อก + ยอดใช้ + ใบที่กำลังมา ให้เป็นภาพเวลาเดียวกัน (ใบเดินสถานะระหว่างอ่าน = อ่านใหม่) · พลาด = ไม่ลองซ้ำเอง รอคนกด */
  /* อ่านตารางของหน้านี้ใหม่ — เน็ตสะดุดอ่านไม่ครบ = ใช้ของเดิมต่อ (หน้าที่กำลังทำอยู่ไม่พัง) แล้วบอกว่าอ่านไม่สำเร็จ · คืนข้อความที่พลาด */
  const tableErr = () => settingsErr || sheetErr || pieceErr || patErr || orderErr || '';
  async function softReload() {
    const ok0 = !tableErr() && pieces.length > 0, was = [settings, members, pendingCount, sizes, sheets, pieces, patterns, orders, ordFactory, verifyCols, verifyErr, factoryCols, membersErr, loadErr];
    await reload();
    const bad = tableErr();
    if (!bad) { regAt = Date.now(); return ''; }
    if (ok0 && !authDead) {
      [settings, members, pendingCount, sizes, sheets, pieces, patterns, orders, ordFactory, verifyCols, verifyErr, factoryCols, membersErr, loadErr] = was;
      settingsErr = sheetErr = pieceErr = patErr = orderErr = '';
      updateBadge(); toast('อ่านข้อมูลใหม่ไม่ครบ (เน็ตสะดุด) — ใช้ข้อมูลเดิมไปก่อน', true);
    }
    return bad;
  }
  async function readErp() {
    const hist = pol().hist_days;
    try {
      let st, dm, got, w = await readWait();
      for (let i = 0; i < 3; i++) {
        got = await readIn(w);
        [st, dm] = await Promise.all([readAll('rpc_glass_stock_for_order'), readAll('rpc_glass_demand', { p_days: hist })]);
        const w2 = await readWait(), same = waitKey(w2) === waitKey(w);
        w = w2;
        if (same) break;
      }
      if (!st.length || !dm.length) throw new Error('ข้อมูลจาก ERP ว่างเปล่า — ยังไม่ใช้คิด');
      if (waitKey(w) !== memWait() || Date.now() - regAt > REG) { const bad = await softReload(); if (bad) throw new Error(bad); }
      const miss = await readMiss();
      if (authDead) return false;
      data = { miss, stock: st, demand: dm, hist, at: Date.now(), exp: Date.now() + FRESH, wait: new Set(w.map(o => o.id)), in: got };
      err = ''; filled = false;
      if (on()) { settle(); if (hasLines()) ordApply(); }
      return true;
    } catch (e) { err = why(e); return false; }
  }
  function load() {
    if (!loadP) { err = ''; loadP = readErp().finally(() => { loadP = null; paint(); }); }
    return loadP;
  }
  const typing = () => { const a = document.activeElement, c = $('content'); return !!(a && c && c.contains(a) && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)); };
  /* วาดหน้าใหม่เมื่อข้อมูลมาถึง — ไม่วาดทับตอนกำลังพิมพ์/กำลังบันทึก */
  function paint() {
    clearTimeout(paintT);
    if (view !== 'order' || authDead) return;
    if (busy || ordCalcing || buying || (typing() && !reading)) { paintT = setTimeout(paint, 1200); return; }
    render();
  }
  function stale() { if (data) data.exp = 0; err = ''; }                    // 🔄 บนหัวเว็บ
  function forget() { data = null; err = ''; }                              // เพิ่งรับกระจกเข้า = ยอดเดิมใช้ไม่ได้
  async function reread() { if (loadP) return; stale(); const p = load(); render(); if (await p) toast('อ่านสต็อกและยอดใช้จาก ERP ใหม่แล้ว ✓'); }

  /* ---------- ยอดที่คนพิมพ์เอง (ทับยอด ERP เฉพาะใบนี้) ---------- */
  const typedN = () => Object.keys(ordTyped).length;
  const splitK = k => { const i = k.lastIndexOf('|'); return [k.slice(0, i), k.slice(i + 1)]; };
  function typedHere() { const ids = new Set(ordPieces().map(p => p.id)); return Object.keys(ordTyped).filter(k => ids.has(splitK(k)[0])).length; }
  function typedRaw(pid, ck) { return ordTyped[pid + '|' + ck] && ordStock[pid] && ordStock[pid][ck] != null ? ordStock[pid][ck] : ''; }
  /* ส่งใบ/เลิกแก้ใบของโรงหนึ่ง = ล้างเฉพาะยอดที่พิมพ์กับที่ปิดไว้ของโรงนั้น (อีกโรงนับค้างไว้ ต้องไม่หาย) */
  function clearMine(all) {
    ordPieces().forEach(p => { if (all) { delete ordStock[p.id]; delete ordSkip[p.id]; } Object.keys(ordTyped).forEach(k => { if (splitK(k)[0] === p.id) delete ordTyped[k]; }); });
    if (all && (Object.keys(ordTyped).length || ordSkipN())) ordDirtyFlag = true;
  }
  function unset(pid, ck) {
    delete ordTyped[pid + '|' + ck];
    if (ordStock[pid]) { delete ordStock[pid][ck]; if (!Object.keys(ordStock[pid]).length) delete ordStock[pid]; }
  }
  const handSig = () => JSON.stringify([Object.keys(ordTyped).sort().map(k => { const x = splitK(k); return [k, (ordStock[x[0]] || {})[x[1]]]; }), ordSkip]);
  /* ดึงร่างที่ค้างในเครื่องกลับมา — จำไว้ว่าพิมพ์เมื่อไหร่ (ร่างเก่าหลายวัน = ของในคลังเปลี่ยนไปแล้ว ห้ามเอามาคิด) */
  function fromDraft(d) { if (!d.auto && Object.keys(ordStock).length) filled = true;      // ร่างจากแบบกรอกเอง: ช่องที่คนตั้งใจเว้นว่างไว้ ห้ามเติมให้เอง
    handS = handSig(); handAt = Date.parse(d.hand || d.at || '') || 0; if (d.auto) wasOn = true; }
  function expire() {
    const n = typedN(), k = ordSkipN();
    if (ordEditId || !handAt || Date.now() - handAt < DAY || !(n || k)) return;
    ordTyped = {}; ordSkip = {};
    toast('ค้างไว้เกิน 1 วันแล้ว จึงไม่เอามาคิด: ' + [n && 'ยอดที่พิมพ์เอง ' + n + ' ช่อง', k && 'ขนาดที่ปิดไว้ ' + k + ' ช่อง'].filter(Boolean).join(' · ') + ' — ใช้ยอดล่าสุดจาก ERP แทน', true);
  }
  /* ไม่มีอะไรที่คนแก้ค้างอยู่แล้ว = ไม่ต้องเตือน "ยังไม่ได้บันทึก" */
  function tidy() {
    const s = handSig(); if (s !== handS) { handS = s; handAt = Date.now(); }
    if (!ordEditId && ordDirtyFlag && !typedN() && !hasLines() && !ordSkipN() && !String(ordNote || '').trim()) ordDirtyFlag = false;
    ordDraftSave();
  }
  /* เข้าโหมดระบบคิด: ช่องที่ไม่ได้พิมพ์เอง (ยอดจากใบเก่า/ร่างเก่า) ทิ้ง ใช้ยอด ERP แทน */
  function settle() {
    expire();
    const keep = {};
    Object.keys(ordTyped).forEach(k => {
      const x = splitK(k), v = ordStock[x[0]] && ordStock[x[0]][x[1]];
      if (v == null || String(v).trim() === '') { delete ordTyped[k]; return; }
      (keep[x[0]] = keep[x[0]] || {})[x[1]] = v;
    });
    ordStock = keep; ordFill = '';
    tidy();
  }
  /* อ่าน ERP ไม่ได้ → กลับไปกรอกเอง: เติมช่องว่างจากใบที่เปิดอยู่/ใบล่าสุดของโรงนี้ครั้งเดียว (ช่องว่าง = เครื่องคิดถือว่าไม่มีของ) */
  function fallbackFill() {
    if (filled) return;
    filled = true; ordAuto = true;
    const src = ordEditId ? orders.find(o => o.id === ordEditId) : ordLastOrder();
    if (!src || !Array.isArray(src.stock_snapshot)) return;
    const cols = new Set(activeColors().map(c => c.key)), ids = new Set(pieces.filter(p => p.active !== false).map(p => p.id));
    let n = 0;
    src.stock_snapshot.forEach(r => {
      if (!r || r.given === false || !ids.has(r.piece_id) || !cols.has(r.color)) return;
      if (ordStock[r.piece_id] && Object.prototype.hasOwnProperty.call(ordStock[r.piece_id], r.color)) return;
      ordSet(r.piece_id, r.color, String(Math.max(0, Math.round((Number(r.onhand) || 0) - (Number(r.incoming) || 0))))); n++;
    });
    if (n && hasLines()) ordApply();
    if (n) ordFill = 'เติมยอด ' + n + ' ช่อง จากใบ ' + src.id + ' (' + bkkDate(src.created_at) + ' · ' + String(src.status || '') + ')';
  }

  /* เปลี่ยนเป็น "กรอกเอง" ทั้งที่จอมีของจากโหมดระบบคิดค้างอยู่ (ใบที่เปิดแก้ / ร่าง / อีกเครื่องเพิ่งเปลี่ยนเกณฑ์):
     ช่องที่ไม่ได้พิมพ์เองจะว่าง แล้วเครื่องคิดถือว่าไม่มีของ → สั่งเกินเป็นเท่าตัว จึงเติมจากใบที่เปิดอยู่/ใบล่าสุดก่อน */
  function toManual() { if (!wasOn) return; wasOn = false; filled = false; fallbackFill(); }

  /* ---------- ภาพรวมต่อช่อง/ต่อขนาด ---------- */
  function nowOf(c) {
    const k = c.pid + '|' + c.ck, t = ordTyped[k] ? ordQty(ordCell(c.pid, c.ck)) : null, skip = ordIsSkip(c.pid, c.ck);
    const own = !!(t && t.has && t.ok), stock = own ? t.val : c.stock, have = stock + c.inc, days = !own ? c.days : c.rate > 0 ? have / c.rate : Infinity;
    return { typed: !!t, stock, have, skip, st: P.stateOf(c, have, pol(), days), days, need: skip ? 0 : Math.max(0, c.min - have) };
  }
  /* กระจกที่มีใน ERP แต่ไม่นับ เพราะอยู่คนละรหัสกับที่ออเดอร์ใช้ (ฝ่ายผลิตเบิกแทนกันไม่ได้) */
  const lostOf = c => Math.max(0, c.erp - c.stock);
  function rowsOf(fac) {
    const v = plan(), cols = activeColors();
    return pieces.filter(p => p.active !== false && (!fac || String(p.factory || '') === fac)).map(p => {
      const cs = cols.map(c => v.cells[p.id + '|' + c.key]).filter(Boolean).map(c => ({ c, n: nowOf(c) }));
      return { p, cs, used: sum(cs, x => x.c.used), rate: sum(cs, x => x.c.rate), have: sum(cs, x => x.n.have), keep: sum(cs, x => x.c.min),
        label: LABELS[Math.min.apply(null, cs.map(x => LABELS.indexOf(x.c.size)).concat(3))] };
    }).sort((a, b) => LABELS.indexOf(a.label) - LABELS.indexOf(b.label) || b.used - a.used || a.p.a_mm - b.p.a_mm || a.p.b_mm - b.p.b_mm);
  }
  function needOf(fac) {
    const r = { need: 0, low: 0, top: 0, offN: 0, offLow: 0 };                // off… = ที่กดปิดรอบนี้ไว้ ทั้งที่ยังต่ำกว่าที่ควรเก็บ
    rowsOf(fac).forEach(x => x.cs.forEach(y => { r.need += y.n.need; if (y.n.st !== 'low' && y.n.st !== 'top') return; if (!y.n.skip) r[y.n.st]++; else { r.offN++; if (y.n.st === 'low') r.offLow++; } }));
    return r;
  }
  const perMonth = rate => { const m = rate * 30; return !(m > 0) ? '0' : m < 1 ? 'ไม่ถึง 1' : '~' + nf(m); };
  /* ของบนชั้นหมดแล้วจริง ๆ ที่เห็นว่า "มี" คือของที่ยังมาไม่ถึง — ไม่ต้องสั่งเพิ่ม แต่ต้องตามร้าน */
  const bare = c => !!(c && c.inc > 0 && c.used > 0 && !(c.erp > 0) && !ordTyped[c.pid + '|' + c.ck]);
  function bareNote() {
    const ids = new Set(ordPieces().map(p => p.id)), l = Object.values(plan().cells).filter(c => ids.has(c.pid) && bare(c));
    if (!l.length) return '';
    const k = new Set(l.map(c => c.pid + '|' + c.ck)), w = coming().filter(o => P.WAIT_STATES.indexOf(o.status) >= 0 && o.id !== ordEditId && (o.after || []).some(r => Number(r.produced) > 0 && k.has(r.piece_id + '|' + r.color)));
    return '<p style="margin:6px 0 0;color:var(--bad)"><b>🔴 บนชั้นหมดแล้ว ' + l.length + ' รายการ</b> — สั่งไว้แล้ว รอของจาก ' + w.map(o => '<b>' + esc(o.id) + '</b> (' + (o.status === 'ส่งแล้ว' ? (o.eta_date ? 'นัด ' + esc(thDate(o.eta_date)) + (o.eta_date < today() ? ' เลยนัดแล้ว' : '') : 'ส่งร้านแล้ว') : esc(o.status)) + ')').join(' · ') + (w.some(o => o.status === 'ส่งแล้ว') ? ' ให้ตามร้าน' : ' ให้เร่งส่งใบ') + '</p>';
  }
  function dayTxt(n) {
    if (!isFinite(n.days)) return n.have > 0 ? 'ไม่มีคนใช้' : '—';
    if (!(n.have > 0)) return 'หมดแล้ว';
    return n.days >= 365 ? 'พอเกินปี' : n.days >= 90 ? 'พอ ' + Math.round(n.days / 30) + ' เดือน' : 'พอ ' + Math.max(0, Math.floor(n.days)) + ' วัน';
  }
  const producedOf = o => sum((o && o.after) || [], r => r.produced);
  const shortOf = o => sum((o && o.uncovered) || [], u => u.need);

  /* ---------- วาดหน้า ---------- */
  function css() {
    if ($('gaCss')) return;
    const s = document.createElement('style'); s.id = 'gaCss';
    s.textContent = `
.gatiles{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:0 0 14px}
button.gatile{display:block;background:#fff;color:inherit;font-weight:400;text-align:center;border:1px solid var(--line);border-top:4px solid #cbd2df;border-radius:12px;padding:9px 6px;min-height:78px;box-shadow:0 1px 4px rgba(26,32,50,.06)}
button.gatile b{display:block;font:700 26px/1.1 'Bai Jamjuree',sans-serif}
button.gatile span{display:block;font-size:14px;margin-top:2px}
button.gatile small{display:block;color:var(--sub);font-size:11.5px;line-height:1.3}
button.gatile.low{border-top-color:#dc2626}button.gatile.top{border-top-color:#d97706}button.gatile.ok{border-top-color:#16a34a}button.gatile.over{border-top-color:#94a3b8}
button.gatile.on{outline:3px solid var(--ac)}
.gabuy{border-left:5px solid var(--ac)}.gabuy.calm{border-left-color:var(--ok)}.gabuy.bad{border-left-color:var(--bad)}
.gabuy h3{font-size:18px}.gabuy .gaamt{font:700 30px/1.2 'Bai Jamjuree',sans-serif;margin:6px 0 0}
.gabuy .gaact{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}.gabuy .gaact button{min-height:50px;font-size:16.5px;padding:10px 18px}
.gaact button.main{flex:1 1 240px}
.gagrp{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:16px 0 6px;font-size:13.5px}
.garw{display:grid;gap:5px;margin-bottom:5px;align-items:stretch}
.gahd{font-size:12.5px;color:var(--sub);font-weight:600;text-align:center}
.gasz{padding:6px 2px;line-height:1.35}.gasz b{font-size:15px;white-space:nowrap}.gasz span{display:block;font-size:12px;color:var(--sub)}
button.gac{display:block;width:100%;background:#f7f8fb;color:var(--ink,#1a2032);font-weight:400;text-align:left;border:1px solid transparent;border-left:4px solid #d5dae5;border-radius:10px;padding:6px 8px;font-size:12.5px;line-height:1.35;min-height:52px;box-shadow:none}
button.gac b{font:700 18px/1.15 'Bai Jamjuree',sans-serif}button.gac i{font-style:normal;display:block}button.gac em{font-style:normal;display:block;color:var(--ac);font-weight:700}
button.gac.low{background:#fef2f2;border-left-color:#dc2626}button.gac.low i{color:#b91c1c;font-weight:600}
button.gac.top{background:#fffbeb;border-left-color:#d97706}button.gac.ok{background:#f0fdf4;border-left-color:#16a34a}button.gac.over{background:#eef2f7;border-left-color:#94a3b8}
button.gac.none{background:#fafbfc;color:#7c8598}button.gac.skip{opacity:.55}button.gac.dim{opacity:.28}
.gachips{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:10px 0 4px}
.gachips button{background:#eef1f7;color:inherit;font-weight:500;font-size:13.5px;padding:6px 12px;border-radius:99px;min-height:36px}.gachips button.on{background:var(--ac);color:#fff}
details.gafold{scroll-margin-top:72px;background:#fff;border-radius:14px;box-shadow:0 1px 4px rgba(26,32,50,.07);margin-bottom:14px;padding:0 18px}
details.gafold>summary{cursor:pointer;font:600 15.5px 'Bai Jamjuree',sans-serif;padding:14px 0;list-style:none}
details.gafold>summary::-webkit-details-marker{display:none}details.gafold>summary::before{content:"▸ ";color:var(--sub)}details.gafold[open]>summary::before{content:"▾ "}
details.gafold .card{box-shadow:none;padding-left:0;padding-right:0}
.gagrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(260px,100%),1fr));gap:12px;margin-top:10px}
.gagrid>div{border:1px solid var(--line);border-radius:12px;padding:10px}.gagrid svg{width:100%;height:auto;max-height:230px;display:block}
input.gatyped{border-color:var(--ac);background:#eff6ff}
@media(max-width:760px){.gatiles{gap:6px}button.gatile{padding:8px 2px}button.gatile span{font-size:12.5px}button.gatile small{display:none}button.gatile{min-height:64px}
.gatab{padding:14px 10px}.gasz b{font-size:13.5px}button.gac{padding:5px 5px;font-size:11.5px;border-left-width:3px}button.gac b{font-size:16px}.gabuy .gaact button{width:100%;flex:none}details.gafold{padding:0 12px}}`;
    document.head.appendChild(s);
  }

  /* หัวหน้า: เลือกโรงงาน + อ่าน ERP เมื่อไหร่ + เกณฑ์ */
  function erpLine() {
    const st = loadP ? '⏳ กำลังอ่านใหม่…' : data ? 'อ่านเมื่อ ' + ordClock(data.at) + ' น.' : '';
    return '<p class="muted" style="margin:6px 0 0">📡 สต็อกกระจก + ยอดใช้ ' + pol().hist_days + ' วัน มาจาก ERP ไม่ต้องกรอก · ' + st +
      ' <button class="small ghost" data-nolock onclick="GlassAuto.reread()">🔄 อ่านใหม่</button> <button class="small ghost" data-nolock onclick="GlassAuto.criteria()">⚙️ เกณฑ์การคิด</button></p>' +
      (err && data ? '<div class="warnbar">⚠️ อ่านข้อมูลใหม่ไม่ได้ (' + esc(err) + ') — ตัวเลขบนจอเป็นของเวลา ' + ordClock(data.at) + ' น.</div>' : '');
  }
  function otherFactory() {
    if (!data || !valid() || !ordFactory) return '';
    return factoryList().filter(f => String(f.key) !== ordFactory).map(f => {
      const n = needOf(String(f.key));
      return n.low + n.top ? '<p style="margin:8px 0 0">🏭 <b>' + esc(f.name || f.key) + '</b> มีที่ต้องเติมด้วย ' + (n.low ? '🔴 ' + n.low + ' ' : '') + (n.top ? '🟡 ' + n.top : '') +
        ' รายการ <button class="small ghost" data-nolock onclick="ordSetFactory(\'' + jsq(f.key) + '\')">ไปดู</button></p>' : '';
    }).join('');
  }
  function head(saved) {
    return '<div class="card"><h3 style="font-size:17px;margin-bottom:10px">🧾 สั่งกระจก — ระบบคิดจากยอดใช้จริงให้</h3>' + (factoryList().length ? ordFactoryBar() : '') + erpLine() + otherFactory() + (saved || '') + '</div>';
  }

  function tilesHtml() {
    const n = { low: 0, top: 0, ok: 0, over: 0, none: 0 };
    rowsOf(ordFactory).forEach(r => r.cs.forEach(x => { n[x.n.st]++; }));
    return '<div class="gatiles">' + [['low', '🔴 ใกล้หมด', 'พอใช้ไม่ถึง ' + pol().alert_days + ' วัน'], ['top', '🟡 ควรเติม', 'ต่ำกว่าที่ควรเก็บ'], ['ok', '✅ พอใช้', 'ยังไม่ต้องสั่ง'], ['over', '📦 มีเกิน', 'เกินที่จะใช้ทัน']]
      .map(t => '<button class="gatile ' + t[0] + (fSt === t[0] ? ' on' : '') + '" data-nolock onclick="GlassAuto.filter(\'st\',\'' + t[0] + '\')" title="กดเพื่อดูเฉพาะกลุ่มนี้ในตาราง"><b>' + n[t[0]] + '</b><span>' + t[1] + '</span><small>' + t[2] + '</small></button>').join('') + '</div>';
  }

  /* ขนาดที่จะหมดก่อน (ไม่นับที่ปิดรอบนี้) */
  function soonest(k) {
    const a = [];
    rowsOf(ordFactory).forEach(r => r.cs.forEach(x => { if (x.c.rate > 0 && !x.c.off && !x.n.skip) a.push({ t: nameOf(r.p) + ' ' + colorName(x.c.ck), d: x.n.days, n: x.n }); }));
    return a.sort((x, y) => x.d - y.d).slice(0, k);
  }
  function optLine(o) {
    const un = (o.uncovered || []).length, s = shortOf(o);
    return '<p class="gaamt">' + baht(o.total_satang) + ' ฿</p><p style="margin:2px 0 0;font-size:15px">' + nf(o.sheets_total) + ' แผ่น · ได้กระจก ' + nf(producedOf(o)) + ' ชิ้น' +
      (un ? ' · <b style="color:var(--bad)">ยังขาดอีก ' + nf(s) + ' ชิ้น (' + un + ' รายการ)</b>' : ' · <b style="color:var(--ok)">ได้ครบทุกขนาดที่ต้องเติม</b>') + '</p>' + ordPatSumHtml(o.lines, prefTxt(o));
  }
  /* ทางที่แนะนำไม่ใช่ทางถูกสุด = ต้องบอกว่าแพงกว่าเท่าไหร่ แลกกับอะไร */
  function prefTxt(o) {
    const r = ordCalc && ordCalc.res, f = r && r.pref;
    return f && f.more > 0 && (r.options || [])[0] === o ? 'เลี่ยงแบบที่ร้านไม่เคยตัด ' + f.less + ' แบบ จึงแพงกว่าทางถูกสุด ' + baht(f.more) + ' ฿ (ดูทางถูกสุดได้ที่ 🧮 ทางเลือกอื่น)' : '';
  }
  function shortList(o) {
    const un = (o.uncovered || []).slice().sort((a, b) => b.need - a.need);
    return un.length ? '<p class="muted" style="margin:6px 0 0">ที่ยังขาด: ' + un.slice(0, 6).map(u => '<b>' + esc(ordPieceName(u.piece_id)) + ' ' + esc(colorName(u.color)) + '</b> ' + u.need).join(' · ') + (un.length > 6 ? ' · และอีก ' + (un.length - 6) + ' รายการ' : '') +
      '<br>เพราะ' + shortWhy(un) + '</p>' : '';
  }
  /* สาเหตุที่ยังขาด — อ่านจากเหตุผลที่เครื่องจัดผังให้มาต่อขนาด (ไม่เหมาว่าเป็นเรื่องล้นทุกครั้ง) */
  const WHY = [[/ไม่มีแพทเทิร์น/, 'ยังไม่มีแบบตัดที่ให้ขนาดนั้น'], [/ยังไม่มีราคา/, 'ยังไม่ได้ใส่ราคาแผ่นของสีนั้น'], [/ติดมาด้วย/, 'แบบตัดที่มี ให้ขนาดที่ปิดไว้หรือตั้งว่าไม่ใช้ติดมาด้วย'],
    [/เกินเพดาน/, 'แบบตัดที่มีอยู่ ถ้าตัดเพิ่มให้ขนาดนี้ ขนาดอื่นที่ติดมาด้วยจะล้น'], [/แผ่นต่อแพทเทิร์นไม่เกิน/, 'ชนจำนวนแผ่นสูงสุดต่อหนึ่งแบบ']];
  function shortWhy(un) {
    const a = WHY.filter(w => un.some(u => w[0].test(String(u.why || '')))).map(w => w[1]);
    return a.length ? a.join(' · หรือ') : 'แบบตัดที่มีอยู่ยังให้ได้ไม่ครบ';
  }
  /* มีช่องที่คนพิมพ์ยอดเอง/ปิดรอบนี้ไว้ → บอกบนการ์ดใบสั่งด้วย กันลืมแล้วสั่งผิด */
  function missNote() {
    const l = missHere(); if (!l.length) return '';
    return '<p style="margin:6px 0 0;color:#8a5a00">⚠️ ' + l.map(x => 'ใบ <b>' + esc(x.id) + '</b> รับไม่ครบ ขาด <b>' + nf(x.n) + ' ชิ้น</b>').join(' · ') + ' — ถามร้านก่อนสั่ง จะได้ไม่ซื้อซ้ำ</p>';
  }
  function ownNote(btn) {
    const t = typedHere(), s = sum(rowsOf(ordFactory), r => r.cs.filter(x => x.n.skip).length);
    return t || s ? '<p style="margin:6px 0 0;color:#8a5a00">✏️ ' + [t ? 'ใช้ยอดที่พิมพ์เอง <b>' + t + ' ช่อง</b> แทนยอด ERP' : '', s ? 'ปิดรอบนี้ <b>' + s + ' ช่อง</b>' : ''].filter(Boolean).join(' · ') + (btn ? ' <button class="small ghost" data-nolock onclick="GlassAuto.look()">👁 ดู/แก้</button>' : '') + '</p>' : '';
  }
  function look(k) {
    open[k === 'lost' ? 'lost' : 'edit'] = true; render();
    const e = $('ordStockBox'), d = k === 'lost' ? $('gaLostBox') : e && e.parentElement;
    if (d && d.scrollIntoView) d.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  /* สีที่ต้องสั่งแต่ยังไม่มีราคาแผ่นเลยสักขนาด = วางแบบตัดใหม่ก็สั่งไม่ได้ */
  function noPrice(needs) {
    const ok = new Set(sheets.filter(s => s.active !== false && Number(s.price_satang) > 0).map(s => s.color));
    return Array.from(new Set(needs.map(n => n.color))).filter(c => !ok.has(c));
  }
  function buyHtml() {
    if (ordBlockN) return '';
    const edit = !!ordEditId;
    if (edit && ordLocked()) return '';
    const card = (cls, h) => '<div class="card gabuy ' + cls + '">' + h + '</div>';
    const again = '<button class="main" data-nolock onclick="GlassAuto.recalc()">🧮 คิดใหม่</button>';
    if (factoryList().length && !ordFactory) return card('', '<h3>🏭 เลือกโรงงานก่อน</h3><p class="muted" style="margin:4px 0 0">ของสองโรงส่งคนละที่ จึงสั่งแยกใบกัน</p>');
    const bad = ordBadCells();
    if (bad.length) return card('bad', '<h3>⛔ ยอดที่พิมพ์เองผิด ' + bad.length + ' ช่อง</h3><p style="margin:4px 0 0">' + esc(ordPieceName(bad[0].pid) + ' ' + colorName(bad[0].ck) + ': ' + bad[0].why) + ' — แก้ก่อน ระบบจึงจะคิดใบสั่งได้</p>');
    if (ordCalcing) return card('', '<h3>⏳ กำลังคิดใบสั่ง…</h3><div class="pbar"><div style="width:100%"></div></div>');
    if (!edit && hasLines()) return card('', '<h3>✏️ กำลังปรับใบเอง</h3><p class="muted" style="margin:4px 0 0">รายการอยู่ที่กล่อง ③ ด้านล่าง — ปรับเสร็จกด 💾 บันทึกร่าง แล้ว 📤 ส่งขออนุมัติ</p>' +
      '<div class="gaact"><button class="ghost" data-nolock onclick="GlassAuto.drop()">↩️ ทิ้งที่ปรับ ใช้ใบที่ระบบคิด</button></div>');
    const s = ordSig(), fresh = ordCalc && ordCalc.sig === s;
    if (calcErr && failSig === s) return card('bad', '<h3>⛔ คิดใบสั่งไม่สำเร็จ</h3><p style="margin:4px 0 0">' + esc(calcErr) + '</p><div class="gaact">' + again + '</div>');
    if (!fresh) return edit && !ordCalc
      ? card('', '<h3>🧮 ให้ระบบคิดใบนี้ใหม่จากสต็อกตอนนี้ไหม</h3><p class="muted" style="margin:4px 0 0">ของเดิมในใบยังอยู่จนกว่าจะกดใช้ทางใหม่</p><div class="gaact">' + again + '</div>')
      : card('', '<h3>🧮 ยอดเปลี่ยนแล้ว</h3><p class="muted" style="margin:4px 0 0">กดคิดใหม่เพื่อให้ใบสั่งตรงกับยอดล่าสุด</p><div class="gaact">' + again + '</div>');
    const R = ordCalc.res, o = (R.options || [])[0], needs = R.needs || [];
    if (R.blocked) return card('bad', '<h3>⛔ ยังคิดใบสั่งไม่ได้</h3><ul style="margin:4px 0 0;padding-left:18px">' + (R.messages || []).map(m => '<li>' + esc(m) + '</li>').join('') + '</ul>');
    const N0 = needOf(ordFactory), offTxt = N0.offN ? 'ที่กดปิดรอบนี้ไว้ ยังต่ำกว่าที่ควรเก็บ <b>' + N0.offN + ' รายการ</b>' + (N0.offLow ? ' · 🔴 ใกล้หมด ' + N0.offLow + ' รายการ' : '') : '';
    if (!needs.length) {
      const q = soonest(3);
      if (offTxt) return card('', '<h3>⏸️ รอบนี้ไม่มีอะไรต้องสั่งเพิ่ม</h3><p style="margin:4px 0 0">นอกจาก' + offTxt + '</p>' + bareNote() + missNote() + ownNote(true));
      return card('calm', '<h3>✅ ยังไม่ต้องสั่งกระจก</h3><p style="margin:4px 0 0">ของที่มี' + (plan().inc.orders.length ? ' + ที่กำลังมา' : '') + ' พอใช้ครบทุกขนาด' +
        (q.length ? ' · จะหมดก่อนเพื่อน: ' + q.map(x => '<b>' + esc(x.t) + '</b> ' + dayTxt(x.n)).join(' · ') : '') + '</p>' + bareNote() + missNote() + ownNote(true));
    }
    const low = N0.low, bareT = bareNote(), calm = !low && !N0.offLow;
    const want = '<p style="margin:4px 0 0">มี <b>' + needs.length + ' รายการ</b>ที่ต่ำกว่าที่ควรเก็บ (รวม ' + nf(sum(needs, x => x.need)) + ' ชิ้น)' + (low ? ' · 🔴 ใกล้หมด ' + low + ' รายการ' : '') + '</p>' + (offTxt ? '<p style="margin:4px 0 0;color:#8a5a00">⏸️ ' + offTxt + '</p>' : '') + bareT + missNote() + lostNote() + ownNote(true);
    const star = (main) => '<button class="' + (main ? 'main' : 'ghost') + '" data-nolock onclick="GlassAuto.more()">✨ หาแบบตัดเพิ่มให้ได้ครบ</button>';
    const np = o ? [] : noPrice(needs), npTxt = np.length ? '<p style="margin:6px 0 0">⛔ กระจก' + np.map(c => '<b>' + esc(colorName(c)) + '</b>').join(' · ') + ' ยังไม่ได้ใส่ราคาแผ่น — ใส่ที่หน้า 🪟 แผ่นและราคา ก่อน ระบบจึงจะสั่งสีนี้ได้</p>' : '';
    if (!o && np.length && needs.every(n => np.indexOf(n.color) >= 0)) return card('bad', '<h3>⚠️ ยังสั่งไม่ได้ เพราะยังไม่มีราคาแผ่น</h3>' + want + npTxt + '<div class="gaact"><button class="main" data-nolock onclick="nav(\'sheets\')">🪟 ไปใส่ราคาแผ่น</button></div>');
    if (!o) return card('bad', '<h3>⚠️ แบบตัดที่มีอยู่สั่งขนาดที่ขาดไม่ได้</h3>' + want + '<p class="muted" style="margin:4px 0 0">ให้ระบบลองวางแบบตัดใหม่ให้ก่อน แล้วค่อยสั่ง</p>' + npTxt + '<div class="gaact">' + star(true) + '</div>');
    const short = (o.uncovered || []).length > 0;
    const body = want + optLine(o) + shortList(o) + '<details class="why" style="margin-top:10px"><summary>ดูรายการแผ่น ' + (o.lines || []).length + ' บรรทัด</summary>' + ordLinesTableHtml(o.lines, null, true) + '</details>';
    if (edit) return card('', '<h3>🧮 ใบที่ระบบคิดจากสต็อกตอนนี้</h3>' + body + '<div class="gaact">' + (short ? star(true) : '') + '<button class="' + (short ? 'ghost' : 'main') + '" data-nolock onclick="ordUse(0)">✅ ใช้ทางนี้แทนรายการเดิม</button></div>');
    return card(calm ? 'calm' : '', '<h3>🛒 ใบสั่งที่ระบบแนะนำ</h3>' + (calm ? '<p style="margin:4px 0 0;color:var(--ok)"><b>ยังไม่รีบสั่งเพิ่ม</b> — ' + (bareT ? 'ที่สั่งไว้แล้วพอใช้ถ้าของมาตามนัด' : 'ไม่มีขนาดไหนใกล้หมด') + ' รอรวมสั่งรอบเดียวก็ได้</p>' : '') + body +
      '<div class="gaact">' + (short ? star(true) : '') +
      '<button class="' + (short || calm ? 'ghost' : 'main okbtn') + '" data-nolock onclick="GlassAuto.buy()">🛒 ' + (short ? 'สั่งเท่าที่ได้ก่อน' : 'สั่งเลย') + '</button>' +
      '<button class="ghost" data-nolock onclick="ordUse(0)">✏️ ปรับก่อนสั่ง</button></div>');
  }

  /* 🚚 ใบที่สั่งไปแล้วยังไม่รับ + ใบร่างที่ค้าง */
  function waitHtml() {
    const inc = P.incomingOf(coming(), { factory: ordFactory, except: ordEditId }).orders, got = orders.filter(o => isIn(o) && (!ordFactory || !o.factory || String(o.factory) === ordFactory));
    const draft = orders.filter(o => ordEditable(o.status) && o.id !== ordEditId && (!ordFactory || !o.factory || String(o.factory) === ordFactory));
    const miss = missHere();
    if (!inc.length && !draft.length && !got.length && !miss.length) return '';
    const btn = id => ' <button class="small ghost" data-nolock onclick="ordOpen(\'' + jsq(id) + '\')">👁 เปิดดู</button>';
    return '<div class="card">' +
      miss.map(x => '<div class="warnbar">⚠️ ใบ <b>' + esc(x.id) + '</b> รับเข้าสต็อกไม่ครบ <b>ขาด ' + nf(x.n) + ' ชิ้น</b>' + (x.at ? ' (รับ ' + esc(bkkDate(x.at)) + ')' : '') + ' — ถามร้านก่อนว่าจะส่งตามมาไหม จะได้ไม่สั่งซ้ำ · ของที่ตามมาทีหลัง ให้เพิ่มยอดที่หน้าจัดการสต็อก' + btn(x.id) + ' <button class="small ghost" data-nolock onclick="GlassAuto.missOk(\'' + jsq(x.id) + '\')">✓ ถามแล้ว ไม่ต้องเตือน</button></div>').join('') +
      got.map(o => '<div class="warnbar">⚠️ กระจกของใบ <b>' + esc(o.id) + '</b> เข้าสต็อก ERP แล้ว แต่ใบยังไม่ปิด — ระบบนับเป็นของในสต็อก ไม่นับเป็นของที่กำลังมาซ้ำ · เปิดใบแล้วกด 📦 รับของ อีกครั้งเพื่อปิดใบ (สต็อกไม่เพิ่มซ้ำ)' + btn(o.id) + '</div>').join('') +
      (inc.length ? '<h3 style="font-size:16px">🚚 ใบที่ยังไม่จบ รอของเข้า</h3><p class="muted" style="margin:2px 0 0">นับรวมเป็นของที่มีแล้ว ระบบจะไม่สั่งซ้ำ</p>' + inc.map(x => {
        const o = orders.find(y => y.id === x.id) || {}, age = x.at ? Math.floor((Date.now() - new Date(x.at).getTime()) / 864e5) : 0, old = age >= OLD_WAIT;
        return '<p style="margin:8px 0 0"><b>' + esc(x.id) + '</b> ' + ordChip(x.status) + ' ' + nf(x.pieces) + ' ชิ้น' + (o.eta_date ? ' · นัดของเข้า ' + esc(thDate(o.eta_date)) : '') + btn(x.id) +
          (old ? '<br><span style="color:var(--bad)">⚠️ ผ่านมา ' + age + ' วันแล้ว — ' + (x.status === 'รออนุมัติ' ? 'ยังไม่มีคนอนุมัติ ให้เจ้าของอนุมัติ หรือยกเลิกใบถ้าไม่สั่งแล้ว' : x.status === 'อนุมัติแล้ว' ? 'ยังไม่ได้กดว่าส่งให้ร้าน ส่งแล้วให้กด 📤 ส่งแล้ว ถ้าไม่สั่งแล้วให้ยกเลิกใบ' : 'ถ้าของเข้าแล้วต้องกด 📦 รับของ') + ' ไม่งั้นระบบจะนึกว่ายังมีของกำลังมา จึงไม่สั่งเพิ่มให้</span>' : '') + '</p>';
      }).join('') : '') +
      (draft.length ? '<p style="margin:' + (inc.length ? '12px' : '0') + ' 0 0">📝 มีใบที่ยังไม่ได้ส่ง ' + draft.length + ' ใบ <span class="muted">(ยังไม่นับเป็นของที่กำลังมา)</span>: ' +
        draft.slice(0, 4).map(o => '<b>' + esc(o.id) + '</b> ' + ordChip(o.status) + btn(o.id)).join(' ') + (draft.length > 4 ? ' และอีก ' + (draft.length - 4) + ' ใบ' : '') + '</p>' : '') + '</div>';
  }

  /* 📊 ขนาดไหนควรเก็บเท่าไหร่ */
  function mixed(pid, ck) {                        // ขนาดนี้มากับแผ่นที่ตัดขนาดอื่นด้วยไหม (ไม่ใช่ = ที่เกินมาเพราะปัดเป็นแผ่นเต็ม)
    const ls = hasLines() ? (ordApplied && ordApplied.lines) : ordCalc && ((ordCalc.res.options || [])[0] || {}).lines;
    return (ls || []).some(l => l.color === ck && (l.yield || []).some(y => y.piece_id === pid) && (l.yield || []).some(y => y.piece_id !== pid));
  }
  function makeMap() {                              // ใบที่กำลังเสนอ/กำลังปรับ ทำให้ช่องไหนได้เพิ่มกี่ชิ้น
    const a = hasLines() ? (ordApplied && ordApplied.after) : ordCalc && !ordCalcing && ordCalc.sig === ordSig() ? ((ordCalc.res.options || [])[0] || {}).after : null, m = new Map();
    (a || []).forEach(r => { if (Number(r.produced) > 0) m.set(r.piece_id + '|' + r.color, Number(r.produced)); });
    return m;
  }
  function barHtml(all) {
    const n = {}; LABELS.forEach(l => { n[l] = all.filter(r => r.label === l).length; });
    return '<div class="gachips"><button data-nolock class="' + (fLb || fSt ? '' : 'on') + '" onclick="GlassAuto.filter(\'all\')">ทั้งหมด ' + all.length + '</button>' +
      LABELS.map(l => '<button data-nolock class="' + (fLb === l ? 'on' : '') + '" onclick="GlassAuto.filter(\'lb\',\'' + l + '\')">' + LABEL_TXT[l] + ' ' + n[l] + '</button>').join('') +
      '<input id="gaQ" style="flex:1;min-width:140px;width:auto" value="' + esc(fQ) + '" oninput="GlassAuto.find(this)" placeholder="🔎 ค้นขนาด เช่น 42.9"></div>' +
      (fSt ? '<p class="muted" style="margin:4px 0 0">แสดงเฉพาะขนาดที่มีสี ' + ST_TXT[fSt] + ' <button class="small ghost" data-nolock onclick="GlassAuto.filter(\'st\',\'' + fSt + '\')">✕ ดูทั้งหมด</button></p>' : '');
  }
  function listHtml(all) {
    const cols = activeColors(), q = String(fQ || '').trim().toLowerCase().replace(/×/g, 'x').replace(/\s+/g, ''), mk = makeMap(), tot = sum(all, r => r.used) || 1;
    const list = all.filter(r => (!fLb || r.label === fLb) && (!fSt || r.cs.some(x => x.n.st === fSt)) && (!q || pieceMatch(r.p, q)));
    if (!list.length) return '<p class="muted" style="margin:10px 0 0">ไม่มีขนาดที่ตรงกับที่เลือก</p>';
    const grid = 'style="grid-template-columns:minmax(80px,1.15fr) repeat(' + cols.length + ',minmax(0,1fr))"';
    return LABELS.map(l => {
      const g = list.filter(r => r.label === l);
      if (!g.length) return '';
      const a = all.filter(r => r.label === l), pct = Math.round(sum(a, r => r.used) / tot * 100);
      return '<div class="gagrp"><span class="chip ' + LABEL_CHIP[l] + '" style="font-size:14px">' + LABEL_TXT[l] + '</span> <span><b>' + a.length + ' ขนาด</b> · ' +
        (l === 'ไม่ต้อง' ? 'ไม่มีใครใช้ใน ' + pol().hist_days + ' วัน — ระบบไม่สั่งเพิ่มให้ (ตอนนี้มี ' + nf(sum(a, r => r.have)) + ' ชิ้น · ติดแผ่นมาได้บ้าง แต่ไม่ให้เกินสีละ ' + idleCap() + ')'
          : 'ใช้ ' + pct + '% ของทั้งหมด · ตอนนี้มี ' + nf(sum(a, r => r.have)) + ' ควรเก็บ ' + nf(sum(a, r => r.keep)) + ' ชิ้น') + '</span></div>' +
        '<div class="garw gahd" ' + grid + '><span style="text-align:left">ขนาด (ซม.)</span>' + cols.map(c => '<span>' + esc(c.name || c.key) + '</span>').join('') + '</div>' +
        g.map(r => '<div class="garw" ' + grid + '><div class="gasz"><b>' + esc(nameOf(r.p)) + '</b><span>ใช้ ' + perMonth(r.rate) + '/เดือน</span></div>' + cols.map(c => {
          const x = r.cs.find(y => y.c.ck === c.key); if (!x) return '<span></span>';
          const p = mk.get(r.p.id + '|' + c.key) || 0;
          return '<button class="gac ' + x.n.st + (x.n.skip ? ' skip' : '') + (fSt && x.n.st !== fSt ? ' dim' : '') + '" data-nolock onclick="GlassAuto.cell(\'' + jsq(r.p.id) + '\',\'' + jsq(c.key) + '\')" title="' + esc(nameOf(r.p) + ' ' + colorName(c.key) + ' — มี ' + x.n.have + ' ควรเก็บ ' + x.c.min + (!x.n.typed && lostOf(x.c) ? ' · อีก ' + lostOf(x.c) + ' ชิ้นอยู่คนละรหัส เบิกไม่ได้' : '')) + '">' +
            '<b>' + nf(x.n.have) + '</b> / ' + nf(x.c.min) + (x.n.typed ? ' ✏️' : lostOf(x.c) ? ' ⚠️' : '') + (x.c.inc ? ' 🚚' : '') + '<i>' + (x.n.skip ? '⏸️ รอบนี้ไม่สั่ง' : x.c.noCode ? 'ไม่มีรหัสใน ERP' : x.c.off ? 'ตั้งว่าไม่ใช้' : bare(x.c) ? '<span style="color:#b91c1c;font-weight:700">บนชั้นหมด</span> รอ 🚚' : dayTxt(x.n)) + '</i>' + (p ? '<em>+' + nf(p) + ' ใบนี้</em>' : '') + '</button>';
        }).join('') + '</div>').join('');
    }).join('');
  }
  /* ขนาดที่ไม่มีใครใช้ ยอมให้ติดแผ่นมาได้ถึงกี่ชิ้น */
  const idleCap = () => GlassEngine.capOfMax(P.levelOf(0, 0, pol()).max, ordOverPct((settings || {}).glass_rules || {}));
  function tableHtml() {
    const all = rowsOf(ordFactory);
    return '<div class="card gatab"><h3 style="font-size:17px">📊 ขนาดไหนควรเก็บเยอะ ขนาดไหนควรเก็บน้อย</h3>' +
      '<p class="muted" style="margin:4px 0 0">ตัวหนา = ของที่มี (รวมที่กำลังมา 🚚) · ตัวหลัง / = จำนวนที่ควรเก็บ คิดจากยอดใช้จริงให้พอใช้ ' + pol().days + ' วัน + เผื่อลูกค้าสั่งเป็นก้อน · แตะช่องเพื่อดูที่มา</p>' +
      '<div id="gaBar">' + barHtml(all) + '</div><div id="gaRows">' + listHtml(all) + '</div></div>';
  }

  /* ⚠️ กระจกที่อยู่คนละรหัสกับที่ออเดอร์ใช้: มีของจริงบนชั้น แต่ตอนเริ่มผลิตระบบเบิกไม่ได้ → ไม่นับ และบอกให้ย้ายยอด จะได้ไม่ต้องซื้อเพิ่ม */
  function lostHere() {
    const a = [];
    rowsOf(ordFactory).forEach(r => r.cs.forEach(x => { if (!x.n.typed && lostOf(x.c)) a.push({ p: r.p, c: x.c, n: x.n, q: lostOf(x.c) }); }));
    return a.sort((x, y) => y.n.need - x.n.need || y.q - x.q);
  }
  function lostNote() {                             // บนการ์ดใบสั่ง: ที่ต้องซื้อเพราะของไปอยู่คนละรหัส
    const a = lostHere().filter(x => x.n.need > 0);
    return a.length ? '<p style="margin:6px 0 0;color:#8a5a00">⚠️ ในนี้มี <b>' + a.length + ' รายการ</b>ที่มีกระจกอยู่แล้ว ' + nf(sum(a, x => x.q)) + ' ชิ้น แต่อยู่คนละรหัสกับที่ออเดอร์ใช้ ฝ่ายผลิตเบิกแทนกันไม่ได้ — ย้ายยอดให้ถูกรหัสก่อน จะได้ไม่ซื้อซ้ำ <button class="small ghost" data-nolock onclick="GlassAuto.look(\'lost\')">👁 ดูรายการ</button></p>' : '';
  }
  function lostHtml() {
    const a = lostHere();
    if (!a.length) return '';
    const codes = (c, t) => c.codes.filter(t).map(x => esc(x.code) + ' <span class="muted">(มี ' + nf(x.qty) + ')</span>').join('<br>');
    return '<details class="gafold" id="gaLostBox" ontoggle="GlassAuto.fold(\'lost\',this)"' + (open.lost ? ' open' : '') + '><summary>⚠️ กระจก ' + nf(sum(a, x => x.q)) + ' ชิ้นอยู่คนละรหัสกับที่ออเดอร์ใช้ (' + a.length + ' รายการ)</summary>' +
      '<p class="muted" style="margin:0 0 8px">ขนาดเดียวกันมีหลายรหัสใน ERP แต่ตอนเริ่มผลิต ระบบเบิกได้เฉพาะรหัสที่อยู่ในสูตรของสินค้าตัวนั้น เบิกข้ามรหัสไม่ได้ กระจกพวกนี้จึงไม่ถูกนับเป็นของที่มี · ถ้าดูแล้วเป็นกระจกขนาดเดียวกันจริง ให้คนที่แก้สต็อกได้ ย้ายยอดไปรหัสที่ออเดอร์ใช้</p>' +
      '<div class="tblwrap tall"><table><thead><tr><th>ขนาด (ซม.)</th><th class="r">ไม่ได้นับ</th><th>รหัสที่ออเดอร์ใช้</th><th>รหัสที่ไม่มีออเดอร์ใช้ใน ' + pol().hist_days + ' วัน</th><th></th></tr></thead><tbody>' +
      a.map(x => '<tr><td class="nowrap"><b>' + esc(nameOf(x.p)) + '</b> ' + esc(colorName(x.c.ck)) + (x.n.need ? '<br><span class="muted">ต้องเติม ' + nf(x.n.need) + '</span>' : '') + '</td><td class="r"><b>' + nf(x.q) + '</b></td><td style="font-size:12.5px">' + codes(x.c, y => y.used > 0) + '</td><td style="font-size:12.5px">' + (codes(x.c, y => !y.used && y.qty > 0) || '— <span class="muted">(ใช้ทั้งคู่ แต่รหัสหนึ่งใกล้ไม่พอ)</span>') + '</td>' +
        '<td class="r nowrap"><button class="small ghost" style="white-space:nowrap" data-nolock onclick="GlassAuto.cell(\'' + jsq(x.p.id) + '\',\'' + jsq(x.c.ck) + '\')">👁 ดู</button></td></tr>').join('') + '</tbody></table></div><p></p></details>';
  }

  /* ➕ ขนาดที่ใช้จริงแต่ไม่ได้อยู่ในรายการสั่งร้าน */
  const outsideHere = () => { const g = P.groupOfFactory(ordFactory); return plan().outside.filter(o => !g || o.group === g); };
  function outHtml() {
    const list = outsideHere();
    if (!list.length) return '';
    const big = list.filter(o => o.rate * 30 >= 10), show = open.all || !big.length ? list : big;
    return '<details class="gafold" ontoggle="GlassAuto.fold(\'out\',this)"' + (open.out ? ' open' : '') + '><summary>➕ ขนาดที่ใช้จริง แต่ยังไม่ได้ให้ระบบสั่งร้าน (' + list.length + ' ขนาด)</summary><div id="gaOut">' + (open.out
      ? '<p class="muted" style="margin:0 0 8px">ส่วนใหญ่เป็นขนาดที่ตัดเองจากแผ่นใหญ่หรือกระจกเกิน จึงไม่ได้สั่งร้าน · ถ้าอยากให้สั่งจากร้านด้วย กด ➕ ทีละขนาด</p>' +
        '<div class="tblwrap tall"><table><thead><tr><th>ขนาด (ซม.)</th><th class="r">ใช้/เดือน</th><th class="r">มี</th><th></th></tr></thead><tbody>' +
        show.map(o => '<tr><td class="nowrap"><b>' + esc(pieceName(o.a_mm, o.b_mm)) + '</b></td><td class="r">' + perMonth(o.rate) + '</td><td class="r">' + nf(o.stock) + '</td>' +
          '<td class="r"><button class="small ghost" data-nolock onclick="GlassAuto.addSize(\'' + jsq(o.key) + '\')">➕ ให้สั่งด้วย</button></td></tr>').join('') + '</tbody></table></div>' +
        (show.length < list.length ? '<p style="margin:8px 0 12px"><button class="small ghost" data-nolock onclick="GlassAuto.showAll()">ดูอีก ' + (list.length - show.length) + ' ขนาดที่ใช้ไม่ถึง 10 ชิ้น/เดือน</button></p>' : '<p></p>')
      : '') + '</div></details>';
  }

  function draw(S) {
    const edit = !!ordEditId, pick = '<div id="ordPickBox">' + ordPickHtml() + '</div>', buyBox = '<div id="gaBuy">' + buyHtml() + '</div>', n = typedHere();
    $('content').innerHTML = ordHeadHtml(S) + (edit ? '<div class="card">' + (factoryList().length ? ordFactoryBar() : '') + '<p style="margin:0">ยอดคงเหลือของใบนี้ใช้ตัวเลขใน ERP <b>ตอนนี้</b> (ไม่ใช่ตอนที่บันทึกใบ) ยกเว้นช่องที่พิมพ์เอง</p>' + erpLine() + '</div>' : '') +
      (S.blockLeft.length ? ordGateHtml(S) : '') +
      '<div id="gaTiles">' + tilesHtml() + '</div>' + (edit ? pick + buyBox : buyBox + pick) +
      '<div id="gaWait">' + waitHtml() + '</div><div id="gaTable">' + tableHtml() + '</div>' +
      '<details class="gafold" ontoggle="GlassAuto.fold(\'edit\',this)"' + (open.edit ? ' open' : '') + '><summary>✏️ นับจริงไม่ตรงกับ ERP? แก้ยอดเฉพาะใบนี้ / ปิดบางขนาดรอบนี้' + (n ? ' <span class="chip c-blue">แก้เอง ' + n + ' ช่อง</span>' : '') + '</summary><div id="ordStockBox">' + ordStockCardHtml(S) + '</div></details>' +
      '<details class="gafold" ontoggle="GlassAuto.fold(\'more\',this)"' + (open.more ? ' open' : '') + '><summary>🧮 ทางเลือกอื่น และเหตุผลที่ระบบเลือก</summary><div id="ordCalcBox">' + moreHtml() + '</div></details>' +
      '<div id="gaLost">' + lostHtml() + '</div>' + outHtml() + ordSupplierHtml() + (S.left ? setupCard() : '');
    barNow();
  }
  /* วาดใหม่เฉพาะส่วนที่ขึ้นกับผลคิด — ไม่แตะตารางกรอกยอด/กล่อง ③ (โฟกัสไม่หลุด) */
  function parts() {
    if (view !== 'order' || !on()) return;
    if (!$('gaBuy')) return render();
    const put = (id, h) => { const e = $(id); if (e) e.innerHTML = h; }, all = rowsOf(ordFactory), hold = typing() || ordCalcing;
    ['gaBuy', 'gaRows'].forEach(id => { const e = $(id); if (e) e.style.minHeight = hold ? e.offsetHeight + 'px' : ''; });   // กำลังพิมพ์/กำลังคิด = ห้ามหด ช่องที่พิมพ์อยู่จะเลื่อนหนี
    put('gaTiles', tilesHtml()); put('gaBuy', buyHtml()); put('gaRows', listHtml(all));
    put('gaLost', lostHtml());
    if (open.more) put('ordCalcBox', moreHtml());
  }
  const moreHtml = () => !open.more ? '' : ordCalc || ordCalcing ? ordCalcHtml() : '<p class="muted" style="margin:0 0 14px">ยังไม่ได้คิด — กด 🧮 คิดใหม่ ที่การ์ดด้านบนก่อน</p>';

  /* โรงงานยังไม่ได้เลือก = เลือกโรงที่ต้องเติมมากสุดให้ */
  function pickFactory() {
    const fs = factoryList();
    if (!fs.length || ordFactory || ordEditId || hasLines()) return;
    let best = fs[0], n = -1;
    fs.forEach(f => { const x = needOf(String(f.key)).need; if (x > n) { n = x; best = f; } });
    ordFactory = String(best.key);
    try { localStorage.setItem('glass.ordFactory', ordFactory); } catch (e) {}
  }
  /* เรียกจาก renderOrder: true = วาดหน้าแบบระบบคิดแล้ว · false = อ่าน ERP ไม่ได้ ให้หน้าเดิมวาด */
  function page(S) {
    css();
    if (!valid()) {
      if (err && !loadP) return false;
      load(); reading = true;                                                  // จออ่านข้อมูลไม่มีอะไรให้พิมพ์ = วาดทับได้เสมอ
      $('content').innerHTML = (ordEditId ? ordHeadHtml(S) : head('')) + '<div class="card"><h3 style="font-size:17px">⏳ กำลังอ่านสต็อกและยอดใช้จาก ERP…</h3>' +
        '<p class="muted" style="margin:4px 0 0">แล้วระบบจะคิดให้ว่าขนาดไหนควรเก็บเท่าไหร่ และรอบนี้ควรสั่งอะไร</p><div class="pbar"><div style="width:100%"></div></div></div>';
      return true;
    }
    reading = false;
    if (!loadP && !err && Date.now() > data.exp) load();
    if (!wasOn) { wasOn = true; settle(); if (hasLines()) ordApply(); }      // เพิ่งเข้าโหมดระบบคิด: ยอดเก่าที่ค้างจากโหมดกรอกเอง/ใบที่เปิดอยู่ ต้องไม่ทับยอด ERP
    pickFactory();
    ordBlockN = S.blockLeft.length;
    draw(S);
    autoCalc();
    return true;
  }
  /* ขนาดที่ปิดใช้งานที่หน้า 📐 = ไม่สั่งทุกสี → แบบตัดที่ให้ขนาดนั้นไม่เอามาใช้ (ไม่งั้นขนาดที่ปิดจะติดมากับแผ่นแบบไม่มีเพดาน) */
  function calcIn() {
    const inp = ordInput(), shut = new Set(inp.pieces.filter(p => p.active === false).map(p => p.id));
    return shut.size ? Object.assign({}, inp, { patterns: inp.patterns.filter(p => !GlassEngine.patternYield(p.layout).some(y => shut.has(y.piece_id))) }) : inp;
  }
  function autoCalc() {
    if (ordCalcing || buying || ordEditId || hasLines() || ordBlockN || (factoryList().length && !ordFactory) || ordBadCells().length) return;
    const s = ordSig();
    if ((ordCalc && ordCalc.sig === s) || failSig === s) return;
    recalc();
  }
  const bestOf = inp => P.prefer(GlassEngine, inp, patUses() || {});      // ทางถูกสุด แต่ราคาใกล้กันเลือกแบบที่ร้านเคยตัดก่อน
  function setCalc(res, s, t0) { ordCalc = { res, sig: s, ms: Date.now() - t0, at: Date.now() }; ordOptions = res.options || []; failSig = ''; calcErr = ''; }
  function recalc() {
    if (ordCalcing) return;
    if (!on()) return render();
    if (ordBlockN) return toast('⛔ ตั้งของยังไม่ครบ ' + ordBlockN + ' อย่าง — ดูรายการข้างบน', true);
    const bad = ordBadCells();
    if (bad.length) { toast('⛔ ยอดที่พิมพ์เองผิด ' + bad.length + ' ช่อง — แก้ช่องแดงก่อน', true); return parts(); }
    ordCalcing = true; calcErr = ''; parts();
    setTimeout(() => {                              // ให้จอขึ้น "กำลังคิด" ก่อน
      let res = null, e = '';
      const t0 = Date.now(), s = on() ? ordSig() : '';
      if (s) try { res = bestOf(calcIn()); } catch (x) { e = String((x && x.message) || x); }
      ordCalcing = false;
      if (!s) return paint();
      if (e || !res) { calcErr = e || 'ไม่ได้ผลลัพธ์'; failSig = s; } else setCalc(res, s, t0);
      parts();
    }, 30);
  }

  /* ---------- ตาราง "แก้ยอดเอง" (ใช้ id/ตัวรับค่าชุดเดิมของหน้า) ---------- */
  function stockCard(S) {
    if (!open.edit) return '';
    const cols = S.cols; ordCols = cols.map(c => c.key);
    const q = String(ordPieceQ || '').trim().toLowerCase().replace(/×/g, 'x').replace(/\s+/g, ''), M = ordNeedMap();
    const list = rowsOf(ordFactory).map(r => r.p).filter(p => !q || pieceMatch(p, q));
    ordRows = list.map(p => p.id);
    return '<p class="muted" style="margin:0 0 8px">ช่องว่าง = ใช้ยอดจาก ERP (เลขจางในช่อง) · พิมพ์ทับ = ใช้ยอดที่นับได้ <b>เฉพาะใบนี้</b> สต็อกใน ERP ไม่เปลี่ยน — ถ้ายอดผิดจริงให้ไปนับที่หน้า 📋 ตรวจนับสต็อก' + (canOpen('stock_count.html') ? ' ' + cntLink('', 'เปิดหน้านับ') : '') + '</p>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 8px"><input id="ordPieceQ" style="width:auto;min-width:180px;flex:1" value="' + esc(ordPieceQ) + '" oninput="ordFilterPiece(this)" placeholder="🔎 กรองขนาด เช่น 42.9">' +
      (typedN() ? '<button class="ghost" data-nolock onclick="GlassAuto.clearTyped()">↩️ กลับไปใช้ยอดจาก ERP ทั้งหมด</button>' : '') + (ordSkipN() ? '<button class="ghost" data-nolock onclick="ordSkipClearAll()">↩️ เปิดกลับที่ปิดไว้ ' + ordSkipN() + ' ช่อง</button>' : '') + '</div>' +
      (list.length ? '<div class="tblwrap stick tall"><table><thead><tr><th>ขนาด (ซม.)</th>' + cols.map(c => '<th class="r">' + esc(c.name || c.key) + '</th>').join('') + '</tr></thead><tbody>' +
        list.map((p, i) => '<tr><td class="nowrap"><b>' + esc(nameOf(p)) + '</b></td>' + cols.map((c, j) => {
          const x = cellOf(p.id, c.key);
          return '<td class="r' + (j % 2 ? ' lvalt' : '') + '"><input id="os_' + i + '_' + j + '" inputmode="numeric" class="' + cellClass(p.id, c.key) + '" style="width:76px;text-align:right" value="' + esc(typedRaw(p.id, c.key)) + '" placeholder="' + (x ? x.stock : '') + '" oninput="ordStockInput(' + i + ',' + j + ',this)" title="' + esc((c.name || c.key) + ' — ยอดที่นับได้จริงตอนนี้') + '">' +
            '<div id="oh_' + i + '_' + j + '" style="font-size:12px;margin-top:3px">' + cellHint(p.id, c.key, M, i, j) + '</div></td>';
        }).join('') + '</tr>').join('') + '</tbody></table></div>' : '<p class="muted">ไม่มีขนาดที่ตรงกับ "' + esc(ordPieceQ) + '" <button class="small ghost" data-nolock onclick="ordClearPieceQ()">ล้างตัวกรอง</button></p>') +
      '<div id="ordBar" style="margin:10px 0 14px"></div>';
  }
  function cellHint(pid, ck, M, i, j) {
    const t = !!ordTyped[pid + '|' + ck], q = t ? ordQty(ordCell(pid, ck)) : null, c = cellOf(pid, ck);
    if (q && q.has && !q.ok) return '<span style="color:var(--bad)">⛔ ' + esc(q.why) + '</span>';
    if (!c) return '';
    const sk = ordIsSkip(pid, ck);
    return (sk ? '<span style="color:var(--warn);font-weight:600">⏸️ รอบนี้ไม่สั่ง</span>' : (t ? '<b style="color:var(--ac)">แก้เอง</b> · ' : '') + '<span class="muted">ควรเก็บ ' + nf(c.min) + (!t && lostOf(c) ? ' · ⚠️ อีก ' + nf(lostOf(c)) + ' อยู่คนละรหัส' : '') + '</span>') + (i == null || !c.min ? '' : ordSkipBtn(i, j, sk));
  }
  function cellClass(pid, ck) {
    if (!ordTyped[pid + '|' + ck]) return '';
    const q = ordQty(ordCell(pid, ck));
    return q.has && !q.ok ? 'short' : 'gatyped';
  }
  function barNow() {
    const e = $('ordBar'); if (!e) return;
    const bad = ordBadCells(), n = typedHere();
    e.innerHTML = bad.length ? '<span class="chip c-red">⛔ กรอกผิด ' + bad.length + ' ช่อง</span>' : '<span class="muted">' + (n ? 'แก้เอง ' + n + ' ช่อง · ที่เหลือใช้ยอดจาก ERP' : 'ตอนนี้ใช้ยอดจาก ERP ทุกช่อง') + '</span>';
  }
  /* เรียกทุกครั้งที่พิมพ์/ปิด-เปิดช่อง — การ์ดข้างบนตามให้ทันโดยไม่แตะช่องที่กำลังพิมพ์
     กดปิด/เปิดช่อง = คิดใบใหม่ให้เลย · กำลังพิมพ์ = รอให้ออกจากช่องก่อน (กันเครื่องหน่วงทุกตัวเลข) */
  function follow() {                              // คิดใหม่ถ้าไม่ได้กำลังพิมพ์ · ไม่ต้องคิด = แค่วาดการ์ดให้ตรง
    tidy();
    if (view === 'order' && !typing()) autoCalc();
    if (!ordCalcing) parts();
  }
  function syncBar() { barNow(); clearTimeout(partT); partT = setTimeout(follow, 250); }
  if (document.addEventListener) document.addEventListener('focusout', e => {
    if (view !== 'order' || !on() || !/^os_\d+_\d+$/.test(String((e.target && e.target.id) || ''))) return;
    clearTimeout(partT); partT = setTimeout(follow, 400);
  });
  function clearTyped() {
    if (!typedN()) return toast('ไม่มีช่องที่แก้เอง — ใช้ยอดจาก ERP อยู่แล้ว');
    if (!confirm('กลับไปใช้ยอดจาก ERP ทุกช่อง?\n(ยอดที่พิมพ์เอง ' + typedN() + ' ช่องจะหายไป)')) return;
    ordStock = {}; ordTyped = {}; ordFill = '';
    if (ordEditId) ordDirtyFlag = true;
    tidy(); if (hasLines()) ordApply();
    render();
  }

  /* ---------- กล่องรายละเอียดของหนึ่งช่อง ---------- */
  function cell(pid, ck) {
    const c = on() && cellOf(pid, ck), p = pieceById(pid);
    if (!c || !p) return;
    cellOn = [pid, ck];
    const n = nowOf(c), D = pol(), base = c.rate * D.days, raw = typedRaw(pid, ck), go = canOpen('stock_count.html');
    const got = makeMap().get(pid + '|' + ck) || 0, aft = n.have + got;     // ใบที่แนะนำ/กำลังจัดอยู่ จะได้ขนาดนี้กี่ชิ้น
    const from = P.WAIT_STATES && orders.filter(o => P.WAIT_STATES.indexOf(o.status) >= 0 && o.id !== ordEditId && (o.after || []).some(r => r.piece_id === pid && r.color === ck && Number(r.produced) > 0)).map(o => o.id);
    const idle = c.codes.some(x => x.used > 0) ? c.codes.filter(x => x.qty > 0 && !x.used) : [], lost = lostOf(c), uneven = lost - sum(idle, x => x.qty), tr = (a, b) => '<tr><td>' + a + '</td><td class="r"><b>' + b + '</b></td></tr>';
    openModal('<h3>' + esc(nameOf(p)) + ' ' + esc(colorName(ck)) + ' <span class="chip ' + LABEL_CHIP[c.size] + '">' + LABEL_TXT[c.size] + '</span></h3>' +
      (bare(c) ? '<div class="redbar">🔴 บนชั้นหมดแล้ว ที่เห็นว่ามี ' + nf(c.inc) + ' ชิ้นคือของที่ยังมาไม่ถึง (' + esc(from.join(', ')) + ')</div>' : '') +
      '<p style="margin:6px 0 0;font-size:16px">' + (c.noCode ? 'สีนี้ยังไม่มีรหัสกระจกขนาดนี้ใน ERP — ระบบจะไม่สั่ง เพราะรับเข้าสต็อกไม่ได้ · ถ้าจะใช้ ให้เพิ่มรหัสที่หน้าจัดการสต็อกก่อน' : c.off ? 'ตั้งไว้ว่า "ไม่ใช้สีนี้" ที่หน้า 📐 ชิ้นงาน — ระบบจะไม่สั่ง' : ST_TXT[n.st] + (c.rate > 0 ? ' — ' + dayTxt(n) : ' — ไม่มีใครใช้ใน ' + D.hist_days + ' วัน')) + '</p>' +
      '<div class="tblwrap" style="margin-top:8px"><table><tbody>' +
        tr('ใช้จริง ' + D.hist_days + ' วันที่ผ่านมา', nf(c.used) + ' ชิ้น <span class="muted" style="font-weight:400">(' + perMonth(c.rate) + '/เดือน)</span>') +
        tr(n.typed ? 'มี (ยอดที่พิมพ์เอง · ERP บอก ' + nf(c.erp) + ')' : lost ? 'มี <span class="muted">(ที่ฝ่ายผลิตเบิกได้ · ERP รวมทุกรหัส ' + nf(c.erp) + ')</span>' : 'มีในสต็อก ERP', nf(n.stock)) +
        (c.inc ? tr('🚚 กำลังมา <span class="muted">' + esc((from || []).join(', ')) + '</span>', '+' + nf(c.inc)) : '') +
        tr('ควรเก็บ', nf(c.min)) + (c.off ? '' : tr('เพดาน <span class="muted">(กันของค้าง)</span>', nf(c.max) + (c.stop > c.max ? ' <span class="muted" style="font-weight:400">ยืดได้ถึง ' + nf(c.stop) + '</span>' : ''))) +
        (got ? tr('🛒 ใบนี้จะได้เพิ่ม', '+' + nf(got) + ' <span class="muted" style="font-weight:400">→ มี ' + nf(aft) + (c.rate > 0 ? ' · ' + dayTxt({ have: aft, days: aft / c.rate }) : '') + '</span>') : '') + '</tbody></table></div>' +
      (got && aft > c.min && got > n.need ? '<p class="muted" style="margin:6px 0 0">ได้มากกว่าที่ควรเก็บ เพราะ' + (mixed(pid, ck) ? 'ตัดติดมาในแผ่นเดียวกับขนาดอื่น ดีกว่าทิ้งเป็นเศษ' : 'ต้องสั่งเป็นแผ่นเต็ม') + (aft <= c.stop ? ' — ยังไม่เกินเพดานที่ยืดได้' : '') + '</p>' : '') +
      (c.min ? '<p class="muted" style="margin:6px 0 0">ที่มา: ใช้วันละ ' + (Math.round(c.rate * 100) / 100) + ' ชิ้น × ' + D.days + ' วัน = ' + nf(base) + ' + เผื่อลูกค้าสั่งเป็นก้อน ' + nf(c.min - Math.round(base)) + (c.young ? ' · รุ่นเพิ่งเริ่มขาย คิดเท่าที่มีข้อมูล' : '') + '</p>' : '') +
      (c.codes.length ? '<details class="why" style="margin-top:8px"' + (idle.length || lost ? ' open' : '') + '><summary>รหัสใน ERP ' + c.codes.length + ' รหัส</summary><ul>' + c.codes.map(x => '<li><b>' + esc(x.code) + '</b> มี ' + nf(x.qty) + ' · ใช้ ' + nf(x.used) +
        (go ? ' · ' + cntLink(x.code, 'ไปนับ') : '') + '</li>').join('') + '</ul>' +
        (idle.length ? '<p style="margin:4px 0;color:var(--bad)">⚠️ มี ' + nf(sum(idle, x => x.qty)) + ' ชิ้นอยู่ในรหัสที่ไม่มีออเดอร์ใช้ใน ' + pol().hist_days + ' วัน — ตอนเริ่มผลิตเบิกแทนกันไม่ได้ จึงไม่นับเป็นของที่มี · ถ้าเป็นกระจกขนาดเดียวกันจริง ให้ย้ายยอดไปรหัส ' + esc(c.codes[0].code) + ' จะได้ไม่ซื้อซ้ำ</p>' : '') +
        (uneven > 0 ? '<p style="margin:4px 0;color:var(--bad)">⚠️ ออเดอร์ใช้มากกว่า 1 รหัส แต่เบิกข้ามรหัสกันไม่ได้ — รหัสหนึ่งใกล้ไม่พอ ระบบจึงไม่เอาส่วนที่เกินของอีกรหัส ' + nf(uneven) + ' ชิ้น มานับรวม</p>' : '') + '</details>' : '<p class="muted" style="margin:6px 0 0">ยังไม่มีรหัสกระจกขนาดนี้สีนี้ใน ERP</p>') +
      '<label style="margin-top:12px" for="gaCnt">นับจริงได้เท่าไหร่ <span class="muted" style="font-weight:400">(ใช้คิดใบนี้เท่านั้น สต็อกใน ERP ไม่เปลี่ยน)</span></label>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap"><input id="gaCnt" inputmode="numeric" style="width:120px" value="' + esc(raw) + '" placeholder="' + c.stock + '" onkeydown="if(event.key===\'Enter\')GlassAuto.count(\'' + jsq(pid) + '\',\'' + jsq(ck) + '\')">' +
        '<button data-nolock onclick="GlassAuto.count(\'' + jsq(pid) + '\',\'' + jsq(ck) + '\')">ใช้ยอดนี้</button>' + (raw !== '' ? '<button class="ghost" data-nolock onclick="GlassAuto.count(\'' + jsq(pid) + '\',\'' + jsq(ck) + '\',true)">↩️ กลับไปใช้ยอด ERP</button>' : '') + '</div><p id="gaCntErr" style="color:var(--bad);margin:4px 0 0"></p>' +
      '<div class="apbtns">' + (c.min || n.skip || (got && !c.off) ? '<button class="ghost" data-nolock onclick="GlassAuto.skip(\'' + jsq(pid) + '\',\'' + jsq(ck) + '\')">' + (n.skip ? '↩️ กลับมาสั่งขนาดนี้' : '⏸️ รอบนี้ไม่สั่งขนาดนี้') + '</button>' : '') + '<button class="ghost" data-nolock onclick="closeModal()">ปิด</button></div>');
  }
  function touched() { ordDirtyFlag = true; tidy(); if (hasLines()) ordApply(); closeModal(); render(); }
  function count(pid, ck, back) {
    const v = back ? '' : String(($('gaCnt') || {}).value || '').trim(), q = ordQty(v), e = $('gaCntErr');
    if (!q.ok) { if (e) e.textContent = '⛔ ' + q.why; return; }
    if (!back && !q.has && typedRaw(pid, ck) === '') { if (e) e.textContent = 'ใส่จำนวนที่นับได้ก่อน'; return; }
    if (q.has) { ordTyped[pid + '|' + ck] = 1; ordDirtyFlag = true; ordSet(pid, ck, v); } else unset(pid, ck);
    touched();
  }
  function skip(pid, ck) { ordSetSkip(pid, ck, !ordIsSkip(pid, ck)); touched(); }

  /* ---------- 🛒 สั่งเลย ---------- */
  function moneyTop(o, k) {                         // ขนาดที่เป็นเงินมากสุดในใบ (แบ่งราคาแผ่นตามพื้นที่ชิ้น) — ควรนับของจริงก่อนส่ง
    const m = new Map();
    (o.lines || []).forEach(l => {
      const ys = (l.yield || []).map(y => { const p = pieceById(y.piece_id) || {}; return { k: y.piece_id + '|' + l.color, a: (Number(y.qty) || 0) * (Number(p.a_mm) || 0) * (Number(p.b_mm) || 0) }; }), t = sum(ys, y => y.a) || 1;
      ys.forEach(y => m.set(y.k, (m.get(y.k) || 0) + (Number(l.amount_satang) || 0) * y.a / t));
    });
    return Array.from(m.entries()).filter(x => !ordTyped[x[0]]).sort((a, b) => b[1] - a[1]).slice(0, k).map(x => { const s = splitK(x[0]); return cellOf(s[0], s[1]); }).filter(Boolean);
  }
  const lineKey = o => JSON.stringify([(o.lines || []).map(l => l.pattern_id + '|' + l.color + '|' + l.sheets).sort(), o.total_satang]);
  function buy() {
    const o = on() && ordCalc && ordCalc.sig === ordSig() && (ordCalc.res.options || [])[0];
    if (!o) { toast('ยอดเปลี่ยนแล้ว — กด 🧮 คิดใหม่ก่อน', true); return parts(); }
    froz = { sig: ordCalc.sig, o, fac: ordFactory };
    buyBox('');
  }
  function buyBox(msg) {
    const o = froz.o, s = settings.glass_supplier || {}, go = canOpen('stock_count.html'), top = moneyTop(o, 3);
    openModal('<h3>🛒 สั่งกระจกใบนี้</h3>' + (msg ? '<div class="warnbar">' + msg + '</div>' : '') +
      '<p style="margin:8px 0 0">🏪 ' + (s.name ? '<b>' + esc(s.name) + '</b>' : '<b style="color:var(--warn)">ยังไม่ได้ใส่ชื่อร้าน</b>') + (ordFactory ? ' · 🏭 ส่งที่ <b>' + esc(factoryName(ordFactory)) + '</b>' : '') + '</p>' + '<div class="gabuy" style="border:0">' + optLine(o) + ownNote(false) + shortList(o) + '</div>' +
      '<details class="why" style="margin-top:10px"><summary>ดูรายการแผ่น ' + (o.lines || []).length + ' บรรทัด</summary>' + ordLinesTableHtml(o.lines, null, true) + '</details>' +
      (top.length ? '<div class="warnbar" style="margin-top:10px">👀 <b>ก่อนส่ง เดินดูของจริง ' + top.length + ' ขนาดนี้ก่อน</b> (เป็นเงินมากสุดในใบ) ว่ามีเท่าที่ ERP บอกไหม<ul style="margin:4px 0 0;padding-left:18px">' +
        top.map(c => '<li><b>' + esc(nameOf(pieceById(c.pid))) + ' ' + esc(colorName(c.ck)) + '</b> — ระบบคิดว่ามี ' + nf(nowOf(c).stock) + (lostOf(c) ? ' <span class="muted">(ไม่รวมอีก ' + nf(lostOf(c)) + ' ที่อยู่คนละรหัส)</span>' : '') + (go && c.codes.length ? ' · ' + cntLink(c.codes[0].code, 'ไปนับ') : '') + '</li>').join('') + '</ul></div>' : '') +
      '<label style="margin-top:12px" for="gaNote">หมายเหตุของใบ (ไม่บังคับ)</label><input id="gaNote" value="' + esc(ordNote) + '" placeholder="เช่น ขอของก่อนสิ้นเดือน">' +
      '<div id="gaBuyMsg" style="margin-top:10px"></div>' +
      '<div class="apbtns"><button class="okbtn" id="gaBuyGo" onclick="GlassAuto.buyGo()">✅ ส่งขออนุมัติ</button><button class="ghost" id="gaBuyNo" data-nolock onclick="closeModal()">ยังไม่สั่ง</button></div>' +
      '<p class="muted" style="margin:8px 0 0">กดแล้วยังไม่ได้สั่งร้านทันที — ใบจะไปรอเจ้าของอนุมัติก่อน แล้วค่อยส่งให้ร้านตามเดิม</p>');
    if (msg) { const g = $('gaBuyGo'); if (g) { g.disabled = true; look2 = Date.now() + 1400; setTimeout(() => { if (!buying) g.disabled = false; }, 1500); } }
  }
  function calcNow() { const s = ordSig(), t0 = Date.now(), res = bestOf(calcIn()); setCalc(res, s, t0); return { s, res, o: (res.options || [])[0] }; }
  function noMore(r) { closeModal(); render(); toast((r.res.needs || []).length ? 'ยอดล่าสุดเปลี่ยนไป ใบเดิมใช้ไม่ได้แล้ว — ดูใบใหม่บนจอ' : 'ยังไม่ได้ส่ง — ยอดล่าสุดพอใช้แล้ว ไม่ต้องสั่งเพิ่ม', true); }
  /* กดลิงก์ไปหน้านับแล้วกลับมาที่แท็บนี้: อ่านยอดใหม่ แล้ววาดกล่องที่เปิดค้างอยู่ให้เป็นเลขหลังนับ */
  function goCount() { counting = true; }
  function redrawBox(ok) {
    if (!ok || buying || !on() || !$('modal').classList.contains('open')) return;
    const nt = $('gaNote'), ct = $('gaCnt');
    if (nt && froz) {
      if (ordSig() === froz.sig) return;
      ordNote = String(nt.value || '').trim();
      const was = froz.o, r = calcNow();
      if (!r.o) return noMore(r);
      froz = { sig: r.s, o: r.o, fac: ordFactory };
      render();
      buyBox('🔄 <b>อ่านยอดหลังไปนับแล้ว</b> — ' + (lineKey(r.o) === lineKey(was) ? 'ใบสั่งยังเหมือนเดิม' : 'ระบบคิดใบใหม่ให้แล้ว (เดิม ' + baht(was.total_satang) + ' ฿) ดูตัวเลขอีกครั้งแล้วกดส่ง'));
    } else if (ct && cellOn) {
      const v = ct.value; cell(cellOn[0], cellOn[1]);
      const e = $('gaCnt'); if (e) e.value = v;
    }
  }
  /* เช็คของล่าสุดก่อน (อีกเครื่องอาจเพิ่งสั่งไป) → บันทึกใบ → ส่งขออนุมัติ · พลาดขั้นไหน ใบที่บันทึกแล้วยังอยู่เป็นร่าง */
  async function buyGo() {
    if (buying || !froz) return;
    const f = froz, nt = $('gaNote'), note0 = nt ? String(nt.value || '').trim() : '';
    const say = h => { const e = $('gaBuyMsg'); if (e) e.innerHTML = h; }, here = () => froz === f && !!$('gaBuyMsg') && $('modal').classList.contains('open');
    buying = true;
    const b = $('gaBuyGo'); if (b) b.disabled = true;
    let done = '', typedDone = 0, keep = false, sent = f.o;
    const here2 = () => !!$('gaBuyMsg') && $('modal').classList.contains('open');
    try {
      say('⏳ กำลังเช็คสต็อกและใบสั่งล่าสุด…');
      let bad = '';
      try {
        const aged = () => !valid() || data.old || Date.now() - data.at > (counting ? 5e3 : RECHECK);   // เพิ่งไปนับมา = อ่านใหม่เสมอ (เผื่อเปิดสองหน้าต่างข้างกัน)
        bad = await softReload();                                                    // ราคา/แบบตัด/ขนาด/เกณฑ์/ใบที่รออยู่ = ของตอนนี้เสมอ
        if (!bad && aged()) { if (!await load()) bad = err || 'อ่านข้อมูลไม่สำเร็จ'; }
      } catch (e) { bad = why(e); }
      if (authDead) return;
      if (!here()) return toast('ยังไม่ได้ส่งใบ — ปิดกล่องไปก่อน');
      if (!bad && !wants()) { closeModal(); render(); return toast('⛔ ยังไม่ได้ส่งใบ — หน้านี้เพิ่งถูกเปลี่ยนเป็นแบบกรอกเองจากอีกเครื่อง', true); }
      if (bad || !on()) { keep = true; if (b) b.disabled = false; return say('<div class="redbar">⛔ <b>ยังไม่ได้ส่ง</b> — เช็คข้อมูลล่าสุดไม่ได้ (' + esc(bad || 'ข้อมูลเปลี่ยนระหว่างเช็ค') + ') กดส่งอีกครั้ง</div>'); }
      if (!ordFactory && f.fac && factoryOf(f.fac)) ordFactory = f.fac;                                                          // ตั้งค่าเพิ่งอ่านไม่ได้แล้วกลับมา: โรงงานที่เลือกไว้หลุดไป
      if (f.fac !== ordFactory) { closeModal(); render(); return toast('⛔ ยังไม่ได้ส่งใบ — โรงงานที่เลือกไว้เปลี่ยนไป ดูใบบนหน้าอีกครั้งแล้วกดสั่งใหม่', true); }
      let o = f.o;
      if (ordSig() !== f.sig) {
        const r = calcNow(), s = r.s;
        o = r.o;
        if (!o) return noMore(r);
        if (lineKey(o) !== lineKey(f.o)) { froz = { sig: s, o, fac: ordFactory }; ordNote = note0; render(); return buyBox('🔄 <b>ยอดล่าสุดเปลี่ยนไปหลังเปิดกล่องนี้</b> — ระบบคิดใหม่ให้แล้ว (เดิม ' + baht(f.o.total_satang) + ' ฿) ดูตัวเลขอีกครั้งแล้วกดส่ง <span class="muted">ยังไม่ได้ส่ง</span>'); }
      }
      say('⏳ กำลังบันทึกใบ…');
      const no = $('gaBuyNo'); if (no) no.disabled = true;                                      // ถึงขั้นนี้ใบกำลังเกิดแล้ว ปิดกล่องไม่ได้แปลว่าไม่สั่ง
      ordLines = o.lines.map(l => ({ pattern_id: l.pattern_id, color: l.color, sheets: l.sheets }));
      ordPick = o.rank || 1; ordSnap = false; ordNote = note0; ordDirtyFlag = true;
      ordApply();
      const typed = typedHere(); sent = o;
      if (await ordSave({ quiet: true }) !== true) {                                          // เหตุผลขึ้นแถบแดงบนหน้าแล้ว · ยังไม่เกิดใบ = กลับไปการ์ด 🛒 กดใหม่ได้
        if (!ordEditId) { ordLines = null; ordApplied = null; ordPick = 0; tidy(); }
        closeModal(); render(); return;
      }
      say('⏳ กำลังส่งขออนุมัติ…');
      const id = ordSaved;
      if (await ordSubmit(id, { quiet: true }) !== true) { closeModal(); render(); return; }   // ใบเป็นร่างแล้ว ส่งต่อจากหน้านี้ได้
      done = id; typedDone = typed;
    } catch (e) { closeModal(); render(); showErr('ส่งใบไม่สำเร็จ: ' + String((e && e.message) || e)); }
    finally {
      buying = false; if (froz === f && !keep) froz = null;                                   // เช็คไม่ได้เพราะเน็ต = กล่องยังเปิดอยู่ กดส่งอีกครั้งได้
      const x = $('gaBuyGo'); if (x && !done && here2()) x.disabled = Date.now() < look2;
      if (view === 'order' && !authDead && on()) autoCalc();                                  // ระหว่างส่งไม่คิดเอง จึงคิดตรงนี้ (ของในใบนับเป็นกำลังมาแล้ว)
    }
    if (!done) return;
    const row = orders.find(x => x.id === done) || { id: done, total_satang: sent.total_satang, lines: sent.lines };      // ส่งแล้วแต่อ่านรายการใบกลับมาไม่ได้ = ใช้ตัวเลขที่เพิ่งส่งไป
    openModal('<h3>✅ ส่งใบ ' + esc(done) + ' ขออนุมัติแล้ว</h3><p style="margin:8px 0 0;font-size:16px"><b>' + baht(row.total_satang) + ' ฿</b> · ' + ordSheetsOf(row) + ' แผ่น</p>' +
      '<p class="muted" style="margin:6px 0 0">' + (isOwner() ? 'บัญชีนี้อนุมัติเองได้เลย' : 'เจ้าของจะเห็นที่เมนู ✅ รออนุมัติ') + ' · ระบบนับกระจกในใบนี้เป็นของที่กำลังมาแล้ว จะไม่เสนอสั่งซ้ำ</p>' + lateBar(row) +
      (typedDone ? '<div class="warnbar">✏️ ใบนี้ใช้ยอดที่พิมพ์เอง ' + typedDone + ' ช่อง — สต็อกใน ERP ยังเป็นเลขเดิม ให้ไปนับที่หน้า 📋 ตรวจนับสต็อก ไม่งั้นรอบหน้าระบบจะคิดจากเลขเดิม' + (canOpen('stock_count.html') ? ' ' + cntLink('', 'เปิดหน้านับ') : '') + '</div>' : '') +
      '<div class="apbtns">' + (isOwner() ? '<button class="okbtn" data-nolock onclick="apView(\'' + jsq(done) + '\')">✅ ไปอนุมัติเลย</button>' : '') + '<button class="ghost" data-nolock onclick="closeModal()">ปิด</button></div>');
  }
  function drop() {
    if (!confirm('ทิ้งรายการที่ปรับไว้ แล้วกลับไปใช้ใบที่ระบบคิด?')) return;
    ordLines = null; ordApplied = null; ordPick = 0; ordSnap = false;
    tidy(); render();
  }

  /* ---------- ✨ หาแบบตัดเพิ่ม ---------- */
  const areaOf = o => sum(o.after || [], r => { const p = pieceById(r.piece_id) || {}; return (Number(r.produced) || 0) * (p.a_mm || 0) * (p.b_mm || 0); }) / 92903.04;
  function more() {
    if (!on() || ordCalcing || !genEngineOk()) return;
    sug = null;
    openModal('<h3>✨ หาแบบตัดเพิ่ม ให้ได้ครบทุกขนาด</h3><div id="gaMore"><p style="margin:8px 0 0">⏳ กำลังลองวางแบบตัดใหม่ให้ขนาดที่ยังขาด… (มือถืออาจใช้เวลาหลายวินาที)</p><div class="pbar"><div style="width:100%"></div></div></div>', 'wide');
    setTimeout(() => {
      let r = null, e = '';
      try { r = P.suggest(GlassEngine, calcIn(), { factory: ordFactory, calc: bestOf, base: ordCalc && ordCalc.sig === ordSig() ? (ordCalc.res.options || [])[0] : null }); } catch (x) { e = String((x && x.message) || x); }
      const box = $('gaMore'); if (!box) return;
      if (r) sug = r;
      box.innerHTML = e || !r ? '<div class="redbar">⛔ คิดไม่สำเร็จ: ' + esc(e || 'ไม่ได้ผลลัพธ์') + '</div><div class="apbtns"><button class="ghost" data-nolock onclick="closeModal()">ปิด</button></div>' : moreBox(r);
    }, 60);
  }
  function moreBox(r) {
    const a = r.base, b = r.best, N = r.patterns.length, close = '<button class="ghost" data-nolock onclick="closeModal()">ยังไม่เพิ่ม</button>';
    if (!N || !b) return '<p style="margin:8px 0 0">ลองวางแล้วยังไม่เจอแบบที่ดีกว่าที่มีอยู่ — ' + (a ? 'สั่งเท่าที่ได้ก่อน หรือปรับจำนวนแผ่นเองที่ ✏️ ปรับก่อนสั่ง' : 'เช็คว่าใส่ราคาแผ่นของสีที่ขาดครบไหมที่หน้า 🪟 แผ่นและราคา หรือวางแบบตัดเองที่หน้า 🧩 แพทเทิร์น') + '</p><div class="apbtns"><button class="ghost" data-nolock onclick="closeModal()">ปิด</button></div>';
    const per = o => { const s = areaOf(o); return s > 0 ? (o.total_satang / 100 / s).toFixed(2) : '—'; };
    const wst = o => { const w = ordWastePct(o.lines, r.patterns); return w == null ? '—' : numTxt(w) + '%'; };
    const row = (t, o) => '<tr><td><b>' + t + '</b></td><td class="r nowrap"><b>' + baht(o.total_satang) + '</b></td><td class="r">' + nf(o.sheets_total) + '</td><td class="r">' + nf(producedOf(o)) + '</td><td class="r">' + (shortOf(o) ? '<b style="color:var(--bad)">' + nf(shortOf(o)) + '</b>' : '<b style="color:var(--ok)">ครบ</b>') + '</td><td class="r">' + wst(o) + '</td><td class="r">' + per(o) + '</td></tr>';
    return '<p style="margin:8px 0 0">เพิ่มแบบตัดใหม่ <b>' + N + ' แบบ</b> ' + (shortOf(b) ? 'แล้วจะขาดน้อยลง' : 'แล้วจะได้ครบทุกขนาด') + ' · เพิ่มครั้งเดียว ใบต่อ ๆ ไปใช้ได้ด้วย</p>' +
      '<div class="tblwrap" style="margin-top:8px"><table><thead><tr><th></th><th class="r">ยอดเงิน (฿)</th><th class="r">แผ่น</th><th class="r">ได้ชิ้น</th><th class="r">ยังขาด</th><th class="r">เศษทิ้ง</th><th class="r">฿/ตร.ฟุต ที่ได้ใช้</th></tr></thead><tbody>' + (a ? row('แบบที่มีอยู่', a) : '') + row('เพิ่มแบบใหม่', b) + '</tbody></table></div>' +
      '<div class="gagrid">' + r.patterns.map(p => {
        const sz = sizeOf(p.sheet_size_id), ls = b.lines.filter(l => l.pattern_id === p.id), cnt = {};
        ls.forEach(l => { cnt[l.color] = (cnt[l.color] || 0) + l.sheets; });
        let svg = ''; try { svg = GlassEngine.renderPatternSVG({ code: p.code, layout: p.layout }, sz, pieces, { colors: settings.glass_colors, counts: cnt, rules: patRules() }); } catch (e) { svg = ''; }
        return '<div><b>แผ่น ' + esc(sizeLabel(p.sheet_size_id)) + ' นิ้ว</b> <span class="muted">· เศษทิ้ง ' + numTxt(Math.max(0, Math.round((100 - p.used_pct) * 10) / 10)) + '%</span><p class="muted" style="margin:2px 0 6px;font-size:12.5px">สำหรับ ' + esc(ordPieceName(p.for_piece)) + ' · ' + Object.keys(cnt).map(k => esc(colorName(k)) + ' ' + cnt[k]).join(' ') + ' แผ่น</p>' + svg + '</div>';
      }).join('') + '</div><div id="gaMoreMsg" style="margin-top:10px"></div>' +
      '<div class="apbtns"><button class="okbtn" onclick="GlassAuto.addPatterns()">💾 เพิ่ม ' + N + ' แบบเข้าทะเบียน แล้วคิดใบสั่งใหม่</button>' + close + '</div>' +
      '<p class="muted" style="margin:8px 0 0">ร้านต้องตัดตามแบบนี้ได้ — ดูรูปก่อนกด · แบบที่เพิ่มแล้วปิดใช้ได้ที่หน้า 🧩 แพทเทิร์น</p>';
  }
  async function addPatterns() {
    if (!sug || !sug.patterns.length) return;
    if (!lockBusy()) return;
    const list = sug.patterns, say = t => { const e = $('gaMoreMsg'); if (e) e.innerHTML = t; };
    let n = 0, had = 0, fail = '';
    try {
      /* อ่านสดก่อนเขียน (อีกเครื่องอาจเพิ่งเพิ่มแบบเดียวกัน / แก้ขนาด) */
      const [fp, fz, fg] = await Promise.all([sb.from('glass_patterns').select('id,code,layout,sheet_size_id,active'), sb.from('glass_sheet_sizes').select('*'), sb.from('glass_pieces').select('*')]);
      const e0 = fp.error || fz.error || fg.error;
      if (e0) fail = 'อ่านทะเบียนก่อนบันทึกไม่ได้: ' + dbErr(e0);
      const reg = (fp.data || []).slice();
      let seq = 0; reg.forEach(p => { const m = /^N(\d{1,4})$/i.exec(String(p.code || '').trim()); if (m) seq = Math.max(seq, parseInt(m[1], 10)); });
      for (let i = 0; !fail && i < list.length; i++) {
        const p = list[i], sz = (fz.data || []).find(x => x.id === p.sheet_size_id);
        say('⏳ กำลังเพิ่มแบบที่ ' + (i + 1) + ' จาก ' + list.length + '…');
        if (!sz || GlassEngine.validatePattern(p.layout, sz, fg.data || [], patRules()).errors.length) { fail = 'แบบที่ ' + (i + 1) + ' ใช้ไม่ได้กับทะเบียนล่าสุด — ปิดกล่องแล้วกด ✨ ใหม่'; break; }
        if (patSameYield(p.layout, sz.id, '', reg).length) { had++; continue; }                // มีแล้ว (หรือคนเพิ่งปิดแบบนี้ไป) = ไม่เพิ่มซ้ำ
        const { data: nid, error: e1 } = await sb.rpc('glass_next_id', { p_prefix: 'PAT', p_digits: 3 });
        if (e1 || !nid) { fail = 'ออกเลขแบบตัดไม่ได้: ' + dbErr(e1, 'ไม่ได้เลข'); break; }
        const now = new Date().toISOString(), rec = { id: nid, code: '', sheet_size_id: sz.id, layout: p.layout, yield: GlassEngine.patternYield(p.layout), used_pct: GlassEngine.patternUsedPct(p.layout, sz),
          note: 'สร้างจากขนาดที่ต้องการ ✨ · ระบบหาเพิ่มให้ตอนสั่งกระจก ' + thDate(today()), active: true, updated_at: now, photo_url: '' };
        if (factoryCols !== false) rec.factory = String(p.factory || '');
        if (verifyCols === true) { rec.verified_at = now; rec.verified_by = me.uid || null; rec.verified_by_name = myName(); }
        let e2 = null;
        for (let t = 0; t < 5; t++) { rec.code = 'N' + (++seq); e2 = (await sb.from('glass_patterns').insert(rec)).error; if (!e2 || e2.code !== '23505') break; const fr = await sb.from('glass_patterns').select('id,code,layout,sheet_size_id,active'); if (!fr.error && patSameYield(p.layout, sz.id, '', fr.data || []).length) { e2 = null; rec.id = ''; break; } }
        if (!rec.id) { had++; continue; }
        if (e2) { fail = 'บันทึกแบบที่ ' + (i + 1) + ' ไม่ได้: ' + dbErr(e2); break; }
        reg.push(rec); n++;
      }
    } catch (e) { fail = String((e && e.message) || e); }
    finally { freeBusy(); }
    if (authDead) return;
    closeModal(); sug = null;
    await reload();
    ordCalc = null; failSig = '';
    render();
    const mine = ordEditId || hasLines();
    if (mine) recalc();                              // หน้าที่มีรายการค้างอยู่ไม่คิดเอง
    if (fail) showErr('เพิ่มแบบตัดได้ ' + n + ' จาก ' + list.length + ' แบบ — ' + fail);
    else { clearErr(); toast('✨ เพิ่มแบบตัด ' + n + ' แบบแล้ว ✓' + (had ? ' (มีอยู่แล้ว ' + had + ')' : '') + (mine ? ' — รายการเดิมยังไม่เปลี่ยน กดใช้ใบที่คิดใหม่ได้ที่การ์ด 🧮' : ' — ระบบคิดใบสั่งใหม่ให้แล้ว')); }
  }

  /* ---------- ➕ ให้ระบบสั่งขนาดนี้ด้วย ---------- */
  function outFactory(o) {
    if (!factoryList().length) return '';
    if (ordFactory && P.groupOfFactory(ordFactory) === o.group) return ordFactory;
    const f = factoryList().find(x => P.groupOfFactory(x.key) === o.group);
    return f ? String(f.key) : null;
  }
  function addSize(key) {
    const o = on() && plan().outside.find(x => x.key === key);
    if (!o) return;
    const f = outFactory(o);
    if (f === null) return toast('ไม่รู้ว่าขนาดนี้เป็นของโรงงานไหน — เพิ่มเองที่หน้า 📐 ชิ้นงาน', true);
    openModal('<h3>➕ ให้ระบบสั่ง ' + esc(pieceName(o.a_mm, o.b_mm)) + ' จากร้านด้วย</h3>' +
      '<p style="margin:8px 0 0">ใช้ ' + perMonth(o.rate) + ' ชิ้น/เดือน · มีในสต็อก ' + nf(o.stock) + ' ชิ้น' + (f ? ' · 🏭 ' + esc(factoryName(f)) : '') + '</p>' +
      '<p style="margin:6px 0 0">กดแล้วขนาดนี้จะเข้าทะเบียน 📐 และระบบจะคิดจำนวนที่ควรเก็บให้ทุกสี เหมือนขนาดอื่น</p>' +
      '<div class="warnbar">ถ้าปกติตัดขนาดนี้เองจากแผ่นใหญ่หรือกระจกเกินอยู่แล้ว ไม่ต้องเพิ่ม — จะกลายเป็นสั่งซ้ำกับที่ตัดเอง</div>' +
      '<div class="apbtns"><button class="okbtn" onclick="GlassAuto.addSizeGo(\'' + jsq(key) + '\')">➕ เพิ่มขนาดนี้</button><button class="ghost" data-nolock onclick="closeModal()">ไม่เพิ่ม</button></div>');
  }
  async function addSizeGo(key) {
    const o = on() && plan().outside.find(x => x.key === key), f = o && outFactory(o);
    if (!o || f === null || !lockBusy()) return;
    const nm = pieceName(o.a_mm, o.b_mm), k = pieceKey(o.a_mm, o.b_mm);
    let fail = '';
    try {
      const { data: all, error: e0 } = await sb.from('glass_pieces').select('*');
      if (e0) fail = 'อ่านทะเบียนชิ้นงานไม่ได้: ' + dbErr(e0);
      else {
        const ex = (all || []).find(p => String(p.key) === k), mine = p => !f || !p.factory || String(p.factory) === f;
        if (GlassEngine.findSamePiece(o, (all || []).filter(p => p.active !== false && mine(p)))) { /* อีกเครื่องเพิ่งเพิ่มไป */ }
        else if (ex && !mine(ex)) fail = 'ขนาด ' + nm + ' มีอยู่แล้วในทะเบียนของ ' + factoryName(ex.factory) + ' — หนึ่งขนาดอยู่ได้โรงเดียว';
        else if (ex) {
          const up = { active: true }; if (f && factoryCols !== false) up.factory = f;
          fail = await updOne('glass_pieces', up, 'id', ex.id);
        } else {
          const { data: nid, error: e1 } = await sb.rpc('glass_next_id', { p_prefix: 'GP' });
          if (e1 || !nid) fail = 'ออกเลขชิ้นงานไม่ได้: ' + dbErr(e1, 'ไม่ได้เลข');
          else {
            const rec = { id: nid, name: nm, a_mm: o.a_mm, b_mm: o.b_mm, key: k, rotatable: true, levels: {}, note: 'เพิ่มจากยอดใช้จริงใน ERP', active: true };
            if (factoryCols !== false) rec.factory = f;
            const { error } = await sb.from('glass_pieces').insert(rec);
            if (error && error.code !== '23505') fail = dbErr(error);
          }
        }
      }
    } catch (e) { fail = String((e && e.message) || e); }
    finally { freeBusy(); }
    if (authDead) return;
    closeModal();
    if (fail) { render(); return showErr('เพิ่มขนาด ' + nm + ' ไม่ได้: ' + fail); }
    await reload(); clearErr(); render();
    toast('➕ เพิ่มขนาด ' + nm + ' แล้ว ✓ — ถ้ายังไม่มีแบบตัดที่ให้ขนาดนี้ กด ✨ หาแบบตัดเพิ่ม');
  }

  /* ---------- ⚙️ เกณฑ์การคิด ---------- */
  const FIELDS = [['days', 'สั่งให้พอใช้กี่วัน', 'มากขึ้น = สั่งรอบละเยอะขึ้น เก็บของมากขึ้น'], ['alert_days', '🔴 เตือนเมื่อพอใช้ไม่ถึงกี่วัน', 'ควรมากกว่าวันที่รอของจากร้าน'],
    ['cap_days', 'ไม่เติมเกินกี่วัน', 'กันของขายช้าเข้ามากอง'], ['hist_days', 'ดูยอดใช้ย้อนหลังกี่วัน', 'สั้น = ตามกระแสไว · ยาว = นิ่งกว่า']];
  function criteria() {
    const p = pol(), g = (settings || {}).glass_plan, raw = g && typeof g === 'object' && !Array.isArray(g) && typeof g.at === 'string' && !isNaN(Date.parse(g.at)) ? g : {};
    openModal('<h3>⚙️ เกณฑ์การคิด</h3><p class="muted" style="margin:4px 0 0">ใช้ร่วมกันทุกเครื่องทุกคน' + (raw.at ? ' · แก้ล่าสุด: ' + esc(raw.by || '—') + ' ' + esc(ordWhen(raw.at)) + ' น.' : ' · ตอนนี้เป็นค่าที่ระบบแนะนำ') + '</p>' +
      '<label style="display:flex;gap:8px;align-items:center;margin-top:12px"><input type="radio" name="gaMode" value="auto" style="width:20px;height:20px"' + (p.mode === 'auto' ? ' checked' : '') + ' onchange="GlassAuto.preview()"> <span>🤖 <b>ระบบคิดให้</b> จากสต็อก ERP + ยอดใช้จริง</span></label>' +
      '<label style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="radio" name="gaMode" value="manual" style="width:20px;height:20px"' + (p.mode === 'manual' ? ' checked' : '') + ' onchange="GlassAuto.preview()"> <span>✍️ <b>กรอกเองแบบเดิม</b> ใช้ขั้นต่ำ/เพดานที่ตั้งในหน้า 📐</span></label>' +
      '<div style="margin-top:10px">' + FIELDS.map(f => '<label style="display:flex;gap:10px;align-items:center;justify-content:space-between;margin-top:8px;font-weight:400"><span><b>' + f[1] + '</b><br><span class="muted" style="font-size:12.5px">' + f[2] + ' (' + P.LIMITS[f[0]].join('–') + ')</span></span>' +
        '<input id="gaP_' + f[0] + '" inputmode="numeric" style="width:84px;text-align:right" value="' + p[f[0]] + '" oninput="GlassAuto.preview()"></label>').join('') + '</div>' +
      '<div id="gaPrev" style="margin-top:12px"></div>' +
      '<div class="apbtns"><button class="okbtn" onclick="GlassAuto.savePolicy()">💾 บันทึกเกณฑ์</button><button class="ghost" data-nolock onclick="GlassAuto.resetPolicy()">↩️ ค่าที่ระบบแนะนำ</button><button class="ghost" data-nolock onclick="closeModal()">ปิด</button></div>');
    preview();
  }
  function critRead() {
    const r = { mode: (document.querySelector('input[name=gaMode]:checked') || {}).value === 'manual' ? 'manual' : 'auto' };
    for (const f of FIELDS) {
      const s = String(($('gaP_' + f[0]) || {}).value || '').trim(), L = P.LIMITS[f[0]];
      if (!/^\d+$/.test(s) || Number(s) < L[0] || Number(s) > L[1]) return { bad: f[1] + ': ใส่ได้ ' + L[0] + '–' + L[1] + ' วัน' };
      r[f[0]] = Number(s);
    }
    if (r.days < r.alert_days) return { bad: '"สั่งให้พอใช้" ต้องไม่น้อยกว่า "เตือนเมื่อพอใช้ไม่ถึง"' };
    if (r.cap_days < r.days) return { bad: '"ไม่เติมเกิน" ต้องไม่น้อยกว่า "สั่งให้พอใช้"' };
    return r;
  }
  function preview() {
    clearTimeout(prevT);
    const e = $('gaPrev'); if (!e) return;
    const r = critRead();
    if (r.bad) { e.innerHTML = '<div class="redbar">⛔ ' + esc(r.bad) + '</div>'; return; }
    if (r.mode === 'manual') { e.innerHTML = '<p class="muted" style="margin:0">หน้านี้จะกลับไปให้กรอกยอดเอง และใช้ขั้นต่ำ/เพดานที่ตั้งมือ เหมือนก่อนหน้านี้ทุกอย่าง</p>'; return; }
    if (!on()) { e.innerHTML = '<p class="muted" style="margin:0">บันทึกแล้วระบบจะอ่านสต็อก + ยอดใช้จาก ERP มาคิดให้</p>'; return; }
    if (r.hist_days !== pol().hist_days) { e.innerHTML = '<p class="muted" style="margin:0">เปลี่ยนวันย้อนหลังแล้วต้องอ่านข้อมูลใหม่ — เห็นผลหลังกดบันทึก</p>'; return; }
    if (ordBlockN || (factoryList().length && !ordFactory)) { e.innerHTML = ''; return; }
    e.innerHTML = '<p class="muted" style="margin:0">⏳ กำลังลองคิดด้วยเกณฑ์นี้…</p>';
    prevT = setTimeout(() => {
      const box = $('gaPrev'); if (!box || !on()) return;
      try {
        const over = ordOverPct(settings.glass_rules || {}), v = P.build({ pieces, colors: activeColors(), stock: data.stock, demand: data.demand, incoming: plan().inc.cells, policy: r, now: data.at, findSame: GlassEngine.findSamePiece, stretch: m => GlassEngine.capOfMax(m, over) });
        /* ขนาดที่ออเดอร์ใช้หลายรหัส: ของที่นับว่าใช้ได้ขึ้นกับจำนวนที่ควรเก็บด้วย → เอาจากแผนของเกณฑ์ใหม่ ไม่งั้นยอดที่บอกไม่ตรงกับหลังบันทึก */
        const inp = calcIn(), st = inp.stock.map(x => { const k = x.piece_id + '|' + x.color, c = v.cells[k]; return ordTyped[k] || !c ? x : Object.assign({}, x, { onhand: c.have }); });
        const o = (bestOf(Object.assign({}, inp, { stock: st, pieces: P.applyLevels(inp.pieces, v, activeColors()) })).options || [])[0];
        const ids = new Set(inp.pieces.map(p => p.id)), cs = Object.keys(v.cells).map(k => v.cells[k]).filter(c => ids.has(c.pid));
        box.innerHTML = '<div class="warnbar" style="background:#eff6ff;color:#1e3a8a;border-left-color:var(--ac)">ถ้าใช้เกณฑ์นี้: ควรเก็บรวม <b>' + nf(sum(cs, c => c.min)) + ' ชิ้น</b> · รอบนี้สั่งราว <b>' + (o ? baht(o.total_satang) + ' ฿' : '0 ฿') + '</b>' + (o && shortOf(o) ? ' (ยังขาด ' + nf(shortOf(o)) + ' ชิ้นถ้าไม่เพิ่มแบบตัด)' : '') + '</div>';
      } catch (x) { box.innerHTML = ''; }
    }, 450);
  }
  function resetPolicy() { FIELDS.forEach(f => { const e = $('gaP_' + f[0]); if (e) e.value = P.DEFAULTS[f[0]]; }); preview(); }
  async function savePolicy() {
    const r = critRead(), was = pol().mode;
    if (r.bad) return toast('⛔ ' + r.bad, true);
    if (was === 'manual' && r.mode === 'auto' && !ordEditId && Object.keys(ordStock).length && ordDirtyFlag && !confirm('เปลี่ยนเป็นให้ระบบคิด — ยอดที่กรอกเองไว้จะถูกแทนด้วยยอดจาก ERP\n\nไปต่อไหม?')) return;
    if (!lockBusy()) return;
    try {
      const { error } = await sb.from('glass_settings').upsert({ key: 'glass_plan', value: Object.assign({}, r, { by: myName(), at: new Date().toISOString() }) });
      if (error) { closeModal(); return showErr('บันทึกเกณฑ์ไม่ได้: ' + dbErr(error)); }
      if (was !== r.mode && !ordEditId) { ordStock = {}; ordTyped = {}; ordFill = ''; ordAuto = false; filled = false; }
      closeModal(); clearErr(); err = ''; ordCalc = null; failSig = '';
      await reload();
      if (authDead) return;
      if (on()) { settle(); if (hasLines()) ordApply(); }
      render(); toast('บันทึกเกณฑ์แล้ว ✓');
    } finally { freeBusy(); }
  }

  /* ---------- แถบแจ้งบนหน้าแบบเดิม / หน้า 📐 ---------- */
  function note() {
    if (!wants()) return '<div class="card" style="padding:10px 18px"><span class="muted">✍️ ตอนนี้ใช้แบบกรอกยอดเอง — ให้ระบบคิดจากสต็อก ERP + ยอดใช้จริงแทนได้</span> <button class="small ghost" data-nolock onclick="GlassAuto.criteria()">⚙️ เปลี่ยนเกณฑ์</button></div>';
    if (!err) return '';
    return '<div class="card" style="border-left:4px solid var(--warn)"><h3 style="font-size:16px">⚠️ อ่านสต็อก/ยอดใช้จาก ERP ไม่ได้ — ตอนนี้ใช้แบบกรอกเองไปก่อน</h3>' +
      '<p style="margin:4px 0 0">' + esc(err) + '</p><p class="muted" style="margin:4px 0 0">ขั้นต่ำ/เพดานที่ใช้อยู่เป็นค่าที่ตั้งมือไว้เดิม ไม่ใช่ตัวเลขจากยอดใช้จริง</p>' +
      '<div style="margin-top:10px"><button data-nolock onclick="GlassAuto.reread()">🔄 ลองอ่านใหม่</button></div></div>';
  }
  function piecesNote() {
    if (wants() && err && !valid()) return '<div class="card" style="border-left:4px solid var(--warn)"><p style="margin:0">⚠️ <b>ตอนนี้หน้า 🧾 อ่าน ERP ไม่ได้ จึงใช้ขั้นต่ำ/เพดานในตารางนี้อยู่</b> — แก้แล้วมีผลกับใบที่กำลังจะสั่งทันที</p></div>';
    return wants() ? '<div class="card" style="border-left:4px solid var(--ac)"><p style="margin:0">🤖 <b>หน้า 🧾 ให้ระบบคิดจำนวนที่ควรเก็บจากยอดใช้จริง</b> — ขั้นต่ำ/เพดานในตารางนี้ใช้เฉพาะตอนเลือก "กรอกเองแบบเดิม" หรือตอนที่บัญชีนี้อ่าน ERP ไม่ได้</p>' +
      '<p class="muted" style="margin:4px 0 0">ที่ยังมีผล: ตั้ง 0 / 0 = ไม่ใช้ขนาดนี้ในสีนี้ ระบบจะไม่สั่ง · ปิดใช้งานขนาด = ไม่สั่งทุกสี</p></div>' : '';
  }

  /* ---------- ปุ่มเล็ก ---------- */
  function filter(kind, v) {
    if (kind === 'all') { fSt = ''; fLb = ''; fQ = ''; } else if (kind === 'st') fSt = fSt === v ? '' : v; else fLb = fLb === v ? '' : v;
    const t = $('gaTiles'), b = $('gaTable'); if (!t || !b) return render();
    t.innerHTML = tilesHtml(); b.innerHTML = tableHtml();
    if (kind === 'st' && fSt) ordScrollTo('gaTable');
  }
  function find(el) { fQ = el.value; const b = $('gaRows'); if (b) b.innerHTML = listHtml(rowsOf(ordFactory)); }
  function fold(k, el) {
    if (open[k] === el.open) return;
    open[k] = el.open;
    if (k === 'edit') ordRedrawStock();
    else if (k === 'more') { const b = $('ordCalcBox'); if (b) b.innerHTML = moreHtml(); }
    else if (k === 'out') el.outerHTML = outHtml();
  }
  function showAll() { open.all = true; const b = $('gaOut'); if (b) b.parentNode.outerHTML = outHtml(); }

  /* ข้อมูลที่เก็บลงใบ: ระบบคิดจากอะไร (เปิดย้อนดูได้ · แยกของที่กำลังมาออกจากของที่มีจริง) */
  function snapshot(rows) {
    return (rows || []).map((r, i) => {
      const c = cellOf(r.piece_id, r.color); if (!i) r = Object.assign({}, r, { at: new Date(data ? data.at : Date.now()).toISOString(), seen: orders.filter(x => P.WAIT_STATES.indexOf(x.status) >= 0 && x.id !== ordEditId).map(x => x.id) });      // คิดเมื่อไหร่ + นับใบไหนไปแล้วบ้าง (ไว้เตือนสั่งซ้ำ)
      return c ? Object.assign({}, r, { incoming: c.inc, lost: ordTyped[r.piece_id + '|' + r.color] ? 0 : lostOf(c), used: c.used, rate: Math.round(c.rate * 1e4) / 1e4, typed: !!ordTyped[r.piece_id + '|' + r.color], auto: true }) : r;
    });
  }
  /* ใบอื่นที่กำลังมา แต่ใบนี้คิดโดยยังไม่ได้นับ (สองเครื่องสั่งพร้อมกัน / ร่างเก่าที่ค้างไว้) = อาจสั่งซ้ำ
     ดูจาก "ของที่กำลังมา" ที่จดไว้ในใบ · ถ้าใบโน้นนับใบนี้ไปแล้ว = ไม่ซ้ำ · ใบที่กรอกเอง/ใบเก่าไม่ได้จดไว้ = ไม่รู้ ไม่เตือน */
  const madeOf = o => (Array.isArray(o && o.after) ? o.after : []).filter(r => r && Number(r.produced) > 0).map(r => [r.piece_id + '|' + r.color, Number(r.produced)]);
  const isAuto = o => (Array.isArray(o && o.stock_snapshot) ? o.stock_snapshot : []).some(x => x && x.auto === true);
  const seenOf = o => { const r = (Array.isArray(o && o.stock_snapshot) ? o.stock_snapshot : []).find(x => x && Array.isArray(x.seen)); return new Set(r ? r.seen : []); };
  /* ใบอื่นที่ให้ขนาดเดียวกัน โดยที่สองใบนี้ไม่ได้นับกันเลย */
  function clash(o, list) {
    const mine = seenOf(o), my = new Set(madeOf(o).map(y => y[0])), f = String(o.factory || '');
    return list.filter(x => x.id !== o.id && (!f || !x.factory || String(x.factory) === f) && !mine.has(x.id) && !seenOf(x).has(o.id) && madeOf(x).some(y => my.has(y[0])));
  }
  /* ใบที่ค้างไว้ (ร่าง/ตีกลับ) แต่กระจกขนาดเดียวกันเข้าสต็อกมาแล้วจากใบอื่น หลังจากที่ใบนี้คิดไว้ = ของน่าจะพอแล้ว */
  function lateIn(o) {
    const at = Date.parse((((o && o.stock_snapshot) || [])[0] || {}).at || ''); if (!at || !isAuto(o)) return [];
    return clash(o, orders.filter(x => x.status === 'รับของแล้ว' && Date.parse(x.received_at || '') > at));
  }
  const late = o => isAuto(o) ? clash(o, coming().filter(x => P.WAIT_STATES.indexOf(x.status) >= 0)) : [];      // ใบกรอกเอง = ไม่รู้ว่านับอะไรไปแล้ว ไม่เดา
  const lateNames = l => l.map(x => x.id + ' (' + x.status + ' · ' + baht(x.total_satang) + ' บาท)').join(', ');
  /* ใบนี้คิดไว้ก่อน แต่ตอนนี้ของในคลังพอแล้ว (นับเจอ/ตัดเอง/รับเข้า) — ดูเฉพาะรายการที่ตอนคิดยังขาด · คืน {n พอแล้ว, m ทั้งหมด} */
  function enough(o) {
    if (!isAuto(o) || !data) return null;
    const mk = new Map(madeOf(o)), self = P.WAIT_STATES.indexOf(o.status) >= 0 && !isIn(o) && o.id !== ordEditId; let n = 0, m = 0;
    (o.stock_snapshot || []).forEach(s => {
      const k = s && s.piece_id + '|' + s.color, c = s && s.auto === true && !s.typed && mk.has(k) && Number(s.onhand) < Number(s.min) && cellOf(s.piece_id, s.color); if (!c) return;
      m++; if (c.have - (self ? mk.get(k) : 0) >= c.min) n++;
    });
    return n >= 2 && n * 100 >= m * 15 ? { n, m, at: (o.stock_snapshot[0] || {}).at || '' } : null;
  }
  const enoughTxt = x => 'ใบนี้คิดจากสต็อก' + (x.at ? 'วันที่ ' + bkkDate(x.at) : 'ก่อนหน้านี้') + ' แต่ตอนนี้ ' + x.n + ' จาก ' + x.m + ' รายการที่เคยขาด มีพอแล้ว';
  async function lateText(o) {                      // ต่อท้ายกล่องยืนยันส่ง/อนุมัติ — อ่านรายการใบล่าสุดก่อน (อีกเครื่องอาจเพิ่งสั่ง)
    if (!isAuto(o)) return '';
    try { if (waitKey(await readWait()) !== memWait()) await softReload(); } catch (e) {}
    try { if (!data || Date.now() > data.exp) await load(); } catch (e) {}
    const l = late(o), d = lateIn(o), x = d.length ? null : enough(o);
    return (x ? '\n\n⚠️ ' + enoughTxt(x) + ' — ถ้าไม่ได้ตั้งใจสั่งเพิ่ม ให้กดยกเลิก แล้วเปิดใบนี้ ✏️ แก้ กด 🧮 คิดใหม่ก่อน' : '') + (d.length ? '\n\n⛔ ใบนี้คิดไว้ก่อนที่กระจกของใบ ' + d.map(x => x.id).join(', ') + ' จะเข้าสต็อก ของอาจพอแล้ว — ถ้าไม่ได้ตั้งใจสั่งเพิ่ม ให้กดยกเลิก แล้วเปิดใบนี้ ✏️ แก้ กด 🧮 คิดใหม่ก่อน' : '') + (l.length ? '\n\n⛔ ระวังสั่งซ้ำ: ใบนี้คิดตอนที่ยังไม่ได้นับกระจกของใบ ' + lateNames(l) + ' ซึ่งกำลังมาเหมือนกัน — ถ้าไม่ได้ตั้งใจสั่งเพิ่ม ให้กดยกเลิก' : '');
  }
  function lateBar(o) {
    const l = late(o), d = lateIn(o), x = d.length ? null : enough(o);
    return (x ? '<div class="warnbar" style="font-size:15px">⚠️ <b>' + esc(enoughTxt(x)) + '</b> — ถ้าสั่งตามนี้ ของจะเกินที่ควรเก็บ ควรตีกลับให้ 🧮 คิดใหม่ก่อน</div>' : '') + (d.length ? '<div class="redbar" style="font-size:16px"><b>⛔ กระจกของใบ ' + esc(d.map(x => x.id).join(', ')) + ' เข้าสต็อกแล้ว หลังจากที่ใบนี้คิดไว้</b><br><span style="font-size:14px">ของอาจพอแล้ว — ควรตีกลับให้กด ✏️ แก้ แล้ว 🧮 คิดใหม่จากยอดตอนนี้ก่อน</span></div>' : '') + (l.length ? '<div class="redbar" style="font-size:16px"><b>⛔ ระวังสั่งซ้ำกับใบ ' + esc(lateNames(l)) + '</b><br><span style="font-size:14px">ใบนี้คิดตอนที่ยังไม่ได้นับกระจกของใบนั้น — ถ้าอนุมัติทั้งสองใบ จะได้กระจกขนาดเดียวกันเข้ามาสองเท่า</span></div>' : '');
  }
  /* ยอดใช้ต่อรหัสกระจก (ไว้เลือกรหัสตอนรับของเข้า: รหัสที่สินค้าใช้จริงก่อน) · อ่านไม่ได้ = null ใช้วิธีเดิม */
  async function usedByCode() {
    try { const d = data ? data.demand : await readAll('rpc_glass_demand', { p_days: pol().hist_days }); return new Map(d.map(x => [String(x.product_code), Number(x.demand) || 0])); } catch (e) { return null; }
  }

  document.addEventListener('visibilitychange', () => {
    try {
      if (document.visibilityState !== 'visible' || view !== 'order' || !data || !wants()) return;
      if (counting) { const again = () => { if (data) data.old = true; return load().then(redrawBox); }; if (loadP) loadP.then(again); else again(); }
      else if (!loadP && !err && Date.now() > data.exp) load();
    } catch (e) {}
  });

  window.GlassAuto = { wants, on, page, note, head, levels, sig, recalc, settle, fallbackFill, toManual, fromDraft, handAt: () => handAt ? new Date(handAt).toISOString() : '', stale, forget, snapshot, clearMine, piecesNote, stockCard, cellHint, cellClass, syncBar, missOk, isAuto, clearTyped, look, usedByCode, unset, lateText, lateBar,
    cell: (pid, ck) => cell(pid, ck), have: (pid, ck) => { const c = cellOf(pid, ck); return c ? String(c.stock) : ''; }, inc: (pid, ck) => { const c = cellOf(pid, ck); return c ? c.inc : 0; }, rate: (pid, ck) => { const c = cellOf(pid, ck); return c ? c.rate : 0; },
    count, skip, goCount, buy, buyGo, drop, more, addPatterns, addSize, addSizeGo, criteria, preview, resetPolicy, savePolicy, reread, filter, find, fold, showAll };
})();
