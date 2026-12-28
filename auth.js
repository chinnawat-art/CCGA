// Supabase Configuration — โหลดจาก config.js (ถูก gitignore แล้ว)
// ถ้าเปิดหน้าเว็บแล้วไม่ทำงาน ให้ตรวจสอบว่ามีไฟล์ config.js อยู่ในโฟลเดอร์
if (!window.SUPABASE_CONFIG) {
    document.addEventListener('DOMContentLoaded', () => {
        document.body.innerHTML = `
            <div style="font-family:'Kanit',sans-serif;text-align:center;padding:50px;color:white;background:#050811;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;">
                <h2 style="color:#f87171;">⚠️ ไม่พบไฟล์ config.js</h2>
                <p style="color:#94a3b8;margin:20px 0;">กรุณาสร้างไฟล์ <code style="background:#1e293b;padding:4px 8px;border-radius:6px;color:#fbbf24;">config.js</code> โดยคัดลอกจาก <code style="background:#1e293b;padding:4px 8px;border-radius:6px;color:#fbbf24;">config.example.js</code> แล้วใส่ค่า Supabase URL และ KEY ของคุณ</p>
                <p style="color:#64748b;font-size:0.85rem;">ดูวิธีติดตั้งใน README.md</p>
            </div>`;
    });
}

if (window.location.protocol === 'file:') {
    document.addEventListener('DOMContentLoaded', () => {
        const target = document.body || document.querySelector('body');
        if (!target) return;
        target.innerHTML = `
            <div style="font-family:'Kanit',sans-serif;text-align:center;padding:50px;color:white;background:#050811;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;">
                <h2 style="color:#f87171;">⚠️ เปิดหน้าแบบ file:// ไม่รองรับ</h2>
                <p style="color:#fbbf24;margin:12px 0 8px;">กรุณาเปิดผ่าน localhost เท่านั้น</p>
                <p style="color:#94a3b8; margin: 0 0 20px;">รันคำสั่งนี้ในโฟลเดอร์โปรเจกต์แล้วเปิด <strong>http://localhost:8000/login.html</strong></p>
                <code style="background:#1e293b;padding:10px 14px;border-radius:8px;color:#e2e8f0;display:inline-block;">python -m http.server 8000</code>
            </div>`;
    });
}

// กันหน้าค้างบน iPhone: ตอนล็อกจอ/สลับแอป iOS พักหน้าเว็บไว้ คำขอข้อมูลที่ค้างอยู่บางครั้งไม่ตอบกลับเลย
// หน้าเว็บจึงรอไปตลอด (ปุ่มหมุนค้าง ค้นหาไม่ได้) → แก้ 2 ชั้น
//   1) ดึงข้อมูล (อ่านอย่างเดียว): รอเกิน 20 วิ ตัดทิ้ง / กลับมาเปิดจอแล้วตัวที่ค้างตั้งแต่ก่อนพักจอ ตัดทิ้งทันที
//      → ตัวเชื่อมฐานข้อมูลลองดึงใหม่ให้เอง (เฉพาะการอ่าน ปลอดภัย ไม่ซ้ำ)
//   2) บันทึก/ตัดสต็อก (เขียน): ไม่ตัดตอนกลับมาเปิดจอ และรอได้ถึง 60 วิ เพราะอาจบันทึกไปแล้วจริง
//      ถ้าเกินจะแจ้งให้รีเฟรชดูก่อนกดซ้ำ กันตัดสต็อกซ้ำ
// ไม่แตะการอัปโหลดรูป (ไฟล์ใหญ่ใช้เวลานานได้) และไม่แตะเรียลไทม์
const DB_READ_TIMEOUT_MS = 20000;
const DB_WRITE_TIMEOUT_MS = 60000;
const pendingReads = new Set();
let pageHiddenAt = 0;
document.addEventListener('visibilitychange', () => {
    if (document.hidden) { pageHiddenAt = Date.now(); return; }
    if (!pageHiddenAt) return;
    const hiddenAt = pageHiddenAt;
    pageHiddenAt = 0;
    pendingReads.forEach(req => { if (req.startedAt <= hiddenAt) req.abortStale(); });
});
function fetchWithTimeout(input, init = {}) {
    const url = typeof input === 'string' ? input : String((input && input.url) || input || '');
    if (!/\/(rest|auth)\/v1\//.test(url) || typeof AbortController === 'undefined') {
        return fetch(input, init);
    }
    const method = String(init.method || (input && input.method) || 'GET').toUpperCase();
    const isAuth = /\/auth\/v1\//.test(url);
    // ล็อกอิน/ต่ออายุล็อกอิน: ใช้เวลารอแบบการอ่าน แต่ไม่ตัดตอนกลับมาเปิดจอ (ตัดกลางทางอาจทำให้หลุดล็อกอิน)
    const isRead = isAuth || method === 'GET' || method === 'HEAD';
    const ctrl = new AbortController();
    const outer = init.signal;
    if (outer) {
        if (outer.aborted) ctrl.abort();
        else outer.addEventListener('abort', () => ctrl.abort(), { once: true });
    }
    let reason = '';
    const timer = setTimeout(() => { reason = 'timeout'; ctrl.abort(); },
        isRead ? DB_READ_TIMEOUT_MS : DB_WRITE_TIMEOUT_MS);
    const entry = { startedAt: Date.now(), abortStale: () => { reason = 'stale'; ctrl.abort(); } };
    if (isRead && !isAuth) pendingReads.add(entry);
    return fetch(input, { ...init, signal: ctrl.signal })
        .catch(err => {
            if (reason && !(outer && outer.aborted)) {
                throw new Error(isRead
                    ? 'เชื่อมต่อช้าหรือหลุด — ลองใหม่อีกครั้ง'
                    : 'เน็ตช้า ไม่แน่ใจว่าบันทึกสำเร็จหรือยัง — รีเฟรชหน้าดูยอดก่อนกดซ้ำ');
            }
            throw err;
        })
        .finally(() => { clearTimeout(timer); pendingReads.delete(entry); });
}

// Initialize Supabase
let supabaseClient = null;
if (window.supabase && window.SUPABASE_CONFIG) {
    supabaseClient = window.supabase.createClient(window.SUPABASE_CONFIG.URL, window.SUPABASE_CONFIG.KEY, {
        global: { fetch: fetchWithTimeout }
    });
}

const PERMISSION_PAGE_CATALOG = [
    ['index.html', 'บันทึกออเดอร์', '📝'],
    ['dashboard.html', 'แดชบอร์ดออเดอร์', '📊'],
    ['executive_dashboard.html', 'แดชบอร์ดผู้บริหาร', '📈'],
    ['executive_dashboard_money.html', 'แดชบอร์ดผู้บริหาร (เงิน)', '💰'],
    ['stock_value.html', 'มูลค่าสต็อก', '💰'],
    ['cost_center.html', 'ต้นทุน + บิลซื้อ', '🧮'],
    ['overhead.html', 'รายจ่ายประจำโรงงาน', '🏭'],
    ['finance.html', 'สถานะเงินบริษัท', '💼'],
    ['chw_purchase.html', 'ซื้อจากชินวัฒน์', '🤝'],
    ['chw_books.html', 'บัญชีร้านชินวัฒน์', '📒'],
    ['bill_inbox.html', 'ลงบิลซื้อ', '📥'],
    ['sales_dashboard.html', 'สินค้าขายดี', '🏆'],
    ['sales.html', 'ขายหน้าร้าน / ขายส่ง', '🛒'],
    ['production.html', 'ฝ่ายผลิต', '🏭'],
    ['production_history.html', 'ประวัติการผลิต', '🕘'],
    ['material_prep.html', 'จัดเตรียมวัสดุ', '📋'],
    ['parts.html', 'อะไหล่ QC (สต็อกย่อย)', '🔩'],
    ['shipping_labels.html', 'ลาเบลส่งของ', '🚚'],
    ['parcel_watch.html', 'ตามพัสดุ', '📦'],
    ['returns.html', 'ของตีกลับ', '🔄'],
    ['claims.html', 'เคลมหลังส่งของ', '🛠️'],
    ['panels.html', 'สต๊อกบาน', '🪟'],
    ['prebuilt.html', 'ประตูประกอบรอ', '🧰'],
    ['stock_management.html', 'จัดการสต็อก', '📦'],
    ['stock_count.html', 'ตรวจนับสต็อก', '🔢'],
    ['stock_audit.html', 'ตรวจยอดผิดปกติ', '🔎'],
    ['backup_stock.html', 'สต็อกสำรอง', '🗄️'],
    ['bar_stock.html', 'สต็อกเส้น (ตัดขาย/เศษ)', '🧱'],
    ['steel_frame.html', 'โครงเหล็กประตู', '🏗️'],
    ['tools.html', 'เครื่องมือช่าง', '🔧'],
    ['glass_recut.html', 'ตัดกระจกส่วนเกิน', '✂️'],
    ['alu_recut.html', 'ตัดอลูมิเนียมส่วนเกิน', '✂️'],
    ['big_sheet.html', 'ตัดแผ่นใหญ่ 96×72', '📐'],
    ['factory_screen.html', 'จอโรงงานสด', '📺'],
    ['glass_order.html', 'สั่งกระจก', '🧾'],
    ['alu_order.html', 'สั่งตัดอลูมิเนียม', '🪚'],
    ['sku_manage.html', 'จัดการ SKU', '🏷️'],
    ['stock_bom_manage.html', 'จัดการ BOM', '🧩'],
    ['damage_report.html', 'วัสดุเสียหาย', '⚠️'],
    ['attendance.html', 'เวลาทำงาน / วันลา', '⏱'],
    ['payroll.html', 'เงินเดือน', '💵'],
    ['ai_chat.html', 'ผู้ช่วย AI', '💬'],
    ['user_management.html', 'จัดการสมาชิกและสิทธิ์', '🔐']
];
// หมวดของเมนู (เจ้าของขอ 11/12/2569 · แบ่งหัวข้อแบบรูปตัวอย่าง) — หน้าที่ไม่อยู่ในหมวดไหน ไปอยู่ "อื่น ๆ" ท้ายสุด
const PERMISSION_PAGE_GROUPS = [
    ['ภาพรวมผู้บริหาร', ['executive_dashboard.html', 'executive_dashboard_money.html', 'finance.html', 'stock_value.html', 'cost_center.html', 'overhead.html', 'chw_purchase.html', 'chw_books.html', 'dashboard.html', 'sales_dashboard.html', 'factory_screen.html']],
    ['บัญชี & จัดซื้อ', ['bill_inbox.html']],
    ['ขาย & ออเดอร์', ['index.html', 'sales.html', 'shipping_labels.html', 'parcel_watch.html', 'returns.html', 'claims.html']],
    ['ฝ่ายผลิต', ['production.html', 'production_history.html', 'material_prep.html', 'parts.html', 'panels.html', 'prebuilt.html']],
    ['คลังวัสดุ', ['stock_management.html', 'stock_count.html', 'stock_audit.html', 'backup_stock.html', 'bar_stock.html', 'steel_frame.html', 'tools.html', 'damage_report.html']],
    ['ตัด & สั่งวัสดุ', ['glass_recut.html', 'alu_recut.html', 'big_sheet.html', 'glass_order.html', 'alu_order.html']],
    ['พนักงาน', ['attendance.html', 'payroll.html']],
    ['ตั้งค่าระบบ', ['sku_manage.html', 'stock_bom_manage.html', 'ai_chat.html', 'user_management.html']]
];

