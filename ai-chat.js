// 💬 ถามระบบ — ห้องแชทถามวิธีใช้ ERP (เจ้าของสั่ง 24/12/2569 · ขั้น 1: AI ตอบจากคู่มืออย่างเดียว ไม่เห็นข้อมูลจริง)
// • auth.js โหลดไฟล์นี้ให้ทุกหน้าหลังล็อกอิน · ปุ่มโชว์เมื่อฐานข้อมูลบอกว่าเปิดใช้ (rpc_ai_chat_boot) — ยังไม่รัน SQL = ไม่มีปุ่ม ไม่มี error
// • คำถามส่งไปที่ Edge Function ชื่อ ai-chat (กุญแจ AI อยู่ฝั่งนั้น ไม่อยู่ในหน้าเว็บ)
// • ปุ่มอยู่มุมล่างซ้าย ข้างปุ่ม ❓ · มีหน้าต่างเปิดเต็มจอ = หลบให้ · ไม่ติดไปกับงานพิมพ์
(function () {
    'use strict';
    if (window.AiChat) return;

    const Z = 2147482000, Z_PANEL = 2147483600;     // ปุ่มอยู่ใต้ปุ่ม ❓ (2147483000) · หน้าต่างแชททับทุกอย่าง
    const CONV_KEY = 'ccga_ai_conv', BOOT_KEY = 'ccga_ai_boot';
    const BOOT_MS = 5 * 60000, CONV_MS = 3 * 3600000;
    const cfg = window.SUPABASE_CONFIG || {}, sb = window.auth && window.auth.supabase;
    if (!sb || !cfg.URL) return;

    const page = window.location.pathname.split('/').pop() || 'index.html';
    const catalog = (window.auth && window.auth.pageCatalog) || [];
    const pageName = p => { const c = catalog.find(x => x[0] === p); return c ? c[2] + ' ' + c[1] : ''; };
    const canOpen = p => !!(window.auth && window.auth.canAccessPage && window.auth.canAccessPage(p));
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const mobile = () => window.innerWidth <= 640;

    let boot = null, bootAt = 0, uid = '', fab, panel, list, input, sendBtn, leftEl, busy = false, opened = false, loaded = false, conv = null;

    // ── ข้อความ AI → HTML (ตัวหนา · ข้อ 1 2 3 · ขีด) — กันโค้ดแปลกปลอมด้วย esc ก่อนเสมอ ──
    function md(src) {
        const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '$1');
        const out = [];
        let kind = null, start = 1;
        const close = () => { if (kind) { out.push('</' + kind + '>'); kind = null; } };
        String(src || '').replace(/\r/g, '').split('\n').forEach(raw => {
            const line = raw.trim();
            if (!line) { if (kind !== 'ol') close(); return; }
            let m = /^(\d{1,2})[.)]\s+(.*)$/.exec(line);
            if (m) {
                if (kind !== 'ol') { close(); start = Number(m[1]); out.push('<ol start="' + start + '">'); kind = 'ol'; }
                out.push('<li value="' + Number(m[1]) + '">' + inline(m[2]) + '</li>');
                return;
            }
            m = /^[-*•]\s+(.*)$/.exec(line);
            if (m) {
                if (kind === 'ol' && /^\s+/.test(raw)) { out.push('<div class="aic-sub">• ' + inline(m[1]) + '</div>'); return; }   // ขีดย่อยใต้ข้อ
                if (kind !== 'ul') { close(); out.push('<ul>'); kind = 'ul'; }
                out.push('<li>' + inline(m[1]) + '</li>');
                return;
            }
            if (kind === 'ol' && /^\s{2,}/.test(raw)) { out.push('<div class="aic-sub">' + inline(line) + '</div>'); return; }
            close();
            const h = /^#{1,4}\s+(.*)$/.exec(line);
            out.push(h ? '<p><b>' + inline(h[1]) + '</b></p>' : '<p' + (/^⚠️/.test(line) ? ' class="aic-warn"' : '') + '>' + inline(line) + '</p>');
        });
        close();
        return out.join('');
    }

    // ── ห้องสนทนา: เปลี่ยนหน้าแล้วคุยต่อได้ (3 ชั่วโมง) ──
    function newConv() {
        conv = { id: crypto.randomUUID(), at: Date.now(), uid };
        try { sessionStorage.setItem(CONV_KEY, JSON.stringify(conv)); } catch (e) { /* โหมดส่วนตัว */ }
        return conv;
    }
    function getConv() {
        if (conv && Date.now() - conv.at < CONV_MS) return conv;
        try {
            const c = JSON.parse(sessionStorage.getItem(CONV_KEY) || 'null');
            if (c && c.uid === uid && Date.now() - c.at < CONV_MS) { conv = c; return c; }
        } catch (e) { /* อ่านไม่ได้ = เริ่มใหม่ */ }
        return newConv();
    }

    // ── ปุ่มลอย: ข้าง ๆ ❓ ถ้ามี · หลบแถบปุ่มล่างจอ · ซ่อนเมื่อมีหน้าต่างเต็มจอเปิดอยู่ ──
    function placeFab() {
        if (!fab) return;
        const hm = document.querySelector('.hm-fab');
        const nav = document.body.classList.contains('perm-nav-pinned') ? (document.getElementById('permission-side-nav') || {}).offsetWidth || 0 : 0;
        const left = nav + 14 + (hm ? 54 : 0), x = left + 23;
        let bottom = hm ? (parseInt(hm.style.bottom, 10) || 18) : 18, covered = false;
        for (let i = 0; i < 4; i++) {
            const y = window.innerHeight - bottom - 23;
            const fixed = document.elementsFromPoint(x, y).filter(el => !el.closest('.hm-ui') && getComputedStyle(el).position === 'fixed');
            const tall = fixed.filter(el => el.getBoundingClientRect().height >= window.innerHeight * 0.5);
            if (tall.length) { covered = true; break; }
            if (!fixed.length) break;
            bottom = Math.max(bottom, window.innerHeight - Math.min(...fixed.map(el => el.getBoundingClientRect().top)) + 8);
        }
        fab.style.left = left + 'px';
        fab.style.bottom = bottom + 'px';
        fab.classList.toggle('aic-hide', covered || opened);
        if (panel && !mobile()) panel.style.left = (nav + 14) + 'px'; else if (panel) panel.style.left = '0';
    }

    // ── หน้าต่างแชท ──
    function setLeft(n) { if (leftEl && n != null) leftEl.textContent = 'วันนี้ถามได้อีก ' + n + ' ข้อ'; }
    function scrollEnd() { list.scrollTop = list.scrollHeight; }
    function bubble(cls, html) {
        const el = document.createElement('div');
        el.className = 'aic-msg ' + cls;
        el.innerHTML = html;
        list.appendChild(el);
        return el;
    }
    function hello() {
        const here = pageName(page);
        const chips = [];
        if (here) chips.push('หน้า ' + here + ' ใช้ทำอะไร', 'หน้า ' + here + ' เริ่มทำงานยังไง');
        chips.push('กดปุ่มแล้วขึ้นข้อความเตือน ทำยังไง', 'ไม่เห็นเมนูที่ต้องใช้ ทำยังไง');
        bubble('aic-ai aic-hello', '<p>ถามวิธีใช้ระบบได้เลยครับ พิมพ์เหมือนคุยกัน เช่น “ตัดกระจกผิดขนาด แก้ยังไง”</p>'
            + (boot.ready ? '' : '<p class="aic-warn">ยังไม่ได้ใส่คู่มือให้ AI — ใส่ที่หน้า 💬 ผู้ช่วย AI</p>')
            + '<div class="aic-chips">' + chips.map(c => '<button type="button" class="aic-chip" data-q="' + esc(c) + '">' + esc(c) + '</button>').join('') + '</div>');
    }
    // หน้าที่เกี่ยวกับคำตอบ: โชว์ลิงก์เฉพาะหน้าที่บัญชีนี้เปิดได้ และไม่ใช่หน้าที่อยู่ตอนนี้
    function links(ch) {
        const seen = new Set();
        (ch || []).forEach(c => (c.pages || []).forEach(p => { if (p !== page && canOpen(p) && pageName(p)) seen.add(p); }));
        const a = [...seen].slice(0, 3).map(p => '<a class="aic-link" href="' + esc(p) + '">เปิดหน้า ' + esc(pageName(p)) + '</a>').join('');
        return a ? '<div class="aic-links">' + a + '</div>' : '';
    }
    function footer(el, id, status, ch, rating) {
        const f = document.createElement('div');
        f.className = 'aic-foot';
        f.innerHTML = (status === 'no_answer' ? '<div class="aic-note">📨 จดไว้ให้ผู้ดูแลเติมคู่มือแล้ว</div>' : '') + links(ch)
            + '<div class="aic-rate" data-id="' + id + '"><span>ตรงไหม</span>'
            + '<button type="button" data-r="1" aria-label="ตรง" class="' + (rating === 1 ? 'on' : '') + '">👍</button>'
            + '<button type="button" data-r="-1" aria-label="ไม่ตรง" class="' + (rating === -1 ? 'on' : '') + '">👎</button></div>';
        el.appendChild(f);
    }
    async function rate(btn) {
        const box = btn.closest('.aic-rate'), id = Number(box.dataset.id), r = Number(btn.dataset.r);
        const save = async note => {
            const { error } = await sb.rpc('rpc_ai_chat_rate', { p_id: id, p_rating: r, p_note: note || null });
            if (error) { box.insertAdjacentHTML('beforeend', '<span class="aic-err">บันทึกไม่สำเร็จ — ลองใหม่</span>'); return false; }
            return true;
        };
        box.querySelectorAll('button[data-r]').forEach(b => b.classList.toggle('on', b === btn));
        box.querySelectorAll('.aic-err, .aic-thanks').forEach(x => x.remove());
        if (box.nextElementSibling && box.nextElementSibling.classList.contains('aic-fix')) box.nextElementSibling.remove();
        if (!await save()) return;
        box.insertAdjacentHTML('beforeend', '<span class="aic-thanks">ขอบคุณครับ</span>');
        if (r === 1) return;
        const fix = document.createElement('div');
        fix.className = 'aic-fix';
        fix.innerHTML = '<input type="text" maxlength="300" placeholder="ไม่ตรงตรงไหน (ไม่บังคับ)"><button type="button">ส่ง</button>';
        box.after(fix);
        const field = fix.querySelector('input');
        fix.querySelector('button').addEventListener('click', async () => {
            if (!field.value.trim()) { field.focus(); return; }
            if (await save(field.value.trim())) fix.innerHTML = '<span class="aic-thanks">ส่งให้ผู้ดูแลแล้ว</span>';
        });
    }

    async function restore() {      // เปิดต่อจากหน้าก่อน
        loaded = true;
        const c = getConv();
        const { data, error } = await sb.rpc('rpc_ai_chat_mine', { p_conv: c.id });
        if (error || !Array.isArray(data) || !data.length) return;
        list.querySelectorAll('.aic-hello').forEach(x => x.remove());
        data.forEach(m => {
            bubble('aic-me', esc(m.q));
            const a = bubble('aic-ai', m.a ? md(m.a) : '<p class="aic-dim">(ยังไม่ได้คำตอบ)</p>');
            if (m.a) footer(a, m.id, m.status, m.ch, m.rating);
        });
        scrollEnd();
    }

    async function ask(text) {
        const q = String(text || '').trim();
        if (!q || busy) return;
        busy = true; sendBtn.disabled = true;
        input.value = ''; grow();
        list.querySelectorAll('.aic-hello .aic-chips').forEach(x => x.remove());
        bubble('aic-me', esc(q));
        const el = bubble('aic-ai', '<p class="aic-dim aic-think">กำลังเปิดคู่มือ<i></i><i></i><i></i></p>');
        scrollEnd();
        let full = '', ch = [], done = null, err = '';
        const c = getConv();
        const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 120000);
        const paint = () => {
            const near = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
            el.innerHTML = md(full);
            if (near) scrollEnd();
        };
        const onLine = o => {
            if (o.t === 'start') { setLeft(o.left); boot.left = o.left; remember(); }
            else if (o.t === 'chapters') { ch = o.ch || []; const w = el.querySelector('.aic-think'); if (w && ch.length) w.firstChild.textContent = 'กำลังอ่านเรื่อง ' + ch[0].title; }
            else if (o.t === 'text') { full += o.d; paint(); }
            else if (o.t === 'done') done = o;
            else if (o.t === 'refused' || o.t === 'error') err = o.msg;
        };
        try {
            const { data: { session } } = await sb.auth.getSession();
            if (!session) throw new Error('ล็อกอินหมดอายุ — รีเฟรชหน้าแล้วล็อกอินใหม่');
            const res = await fetch(cfg.URL + '/functions/v1/ai-chat', {
                method: 'POST', signal: ctrl.signal,
                headers: { 'Content-Type': 'application/json', apikey: cfg.KEY, Authorization: 'Bearer ' + session.access_token },
                body: JSON.stringify({ question: q, page, conv: c.id })
            });
            if (!/ndjson/.test(res.headers.get('content-type') || '')) {
                const o = await res.json().catch(() => ({}));
                throw new Error(o.error || (res.status === 404 ? 'ห้องแชทยังไม่พร้อม (ยังไม่ได้ติดตั้งตัวรับคำถาม) — แจ้งผู้ดูแลระบบ' : 'ระบบขัดข้อง — ลองใหม่อีกครั้ง'));
            }
            const rd = res.body.getReader(), dec = new TextDecoder();
            let buf = '';
            for (;;) {
                const { value, done: end } = await rd.read();
                buf += value ? dec.decode(value, { stream: true }) : '';
                let i;
                while ((i = buf.indexOf('\n')) >= 0) { const s = buf.slice(0, i); buf = buf.slice(i + 1); if (s) onLine(JSON.parse(s)); }
                if (end) break;
            }
            if (!done && !err) err = 'การเชื่อมต่อหลุดกลางทาง — ถามใหม่อีกครั้ง';
        } catch (e) {
            err = e.name === 'AbortError' ? 'รอนานเกินไป — ลองถามใหม่'
                : /fetch|network|load failed/i.test(e.message || '') ? 'ต่อเน็ตไม่ได้ — เช็คสัญญาณแล้วถามใหม่' : e.message;
        }
        clearTimeout(timer);
        if (full) paint(); else el.innerHTML = '';
        if (err) el.insertAdjacentHTML('beforeend', '<p class="aic-err">' + esc(err).replace(/\n/g, '<br>') + '</p>' + (full ? '' : '<button type="button" class="aic-chip" data-q="' + esc(q) + '">ถามใหม่อีกครั้ง</button>'));
        if (done) footer(el, done.id, done.missing ? 'no_answer' : 'ok', ch, null);
        scrollEnd();
        busy = false; sendBtn.disabled = false;
        if (!mobile()) input.focus();
    }
    function grow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 120) + 'px'; }

    function open() {
        if (opened) return;
        if (!panel) buildPanel();
        opened = true;
        panel.hidden = false;
        placeFab();
        fab.setAttribute('aria-expanded', 'true');
        if (!loaded) restore();
        if (!mobile()) input.focus();
        scrollEnd();
    }
    function close() {
        opened = false;
        if (panel) panel.hidden = true;
        fab.setAttribute('aria-expanded', 'false');
        placeFab();
        fab.focus();
    }
    function buildPanel() {
        panel = document.createElement('section');
        panel.className = 'hm-ui aic-panel';     // hm-ui = โหมด ❓ ไม่กันปุ่มในนี้
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', 'ถามวิธีใช้ระบบ');
        panel.innerHTML = '<header class="aic-head"><div class="aic-title"><b>💬 ถามวิธีใช้ระบบ</b><span class="aic-left"></span></div>'
            + '<button type="button" class="aic-new" title="ล้างหน้าจอ เริ่มเรื่องใหม่">🧹 เริ่มใหม่</button><button type="button" class="aic-x" aria-label="ปิด">✕</button></header>'
            + (boot.enabled ? '' : '<div class="aic-bar">🔒 ยังไม่เปิดให้พนักงาน — เห็นเฉพาะ CEO · <a href="ai_chat.html">ตั้งค่า</a></div>')
            + '<div class="aic-list" aria-live="polite"></div>'
            + '<div class="aic-ask"><textarea rows="1" maxlength="1000" placeholder="พิมพ์คำถาม…" aria-label="พิมพ์คำถาม"></textarea><button type="button" class="aic-send">ถาม</button></div>'
            + '<div class="aic-tip">AI ตอบจากคู่มือ อาจผิดได้ · คำถามถูกเก็บให้ผู้ดูแลอ่าน · อย่าพิมพ์รหัสผ่านหรือข้อมูลลูกค้า' + (boot.ceo ? ' · <a href="ai_chat.html">ดูคำถามทั้งหมด</a>' : '') + '</div>';
        document.body.appendChild(panel);
        list = panel.querySelector('.aic-list');
        input = panel.querySelector('textarea');
        sendBtn = panel.querySelector('.aic-send');
        leftEl = panel.querySelector('.aic-left');
        setLeft(boot.left);
        hello();
        panel.querySelector('.aic-x').addEventListener('click', close);
        panel.querySelector('.aic-new').addEventListener('click', () => { if (busy) return; newConv(); list.innerHTML = ''; hello(); });
        sendBtn.addEventListener('click', () => ask(input.value));
        input.addEventListener('input', grow);
        // แป้นพิมพ์ในแชทไม่ให้หลุดไปโดนตัวดักปุ่มของหน้า (เช่น เครื่องยิงบาร์โค้ด ปุ่มลัด)
        ['keydown', 'keyup', 'keypress', 'paste'].forEach(t => panel.addEventListener(t, e => {
            e.stopPropagation();
            if (t !== 'keydown') return;
            if (e.key === 'Escape') close();
            else if (e.target === input && e.key === 'Enter' && !e.shiftKey && !e.isComposing && !mobile()) { e.preventDefault(); ask(input.value); }
        }));
        list.addEventListener('click', e => {
            const chip = e.target.closest('.aic-chip'), r = e.target.closest('.aic-rate button[data-r]');
            if (chip) ask(chip.dataset.q); else if (r) rate(r);
        });
    }

    const CSS = `
.aic-fab { position: fixed; left: 14px; bottom: 18px; z-index: ${Z}; width: 46px; height: 46px; padding: 0; border-radius: 50%; border: 2px solid #2563eb;
  background: #2563eb; color: #fff; font: 700 20px/1 'Kanit', sans-serif; cursor: pointer; box-shadow: 0 4px 14px rgba(2,6,23,.28); opacity: .92; display: grid; place-items: center; }
.aic-fab:hover { opacity: 1; background: #1d4ed8; }
.aic-fab.aic-hide { display: none; }
.aic-panel { position: fixed; left: 14px; bottom: 18px; z-index: ${Z_PANEL}; width: 400px; height: min(620px, calc(100vh - 36px)); display: flex; flex-direction: column;
  background: var(--surface, #fff); color: var(--text-main, #0f172a); border: 1px solid var(--border-strong, #cbd5e1); border-radius: 16px; overflow: hidden;
  box-shadow: 0 24px 60px rgba(2,6,23,.35); font: 400 15px/1.55 'Kanit', sans-serif; text-align: left; }
.aic-panel[hidden] { display: none; }
.dark-theme .aic-panel { background: #0f172a; }
.aic-panel * { box-sizing: border-box; }
.aic-panel button { font-family: 'Kanit', sans-serif; cursor: pointer; }
.aic-panel a { color: #2563eb; }
.aic-head { display: flex; align-items: center; gap: 6px; padding: 10px 10px 10px 14px; background: #2563eb; color: #fff; }
.aic-title { flex: 1; min-width: 0; line-height: 1.3; }
.aic-title b { display: block; font-size: 16px; font-weight: 600; color: #fff; }
.aic-left { font-size: 12px; opacity: .9; }
.aic-panel .aic-head button { min-height: 36px; padding: 4px 10px; border: 1px solid rgba(255,255,255,.55); border-radius: 9px; background: transparent; color: #fff; font-size: 13px; }
.aic-panel .aic-head .aic-x { min-width: 40px; font-size: 16px; }
.aic-bar { padding: 7px 14px; background: #fef3c7; color: #78350f; font-size: 13px; }
.aic-list { flex: 1; overflow-y: auto; overscroll-behavior: contain; padding: 14px; display: flex; flex-direction: column; gap: 10px; background: var(--bg-body, #f1f5f9); }
.aic-msg { max-width: 92%; padding: 9px 13px; border-radius: 14px; overflow-wrap: anywhere; }
.aic-me { align-self: flex-end; background: #2563eb; color: #fff; border-bottom-right-radius: 4px; white-space: pre-wrap; }
.aic-ai { align-self: flex-start; background: var(--surface, #fff); color: var(--text-main, #0f172a); border: 1px solid var(--border-strong, #e2e8f0); border-bottom-left-radius: 4px; }
.aic-ai p { margin: 0 0 7px; } .aic-ai p:last-child { margin-bottom: 0; }
.aic-ai ol, .aic-ai ul { margin: 0 0 7px; padding-left: 24px; } .aic-ai li { margin: 3px 0; }
.aic-ai b { font-weight: 600; }
.aic-sub { margin: 2px 0 2px 2px; }
.aic-warn { background: #fef3c7; color: #78350f; border-radius: 8px; padding: 6px 9px; }
.aic-dim { color: var(--muted-strong, #64748b); }
.aic-err { color: #b91c1c; } .dark-theme .aic-err { color: #fca5a5; }
.aic-think i { display: inline-block; width: 5px; height: 5px; margin-left: 4px; border-radius: 50%; background: currentColor; animation: aic-b 1s infinite; }
.aic-think i:nth-child(2) { animation-delay: .15s; } .aic-think i:nth-child(3) { animation-delay: .3s; }
@keyframes aic-b { 0%, 60%, 100% { opacity: .25; } 30% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .aic-think i { animation: none; } }
.aic-chips { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; margin-top: 8px; }
.aic-panel .aic-chip { padding: 7px 12px; border: 1px solid #93c5fd; border-radius: 12px; background: transparent; color: #1d4ed8; font-size: 14px; text-align: left; line-height: 1.4; }
.dark-theme .aic-panel .aic-chip, .dark-theme .aic-panel a { color: #93c5fd; }
.aic-foot { margin-top: 8px; padding-top: 7px; border-top: 1px solid var(--border-strong, #e2e8f0); font-size: 13px; }
.aic-note { color: var(--muted-strong, #64748b); margin-bottom: 5px; }
.aic-links { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-bottom: 5px; }
.aic-rate { display: flex; align-items: center; gap: 6px; color: var(--muted-strong, #64748b); }
.aic-panel .aic-rate button { width: 36px; height: 32px; padding: 0; border: 1px solid var(--border-strong, #cbd5e1); border-radius: 9px; background: transparent; font-size: 15px; }
.aic-panel .aic-rate button.on { background: #dbeafe; border-color: #2563eb; }
.aic-fix { display: flex; gap: 6px; margin-top: 6px; }
.aic-panel .aic-fix input { flex: 1; min-width: 0; height: 36px; padding: 0 10px; border: 1px solid var(--border-strong, #cbd5e1); border-radius: 9px; background: var(--surface, #fff); color: var(--text-main, #0f172a); font: 400 14px 'Kanit', sans-serif; }
.aic-panel .aic-fix button { padding: 0 12px; border: 0; border-radius: 9px; background: #2563eb; color: #fff; font-size: 13px; }
.aic-ask { display: flex; align-items: flex-end; gap: 8px; padding: 10px 12px 6px; border-top: 1px solid var(--border-strong, #e2e8f0); }
.aic-panel .aic-ask textarea { flex: 1; min-width: 0; min-height: 42px; height: 42px; max-height: 120px; resize: none; padding: 9px 12px; border: 1px solid var(--border-strong, #cbd5e1); border-radius: 12px;
  background: var(--surface, #fff); color: var(--text-main, #0f172a); font: 400 16px/1.4 'Kanit', sans-serif; }
.aic-panel .aic-ask .aic-send { height: 42px; padding: 0 18px; border: 0; border-radius: 12px; background: #2563eb; color: #fff; font-size: 15px; font-weight: 600; }
.aic-panel .aic-ask .aic-send:disabled { opacity: .5; cursor: default; }
.aic-tip { padding: 0 12px 9px; font-size: 11.5px; line-height: 1.45; color: var(--muted-strong, #64748b); }
.aic-panel :focus-visible, .aic-fab:focus-visible { outline: 3px solid #93c5fd; outline-offset: 1px; }
@media (max-width: 640px) {
  .aic-panel { left: 0; right: 0; bottom: 0; top: 0; width: 100%; height: 100vh; height: 100dvh; border: 0; border-radius: 0; padding-bottom: env(safe-area-inset-bottom, 0px); padding-top: env(safe-area-inset-top, 0px); }
}
@media print { .aic-fab, .aic-panel { display: none !important; } }`;

    function build() {
        const css = document.createElement('style');
        css.textContent = CSS;
        document.head.appendChild(css);
        fab = document.createElement('button');
        fab.type = 'button';
        fab.className = 'hm-ui aic-fab';
        fab.textContent = '💬';
        fab.title = 'ถามวิธีใช้ระบบ';
        fab.setAttribute('aria-label', 'ถามวิธีใช้ระบบ');
        fab.setAttribute('aria-expanded', 'false');
        fab.addEventListener('click', open);
        document.body.appendChild(fab);
        placeFab();
        setInterval(() => { if (!document.hidden) placeFab(); }, 1500);
        window.addEventListener('resize', placeFab);
    }

    // จำผลไว้ 5 นาที ไม่ต้องถามฐานข้อมูลทุกครั้งที่เปลี่ยนหน้า
    function remember() { try { sessionStorage.setItem(BOOT_KEY, JSON.stringify({ uid, at: bootAt, boot })); } catch (e) { /* จำไม่ได้ก็ถามใหม่ */ } }
    async function init() {
        const { data: { session } } = await sb.auth.getSession();
        if (!session) return;
        uid = session.user.id;
        try {
            const c = JSON.parse(sessionStorage.getItem(BOOT_KEY) || 'null');
            if (c && c.uid === uid && Date.now() - c.at < BOOT_MS) { boot = c.boot; bootAt = c.at; }
        } catch (e) { /* ถามใหม่ */ }
        if (!boot) {
            const { data, error } = await sb.rpc('rpc_ai_chat_boot');
            boot = error ? { show: false } : data;       // ยังไม่ได้รัน SQL / บัญชีไม่มีสิทธิ์ = ไม่มีปุ่ม
            bootAt = Date.now(); remember();
        }
        if (boot && boot.show) build();
    }

    window.AiChat = { open: () => { if (fab) open(); }, forget: () => { try { sessionStorage.removeItem(BOOT_KEY); } catch (e) { /* - */ } }, md };
    init().catch(() => { /* ห้องแชทพังต้องไม่กระทบหน้าอื่น */ });
})();
