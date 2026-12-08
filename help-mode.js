// ❓ โหมดอธิบายปุ่ม — ตัวกลางใช้ร่วมทุกหน้า (เจ้าของเคาะ 08/12/2569 "ทำเลย เริ่มตามที่เสนอ")
// • แต่ละหน้าโหลดไฟล์คำอธิบายของตัวเอง help-<หน้า>.js ต่อจากไฟล์นี้ → HelpMode.register({ page, title, intro, steps, items })
// • กด ❓ (มุมล่างซ้าย) = เข้าโหมดอธิบาย: ปุ่มที่มีคำอธิบายขึ้นกรอบส้ม · แตะปุ่ม = อ่านคำอธิบาย "ยังไม่กดจริง"
//   ปุ่มดูอย่างเดียว (safe) กด 👉 ใช้ปุ่มนี้เลย ได้ · ❓ อีกครั้ง / ✕ / Esc = ออก
// • ระหว่างอยู่ในโหมดนี้ ปุ่มทุกปุ่มในหน้าถูกกันไว้ (กดพลาดไม่ได้) · ไม่แตะข้อมูล ไม่ยุ่งฐานข้อมูล
// • ตรวจตัวเลือกปุ่ม: เปิดคอนโซลแล้ว HelpMode.check()
(function () {
    'use strict';
    if (window.HelpMode) return;

    const Z = 2147483000;
    // ปุ่มที่มีทุกหน้า (เมนูหน้า · สีจอ · ออกจากระบบ) — หน้าไม่ต้องเขียนซ้ำ
    const COMMON = [
        { sel: '#permission-page-navigation .permission-nav-toggle', name: '📂 เมนูหน้า', does: 'เปิดรายการหน้าที่บัญชีนี้เข้าได้ เพื่อไปหน้าอื่น', safe: true },
        { sel: '#permission-page-navigation .permission-nav-link', name: 'ไปหน้าอื่น', does: 'เปิดหน้านั้นแทนหน้านี้ (ที่พิมพ์ค้างไว้แต่ยังไม่บันทึกจะหาย)', safe: true },
        { sel: '#themeToggleButton, .theme-toggle-button', name: '🌙 โหมดมืด / 🌞 โหมดสว่าง', does: 'สลับสีจอมืด/สว่าง ไม่เปลี่ยนข้อมูล', safe: true },
        { sel: '[onclick^="auth.logout("], [onclick^="signOut("]', name: 'ออกจากระบบ', does: 'ออกจากบัญชีในเครื่องนี้ ต้องล็อกอินใหม่ก่อนใช้งาน' }
    ];
    const INTERACTIVE = 'button, a[href], input, select, textarea, label, summary, [onclick], [role="button"], [data-fc], [data-fcm], [tabindex]:not([tabindex="-1"])';
    const FORM_FIELD = 'input, select, textarea';

    let cfg = null, on = false, fab, bar, barRo = null, pop, sheet, hint, mo, moTimer, active = null;
    let bypass = false, allowEl = null, allowUntil = 0, touch0 = null;
    const marked = new Map();          // ปุ่มบนจอ → คำอธิบาย
    const reCache = new Map();

    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const txt = el => String(el.textContent || el.value || '').replace(/\s+/g, ' ').trim();
    const mine = el => !!(el && el.closest && el.closest('.hm-ui'));
    const mobile = () => window.innerWidth <= 640;
    const items = () => (cfg ? cfg.items : []).concat(COMMON);
    const re = s => {
        if (!reCache.has(s)) { let r = null; try { r = new RegExp(s); } catch (e) { console.warn('HelpMode: text ผิดรูปแบบ', s); } reCache.set(s, r); }
        return reCache.get(s);
    };
    const textOk = (it, el) => !it.text || (re(it.text) ? re(it.text).test(txt(el)) : false);
    const visible = el => !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);

    function matchItem(el) {
        for (const it of items()) {
            let ok = false;
            try { ok = el.matches(it.sel); } catch (e) { ok = false; }
            if (ok && textOk(it, el)) return it;
        }
        return null;
    }

    // ── กรอบส้มบนปุ่มที่มีคำอธิบาย (คำอธิบายแรกที่ตรง = ใช้อันนั้น) ──
    function mark() {
        for (const el of marked.keys()) el.classList.remove('hm-mark');
        marked.clear();
        let n = 0;
        for (const it of items()) {
            let list;
            try { list = document.querySelectorAll(it.sel); } catch (e) { continue; }
            for (const el of list) {
                if (marked.has(el) || mine(el) || !textOk(it, el)) continue;
                marked.set(el, it);
                el.classList.add('hm-mark');
                if (visible(el)) n++;
            }
        }
        if (bar) bar.querySelector('.hm-n').textContent = n ? 'มีคำอธิบาย ' + n + ' ปุ่มบนจอนี้' : 'จอนี้ยังไม่มีปุ่มที่มีคำอธิบาย';
    }
    function unmark() {
        for (const el of marked.keys()) el.classList.remove('hm-mark', 'hm-active');
        marked.clear();
    }
    function watch() {
        mo = new MutationObserver(recs => {
            if (recs.every(r => mine(r.target))) return;
            clearTimeout(moTimer);
            moTimer = setTimeout(mark, 250);
        });
        mo.observe(document.body, { childList: true, subtree: true });
    }

    // ── กันการกดจริงระหว่างอยู่ในโหมดอธิบาย ──
    function disabledAt(x, y) {
        if (x == null || y == null) return null;
        for (const el of marked.keys()) {
            if (!el.disabled) continue;
            const r = el.getBoundingClientRect();
            if (r.width && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return el;
        }
        return null;
    }
    function targetOf(t, x, y) {
        if (!t || !t.closest || mine(t)) return null;
        const dis = disabledAt(x, y);
        if (dis) return dis;
        const mk = t.closest('.hm-mark');
        if (mk) return mk;
        const ia = t.closest(INTERACTIVE);
        if (ia && ia.tagName === 'SUMMARY') return null;   // เปิด/ปิดเมนูพับ = ดูอย่างเดียว ให้กดได้
        return ia;
    }
    const allowed = el => bypass || (allowEl && Date.now() < allowUntil && (el === allowEl || allowEl.contains(el)));
    function guard(e) {
        if (!on) return;
        if (e.type === 'click' && pop && !mine(e.target) && !targetOf(e.target, e.clientX, e.clientY)) { closePop(); return; }
        if (e.type === 'submit') { if (!bypass) { e.preventDefault(); e.stopImmediatePropagation(); } return; }
        const pt = (e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0]) || e;
        const el = targetOf(e.target, pt.clientX, pt.clientY);
        if (!el || allowed(el)) return;
        if (e.type === 'touchstart') { const p = e.touches && e.touches[0]; touch0 = p ? { x: p.clientX, y: p.clientY, el } : null; return; }
        if (e.type === 'touchend') {
            // ช่องกรอก/ตัวเลือก: กันแป้นพิมพ์/รายการเด้งบนมือถือ (เลื่อนจอ = ไม่นับว่าแตะ)
            const p = e.changedTouches && e.changedTouches[0];
            const moved = !touch0 || !p || Math.abs(p.clientX - touch0.x) > 10 || Math.abs(p.clientY - touch0.y) > 10;
            touch0 = null;
            if (moved || !el.matches(FORM_FIELD + ', label')) return;
            e.preventDefault(); e.stopImmediatePropagation();
            show(el);
            return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.type === 'click') show(el);
    }

    // ── กล่องคำอธิบาย ──
    function labelOf(el) {
        return (txt(el) || el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('title') || 'ปุ่มนี้').slice(0, 60);
    }
    function sec(h, v) { return v ? '<div class="hm-sec"><b>' + esc(h) + '</b><div>' + esc(v) + '</div></div>' : ''; }
    function closePop() {
        if (pop) { pop.remove(); pop = null; }
        if (active) { active.classList.remove('hm-active'); active = null; }
    }
    function show(el) {
        closePop();
        let it = matchItem(el);
        if (!it) {   // แตะตัวหนังสือข้างช่องติ๊ก (label) / กรอบที่มีปุ่มข้างใน → ใช้คำอธิบายของช่องนั้น
            const sib = el.nextElementSibling;   // <label>ชื่อ</label><input> (ไม่ได้ผูก for=) → ช่องที่อยู่ถัดไป
            const alt = (el.tagName === 'LABEL' && (el.control || (sib && sib.matches(FORM_FIELD) ? sib : null)))
                || (el.querySelector && el.querySelector('.hm-mark'));
            if (alt) it = matchItem(alt);
        }
        active = el;
        el.classList.add('hm-active');
        pop = document.createElement('div');
        pop.className = 'hm-ui hm-pop' + (mobile() ? ' hm-sheetpos' : '');
        pop.setAttribute('role', 'dialog');
        pop.setAttribute('aria-modal', 'false');
        const act = el.matches(INTERACTIVE);   // กล่องข้อมูล (ไม่ใช่ปุ่ม) = อ่านอย่างเดียว ไม่มี 👉
        pop.innerHTML = (it
            ? '<div class="hm-h">' + esc(it.name) + '</div>'
                + sec('กดแล้วเกิดอะไร', it.does) + sec('ใครกดได้', it.who) + sec('ย้อนได้ไหม', it.undo) + sec('ถ้ากดผิด', it.oops)
                + (el.disabled ? '<div class="hm-dis">⏸ ตอนนี้ปุ่มนี้ยังกดไม่ได้ (สีจาง) — เงื่อนไขยังไม่ครบ หรือบัญชีนี้ไม่มีสิทธิ์</div>' : '')
                + (it.safe ? '<div class="hm-safe">✅ ' + (act ? 'ปุ่มนี้แค่เปลี่ยนสิ่งที่เห็นบนจอ ไม่แก้ข้อมูล' : 'ส่วนนี้แสดงข้อมูลอย่างเดียว') + '</div>' : '')
            : '<div class="hm-h">' + esc(labelOf(el)) + '</div>'
                + '<div class="hm-sec"><div>ปุ่มนี้ยังไม่มีคำอธิบาย — ถ้าไม่แน่ใจว่ากดแล้วเกิดอะไร ให้ถามหัวหน้าก่อนกด</div></div>')
            + '<div class="hm-acts">'
            + (it && it.safe && act && !el.disabled ? '<button type="button" class="hm-b hm-go" data-hm="use">👉 ใช้ปุ่มนี้เลย</button>' : '')
            + '<button type="button" class="hm-b" data-hm="close">ปิด</button></div>';
        document.body.appendChild(pop);
        place(pop, el);
        pop.addEventListener('click', ev => {
            const a = ev.target.closest('[data-hm]')?.dataset.hm;
            if (a === 'close') closePop();
            if (a === 'use') use(el);
        });
    }
    function place(p, el) {
        if (mobile()) {   // มือถือ = แผ่นล่างจอ (CSS) · เลื่อนจอให้ปุ่มที่อ่านอยู่ไม่โดนแผ่นบัง
            const r = el.getBoundingClientRect(), free = window.innerHeight - p.offsetHeight - 10, top0 = (bar ? bar.offsetHeight : 0) + 8;
            if (r.bottom > free) window.scrollBy(0, r.bottom - free);
            else if (r.top < top0) window.scrollBy(0, r.top - top0);
            return;
        }
        const r = el.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
        const top0 = (bar ? bar.offsetHeight : 0) + 8;
        let y = r.bottom + 8;
        if (y + h > window.innerHeight - 8) y = r.top - h - 8;
        if (y < top0) y = Math.max(top0, Math.min(window.innerHeight - h - 8, r.bottom + 8));
        const x = Math.max(8, Math.min(window.innerWidth - w - 8, r.left));
        p.style.left = x + 'px';
        p.style.top = y + 'px';
    }
    // 👉 ใช้ปุ่มนี้เลย (เฉพาะปุ่มดูอย่างเดียว)
    function use(el) {
        closePop();
        if (el.matches(FORM_FIELD)) {
            allowEl = el; allowUntil = Date.now() + 20000;
            el.focus();
            if (el.tagName === 'SELECT' && typeof el.showPicker === 'function') { try { el.showPicker(); } catch (e) { /* บางเครื่องไม่รองรับ */ } }
            el.addEventListener('blur', () => { if (allowEl === el) allowEl = null; }, { once: true });
            return;
        }
        bypass = true;
        try { el.click(); } finally { bypass = false; }
        setTimeout(mark, 300);
    }

    // ── แผ่น "งานหลักของหน้านี้" ──
    function showSteps() {
        closeSteps();
        if (!cfg) return;
        sheet = document.createElement('div');
        sheet.className = 'hm-ui hm-steps-wrap';
        sheet.innerHTML = '<div class="hm-steps" role="dialog" aria-modal="true">'
            + '<div class="hm-h">📖 ' + esc(cfg.title || 'หน้านี้') + '</div>'
            + (cfg.intro ? '<div class="hm-intro">' + esc(cfg.intro) + '</div>' : '')
            + (cfg.steps && cfg.steps.length ? '<div class="hm-sub">งานหลักของหน้านี้</div><ol>' + cfg.steps.map(s => '<li>' + esc(s) + '</li>').join('') + '</ol>' : '')
            + '<div class="hm-tip">แตะปุ่มที่มี <span class="hm-dash">กรอบส้ม</span> เพื่ออ่านว่าปุ่มนั้นทำอะไร — ตอนนี้กดแล้ว<b>ยังไม่ทำงานจริง</b></div>'
            + '<div class="hm-acts"><button type="button" class="hm-b hm-go" data-hm="ok">เข้าใจแล้ว เริ่มดูปุ่ม</button></div></div>';
        document.body.appendChild(sheet);
        sheet.addEventListener('click', ev => {
            if (ev.target === sheet || ev.target.closest('[data-hm="ok"]')) closeSteps();
        });
    }
    function closeSteps() { if (sheet) { sheet.remove(); sheet = null; } }

    // ── เข้า/ออกโหมด ──
    function enter() {
        if (on || !cfg) return;
        on = true;
        hideHint();
        document.documentElement.classList.add('hm-on');
        bar = document.createElement('div');
        bar.className = 'hm-ui hm-bar';
        bar.innerHTML = '<span class="hm-t">❓ โหมดอธิบาย — แตะปุ่มที่มีกรอบส้มเพื่ออ่าน (ยังไม่กดจริง)</span>'
            + '<span class="hm-n"></span>'
            + '<span class="hm-bar-acts"><button type="button" class="hm-b" data-hm="steps">📖 งานหลักหน้านี้</button>'
            + '<button type="button" class="hm-b hm-x" data-hm="exit">✕ ออก</button></span>';
        document.body.appendChild(bar);
        // ดันหน้าลงเท่าความสูงแถบ (แถบสูงขึ้นเมื่อข้อความตัดบรรทัด/หมุนจอ → วัดใหม่เอง)
        const fit = () => { if (bar) document.documentElement.style.setProperty('--hm-bar-h', bar.offsetHeight + 'px'); };
        if (window.ResizeObserver) { barRo = new ResizeObserver(fit); barRo.observe(bar); }
        fit();
        bar.addEventListener('click', ev => {
            const a = ev.target.closest('[data-hm]')?.dataset.hm;
            if (a === 'exit') exit();
            if (a === 'steps') showSteps();
        });
        fab.classList.add('hm-fab-on');
        fab.setAttribute('aria-pressed', 'true');
        mark();
        watch();
        const k = 'hm_steps_' + (cfg.page || location.pathname);
        try { if (!sessionStorage.getItem(k)) { sessionStorage.setItem(k, '1'); showSteps(); } } catch (e) { showSteps(); }
    }
    function exit() {
        if (!on) return;
        on = false;
        closePop(); closeSteps();
        if (mo) { mo.disconnect(); mo = null; }
        clearTimeout(moTimer);
        unmark();
        if (barRo) { barRo.disconnect(); barRo = null; }
        bar?.remove(); bar = null;
        document.documentElement.style.removeProperty('--hm-bar-h');
        allowEl = null;
        document.documentElement.classList.remove('hm-on');
        fab.classList.remove('hm-fab-on');
        fab.setAttribute('aria-pressed', 'false');
    }

    // ── ปุ่ม ❓ มุมล่างซ้าย (ขยับขึ้นเองถ้ามีแถบ/ปุ่มอื่นลอยอยู่ตรงนั้น) ──
    function placeFab() {
        if (!fab) return;
        let bottom = 18;
        for (let i = 0; i < 4; i++) {
            const y = window.innerHeight - bottom - 23;
            const hits = document.elementsFromPoint(37, y).filter(x => x !== document.body && x !== document.documentElement && !mine(x));
            const fixed = hits.filter(x => {
                const r = x.getBoundingClientRect();
                return getComputedStyle(x).position === 'fixed' && r.height < window.innerHeight * 0.5;
            });
            if (!fixed.length) break;
            const top = Math.min(...fixed.map(x => x.getBoundingClientRect().top));
            bottom = Math.max(bottom, window.innerHeight - top + 8);
        }
        fab.style.bottom = bottom + 'px';
    }
    function hideHint() { if (hint) { hint.remove(); hint = null; } }
    function build() {
        if (fab || !cfg || !document.body) return;
        const css = document.createElement('style');
        css.textContent = CSS;
        document.head.appendChild(css);
        fab = document.createElement('button');
        fab.type = 'button';
        fab.className = 'hm-ui hm-fab';
        fab.textContent = '❓';
        fab.title = 'อธิบายปุ่มในหน้านี้';
        fab.setAttribute('aria-label', 'อธิบายปุ่มในหน้านี้');
        fab.setAttribute('aria-pressed', 'false');
        fab.addEventListener('click', () => (on ? exit() : enter()));
        document.body.appendChild(fab);
        placeFab();
        setInterval(() => { if (!document.hidden) placeFab(); }, 2000);
        window.addEventListener('resize', placeFab);
        // ครั้งแรกในเครื่องนี้: ป้ายบอกว่ามีปุ่ม ❓
        try {
            if (!localStorage.getItem('hm_hint_seen')) {
                localStorage.setItem('hm_hint_seen', '1');
                hint = document.createElement('div');
                hint.className = 'hm-ui hm-hint';
                hint.textContent = '❓ กดตรงนี้ เพื่อดูว่าแต่ละปุ่มในหน้านี้ทำอะไร';
                document.body.appendChild(hint);
                hint.style.bottom = (parseInt(fab.style.bottom, 10) + 54) + 'px';
                hint.addEventListener('click', hideHint);
                setTimeout(hideHint, 8000);
            }
        } catch (e) { /* ไม่มีที่เก็บในเครื่อง = ไม่โชว์ป้าย */ }
    }

    ['pointerdown', 'mousedown', 'mouseup', 'click', 'dblclick', 'submit'].forEach(t => document.addEventListener(t, guard, true));
    ['touchstart', 'touchend'].forEach(t => document.addEventListener(t, guard, { capture: true, passive: false }));
    document.addEventListener('keydown', e => {
        if (!on) return;
        if (e.key === 'Escape') { if (pop) closePop(); else if (sheet) closeSteps(); else exit(); }
    }, true);
    window.addEventListener('resize', () => { if (pop && active) place(pop, active); });

    const CSS = `
.hm-ui, .hm-ui * { box-sizing: border-box; font-family: 'Kanit', Tahoma, sans-serif; }
.hm-ui.hm-fab { position: fixed; left: 14px; bottom: 18px; z-index: ${Z}; width: 46px; height: 46px; border-radius: 50%;
  border: 2px solid #f59e0b; background: #fffbeb; color: #92400e; font-size: 22px; line-height: 1; cursor: pointer;
  box-shadow: 0 4px 14px rgba(0,0,0,.22); display: grid; place-items: center; padding: 0; opacity: .94; }
.hm-ui.hm-fab:hover { opacity: 1; transform: scale(1.06); background: #fef3c7; }
.hm-ui.hm-fab.hm-fab-on, .hm-ui.hm-fab.hm-fab-on:hover { background: #f59e0b; color: #fff; border-color: #b45309; }
.hm-hint { position: fixed; left: 14px; z-index: ${Z}; max-width: 240px; background: #1e293b; color: #fff; padding: 9px 12px;
  border-radius: 12px; font-size: 14px; box-shadow: 0 6px 18px rgba(0,0,0,.25); cursor: pointer; }
.hm-bar { position: fixed; top: 0; left: 0; right: 0; z-index: ${Z}; background: #fef3c7; color: #78350f;
  border-bottom: 2px solid #f59e0b; padding: 8px 12px; display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center;
  font-size: 14px; box-shadow: 0 4px 14px rgba(0,0,0,.12); }
.hm-bar .hm-t { font-weight: 700; }
.hm-bar .hm-n { color: #92400e; font-size: 13px; }
.hm-bar .hm-bar-acts { margin-left: auto; display: flex; gap: 6px; }
.hm-on body { margin-top: var(--hm-bar-h, 48px) !important; }
.hm-ui .hm-b, .hm-ui .hm-b:hover { font: inherit; font-size: 14px; padding: 7px 12px; border-radius: 10px; border: 1px solid #d6d3d1; background: #fff;
  color: #1c1917; cursor: pointer; min-height: 38px; }
.hm-ui .hm-b.hm-go, .hm-ui .hm-b.hm-go:hover { background: #f59e0b; border-color: #d97706; color: #fff; font-weight: 700; }
.hm-ui .hm-b.hm-x, .hm-ui .hm-b.hm-x:hover { background: #78350f; border-color: #78350f; color: #fff; }
html.hm-on .hm-mark { outline: 3px dashed #f59e0b !important; outline-offset: 2px !important; cursor: help !important; }
html.hm-on .hm-mark.hm-active, html.hm-on .hm-active { outline: 3px solid #dc2626 !important; outline-offset: 2px !important; }
.hm-pop { position: fixed; z-index: ${Z}; width: min(380px, calc(100vw - 16px)); max-height: 70vh; overflow: auto;
  background: #fff; color: #1c1917; border: 2px solid #f59e0b; border-radius: 14px; padding: 12px 14px;
  box-shadow: 0 12px 32px rgba(0,0,0,.28); font-size: 15px; line-height: 1.5; }
.hm-pop.hm-sheetpos { left: 0; right: 0; bottom: 0; top: auto; width: 100%; max-height: 62vh; border-radius: 16px 16px 0 0;
  border-width: 2px 0 0; padding-bottom: calc(12px + env(safe-area-inset-bottom, 0px)); }
.hm-h { font-weight: 700; font-size: 17px; margin-bottom: 6px; color: #78350f; }
.hm-sec { margin: 6px 0; }
.hm-sec b { display: block; font-size: 12.5px; color: #a16207; font-weight: 600; }
.hm-dis { margin-top: 8px; font-size: 13px; color: #9a3412; background: #fff7ed; border-radius: 8px; padding: 5px 8px; }
html.hm-on .hm-mark:disabled { pointer-events: none !important; }
.hm-safe { margin-top: 8px; font-size: 13px; color: #166534; background: #f0fdf4; border-radius: 8px; padding: 5px 8px; }
.hm-acts { display: flex; gap: 8px; justify-content: flex-end; margin-top: 10px; flex-wrap: wrap; }
.hm-steps-wrap { position: fixed; inset: 0; z-index: ${Z}; background: rgba(15,23,42,.45); display: flex;
  align-items: center; justify-content: center; padding: 12px; }
.hm-steps { background: #fff; color: #1c1917; border-radius: 16px; border: 2px solid #f59e0b; width: min(520px, 100%);
  max-height: 86vh; overflow: auto; padding: 16px 18px; font-size: 15px; line-height: 1.55; box-shadow: 0 16px 40px rgba(0,0,0,.3); }
.hm-steps .hm-intro { margin-bottom: 8px; }
.hm-steps .hm-sub { font-weight: 700; margin-top: 6px; color: #a16207; }
.hm-steps ol { margin: 6px 0 8px; padding-left: 22px; }
.hm-steps li { margin: 4px 0; }
.hm-tip { background: #fffbeb; border-radius: 10px; padding: 8px 10px; font-size: 14px; }
.hm-dash { outline: 2px dashed #f59e0b; outline-offset: 1px; padding: 0 3px; border-radius: 3px; }
@media (max-width: 640px) {
  .hm-steps-wrap { align-items: flex-end; padding: 0; }
  .hm-steps { border-radius: 16px 16px 0 0; width: 100%; max-height: 80vh; border-width: 2px 0 0; }
  .hm-bar { font-size: 13px; }
  .hm-bar .hm-t { flex-basis: 100%; }
}
@media print { .hm-ui { display: none !important; } }
`;

    window.HelpMode = {
        register(c) {
            if (!c || !Array.isArray(c.items)) return;
            if (cfg) { cfg.items = cfg.items.concat(c.items); return; }
            cfg = Object.assign({ steps: [] }, c);
            if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
            else build();
        },
        open: () => enter(),
        close: () => exit(),
        get on() { return on; },
        // ตรวจว่าคำอธิบายแต่ละข้อเจอปุ่มบนจอตอนนี้กี่ปุ่ม (0 = ปุ่มยังไม่ขึ้น หรือตัวเลือกผิด)
        check() {
            return items().map(it => {
                let n = 0, vis = 0, err = null;
                try {
                    document.querySelectorAll(it.sel).forEach(el => {
                        if (mine(el) || !textOk(it, el) || matchItem(el) !== it) return;
                        n++; if (visible(el)) vis++;
                    });
                } catch (e) { err = e.message; }
                return { name: it.name, sel: it.sel, text: it.text || '', found: n, visible: vis, err };
            });
        }
    };
})();