async function checkAuth() {
    if (!supabaseClient) return;

    const { data: { session } } = await supabaseClient.auth.getSession();
    const pathParts = window.location.pathname.split('/');
    const currentPage = pathParts[pathParts.length - 1] || 'index.html';

    // If on login page, just check if already logged in
    if (currentPage === 'login.html') {
        if (session) {
            redirectBasedOnRole(session.user);
        }
        return;
    }

    // Not logged in -> Redirect to login
    if (!session) {
        window.location.href = 'login.html';
        return;
    }

    // Fetch user role
    const { data: profile, error } = await supabaseClient
        .from('profiles')
        .select('role')
        .eq('id', session.user.id)
        .single();

    if (isShopCustomerError(error)) { await sendToShopApp(); return; }
    if (error || !profile) {
        console.error("Auth Error:", error);
        // Error handling for missing profile
        document.body.innerHTML = `
            <div style="font-family:'Kanit', sans-serif; text-align:center; padding:50px; color:white; background:#050811; min-height:100vh; display:flex; flex-direction:column; align-items:center; justify-content:center;">
                <h2 style="color:#f87171;">⚠️ ไม่พบข้อมูลสิทธิ์การใช้งาน</h2>
                <p style="color:#94a3b8; margin: 20px 0;">ID ของคุณคือ: <code style="background:#1e293b; padding:4px 8px; border-radius:6px; color:#fbbf24;">${session.user.id}</code></p>
                <p style="color:#94a3b8;">กรุณาคัดลอก ID ด้านบนไปเพิ่มในตาราง profiles และกำหนดสิทธิ์ (Admin, Ceo หรือ pdtPerson)</p>
                <button onclick="auth.logout()" style="margin-top:30px; padding:12px 24px; cursor:pointer; background:#1e293b; border:1px solid #334155; color:white; border-radius:12px; font-family:inherit;">
                    🚪 กลับไปหน้า Login
                </button>
            </div>`;
        return;
    }

    const userRole = profile.role;
    window.auth.role = userRole; // Expose role
    let pagePermissions = [];
    if (userRole !== 'Ceo') {
        const { data: permissionRows, error: permissionError } = await supabaseClient
            .from('user_page_permissions')
            .select('page_key, can_access')
            .eq('user_id', session.user.id);

        if (!permissionError) pagePermissions = permissionRows || [];
        else console.error('Unable to load permissions:', permissionError.message);
    }
    window.auth.pagePermissions = pagePermissions;

    // CEO controls explicit page permissions for every non-CEO account.
    initUI(session.user, userRole, pagePermissions);

    const pageAccessPermissions = pagePermissions.filter(item => String(item.page_key || '').endsWith('.html'));
    const customPermission = pageAccessPermissions.find(item => item.page_key === currentPage);
    const isAllowed = userRole === 'Ceo' || customPermission?.can_access === true;

    if (!isAllowed) {
        alert('ขออภัย CEO ยังไม่ได้กำหนดสิทธิ์ให้คุณเข้าถึงหน้านี้');
        redirectBasedOnRole(session.user, userRole, pagePermissions);
        return;
    }

    window.dispatchEvent(new CustomEvent('auth-ready', {
        detail: { role: userRole, permissions: pagePermissions }
    }));

    showGlassRecutAlert(userRole, pagePermissions, currentPage);
    showAluLowAlert(userRole, pagePermissions, currentPage);
    showPrebuiltBuyAlert(userRole, pagePermissions, currentPage);
    showDailyCountAlert(userRole, pagePermissions, currentPage);
    showShopOrderAlert(userRole, pagePermissions, currentPage);
    loadAiChat(currentPage);
}

// 💬 ห้องแชทถามวิธีใช้ระบบ (เจ้าของสั่ง 24/12/2569) — โค้ดอยู่ ai-chat.js · โหลดหลังล็อกอินผ่านแล้วเท่านั้น
// ปุ่มจะโชว์ไหมฐานข้อมูลเป็นคนบอก (ยังไม่เปิดให้พนักงาน = เห็นเฉพาะ CEO)
function loadAiChat(currentPage) {
    if (currentPage === 'factory_screen.html') return;      // จอทีวีโรงงาน ไม่มีคนพิมพ์
    const s = document.createElement('script');
    s.src = 'ai-chat.js?v=20261224-1';
    document.body.appendChild(s);
}

// บัญชีลูกค้าแอปสั่งของ (shop.html · 02/12/2569) ถูกฐานข้อมูลกันไม่ให้อ่านข้อมูล ERP
// → ถ้าลูกค้าเผลอล็อกอินหน้า ERP ให้ออกจากระบบเฉพาะเครื่องนี้ แล้วส่งไปหน้าแอปสั่งของ (ล็อกอินแยกกล่อง)
function isShopCustomerError(err) {
    return !!err && /ใช้ได้เฉพาะแอปสั่งของ/.test(String(err.message || ''));
}
async function sendToShopApp() {
    try { await supabaseClient.auth.signOut({ scope: 'local' }); } catch (e) {}
    window.location.replace('shop.html?from=erp');
}

// ─── 🛍️ ป้ายเตือน "ออเดอร์ออนไลน์รอยืนยัน / สลิปรอตรวจ" (02/12/2569) ───
// ขึ้นเฉพาะบัญชีที่ติ๊ก 🔔 + เข้าหน้าขายได้ (ฐานข้อมูลตรวจซ้ำ · CEO ก็ต้องติ๊กเอง) · ไม่ขึ้นในหน้าขาย (มีตัวเลขบนแท็บแล้ว)
// ถามฐานข้อมูลไม่เกินทุก 2 นาทีต่อแท็บ (เปิดหน้าค้างไว้ก็เช็คเอง) · กด ✕ = ซ่อนจนกว่าจะมีออเดอร์ใหม่/จำนวนเปลี่ยน
async function showShopOrderAlert(role, pagePermissions, currentPage) {
    try {
        if (currentPage === 'sales.html' || currentPage === 'login.html') return;
        const subscribed = pagePermissions.some(p => p.page_key === 'notify_shop_order' && p.can_access === true);
        if (role !== 'Ceo' && !subscribed) return;   // CEO ไม่ได้โหลดรายการสิทธิ์ → ให้ฐานข้อมูลตัดสิน
        if (!window.__ccgaShopAlertTimer) {
            window.__ccgaShopAlertTimer = setInterval(() => {
                if (!document.hidden) showShopOrderAlert(role, pagePermissions, currentPage);
            }, 2 * 60 * 1000);
        }
        const DISMISS = 'ccga.shopOrderAlert.dismissed', CACHE = 'ccga.shopOrderAlert.cache';
        let res = null;
        try {
            const c = JSON.parse(sessionStorage.getItem(CACHE) || 'null');
            if (c && Date.now() - c.t < 2 * 60 * 1000 - 5000) res = c.res;
        } catch (e) {}
        if (!res) {
            const { data, error } = await supabaseClient.rpc('rpc_shop_alert');
            if (error) return;   // ยังไม่ได้ติดตั้งฝั่งฐานข้อมูล หรือเน็ตหลุด → เงียบไว้
            res = data || {};
            try { sessionStorage.setItem(CACHE, JSON.stringify({ t: Date.now(), res: res })); } catch (e) {}
        }
        const old = document.getElementById('shop-order-alert');
        if (!res || res.show !== true) { if (old) old.remove(); return; }
        const sig = [res.pending, res.slips, res.latest].join('|');
        try { if (localStorage.getItem(DISMISS) === sig) { if (old) old.remove(); return; } } catch (e) {}
        if (old && old.dataset.sig === sig) return;
        if (old) old.remove();
        const p = Number(res.pending) || 0, s = Number(res.slips) || 0;
        const bar = document.createElement('div');
        bar.id = 'shop-order-alert';
        bar.dataset.sig = sig;
        bar.setAttribute('role', 'status');
        bar.style.cssText = 'box-sizing:border-box;pointer-events:auto;'
            + 'display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px 14px;padding:10px 14px;border-radius:14px;'
            + 'background:#0e7490;color:#fff;font-family:Kanit,sans-serif;font-size:.92rem;line-height:1.45;text-align:center;box-shadow:0 10px 28px rgba(0,0,0,.35);';
        bar.innerHTML = '<span>🛍️ <b>ออเดอร์ออนไลน์</b> — '
            + (p ? 'รอยืนยัน ' + p.toLocaleString('th-TH') + ' ใบ' : '') + (p && s ? ' · ' : '')
            + (s ? 'สลิปรอตรวจ ' + s.toLocaleString('th-TH') + ' ใบ' : '') + '</span>'
            + '<a href="sales.html#shop" style="background:#fff;color:#0e7490;font-weight:700;padding:5px 12px;border-radius:9px;text-decoration:none;">🛍️ ไปดู</a>'
            + '<button type="button" style="background:transparent;color:#fff;border:1px solid rgba(255,255,255,.6);border-radius:9px;padding:4px 10px;cursor:pointer;font:inherit;">✕ ซ่อน</button>';
        bar.querySelector('button').addEventListener('click', () => {
            try { localStorage.setItem(DISMISS, sig); } catch (e) {}
            bar.remove();
        });
        alertHost().appendChild(bar);
    } catch (e) {
        console.warn('shop order alert:', e);
    }
}

// ─── 🔔 ป้ายเตือน "นับรายวันยังไม่ครบ" (30/11/2569) ───
// ขึ้นเฉพาะบัญชีที่ติ๊ก 🔔 ในหน้าจัดการสมาชิก (ฐานข้อมูลตรวจซ้ำอีกชั้น · CEO ก็ต้องติ๊กเอง)
// ยังไม่มีใครเปิดหน้าตรวจนับวันนี้ = "ยังไม่ได้เริ่ม" · นับครบแล้วป้ายหายเอง
// ถามฐานข้อมูลไม่เกินทุก 10 นาทีต่อแท็บ (หน้าตรวจนับล้างให้ทุกครั้งที่บันทึก) · กด ✕ = ไม่เตือนจนถึงพรุ่งนี้
async function showDailyCountAlert(role, pagePermissions, currentPage) {
    try {
        if (currentPage === 'stock_count.html' || currentPage === 'login.html') return;   // หน้าตรวจนับมีแถบความคืบหน้าของตัวเองแล้ว
        const subscribed = pagePermissions.some(p => p.page_key === 'notify_daily_count' && p.can_access === true);
        if (role !== 'Ceo' && !subscribed) return;   // CEO ไม่ได้โหลดรายการสิทธิ์ → ให้ฐานข้อมูลตัดสิน
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
        const DISMISS = 'ccga.dailyCountAlert.dismissed', CACHE = 'ccga.dailyCountAlert.cache';
        try { if (localStorage.getItem(DISMISS) === today) return; } catch (e) {}
        let res = null;
        try {
            const c = JSON.parse(sessionStorage.getItem(CACHE) || 'null');
            if (c && c.day === today && Date.now() - c.t < 10 * 60 * 1000) res = c.res;
        } catch (e) {}
        if (!res) {
            const { data, error } = await supabaseClient.rpc('rpc_daily_count_alert');
            if (error) return;   // ยังไม่ได้ติดตั้งฝั่งฐานข้อมูล หรือเน็ตหลุด → เงียบไว้
            res = data || {};
            try { sessionStorage.setItem(CACHE, JSON.stringify({ day: today, t: Date.now(), res: res })); } catch (e) {}
        }
        if (!res || res.show !== true) return;
        document.getElementById('daily-count-alert')?.remove();
        const canOpen = role === 'Ceo' || pagePermissions.some(p => p.page_key === 'stock_count.html' && p.can_access === true);
        const bar = document.createElement('div');
        bar.id = 'daily-count-alert';
        bar.setAttribute('role', 'status');
        bar.style.cssText = 'box-sizing:border-box;pointer-events:auto;'
            + 'display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px 14px;padding:10px 14px;border-radius:14px;'
            + 'background:#4338ca;color:#fff;font-family:Kanit,sans-serif;font-size:.92rem;line-height:1.45;text-align:center;box-shadow:0 10px 28px rgba(0,0,0,.35);';
        const total = Number(res.total) || 0, done = Number(res.done) || 0;
        bar.innerHTML = '<span>📅 ' + (res.started
                ? '<b>นับรายวันยังไม่ครบ</b> — นับแล้ว ' + done.toLocaleString('th-TH') + ' / ' + total.toLocaleString('th-TH') + ' รายการ'
                : '<b>วันนี้ยังไม่ได้เริ่มนับรายวัน</b>') + '</span>'
            + (canOpen ? '<a href="stock_count.html" style="background:#fff;color:#4338ca;font-weight:700;padding:5px 12px;border-radius:9px;text-decoration:none;">📋 ไปนับ</a>'
                       : '<span style="opacity:.9;">(บอกคนนับ)</span>')
            + '<button type="button" style="background:transparent;color:#fff;border:1px solid rgba(255,255,255,.6);border-radius:9px;padding:4px 10px;cursor:pointer;font:inherit;">✕ วันนี้ไม่ต้องเตือน</button>';
        bar.querySelector('button').addEventListener('click', () => {
            try { localStorage.setItem(DISMISS, today); } catch (e) {}
            bar.remove();
        });
        alertHost().appendChild(bar);
    } catch (e) {
        console.warn('daily count alert:', e);
    }
}

// ─── 🔔 ป้ายเตือน "วันนี้งานน้อย ควรตัดกระจกส่วนเกิน" ───
// ขึ้นเฉพาะบัญชีที่ติ๊ก 🔔 ในหน้าจัดการสมาชิก (ฐานข้อมูลตรวจซ้ำอีกชั้น · CEO ก็ต้องติ๊กเอง)
// ถามฐานข้อมูลไม่เกินทุก 10 นาทีต่อแท็บ · กด ✕ = ไม่เตือนอีกจนถึงพรุ่งนี้
async function showGlassRecutAlert(role, pagePermissions, currentPage) {
    try {
        if (currentPage === 'glass_recut.html' || currentPage === 'login.html') return;   // หน้าตัดกระจกมีการ์ดของตัวเองแล้ว
        const subscribed = pagePermissions.some(p => p.page_key === 'notify_glass_recut_low' && p.can_access === true);
        if (role !== 'Ceo' && !subscribed) return;   // CEO ไม่ได้โหลดรายการสิทธิ์ → ให้ฐานข้อมูลตัดสิน
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
        const DISMISS = 'ccga.recutAlert.dismissed', CACHE = 'ccga.recutAlert.cache';
        try { if (localStorage.getItem(DISMISS) === today) return; } catch (e) {}
        let res = null;
        try {
            const c = JSON.parse(sessionStorage.getItem(CACHE) || 'null');
            if (c && c.day === today && Date.now() - c.t < 10 * 60 * 1000) res = c.res;
        } catch (e) {}
        if (!res) {
            const { data, error } = await supabaseClient.rpc('rpc_glass_recut_alert');
            if (error) return;   // ยังไม่ได้ติดตั้งฝั่งฐานข้อมูล หรือเน็ตหลุด → เงียบไว้
            res = data || {};
            try { sessionStorage.setItem(CACHE, JSON.stringify({ day: today, t: Date.now(), res: res })); } catch (e) {}
        }
        if (!res || res.show !== true) return;
        document.getElementById('glass-recut-alert')?.remove();
        const canOpen = role === 'Ceo' || pagePermissions.some(p => p.page_key === 'glass_recut.html' && p.can_access === true);
        const bar = document.createElement('div');
        bar.id = 'glass-recut-alert';
        bar.setAttribute('role', 'status');
        bar.style.cssText = 'box-sizing:border-box;pointer-events:auto;'
            + 'display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px 14px;padding:10px 14px;border-radius:14px;'
            + 'background:#15803d;color:#fff;font-family:Kanit,sans-serif;font-size:.92rem;line-height:1.45;text-align:center;box-shadow:0 10px 28px rgba(0,0,0,.35);';
        const pcs = Number(res.pieces) || 0, low = Number(res.low_backlog) || 0;
        bar.innerHTML = '<span>🟢 <b>วันนี้งานน้อย</b> — งานค้างผลิต ' + pcs.toLocaleString('th-TH') + ' ชิ้น (เกณฑ์ ≤ ' + low.toLocaleString('th-TH')
            + ') · ควรตัดกระจกส่วนเกินวันนี้</span>'
            + (canOpen ? '<a href="glass_recut.html" style="background:#fff;color:#15803d;font-weight:700;padding:5px 12px;border-radius:9px;text-decoration:none;">✂️ ไปสร้างใบตัด</a>'
                       : '<span style="opacity:.9;">(บอกคนดูแลตัดกระจก)</span>')
            + '<button type="button" style="background:transparent;color:#fff;border:1px solid rgba(255,255,255,.6);border-radius:9px;padding:4px 10px;cursor:pointer;font:inherit;">✕ วันนี้ไม่ต้องเตือน</button>';
        bar.querySelector('button').addEventListener('click', () => {
            try { localStorage.setItem(DISMISS, today); } catch (e) {}
            bar.remove();
        });
        alertHost().appendChild(bar);
    } catch (e) {
        console.warn('glass recut alert:', e);
    }
}

// กล่องป้ายเตือนรวม (บนสุดของจอ) — ป้ายกระจก + ป้ายอลูมิเนียม เรียงลงมาไม่ทับกัน
function alertHost() {
    let host = document.getElementById('ccga-alert-host');
    if (!host) {
        host = document.createElement('div');
        host.id = 'ccga-alert-host';
        host.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);width:calc(100% - 24px);max-width:760px;'
            + 'display:flex;flex-direction:column;gap:6px;z-index:10000;pointer-events:none;';
        document.body.appendChild(host);
    }
    return host;
}

// ─── 🔔 ป้ายเตือน "อลูมิเนียมบานเลื่อนใกล้หมด" (18/11/2569) ───
// ขึ้นเฉพาะบัญชีที่ติ๊ก 🔔 ในหน้าจัดการสมาชิก (ฐานข้อมูลตรวจซ้ำอีกชั้น · CEO ก็ต้องติ๊กเอง)
// นับรายการที่ (ยอด + ที่สั่งแล้วรอของ) พอใช้ไม่ถึงเกณฑ์ · ถามฐานข้อมูลไม่เกินทุก 10 นาทีต่อแท็บ · กด ✕ = ไม่เตือนจนถึงพรุ่งนี้
async function showAluLowAlert(role, pagePermissions, currentPage) {
    try {
        if (currentPage === 'alu_order.html' || currentPage === 'login.html') return;   // หน้าสั่งตัดมีตัวเลขของตัวเองแล้ว
        const subscribed = pagePermissions.some(p => p.page_key === 'notify_alu_low' && p.can_access === true);
        if (role !== 'Ceo' && !subscribed) return;   // CEO ไม่ได้โหลดรายการสิทธิ์ → ให้ฐานข้อมูลตัดสิน
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
        const DISMISS = 'ccga.aluLowAlert.dismissed', CACHE = 'ccga.aluLowAlert.cache';
        try { if (localStorage.getItem(DISMISS) === today) return; } catch (e) {}
        let res = null;
        try {
            const c = JSON.parse(sessionStorage.getItem(CACHE) || 'null');
            if (c && c.day === today && Date.now() - c.t < 10 * 60 * 1000) res = c.res;
        } catch (e) {}
        if (!res) {
            const { data, error } = await supabaseClient.rpc('rpc_alu_low_alert');
            if (error) return;   // ยังไม่ได้ติดตั้งฝั่งฐานข้อมูล หรือเน็ตหลุด → เงียบไว้
            res = data || {};
            try { sessionStorage.setItem(CACHE, JSON.stringify({ day: today, t: Date.now(), res: res })); } catch (e) {}
        }
        if (!res || res.show !== true) return;
        document.getElementById('alu-low-alert')?.remove();
        const canOpen = role === 'Ceo' || pagePermissions.some(p => p.page_key === 'alu_order.html' && p.can_access === true);
        const bar = document.createElement('div');
        bar.id = 'alu-low-alert';
        bar.setAttribute('role', 'status');
        bar.style.cssText = 'box-sizing:border-box;pointer-events:auto;'
            + 'display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px 14px;padding:10px 14px;border-radius:14px;'
            + 'background:#c2410c;color:#fff;font-family:Kanit,sans-serif;font-size:.92rem;line-height:1.45;text-align:center;box-shadow:0 10px 28px rgba(0,0,0,.35);';
        const n = Number(res.count) || 0, z = Number(res.zero) || 0, d = Number(res.alert_days) || 0;
        bar.innerHTML = '<span>🟠 <b>อลูมิเนียมบานเลื่อนใกล้หมด ' + n.toLocaleString('th-TH') + ' รายการ</b>'
            + (z ? ' (หมดแล้ว ' + z.toLocaleString('th-TH') + ')' : '') + ' — พอใช้ไม่ถึง ' + d.toLocaleString('th-TH') + ' วัน · ควรสั่งตัด</span>'
            + (canOpen ? '<a href="alu_order.html" style="background:#fff;color:#c2410c;font-weight:700;padding:5px 12px;border-radius:9px;text-decoration:none;">🪚 ไปสั่งตัด</a>'
                       : '<span style="opacity:.9;">(บอกคนดูแลสั่งตัด)</span>')
            + '<button type="button" style="background:transparent;color:#fff;border:1px solid rgba(255,255,255,.6);border-radius:9px;padding:4px 10px;cursor:pointer;font:inherit;">✕ วันนี้ไม่ต้องเตือน</button>';
        bar.querySelector('button').addEventListener('click', () => {
            try { localStorage.setItem(DISMISS, today); } catch (e) {}
            bar.remove();
        });
        alertHost().appendChild(bar);
    } catch (e) {
        console.warn('alu low alert:', e);
    }
}

// ─── 🧰 ป้ายเตือน "ของไม่พอทำประตูประกอบรอให้ครบเป้า" (28/12/2569) ───
// ขึ้นให้ CEO + บัญชีที่ติ๊ก 🔔 อลูมิเนียมใกล้หมด · เฉพาะของที่ยังไม่ได้สั่ง (สั่งแล้วป้ายหายเอง) · ถามฐานข้อมูลไม่เกินทุก 10 นาทีต่อแท็บ
async function showPrebuiltBuyAlert(role, pagePermissions, currentPage) {
    try {
        if (currentPage === 'prebuilt.html' || currentPage === 'login.html' || location.hash === '#prebuilt') return;   // หน้า 🧰 มีรายการเต็มอยู่แล้ว / กำลังสั่งตัดตามรายการนั้น
        const can = k => role === 'Ceo' || pagePermissions.some(p => p.page_key === k && p.can_access === true);
        if (!can('notify_alu_low')) return;
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
        const DISMISS = 'ccga.prebuiltBuyAlert.dismissed', CACHE = 'ccga.prebuiltBuyAlert.cache';
        try { if (localStorage.getItem(DISMISS) === today) return; } catch (e) {}
        let res = null;
        try {
            const c = JSON.parse(sessionStorage.getItem(CACHE) || 'null');
            if (c && c.day === today && Date.now() - c.t < 10 * 60 * 1000) res = c.res;
        } catch (e) {}
        if (!res) {
            const { data, error } = await supabaseClient.rpc('rpc_prebuilt_restock_alert');
            // ยังไม่ได้ติดตั้งฝั่งฐานข้อมูล / ฐานช้า → เงียบไว้ และจำไว้ 10 นาทีเหมือนกัน (ไม่ถามซ้ำทุกหน้าที่เปิด)
            res = error ? {} : (data || {});
            try { sessionStorage.setItem(CACHE, JSON.stringify({ day: today, t: Date.now(), res: res })); } catch (e) {}
        }
        if (!res || res.show !== true) return;
        const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const list = (xs, unit, cutName) => (xs || []).slice(0, 3).map(x => esc(String(x.name).replace(cutName, '').trim()) + ' ' + Number(x.n) + ' ' + unit).join(', ')
            + ((xs || []).length > 3 ? ' และอีก ' + (xs.length - 3) + ' ขนาด' : '');
        const c = res.counts || {}, parts = [];
        if ((res.steel || []).length) parts.push('โครงเหล็ก ' + list(res.steel, 'ตัว', 'โครงเหล็กประตู'));
        if ((res.bars || []).length) parts.push('ซื้อเส้นเต็ม ' + list(res.bars, 'เส้น', ''));
        if (Number(c.cut)) parts.push('สั่งตัดอลูมิเนียม ' + Number(c.cut) + ' ขนาด');
        if ((res.buy || []).length) parts.push('อุปกรณ์ ' + list(res.buy, 'ชิ้น', ''));
        const a = (href, text) => '<a href="' + href + '" style="background:#fff;color:#9f1239;font-weight:700;padding:5px 12px;border-radius:9px;text-decoration:none;">' + text + '</a>';
        document.getElementById('prebuilt-buy-alert')?.remove();
        const bar = document.createElement('div');
        bar.id = 'prebuilt-buy-alert';
        bar.setAttribute('role', 'status');
        bar.style.cssText = 'box-sizing:border-box;pointer-events:auto;'
            + 'display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px 12px;padding:10px 14px;border-radius:14px;'
            + 'background:#9f1239;color:#fff;font-family:Kanit,sans-serif;font-size:.92rem;line-height:1.45;text-align:center;box-shadow:0 10px 28px rgba(0,0,0,.35);';
        bar.innerHTML = '<span>🧰 <b>ของไม่พอทำประตูประกอบรอให้ครบ ' + Number(res.total) + ' ชุด</b> (มี ' + Math.min(Number(res.frame) || 0, Number(res.leaf) || 0) + ') — ต้องสั่ง: ' + parts.join(' · ') + '</span>'
            + (can('prebuilt.html') ? a('prebuilt.html', '🧰 ดูรายการ')
               : ((res.steel || []).length && can('steel_frame.html') ? a('steel_frame.html', '🏗️ สั่งโครงเหล็ก') : '')
                 + (Number(c.cut) && can('alu_order.html') ? a('alu_order.html#prebuilt', '🪚 สั่งตัด') : ''))
            + '<button type="button" style="background:transparent;color:#fff;border:1px solid rgba(255,255,255,.6);border-radius:9px;padding:4px 10px;cursor:pointer;font:inherit;">✕ วันนี้ไม่ต้องเตือน</button>';
        bar.querySelector('button').addEventListener('click', () => {
            try { localStorage.setItem(DISMISS, today); } catch (e) {}
            bar.remove();
        });
        alertHost().appendChild(bar);
    } catch (e) {
        console.warn('prebuilt buy alert:', e);
    }
}

function initUI(user, role, pagePermissions = []) {
    // 1. Update User Display Area
    const displayArea = document.getElementById('user-display-area');
    if (displayArea) {
        const roleColors = {
            'Admin': 'var(--primary)',
            'Ceo': 'var(--status-success-text)',
            'pdtPerson': 'var(--status-pending-text)',
            'APRD': 'var(--purple)'
        };

        const color = roleColors[role] || 'var(--muted-strong)';
        
        displayArea.innerHTML = `
            <div style="display:flex;align-items:center;gap:8px;background:var(--surface);padding:7px 12px;border-radius:12px;border:1px solid var(--border-strong);box-shadow:0 4px 12px var(--surface-shadow);font-size:0.85rem;">
                <span style="color:var(--muted-strong);">👤</span>
                <span style="color:var(--text-main);font-weight:600;max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${user.email}">${user.email}</span>
                <span style="width:1px;height:16px;background:var(--border-strong);margin:0 4px;"></span>
                <span style="color: ${color}; font-weight: 600; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.05em;">${role}</span>
            </div>
        `;
    }

    const pageAccessPermissions = pagePermissions.filter(item => String(item.page_key || '').endsWith('.html'));
    if (role !== 'Ceo') {
        const grantedPages = new Set(
            pageAccessPermissions.filter(item => item.can_access).map(item => item.page_key)
        );
        document.querySelectorAll('a[href]').forEach(link => {
            const href = (link.getAttribute('href') || '').split('?')[0].split('#')[0];
            if (href.endsWith('.html') && href !== 'login.html' && !grantedPages.has(href)) {
                link.style.display = 'none';
            }
        });
    }

    document.querySelectorAll('[data-required-permission]').forEach(element => {
        const permissionKey = element.dataset.requiredPermission;
        const allowed = role === 'Ceo' || pagePermissions.some(item =>
            item.page_key === permissionKey && item.can_access === true
        );
        element.hidden = !allowed;
        element.setAttribute('aria-hidden', String(!allowed));
        if ('disabled' in element) element.disabled = !allowed;
    });

    initPermissionNavigation(role, pagePermissions);

    console.log(`UI Initialized for ${user.email} as ${role}`);
}

function initPermissionNavigation(role, pagePermissions = []) {
    document.getElementById('permission-page-navigation')?.remove();
    document.getElementById('permission-side-nav')?.remove();
    document.body.classList.remove('perm-nav-pinned');

    const grantedPages = new Set(
        pagePermissions
            .filter(item => item.can_access === true && String(item.page_key || '').endsWith('.html'))
            .map(item => item.page_key)
    );
    const allowedPages = PERMISSION_PAGE_CATALOG.filter(([pageKey]) =>
        role === 'Ceo' || grantedPages.has(pageKey)
    );
    // ลิงก์ไปแอป Glass Order (แยกแอป เชื่อมยอดกระจกกับ ERP — 26/10/2569)
    // เห็นเฉพาะคนที่ดูสต็อกได้ หรือมีสิทธิ์รับกระจก
    if (!allowedPages.length) return;

    if (!document.getElementById('permission-navigation-styles')) {
        const style = document.createElement('style');
        style.id = 'permission-navigation-styles';
        style.textContent = `
            #permission-page-navigation { position:fixed; right:18px; top:74px; z-index:10000; font-family:'Kanit',sans-serif; }
            #permission-page-navigation .permission-nav-toggle { display:flex; align-items:center; gap:8px; min-height:44px; padding:10px 15px; border:1px solid var(--border-strong,#334155); border-radius:14px; background:var(--surface,#111827); color:var(--text-main,#f8fafc); box-shadow:0 12px 30px rgba(2,6,23,.28); cursor:pointer; font:600 .88rem 'Kanit',sans-serif; }
            #permission-page-navigation .permission-nav-count { display:inline-grid; place-items:center; min-width:24px; height:24px; padding:0 6px; border-radius:99px; background:#2563eb; color:#fff; font-size:.75rem; }
            #permission-page-navigation .permission-nav-panel { position:absolute; right:0; top:52px; width:min(320px,calc(100vw - 28px)); max-height:min(68vh,560px); overflow:auto; padding:10px; border:1px solid var(--border-strong,#334155); border-radius:16px; background:var(--bg-card,var(--surface,#111827)); box-shadow:0 22px 50px rgba(2,6,23,.38); }
            #permission-page-navigation .permission-nav-panel[hidden] { display:none !important; }
            #permission-page-navigation .permission-nav-title { padding:6px 8px 10px; color:var(--muted-strong,#94a3b8); font-size:.76rem; font-weight:600; }
            #permission-page-navigation .permission-nav-link { display:flex; align-items:center; gap:10px; padding:10px 11px; margin:2px 0; border:1px solid transparent; border-radius:11px; color:var(--text-main,#f8fafc); text-decoration:none; font-size:.88rem; }
            #permission-page-navigation .permission-nav-link:hover { background:rgba(59,130,246,.12); border-color:rgba(59,130,246,.3); }
            #permission-page-navigation .permission-nav-link.active { background:#2563eb; border-color:#60a5fa; color:#fff; font-weight:700; }
            #permission-page-navigation .permission-nav-icon { width:24px; text-align:center; }
            #permission-page-navigation .permission-nav-group, #permission-side-nav .permission-nav-group { padding:12px 10px 4px; color:var(--muted-strong,#94a3b8); font-size:.74rem; font-weight:700; letter-spacing:.02em; }
            #permission-page-navigation .permission-nav-title + .permission-nav-pin + .permission-nav-group, #permission-page-navigation .permission-nav-title + .permission-nav-group, #permission-side-nav .permission-side-head + .permission-nav-group { padding-top:2px; }
            .permission-nav-link .permission-nav-label { flex:1 1 auto; min-width:0; }
            @media (max-width:640px) { #permission-page-navigation { top:auto; right:12px; bottom:76px; } #permission-page-navigation .permission-nav-panel { top:auto; bottom:52px; max-height:58vh; } }
            /* เมนูปักค้างด้านซ้าย (จอกว้าง ≥1100px · เจ้าของขอ 11/12/2569) — กด « ซ่อนได้ จำต่อเครื่อง */
            :root { --perm-nav-w:236px; }
            #permission-side-nav { position:fixed; left:0; top:0; bottom:0; width:var(--perm-nav-w); z-index:900; overflow-y:auto; box-sizing:border-box; padding:12px 10px 18px; background:var(--bg-card,var(--surface,#111827)); border-right:1px solid var(--border-strong,#334155); box-shadow:4px 0 18px rgba(2,6,23,.12); font-family:'Kanit',sans-serif; }
            #permission-side-nav[hidden] { display:none !important; }
            #permission-page-navigation .permission-nav-pin[hidden] { display:none !important; }
            #permission-side-nav .permission-side-head { display:flex; align-items:center; justify-content:space-between; gap:6px; padding:2px 4px 8px; }
            #permission-side-nav .permission-nav-title { padding:0; color:var(--muted-strong,#94a3b8); font-size:.76rem; font-weight:600; }
            #permission-side-nav .permission-side-hide { border:1px solid var(--border-strong,#334155); background:transparent; color:var(--text-main,#f8fafc); border-radius:8px; padding:3px 8px; font:600 .74rem 'Kanit',sans-serif; cursor:pointer; white-space:nowrap; }
            #permission-side-nav .permission-nav-link { display:flex; align-items:center; gap:10px; padding:9px 10px 9px 12px; margin:2px 0; border:1px solid transparent; border-radius:12px; color:var(--text-main,#f8fafc); text-decoration:none; font-size:.9rem; line-height:1.3; }
            #permission-side-nav .permission-nav-link:hover { background:rgba(59,130,246,.12); border-color:rgba(59,130,246,.3); }
            #permission-side-nav .permission-nav-link.active { background:#2563eb; border-color:#2563eb; color:#fff; font-weight:700; box-shadow:0 6px 16px rgba(37,99,235,.35); }
            #permission-side-nav .permission-nav-icon { width:22px; flex:0 0 22px; text-align:center; }
            #permission-page-navigation .permission-nav-pin { display:block; width:100%; margin:0 0 6px; padding:8px 10px; border:1px dashed #60a5fa; border-radius:10px; background:transparent; color:var(--text-main,#f8fafc); font:600 .82rem 'Kanit',sans-serif; cursor:pointer; text-align:left; }
            body.perm-nav-pinned { margin-left:var(--perm-nav-w) !important; }
            body.perm-nav-pinned #permission-page-navigation { display:none !important; }
            body.perm-nav-pinned #bar.bar { left:var(--perm-nav-w) !important; }  /* แถบปุ่มติดขอบล่าง หน้า alu_order / big_sheet / glass_recut */
            body.perm-nav-pinned #pwa-install-btn, body.perm-nav-pinned .hm-ui.hm-fab, body.perm-nav-pinned .hm-hint { left:calc(var(--perm-nav-w) + 14px) !important; }
            @media print { #permission-side-nav { display:none !important; } body.perm-nav-pinned { margin-left:0 !important; } }
            /* ตัวเลขงานรอบนเมนู (เจ้าของขอ 11/12/2569): ขาย = ออเดอร์ออนไลน์รอทำ · ฝ่ายผลิต = ใบรอผลิต */
            .permission-nav-link .permission-nav-badge { flex:0 0 auto; margin-left:auto; min-width:26px; height:26px; box-sizing:border-box; padding:0 7px; display:inline-grid; place-items:center; border-radius:99px; background:#fde2e7; color:#be123c; font-size:.78rem; font-weight:700; box-shadow:0 1px 3px rgba(15,23,42,.12); }
            .permission-nav-link.active .permission-nav-badge { background:#fff; color:#1d4ed8; }
            .permission-nav-link .permission-nav-badge.low { background:#ffedd5; color:#c2410c; }
            .permission-nav-link.active .permission-nav-badge.low { background:#fff; color:#c2410c; }
            .permission-nav-link .permission-nav-badge + .permission-nav-badge { margin-left:4px; }
            #permission-page-navigation .permission-nav-alert { display:inline-grid; place-items:center; min-width:24px; height:24px; padding:0 7px; border-radius:99px; background:#dc2626; color:#fff; font-size:.75rem; font-weight:700; }
            #permission-page-navigation .permission-nav-alert[hidden] { display:none; }
            /* 🔑 เปลี่ยนรหัสผ่าน (หมวด "บัญชีของฉัน" ท้ายเมนู · 15/12/2569) — เป็นปุ่ม ไม่ใช่ลิงก์หน้า */
            .permission-nav-link.permission-nav-pw { width:100%; box-sizing:border-box; background:transparent; font-family:'Kanit',sans-serif; cursor:pointer; text-align:left; }
        `;
        document.head.appendChild(style);
    }

    const currentPage = window.location.pathname.split('/').pop() || 'index.html';
    const navigation = document.createElement('nav');
    navigation.id = 'permission-page-navigation';
    navigation.setAttribute('aria-label', 'หน้าที่ CEO อนุญาต');

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'permission-nav-toggle';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.innerHTML = `<span>☰ หน้าที่เข้าถึง</span><span class="permission-nav-count">${allowedPages.length}</span><span class="permission-nav-alert" hidden></span>`;

    const panel = document.createElement('div');
    panel.className = 'permission-nav-panel';
    panel.hidden = true;
    const title = document.createElement('div');
    title.className = 'permission-nav-title';
    title.textContent = 'เมนูตามสิทธิ์ที่ CEO กำหนด';
    panel.appendChild(title);

    const addGroupHead = text => {
        const head = document.createElement('div');
        head.className = 'permission-nav-group';
        head.textContent = text;
        panel.appendChild(head);
    };
    const grouped = new Set(PERMISSION_PAGE_GROUPS.flatMap(([, keys]) => keys));
    const allowedByKey = new Map(allowedPages.map(item => [item[0], item]));
    const ordered = [];
    PERMISSION_PAGE_GROUPS.forEach(([groupName, keys]) => {
        const items = keys.map(k => allowedByKey.get(k)).filter(Boolean);
        if (items.length) ordered.push([groupName, items]);
    });
    const others = allowedPages.filter(([k]) => !grouped.has(k));
    if (others.length) ordered.push(['อื่น ๆ', others]);
    ordered.forEach(([groupName, items]) => {
        addGroupHead(groupName);
        items.forEach(addPageLink);
    });

    function addPageLink([pageKey, label, icon]) {
        const link = document.createElement('a');
        link.href = pageKey;
        link.className = `permission-nav-link${pageKey === currentPage ? ' active' : ''}`;
        link.dataset.page = pageKey;
        if (pageKey === currentPage) link.setAttribute('aria-current', 'page');
        const iconElement = document.createElement('span');
        iconElement.className = 'permission-nav-icon';
        iconElement.textContent = icon;
        const labelElement = document.createElement('span');
        labelElement.className = 'permission-nav-label';
        labelElement.textContent = label;
        link.append(iconElement, labelElement);
        panel.appendChild(link);
    }

    // 🔑 เปลี่ยนรหัสผ่านเอง — ทุกบัญชีเห็น (เจ้าของขอ 15/12/2569) · ไม่ใช่หน้าใหม่ ไม่ต้องติ๊กสิทธิ์ให้ใคร
    addGroupHead('บัญชีของฉัน');
    const pwButton = document.createElement('button');
    pwButton.type = 'button';
    pwButton.className = 'permission-nav-link permission-nav-pw';
    pwButton.dataset.action = 'change-password';
    pwButton.title = 'ตั้งรหัสผ่านใหม่ของบัญชีนี้ (ต้องใส่รหัสตอนนี้ก่อน)';
    pwButton.innerHTML = '<span class="permission-nav-icon">🔑</span><span class="permission-nav-label">เปลี่ยนรหัสผ่าน</span>';
    panel.appendChild(pwButton);

    const closePanel = () => {
        panel.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
    };
    toggle.addEventListener('click', event => {
        event.stopPropagation();
        panel.hidden = !panel.hidden;
        toggle.setAttribute('aria-expanded', String(!panel.hidden));
    });
    panel.addEventListener('click', event => event.stopPropagation());
    document.addEventListener('click', closePanel);
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') closePanel();
    });

    navigation.append(toggle, panel);
    document.body.appendChild(navigation);

    // ── เมนูปักค้างด้านซ้าย (เจ้าของขอ 11/12/2569) ──
    // จอกว้าง ≥1100px = ปักไว้ด้านซ้ายเป็นค่าเริ่ม · กด « ซ่อน = กลับเป็นปุ่ม ☰ แบบเดิม (จำต่อเครื่อง) · มือถือ/จอแคบ = ปุ่ม ☰ เหมือนเดิม
    // จอโรงงาน (ทีวี) ไม่ปัก
    const PIN_KEY = 'ccga_perm_nav_pinned';
    const NO_PIN_PAGES = ['factory_screen.html'];
    const wideScreen = window.matchMedia('(min-width:1100px)');
    const canPinHere = !NO_PIN_PAGES.includes(currentPage);
    const pinPref = () => { try { return localStorage.getItem(PIN_KEY) !== '0'; } catch (_) { return true; } };
    const setPinPref = on => { try { localStorage.setItem(PIN_KEY, on ? '1' : '0'); } catch (_) {} };

    const side = document.createElement('aside');
    side.id = 'permission-side-nav';
    side.setAttribute('aria-label', 'เมนูตามสิทธิ์ (ปักด้านซ้าย)');
    side.hidden = true;
    const head = document.createElement('div');
    head.className = 'permission-side-head';
    const sideTitle = document.createElement('div');
    sideTitle.className = 'permission-nav-title';
    sideTitle.textContent = 'เมนูตามสิทธิ์ที่ CEO กำหนด';
    const hideBtn = document.createElement('button');
    hideBtn.type = 'button';
    hideBtn.className = 'permission-side-hide';
    hideBtn.title = 'ซ่อนเมนูด้านซ้าย (กลับเป็นปุ่ม ☰ หน้าที่เข้าถึง มุมขวาบน)';
    hideBtn.textContent = '« ซ่อน';
    head.append(sideTitle, hideBtn);
    side.appendChild(head);
    panel.querySelectorAll('.permission-nav-group, .permission-nav-link').forEach(el => side.appendChild(el.cloneNode(true)));
    document.body.appendChild(side);
    [panel, side].forEach(host => host.addEventListener('click', event => {
        const btn = event.target.closest('[data-action="change-password"]');
        if (!btn) return;
        event.preventDefault();
        closePanel();
        openChangePassword();
    }));

    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'permission-nav-pin';
    pinBtn.textContent = '📌 ปักเมนูนี้ไว้ด้านซ้ายจอ';
    panel.insertBefore(pinBtn, panel.children[1] || null);

    const applyPin = () => {
        const on = canPinHere && wideScreen.matches && pinPref();
        document.body.classList.toggle('perm-nav-pinned', on);
        side.hidden = !on;
        pinBtn.hidden = !(canPinHere && wideScreen.matches);
        if (on) {
            closePanel();
            const active = side.querySelector('.permission-nav-link.active');
            if (active && active.offsetTop > side.clientHeight - 60) side.scrollTop = active.offsetTop - side.clientHeight / 2;
        }
    };
    hideBtn.addEventListener('click', () => { setPinPref(false); applyPin(); });
    pinBtn.addEventListener('click', event => { event.stopPropagation(); setPinPref(true); applyPin(); });
    if (wideScreen.addEventListener) wideScreen.addEventListener('change', applyPin);
    else if (wideScreen.addListener) wideScreen.addListener(applyPin);
    applyPin();
    refreshMenuBadges();
}

// ─── ตัวเลขงานรอบนเมนูตามสิทธิ์ (เจ้าของขอ 11/12/2569) ───
// ขายหน้าร้าน/ขายส่ง = ออเดอร์ออนไลน์รอยืนยัน + สลิปรอตรวจ · ฝ่ายผลิต = ใบรอผลิตที่บัญชีนี้มองเห็น
// จัดเตรียมวัสดุ = การ์ด ✂️ งานตัดสดที่รอตัด (นับแบบเดียวกับหัวการ์ดในหน้า · เจ้าของขอ 11/12 · menu-badges-fresh-cut-20261211.sql)
// 14/12/2569 เจ้าของขอเพิ่มอีก 11 เมนู (menu-badges-more-20261214.sql · rpc_menu_badges เรียก rpc_menu_badges_more ต่อท้าย) — นับตรงกับตัวเลขในหน้านั้น
// ฐานข้อมูลตัดสินสิทธิ์เอง (rpc_menu_badges · menu-badges-20261211.sql) · ส่งกลับแค่ตัวเลข · ยังไม่รัน SQL ใหม่ = ขึ้นแค่ 3 เมนูเดิม
// เช็คทุก 30 วินาทีขณะเปิดหน้าอยู่ (เจ้าของขอ 11/12 · เดิม 2 นาที) · เปลี่ยนหน้าภายใน 25 วิ ใช้ตัวเลขที่จำไว้ (sessionStorage) · พับจอ = หยุดเช็ค
const MENU_BADGE_PAGES = {
    'sales.html': ['ออเดอร์ออนไลน์รอยืนยัน/สลิปรอตรวจ', 'ใบ'],
    'production.html': ['ใบรอผลิต', 'ใบ'],
    'material_prep.html': ['งานตัดสดค้าง', 'การ์ด'],
    'parts.html': ['ใบรออะไหล่', 'ใบ'],
    'stock_count.html': ['นับรายวันวันนี้ยังไม่นับ', 'รายการ'],
    'stock_audit.html': ['ข้ามตัดตอนเริ่มผลิต ค้างลงยอด', 'รายการ'],
    'damage_report.html': ['วัสดุเสียหายรอจ่ายของ', 'รายการ'],
    'returns.html': ['งานซ่อมค้าง', 'รายการ'],
    'parcel_watch.html': ['พัสดุส่งไม่สำเร็จ ต้องโทรตาม', 'ใบ'],
    'prebuilt.html': ['งานประกอบกำลังทำ', 'ใบ'],
    'glass_recut.html': ['ใบสั่งตัดกระจกรอตัด', 'ใบ'],
    'alu_recut.html': ['ใบสั่งตัดอลูมิเนียมรอตัด', 'ใบ'],
    'big_sheet.html': ['ใบตัดแผ่นใหญ่รอตัด', 'ใบ'],
    'glass_order.html': ['ใบสั่งกระจกรออนุมัติ', 'ใบ'],
    'alu_order.html': ['ใบสั่งตัดที่รอของ', 'ใบ'],
    'bar_stock.html': ['เส้นที่ขายแล้ว รอหยิบให้ลูกค้า / รอเก็บคืน', 'ใบ']
};
function paintMenuBadges(res) {
    let total = 0;
    Object.keys(MENU_BADGE_PAGES).forEach(k => { total += Math.max(0, Number(res && res[k]) || 0); });
    document.querySelectorAll('.permission-nav-link[data-page]').forEach(link => {
        const key = link.dataset.page;
        const n = MENU_BADGE_PAGES[key] ? Math.max(0, Number(res && res[key]) || 0) : 0;
        let badge = link.querySelector('.permission-nav-badge:not(.low)');
        if (!n) { if (badge) badge.remove(); return; }
        if (!badge) { badge = document.createElement('span'); badge.className = 'permission-nav-badge'; link.insertBefore(badge, link.querySelector('.permission-nav-badge.low')); }
        badge.textContent = n > 99 ? '99+' : String(n);
        badge.title = MENU_BADGE_PAGES[key][0] + ' ' + n.toLocaleString('th-TH') + ' ' + MENU_BADGE_PAGES[key][1];
    });
    // ⚠ กระจกแผ่นใหญ่ใกล้หมด ท้ายเมนู 📐 (เจ้าของขอ 21/12/2569 · big-sheet-low-badge-20261221.sql)
    // นับสีหลัก (ใส/เขียว/ชาดำ 96×72) ที่พร้อมใช้ ≤ 5 แผ่น (ยอดสต็อก − จองในใบรอตัด) · ป้ายสีส้มคู่กับตัวเลขใบรอตัด · รวมใน 🔔
    const low = Math.max(0, Number(res && res.big_sheet_low) || 0);
    total += low;
    document.querySelectorAll('.permission-nav-link[data-page="big_sheet.html"]').forEach(link => {
        let b = link.querySelector('.permission-nav-badge.low');
        if (!low) { if (b) b.remove(); return; }
        if (!b) { b = document.createElement('span'); b.className = 'permission-nav-badge low'; link.appendChild(b); }
        b.textContent = '⚠ ' + low;
        b.title = 'กระจกแผ่นใหญ่ใกล้หมด (พร้อมใช้ไม่เกิน 5 แผ่น): ' + String((res && res.big_sheet_low_txt) || '') + ' แผ่น';
    });
    const alert = document.querySelector('#permission-page-navigation .permission-nav-alert');
    if (alert) {
        alert.hidden = !total;
        alert.textContent = total ? '🔔 ' + (total > 99 ? '99+' : total) : '';
        alert.title = total ? 'งานรอรวม ' + total.toLocaleString('th-TH') + ' รายการ' : '';
    }
}
// ─── 🛍️ ป้ายเด้ง + เสียง "เส้นรอหยิบให้ลูกค้า" (เจ้าของสั่ง 24/12/2569 · bar-pick-20261224.sql) ───
// ฐานข้อมูลส่ง bar_pick มากับตัวเลขเมนู เฉพาะบัญชีที่ติ๊ก 🔔 notify_bar_pick + เข้าหน้า 🧱 ได้ (ถามรอบเดียวกับตัวเลขเมนู ไม่ถามเพิ่ม)
// keys = ใบไหน กี่ชิ้น → มีใบใหม่เท่านั้นถึงส่งเสียง (หลายแท็บดังครั้งเดียว) · กดซ่อน = เงียบ 1 ชม. หรือจนกว่าจะมีใบใหม่
const BAR_PICK_HEARD = 'ccga.barPick.heard', BAR_PICK_HIDE = 'ccga.barPick.hide';
function readLocalJson(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } }
function writeLocalJson(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }
function showBarPickAlert(res) {
    const p = res && res.bar_pick, keys = p && Array.isArray(p.keys) ? p.keys : [];
    const old = document.getElementById('bar-pick-alert');
    const heard = readLocalJson(BAR_PICK_HEARD) || [];
    if (!keys.length) { if (old) old.remove(); if (heard.length && res) writeLocalJson(BAR_PICK_HEARD, []); return; }
    if (keys.some(k => heard.indexOf(k) < 0)) playBarPickSound(keys);
    else if (keys.length !== heard.length) writeLocalJson(BAR_PICK_HEARD, keys);   // หยิบไปบ้างแล้ว → จำเท่าที่เหลือ
    if ((window.location.pathname.split('/').pop() || '') === 'bar_stock.html') return;   // หน้านี้มีการ์ดอยู่แล้ว
    const hide = readLocalJson(BAR_PICK_HIDE);
    if (hide && Date.now() - hide.t < 60 * 60 * 1000 && keys.every(k => (hide.keys || []).indexOf(k) >= 0)) { if (old) old.remove(); return; }
    const sig = keys.join('|');
    if (old && old.dataset.sig === sig) return;
    if (old) old.remove();
    const n = Number(p.n) || 0, back = Number(p.back) || 0;
    const bar = document.createElement('div');
    bar.id = 'bar-pick-alert';
    bar.dataset.sig = sig;
    bar.setAttribute('role', 'status');
    bar.style.cssText = 'box-sizing:border-box;pointer-events:auto;'
        + 'display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:8px 14px;padding:12px 14px;border-radius:14px;'
        + 'background:#a21caf;color:#fff;font-family:Kanit,sans-serif;font-size:1rem;line-height:1.45;text-align:center;box-shadow:0 10px 28px rgba(0,0,0,.35);';
    bar.innerHTML = '<span></span><a href="bar_stock.html#/home" style="background:#fff;color:#a21caf;font-weight:700;padding:6px 14px;border-radius:9px;text-decoration:none;">🧱 ไปดูการ์ด</a>'
        + '<button type="button" style="background:transparent;color:#fff;border:1px solid rgba(255,255,255,.6);border-radius:9px;padding:5px 10px;cursor:pointer;font:inherit;">✕ ซ่อน 1 ชม.</button>';
    const head = document.createElement('b');
    head.textContent = '🛍️ ' + (n ? 'เส้นรอหยิบให้ลูกค้า ' + n.toLocaleString('th-TH') + ' ใบ' : '') + (n && back ? ' · ' : '') + (back ? 'ใบยกเลิก ต้องเก็บเส้นคืนที่ ' + back.toLocaleString('th-TH') + ' ใบ' : '');
    bar.firstChild.append(head, p.txt ? ' — ' + p.txt + (n > 1 ? ' และอีก ' + (n - 1).toLocaleString('th-TH') + ' ใบ' : '') : '');   // ชื่อลูกค้ามาจากคนพิมพ์ → ใส่เป็นข้อความล้วน
    bar.querySelector('button').addEventListener('click', () => { writeLocalJson(BAR_PICK_HIDE, { t: Date.now(), keys: keys }); bar.remove(); });
    alertHost().appendChild(bar);
}
// เบราว์เซอร์ห้ามเล่นเสียงจนกว่าจะแตะหน้าจอ 1 ครั้ง → ยังเล่นไม่ได้ก็รอไว้ แตะเมื่อไหร่ดังตอนนั้น
function playBarPickSound(keys) {
    try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        const ctx = window.__ccgaBarPickAudio || (window.__ccgaBarPickAudio = new AC());
        const beep = () => {
            const heard = readLocalJson(BAR_PICK_HEARD) || [];
            if (keys.every(k => heard.indexOf(k) >= 0)) return;   // แท็บอื่นดังไปแล้ว
            writeLocalJson(BAR_PICK_HEARD, keys);
            [0, 0.22, 0.44, 1.0, 1.22, 1.44].forEach((at, i) => {
                const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
                o.type = 'triangle'; o.frequency.value = [659, 784, 988][i % 3];
                g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
                o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + 0.22);
            });
        };
        if (ctx.state === 'running') { beep(); return; }
        if (window.__ccgaBarPickWait) { window.__ccgaBarPickWait = beep; return; }
        window.__ccgaBarPickWait = beep;
        const go = () => ctx.resume().then(() => {
            if (ctx.state !== 'running' || !window.__ccgaBarPickWait) return;
            const f = window.__ccgaBarPickWait; window.__ccgaBarPickWait = null;
            ['pointerdown', 'keydown'].forEach(n => document.removeEventListener(n, go, true));
            f();
        }).catch(() => {});
        ['pointerdown', 'keydown'].forEach(n => document.addEventListener(n, go, true));
        go();
    } catch (e) { console.warn('bar pick sound:', e); }
}
async function refreshMenuBadges() {
    try {
        const wanted = Object.keys(MENU_BADGE_PAGES).some(k => document.querySelector('.permission-nav-link[data-page="' + k + '"]'));
        if (!wanted) return;
        if (!window.__ccgaMenuBadgeTimer) {
            let hiddenAt = Date.now();
            window.__ccgaMenuBadgeTimer = setInterval(() => {
                if (!document.hidden) { refreshMenuBadges(); return; }
                // คนที่ต้องได้ยินเสียงเรียกหยิบเส้น: เปิดแท็บค้างไว้แต่ไปทำอย่างอื่น ก็ยังถามทุก 2 นาที
                const need = (window.auth?.pagePermissions || []).some(p => p.page_key === 'notify_bar_pick' && p.can_access === true);
                if (need && Date.now() - hiddenAt >= 2 * 60 * 1000 - 5000) { hiddenAt = Date.now(); refreshMenuBadges(); }
            }, 30 * 1000);
            document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshMenuBadges(); });
        }
        const CACHE = 'ccga.menuBadges.cache';
        let res = null;
        try {
            const c = JSON.parse(sessionStorage.getItem(CACHE) || 'null');
            if (c && Date.now() - c.t < 25 * 1000) res = c.res;
        } catch (e) {}
        if (!res) {
            const { data, error } = await supabaseClient.rpc('rpc_menu_badges');
            if (error) return;   // ยังไม่ได้รัน SQL หรือเน็ตหลุด → ไม่มีตัวเลข (เมนูใช้ได้ตามเดิม)
            res = data || {};
            try { sessionStorage.setItem(CACHE, JSON.stringify({ t: Date.now(), res: res })); } catch (e) {}
        }
        paintMenuBadges(res);
        showBarPickAlert(res);
        window.dispatchEvent(new CustomEvent('ccga-menu-badges', { detail: res }));   // หน้า 🧱 ใช้โหลดการ์ดใหม่เอง
    } catch (e) {
        console.warn('menu badges:', e);
    }
}

async function redirectBasedOnRole(user, role = null, pagePermissions = null) {
    if (role) {
        const pageAccessPermissions = Array.isArray(pagePermissions)
            ? pagePermissions.filter(item => String(item.page_key || '').endsWith('.html'))
            : [];
        if (role !== 'Ceo') {
            const firstAllowed = pageAccessPermissions.find(item => item.can_access === true);
            if (firstAllowed) window.location.href = firstAllowed.page_key;
            else {
                alert('บัญชีนี้ยังไม่มีสิทธิ์เข้าถึงหน้าใด กรุณาติดต่อ CEO');
                await logout();
            }
            return;
        }
        window.location.href = 'index.html';
        return;

    }

    const { data: profile, error: profileError } = await supabaseClient
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single();
    if (isShopCustomerError(profileError)) { await sendToShopApp(); return; }
    if (!profile) {
        await logout();
        return;
    }

    let permissions = [];
    if (profile.role !== 'Ceo') {
        const { data } = await supabaseClient
            .from('user_page_permissions')
            .select('page_key, can_access')
            .eq('user_id', user.id);
        permissions = data || [];
    }
    await redirectBasedOnRole(user, profile.role, permissions);
}

async function logout() {
    if (supabaseClient) {
        await supabaseClient.auth.signOut();
        window.location.href = 'login.html';
    }
}

function hasPermission(permissionKey) {
    if (!permissionKey) return false;
    if (window.auth?.role === 'Ceo') return true;
    return (window.auth?.pagePermissions || []).some(item =>
        item.page_key === permissionKey && item.can_access === true
    );
}

function canAccessPage(pageKey) {
    if (!pageKey || !String(pageKey).endsWith('.html')) return false;
    return hasPermission(pageKey);
}

// ─── 🔑 เปลี่ยนรหัสผ่านเอง (เจ้าของขอ 15/12/2569 · มูย่าเคยพิมพ์รหัสลงแชท) ───
// ทุกบัญชีเปลี่ยนรหัสตัวเองได้จากเมนู หมวด "บัญชีของฉัน" · ต้องใส่รหัสตอนนี้ก่อน กันคนอื่นแอบเปลี่ยนจากเครื่องที่ล็อกอินค้างไว้
// ขั้นตอน: ① เช็ครหัสตอนนี้ (signInWithPassword — ได้ล็อกอินสด ผ่านด่าน "ต้องล็อกอินไม่นาน" ของ Supabase ด้วย)
//          ② ตั้งรหัสใหม่ (updateUser)
//          ③ ติ๊กไว้ (ค่าเริ่ม) = เครื่องอื่นที่ใช้บัญชีนี้ออกจากระบบ (signOut scope 'others' · เครื่องนี้ไม่หลุด
//             · เครื่องอื่นจะเด้งออกตอนต่ออายุล็อกอิน ภายในไม่เกิน 1 ชม.)
// รหัสใหม่: ≥ 8 ตัว (เท่าตอนสร้างบัญชีในหน้าจัดการสมาชิก) · แป้นอังกฤษเท่านั้น (กันพิมพ์ไทยแล้วเข้าเครื่องอื่นไม่ได้) · ห้ามเว้นวรรคหัวท้าย
// ไม่มีตารางใหม่ ไม่มี SQL — Supabase จดประวัติเปลี่ยนรหัสใน Auth logs เอง · โค้ดนี้ไม่เก็บ ไม่จด ไม่ส่งรหัสไปที่อื่น
const PW_MIN_LENGTH = 8;
let pwModalOpen = false;

function pwCheckInput(cur, nw, again) {
    if (!cur) return 'ใส่รหัสผ่านตอนนี้ก่อน';
    if (!nw) return 'ใส่รหัสผ่านใหม่';
    if (/[^\x20-\x7E]/.test(nw)) return 'รหัสใหม่มีตัวอักษรไทยหรือตัวพิเศษ — เปลี่ยนแป้นเป็นภาษาอังกฤษก่อน (ใช้ได้: a-z A-Z 0-9 และสัญลักษณ์)';
    if (nw !== nw.trim()) return 'รหัสใหม่มีเว้นวรรคข้างหน้าหรือข้างหลัง — ลบออกก่อน';
    if (nw.length < PW_MIN_LENGTH) return 'รหัสใหม่ต้องยาวอย่างน้อย ' + PW_MIN_LENGTH + ' ตัว (ตอนนี้ ' + nw.length + ' ตัว)';
    if (nw !== again) return 'รหัสใหม่ 2 ช่องไม่ตรงกัน — พิมพ์ใหม่ให้เหมือนกัน';
    if (nw === cur) return 'รหัสใหม่ต้องไม่ซ้ำรหัสตอนนี้';
    return '';
}

function pwErrorText(err, step) {
    const code = String((err && err.code) || '');
    const msg = String((err && err.message) || err || '');
    const status = err && err.status;
    if ((err && err.name === 'AuthRetryableFetchError') || status === 0 || /เชื่อมต่อช้า|เน็ตช้า|Failed to fetch|NetworkError|Load failed/i.test(msg)) {
        return step === 'update'
            ? 'เน็ตหลุดตอนบันทึก — ไม่แน่ใจว่าเปลี่ยนสำเร็จหรือยัง · ลองออกจากระบบแล้วเข้าด้วยรหัสใหม่ ถ้าเข้าไม่ได้ให้ใช้รหัสเดิม'
            : 'เน็ตหลุด — ยังไม่ได้เปลี่ยนอะไร ลองกดใหม่อีกครั้ง';
    }
    if (step === 'verify' && (code === 'invalid_credentials' || /invalid login credentials/i.test(msg))) return 'รหัสผ่านตอนนี้ไม่ถูก — ลองพิมพ์ใหม่ (ดูว่าแป้นเป็นภาษาอังกฤษ)';
    if (code === 'same_password' || /should be different/i.test(msg)) return 'รหัสใหม่ต้องไม่ซ้ำรหัสเดิม';
    if (code === 'weak_password' || /weak|easy to guess|pwned|leak/i.test(msg)) return 'รหัสใหม่ง่ายเกินไป หรือเคยหลุดในอินเทอร์เน็ต — ลองรหัสอื่นที่ยาวขึ้น ผสมตัวเลข';
    if (code === 'reauthentication_needed' || /reauthenticat/i.test(msg)) return 'ระบบขอให้ยืนยันตัวตนใหม่ — ออกจากระบบแล้วเข้าใหม่ แล้วค่อยเปลี่ยนรหัส';
    if (status === 429 || code === 'over_request_rate_limit' || /rate limit|too many/i.test(msg)) return 'ลองบ่อยเกินไป — รอสักครู่ (ประมาณ 5 นาที) แล้วลองใหม่';
    if (/at least \d+ characters|password should/i.test(msg)) return 'รหัสใหม่สั้นหรือง่ายเกินที่ระบบกำหนด — ลองรหัสที่ยาวขึ้น';
    return (step === 'update' ? 'ตั้งรหัสใหม่ไม่สำเร็จ: ' : 'เช็ครหัสไม่สำเร็จ: ') + msg;
}

function pwInjectStyles() {
    if (document.getElementById('ccga-pw-styles')) return;
    const style = document.createElement('style');
    style.id = 'ccga-pw-styles';
    style.textContent = `
        #ccga-pw-modal { position:fixed; inset:0; z-index:2147483100; display:flex; align-items:center; justify-content:center; padding:16px; box-sizing:border-box; background:rgba(2,6,23,.55); font-family:'Kanit',sans-serif; }
        #ccga-pw-modal .ccga-pw-box { width:min(430px,100%); max-height:calc(100vh - 32px); overflow:auto; box-sizing:border-box; margin:0; padding:18px 18px 14px; border-radius:16px; background:var(--bg-card,#fff); color:var(--text-main,#111827); border:1px solid var(--border-strong,#cbd5e1); box-shadow:0 24px 60px rgba(2,6,23,.4); }
        #ccga-pw-modal h3 { margin:0 0 4px; font-size:1.15rem; }
        #ccga-pw-modal p { margin:8px 0; line-height:1.5; }
        #ccga-pw-modal .ccga-pw-who { color:var(--muted-strong,#475569); font-size:.85rem; margin-bottom:8px; word-break:break-all; }
        #ccga-pw-modal label { display:block; margin:9px 0; font-size:.92rem; font-weight:600; }
        #ccga-pw-modal label small { font-weight:400; color:var(--muted-strong,#475569); }
        #ccga-pw-modal .ccga-pw-in { display:block; width:100%; box-sizing:border-box; margin-top:4px; padding:10px 12px; font:500 1rem 'Kanit',sans-serif; border:1px solid var(--border-strong,#94a3b8); border-radius:10px; background:var(--surface,#f8fafc); color:var(--text-main,#111827); }
        #ccga-pw-modal .ccga-pw-row { display:flex; gap:8px; align-items:flex-start; font-weight:500; }
        #ccga-pw-modal .ccga-pw-row input { margin:3px 0 0; width:18px; height:18px; flex:0 0 18px; }
        #ccga-pw-modal .ccga-pw-tip { margin:10px 0 4px; padding:8px 10px; border-radius:10px; background:rgba(234,179,8,.16); font-size:.84rem; }
        #ccga-pw-modal .ccga-pw-msg { margin:10px 0 0; padding:9px 11px; border-radius:10px; font-size:.9rem; font-weight:600; }
        #ccga-pw-modal .ccga-pw-msg[hidden] { display:none; }
        #ccga-pw-modal .ccga-pw-msg.err { background:rgba(220,38,38,.13); color:#dc2626; }
        #ccga-pw-modal .ccga-pw-msg.info { background:rgba(37,99,235,.13); color:#2563eb; }
        #ccga-pw-modal .ccga-pw-ok { padding:10px 12px; border-radius:12px; background:rgba(22,163,74,.13); color:var(--status-success-text,#15803d); font-weight:600; }
        #ccga-pw-modal .ccga-pw-actions { display:flex; gap:8px; justify-content:flex-end; margin-top:14px; }
        #ccga-pw-modal .ccga-pw-actions button { min-height:44px; padding:10px 16px; border-radius:12px; border:1px solid var(--border-strong,#94a3b8); background:transparent; color:var(--text-main,#111827); font:600 .95rem 'Kanit',sans-serif; cursor:pointer; }
        #ccga-pw-modal .ccga-pw-actions .ccga-pw-primary { background:#2563eb; border-color:#2563eb; color:#fff; }
        #ccga-pw-modal button:disabled, #ccga-pw-modal input:disabled { opacity:.6; cursor:wait; }
    `;
    document.head.appendChild(style);
}

async function openChangePassword() {
    if (pwModalOpen || !supabaseClient) return;
    pwModalOpen = true;
    pwInjectStyles();
    let email = '';
    try { const { data } = await supabaseClient.auth.getSession(); email = (data && data.session && data.session.user && data.session.user.email) || ''; } catch (_) {}

    const wrap = document.createElement('div');
    wrap.id = 'ccga-pw-modal';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-labelledby', 'ccgaPwTitle');
    wrap.innerHTML = `
        <form class="ccga-pw-box" novalidate>
            <h3 id="ccgaPwTitle">🔑 เปลี่ยนรหัสผ่าน</h3>
            <div class="ccga-pw-who">บัญชี <b data-f="email"></b></div>
            <input type="text" name="username" autocomplete="username" data-f="user" hidden>
            <label>รหัสผ่านตอนนี้<input class="ccga-pw-in" type="password" data-f="cur" autocomplete="current-password"></label>
            <label>รหัสผ่านใหม่ <small>(อย่างน้อย 8 ตัว · แป้นภาษาอังกฤษ)</small><input class="ccga-pw-in" type="password" data-f="nw" autocomplete="new-password"></label>
            <label>พิมพ์รหัสใหม่อีกครั้ง<input class="ccga-pw-in" type="password" data-f="again" autocomplete="new-password"></label>
            <label class="ccga-pw-row"><input type="checkbox" data-f="show"><span>แสดงรหัสที่พิมพ์</span></label>
            <label class="ccga-pw-row"><input type="checkbox" data-f="kick" checked><span>ให้เครื่องอื่นที่ใช้บัญชีนี้ออกจากระบบ <small>(ต้องเข้าใหม่ด้วยรหัสใหม่ · เครื่องนี้ไม่หลุด)</small></span></label>
            <div class="ccga-pw-tip">💡 อย่าบอกรหัสใคร และอย่าพิมพ์รหัสลงแชท / ไลน์ / ChatGPT</div>
            <div class="ccga-pw-msg" data-f="msg" role="alert" hidden></div>
            <div class="ccga-pw-actions">
                <button type="button" data-f="cancel">ยกเลิก</button>
                <button type="submit" data-f="ok" class="ccga-pw-primary">บันทึกรหัสใหม่</button>
            </div>
        </form>`;
    document.body.appendChild(wrap);
    const $f = k => wrap.querySelector('[data-f="' + k + '"]');
    $f('email').textContent = email || '-';
    $f('user').value = email;

    let busy = false;
    const onKey = event => { if (event.key === 'Escape') { event.stopPropagation(); close(); } };
    function close() {
        if (busy) return;
        wrap.remove();
        pwModalOpen = false;
        document.removeEventListener('keydown', onKey, true);
    }
    document.addEventListener('keydown', onKey, true);
    wrap.addEventListener('mousedown', event => { if (event.target === wrap) close(); });
    $f('cancel').addEventListener('click', close);
    $f('show').addEventListener('change', event => {
        ['cur', 'nw', 'again'].forEach(k => { $f(k).type = event.target.checked ? 'text' : 'password'; });
    });
    const say = (text, kind) => {
        const box = $f('msg');
        box.hidden = !text;
        box.className = 'ccga-pw-msg ' + (kind || 'err');
        box.textContent = text || '';
    };
    const setBusy = on => {
        busy = on;
        wrap.querySelectorAll('input, button').forEach(el => { el.disabled = on; });
        $f('ok').textContent = on ? 'กำลังบันทึก...' : 'บันทึกรหัสใหม่';
    };

    wrap.querySelector('form').addEventListener('submit', async event => {
        event.preventDefault();
        if (busy) return;
        const cur = $f('cur').value;
        const nw = $f('nw').value;
        const again = $f('again').value;
        const bad = pwCheckInput(cur, nw, again);
        if (bad) { say(bad); return; }
        let step = 'verify';
        let focusCur = false;
        setBusy(true);
        say('⏳ กำลังเช็ครหัสตอนนี้...', 'info');
        try {
            const { data: s } = await supabaseClient.auth.getSession();
            const who = (s && s.session && s.session.user && s.session.user.email) || '';
            if (!who) { say('หลุดจากระบบแล้ว — รีเฟรชหน้าแล้วเข้าระบบใหม่ก่อน'); return; }
            const verify = await supabaseClient.auth.signInWithPassword({ email: who, password: cur });
            if (verify.error) { say(pwErrorText(verify.error, 'verify')); focusCur = true; return; }
            step = 'update';
            say('⏳ กำลังตั้งรหัสใหม่...', 'info');
            const upd = await supabaseClient.auth.updateUser({ password: nw });
            if (upd.error) { say(pwErrorText(upd.error, 'update')); return; }
            step = 'done';
            let kickLine = '';
            if ($f('kick').checked) {
                let kickErr = null;
                try { kickErr = (await supabaseClient.auth.signOut({ scope: 'others' })).error; } catch (e) { kickErr = e; }
                kickLine = kickErr
                    ? '⚠️ สั่งให้เครื่องอื่นออกจากระบบไม่สำเร็จ — รหัสใหม่ใช้ได้แล้ว แต่เครื่องอื่นที่ค้างล็อกอินอยู่ยังใช้ต่อได้ แจ้ง CEO'
                    : 'เครื่องอื่นที่ใช้บัญชีนี้จะเด้งออกภายในไม่เกิน 1 ชั่วโมง แล้วต้องเข้าใหม่ด้วยรหัสใหม่';
            }
            busy = false;
            const box = wrap.querySelector('form');
            box.innerHTML = '<h3>✅ เปลี่ยนรหัสผ่านแล้ว</h3>'
                + '<div class="ccga-pw-ok">ครั้งหน้าเข้าระบบด้วยรหัสใหม่ · เครื่องนี้ใช้งานต่อได้เลย ไม่ต้องเข้าใหม่</div>'
                + (kickLine ? '<p data-f="kickLine"></p>' : '')
                + '<p style="font-size:.85rem;color:var(--muted-strong,#475569)">ถ้าเบราว์เซอร์ถามว่าจะบันทึกรหัสใหม่ไหม — เครื่องส่วนตัวกดบันทึกได้ · เครื่องส่วนกลางของโรงงานอย่าบันทึก</p>'
                + '<div class="ccga-pw-actions"><button type="button" class="ccga-pw-primary" data-f="close">ปิด</button></div>';
            if (kickLine) box.querySelector('[data-f="kickLine"]').textContent = kickLine;
            box.querySelector('[data-f="close"]').addEventListener('click', close);
            box.querySelector('[data-f="close"]').focus();
        } catch (err) {
            say(pwErrorText(err, step));
        } finally {
            if (step !== 'done') {
                setBusy(false);
                if (focusCur) { $f('cur').focus(); $f('cur').select(); }
            }
        }
    });
    setTimeout(() => { const c = $f('cur'); if (c) c.focus(); }, 30);
}

// Run auth check on load
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', checkAuth);
} else {
    checkAuth();
}

// Export for use in pages
window.auth = {
    supabase: supabaseClient,
    logout: logout,
    hasPermission: hasPermission,
    canAccessPage: canAccessPage,
    changePassword: openChangePassword,
    pageCatalog: PERMISSION_PAGE_CATALOG,
    role: null, // Will be set after checkAuth
    pagePermissions: []
};
