// production.js - หน้าฝ่ายผลิตทั้งหมด

// ─── CONFIG ───────────────────────────────
// ใช้ค่าจาก config.js (ถูก gitignored)
const TABLE = 'stock_orders';
const db = window.auth?.supabase
    || (window.supabase && window.SUPABASE_CONFIG
        ? window.supabase.createClient(window.SUPABASE_CONFIG.URL, window.SUPABASE_CONFIG.KEY)
        : null);
if (!db) {
    console.error('Supabase client ไม่ถูกสร้าง. ตรวจสอบว่า auth.js และ config.js โหลดแล้วหรือไม่');
}

// ─── STATE ────────────────────────────────
let allOrders = [];
let activeTab = 'pending'; // 'pending' | 'producing' | 'done'
const pendingStatusUpdates = new Set();
const ordersWithUndispatchedMaterials = new Set(); // order IDs ที่ยังไม่จ่ายวัสดุ
const ordersWithPendingDamaged = new Set(); // order IDs ที่มีวัสดุชำรุดยังไม่ถูกยืนยันจ่าย
let dispatchPollInterval = null; // polling interval สำหรับ file:// protocol

// ─── PRODUCTION STATUSES ──────────────────
const STATUS_PENDING = 'รอดำเนินการ';
const STATUS_PRODUCING = 'กำลังผลิต';
const STATUS_DONE = 'ผลิตสำเร็จแล้ว';          // ฝ่ายผลิตกดแล้ว = รอ QC ตรวจ
const STATUS_QC_DONE = 'ตรวจเสร็จรอจัดส่ง';      // QC ตรวจผ่านแล้ว (ต.ค. 2569)
const PROD_STATUSES = [STATUS_PENDING, STATUS_PRODUCING, STATUS_DONE, STATUS_QC_DONE];
const STATUS_VIEW_PERMISSIONS = {
    [STATUS_PENDING]: 'data_view_production_pending',
    [STATUS_PRODUCING]: 'data_view_production_producing',
    [STATUS_DONE]: 'data_view_production_done',
    // ใช้สิทธิ์ดูเดียวกับแท็บผลิตสำเร็จ คนที่เคยเห็นงานเสร็จจะเห็นแท็บนี้ต่อได้เลย
    [STATUS_QC_DONE]: 'data_view_production_done'
};
const PRODUCTION_SKUS = ['ANWD', 'CMD', 'CMWD', 'D', 'FDD', 'FDWD', 'FXWD', 'LVWD', 'SAWD', 'SLD', 'SLWD'];
const PRODUCTION_SKU_PERMISSION_PREFIX = 'data_view_production_sku_';

function canViewProductionSku(productCode) {
    if (window.auth?.role === 'Ceo') return true;

    const normalizedCode = String(productCode || '').toUpperCase().trim();
    const configuredSkus = PRODUCTION_SKUS.filter(sku =>
        window.auth?.hasPermission?.(`${PRODUCTION_SKU_PERMISSION_PREFIX}${sku}`)
    );

    // Keep legacy behavior until a CEO configures at least one SKU for the user.
    return !configuredSkus.length || configuredSkus.some(sku => normalizedCode.startsWith(sku));
}

function canViewProductionStatus(status) {
    if (window.auth?.role === 'Ceo') return true;
    const permissionKey = STATUS_VIEW_PERMISSIONS[status];
    return Boolean(permissionKey && window.auth?.hasPermission?.(permissionKey));
}

function getViewableProductionStatuses() {
    return PROD_STATUSES.filter(canViewProductionStatus);
}

function selectFirstAllowedTab() {
    const statusByTab = {
        pending: STATUS_PENDING,
        producing: STATUS_PRODUCING,
        done: STATUS_DONE,
        qcdone: STATUS_QC_DONE
    };
    if (canViewProductionStatus(statusByTab[activeTab])) return;
    activeTab = ['pending', 'producing', 'done', 'qcdone'].find(tab =>
        canViewProductionStatus(statusByTab[tab])
    ) || 'pending';
}

function log(msg, type = 'info') {
    const el = document.getElementById('logBar');
    const colorMap = { info: '#94a3b8', success: '#34d399', error: '#f87171', warn: '#fbbf24' };
    if (el) {
        el.innerHTML = `<span style="color:${colorMap[type] || colorMap.info}">[${new Date().toLocaleTimeString()}] ${msg}</span>`;
    }
    console.log(`[${type}] ${msg}`);
    if (['success', 'error', 'warn'].includes(type) || msg.includes('สำเร็จ') || msg.includes('ล้มเหลว')) {
        showToast(msg, type);
    }
}

function showToast(msg, type = 'info') {
    const container = document.getElementById('toastContainer') || createToastContainer();
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    const icon = { success: '✅', error: '❌', info: 'ℹ️', warn: '⚠️' }[type] || 'ℹ️';
    toast.innerHTML = `<span>${icon}</span><span style="font-size:0.88rem;">${msg}</span>`;
    container.appendChild(toast);
    
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(100%)';
        toast.style.transition = 'all 0.3s ease';
        setTimeout(() => toast.remove(), 300);
    }, 3500);
}

function createToastContainer() {
    const div = document.createElement('div');
    div.id = 'toastContainer';
    div.className = 'toast-container';
    document.body.appendChild(div);
    return div;
}

// ─── PRODUCT IMAGE CACHE ────────────────────────────
let productImageCache = {}; // { sku -> image_url }

function openProductImageModal(imageUrl, productName) {
    let modal = document.getElementById('productImageModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'productImageModal';
        modal.style.cssText = `
            position:fixed;top:0;left:0;width:100%;height:100%;
            background:rgba(0,0,0,0.85);display:flex;align-items:center;justify-content:center;
            z-index:9999;cursor:pointer;
            animation:fadeIn 0.2s ease;
        `;
        modal.innerHTML = `
            <style>
                @keyframes fadeIn {
                    from { opacity:0; }
                    to { opacity:1; }
                }
                @keyframes scaleIn {
                    from { transform:scale(0.95);opacity:0; }
                    to { transform:scale(1);opacity:1; }
                }
                #productImageModal .image-container {
                    animation:scaleIn 0.3s ease;
                    position:relative;
                    max-width:90vw;
                    max-height:90vh;
                }
            </style>
            <div class="image-container" onclick="event.stopPropagation();">
                <button onclick="closeProductImageModal()" style="
                    position:absolute;top:-40px;right:0;
                    background:rgba(255,255,255,0.1);border:1px solid rgba(255,255,255,0.3);
                    color:#fff;width:32px;height:32px;border-radius:50%;cursor:pointer;
                    font-size:1.2rem;padding:0;transition:all 0.2s;
                " onmouseover="this.style.background='rgba(239,68,68,0.3)';this.style.borderColor='rgba(239,68,68,0.5)';"
                   onmouseout="this.style.background='rgba(255,255,255,0.1)';this.style.borderColor='rgba(255,255,255,0.3)';">✕</button>
                <img id="modalProductImage" src="" alt="" style="max-width:90vw;max-height:90vh;border-radius:8px;box-shadow:0 20px 60px rgba(0,0,0,0.5);">
                <div style="color:#94a3b8;font-size:0.9rem;margin-top:16px;text-align:center;">
                    <span id="modalProductName"></span>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        modal.addEventListener('click', closeProductImageModal);
    }
    
    document.getElementById('modalProductImage').src = imageUrl;
    document.getElementById('modalProductName').textContent = productName;
    modal.style.display = 'flex';
}

function closeProductImageModal() {
    const modal = document.getElementById('productImageModal');
    if (modal) {
        modal.style.display = 'none';
        document.getElementById('modalProductImage').src = '';
    }
}

async function loadProductImage(sku) {
    const normalizedSku = String(sku || '').trim();
    if (!normalizedSku) return null;
    
    if (productImageCache[normalizedSku] !== undefined) {
        return productImageCache[normalizedSku];
    }
    
    try {
        const { data, error } = await db
            .from('product_images')
            .select('image_url')
            .eq('sku', normalizedSku)
            .maybeSingle();

        if (error) {
            console.error(`Product image lookup error for SKU ${normalizedSku}:`, error);
            productImageCache[normalizedSku] = null;
            return null;
        }

        const imageUrl = data?.image_url || null;
        productImageCache[normalizedSku] = imageUrl;
        return imageUrl;
    } catch (err) {
        console.error(`Product image lookup exception for SKU ${normalizedSku}:`, err);
        return null;
    }
}

// ─── LOAD DATA ────────────────────────────
async function loadData() {
    log('กำลังโหลดข้อมูลจาก Supabase...');
    const selectColumns = 'id,order_date,platform,order_number,production_number,tracking_number,product_code,product_name,product_size,slots,quantity,buyer_name,tracking_status,note,pattern,production_started_at,production_completed_at,payment_time,ship_by_date,aluminum_color,glass_color,screen_type,stock_deducted,qc_checked_at,qc_checked_by,qc_reject_count,qc_last_reject_reason,qc_last_rejected_at,qc_last_rejected_by,panels_used,prebuilt_used,custom_width,custom_height,custom_size_by,custom_size_at,cancel_requested_at,cancel_requested_by,cancel_request_reason';
    const fallbackColumns = 'id,order_date,platform,order_number,production_number,tracking_number,product_code,product_name,product_size,slots,quantity,buyer_name,tracking_status,note,pattern,production_started_at,production_completed_at,aluminum_color,glass_color,screen_type,qc_checked_at,qc_checked_by,qc_reject_count,qc_last_reject_reason,qc_last_rejected_at,qc_last_rejected_by';
    const viewableStatuses = getViewableProductionStatuses();
    try {
        // ดึงให้ครบทุกใบ (เดิมขอทีเดียว ถ้าเกิน 1,000 ใบ ใบใหม่ล่าสุดจะหายจากหน้านี้
        // เพราะเรียงจากเก่าไปใหม่ แล้วฐานข้อมูลตัดท้ายทิ้ง · ต.ค. 2569 อยู่ที่ 926 ใบแล้ว)
        let response = await fetchAllRows(() => db
            .from(TABLE)
            .select(selectColumns)
            .in('tracking_status', viewableStatuses)
            // ไม่กรองเลขพัสดุแล้ว: ทุกสถานะในหน้านี้ต้องเห็นแม้มีเลขพัสดุ (กด 🚚 ส่ง / ย้อนจากผลิตสำเร็จ / QC ตีกลับ /
            // ย้อนกลับพิเศษเป็นรอผลิต หลังได้เลขพัสดุ · 08/12 ใบ 130/8 หายจากแท็บกำลังผลิต แล้วหายจากแท็บรอผลิต)
            .order('order_date', { ascending: true })
            .order('id', { ascending: true }));

        // ฐานข้อมูลยังไม่มีช่อง prebuilt_used (ยังไม่ได้รัน prebuilt-step1.sql) → โหลดต่อได้ ไม่ต้องหยุดทั้งหน้า
        if (response.error && /prebuilt_used/i.test(String(response.error.message || ''))) {
            response = await fetchAllRows(() => db
                .from(TABLE)
                .select(selectColumns.replace(',prebuilt_used', ''))
                .in('tracking_status', viewableStatuses)
                .order('order_date', { ascending: true })
                .order('id', { ascending: true }));
        }
        if (response.error) {
            const message = String(response.error.message || '');
            if (/stock_deducted/i.test(message)) {
                log('stock_deducted ยังไม่มีใน schema, โหลดข้อมูลโดยไม่ใส่คอลัมน์นี้', 'warn');
                response = await fetchAllRows(() => db
                    .from(TABLE)
                    .select(fallbackColumns)
                    .in('tracking_status', viewableStatuses)
                    .order('order_date', { ascending: true })
                    .order('id', { ascending: true }));
            }
        }

        if (response.error) throw response.error;
        allOrders = (response.data || []).filter(order => canViewProductionSku(order.product_code));

        log(`โหลดสำเร็จ ${allOrders.length} รายการ`, 'success');
        document.getElementById('lastUpdated').textContent =
            `อัปเดต: ${new Date().toLocaleString('th-TH')} | ${allOrders.length} รายการ`;
        await enrichOrdersWithDispatchStatus();
        await enrichOrdersWithDamageStatus();
        await loadPanelStockForHints();
        await loadPrebuiltForHints();
        applyFilters();
    } catch (err) {
        log(`โหลดล้มเหลว: ${err.message}`, 'error');
        document.getElementById('ordersContainer').innerHTML = `
            <div class="empty-state" style="padding:1.5rem;">
                <p style="color:#f87171;">❌ โหลดรายการล้มเหลว: ${esc(err.message)}</p>
            </div>`;
        document.getElementById('summaryTableBody').innerHTML = `
            <tr><td colspan="10" style="text-align:center;padding:2rem;color:var(--muted);">
                ❌ โหลดสรุปล้มเหลว
            </td></tr>`;
        document.getElementById('kpiPending').textContent = '-';
        document.getElementById('kpiProducing').textContent = '-';
        document.getElementById('kpiDone').textContent = '-';
        document.getElementById('kpiQty').textContent = '-';
    }
}

// ─── DISPATCH STATUS ENRICHMENT ──────────
async function enrichOrdersWithDispatchStatus() {
    ordersWithUndispatchedMaterials.clear();
    const producingOrders = allOrders.filter(o =>
        o.tracking_status === STATUS_PRODUCING && o.stock_deducted === true
    );
    if (!producingOrders.length) return;

    try {
        const { data: logs, error } = await db
            .from('stock_movement_log')
            .select('reason')
            .eq('dispatched', false)
            .like('reason', 'ตัดสต็อกอัตโนมัติ (เริ่มผลิต%');

        if (error) { console.error('enrichDispatch error:', error); return; }
        if (!logs || !logs.length) return;

        producingOrders.forEach(o => {
            const found = logs.some(log =>
                log.reason && log.reason.includes(`ID ออเดอร์: ${o.id}`)
            );
            if (found) ordersWithUndispatchedMaterials.add(o.id);
        });
    } catch (err) {
        console.error('enrichDispatch exception:', err);
    }
}

// ข้อความบอกว่าใบนี้ยังรอใครจ่ายอะไร (15/12/2569): อะไหล่ QC = กดที่หน้า 🔩 อะไหล่ QC · วัสดุอื่น = คลังวัสดุ
async function undispatchedMessage(logs) {
    const names = arr => {
        const u = [...new Set(arr.map(l => l.item_name || '-'))];
        return u.slice(0, 4).join(', ') + (u.length > 4 ? ` และอีก ${u.length - 4} รายการ` : '');
    };
    let partIds = new Set();
    try {
        const [st, ps] = await Promise.all([
            db.from('parts_sub_settings').select('started_at').eq('id', 1).maybeSingle(),
            db.from('parts_sub_stock').select('item_id')
        ]);
        if (!st.error && !ps.error && st.data && st.data.started_at) partIds = new Set((ps.data || []).map(r => r.item_id));
    } catch (e) { /* อ่านไม่ได้ = นับเป็นวัสดุทั่วไป */ }
    const parts = logs.filter(l => partIds.has(l.item_id));
    const others = logs.filter(l => !partIds.has(l.item_id));
    let msg = '❌ ไม่สามารถกดผลิตสำเร็จได้ — ยังจ่ายของให้ฝ่ายผลิตไม่ครบ\n';
    if (parts.length) msg += `\n🔩 อะไหล่ ${new Set(parts.map(l => l.item_name)).size} รายการ (${names(parts)})\n→ รอ QC กด "จ่ายอะไหล่แล้ว" ที่หน้า "🔩 อะไหล่ QC"\n`;
    if (others.length) msg += `\n📦 วัสดุ ${new Set(others.map(l => l.item_name)).size} รายการ (${names(others)})\n→ รอฝ่ายคลังวัสดุกด "จ่ายวัสดุแล้ว" ที่หน้า "คลังวัสดุ"\n`;
    return msg;
}

async function enrichOrdersWithDamageStatus() {
    ordersWithPendingDamaged.clear();
    try {
        const { data, error } = await db
            .from('damaged_materials')
            .select('order_id')
            .in('status', ['pending', 'card']);   // 14/12: 'card' = รอการ์ด 🔁 · 'writeoff' = ไม่ต้องจ่าย (ไม่กัน)
        if (error) { console.error('enrichDamage error:', error); return; }
        if (!data || !data.length) return;
        data.forEach(r => {
            if (r && r.order_id) ordersWithPendingDamaged.add(r.order_id);
        });
    } catch (err) {
        console.error('enrichDamage exception:', err);
    }
}

// ─── FILTERS ──────────────────────────────
function getTodayDateString() {
    const now = new Date();
    const offset = now.getTimezoneOffset() * 60000;
    return new Date(now - offset).toISOString().split('T')[0];
}

// แท็บตรวจเสร็จรอจัดส่ง: ตั้งต้นเห็นเฉพาะใบที่ QC วันนี้ · กด "ดูทั้งหมด" หรือลบวันที่ = เห็นทุกใบที่ยังไม่กดส่ง
// (เดิมลบวันที่แล้วเด้งกลับเป็นวันนี้ ใบค้างจากวันก่อนจึงหายจากจอ ไม่มีใครกด 🚚 · เจ้าของขอ 04/12/2569)
let qcDoneShowAll = false;

function qcDoneLocalDate(o) {
    const doneAt = o.qc_checked_at || o.production_completed_at;
    if (!doneAt) return '';
    const d = new Date(doneAt);
    const offset = d.getTimezoneOffset() * 60000;
    return (new Date(d - offset)).toISOString().split('T')[0];
}

function onCompletedDateChange() {
    const el = document.getElementById('filterCompletedDate');
    qcDoneShowAll = !(el && el.value);
    applyFilters();
}

function showQcDoneAll(on) {
    qcDoneShowAll = !!on;
    const el = document.getElementById('filterCompletedDate');
    if (el) el.value = '';   // ปิดโหมดทั้งหมด → getFiltered ใส่วันนี้ให้เอง
    applyFilters();
}

function renderQcBacklogBar() {
    const today = getTodayDateString();
    const backlog = allOrders.filter(o => o.tracking_status === STATUS_QC_DONE
        && canViewProductionStatus(o.tracking_status) && qcDoneLocalDate(o) !== today);
    if (qcDoneShowAll) {
        return `<div class="qc-backlog-bar all"><span>📋 กำลังดูใบตรวจเสร็จที่ยังไม่กดส่ง <b>ทุกวัน</b></span>
            <button type="button" class="btn btn-outline btn-sm" onclick="showQcDoneAll(false)">กลับไปดูเฉพาะวันนี้</button></div>`;
    }
    if (!backlog.length) return '';
    const oldest = backlog.map(qcDoneLocalDate).filter(Boolean).sort()[0];
    const oldestTxt = oldest ? ` (เก่าสุด ${oldest.slice(8, 10)}/${oldest.slice(5, 7)})` : '';
    return `<div class="qc-backlog-bar"><span>⚠️ มีใบตรวจเสร็จค้างจากวันก่อน <b>${backlog.length} ใบ</b> ยังไม่ได้กด 🚚 ส่งแล้ว${oldestTxt}</span>
        <button type="button" class="btn btn-sm btn-ship" onclick="showQcDoneAll(true)">ดูทั้งหมด</button></div>`;
}

window.onCompletedDateChange = onCompletedDateChange;
window.showQcDoneAll = showQcDoneAll;

function getFiltered(statusList, { autoApplyLatestDoneDate = false } = {}) {
    const platform = document.getElementById('filterPlatform').value;
    const dateFrom = document.getElementById('filterDateFrom').value;
    const dateTo = document.getElementById('filterDateTo').value;
    const completedDateInput = document.getElementById('filterCompletedDate').value;
    let completedDate = completedDateInput;
    // ตัวกรอง "วันที่เสร็จ" ใช้กับแท็บตรวจเสร็จรอจัดส่ง (งานจบแล้วสะสมเยอะ)
    // แท็บรอ QC ไม่กรองวัน เพราะเป็นคิวงาน งานที่ผลิตเสร็จเมื่อวานแต่ยังไม่ตรวจต้องยังเห็น
    const isDoneOnly = statusList.length === 1 && statusList[0] === STATUS_QC_DONE;

    if (isDoneOnly && autoApplyLatestDoneDate && !completedDateInput && !qcDoneShowAll) {
        completedDate = getTodayDateString();
        const completedDateEl = document.getElementById('filterCompletedDate');
        if (completedDateEl) completedDateEl.value = completedDate;
    }

    const shouldApplyCompletedDate = isDoneOnly && Boolean(completedDate);
    const filtered = allOrders.filter(o => {
        if (!canViewProductionStatus(o.tracking_status)) return false;
        if (!statusList.includes(o.tracking_status)) return false;
        if (platform && o.platform !== platform) return false;
        if (dateFrom && o.order_date < dateFrom) return false;
        if (dateTo && o.order_date > dateTo) return false;

        if (shouldApplyCompletedDate) {
            const localDateStr = qcDoneLocalDate(o);
            if (!localDateStr) return false;
            if (localDateStr !== completedDate) return false;
        }

        return true;
    });

    const parseSeq = (order) => {
        const productionNumber = formatProductionNumberLabel(order);
        const match = /^(\d+)\/(\d{1,2})$/.exec(productionNumber);
        return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
    };

    return filtered.sort((a, b) => {
        const dateA = a.order_date ? new Date(a.order_date).getTime() : 0;
        const dateB = b.order_date ? new Date(b.order_date).getTime() : 0;
        if (dateA !== dateB) return dateA - dateB;

        const seqA = parseSeq(a);
        const seqB = parseSeq(b);
        if (seqA !== seqB) return seqA - seqB;

        const payA = a.payment_time ? new Date(a.payment_time).getTime() : 0;
        const payB = b.payment_time ? new Date(b.payment_time).getTime() : 0;
        return payA - payB;
    });
}

function applyFilters() {
    selectFirstAllowedTab();
    updateActiveTabUi();
    const pending = getFiltered([STATUS_PENDING]);
    const producing = getFiltered([STATUS_PRODUCING]);
    const done = getFiltered([STATUS_DONE]);
    const qcdone = getFiltered([STATUS_QC_DONE], { autoApplyLatestDoneDate: true });

    // KPIs
    document.getElementById('kpiPending').textContent = pending.length;
    document.getElementById('kpiProducing').textContent = producing.length;
    document.getElementById('kpiDone').textContent = done.length;
    const totalQty = [...pending, ...producing].reduce((s, o) => s + (parseInt(o.quantity) || 1), 0);
    document.getElementById('kpiQty').textContent = totalQty.toLocaleString('th-TH');

    // Tab counts
    document.getElementById('tc-pending').textContent = pending.length;
    document.getElementById('tc-producing').textContent = producing.length;
    document.getElementById('tc-done').textContent = done.length;
    const tcQcDone = document.getElementById('tc-qcdone');
    if (tcQcDone) tcQcDone.textContent = qcdone.length;

    // Summary table (pending + producing)
    renderSummaryTable([...pending, ...producing]);

    renderCards();
}

function clearFilters() {
    ['filterPlatform', 'filterDateFrom', 'filterDateTo', 'filterCompletedDate'].forEach(id => {
        document.getElementById(id).value = '';
    });
    qcDoneShowAll = false;
    applyFilters();
}

// ─── TABS ─────────────────────────────────
const TAB_CFG = {
    pending: { label: '📦 รายการออเดอร์รอผลิต', cls: 'active-pending' },
    producing: { label: '🔨 รายการกำลังผลิต', cls: 'active-producing' },
    done: { label: '🔍 รายการรอ QC ตรวจ (ผลิตสำเร็จแล้ว)', cls: 'active-done' },
    qcdone: { label: '✔️ รายการตรวจเสร็จรอจัดส่ง', cls: 'active-qcdone' }
};

function updateActiveTabUi() {
    ['pending', 'producing', 'done', 'qcdone'].forEach(tab => {
        const button = document.getElementById('tab-' + tab);
        if (button) button.className = 'tab-btn' + (tab === activeTab ? ' ' + TAB_CFG[tab].cls : '');
    });
    const title = document.getElementById('panelTitle');
    if (title) title.textContent = TAB_CFG[activeTab].label;
}

function switchTab(tab) {
    const statusByTab = {
        pending: STATUS_PENDING,
        producing: STATUS_PRODUCING,
        done: STATUS_DONE,
        qcdone: STATUS_QC_DONE
    };
    if (!canViewProductionStatus(statusByTab[tab])) return;
    activeTab = tab;
    updateActiveTabUi();
    renderCards();
}

// ─── SUMMARY TABLE ────────────────────────
function buildGroups(orders) {
    const groups = {};
    orders.forEach(o => {
        const key = [
            (o.product_code || '').toLowerCase(), 
            (o.product_name || '').toLowerCase(), 
            (o.product_size || ''), 
            (o.slots ?? ''), 
            (o.pattern || ''),
            (o.aluminum_color || ''),
            (o.glass_color || ''),
            (o.screen_type || '')
        ].join('|');
        if (!groups[key]) groups[key] = { 
            product_code: o.product_code || '', 
            product_name: o.product_name || '', 
            product_size: o.product_size || '', 
            slots: o.slots, 
            pattern: o.pattern || '',
            aluminum_color: o.aluminum_color || '',
            glass_color: o.glass_color || '',
            screen_type: o.screen_type || '',
            totalQty: 0, 
            orderCount: 0 
        };
        groups[key].totalQty += parseInt(o.quantity) || 1;
        groups[key].orderCount += 1;
    });
    return Object.values(groups).sort((a, b) => b.totalQty - a.totalQty);
}

function renderSummaryTable(orders) {
    const groups = buildGroups(orders);
    document.getElementById('summaryCount').textContent = `(${groups.length} รายการสินค้า)`;
    const tbody = document.getElementById('summaryTableBody');
    if (!groups.length) {
        tbody.innerHTML = `<tr><td colspan="10"><div class="empty-state"><div class="emoji">✅</div><p>ไม่มีรายการ</p></div></td></tr>`;
        return;
    }
    tbody.innerHTML = groups.map((g, i) => `
        <tr>
            <td style="color:var(--muted);width:36px;">${i + 1}</td>
            <td>
                ${g.product_code ? `<div class="sku-text">${esc(g.product_code)}</div>` : ''}
                <div style="font-weight:500;margin-top:2px;">${esc(g.product_name)}</div>
            </td>
            <td>${g.product_size ? `<span style="background:rgba(168,85,247,0.15);color:#c084fc;padding:2px 8px;border-radius:20px;font-size:0.8rem;">${esc(g.product_size)}</span>` : '-'}</td>
            <td>${g.pattern ? `<span style="background:rgba(16,185,129,0.12);color:#34d399;padding:2px 8px;border-radius:20px;font-size:0.8rem;">${esc(g.pattern)}</span>` : '-'}</td>
            <td>${g.slots != null ? `<span style="color:#60a5fa;font-weight:600;">${g.slots} ช่อง</span>` : '-'}</td>
            <td><span style="color:#cbd5e1;">${esc(g.aluminum_color || '-')}</span></td>
            <td><span style="color:#cbd5e1;">${esc(g.glass_color || '-')}</span></td>
            <td><span style="color:#cbd5e1; font-size:0.85rem;">${esc(g.screen_type || '-')}</span></td>
            <td><span class="qty-badge">${g.totalQty}</span></td>
            <td><span style="background:rgba(59,130,246,0.15);color:#60a5fa;border:1px solid rgba(59,130,246,0.25);padding:3px 10px;border-radius:20px;font-size:0.8rem;">${g.orderCount} ออเดอร์</span></td>
        </tr>`).join('');
}

async function logStockMovement(itemId, itemName, oldQty, newQty, userName, reason) {
    try {
        const { error } = await db
            .from('stock_movement_log')
            .insert([{
                item_id:   itemId,
                item_name: itemName,
                old_qty:   oldQty,
                new_qty:   newQty,
                operator:  userName.trim(),
                reason:    reason ? reason.trim() : null
            }]);
        if (error) console.error('Error logging movement:', error);
    } catch (err) {
        console.error('Catch error logging movement:', err);
    }
}

async function deductSingleStockForOrder(order) {
    const normalizedProductCode = String(order.product_code || '').trim();
    const normalizedProductName = String(order.product_name || '').trim();
    const normalizedCodeKey = normalizedProductCode.replace(/\s+/g, '').toUpperCase();
    const normalizedNameKey = normalizedProductName.replace(/\s+/g, '').toUpperCase();

    if (!normalizedProductCode && !normalizedProductName) {
        log(`ออเดอร์ ${order?.order_number || order?.id} ไม่มี product_code หรือ product_name`, 'warn');
        return false;
    }

    try {
        let stockItem = null;
        let result;

        if (normalizedProductCode) {
            result = await db.from('stock_items').select('*').eq('product_code', normalizedProductCode).maybeSingle();
            if (!result.error && result.data) stockItem = result.data;
            
            if (!stockItem) {
                result = await db.from('stock_items').select('*').ilike('product_code', `%${normalizedProductCode}%`).limit(1);
                if (!result.error && result.data?.length > 0) stockItem = result.data[0];
            }
        }

        if (!stockItem && normalizedProductName) {
            result = await db.from('stock_items').select('*').eq('product_name', normalizedProductName).maybeSingle();
            if (!result.error && result.data) stockItem = result.data;

            if (!stockItem) {
                result = await db.from('stock_items').select('*').ilike('product_name', `%${normalizedProductName}%`).limit(1);
                if (!result.error && result.data?.length > 0) stockItem = result.data[0];
            }
        }

        if (!stockItem) {
            result = await fetchAllRows(() => db.from('stock_items').select('*').order('id'));
            if (!result.error && result.data) {
                stockItem = result.data.find(item => {
                    const code = String(item.product_code || '').replace(/\s+/g, '').toUpperCase();
                    const name = String(item.product_name || '').replace(/\s+/g, '').toUpperCase();
                    return (normalizedCodeKey && (code === normalizedCodeKey || code.includes(normalizedCodeKey) || normalizedCodeKey.includes(code)))
                        || (normalizedNameKey && (name === normalizedNameKey || name.includes(normalizedNameKey) || normalizedNameKey.includes(name)));
                });
            }
        }

        if (!stockItem) {
            throw new Error(`วัสดุในการผลิตไม่เพียงพอ ${normalizedProductCode || normalizedProductName}`);
        }

        const currentQty = parseInt(stockItem.quantity) || 0;
        const orderQty = parseInt(order.quantity) || 1;
        const updatedQty = currentQty - orderQty;

        if (updatedQty < 0) throw new Error(`สินค้า '${stockItem.product_name}' สต็อกไม่พอ (มี ${currentQty}, ใช้ ${orderQty})`);

        const { error: updateError } = await db.from('stock_items').update({ quantity: updatedQty }).eq('id', stockItem.id);
        if (updateError) throw updateError;

        const reasonStr = `ตัดสต็อกอัตโนมัติ (เริ่มผลิต, ไม่มี BOM) | source: production-start-1to1 | order_id: ${order.id} | order_number: ${order.order_number || '-'} | sku: ${order.product_code || '-'} | item: ${stockItem.product_name || stockItem.product_code}`;
        await logStockMovement(stockItem.id, stockItem.product_name, currentQty, updatedQty, 'ระบบ', reasonStr);

        log(`ตัดสต็อก ${stockItem.product_name || stockItem.product_code} ${orderQty} ชิ้น (คงเหลือ ${updatedQty})`, 'success');
        return true;
    } catch (err) {
        log(`ตัดสต็อกล้มเหลว: ${err.message}`, 'error');
        throw err;
    }
}

async function returnSingleStockForOrder(order) {
    const normalizedProductCode = String(order.product_code || '').trim();
    const normalizedProductName = String(order.product_name || '').trim();
    const normalizedCodeKey = normalizedProductCode.replace(/\s+/g, '').toUpperCase();
    const normalizedNameKey = normalizedProductName.replace(/\s+/g, '').toUpperCase();

    try {
        let stockItem = null;
        let result;

        if (normalizedProductCode) {
            result = await db.from('stock_items').select('*').eq('product_code', normalizedProductCode).maybeSingle();
            if (!result.error && result.data) stockItem = result.data;
        }
        if (!stockItem && normalizedProductName) {
            result = await db.from('stock_items').select('*').eq('product_name', normalizedProductName).maybeSingle();
            if (!result.error && result.data) stockItem = result.data;
        }
        if (!stockItem) {
            result = await fetchAllRows(() => db.from('stock_items').select('*').order('id'));
            if (!result.error && result.data) {
                stockItem = result.data.find(item => {
                    const code = String(item.product_code || '').replace(/\s+/g, '').toUpperCase();
                    const name = String(item.product_name || '').replace(/\s+/g, '').toUpperCase();
                    return (normalizedCodeKey && code === normalizedCodeKey) || (normalizedNameKey && name === normalizedNameKey);
                });
            }
        }

        if (!stockItem) {
            log(`คืนสต็อกล้มเหลว: ไม่พบสินค้า ${normalizedProductCode || normalizedProductName}`, 'warn');
            return false;
        }

        const currentQty = parseInt(stockItem.quantity) || 0;
        const orderQty = parseInt(order.quantity) || 1;
        const updatedQty = currentQty + orderQty;

        const { error: updateError } = await db.from('stock_items').update({ quantity: updatedQty }).eq('id', stockItem.id);
        if (updateError) throw updateError;

        const reasonStr = `คืนสต็อกอัตโนมัติ (ย้อนกลับ, ไม่มี BOM) | source: production-return-1to1 | order_id: ${order.id} | order_number: ${order.order_number || '-'} | sku: ${order.product_code || '-'} | item: ${stockItem.product_name || stockItem.product_code}`;
        await logStockMovement(stockItem.id, stockItem.product_name, currentQty, updatedQty, 'ระบบ', reasonStr);

        log(`คืนสต็อก ${stockItem.product_name || stockItem.product_code} ${orderQty} ชิ้น (คงเหลือ ${updatedQty})`, 'success');
        return true;
    } catch (err) {
        log(`คืนสต็อกล้มเหลว: ${err.message}`, 'error');
        throw err;
    }
}

// ─── BOM / RPC Helpers ─────────────────────
async function fetchComponentsForOrder(order) {
    try {
        const { data: oc, error: ocErr } = await db.from('order_components')
            .select('component_product_code, component_qty')
            .eq('order_id', order.id);
        if (!ocErr && oc && oc.length) return oc.map(r => ({ component_product_code: r.component_product_code, component_qty: parseInt(r.component_qty) || 1 }));

        const { data: bom, error: bomErr } = await db.from('stock_bom')
            .select('component_product_code, component_qty')
            .eq('product_code', order.product_code);
        if (bomErr) throw bomErr;
        return (bom || []).map(r => ({ component_product_code: r.component_product_code, component_qty: parseInt(r.component_qty) || 1 }));
    } catch (err) {
        console.error('fetchComponentsForOrder error', err);
        return [];
    }
}

async function fetchStockLevels(codes) {
    if (!codes || !codes.length) return [];
    try {
        const { data, error } = await db.from('stock_items').select('id, product_code, product_name, quantity').in('product_code', codes);
        if (error) throw error;
        return data || [];
    } catch (err) {
        console.error('fetchStockLevels error', err);
        return [];
    }
}

// วัสดุที่ไม่เคยมีของในสต็อก (ปรับเป็น 0 เมื่อ 23/10 แล้วไม่เคยรับเข้า ฯลฯ) = ตัดสดเสมอ → เอาติ๊กออกไม่ต้องเลือกเหตุผล
// ถามไม่สำเร็จ = ถือว่าเคยมีทั้งหมด (ถามเหตุผลตามปกติ ปลอดภัยกว่า)
async function fetchNeverStocked(codes) {
    const list = [...new Set((codes || []).map(c => String(c || '').trim()).filter(Boolean))];
    if (!list.length) return new Set();
    try {
        const { data, error } = await db.rpc('rpc_production_never_stocked', { p_codes: list });
        if (error) throw error;
        return new Set((data || []).map(c => String(c).trim()));
    } catch (err) {
        console.warn('fetchNeverStocked', err);
        return new Set();
    }
}

// 🏗️ โครงเหล็กประตู (เจ้าของเคาะ 16/12/2569): ประตูบานเลื่อนทุกใบต้องใช้ · ไม่มีของ = เริ่มไม่ได้ ต้องรอรับเข้า (ไม่ใช่ของตัดสด)
// ติ๊กออกได้เฉพาะ CEO — ฐานข้อมูลกันซ้ำอีกชั้น (trg_steel_skip_guard)
function isSteelComponent(c) { return /^STL-/.test(String(c?.component_product_code || '').trim()); }
async function fetchSteelIncoming(code) {
    try {
        const { data, error } = await db.rpc('rpc_steel_incoming', { p_code: code });
        if (error) throw error;
        return data;
    } catch (err) {
        console.warn('fetchSteelIncoming', err);
        return null;
    }
}
function steelShortText(c) {
    const i = c.steel_info || {};
    const due = i.due ? new Date(i.due + 'T00:00:00').toLocaleDateString('th-TH', { day: 'numeric', month: 'short' }) : '';
    const more = [
        Number(i.on_order) > 0 ? `สั่งไว้แล้ว ${i.on_order} ตัว${due ? ' กำหนดมา ' + due : ''}` : (c.steel_info ? 'ยังไม่ได้สั่งเพิ่ม' : ''),
        Number(i.repairing) > 0 ? `อยู่ร้านซ่อม ${i.repairing} ตัว` : ''
    ].filter(Boolean).join(' · ');
    return `⛔ ${c.component_product_name || c.component_product_code} ไม่พอ (มี ${c.have} ต้องใช้ ${c.need}) — เริ่มผลิตยังไม่ได้ ต้องรอรับโครงเข้าก่อน${more ? ' · ' + more : ''}`;
}

async function fetchBackupStockOption(order) {
    const productCode = String(order?.product_code || '').trim();
    const requiredQty = Math.max(1, parseInt(order?.quantity) || 1);
    if (!productCode) return null;
    if (hasCustomSize(order)) return null;   // สินค้าสำเร็จรูปในสต็อกสำรองเป็นขนาด SKU ใช้กับงานขนาดพิเศษไม่ได้

    try {
        const { data, error } = await db.rpc('rpc_get_backup_stock_for_production_order', {
            p_order_id: order.id
        });
        if (error) throw error;
        const availableQty = Math.max(0, parseInt(data?.available_quantity) || 0);
        return {
            requiredQty,
            availableQty,
            canUse: data?.can_use === true && availableQty >= requiredQty,
            lots: Array.isArray(data?.lots) ? data.lots : []
        };
    } catch (error) {
        console.warn('ตรวจสอบสต็อกสำรองไม่สำเร็จ:', error);
        return null;
    }
}

// คนที่กดอยู่ (จดลงประวัติใบ) · อ่านไม่ได้ = ไม่จดชื่อ แต่ไม่หยุดงาน
async function currentActor() {
    try {
        const { data } = await db.auth.getSession();
        const u = data?.session?.user;
        return { id: u?.id || null, email: u?.email || null };
    } catch (e) {
        return { id: null, email: null };
    }
}

async function rpcUseBackupStockForOrder(order, allocations) {
    const { data: sessionData } = await db.auth.getSession();
    const user = sessionData?.session?.user;
    const { data, error } = await db.rpc('rpc_use_backup_stock_lots_for_order', {
        p_order_id: order.id,
        p_allocations: allocations,
        p_operator: user?.email || 'ฝ่ายผลิต',
        p_user_id: user?.id || null
    });
    if (error) throw error;
    if (data?.status && data.status !== 'ok') throw new Error(data.message || 'ใช้สต็อกสำรองไม่สำเร็จ');
    return data;
}

async function hasBackupAllocationForOrder(orderId) {
    const { data, error } = await db.rpc('rpc_has_backup_stock_allocation', {
        p_order_id: orderId
    });
    if (error) throw error;
    return data === true;
}

async function rpcReturnBackupStockForOrder(order) {
    const { data: sessionData } = await db.auth.getSession();
    const user = sessionData?.session?.user;
    const { data, error } = await db.rpc('rpc_return_backup_stock_for_production_order', {
        p_order_id: order.id,
        p_operator: user?.email || 'ฝ่ายผลิต',
        p_user_id: user?.id || null
    });
    if (error) throw error;
    if (data?.status && data.status !== 'ok') throw new Error(data.message || 'คืนสต็อกสำรองไม่สำเร็จ');
    return data;
}

// ─── เริ่มผลิตแบบข้ามตัดวัสดุ / ไม่ใช้บานเก็บ ต้องมีเหตุผล (ห้องตรวจขอ · เจ้าของเคาะ 04/12/2569) ───
// จดลงสมุด production_skip_log ก่อนตัดสต็อก → ฝ่ายสต๊อกตามลงยอดที่หน้า 🔎 แท็บ ✂️
const SKIP_REASONS = [
    ['cut_fresh', '✂️ ตัดสดวันนี้ ยังไม่ได้ลงรับ'],
    ['stock_mismatch', '📦 มีของ แต่ยอดในระบบไม่ตรง'],
    ['not_used', '🚫 งานนี้ไม่ใช้ชิ้นนี้']
];
const PANEL_SKIP_REASONS = [
    ['panel_not_found', '🔍 หาบานไม่เจอ'],
    ['panel_defect', '💥 บานมีตำหนิ/เสีย'],
    ['panel_other', '📝 อื่น ๆ (พิมพ์หมายเหตุ)']
];
function skipReasonOptions(list, placeholder = '— เลือกเหตุผล —') {
    return `<option value="">${esc(placeholder)}</option>`
        + list.map(([value, text]) => `<option value="${value}">${esc(text)}</option>`).join('');
}
// ตัดสด → ถามต่อว่าตัดจากอะไร (เจ้าของสั่ง 05/12/2569) — ฝ่ายสต๊อกจะรู้ว่าต้องหักอะไรออกจากสต็อก
// raw = แผ่นใหญ่/เส้นเต็ม · bigger = ชิ้นที่ใหญ่/ยาวกว่าในสต็อก · scrap = เศษ (ไม่มีในระบบ ไม่ต้องหัก)
const SKIP_FROM_ALL = [
    ['raw', '🟦 แผ่นใหญ่ / เส้นเต็ม'],
    ['bigger', '📐 แผ่น/เส้นที่ใหญ่หรือยาวกว่า (ในสต็อก)'],
    ['scrap', '♻️ เศษ (ไม่มีในระบบ)']
];
function isGlassComponent(c) {
    return /กระจก/.test(`${c.component_product_code || ''} ${c.component_product_name || ''}`) || /^GLS-/.test(c.component_product_code || '');
}
function skipFromOptions(isGlass) {
    return skipReasonOptions(isGlass
        ? [['raw', '🟦 แผ่นใหญ่'], ['bigger', '📐 แผ่นที่ใหญ่กว่า (ในสต็อก)'], ['scrap', '♻️ เศษ (ไม่มีในระบบ)']]
        : [['raw', '📏 เส้นเต็ม'], ['bigger', '📐 เส้นท่อนที่ยาวกว่า (ในสต็อก)'], ['scrap', '♻️ เศษ (ไม่มีในระบบ)']], '— ตัดจากอะไร —');
}
// ตัดจาก → ใครตัด (เจ้าของเคาะ 05/12: แผ่นใหญ่/เส้นเต็ม/ชิ้นที่ใหญ่กว่า = แผนกจัดของตัดให้ · ช่างผลิตไม่ตัดเอง)
// บานเปิด/บานกระทุ้ง/ช่องแสง: ยังไม่ออกการ์ดตัดสด (เจ้าของสั่ง 28/12 · แผนกจัดของจัดได้แค่บานเลื่อน) — ตรงกับ _fresh_cut_card_off ในฐานข้อมูล
const noCutCard = sku => /^(ANWD|CMWD|FXWD)/.test(String(sku || '').trim());
const NO_CARD_NOTE = '✋ บานเปิด/บานกระทุ้ง ไม่ส่งการ์ดให้แผนกจัดของ — ต้องตัดเอง';
function skipFromNote(from, isGlass, sku) {
    if (noCutCard(sku) && (from === 'raw' || from === 'bigger')) return NO_CARD_NOTE;
    if (from === 'raw') return isGlass ? '📨 ส่งเข้าคิวจัดผัง 📐 (ออฟฟิศ) → ผังขึ้นจอแผนกจัดของ — รอรับชิ้น ไม่ต้องตัดเอง'
                                       : '📨 ออกใบตัดเส้นเต็มไปแผนกจัดของ — รอรับชิ้น ไม่ต้องตัดเอง';
    if (from === 'bigger') return '📨 ออกใบให้แผนกจัดของตัดจากชิ้นที่ใหญ่กว่า — รอรับชิ้น ไม่ต้องตัดเอง';
    if (from === 'scrap') return '♻️ ตัดจากเศษ — ไม่ต้องหักอะไร';
    return '';
}
function newSkipBatchId() {
    if (window.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const b = new Uint8Array(16);
    (window.crypto || window.msCrypto).getRandomValues(b);
    b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
async function cancelSkipBatch(batch) {
    if (!batch) return;
    try { await db.rpc('rpc_production_skip_cancel', { p_batch: batch }); }
    catch (e) { console.error('cancel skip batch', e); }
}

function openComponentsModal(order, comps, backupOption = null, panelOption = null, prebuiltOption = null) {
    return new Promise((resolve) => {
        const modal = document.getElementById('componentsModal');
        const list = document.getElementById('componentsList');
        const lotPicker = document.getElementById('componentsBackupLotPicker');
        const confirmBtn = document.getElementById('componentsConfirmBtn');
        const backupBtn = document.getElementById('componentsUseBackupBtn');
        
        const cancelBtn = modal.querySelector('.cancel-modal');
        const closeBtn = modal.querySelector('.close-modal');

        list.innerHTML = '';
        if (lotPicker) lotPicker.innerHTML = '';

        const normalizedComps = comps.map((component, index) => ({
            ...component,
            base_need: component.need,
            part: bomPartName(component.component_product_code),
            row_key: `${String(component.component_product_code || 'component').trim()}__${index}`
        }));
        const isShort = c => (parseInt(c.have) || 0) < (parseInt(c.need) || 0);
        // ตัดสดไม่ต้องถาม = ไม่เคยมีของในสต็อก และยอดไม่พอ (ของที่ได้คืนจากใบที่ย้อน มีของจริง → ถามเหตุผลตามปกติ)
        const autoOf = c => !!c.never_stocked && isShort(c);
        const byKey = new Map(normalizedComps.map(c => [c.row_key, c]));
        const neverShort = normalizedComps.filter(autoOf);
        const hasInsufficientStock = normalizedComps.some(isShort);
        const askShort = normalizedComps.some(c => isShort(c) && !c.never_stocked && !c.steel_locked);
        const canUseBackup = backupOption?.canUse === true;
        const backupLots = Array.isArray(backupOption?.lots) ? backupOption.lots : [];
        const warningHtml = hasInsufficientStock
            ? canUseBackup
                ? `<div style="margin-bottom:12px;padding:12px;border-radius:10px;background:rgba(2,132,199,0.1);color:#0369a1;border:1px solid rgba(2,132,199,0.25);font-size:0.9rem;">
                    📦 วัสดุไม่เพียงพอ แต่มีสินค้าสำเร็จรูปในสต็อกสำรอง ${backupOption.availableQty} ชิ้น สามารถเลือกใช้สต็อกสำรองได้</div>`
                : !askShort ? (normalizedComps.filter(c => c.steel_locked && isShort(c)).map(c => `<div data-steel-warn="${esc(c.row_key)}" style="margin-bottom:12px;padding:12px;border-radius:10px;background:rgba(239,68,68,0.12);color:#b91c1c;border:1px solid rgba(239,68,68,0.2);font-size:0.9rem;">${esc(steelShortText(c))}${((prebuiltOption && prebuiltOption.items) || []).some(t => t.part === 'frame') ? '<br>🧰 มีกรอบกลางประกอบรอเก็บไว้ (ใส่โครงเหล็กแล้ว) — ใส่จำนวนที่หยิบด้านล่าง แล้วเริ่มผลิตได้เลย' : ''}</div>`).join('')) : `<div style="margin-bottom:12px;padding:12px;border-radius:10px;background:rgba(239,68,68,0.12);color:#b91c1c;border:1px solid rgba(239,68,68,0.2);font-size:0.9rem;">
                    ❌ มีวัสดุไม่พอ — ลงรับของเข้าสต็อกก่อน หรือเอาติ๊กออกแล้ว<b>เลือกเหตุผล</b> (ระบบจดไว้ให้ฝ่ายสต๊อกตามลงยอด)</div>`
            : '';
        const neverHtml = neverShort.length
            ? `<div class="components-never-note">
                    <div>✂️ <b>${neverShort.length} รายการไม่เคยมีของในสต็อก</b> (ตัดสดตามที่ตกลง) — ระบบเอาติ๊กออกให้แล้ว ไม่ต้องเลือกเหตุผล · ${noCutCard(order.product_code) ? NO_CARD_NOTE : 'ระบบส่งการ์ด 🟪 ไปแผนกจัดของ ให้ตัดแล้วบอกว่าตัดจากอะไร (หักชิ้นต้นทางให้)'}</div>
                    <button type="button" class="btn btn-secondary" id="componentsUntickNever" hidden>เอาติ๊กออก ${neverShort.length} รายการนี้อีกครั้ง</button>
                </div>`
            : '';

        const headerInfo = `<div style="padding:10px; border-radius:8px; background:rgba(255,255,255,0.03); margin-bottom:15px; border:1px solid rgba(255,255,255,0.05);">
                    <div style="font-size:0.75rem; color:var(--muted); margin-bottom:4px;">📦 ออเดอร์ #${esc(order.order_number || order.id)}</div>
                    <div style="font-weight:500; font-size:0.9rem;">${esc(order.product_name)}</div>
                    ${order.product_code ? `<div style="font-size:0.75rem; color:var(--primary); margin-top:2px;">SKU: ${esc(order.product_code)}</div>` : ''}
                    ${hasCustomSize(order) ? `<div class="custom-size-note">✂️ ขนาดพิเศษ ${fmtCm(order.custom_width)} x ${fmtCm(order.custom_height)} ซม. — ตัดวัสดุของ SKU นี้ แล้วช่างตัดลงตามขนาดที่หน้าเตรียมวัสดุ (ใช้บานเก็บ/สต็อกสำรองไม่ได้)</div>` : ''}
                </div>`;
        list.innerHTML = headerInfo + warningHtml + neverHtml + renderPrebuiltUseSection(prebuiltOption) + renderPanelUseSection(panelOption);

        list.innerHTML += `
            <div class="components-selection-toolbar">
                <label class="components-master-toggle">
                    <input type="checkbox" id="componentsSelectAll" checked>
                    <span>เลือกทั้งหมด</span>
                </label>
                <div class="components-selection-summary" id="componentsSelectionSummary">เลือก 0 รายการ</div>
            </div>
            <div class="components-skip-all" id="componentsSkipAll" hidden>
                <div class="components-skip-all-head">⚠️ ชิ้นที่เอาติ๊กออก ต้องเลือกเหตุผล (ระบบจดไว้ให้ฝ่ายสต๊อกตามลงยอด)</div>
                <label>ใช้เหตุผลเดียวกันทั้งหมด
                    <select id="componentsSkipAllReason">${skipReasonOptions(SKIP_REASONS, 'เลือกให้ทุกชิ้นที่ข้าม')}</select></label>
                <label id="componentsSkipAllFromWrap" hidden>ตัดสด — ตัดจากอะไร (ทุกชิ้นที่ตัดสด)
                    <select id="componentsSkipAllFrom">${skipReasonOptions(SKIP_FROM_ALL, 'เลือกให้ทุกชิ้นที่ตัดสด')}</select></label>
                <label>หมายเหตุ (ถ้ามี)
                    <input type="text" id="componentsSkipNote" maxlength="200" placeholder="เช่น หาชิ้นในชั้นไม่เจอ"></label>
            </div>
        `;

        normalizedComps.forEach(c => {
            const nameHtml = c.component_product_name 
                ? `<div style="font-size:0.75rem; color:var(--muted); font-weight:normal; margin-top:2px;">${esc(c.component_product_name)}</div>`
                : '';
            const isInsufficient = (parseInt(c.have) || 0) < (parseInt(c.need) || 0);
            const short = `<label class="component-select-row ${isInsufficient ? 'is-insufficient' : ''}">
                        <div class="component-select-box">
                            <input type="checkbox" class="component-checkbox" data-row-key="${esc(c.row_key)}" checked${c.steel_locked ? ' disabled' : ''}>
                        </div>
                        <div style="flex:1; min-width:0; text-align:left;">
                            <div class="component-code">${esc(c.component_product_code)}</div>
                            ${nameHtml}
                            ${c.never_stocked && isInsufficient ? '<div class="component-never-tag">✂️ ไม่เคยมีในสต็อก · ตัดสด</div>' : ''}
                            ${isSteelComponent(c) ? `<div class="component-never-tag"><span data-steel-tag="${esc(c.row_key)}">${isInsufficient ? '⛔ ต้องรอรับโครงเข้า' : '🏗️ ประตูทุกใบต้องใช้'}</span>${c.steel_locked ? ' · ติ๊กออกไม่ได้' : ''}</div>` : ''}
                        </div>
                        <div style="display:flex;align-items:center;gap:8px;font-size:0.82rem;white-space:nowrap;">
                            <span style="color:var(--muted);">ต้องการ <strong class="component-need" data-need-key="${esc(c.row_key)}">${c.need}</strong></span>
                            <span class="component-sep">|</span>
                            <span class="component-have${isInsufficient ? ' is-low' : ''}">
                                มี ${c.have}
                            </span>
                        </div>
                    </label>
                    <div class="component-skip" data-skip-key="${esc(c.row_key)}" hidden>
                        ${c.never_stocked ? `<span class="skip-auto-text" hidden>✂️ ตัดสด — ไม่เคยมีของในสต็อก ${noCutCard(order.product_code) ? 'ต้องตัดเอง (ไม่ส่งการ์ด)' : 'ระบบส่งการ์ด 🟪 ไปแผนกจัดของ'} ไม่ต้องเลือกเหตุผล</span>` : ''}
                        <span class="skip-ask">ข้ามชิ้นนี้เพราะ</span>
                        <select data-skip-reason="${esc(c.row_key)}" aria-label="เหตุผลที่ข้าม ${esc(c.component_product_code)}">${skipReasonOptions(isSteelComponent(c) ? SKIP_REASONS.filter(([v]) => v !== 'cut_fresh') : SKIP_REASONS)}</select>
                        <select data-skip-from="${esc(c.row_key)}" aria-label="ตัดสด ตัดจากอะไร ${esc(c.component_product_code)}" hidden>${skipFromOptions(isGlassComponent(c))}</select>
                        <span class="skip-from-note" hidden></span>
                    </div>`;
            list.innerHTML += short;
        });

        if (canUseBackup && lotPicker) {
            const lotRows = backupLots.map(lot => {
                const receivedAt = lot.created_at
                    ? new Date(lot.created_at).toLocaleString('th-TH', {
                        day: '2-digit', month: '2-digit', year: '2-digit',
                        hour: '2-digit', minute: '2-digit'
                    })
                    : '-';
                const remainingQty = Math.max(0, parseInt(lot.remaining_qty) || 0);
                return `<div class="production-backup-lot-row">
                    <div class="production-backup-lot-info">
                        <strong>${esc(lot.note || 'ไม่ระบุหมายเหตุ')}</strong>
                        <span>${esc(receivedAt)} · ${esc(lot.operator || '-')}</span>
                    </div>
                    <div class="production-backup-lot-balance">คงเหลือ ${remainingQty}</div>
                    <input class="production-backup-lot-qty" type="number" min="0" max="${remainingQty}"
                        value="0" inputmode="numeric" data-lot-id="${esc(lot.id)}"
                        aria-label="จำนวนที่เลือกจากหมายเหตุ ${esc(lot.note || 'ไม่ระบุหมายเหตุ')}">
                </div>`;
            }).join('');

            lotPicker.innerHTML = `<section class="production-backup-lot-picker">
                <div class="production-backup-lot-heading">
                    <div>
                        <strong>เลือกหมายเหตุสต็อกสำรอง</strong>
                        <span>ระบุจำนวนจากล็อตที่ต้องการใช้</span>
                    </div>
                    <div class="production-backup-lot-total">
                        เลือกแล้ว <strong id="productionBackupSelectedQty">0</strong> / ${backupOption.requiredQty} ชิ้น
                    </div>
                </div>
                <div class="production-backup-lot-list">
                    ${lotRows || '<div class="production-backup-lot-empty">ไม่พบข้อมูลล็อต กรุณาตรวจสอบข้อมูลสต็อกสำรอง</div>'}
                </div>
            </section>`;
        }

        modal.style.display = 'flex';
        if (backupBtn) {
            backupBtn.style.display = canUseBackup ? '' : 'none';
            backupBtn.disabled = true;
            backupBtn.textContent = canUseBackup
                ? `📦 เลือกล็อตให้ครบ ${backupOption.requiredQty} ชิ้น`
                : '📦 ใช้สต็อกสำรอง';
        }

        const componentCheckboxes = [...list.querySelectorAll('.component-checkbox')];
        const selectAllCheckbox = list.querySelector('#componentsSelectAll');
        const selectionSummary = list.querySelector('#componentsSelectionSummary');
        const getSelectedComponents = () => normalizedComps.filter(component =>
            componentCheckboxes.some(input => input.dataset.rowKey === component.row_key && input.checked)
        );
        // ชิ้นที่เอาติ๊กออกแต่ยังต้องใช้ (need > 0) = ข้ามตัด → ต้องมีเหตุผล
        const skipBoxes = [...list.querySelectorAll('.component-skip')];
        const skipAllBox = list.querySelector('#componentsSkipAll');
        const skipAllSelect = list.querySelector('#componentsSkipAllReason');
        const skipNoteInput = list.querySelector('#componentsSkipNote');
        const skipAllFromWrap = list.querySelector('#componentsSkipAllFromWrap');
        const skipAllFrom = list.querySelector('#componentsSkipAllFrom');
        const skipSelectOf = key => list.querySelector(`select[data-skip-reason="${CSS.escape(key)}"]`);
        const skipReasonOf = c => skipSelectOf(c.row_key)?.value || '';
        const skipFromSelectOf = key => list.querySelector(`select[data-skip-from="${CSS.escape(key)}"]`);
        const skipFromOf = c => skipFromSelectOf(c.row_key)?.value || '';
        const getSkippedComponents = () => {
            const skipped = normalizedComps.filter(c => (parseInt(c.need) || 0) > 0
                && !componentCheckboxes.some(input => input.dataset.rowKey === c.row_key && input.checked));
            // เลือก "ใช้เหตุผลเดียวกันทั้งหมด" ไว้แล้ว → ชิ้นที่เพิ่งเอาติ๊กออกได้เหตุผลนั้นด้วย
            if (skipAllSelect && skipAllSelect.value) skipped.forEach(c => {
                const s = skipSelectOf(c.row_key);
                if (s && !s.value) s.value = skipAllSelect.value;
            });
            // เลือก "ตัดจาก" ให้ทุกชิ้นไว้แล้ว → ชิ้นตัดสดที่ยังไม่ได้เลือก ได้ค่านั้นด้วย
            if (skipAllFrom && skipAllFrom.value) skipped.forEach(c => {
                const s = skipFromSelectOf(c.row_key);
                if (s && !s.value && skipReasonOf(c) === 'cut_fresh') s.value = skipAllFrom.value;
            });
            return skipped;
        };
        const gateEl = document.getElementById('componentsGate');
        const panelSkipChk = list.querySelector('#panelSkip');
        const panelSkipFields = list.querySelector('#panelSkipFields');
        const panelSkipReason = list.querySelector('#panelSkipReason');
        const panelSkipNote = list.querySelector('#panelSkipNote');
        const updateComponentSelectionState = () => {
            const selectedComponents = getSelectedComponents();
            const selectedCount = selectedComponents.length;
            const selectedNeedTotal = selectedComponents.reduce((sum, item) => sum + (parseInt(item.need) || 0), 0);
            const selectedInsufficient = selectedComponents.some(c => (parseInt(c.have) || 0) < (parseInt(c.need) || 0));

            componentCheckboxes.forEach(input => {
                input.closest('.component-select-row')?.classList.toggle('is-excluded', !input.checked);
            });

            if (selectionSummary) {
                selectionSummary.textContent = selectedCount > 0
                    ? `เลือก ${selectedCount} รายการ · รวมใช้ ${selectedNeedTotal} ชิ้น`
                    : 'ไม่ได้เลือกวัสดุ';
            }

            if (selectAllCheckbox) {
                const checkedCount = componentCheckboxes.filter(input => input.checked).length;
                selectAllCheckbox.checked = checkedCount === componentCheckboxes.length;
                selectAllCheckbox.indeterminate = checkedCount > 0 && checkedCount < componentCheckboxes.length;
            }

            const panelsN = getPanelsUsed().reduce((s, p) => s + p.qty, 0);
            const netsN = getPanelsUsed().filter(p => p.type === 'net').reduce((s, p) => s + p.qty, 0);
            const pTag = panelNetOnly(panelOption) ? ['🕸️', 'มุ้ง'] : ['🪟', 'บาน'];
            const pb = getPrebuiltUsed();
            const pbN = pb.frame + pb.leaf + pb.net + pb.pattern;
            const reduced = panelsN || pb.frame || pb.leaf || pb.net;

            // ชิ้นที่เอาติ๊กออก (ยังต้องใช้ > 0) → ต้องเลือกเหตุผลทีละชิ้น หรือ "ใช้เหตุผลเดียวกันทั้งหมด"
            const skipped = getSkippedComponents();
            const asked = skipped.filter(c => !autoOf(c));
            const autoCut = skipped.length - asked.length;
            const skippedKeys = new Set(skipped.map(c => c.row_key));
            skipBoxes.forEach(box => {
                box.hidden = !skippedKeys.has(box.dataset.skipKey);
                const auto = autoOf(byKey.get(box.dataset.skipKey) || {});
                box.classList.toggle('is-auto', auto);
                box.querySelector('.skip-auto-text')?.toggleAttribute('hidden', !auto);
                box.querySelector('.skip-ask')?.toggleAttribute('hidden', auto);
                box.querySelector('select[data-skip-reason]')?.toggleAttribute('hidden', auto);
                // ตัดสด → โชว์ช่อง "ตัดจากอะไร" · เปลี่ยนเหตุผลเป็นอย่างอื่น → ล้างค่าทิ้ง
                const fromSel = box.querySelector('select[data-skip-from]');
                if (fromSel) {
                    const fresh = !auto && skipReasonOf({ row_key: box.dataset.skipKey }) === 'cut_fresh';
                    fromSel.hidden = !fresh;
                    if (!fresh) fromSel.value = '';
                    const note = box.querySelector('.skip-from-note');
                    if (note) {
                        const t = fresh ? skipFromNote(fromSel.value, isGlassComponent(byKey.get(box.dataset.skipKey) || {}), order.product_code) : '';
                        note.textContent = t;
                        note.hidden = !t;
                    }
                }
            });
            if (skipAllBox) skipAllBox.hidden = asked.length === 0;
            const askedFresh = asked.filter(c => skipReasonOf(c) === 'cut_fresh');
            if (skipAllFromWrap) skipAllFromWrap.hidden = askedFresh.length === 0;
            const noFrom = askedFresh.filter(c => !skipFromOf(c));
            const noFromKeys = new Set(noFrom.map(c => c.row_key));
            skipBoxes.forEach(box => box.classList.toggle('is-missing-from', noFromKeys.has(box.dataset.skipKey)));
            const untickBtn = list.querySelector('#componentsUntickNever');
            if (untickBtn) untickBtn.hidden = !selectedComponents.some(autoOf);
            const noReason = asked.filter(c => !skipReasonOf(c));
            skipBoxes.forEach(box => box.classList.toggle('is-missing',
                !box.hidden && !box.classList.contains('is-auto') && !skipReasonOf({ row_key: box.dataset.skipKey })));

            // 🪟 มีบานเก็บ → ต้องตอบ: ใส่จำนวนที่ใช้ หรือติ๊ก "ไม่ใช้บานเก็บ" + เหตุผล
            const panelSkipOn = !!(panelSkipChk && panelSkipChk.checked);
            if (panelSkipFields) panelSkipFields.hidden = !panelSkipOn;
            if (panelSkipNote) panelSkipNote.hidden = !(panelSkipOn && panelSkipReason?.value === 'panel_other');
            panelInputs.forEach(i => { i.disabled = panelSkipOn; });
            const panelAnswered = !panelOption || panelsN > 0 || pb.frame > 0 || pb.leaf > 0 || pb.net > 0
                || (panelSkipOn && !!panelSkipReason?.value
                    && (panelSkipReason.value !== 'panel_other' || (panelSkipNote?.value || '').trim().length >= 3));
            list.querySelector('.panel-use')?.classList.toggle('is-unanswered', !panelAnswered);

            const problems = [];
            if (selectedInsufficient) {
                const allShort = selectedComponents.filter(c => (parseInt(c.have) || 0) < (parseInt(c.need) || 0));
                allShort.filter(c => c.steel_locked).forEach(c => problems.push(steelShortText(c)));
                const shortRows = allShort.filter(c => !c.steel_locked);
                const shortList = shortRows.map(c => c.component_product_code);
                if (shortRows.length) problems.push(shortRows.every(autoOf)
                    ? `✂️ ชิ้นที่ไม่เคยมีของในสต็อกยังติ๊กอยู่ ${shortList.length} รายการ (${shortList.slice(0, 3).join(', ')}${shortList.length > 3 ? ' …' : ''}) — เอาติ๊กออก (ตัดสด ไม่ต้องเลือกเหตุผล)`
                    : `❌ ชิ้นที่ติ๊กไว้มีของในระบบไม่พอ ${shortList.length} รายการ (${shortList.slice(0, 3).join(', ')}${shortList.length > 3 ? ' …' : ''}) — ลงรับของก่อน หรือเอาติ๊กออกแล้วเลือกเหตุผล`);
            }
            if (noReason.length) problems.push(`⚠️ ยังไม่ได้เลือกเหตุผลที่ข้าม ${noReason.length} รายการ`);
            if (noFrom.length) problems.push(`✂️ ตัดสด — ยังไม่ได้เลือกว่าตัดจากอะไร ${noFrom.length} รายการ (แผ่นใหญ่/เส้นเต็ม · ชิ้นที่ใหญ่กว่า · เศษ)`);
            if (!panelAnswered) {
                problems.push(!panelSkipOn
                    ? pTag[0] + ' มี' + pTag[1] + 'เก็บ — ใส่จำนวน' + pTag[1] + 'ที่ใช้ หรือติ๊ก "ไม่ใช้' + pTag[1] + 'เก็บ" แล้วเลือกเหตุผล'
                    : (panelSkipReason?.value === 'panel_other'
                        ? pTag[0] + ' พิมพ์หมายเหตุว่าทำไมไม่ใช้' + pTag[1] + 'เก็บ (อย่างน้อย 3 ตัวอักษร)'
                        : pTag[0] + ' เลือกเหตุผลที่ไม่ใช้' + pTag[1] + 'เก็บ'));
            }
            if (gateEl) {
                gateEl.innerHTML = problems.map(p => `<div>${esc(p)}</div>`).join('');
                gateEl.hidden = problems.length === 0;
            }

            const blocked = problems.length > 0;
            confirmBtn.disabled = blocked;
            confirmBtn.style.cursor = blocked ? 'not-allowed' : '';
            confirmBtn.title = blocked ? problems.join('\n') : '';
            const skipText = (autoCut ? ` · ตัดสด ${autoCut} รายการ` : '') + (asked.length ? ` · ข้าม ${asked.length} รายการ` : '');
            confirmBtn.textContent = selectedCount > 0
                ? `ยืนยันและตัด ${reduced ? selectedComponents.filter(c => (parseInt(c.need) || 0) > 0).length : selectedCount} รายการ${panelsN ? ' · ใช้' + [panelsN > netsN ? 'บานเก็บ ' + (panelsN - netsN) : '', netsN ? 'มุ้งเก็บ ' + netsN : ''].filter(Boolean).join(' + ') + ' บาน' : ''}${pbN ? ` · หยิบของประกอบรอ ${pbN}` : ''}${skipText}`
                : (pbN ? `หยิบของประกอบรอ ${pbN} (ไม่ตัดวัสดุ)${skipText}` : `ยืนยันโดยไม่ตัดวัสดุ${skipText}`);
        };

        // 🪟 ใช้บานเก็บ: ลดจำนวนวัสดุที่ต้องตัดตามสูตรต่อบาน
        if (window.PanelPicker) PanelPicker.loadPhotos(db, list);
        const panelInputs = [...list.querySelectorAll('input[data-pu]')];
        const getPanelsUsed = () => panelInputs
            .map(i => ({ type: i.dataset.pu, qty: Math.max(0, Math.min(parseInt(i.value, 10) || 0, Number(i.max) || 0)) }))
            .filter(p => p.qty > 0);
        // 🧰 หยิบของประกอบรอ: กรอบกลาง/ชุดบาน/มุ้ง ลดวัสดุส่วนนั้นตามจำนวนชุดที่หยิบ · เส้นลายไม่มีใน BOM (นับอย่างเดียว)
        const prebuiltInputs = [...list.querySelectorAll('input[data-pb]')];
        const getPrebuiltUsed = () => {
            const r = { frame: 0, leaf: 0, net: 0, pattern: 0 };
            prebuiltInputs.forEach(i => { r[i.dataset.pb] = Math.max(0, Math.min(parseInt(i.value, 10) || 0, Number(i.max) || 0)); });
            return r;
        };
        const applyPanelUse = () => {
            const used = getPanelsUsed();
            const pb = getPrebuiltUsed();
            const pbSets = (prebuiltOption && prebuiltOption.sets) || 1;
            // บานมุ้ง = BOM ต่อชุด × บานมุ้งที่ใช้ ÷ บานมุ้งต่อชุด (ตรงกับฐานข้อมูล) · บานกระจก = สูตรต่อบาน × จำนวน
            const netPer = (((panelOption && panelOption.layout && panelOption.layout.net) || 1) * ((panelOption && panelOption.sets) || 1));
            normalizedComps.forEach(c => {
                const base = parseInt(c.base_need) || 0;
                let red = 0;
                used.forEach(p => {
                    const rec = (panelOption && panelOption.recipes[p.type]) || {};
                    if (!(c.part in rec)) return;
                    red += p.type === 'net' ? Math.floor(base * p.qty / netPer) : rec[c.part] * p.qty;
                });
                if (pb.frame || pb.leaf || pb.net) {
                    const g = prebuiltPartGroup(c.component_product_code);
                    const n = g === 'frame' ? pb.frame : g === 'leaf' ? pb.leaf : g === 'net' ? pb.net : 0;
                    if (n) red += Math.round(base * n / pbSets);
                }
                c.need = Math.max(0, base - red);
                const el = list.querySelector(`[data-need-key="${CSS.escape(c.row_key)}"]`);
                if (el) el.innerHTML = c.need === c.base_need ? String(c.need)
                    : `<s style="opacity:.5">${c.base_need}</s> → ${c.need}`;
                // 🏗️ หยิบกรอบที่ใส่โครงเหล็กไว้แล้ว → ไม่ต้องรอโครง เอาป้ายเตือนออก (28/12/2569)
                if (isSteelComponent(c)) {
                    const enough = c.need <= c.have;
                    const warn = list.querySelector(`[data-steel-warn="${CSS.escape(c.row_key)}"]`);
                    if (warn) warn.hidden = enough;
                    const tag = list.querySelector(`[data-steel-tag="${CSS.escape(c.row_key)}"]`);
                    if (tag) tag.textContent = !enough ? '⛔ ต้องรอรับโครงเข้า' : c.need < c.base_need ? '🧰 อยู่ในกรอบที่หยิบแล้ว' : '🏗️ ประตูทุกใบต้องใช้';
                }
            });
            updateComponentSelectionState();
        };
        panelInputs.forEach(i => i.addEventListener('input', applyPanelUse));
        const panelFillBtn = list.querySelector('#panelUseFill');
        if (panelFillBtn) panelFillBtn.addEventListener('click', () => {
            if (panelSkipChk) panelSkipChk.checked = false;
            panelInputs.forEach(i => { i.value = i.max; });
            applyPanelUse();
        });
        prebuiltInputs.forEach(i => i.addEventListener('input', applyPanelUse));
        const prebuiltFillBtn = list.querySelector('#prebuiltUseFill');
        if (prebuiltFillBtn) prebuiltFillBtn.addEventListener('click', () => {
            prebuiltInputs.forEach(i => { i.value = i.max; });
            applyPanelUse();
        });
        componentCheckboxes.forEach(input => input.addEventListener('change', updateComponentSelectionState));
        const untickNeverBtn = list.querySelector('#componentsUntickNever');
        if (untickNeverBtn) untickNeverBtn.addEventListener('click', () => {
            const keys = new Set(normalizedComps.filter(autoOf).map(c => c.row_key));
            componentCheckboxes.forEach(input => { if (keys.has(input.dataset.rowKey)) input.checked = false; });
            updateComponentSelectionState();
        });
        skipBoxes.forEach(box => box.querySelectorAll('select').forEach(s => s.addEventListener('change', updateComponentSelectionState)));
        if (skipAllSelect) skipAllSelect.addEventListener('change', () => {
            if (skipAllSelect.value) getSkippedComponents().forEach(c => {
                const s = skipSelectOf(c.row_key);
                if (s) s.value = skipAllSelect.value;
            });
            updateComponentSelectionState();
        });
        if (skipAllFrom) skipAllFrom.addEventListener('change', () => {
            if (skipAllFrom.value) getSkippedComponents().forEach(c => {
                const s = skipFromSelectOf(c.row_key);
                if (s && skipReasonOf(c) === 'cut_fresh') s.value = skipAllFrom.value;
            });
            updateComponentSelectionState();
        });
        if (panelSkipChk) panelSkipChk.addEventListener('change', () => {
            if (panelSkipChk.checked) panelInputs.forEach(i => { i.value = 0; });
            applyPanelUse();
            if (panelSkipChk.checked) panelSkipReason?.focus();
        });
        if (panelSkipReason) panelSkipReason.addEventListener('change', () => {
            updateComponentSelectionState();
            if (panelSkipReason.value === 'panel_other') panelSkipNote?.focus();
        });
        if (panelSkipNote) panelSkipNote.addEventListener('input', updateComponentSelectionState);
        if (selectAllCheckbox) {
            selectAllCheckbox.addEventListener('change', () => {
                componentCheckboxes.forEach(input => {
                    if (!input.disabled) input.checked = selectAllCheckbox.checked;   // โครงเหล็กติ๊กออกไม่ได้
                });
                updateComponentSelectionState();
            });
        }

        const lotInputs = lotPicker
            ? [...lotPicker.querySelectorAll('.production-backup-lot-qty')]
            : [];
        const getSelectedAllocations = () => lotInputs
            .map(input => ({
                lot_id: input.dataset.lotId,
                qty: Math.max(0, parseInt(input.value) || 0)
            }))
            .filter(item => item.qty > 0);
        const updateSelectedLots = () => {
            lotInputs.forEach(input => {
                const max = Math.max(0, parseInt(input.max) || 0);
                const value = Math.max(0, Math.min(parseInt(input.value) || 0, max));
                if (String(value) !== input.value) input.value = value;
            });
            const total = getSelectedAllocations().reduce((sum, item) => sum + item.qty, 0);
            const totalEl = lotPicker?.querySelector('#productionBackupSelectedQty');
            if (totalEl) {
                totalEl.textContent = total;
                totalEl.classList.toggle('is-complete', total === backupOption?.requiredQty);
            }
            if (backupBtn && canUseBackup) {
                backupBtn.disabled = total !== backupOption.requiredQty;
                backupBtn.textContent = total === backupOption.requiredQty
                    ? `📦 ยืนยันใช้ล็อตที่เลือก ${total} ชิ้น`
                    : `📦 เลือกล็อตให้ครบ ${backupOption.requiredQty} ชิ้น (${total}/${backupOption.requiredQty})`;
            }
        };
        lotInputs.forEach(input => input.addEventListener('input', updateSelectedLots));
        updateSelectedLots();
        // ไม่เคยมีของ + ไม่พอ → เอาติ๊กออกให้ตั้งแต่เปิด (ตกลงกันไว้ 23/10: เริ่มผลิตต้องติ๊กออก)
        const neverShortKeys = new Set(neverShort.map(c => c.row_key));
        componentCheckboxes.forEach(input => { if (neverShortKeys.has(input.dataset.rowKey)) input.checked = false; });
        updateComponentSelectionState();

        const onDone = (result) => {
            modal.style.display = 'none';
            if (lotPicker) lotPicker.innerHTML = '';
            confirmBtn.onclick = null;
            if (backupBtn) backupBtn.onclick = null;
            if (cancelBtn) cancelBtn.onclick = null;
            if (closeBtn) closeBtn.onclick = null;
            modal.onclick = null;
            resolve(result);
        };

        confirmBtn.onclick = () => {
            const pb = getPrebuiltUsed();
            const pbN = pb.frame + pb.leaf + pb.net + pb.pattern;
            if (pbN && getPanelsUsed().length) {
                alert('ใช้บานเก็บ (สต๊อกบาน) กับของประกอบรอในใบเดียวกันไม่ได้ — เลือกอย่างใดอย่างหนึ่ง');
                return;
            }
            updateComponentSelectionState();
            if (confirmBtn.disabled) return;   // กันกดผ่านตอนยังตอบไม่ครบ (ปุ่มถูกปิดอยู่แล้ว)

            // รายการที่ข้าม → ส่งไปจดลงสมุดก่อนตัดสต็อก
            const note = (skipNoteInput?.value || '').trim();
            const skips = getSkippedComponents().map(c => ({
                kind: 'component',
                code: String(c.component_product_code || '').trim(),
                name: c.component_product_name || '',
                need: parseInt(c.need) || 0,
                have: parseInt(c.have) || 0,
                reason: autoOf(c) ? 'never_stocked' : skipReasonOf(c),
                cut_from: !autoOf(c) && skipReasonOf(c) === 'cut_fresh' ? (skipFromOf(c) || null) : null,
                note: autoOf(c) ? '' : note
            }));
            if (panelOption && panelSkipChk && panelSkipChk.checked && !getPanelsUsed().length && !pb.frame && !pb.leaf && !pb.net) {
                skips.push({
                    kind: 'panel',
                    code: 'บานเก็บ',
                    name: panelOption.types.map(t => `${PANEL_LABEL[t.type] || t.type} ${t.max}${t.loc ? ' 📍' + t.loc : ''}`).join(' · ')
                        + (panelOption.fromTwin ? ` (มีของ ${panelOption.twin})` : '')
                        + (panelOption.fromNet && panelOption.netStock
                            ? ` (มุ้งของ ${panelOption.netStock.others.map(x => x.sku).join(', ')})` : ''),
                    need: panelOption.types.reduce((s, t) => s + (t.max || 0), 0),
                    have: panelOption.types.reduce((s, t) => s + (t.have || 0), 0),
                    reason: panelSkipReason.value,
                    note: (panelSkipNote?.value || '').trim()
                });
            }
            onDone({
                mode: 'components',
                selectedComponents: getSelectedComponents(),
                panels: getPanelsUsed(),
                prebuilt: pbN ? pb : null,
                skips
            });
        };
        if (backupBtn) backupBtn.onclick = () => {
            const allocations = getSelectedAllocations();
            const total = allocations.reduce((sum, item) => sum + item.qty, 0);
            if (total !== backupOption.requiredQty) {
                alert(`กรุณาเลือกจำนวนจากหมายเหตุรวมให้ครบ ${backupOption.requiredQty} ชิ้น`);
                return;
            }
            const confirmed = window.confirm(
                `ยืนยันใช้สต็อกสำรอง ${backupOption.requiredQty} ชิ้นสำหรับออเดอร์ ${order.order_number || order.id}?\nออเดอร์จะเปลี่ยนเป็นผลิตสำเร็จแล้วทันที`
            );
            if (confirmed) onDone({ mode: 'backup', allocations });
        };
        if (cancelBtn) cancelBtn.onclick = () => onDone(false);
        if (closeBtn) closeBtn.onclick = () => onDone(false);
        modal.onclick = (e) => { if (e.target === modal) onDone(false); };
    });
}

function closeComponentsModal() {
    const modal = document.getElementById('componentsModal');
    if (modal) modal.style.display = 'none';
}

async function rpcDeductComponentsForOrder(order) {
    try {
        const { data, error } = await db.rpc('rpc_deduct_components_for_order', { p_order_id: order.id });
        if (error) throw error;
        if (data && data.status === 'ok') return true;
        if (data && data.status === 'error') throw new Error(data.message || 'RPC reported error');
        return true;
    } catch (err) {
        throw err;
    }
}

async function rpcDeductSelectedComponentsForOrder(order, selectedComponents = []) {
    try {
        const selectedCodes = [...new Set(
            (selectedComponents || [])
                .map(item => String(item?.component_product_code || '').trim())
                .filter(Boolean)
        )];
        const { data, error } = await db.rpc('rpc_deduct_selected_components_for_order', {
            p_order_id: order.id,
            p_selected_component_codes: selectedCodes
        });
        if (error) throw error;
        if (data && data.status === 'ok') return data;
        if (data && data.status === 'error') throw new Error(data.message || 'RPC reported error');
        return data || { stock_deducted: selectedCodes.length > 0 };
    } catch (err) {
        throw err;
    }
}

// ─── ย้อนกลับพิเศษ (คืนวัสดุ) สำหรับใบที่จ่ายวัสดุแล้ว ─────────────────
// ใช้ตอนจ่ายวัสดุผิด เช่น ใช้ชุดสำรองไปแล้วแต่ยังกดจ่ายวัสดุซ้ำ
// คืนวัสดุทั้งหมดตามยอดที่ตัดไปจริง แล้วใบกลับเป็น "รอผลิต" (เลขที่ผลิตเดิม)
// งานจริงทำในฐานข้อมูล rpc_force_revert_dispatched_order (ตรวจสิทธิ์ซ้ำอีกชั้น)
function canForceRevertDispatched() {
    return window.auth?.role === 'Ceo' || window.auth?.hasPermission?.('action_force_revert_dispatched') === true;
}

async function forceRevertDispatched(order) {
    const id = order.id;
    const { data: logs, error } = await db
        .from('stock_movement_log')
        .select('item_name, old_qty, new_qty, dispatched, dispatched_by')
        .like('reason', 'ตัดสต็อกอัตโนมัติ (เริ่มผลิต%')
        .like('reason', `%ID ออเดอร์: ${id}%`)
        .order('id');
    if (error) { alert('❌ ดึงรายการวัสดุไม่สำเร็จ: ' + error.message); return; }
    const items = (logs || []).map(l => `  • ${l.item_name || '-'}  ${Math.max(0, (l.old_qty || 0) - (l.new_qty || 0))} ชิ้น${l.dispatched ? '  (จ่ายแล้ว' + (l.dispatched_by ? ' โดย ' + l.dispatched_by : '') + ')' : ''}`);
    const shown = items.slice(0, 15).join('\n') + (items.length > 15 ? `\n  • ... และอีก ${items.length - 15} รายการ` : '');

    const ok = confirm(
        `⚠️ ใบนี้จ่ายวัสดุไปแล้ว (#${order.order_number || id})\n\n` +
        `ต้องการ "ย้อนกลับพิเศษ (คืนวัสดุ)" ไหม?\n` +
        `ระบบจะคืนวัสดุ ${items.length} รายการนี้เข้าสต็อกทั้งหมด แล้วย้ายใบกลับเป็น "รอผลิต" (เลขที่ผลิตเดิม):\n\n` +
        `${shown || '  (ไม่พบรายการวัสดุที่ตัดไว้)'}\n\n` +
        `❗ ต้องนำวัสดุเหล่านี้กลับเข้าคลังจริงด้วย ไม่งั้นสต็อกในระบบจะเกินของจริง`
    );
    if (!ok) return;

    const reason = (prompt('เหตุผลที่ย้อนกลับพิเศษ (จำเป็น) เช่น "ใช้ชุดสำรองแทน จ่ายวัสดุซ้ำ"') || '').trim();
    if (reason.length < 3) { alert('❌ ต้องใส่เหตุผลอย่างน้อย 3 ตัวอักษร — ยังไม่ได้ย้อนกลับ'); return; }
    if (!(await window.PanelRevertAsk.ask(db, order))) return;   // 🪟 บานเก่าที่หยิบมา ดีหรือเสีย

    const { data, error: rpcError } = await db.rpc('rpc_force_revert_dispatched_order', { p_order_id: id, p_reason: reason });
    if (rpcError) {
        log(`❌ ย้อนกลับพิเศษไม่สำเร็จ: ${rpcError.message}`, 'error');
        alert('❌ ย้อนกลับพิเศษไม่สำเร็จ: ' + rpcError.message);
        return;
    }
    log(`↩️ ย้อนกลับพิเศษ [${order.order_number || id}] คืนวัสดุ ${data?.returned ?? 0} รายการ — ${reason}`, 'success');
    alert(`✅ ย้อนกลับพิเศษเรียบร้อย\nคืนวัสดุเข้าสต็อก ${data?.returned ?? 0} รายการ · ใบกลับเป็น "รอผลิต" แล้ว`);
    await loadData();
}

async function rpcReturnComponentsForOrder(order) {
    try {
        const { data, error } = await db.rpc('rpc_return_components_for_order', { p_order_id: order.id });
        if (error) throw error;
        if (data && data.status === 'ok') return true;
        if (data && data.status === 'error') throw new Error(data.message || 'RPC reported error');
        return true;
    } catch (err) {
        throw err;
    }
}

async function performDeduction(order) {
    try {
        let comps = await fetchComponentsForOrder(order);
        const orderQty = parseInt(order.quantity) || 1;
        let isBOM = true;

        if (!comps || comps.length === 0) {
            isBOM = false;
            comps = [{
                component_product_code: order.product_code || order.product_name || 'ไม่ระบุ',
                component_qty: 1
            }];
            log(`ไม่มี BOM สำหรับ ${order.product_name} — จะตัดสต็อกแบบ 1:1`, 'info');
        }

        const codes = comps.map(c => c.component_product_code);
        const [stockItems, neverStocked] = await Promise.all([fetchStockLevels(codes), fetchNeverStocked(codes)]);
        const stockMap = {};
        stockItems.forEach(item => {
            stockMap[item.product_code] = item.quantity;
        });
                
        const compsWithNeed = comps.map(c => {
            const need = (parseInt(c.component_qty) || 1) * orderQty;
            const have = stockMap[c.component_product_code] ?? 0;
            const stockItem = stockItems.find(item => 
                String(item.product_code).trim() === String(c.component_product_code).trim() ||
                String(item.product_name).trim() === String(c.component_product_code).trim()
            );
            const component_product_name = stockItem ? stockItem.product_name : '';
            return { component_product_code: c.component_product_code, component_product_name, need, have,
                never_stocked: !isSteelComponent(c) && neverStocked.has(String(c.component_product_code || '').trim()),
                steel_locked: isSteelComponent(c) && window.auth?.role !== 'Ceo' };
        });
        const steelShort = compsWithNeed.filter(c => isSteelComponent(c) && c.have < c.need);
        await Promise.all(steelShort.map(async c => { c.steel_info = await fetchSteelIncoming(c.component_product_code); }));

        const backupOption = await fetchBackupStockOption(order);
        const panelOption = isBOM ? await getPanelUseOption(order) : null;
        const prebuiltOption = isBOM ? getPrebuiltUseOption(order) : null;
        const deductionMode = await openComponentsModal(order, compsWithNeed, backupOption, panelOption, prebuiltOption);
        if (!deductionMode) return false;

        if (deductionMode?.mode === 'backup') {
            await rpcUseBackupStockForOrder(order, deductionMode.allocations);
            log(`📦 ใช้สต็อกสำรองสำหรับออเดอร์ ${order.order_number || order.id} สำเร็จ`, 'success');
            return { mode: 'backup', stockDeducted: true };
        }

        const selectedComponents = Array.isArray(deductionMode?.selectedComponents)
            ? deductionMode.selectedComponents
            : compsWithNeed;

        // ✂️ ข้ามตัดวัสดุ / ไม่ใช้บานเก็บ → จดเหตุผลลงสมุดก่อน (จดไม่ได้ = ไม่เริ่มผลิต)
        // ตัดสต็อก/เปลี่ยนสถานะไม่สำเร็จ → ลบชุดที่จดทิ้ง (ฐานข้อมูลไม่ยอมลบถ้าใบตัดสต็อกไปแล้ว)
        const skips = Array.isArray(deductionMode?.skips) ? deductionMode.skips : [];
        let skipBatch = null;
        if (skips.length) {
            skipBatch = newSkipBatchId();
            const { error: skipErr } = await db.rpc('rpc_production_skip_log', {
                p_order_id: order.id, p_batch: skipBatch, p_items: skips
            });
            if (skipErr) throw new Error(`จดเหตุผลที่ข้ามไม่สำเร็จ ยังไม่ได้เริ่มผลิต — ${skipErr.message}`);
            log(`⚠️ จดรายการที่ข้าม ${skips.length} รายการ ให้ฝ่ายสต๊อกตามลงยอด`, 'warn');
        }
        let pathResult;
        try {
        pathResult = await (async () => {
        // 🧰 หยิบของประกอบรอ → หักสต็อกประกอบรอ + ตัดวัสดุเฉพาะส่วนที่ขาด (ทำในฐานข้อมูลทีเดียว)
        const prebuiltUse = deductionMode?.prebuilt || null;
        if (isBOM && prebuiltUse && (prebuiltUse.frame || prebuiltUse.leaf || prebuiltUse.net || prebuiltUse.pattern)) {
            const { data, error } = await db.rpc('rpc_deduct_components_with_prebuilt', {
                p_order_id: order.id,
                p_selected_component_codes: [...new Set(selectedComponents.map(c => String(c.component_product_code || '').trim()).filter(Boolean))],
                p_use: prebuiltUse
            });
            if (error) throw error;
            log(`🧰 หยิบของประกอบรอ (กรอบกลาง ${prebuiltUse.frame} · ชุดบาน ${prebuiltUse.leaf} · มุ้ง ${prebuiltUse.net} · ลาย ${prebuiltUse.pattern}) · ตัดวัสดุลดลง ${data?.saved_pieces ?? 0} ชิ้น`, 'success');
            return { mode: 'components', stockDeducted: data?.stock_deducted === true, prebuiltTaken: true };
        }

        if (selectedComponents.length === 0) {
            log(`ℹ️ ผู้ใช้เลือกไม่ตัดวัสดุสำหรับออเดอร์ ${order.order_number || order.id}`, 'info');
            return { mode: 'components', stockDeducted: false };
        }

        let deductionResult;
        const panelsUsed = Array.isArray(deductionMode?.panels) ? deductionMode.panels : [];
        if (isBOM && panelsUsed.length) {
            // ใช้บานเก็บ → ตัดวัสดุน้อยลง + หักบานออกจากสต๊อกบาน (ทำในฐานข้อมูลทีเดียว)
            const { data, error } = await db.rpc('rpc_deduct_components_with_panels', {
                p_order_id: order.id,
                p_selected_component_codes: [...new Set(selectedComponents.map(c => String(c.component_product_code || '').trim()).filter(Boolean))],
                p_panels: panelsUsed
            });
            if (error) throw error;
            deductionResult = data || { stock_deducted: true };
            log(`🪟 ใช้บานเก็บ ${data?.panels_used ?? ''} บาน · ตัดวัสดุลดลง ${data?.saved_pieces ?? 0} ชิ้น`, 'success');
        } else if (isBOM) {
            if (selectedComponents.length === compsWithNeed.length) {
                await rpcDeductComponentsForOrder(order);
                deductionResult = { stock_deducted: true };
            } else {
                deductionResult = await rpcDeductSelectedComponentsForOrder(order, selectedComponents);
            }
        } else {
            await deductSingleStockForOrder(order);
            deductionResult = { stock_deducted: true };
        }
                
        log(`ตัดสต็อกสำเร็จสำหรับออเดอร์ ${order.order_number || order.id}`, 'success');
        return {
            mode: 'components',
            stockDeducted: deductionResult?.stock_deducted === true
        };
        })();
        } catch (deductErr) {
            await cancelSkipBatch(skipBatch);
            throw deductErr;
        }
        return { ...pathResult, skipBatch };
    } catch (err) {
        log(`การตัดสต็อกล้มเหลว: ${err.message}`, 'error');
        throw err;
    }
}

async function performReturn(order) {
    try {
        log(`กำลังดำเนินการคืนสต็อกสำหรับ [${order.order_number || order.id}]...`);
                
        const comps = await fetchComponentsForOrder(order);
        if (!comps || comps.length === 0) {
            log(`ไม่มี BOM สำหรับ ${order.product_code || order.product_name} — ใช้การคืนสต็อกแบบ 1:1`, 'warn');
            return await returnSingleStockForOrder(order);
        }

        await rpcReturnComponentsForOrder(order);
        log(`คืนสต็อกสำเร็จ (RPC) สำหรับออเดอร์ ${order.order_number || order.id}`, 'success');
        return true;
    } catch (err) {
        log(`Return stock failed: ${err.message}`, 'error');
        throw err;
    }
}

// ─── ORDER CARD RENDER ──────────────────────────
function isValidProductionNumberString(value) {
    return /^\s*\d+\/\d{1,2}\s*$/.test(String(value));
}

function normalizeProductionNumberString(value) {
    const raw = String(value || '').trim();
    const match = /^(\d+)\/(\d{1,2})$/.exec(raw);
    if (!match) return null;
    const sequence = parseInt(match[1], 10);
    const day = parseInt(match[2], 10);
    if (!Number.isInteger(sequence) || sequence < 1 || day < 1 || day > 31) return null;
    return `${sequence}/${day}`;
}

function formatProductionNumberLabel(order) {
    if (order?.production_number) {
        const normalized = normalizeProductionNumberString(order.production_number);
        if (normalized) return normalized;
    }
    return 'ยังไม่กำหนด';
}

function renderOrderCard(o) {
    const status = o.tracking_status;
    const canCancel = window.auth?.hasPermission?.('action_cancel_order') === true;
    const canDelete = window.auth?.hasPermission?.('action_delete_order') === true;
    const canEditProductionNumber = window.auth?.hasPermission?.('action_edit_production_number') === true;
    const canRevert = window.auth?.role === 'Ceo' || window.auth?.hasPermission?.('action_revert_production_order') === true;
    const platCls = { Shopee: 'p-shopee', Lazada: 'p-lazada', TikTok: 'p-tiktok' }[o.platform] || 'p-other';
    const cardCls = status === STATUS_QC_DONE ? 'is-qcdone'
        : (status === STATUS_DONE ? 'is-done' : (status === STATUS_PRODUCING ? 'is-producing' : 'is-pending'));
    // สีแยก บาน / มุ้ง (เจ้าของสั่ง 23/12/2569): เขียว = บาน · ชมพู = มุ้ง (เปลี่ยน 26/12/2569) · มีทั้งคู่ = 2 แถบ
    const canPanel = panelKindsUsable(o), canPb = prebuiltKindsUsable(o);
    const usedPanel = panelKindsUsed(o), usedPb = prebuiltKindsUsed(o);
    const canAny = canPanel.glass || canPanel.net || canPb.glass || canPb.net;
    const usedAny = usedPanel.glass || usedPanel.net || usedPb.glass || usedPb.net;
    const kindsShown = canAny ? [canPanel, canPb] : [usedPanel, usedPb];
    const panelCls = (canAny ? ' has-panels' : (usedAny ? ' used-panels' : ''))
        + (canAny || usedAny ? panelKindCls(kindsShown.some(k => k.glass), kindsShown.some(k => k.net)) : '');

    let badgeHtml = '';
    let actionsHtml = '';

    if (status === STATUS_PENDING) {
        badgeHtml = `<span class="badge badge-pending">⏳ รอผลิต</span>`
            + (canPanel.glass ? '<span class="badge badge-panels">🪟 เบิกบานได้</span>' : '')
            + (canPanel.net ? '<span class="badge badge-panels is-net">🕸️ เบิกมุ้งได้</span>' : '')
            + (canPb.glass ? '<span class="badge badge-panels">🧰 มีของประกอบรอ</span>' : '')
            + (canPb.net ? '<span class="badge badge-panels is-net">🧰 มีมุ้งประกอบรอ</span>' : '');
        const canFinishPending = window.auth?.role === 'Ceo' || window.auth?.hasPermission?.('action_complete_pending_production') === true;
        actionsHtml = `
            ${canCancel ? `<button class="btn btn-outline btn-sm" style="color:#f87171;border-color:rgba(239,68,68,0.35);" onclick="cancelProductionOrder('${o.id}',this)">❌ ยกเลิก</button>` : ''}
            <button class="btn btn-outline btn-sm btn-custom-size" title="กรอกขนาดที่ลูกค้าสั่งจริง (ต้องไม่เกินขนาด SKU)" onclick="openCustomSizeModal('${o.id}')">📐 ${hasCustomSize(o) ? 'แก้ขนาดลูกค้า' : 'ขนาดตามลูกค้า'}</button>
            <button class="btn btn-produce btn-sm" onclick="updateStatus('${o.id}','${STATUS_PRODUCING}',this)">🔨 เริ่มผลิต</button>
            ${canFinishPending ? `<button class="btn btn-done btn-sm" onclick="updateStatus('${o.id}','${STATUS_DONE}',this)">✅ ผลิตสำเร็จ</button>` : ''}`;
    } else if (status === STATUS_PRODUCING) {
        badgeHtml = `<span class="badge badge-producing">🔨 กำลังผลิต</span>`
            + (usedPanel.glass ? '<span class="badge badge-panels">🪟 ใช้บานเก็บ</span>' : '')
            + (usedPanel.net ? '<span class="badge badge-panels is-net">🕸️ ใช้มุ้งเก็บ</span>' : '')
            + (usedPb.glass ? '<span class="badge badge-panels">🧰 หยิบของประกอบรอ</span>' : '')
            + (usedPb.net ? '<span class="badge badge-panels is-net">🧰 หยิบมุ้งประกอบรอ</span>' : '')
            + (Number(o.qc_reject_count) > 0 ? `<span class="badge badge-qcreject">🔁 QC ตีกลับ</span>` : '');
        // 27/11/2569 เดิมผูกกับ role (Ceo/pdtPerson) → เปลี่ยนเป็นช่องติ๊กสิทธิ์ (ตอนเปลี่ยน ให้ทุกบัญชีฝ่ายผลิตเดิม ยกเว้นโมดูลาร่า)
        const canFinish = canFinishProducing();
        actionsHtml = `
            ${canRevert ? `<button class="btn btn-outline btn-sm" onclick="updateStatus('${o.id}','${STATUS_PENDING}',this)">↩ ย้อนกลับ</button>` : ''}
            <button class="btn btn-sm" style="background:rgba(239,68,68,0.15);border:1px solid rgba(239,68,68,0.35);color:#f87171;" onclick="openDamageModal('${o.id}')">⚠️ วัสดุเสีย</button>
            ${canFinish ? (() => {
                const hasUndispatched = ordersWithUndispatchedMaterials.has(o.id) || ordersWithPendingDamaged.has(o.id);
                const btnStyle = hasUndispatched
                    ? `background:rgba(245,158,11,0.15);border:1px solid rgba(245,158,11,0.4);color:#fbbf24;`
                    : ``;
                const btnTitle = hasUndispatched ? `title="⚠️ วัสดุยังไม่เรียบร้อย — กดดูว่ารอใครจ่าย (คลังวัสดุ / 🔩 อะไหล่ QC / รายงานวัสดุเสียหาย)"` : ``;
                const btnLabel = hasUndispatched ? `⚠️ วัสดุยังไม่เรียบร้อย` : `✅ ผลิตสำเร็จ`;
                return `<button class="btn btn-done btn-sm" style="${btnStyle}" ${btnTitle} onclick="updateStatus('${o.id}','${STATUS_DONE}',this)">${btnLabel}</button>`;
            })() : ''}`;  
    } else if (status === STATUS_QC_DONE) {
        badgeHtml = `<span class="badge badge-qcdone">✔️ ตรวจเสร็จรอจัดส่ง</span>`;
        actionsHtml = !canConfirmShipped() ? ''
            : (o.cancel_requested_at
                ? `<span class="ship-pick ship-blocked" title="ลูกค้ายกเลิกแล้ว — ห้ามแพ็กส่ง">🚫 ห้ามส่ง</span>`
                : `<label class="ship-pick${shipSelected.has(o.id) ? ' on' : ''}" title="ติ๊กใบที่ส่งออกไปแล้ว แล้วกดปุ่ม 🚚 ส่งแล้ว ด้านบน">
                   <input type="checkbox" ${shipSelected.has(o.id) ? 'checked' : ''} onchange="toggleShipPick('${o.id}', this.checked, this)"> 🚚 เลือกส่ง
               </label>`);
    } else {
        badgeHtml = `<span class="badge badge-proddone">🔍 รอ QC ตรวจ</span>`;
        const targetRevertStatus = (o.stock_deducted === true) ? STATUS_PRODUCING : STATUS_PENDING;
        // ฐานข้อมูลเช็คสิทธิ์อีกชั้น (current_user_has_action นับ CEO ให้แล้ว)
        const canQc = window.auth?.role === 'Ceo' || window.auth?.hasPermission?.('action_qc_inspect') === true;
        actionsHtml = `
            ${canRevert ? `<button class="btn btn-outline btn-sm" onclick="updateStatus('${o.id}','${targetRevertStatus}',this)">↩ ย้อนกลับ</button>` : ''}
            ${canQc ? `<button class="btn btn-sm btn-qc-reject" onclick="qcReject('${o.id}',this)">↩ ตีกลับไปแก้ไข</button>
            <button class="btn btn-sm btn-qc-pass" onclick="qcPass('${o.id}',this)">✔️ ตรวจเสร็จรอจัดส่ง</button>` : ''}`;
    }

    // ❌ ลูกค้ายกเลิกระหว่างผลิต (27/11/2569) — ยังไม่จ่ายวัสดุ = คืนทั้งหมด · จ่ายแล้ว = ผลิตให้เสร็จก่อน · เสร็จแล้ว = สต็อกสำรอง
    if (canCancel && [STATUS_PRODUCING, STATUS_DONE, STATUS_QC_DONE].includes(status)) {
        actionsHtml += `
        <button class="btn btn-outline btn-sm" style="color:#f87171;border-color:rgba(239,68,68,0.35);" title="ลูกค้ายกเลิกระหว่างผลิต — ยังไม่จ่ายวัสดุ: คืนทั้งหมด · ผลิตเสร็จแล้ว: เก็บเป็นสต็อกสำรอง" onclick="openCancelInProduction('${o.id}')">❌ ยกเลิก</button>`;
    }

    // 🔁 ยกให้ใบอื่น (15/12/2569) — ใบติดป้ายลูกค้ายกเลิกที่ผลิตเสร็จแล้ว + มีใบ SKU เดียวกันรอผลิต → ยกให้ในคลิกเดียว
    const xferN = canCancel && o.cancel_requested_at && [STATUS_DONE, STATUS_QC_DONE].includes(status) ? transferTargetsFor(o).length : 0;
    if (xferN) {
        actionsHtml += `
        <button class="btn btn-sm" style="background:#0284c7;color:#fff;border:1px solid transparent;" title="ยกชิ้นที่ผลิตเสร็จให้ใบใหม่ SKU เดียวกัน — ใบนี้ยกเลิก ใบนั้นไปรอ QC ตรวจ ไม่ตัดวัสดุ" onclick="openTransferCancelled('${o.id}')">🔁 ยกให้ใบอื่น (${xferN} ใบรอ)</button>`;
    }

    actionsHtml += `
        ${canDelete ? `<button class="btn btn-outline btn-sm" style="color:#f87171;border-color:rgba(239,68,68,0.45);" title="ลบออเดอร์ออกจาก Supabase" onclick="deleteProductionOrder('${o.id}',this)">🗑️ ลบ</button>` : ''}
        <button class="btn btn-outline btn-sm" title="ดูประวัติ" onclick="viewHistory('${o.id}')">📜</button>`;

    const timeDetails = [];
    if (o.production_started_at) {
        const d = new Date(o.production_started_at);
        timeDetails.push(`<div style="font-size:0.75rem;color:#fb923c;margin-top:4px;">▶ เริ่ม: ${d.toLocaleDateString('th-TH')} ${d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}</div>`);
    }
    if (o.production_completed_at) {
        const d = new Date(o.production_completed_at);
        timeDetails.push(`<div style="font-size:0.75rem;color:#34d399;margin-top:2px;">✅ เสร็จ: ${d.toLocaleDateString('th-TH')} ${d.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}</div>`);
    }
    if (o.qc_checked_at && status === STATUS_QC_DONE) {
        const qd = new Date(o.qc_checked_at);
        timeDetails.push(`<div style="font-size:0.75rem;color:#10b981;margin-top:2px;">✔️ QC: ${qd.toLocaleDateString('th-TH')} ${qd.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}${o.qc_checked_by ? ' · ' + esc(o.qc_checked_by) : ''}</div>`);
    }
    if (Number(o.qc_reject_count) > 0 && o.qc_last_reject_reason) {
        const rd = o.qc_last_rejected_at ? new Date(o.qc_last_rejected_at) : null;
        const when = rd ? rd.toLocaleDateString('th-TH') + ' ' + rd.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '';
        const isActive = status === STATUS_PRODUCING;
        timeDetails.push(`<div class="qc-reject-note${isActive ? '' : ' is-history'}">
            🔁 ${isActive ? 'QC ตีกลับให้แก้' : 'เคยถูกตีกลับ'} (ครั้งที่ ${Number(o.qc_reject_count)}): <b>${esc(o.qc_last_reject_reason)}</b>
            <small>${esc(o.qc_last_rejected_by || '')}${when ? ' · ' + when : ''}</small>
        </div>`);
    }
    if (o.payment_time) {
        try {
            const pd = new Date(o.payment_time);
            timeDetails.push(`<div style="font-size:1.35rem;color:#60a5fa;margin-top:2px;font-weight:700;letter-spacing:0.5px;">💳 ชำระ: ${pd.toLocaleDateString('th-TH')} ${pd.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}</div>`);
        } catch (e) {}
    }

    const details = [
        o.product_size ? `<span class="detail-pill size${hasCustomSize(o) ? ' is-overridden' : ''}">📐 ${esc(o.product_size)}</span>` : '',
        hasCustomSize(o) ? `<span class="detail-pill custom-size" title="ลูกค้าสั่งขนาดพิเศษ — ตัดวัสดุของ SKU แล้วตัดลง">✂️ ลูกค้าสั่ง ${fmtCm(o.custom_width)} x ${fmtCm(o.custom_height)}</span>` : '',
        o.slots != null ? `<span class="detail-pill slots">🔲 ${o.slots} ช่อง</span>` : '',
        o.pattern ? `<span class="detail-pill pattern">🎨 ${esc(o.pattern)}</span>` : '',
        o.aluminum_color ? `<span class="detail-pill" style="background:rgba(255,255,255,0.05); color:#94a3b8; border:1px solid rgba(255,255,255,0.1);">🏗️ ${esc(o.aluminum_color)}</span>` : '',
        o.glass_color ? `<span class="detail-pill" style="background:rgba(59,130,246,0.1); color:#60a5fa; border:1px solid rgba(59,130,246,0.2);">💎 ${esc(o.glass_color)}</span>` : '',
        o.screen_type ? `<span class="detail-pill" style="background:rgba(16,185,129,0.1); color:#34d399; border:1px solid rgba(16,185,129,0.2);">🦟 ${esc(o.screen_type)}</span>` : '',
        `<span class="detail-pill qty">x${parseInt(o.quantity) || 1} ชิ้น</span>`
    ].filter(Boolean).join('');

    const productionNumberLabel = formatProductionNumberLabel(o);
    
    loadProductImage(o.product_code).then(imageUrl => {
        setTimeout(() => {
            if (imageUrl) {
                const imageContainer = document.getElementById(`imageContainer_${o.id}`);
                if (imageContainer) {
                    imageContainer.innerHTML = `
                    <div style="position:relative;width:100%;height:100%;overflow:hidden;border-radius:14px;background:linear-gradient(135deg,rgba(129,140,248,0.1),rgba(59,130,246,0.05));border:2px solid rgba(129,140,248,0.35);transition:all 0.35s cubic-bezier(0.4,0,0.2,1);cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,0.2),inset 0 1px 0 rgba(255,255,255,0.1);" 
                         onmouseover="this.style.boxShadow='0 12px 32px rgba(129,140,248,0.25),inset 0 1px 0 rgba(255,255,255,0.15)';this.style.borderColor='rgba(129,140,248,0.6)';"
                         onmouseout="this.style.boxShadow='0 8px 24px rgba(0,0,0,0.2),inset 0 1px 0 rgba(255,255,255,0.1)';this.style.borderColor='rgba(129,140,248,0.35)';"
                         onclick="openProductImageModal('${imageUrl}','${esc(o.product_code || o.product_name)}')">
                        <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(129,140,248,0),rgba(0,0,0,0));opacity:0;transition:opacity 0.3s ease;pointer-events:none;" class="img-overlay"></div>
                        <img src="${imageUrl}" alt="${esc(o.product_code || o.product_name)}" 
                             style="width:100%;height:100%;object-fit:cover;display:block;transition:transform 0.35s cubic-bezier(0.4,0,0.2,1);"
                             onmouseover="this.parentElement.querySelector('.img-overlay').style.opacity='0.15';this.style.transform='scale(1.1) translateZ(0)';"
                             onmouseout="this.parentElement.querySelector('.img-overlay').style.opacity='0';this.style.transform='scale(1) translateZ(0)';"
                             onerror="this.parentElement.style.display='none';">
                        <div style="position:absolute;top:10px;right:10px;background:linear-gradient(135deg,rgba(129,140,248,0.9),rgba(99,102,241,0.8));color:#fff;padding:5px 10px;border-radius:8px;font-size:0.75rem;opacity:0;transition:opacity 0.3s ease,transform 0.3s ease;pointer-events:none;backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,0.2);box-shadow:0 4px 12px rgba(129,140,248,0.3);transform:translateY(-4px);" class="zoom-indicator">🔍 ดูใหญ่</div>
                    </div>`;
                    const zoomIndicator = imageContainer.querySelector('.zoom-indicator');
                    const imgDiv = imageContainer.querySelector('div');
                    if (imgDiv) {
                        imgDiv.addEventListener('mouseover', () => {
                            if (zoomIndicator) {
                                zoomIndicator.style.opacity = '1';
                                zoomIndicator.style.transform = 'translateY(0)';
                            }
                        });
                        imgDiv.addEventListener('mouseout', () => {
                            if (zoomIndicator) {
                                zoomIndicator.style.opacity = '0';
                                zoomIndicator.style.transform = 'translateY(-4px)';
                            }
                        });
                    }
                }
            }
        }, 0);
    }).catch(err => console.error('Image load error:', err));

    // 🚫 ลูกค้ายกเลิกแล้ว แต่จ่ายวัสดุไปแล้ว → ผลิตให้เสร็จ ห้ามแพ็ก (27/11/2569 · ติดป้ายจากหน้าต่าง ❌ ยกเลิก)
    const cancelReq = !!o.cancel_requested_at;
    let cancelReqHtml = '';
    if (cancelReq) {
        const cd = new Date(o.cancel_requested_at);
        const when = isNaN(cd.getTime()) ? '' : `${cd.toLocaleDateString('th-TH')} ${cd.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}`;
        const xferWait = transferTargetsFor(o).length;   // 🔁 ใบ SKU เดียวกันที่รอผลิต (15/12/2569)
        const next = status === STATUS_PRODUCING
            ? (xferWait ? `ผลิตให้เสร็จตามปกติ · มีใบ SKU เดียวกันรอผลิต ${xferWait} ใบ — เสร็จแล้วกด 🔁 ยกให้ใบอื่น (ไม่ต้องผลิตใหม่)` : 'ผลิตให้เสร็จตามปกติ · เสร็จแล้วกด ❌ ยกเลิก เก็บเข้าสต็อกสำรอง')
            : (xferWait ? `ผลิตเสร็จแล้ว → มีใบ SKU เดียวกันรอผลิต ${xferWait} ใบ กด 🔁 ยกให้ใบอื่น ได้เลย (ไม่ต้องผลิตใหม่)` : 'ผลิตเสร็จแล้ว → กด ❌ ยกเลิก เพื่อเก็บเข้าสต็อกสำรอง');
        cancelReqHtml = `<div class="cancel-req-banner">🚫 ลูกค้ายกเลิกแล้ว — ห้ามแพ็กส่ง
            <small>${next}</small>
            <small>เหตุผล: ${esc(o.cancel_request_reason || '-')} · ${esc(o.cancel_requested_by || '')}${when ? ' · ' + when : ''}</small></div>`;
    }

    return `
    <div class="order-card ${cardCls}${panelCls}${o.is_test ? ' is-test' : ''}${cancelReq ? ' is-cancel-req' : ''}" id="card_${o.id}">
        ${cancelReqHtml}
        <div class="card-top">
            <div class="card-badges">${cancelReq ? '<span class="badge badge-cancel-req">🚫 ลูกค้ายกเลิก</span>' : ''}${badgeHtml}${hasCustomSize(o) ? '<span class="badge badge-custom">📐 ขนาดพิเศษ</span>' : ''}${o.is_test ? '<span class="badge badge-test">🧪 ใบทดลอง</span>' : ''}</div>
            <div style="text-align:right;">
                <span class="plat ${platCls}">${esc(o.platform)}</span>
                <div class="card-date" style="margin-top:4px;">${(() => {
                    try {
                        if (!o.order_date) return '-';
                        const od = new Date(o.order_date);
                        let out = '-';
                        if (!isNaN(od.getTime())) {
                            out = `${od.toLocaleDateString('th-TH')}`;
                        } else {
                            out = esc(o.order_date || '-');
                        }
                        if (o.payment_time) {
                            try {
                                const pd = new Date(o.payment_time);
                                if (!isNaN(pd.getTime())) {
                                    out += `<br><span style="font-size:1.35rem;color:var(--muted);font-weight:700;letter-spacing:0.5px;">💳 ${pd.toLocaleDateString('th-TH')} ${pd.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}</span>`;
                                }
                            } catch (e) {}
                        }
                        if (o.ship_by_date) {
                            try {
                                const sd = new Date(o.ship_by_date);
                                if (!isNaN(sd.getTime())) {
                                    out += `<br><span style="font-size:1.1rem;color:#f97316;font-weight:700;letter-spacing:0.5px;">🚚 ${sd.toLocaleDateString('th-TH')} ${sd.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}</span>`;
                                }
                            } catch (e) {}
                        }
                        return out;
                    } catch (e) { return esc(o.order_date || '-'); }
                })()}</div>
            </div>
        </div>
        <div class="card-main">
            <div id="imageContainer_${o.id}" class="card-img"></div>
            <div class="card-info">
                <div>
                    <div class="card-product-name">${esc(o.product_name || '-')}</div>
                    ${o.product_code ? `<div class="card-sku"># ${esc(o.product_code)}</div>` : ''}
                </div>
                <div class="card-details" style="margin-bottom:8px;">${details}</div>
                ${timeDetails.join('')}
                ${o.note ? `<div class="card-note"><div class="card-note-label">📢 หมายเหตุ — อ่านก่อนผลิต</div><div class="card-note-text">${esc(o.note)}</div></div>` : ''}
                ${panelHintHtml(o)}
                ${prebuiltHintHtml(o)}
                <div style="font-size:0.85rem;color:var(--muted);margin-top:auto;padding-top:8px;">👤 ${esc(o.buyer_name || '-')} &nbsp;|&nbsp; #${esc(o.order_number || '-')}</div>
            </div>
        </div>
        <div class="card-pn" style="margin-top:12px;padding:10px 12px;background:rgba(129,140,248,0.12);border:1px solid rgba(129,140,248,0.3);border-radius:8px;font-size:1.05rem;font-weight:700;color:var(--text);display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <span>🧾 เลขที่การผลิต:</span>
            <span style="display:flex;align-items:center;justify-content:flex-end;gap:10px;min-width:0;">
                <span style="font-size:1.55rem;color:var(--text);font-family:monospace;letter-spacing:1px;font-weight:800;text-shadow:0 0 8px var(--primary-glow);">${esc(productionNumberLabel)}</span>
                ${canEditProductionNumber ? `<button type="button" class="btn btn-outline btn-sm" style="white-space:nowrap;" title="แก้ไขเลขที่การผลิต" onclick="editProductionNumber('${o.id}',this)">✏️ แก้ไข</button>` : ''}
            </span>
        </div>
        <div class="card-actions">${actionsHtml}</div>
    </div>`;
}


// ═══ ล้างใบทดลองทั้งหมด ═══════════════════════════════════════════
// เรียกฟังก์ชันฝั่งฐานข้อมูล rpc_purge_test_orders ซึ่งจะ
//   1) ลบใบทดลองทุกใบ พร้อมคืนวัสดุเข้าสต็อกให้อัตโนมัติ
//   2) รีเซ็ตตัวนับเลขทดลองกลับไปเริ่มที่ T1
// เลขของจริงไม่ถูกแตะต้องเลย
async function purgeTestOrders(btn) {
    const n = (allOrders || []).filter(o => o.is_test).length;
    if (n === 0) {
        alert('ไม่มีใบทดลองในระบบ');
        return;
    }
    const ok = confirm(
        'ลบใบทดลองทั้งหมด ' + n + ' ใบ?\n\n' +
        '• วัสดุที่ตัดไปจะถูกคืนเข้าสต็อกให้อัตโนมัติ\n' +
        '• เลขทดลองจะเริ่มนับใหม่ที่ T1\n' +
        '• ออเดอร์จริงไม่ถูกแตะต้อง\n\n' +
        'การลบนี้ย้อนกลับไม่ได้'
    );
    if (!ok) return;

    const old = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'กำลังลบ...'; }
    try {
        log('กำลังลบใบทดลอง ' + n + ' ใบ...', 'info');
        const { data, error } = await db.rpc('rpc_purge_test_orders');
        if (error) throw error;
        const deleted = (data && data.deleted != null) ? data.deleted : n;
        log('ลบใบทดลองสำเร็จ ' + deleted + ' ใบ · คืนวัสดุเข้าสต็อกแล้ว', 'success');
        alert('✅ ลบใบทดลองแล้ว ' + deleted + ' ใบ\nวัสดุถูกคืนเข้าสต็อกเรียบร้อย');
        await loadData();
    } catch (e) {
        log('ลบใบทดลองไม่สำเร็จ: ' + (e.message || e), 'error');
        alert('❌ ลบไม่สำเร็จ: ' + (e.message || e));
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = old; }
    }
}
window.purgeTestOrders = purgeTestOrders;

// ═══ ปุ่มแผนก QC ═══════════════════════════════════════════════════
// ทำงานผ่านฟังก์ชันในฐานข้อมูล (rpc_qc_pass / rpc_qc_reject) ซึ่งเช็คสิทธิ์
// action_qc_inspect และสถานะเอง ต่อให้หน้าเว็บถูกแก้ก็ข้ามไม่ได้
async function runQcAction(btn, call, okMessage) {
    const oldHtml = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '⏳'; }
    try {
        const { error } = await call();
        if (error) throw error;
        log(okMessage, 'success');
        await loadData();
    } catch (e) {
        const msg = (e && e.message) ? e.message : String(e);
        log('QC ไม่สำเร็จ: ' + msg, 'error');
        alert('❌ ' + msg);
        if (btn) { btn.disabled = false; btn.innerHTML = oldHtml; }
    }
}

async function qcPass(id, btn) {
    const order = allOrders.find(o => o.id === id);
    if (!order) return;
    const ok = confirm(
        'ยืนยัน QC ตรวจเสร็จ พร้อมจัดส่ง\n\n' +
        'เลขที่ผลิต: ' + formatProductionNumberLabel(order) + '\n' +
        'ออเดอร์: ' + (order.order_number || '-') + '\n' +
        'สินค้า: ' + (order.product_name || '-')
    );
    if (!ok) return;
    await runQcAction(btn,
        () => db.rpc('rpc_qc_pass', { p_order_id: id }),
        'QC ตรวจเสร็จรอจัดส่ง: ' + (order.order_number || id));
}

async function qcReject(id, btn) {
    const order = allOrders.find(o => o.id === id);
    if (!order) return;
    const reason = prompt(
        'ตีกลับไปแก้ไข\n' +
        'เลขที่ผลิต: ' + formatProductionNumberLabel(order) + '  ·  ออเดอร์: ' + (order.order_number || '-') + '\n\n' +
        'กรุณาระบุเหตุผล (ช่างจะเห็นข้อความนี้ที่การ์ดงาน)\nเช่น กระจกมีรอย / ขนาดไม่ตรง / สีไม่ตรงออเดอร์',
        ''
    );
    if (reason === null) return;
    if (reason.trim().length < 3) { alert('กรุณาใส่เหตุผลอย่างน้อย 3 ตัวอักษร'); return; }
    await runQcAction(btn,
        () => db.rpc('rpc_qc_reject', { p_order_id: id, p_reason: reason.trim() }),
        'ตีกลับไปแก้ไข: ' + (order.order_number || id) + ' — ' + reason.trim());
}

window.qcPass = qcPass;
window.qcReject = qcReject;

// ═══ เตือน "มีบานเก็บในสต๊อกบาน" (ขั้นที่ 2 · เจ้าของขอ 04/11/2569) ═══════════
// งานรอผลิต/กำลังผลิตที่ SKU ตรงกับบานในสต๊อกบาน → บอกว่าใช้บานไหนได้ และต้องทำเพิ่มอะไร
// (ขั้นนี้เตือนอย่างเดียว ยังไม่ลดการตัดวัสดุ)
// จำนวนบานต่อชุด + บานมุ้ง อยู่ใน panel-picker.js (ตรงกับ panel_family / panel_layout ในฐานข้อมูล)
function panelFamilyOf(sku) { return window.PanelPicker ? PanelPicker.family(sku) : ''; }
function panelLayoutOf(sku) { return window.PanelPicker ? PanelPicker.layout(sku) : null; }
const PANEL_LABEL = { fixed: 'บานตาย (กลาง)', slide: 'บานเลื่อน', slide_left: 'บานเลื่อนซ้าย', slide_right: 'บานเลื่อนขวา', fixed_left: 'บาน 1 ตายซ้าย', slide_plain: 'บาน 2 เลื่อนฝั่งจับเรียบ', slide_handle: 'บาน 3 เลื่อนฝั่งจับล็อค', fixed_right: 'บาน 4 ตายขวา', net: 'บานมุ้ง' };
const PANEL_ORDER = ['slide_left', 'fixed', 'slide_right', 'fixed_left', 'slide_plain', 'slide_handle', 'fixed_right', 'slide', 'net'];
let panelStockBySku = {};   // product_code → { panel_type: { qty, loc } }

// สต๊อกบานที่ใช้กับงาน SKU นี้ได้ = ของ SKU ตัวเอง + บานกระจกจาก SKU คู่ที่ต่างแค่มุ้ง (N ↔ X · เจ้าของสั่ง 04/12/2569)
//   + บานมุ้งจาก SKU อื่นที่ "รุ่นมุ้ง" เดียวกัน = ขนาด + สีกรอบเดียวกัน (เจ้าของสั่ง 11/12/2569)
//   + บานมุ้งจากรุ่นที่ขนาดใกล้กัน กว้างต่างไม่เกิน 4 มม. สูงต่างไม่เกิน 3 มม. (เจ้าของเคาะ 11/12/2569 · คู่อยู่ในตาราง panel_net_near)
// ฐานข้อมูลหยิบของ SKU ตัวเองก่อน → รุ่นเดียวกัน → รุ่นขนาดใกล้กัน (ในกลุ่มเรียงตามรหัส)
function panelTwinOf(sku) { return window.PanelPicker && PanelPicker.glassTwin ? PanelPicker.glassTwin(sku) : null; }
function panelNetKeyOf(sku) { return window.PanelPicker && PanelPicker.netKey ? PanelPicker.netKey(sku) : null; }
function panelNetLabelOf(sku) {
    const k = panelNetKeyOf(sku);
    return k && window.PanelPicker && PanelPicker.netLabel ? PanelPicker.netLabel(k) : '';
}
// คู่รุ่นมุ้งที่ใช้แทนกันได้ { key: { nearKey: ต่างกี่ มม. (ด้านที่ต่างมากสุด) } } · โหลดไม่ได้ = {} (ใช้แค่รุ่นเดียวกัน)
let panelNetNear = {};
function panelNetNearOf(k) { return (k && panelNetNear[k]) || {}; }
// บานมุ้งของ SKU อื่นที่รุ่นมุ้งเดียวกัน + รุ่นที่ขนาดใกล้กัน (ไม่รวม SKU ตัวเอง) [{ sku, qty, loc, near, mm }]
function panelNetOthers(sku) {
    const k = panelNetKeyOf(sku);
    if (!k) return [];
    const nr = panelNetNearOf(k);
    return Object.keys(panelStockBySku)
        .filter(c => c !== sku && panelStockBySku[c].net && panelStockBySku[c].net.qty > 0
            && (panelNetKeyOf(c) === k || nr[panelNetKeyOf(c)] !== undefined))
        .map(c => {
            const ck = panelNetKeyOf(c), near = ck !== k;
            return { sku: c, qty: panelStockBySku[c].net.qty, loc: panelStockBySku[c].net.loc || '', near, mm: near ? nr[ck] : 0 };
        })
        .sort((a, b) => (a.near - b.near) || (a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0));
}
function panelStockFor(sku) {
    const own = panelStockBySku[sku] || {};
    const twin = panelTwinOf(sku);
    const tw = (twin && panelStockBySku[twin]) || {};
    const nets = panelNetOthers(sku);
    const out = {};
    new Set([...Object.keys(own), ...Object.keys(tw), ...(nets.length ? ['net'] : [])]).forEach(t => {
        const a = own[t] && own[t].qty > 0 ? own[t] : null;
        const others = t === 'net' ? nets
            : (tw[t] && tw[t].qty > 0 ? [{ sku: twin, qty: tw[t].qty, loc: tw[t].loc || '' }] : []);
        const oq = others.reduce((s, x) => s + x.qty, 0);
        if (!a && !oq) return;
        out[t] = { qty: (a ? a.qty : 0) + oq, loc: (a && a.loc) || (others[0] && others[0].loc) || '',
                   ownQty: a ? a.qty : 0, ownLoc: a ? a.loc || '' : '', twinQty: oq, others };
    });
    if (!Object.keys(out).length) return null;
    return { types: out, twin,
             fromTwin: Object.keys(out).some(t => t !== 'net' && out[t].twinQty > 0),
             fromNet: !!(out.net && out.net.twinQty > 0) };
}
// ช่องเก็บบาน: บอกว่ามาจาก SKU อื่นด้วย (พนักงานต้องไปหยิบที่ชั้นของ SKU นั้น)
function panelLocText(s) {
    const own = s.ownQty && s.ownLoc ? '📍' + esc(s.ownLoc) : '';
    // มีของตัวเองด้วย หรือมาจากหลาย SKU → บอกว่าช่องไหนเป็นของ SKU ไหน · มาจาก SKU อื่น SKU เดียว → ป้าย 🔁/🕸️ ใต้รายการบอกแล้ว
    const named = s.ownQty > 0 || (s.others || []).length > 1;
    const oth = (s.others || []).map(x => ((x.loc ? '📍' + esc(x.loc) : '') + (named ? ' (ของ ' + esc(x.sku) + ')' : '')).trim())
        .filter(Boolean);
    return [own, ...oth].filter(Boolean).join(' + ');
}
function panelTwinNote(twin, sku) {
    return '🔁 ใช้บานกระจกจาก <b>' + esc(twin) + '</b> (รุ่น' + (/^(?:SLWD|SLD)\dP\d{4}[A-Z]{2}N/.test(sku) ? 'ไม่มีมุ้ง' : 'มีมุ้ง')
        + ') ได้ — บานเหมือนกันทุกชิ้น ต่างแค่มุ้ง';
}
function panelNetNote(sku, s) {
    const lab = panelNetLabelOf(sku), others = (s && s.others) || [];
    const same = others.filter(x => !x.near), near = others.filter(x => x.near);
    const out = [];
    if (same.length) out.push('🕸️ ใช้บานมุ้งจาก <b>' + same.map(x => esc(x.sku)).join(', ') + '</b> ได้ — มุ้งรุ่นเดียวกัน'
        + (lab ? ' (' + esc(lab) + ')' : '') + ' ขนาด + สีกรอบเดียวกัน');
    // รุ่นขนาดใกล้กัน: บอกชื่อรุ่น + ต่างกี่ มม. ให้พนักงานรู้ว่าหยิบมุ้งของบานแบบอื่นมาใช้
    const byKey = {};
    near.forEach(x => { const k = panelNetKeyOf(x.sku); (byKey[k] = byKey[k] || { mm: x.mm, skus: [] }).skus.push(x.sku); });
    Object.keys(byKey).sort().forEach(k => out.push('🕸️ ใช้บานมุ้งจาก <b>' + byKey[k].skus.map(esc).join(', ') + '</b> ได้ — มุ้งขนาดใกล้กัน'
        + ' (' + esc(window.PanelPicker && PanelPicker.netLabel ? PanelPicker.netLabel(k) : k) + ')'
        + (Number(byKey[k].mm) > 0 ? ' ต่าง ' + byKey[k].mm + ' มม.' : ' ขนาดเท่ากัน') + ' ใช้แทนกันได้'));
    return out.join('<br>');
}

// 'SLWD-ขวางบน-ขาว-52.7' → 'ขวางบน' (ตรงกับ bom_part_name ในฐานข้อมูล)
function bomPartName(code) {
    const s = String(code || '');
    // รหัสบานกระทุ้ง/บานเปิด: 'ALU-UNION-NET-B-34.7' → 'ALU-UNION-NET' · 'HW-NETHINGE-W' → 'HW-NETHINGE'
    if (/^(ALU|HW|GLS)-/.test(s)) return s.replace(/-[\d.]+(x[\d.]+)?$/, '').replace(/-[A-Z]$/, '');
    return s.replace(/^(SLWD|SLD)-/, '').replace(/-(ขาว|ดำ|เขียว|ใส|ชาดำ|ฝ้า)(?=-|$)/g, '').replace(/-[\d.]+(x[\d.]+)?$/, '');
}

let panelRecipesByFamily = null;   // family → { panel_type: { part: qty } }
async function getPanelUseOption(order) {
    const fam = panelFamilyOf(order.product_code);
    const layout = panelLayoutOf(order.product_code);
    const pool = panelStockFor(order.product_code);
    const stock = pool && pool.types;
    if (!layout || !stock) return null;
    if (hasCustomSize(order)) return null;   // บานเก็บเป็นขนาด SKU ใช้กับงานขนาดพิเศษไม่ได้
    if (!panelRecipesByFamily) {
        const { data, error } = await db.from('panel_recipes').select('*');
        if (error) return null;
        panelRecipesByFamily = {};
        (data || []).forEach(r => {
            if (r.renew) return;   // ชิ้นที่ใช้ของใหม่เสมอ (กันชนจิ๋ว · เจ้าของสั่ง 23/12/2569) → หยิบบานเก่าก็ไม่ลด ตรงกับฐานข้อมูล
            const f = (panelRecipesByFamily[r.family] = panelRecipesByFamily[r.family] || {});
            (f[r.panel_type] = f[r.panel_type] || {})[r.part] = r.qty;
        });
    }
    const sets = Math.max(1, parseInt(order.quantity, 10) || 1);
    const types = PANEL_ORDER.filter(t => layout[t] && stock[t] && stock[t].qty > 0)
        .map(t => ({ type: t, max: Math.min(layout[t] * sets, stock[t].qty), have: stock[t].qty, loc: stock[t].loc,
                     locHtml: panelLocText(stock[t]), need: layout[t] * sets }));
    if (!types.length) return null;
    return { types, recipes: panelRecipesByFamily[fam] || {}, sku: order.product_code, layout, sets,
             twin: pool.twin, fromTwin: types.some(t => t.type !== 'net' && stock[t.type].twinQty > 0),
             fromNet: types.some(t => t.type === 'net' && stock.net.twinQty > 0), netStock: stock.net || null };
}

function panelNetOnly(opt) { return !!opt && opt.types.every(t => t.type === 'net'); }   // มีแค่มุ้งให้เบิก
function renderPanelUseSection(opt) {
    if (!opt) return '';
    const g = opt.types.some(t => t.type !== 'net'), n = opt.types.some(t => t.type === 'net');
    const head = g && n ? '<span>🪟 มีบาน + <span class="pk-net">🕸️ มีมุ้ง</span> เก็บในสต๊อกบาน — ใช้กี่บาน?</span>'
        : (n ? '🕸️ มีมุ้งเก็บในสต๊อกบาน — ใช้มุ้งกี่บาน?' : '🪟 มีบานเก็บในสต๊อกบาน — ใช้บานเก็บกี่บาน?');
    return `<section class="panel-use${panelKindCls(g, n)}">
        <div class="panel-use-head">${head}
            <button type="button" class="btn btn-sm btn-outline" id="panelUseFill">ใช้ทั้งหมดที่มี</button></div>
        <div class="panel-use-hint">ใส่จำนวนแล้ววัสดุของบานที่ใช้จะลดลงจากรายการด้านล่างทันที · บานจะถูกหักออกจากสต๊อกบาน · <b>ต้องตอบก่อนเริ่มผลิต</b>: ใส่จำนวนที่ใช้ หรือติ๊ก "ไม่ใช้บานเก็บ" ด้านล่าง</div>
        ${opt.fromTwin ? `<div class="panel-use-hint">${panelTwinNote(opt.twin, opt.sku)} · ระบบหักบานของ SKU งานนี้ก่อน ไม่พอค่อยหักจากคู่</div>` : ''}
        ${opt.fromNet ? `<div class="panel-use-hint">${panelNetNote(opt.sku, opt.netStock)} · ระบบหักมุ้งของ SKU งานนี้ก่อน ไม่พอค่อยหักจาก SKU อื่น${(opt.netStock.others || []).some(x => x.near) ? ' (รุ่นเดียวกันก่อน แล้วค่อยรุ่นขนาดใกล้กัน)' : ''}</div>` : ''}
        ${window.PanelPicker && PanelPicker.positions(opt.sku)
            // ชุด 4 บาน: ใส่จำนวนในภาพบาน 1-4 (เทียบกับรูปสินค้า) · บานที่ไม่มีในสต๊อกจะจาง
            ? PanelPicker.html(opt.sku, type => {
                const t = opt.types.find(x => x.type === type);
                if (!t) return null;
                return `<div class="pp-extra">ในสต๊อก ${t.have}${t.locHtml ? '<br>' + t.locHtml : ''}</div>
                    <input type="number" min="0" max="${t.max}" value="0" data-pu="${t.type}" inputmode="numeric" aria-label="ใช้${PANEL_LABEL[t.type]}">`;
            }, 'มองจากรูปสินค้า ซ้าย → ขวา · ใส่จำนวนบานเก็บที่จะใช้ตรงบานที่ตรงกัน')
            : opt.types.map(t => `<div class="panel-use-row${t.type === 'net' ? ' is-net' : ''}">
            <span>${PANEL_LABEL[t.type]} <small>งานนี้ใช้ ${t.need} · ในสต๊อก ${t.have}${t.locHtml ? ' (' + t.locHtml + ')' : ''}</small></span>
            <input type="number" min="0" max="${t.max}" value="0" data-pu="${t.type}" inputmode="numeric" aria-label="ใช้${PANEL_LABEL[t.type]}">
        </div>`).join('')}
        <div class="panel-skip">
            <label class="panel-skip-toggle"><input type="checkbox" id="panelSkip"> 🚫 ไม่ใช้${g ? 'บาน' : 'มุ้ง'}เก็บ</label>
            <div class="panel-skip-fields" id="panelSkipFields" hidden>
                <select id="panelSkipReason" aria-label="เหตุผลที่ไม่ใช้บานเก็บ">${skipReasonOptions(PANEL_SKIP_REASONS)}</select>
                <input type="text" id="panelSkipNote" maxlength="200" placeholder="พิมพ์หมายเหตุ (อย่างน้อย 3 ตัวอักษร)" hidden>
            </div>
        </div>
    </section>`;
}

async function loadPanelStockForHints() {
    panelStockBySku = {};
    try {
        const { data, error } = await db.from('panel_stock')
            .select('product_code, panel_type, quantity, storage_location')
            .gt('quantity', 0).limit(1000);
        if (error) return;   // ยังไม่มีตารางสต๊อกบาน = ไม่ต้องเตือน
        (data || []).forEach(r => {
            (panelStockBySku[r.product_code] = panelStockBySku[r.product_code] || {})[r.panel_type] = { qty: r.quantity, loc: r.storage_location };
        });
        // มีบานมุ้งในสต๊อก → โหลดคู่รุ่นมุ้งที่ใช้แทนกันได้ (ราว 116 แถว) · ฐานข้อมูลยังไม่อัปเดต = ใช้แค่รุ่นเดียวกัน
        if ((data || []).some(r => r.panel_type === 'net')) {
            const nr = await db.rpc('rpc_panel_net_near');
            const near = {};
            if (!nr.error && Array.isArray(nr.data)) nr.data.forEach(p => {
                if (p && p.key && p.near) (near[p.key] = near[p.key] || {})[p.near] = Math.round(Math.max(Number(p.dw) || 0, Number(p.dh) || 0) * 100) / 10;
            });
            panelNetNear = near;
        }
    } catch (e) { /* เตือนไม่ได้ก็ไม่เป็นไร หน้าผลิตใช้ต่อได้ */ }
}

// การ์ดงานรอผลิตที่มีบานเก็บพอใช้ → แยกสีจากงานที่ต้องทำทั้งชุด (เจ้าของขอ 07/11/2569)
// แยกว่ามีบานหรือมุ้ง { glass, net } → เขียว = บาน · ชมพู = มุ้ง (เจ้าของสั่ง 23/12 · 26/12/2569)
function panelKindsUsable(o) {
    if (o.tracking_status !== STATUS_PENDING || hasCustomSize(o)) return { glass: false, net: false };
    const pool = panelStockFor(o.product_code);
    const stock = pool && pool.types;
    const layout = panelLayoutOf(o.product_code);
    const types = stock && layout ? Object.keys(layout).filter(t => stock[t] && stock[t].qty > 0) : [];
    return { glass: types.some(t => t !== 'net'), net: types.includes('net') };
}
function panelKindsUsed(o) {
    const used = o.tracking_status === STATUS_PRODUCING && Array.isArray(o.panels_used) ? o.panels_used.filter(p => p && p.type) : [];
    return { glass: used.some(p => p.type !== 'net'), net: used.some(p => p.type === 'net') };
}
function panelKindCls(glass, net) { return net ? (glass ? ' kind-both' : ' kind-net') : ''; }

// 1 บรรทัดในกล่องเตือน: ป้ายเขียว 🪟 บาน / ป้ายชมพู 🕸️ มุ้ง
function panelKindRow(isNet, html) {
    return '<div class="pk-row' + (isNet ? ' is-net' : '') + '"><span class="pk-tag">' + (isNet ? '🕸️ มุ้ง' : '🪟 บาน') + '</span><span>' + html + '</span></div>';
}
function panelHintHtml(o) {
    // กำลังผลิต: บอกว่าใบนี้ใช้บานเก็บไปแล้ว (ตัดวัสดุตอนเริ่มผลิตไปแล้ว)
    if (o.tracking_status === STATUS_PRODUCING) {
        const used = Array.isArray(o.panels_used) ? o.panels_used : [];
        // บานประเภทเดียวกันอาจมาจากหลาย SKU (ของตัวเอง + คู่ที่ต่างแค่มุ้ง / มุ้งรุ่นเดียวกัน) → รวมยอดต่อประเภท
        const byType = {};
        used.forEach(p => { if (p && p.type) byType[p.type] = (byType[p.type] || 0) + (Number(p.qty) || 0); });
        const usedG = PANEL_ORDER.filter(t => t !== 'net' && byType[t]).concat(Object.keys(byType).filter(t => !PANEL_ORDER.includes(t)));
        const netNeed = ((panelLayoutOf(o.product_code) || {}).net || 0) * Math.max(1, parseInt(o.quantity, 10) || 1);
        const twinSkus = [...new Set(used.filter(p => p && p.sku && p.type !== 'net').map(p => p.sku))];
        const netSkus = [...new Set(used.filter(p => p && p.sku && p.type === 'net').map(p => p.sku))];
        const myKey = panelNetKeyOf(o.product_code);
        const netSame = netSkus.filter(c => panelNetKeyOf(c) === myKey), netNear = netSkus.filter(c => panelNetKeyOf(c) !== myKey);
        return used.length
            ? '<div class="card-panels' + panelKindCls(usedG.length > 0, !!byType.net) + '"><div class="card-panels-label">'
                + (usedG.length ? '🪟 งานนี้ใช้บานเก็บแล้ว' : '') + (usedG.length && byType.net ? ' + ' : '')
                + (byType.net ? '<span class="pk-net">🕸️ ' + (usedG.length ? 'ใช้มุ้งเก็บแล้ว' : 'งานนี้ใช้มุ้งเก็บแล้ว') + '</span>' : '') + '</div>'
                + (usedG.length ? panelKindRow(false, '<b>' + usedG.map(t => (PANEL_LABEL[t] || t) + ' ' + byType[t]).join(' · ') + '</b>') : '')
                + (byType.net ? panelKindRow(true, '<b>' + PANEL_LABEL.net + ' ' + byType.net + '</b>') : '')
                + '<div>🔨 ' + (usedG.length ? 'ทำกรอบ + บานที่เหลือ' : 'ทำตัวบาน + กรอบ' + (byType.net < netNeed ? ' + มุ้งที่เหลือ' : '')) + '</div>'
                + (twinSkus.length ? '<div class="card-panels-note">🔁 บานกระจกจาก ' + twinSkus.map(esc).join(', ') + ' (ต่างแค่มุ้ง)</div>' : '')
                + (netSame.length ? '<div class="card-panels-note">🕸️ บานมุ้งจาก ' + netSame.map(esc).join(', ') + ' (มุ้งรุ่นเดียวกัน)</div>' : '')
                + (netNear.length ? '<div class="card-panels-note">🕸️ บานมุ้งจาก ' + netNear.map(esc).join(', ') + ' (มุ้งขนาดใกล้กัน ใช้แทนกันได้)</div>' : '')
                + '</div>'
            : '';
    }
    if (o.tracking_status !== STATUS_PENDING || hasCustomSize(o)) return '';
    const pool = panelStockFor(o.product_code);
    const stock = pool && pool.types;
    const layout = panelLayoutOf(o.product_code);
    if (!stock || !layout) return '';
    const sets = Math.max(1, parseInt(o.quantity, 10) || 1);
    const useG = [], useN = [], make = [];
    let fromTwin = false, fromNet = false;
    PANEL_ORDER.filter(t => layout[t]).forEach(t => {
        const need = layout[t] * sets;
        const have = Math.min(need, (stock[t] && stock[t].qty) || 0);
        if (have) {
            const loc = panelLocText(stock[t]);
            (t === 'net' ? useN : useG).push(PANEL_LABEL[t] + ' ' + have + (loc ? ' (' + loc + ')' : ''));
            if (stock[t].ownQty < have) { if (t === 'net') fromNet = true; else fromTwin = true; }
        }
        if (need - have) make.push(PANEL_LABEL[t] + ' ' + (need - have));
    });
    if (!useG.length && !useN.length) return '';
    const word = useG.length ? (useN.length ? 'บาน/มุ้ง' : 'บาน') : 'มุ้ง';
    // งานรอผลิตที่ใช้บานกองเดียวกัน (SKU เดียวกัน · SKU คู่ที่ต่างแค่มุ้ง · หรือมุ้งรุ่นเดียวกัน/ขนาดใกล้กันถ้างานนี้ใช้มุ้งจากสต๊อกได้)
    const nkey = stock.net ? panelNetKeyOf(o.product_code) : null;
    const nnear = panelNetNearOf(nkey);
    const sameSku = allOrders.filter(x => x.tracking_status === STATUS_PENDING
        && (x.product_code === o.product_code || (pool.twin && x.product_code === pool.twin)
            || (nkey && (panelNetKeyOf(x.product_code) === nkey || nnear[panelNetKeyOf(x.product_code)] !== undefined)))).length;
    return `<div class="card-panels${panelKindCls(useG.length > 0, useN.length > 0)}">
        <div class="card-panels-label">${useG.length ? '🪟 มีบาน' + (useN.length ? ' + <span class="pk-net">🕸️ มีมุ้ง</span> ' : '') : '🕸️ มีมุ้ง'}เก็บในสต๊อกบาน ใช้กับงานนี้ได้</div>
        ${useG.length ? panelKindRow(false, 'ใช้ได้: <b>' + useG.join(' · ') + '</b>') : ''}
        ${useN.length ? panelKindRow(true, 'ใช้ได้: <b>' + useN.join(' · ') + '</b>') : ''}
        ${fromTwin ? `<div class="card-panels-note">${panelTwinNote(pool.twin, o.product_code)}</div>` : ''}
        ${fromNet ? `<div class="card-panels-note">${panelNetNote(o.product_code, stock.net)}</div>` : ''}
        <div>🔨 ต้องทำ: <b>${Object.keys(layout).every(t => t === 'net') ? 'ตัวบาน + กรอบ (ยกเว้นมุ้ง)' : 'กรอบ' + (make.length ? ' + ' + make.join(' + ') : 'อย่างเดียว')}</b></div>
        ${sameSku > 1 ? `<div class="card-panels-warn">⚠️ มีงานที่ใช้${word}กองนี้รออยู่ ${sameSku} ใบ ใช้${word}ชุดเดียวกัน</div>` : ''}
        <div class="card-panels-note">กด "เริ่มผลิต" แล้วใส่จำนวน${word}เก็บที่จะใช้ · ระบบตัดวัสดุน้อยลงและหัก${word}จากสต๊อกบานให้เอง</div>
    </div>`;
}

// ═══ 🧰 ของประกอบรอ (กรอบกลาง / ชุดบาน / มุ้งประตู / เส้นลาย · เจ้าของขอ 03/12/2569 · ขั้น 2 แยกกรอบ+ชุดบาน 12/12/2569) ═══
// กรอบกลาง เก็บตามขนาด+สีอลู เช่น SLD2020W (ใช้ได้ทั้ง 2 บานและ 4 บาน · ยังไม่ติดชนกลางข้าง)
// ชุดบาน/มุ้ง เก็บตามรุ่น เช่น SLD4P2020W (ตรงกับ prebuilt_base ในฐานข้อมูล) · เส้นลาย = รุ่น+ลาย
// ออเดอร์ประตูรอผลิตที่รุ่นตรง → การ์ดบอกให้หยิบ · กดเริ่มผลิตแล้วใส่จำนวน ระบบตัดวัสดุเฉพาะส่วนที่ขาด
const PREBUILT_LABEL = { door_frame: 'กรอบกลาง', door_leaf: 'ชุดบาน', door_body: 'โครงประตู', door_net: 'มุ้งประตู', door_pattern: 'เส้นลาย' };
let prebuiltStock = {};   // 'kind|key' → { qty, loc }
function prebuiltBase(sku) { const m = String(sku || '').match(/^(SLD\dP\d{4}[A-Z])[A-Z][NX]L\d+$/); return m ? m[1] : null; }
function prebuiltPattern(sku) { const m = String(sku || '').match(/^SLD\dP\d{4}[A-Z][A-Z][NX]L(\d+)$/); return m && m[1] !== '0' ? 'L' + m[1] : null; }
function prebuiltHasNet(sku) { return /^SLD\dP\d{4}[A-Z][A-Z]N/.test(String(sku || '')); }
// SLD4P2020WCNL4 → กรอบกลาง SLD2020W (ตรงกับ prebuilt_frame_key ในฐานข้อมูล)
function prebuiltFrameKey(sku) { const m = String(sku || '').match(/^SLD\dP(\d{4}[A-Z])[A-Z][NX]L\d+$/); return m ? 'SLD' + m[1] : null; }
// ชิ้นใน BOM เป็นส่วนไหน (ตรงกับ prebuilt_door_group ในฐานข้อมูล · เจ้าของยืนยันการแบ่ง 12/12/2569)
function prebuiltPartGroup(code) {
    const p = bomPartName(code);
    if (p === 'กระจก') return 'glass';
    if (['กรอบมุ้งกว้าง', 'กรอบมุ้งสูง', 'มือจับมุ้ง', 'ล้อมุ้งมุม'].includes(p)) return 'net';
    if (['กล่องเรียบข้าง', 'กล่องเรียบบน', 'เฟรมบน', 'เฟรมล่าง', 'ชนกลางข้าง', 'STL'].includes(p)) return 'frame';
    return 'leaf';
}

async function loadPrebuiltForHints() {
    prebuiltStock = {};
    try {
        const { data, error } = await db.from('prebuilt_stock')
            .select('kind, item_key, quantity, storage_location')
            .gt('quantity', 0).limit(1000);
        if (error) return;   // ยังไม่มีตาราง = ไม่ต้องเตือน
        (data || []).forEach(r => { prebuiltStock[r.kind + '|' + r.item_key] = { qty: r.quantity, loc: r.storage_location }; });
    } catch (e) { /* เตือนไม่ได้ก็ไม่เป็นไร หน้าผลิตใช้ต่อได้ */ }
}

// ของประกอบรอที่ใช้กับใบนี้ได้ [{ kind, key, part, label, have, loc, max }]
function prebuiltAvailFor(o) {
    const base = prebuiltBase(o.product_code);
    if (!base || hasCustomSize(o)) return [];
    // ใบที่เคยหยิบของประกอบรอแล้ว (เช่น ผลิตเสร็จแล้วถูกย้อนกลับมา) → ไม่เสนอให้หยิบซ้ำ
    if (Array.isArray(o.prebuilt_used) && o.prebuilt_used.length) return [];
    const sets = Math.max(1, parseInt(o.quantity, 10) || 1);
    const pat = prebuiltPattern(o.product_code);
    const cand = [['door_frame', prebuiltFrameKey(o.product_code), 'frame', '🔲 กรอบกลาง'], ['door_leaf', base, 'leaf', '🚪 ชุดบาน']];
    if (prebuiltHasNet(o.product_code)) cand.push(['door_net', base, 'net', '🕸️ มุ้งประตู']);
    if (pat) cand.push(['door_pattern', base + '-' + pat, 'pattern', '〰️ เส้นลาย ' + pat]);
    return cand.map(([kind, key, part, label]) => {
        const s = prebuiltStock[kind + '|' + key];
        return s && s.qty > 0 ? { kind, key, part, label, have: s.qty, loc: s.loc, max: Math.min(sets, s.qty) } : null;
    }).filter(Boolean);
}

function prebuiltKindsUsable(o) {
    const items = o.tracking_status === STATUS_PENDING ? prebuiltAvailFor(o) : [];
    return { glass: items.some(t => t.part !== 'net'), net: items.some(t => t.part === 'net') };
}
function prebuiltKindsUsed(o) {
    const used = o.tracking_status === STATUS_PRODUCING && Array.isArray(o.prebuilt_used) ? o.prebuilt_used : [];
    return { glass: used.some(p => p.kind !== 'door_net'), net: used.some(p => p.kind === 'door_net') };
}
function pkNet(isNet, html) { return isNet ? '<span class="pk-net">' + html + '</span>' : html; }   // ข้อความของมุ้ง = สีชมพู

function getPrebuiltUseOption(order) {
    const items = prebuiltAvailFor(order);
    if (!items.length) return null;
    return { base: prebuiltBase(order.product_code), sets: Math.max(1, parseInt(order.quantity, 10) || 1), items };
}

function renderPrebuiltUseSection(opt) {
    if (!opt) return '';
    return `<section class="panel-use${panelKindCls(opt.items.some(t => t.part !== 'net'), opt.items.some(t => t.part === 'net'))}">
        <div class="panel-use-head">🧰 มีของประกอบรอรุ่นนี้ — หยิบกี่ชุด?
            <button type="button" class="btn btn-sm btn-outline" id="prebuiltUseFill">หยิบเต็มที่มี</button></div>
        <div class="panel-use-hint">ใส่จำนวนแล้ววัสดุส่วนนั้นจะลดลงจากรายการด้านล่างทันที · ของจะถูกหักออกจากสต็อกประกอบรอ · ไม่ใช้ใส่ 0</div>
        ${opt.items.map(t => `<div class="panel-use-row${t.part === 'net' ? ' is-net' : ''}">
            <span>${t.label} <small>งานนี้ใช้ ${opt.sets} ชุด · มีเก็บ ${t.have}${t.loc ? ' (📍' + esc(t.loc) + ')' : ''}${t.part === 'frame' ? ' · ติดชนกลางข้างก่อนใช้' : t.part === 'leaf' ? ' · ยังไม่ใส่กระจก' : ''}</small></span>
            <input type="number" min="0" max="${t.max}" value="0" data-pb="${t.part}" inputmode="numeric" aria-label="หยิบ${esc(t.label)}">
        </div>`).join('')}
    </section>`;
}

function prebuiltHintHtml(o) {
    // กำลังผลิต: บอกว่าใบนี้หยิบของประกอบรอแล้ว (ไปหยิบที่ช่องไหน)
    if (o.tracking_status === STATUS_PRODUCING) {
        const used = Array.isArray(o.prebuilt_used) ? o.prebuilt_used : [];
        if (!used.length) return '';
        const pk = prebuiltKindsUsed(o);
        return '<div class="card-panels' + panelKindCls(pk.glass, pk.net) + '"><div class="card-panels-label">🧰 งานนี้หยิบของประกอบรอแล้ว</div><div><b>'
            + used.map(p => {
                const s = prebuiltStock[p.kind + '|' + p.key];
                return pkNet(p.kind === 'door_net', (PREBUILT_LABEL[p.kind] || p.kind) + (p.kind === 'door_pattern' ? ' ' + esc(String(p.key).split('-')[1] || '') : '')
                    + ' ' + p.qty + (s && s.loc ? ' (📍' + esc(s.loc) + ')' : ''));
            }).join(' · ') + '</b>'
            + (used.some(p => p.kind === 'door_body' || p.kind === 'door_leaf') ? ' · ใส่กระจกได้เลย' : '')
            + (used.some(p => p.kind === 'door_frame') ? ' · กรอบกลางติดชนกลางข้างก่อนประกอบ' : '') + '</div></div>';
    }
    if (o.tracking_status !== STATUS_PENDING) return '';
    const items = prebuiltAvailFor(o);
    if (!items.length) return '';
    const base = prebuiltBase(o.product_code);
    const fkey = prebuiltFrameKey(o.product_code);
    const pend = allOrders.filter(x => x.tracking_status === STATUS_PENDING && !hasCustomSize(x));
    const sameBase = items.some(t => t.part !== 'frame') ? pend.filter(x => prebuiltBase(x.product_code) === base).length : 0;
    const sameFrame = items.some(t => t.part === 'frame') ? pend.filter(x => prebuiltFrameKey(x.product_code) === fkey).length : 0;
    return `<div class="card-panels${panelKindCls(items.some(t => t.part !== 'net'), items.some(t => t.part === 'net'))}">
        <div class="card-panels-label">🧰 มีของประกอบรอรุ่นนี้ หยิบใช้ได้</div>
        <div>✅ มีเก็บ: <b>${items.map(t => pkNet(t.part === 'net', t.label + ' ' + t.have + (t.loc ? ' (📍' + esc(t.loc) + ')' : ''))).join(' · ')}</b></div>
        ${sameBase > 1 ? `<div class="card-panels-warn">⚠️ มีงานประตูรุ่นนี้รออยู่ ${sameBase} ใบ ใช้ของชุดเดียวกัน</div>` : ''}
        ${sameFrame > 1 && sameFrame > sameBase ? `<div class="card-panels-warn">⚠️ มีงานประตูขนาด+สีนี้ (ทั้ง 2 บาน/4 บาน) รออยู่ ${sameFrame} ใบ ใช้กรอบกลางชุดเดียวกัน</div>` : ''}
        <div class="card-panels-note">กด "เริ่มผลิต" แล้วใส่จำนวนที่หยิบ · ระบบหักของประกอบรอและตัดวัสดุเฉพาะส่วนที่ขาดให้เอง</div>
    </div>`;
}

// ═══ ขนาดตามลูกค้า (งานสั่งขนาดพิเศษ · เจ้าของขอ 07/11/2569) ═══════════
// ลูกค้ากด SKU มาตรฐาน แต่สั่งขนาดจริงไม่ตรง → คนสั่งผลิตกรอกขนาดในการ์ด (เฉพาะงานรอผลิต)
// กติกา: SKU ต้องใหญ่กว่าหรือเท่ากับขนาดที่สั่ง ทั้งกว้างและสูง (ฐานข้อมูลเช็คซ้ำใน rpc_set_order_custom_size)
// ตัดสต็อกวัสดุของ SKU ตามเดิม · ขนาดตัดคิดจาก BOM ของ SKU (custom_cut_list) โชว์ที่หน้าเตรียมวัสดุ
function skuSizeWH(o) {
    const m = String(o?.product_size || '').match(/([0-9]+(?:\.[0-9]+)?)\s*[xX×]\s*([0-9]+(?:\.[0-9]+)?)/);
    return m ? [parseFloat(m[1]), parseFloat(m[2])] : null;
}
function fmtCm(n) { return String(Math.round(Number(n) * 10) / 10); }
function hasCustomSize(o) { return o && o.custom_width != null && o.custom_height != null; }

let customSizeTimer = null;
let customSizeSeq = 0;
function closeCustomSizeModal() {
    const ov = document.getElementById('customSizeModal');
    if (ov) ov.style.display = 'none';
    clearTimeout(customSizeTimer);
}

function openCustomSizeModal(id) {
    const o = allOrders.find(x => x.id === id);
    if (!o) { alert('❌ ไม่พบออเดอร์'); return; }
    if (o.tracking_status !== STATUS_PENDING || o.stock_deducted === true) {
        alert('แก้ขนาดได้เฉพาะงานที่ยังรอผลิต (ยังไม่ตัดวัสดุ)');
        return;
    }
    const sku = skuSizeWH(o);
    let ov = document.getElementById('customSizeModal');
    if (!ov) {
        ov = document.createElement('div');
        ov.id = 'customSizeModal';
        ov.className = 'modal-overlay';
        ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('[data-cs-close]')) closeCustomSizeModal(); });
        document.body.appendChild(ov);
    }
    ov.innerHTML = `<div class="modal-content cs-modal" role="dialog" aria-modal="true" aria-labelledby="csTitle">
        <div class="modal-header">
            <h3 class="modal-heading" id="csTitle">📐 ขนาดตามลูกค้าสั่ง</h3>
            <button type="button" class="modal-close-btn" data-cs-close aria-label="ปิด">✕</button>
        </div>
        <div class="cs-sku">ออเดอร์ <b>${esc(o.order_number || '-')}</b><br>
            SKU <b>${esc(o.product_code || '-')}</b> · ขนาดตาม SKU <b>${sku ? fmtCm(sku[0]) + ' x ' + fmtCm(sku[1]) : '-'}</b> ซม.</div>
        <div class="cs-rule">ขนาดที่ลูกค้าสั่งต้อง <b>ไม่เกินขนาด SKU</b> ทั้งกว้างและสูง · ระบบตัดวัสดุของ SKU นี้ แล้วช่างตัดลงตามขนาดในตาราง</div>
        <div class="cs-inputs">
            <label>กว้าง (ซม.)<input id="csW" type="number" step="0.1" min="1" inputmode="decimal" value="${o.custom_width ?? ''}"></label>
            <span class="cs-x">x</span>
            <label>สูง (ซม.)<input id="csH" type="number" step="0.1" min="1" inputmode="decimal" value="${o.custom_height ?? ''}"></label>
        </div>
        <div id="csMsg" class="cs-msg" role="status"></div>
        <div id="csPreview" class="cs-preview"></div>
        <div class="modal-actions cs-actions">
            ${hasCustomSize(o) ? '<button type="button" class="btn btn-outline btn-sm" id="csClear">↩ กลับไปใช้ขนาดตาม SKU</button>' : ''}
            <button type="button" class="btn btn-outline btn-sm" data-cs-close>ยกเลิก</button>
            <button type="button" class="btn btn-done btn-sm" id="csSave" disabled>💾 บันทึกขนาดลูกค้า</button>
        </div>
    </div>`;
    ov.style.display = 'flex';

    const wEl = document.getElementById('csW'), hEl = document.getElementById('csH');
    const msg = document.getElementById('csMsg'), prev = document.getElementById('csPreview');
    const saveBtn = document.getElementById('csSave');

    const tooBig = (w, h) => !!sku && (w > sku[0] || h > sku[1]);
    const check = () => {
        const w = parseFloat(wEl.value), h = parseFloat(hEl.value);
        // ยกเลิกผลคำนวณที่ค้างอยู่ทุกครั้งที่พิมพ์ — ไม่งั้นผลของตัวเลขเก่า (เช่น 15 ก่อนพิมพ์เป็น 150)
        // จะกลับมาโชว์ตาราง + เปิดปุ่มบันทึกทับข้อความเตือน
        clearTimeout(customSizeTimer);
        const seq = ++customSizeSeq;
        saveBtn.disabled = true;
        prev.innerHTML = '';
        if (!(w > 0) || !(h > 0)) { msg.className = 'cs-msg'; msg.textContent = 'กรอกกว้างและสูงที่ลูกค้าสั่ง'; return; }
        if (tooBig(w, h)) {
            msg.className = 'cs-msg is-error';
            msg.innerHTML = `❌ ขนาดที่สั่ง ${fmtCm(w)} x ${fmtCm(h)} <b>ใหญ่กว่า SKU</b> (${fmtCm(sku[0])} x ${fmtCm(sku[1])}) — ต้องให้ลูกค้ากด SKU ที่ใหญ่กว่าหรือเท่ากับขนาดที่สั่ง`;
            return;
        }
        if (sku && w === sku[0] && h === sku[1]) {
            msg.className = 'cs-msg';
            msg.textContent = 'ขนาดเท่ากับ SKU พอดี — ไม่ต้องตั้งขนาดพิเศษ';
            saveBtn.disabled = !hasCustomSize(o);
            return;
        }
        msg.className = 'cs-msg';
        msg.textContent = '⏳ กำลังคำนวณขนาดตัด...';
        customSizeTimer = setTimeout(async () => {
            try {
                const { data, error } = await db.rpc('custom_cut_list', { p_sku: o.product_code, p_width: w, p_height: h });
                if (seq !== customSizeSeq || parseFloat(wEl.value) !== w || parseFloat(hEl.value) !== h) return;
                if (error) throw error;
                const rows = (data || []).filter(r => r.base_size);
                const unsure = rows.filter(r => !r.sure).length;
                prev.innerHTML = rows.length ? `<table class="cs-table">
                    <thead><tr><th>วัสดุ</th><th>ตาม SKU</th><th>ตัดเป็น</th></tr></thead>
                    <tbody>${rows.map(r => `<tr class="${r.sure ? '' : 'is-unsure'}">
                        <td>${esc(r.component_product_code.replace(/-[0-9.]+(x[0-9.]+)?$/, ''))} <small>× ${r.component_qty}</small></td>
                        <td>${esc(r.base_size)}</td>
                        <td><b>${r.sure ? esc(r.cut_size) : '❓ วัดเอง'}</b></td></tr>`).join('')}</tbody></table>`
                    : '<div class="cs-msg">SKU นี้ไม่มีวัสดุที่ต้องตัดตามขนาด</div>';
                msg.className = unsure ? 'cs-msg is-warn' : 'cs-msg is-ok';
                msg.textContent = unsure
                    ? `⚠️ มี ${unsure} รายการที่ระบบคำนวณไม่ได้แน่ชัด — ช่างต้องวัดเอง`
                    : '✅ คำนวณขนาดตัดครบทุกชิ้น';
                saveBtn.disabled = false;
            } catch (err) {
                if (seq !== customSizeSeq) return;
                msg.className = 'cs-msg is-error';
                msg.textContent = '❌ คำนวณไม่สำเร็จ: ' + (err.message || err);
                saveBtn.disabled = false;   // บันทึกได้ ฐานข้อมูลเช็คกติกาเอง
            }
        }, 450);
    };
    wEl.addEventListener('input', check);
    hEl.addEventListener('input', check);
    hEl.addEventListener('keydown', e => { if (e.key === 'Enter' && !saveBtn.disabled) saveBtn.click(); });
    saveBtn.addEventListener('click', () => {
        const w = parseFloat(wEl.value), h = parseFloat(hEl.value);
        if (!(w > 0) || !(h > 0) || tooBig(w, h)) { check(); return; }   // เช็คซ้ำตอนกด กันพลาด
        saveCustomSize(o, w, h, saveBtn);
    });
    document.getElementById('csClear')?.addEventListener('click', e => saveCustomSize(o, null, null, e.currentTarget));
    if (hasCustomSize(o)) check();
    setTimeout(() => wEl.focus(), 50);
}

async function saveCustomSize(o, w, h, btn) {
    const clearing = w == null && h == null;
    if (!clearing && !confirm(`ยืนยันขนาดตามลูกค้า ${fmtCm(w)} x ${fmtCm(h)} ซม.\nออเดอร์ ${o.order_number || '-'} · SKU ${o.product_code}`)) return;
    if (pendingStatusUpdates.has(o.id)) return;
    pendingStatusUpdates.add(o.id);
    const old = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '⏳';
    try {
        const { data, error } = await db.rpc('rpc_set_order_custom_size', { p_order_id: o.id, p_width: w, p_height: h });
        if (error) throw error;
        const isSet = data?.status === 'ok';
        o.custom_width = isSet ? data.width : null;
        o.custom_height = isSet ? data.height : null;
        const action = isSet
            ? `ตั้งขนาดตามลูกค้า ${fmtCm(data.width)} x ${fmtCm(data.height)} (SKU ${fmtCm(data.sku_width)} x ${fmtCm(data.sku_height)})`
            : 'ล้างขนาดตามลูกค้า กลับไปใช้ขนาดตาม SKU';
        const { error: logError } = await db.from('production_logs').insert({ order_id: o.id, order_number: o.order_number || '-', action });
        if (logError) console.warn('Unable to save custom size log:', logError);
        log(`📐 ${action} · ออเดอร์ ${o.order_number || '-'}`, 'success');
        closeCustomSizeModal();
        applyFilters();
    } catch (err) {
        alert('❌ บันทึกขนาดไม่สำเร็จ: ' + (err.message || err));
        btn.disabled = false;
        btn.innerHTML = old;
    } finally {
        pendingStatusUpdates.delete(o.id);
    }
}

// ═══ ปุ่ม 🚚 ส่งแล้ว (แท็บตรวจเสร็จรอจัดส่ง · เจ้าของขอ 03/11/2569) ═══════════
// ติ๊กหลายใบ → ตรวจเสร็จรอจัดส่ง เป็น จัดส่งสำเร็จ ผ่าน rpc_mark_orders_shipped
// ฐานข้อมูลเช็คสิทธิ์ action_confirm_shipped + สถานะเอง · ย้อนกลับได้ด้วย rpc_unmark_orders_shipped
const shipSelected = new Set();   // id ที่ติ๊กไว้ (เฉพาะที่ยังแสดงอยู่)
let shipVisibleIds = [];          // id ที่แสดงในแท็บตอนนี้ (หลังกรอง/ค้นหา)
let lastShippedIds = [];          // ชุดล่าสุดที่กดส่งแล้ว ไว้กดย้อนกลับ

function canConfirmShipped() {
    return window.auth?.role === 'Ceo' || window.auth?.hasPermission?.('action_confirm_shipped') === true;
}

function renderShipBar(visibleOrders) {
    if (!canConfirmShipped()) return '';
    shipVisibleIds = visibleOrders.filter(o => !o.cancel_requested_at).map(o => o.id);   // ใบติดป้ายลูกค้ายกเลิก ห้ามส่ง
    const visible = new Set(shipVisibleIds);
    [...shipSelected].forEach(id => { if (!visible.has(id)) shipSelected.delete(id); });
    const n = shipVisibleIds.length;
    const k = shipSelected.size;
    const undo = lastShippedIds.length
        ? `<span class="ship-undo">✅ เพิ่งกดส่งแล้ว ${lastShippedIds.length} ใบ
               <button type="button" class="btn btn-outline btn-sm" onclick="undoShipped(this)">↩ ย้อนกลับชุดนี้</button></span>`
        : '';
    return `
        <div class="ship-bar" id="shipBar">
            <label class="ship-all">
                <input type="checkbox" id="shipAll" ${n && k === n ? 'checked' : ''} ${n ? '' : 'disabled'}
                    onchange="toggleShipAll(this.checked)"> เลือกทั้งหมดที่แสดง (${n} ใบ)
            </label>
            <button type="button" class="btn btn-sm btn-ship" id="btnShip" ${k ? '' : 'disabled'} onclick="markShipped(this)">🚚 ส่งแล้ว (${k} ใบ)</button>
            ${undo}
            <div class="ship-hint">ติ๊กใบที่ขนส่งมารับไปแล้ว แล้วกด 🚚 ส่งแล้ว · เปลี่ยนวันที่ตรวจเสร็จด้านบนเพื่อดูงานวันอื่น · ลบวันที่ = ดูทุกวัน</div>
        </div>`;
}

function refreshShipBar() {
    const n = shipVisibleIds.length, k = shipSelected.size;
    const btn = document.getElementById('btnShip');
    if (btn) { btn.disabled = !k; btn.textContent = `🚚 ส่งแล้ว (${k} ใบ)`; }
    const all = document.getElementById('shipAll');
    if (all) all.checked = n > 0 && k === n;
}

function toggleShipPick(id, checked, input) {
    if (checked) shipSelected.add(id); else shipSelected.delete(id);
    const label = input && input.closest('.ship-pick');
    if (label) label.classList.toggle('on', checked);
    refreshShipBar();
}

function toggleShipAll(checked) {
    shipSelected.clear();
    if (checked) shipVisibleIds.forEach(id => shipSelected.add(id));
    renderCards();
}

async function markShipped(btn) {
    if (!canConfirmShipped()) { alert('❌ บัญชีนี้ไม่มีสิทธิ์ยืนยันส่งของ'); return; }
    const ids = shipVisibleIds.filter(id => shipSelected.has(id));
    if (!ids.length) return;
    const picked = ids.map(id => allOrders.find(o => o.id === id)).filter(Boolean);
    const sample = picked.slice(0, 8).map(o => '• ' + formatProductionNumberLabel(o) + '  ' + (o.order_number || '-')).join('\n');
    const ok = confirm(
        '🚚 ยืนยันส่งแล้ว ' + ids.length + ' ใบ\n' +
        'สถานะจะเปลี่ยนเป็น "จัดส่งสำเร็จ"\n\n' +
        sample + (picked.length > 8 ? '\n… และอีก ' + (picked.length - 8) + ' ใบ' : '') +
        '\n\n(กดผิด ย้อนกลับได้จากปุ่มด้านบน)'
    );
    if (!ok) return;
    const old = btn.textContent;
    btn.disabled = true; btn.textContent = '⏳ กำลังบันทึก...';
    try {
        const { data, error } = await db.rpc('rpc_mark_orders_shipped', { p_order_ids: ids });
        if (error) throw error;
        lastShippedIds = (data && Array.isArray(data.order_ids)) ? data.order_ids : ids;
        shipSelected.clear();
        const skipped = Number(data && data.skipped) || 0;
        log('🚚 ส่งแล้ว ' + (data && data.updated) + ' ใบ' + (skipped ? ' · ข้าม ' + skipped + ' ใบ (สถานะเปลี่ยนไปแล้ว)' : ''), 'success');
        if (skipped) alert('บันทึกส่งแล้ว ' + data.updated + ' ใบ\nข้าม ' + skipped + ' ใบ เพราะสถานะไม่ใช่ "ตรวจเสร็จรอจัดส่ง" แล้ว (อาจมีคนกดไปก่อน)');
        await loadData();
    } catch (e) {
        const msg = (e && e.message) ? e.message : String(e);
        log('ส่งแล้วไม่สำเร็จ: ' + msg, 'error');
        alert('❌ ' + msg);
        btn.disabled = false; btn.textContent = old;
    }
}

async function undoShipped(btn) {
    if (!lastShippedIds.length) return;
    if (!confirm('↩ ย้อนกลับ ' + lastShippedIds.length + ' ใบ ให้เป็น "ตรวจเสร็จรอจัดส่ง" เหมือนเดิม?')) return;
    btn.disabled = true; btn.textContent = '⏳';
    try {
        const { data, error } = await db.rpc('rpc_unmark_orders_shipped', { p_order_ids: lastShippedIds });
        if (error) throw error;
        log('↩ ย้อนส่งแล้ว ' + (data && data.reverted) + ' ใบ', 'success');
        lastShippedIds = [];
        await loadData();
    } catch (e) {
        const msg = (e && e.message) ? e.message : String(e);
        log('ย้อนกลับไม่สำเร็จ: ' + msg, 'error');
        alert('❌ ' + msg);
        btn.disabled = false; btn.textContent = '↩ ย้อนกลับชุดนี้';
    }
}

window.toggleShipPick = toggleShipPick;
window.toggleShipAll = toggleShipAll;
window.markShipped = markShipped;
window.undoShipped = undoShipped;

function renderCards() {
    const statusMap = {
        pending: STATUS_PENDING,
        producing: STATUS_PRODUCING,
        done: STATUS_DONE,
        qcdone: STATUS_QC_DONE
    };
    selectFirstAllowedTab();
    const orders = getFiltered([statusMap[activeTab]], {
        autoApplyLatestDoneDate: activeTab === 'qcdone'
    });
    const container = document.getElementById('ordersContainer');

    try {
        const qEl = document.getElementById('searchInput');
        const rawQ = qEl ? String(qEl.value || '').trim().toLowerCase() : '';
        const q = rawQ.replace(/\s+/g, ' ');
        let filtered = orders;
        if (q) {
            filtered = orders.filter(o => {
                const fields = [
                    String(o.production_number || ''),
                    String(o.product_code || ''),
                    String(o.product_name || ''),
                    String(o.buyer_name || ''),
                    String(o.order_number || ''),
                    String(o.tracking_number || ''),
                    String(o.note || '')
                ].map(s => s.toLowerCase());
                return fields.some(f => f.includes(q));
            });
        }

        const shipBar = activeTab === 'qcdone' ? renderQcBacklogBar() + renderShipBar(filtered) : '';

        if (!filtered.length) {
            container.innerHTML = shipBar + `<div class="empty-state"><div class="emoji">✅</div><p>ไม่มีรายการ</p></div>`;
            return;
        }

        container.innerHTML = shipBar + filtered.map(renderOrderCard).join('');
    } catch (err) {
        console.error('renderCards error:', err);
        container.innerHTML = `<div class="empty-state"><p style="color:#f87171;">เกิดข้อผิดพลาดในการแสดงผล</p></div>`;
    }
}

// ─── UPDATE STATUS ────────────────────────
async function editProductionNumber(id, btnEl) {
    if (window.auth?.hasPermission?.('action_edit_production_number') !== true) {
        alert('❌ คุณไม่มีสิทธิ์แก้ไขเลขที่การผลิต');
        return;
    }

    if (pendingStatusUpdates.has(id)) return;

    const order = allOrders.find(item => item.id === id);
    if (!order) {
        alert('❌ ไม่พบออเดอร์ที่ต้องการแก้ไข');
        return;
    }

    const currentNumber = normalizeProductionNumberString(order.production_number) || '';
    const enteredValue = prompt(
        `แก้ไขเลขที่การผลิตของออเดอร์ ${order.order_number || '-'}\nรูปแบบ: ลำดับ/วันที่ เช่น 5/29`,
        currentNumber
    );
    if (enteredValue === null) return;

    const productionNumber = normalizeProductionNumberString(enteredValue);
    if (!productionNumber) {
        alert('❌ เลขที่การผลิตไม่ถูกต้อง\nกรุณากรอกเป็น ลำดับ/วันที่ เช่น 5/29');
        return;
    }
    if (productionNumber === currentNumber) return;

    const confirmed = confirm(
        `ยืนยันเปลี่ยนเลขที่การผลิต\n\n` +
        `ออเดอร์: ${order.order_number || '-'}\n` +
        `จาก: ${currentNumber || 'ยังไม่กำหนด'}\n` +
        `เป็น: ${productionNumber}`
    );
    if (!confirmed) return;

    pendingStatusUpdates.add(id);
    if (btnEl) {
        btnEl.disabled = true;
        btnEl.dataset.originalText = btnEl.innerHTML;
        btnEl.innerHTML = '⏳';
    }

    try {
        const { data: updatedOrder, error } = await db
            .from(TABLE)
            .update({ production_number: productionNumber })
            .eq('id', id)
            .select('production_number')
            .single();
        if (error) throw error;

        order.production_number = updatedOrder?.production_number || productionNumber;

        const { error: logError } = await db.from('production_logs').insert({
            order_id: id,
            order_number: order.order_number || '-',
            action: `แก้ไขเลขที่การผลิตจาก ${currentNumber || 'ยังไม่กำหนด'} เป็น ${order.production_number}`
        });
        if (logError) console.warn('Unable to save production number edit log:', logError);

        log(`✅ แก้ไขเลขที่การผลิตเป็น ${order.production_number} แล้ว`, 'success');
        applyFilters();
    } catch (err) {
        console.error('Edit production number error:', err);
        const message = err?.message || 'ไม่ทราบสาเหตุ';
        alert(`❌ แก้ไขเลขที่การผลิตไม่สำเร็จ: ${message}`);
        log(`แก้ไขเลขที่การผลิตไม่สำเร็จ: ${message}`, 'error');
    } finally {
        pendingStatusUpdates.delete(id);
        if (btnEl) {
            btnEl.disabled = false;
            btnEl.innerHTML = btnEl.dataset.originalText || '✏️ แก้ไข';
        }
    }
}

function cancelProductionOrder(id, btnEl) {
    if (window.auth?.hasPermission?.('action_cancel_order') !== true) {
        alert('❌ คุณไม่มีสิทธิ์ยกเลิกออเดอร์');
        return;
    }

    const order = allOrders.find(item => item.id === id);
    if (!order) {
        alert('❌ ไม่พบออเดอร์ที่ต้องการยกเลิก');
        return;
    }

    const confirmed = confirm(
        `ยืนยันยกเลิกออเดอร์ ${order.order_number || '-'}\nSKU: ${order.product_code || '-'}\n\nออเดอร์จะออกจากคิวฝ่ายผลิต แต่ข้อมูลยังอยู่ใน Supabase`
    );
    if (!confirmed) return;

    updateStatus(id, 'ยกเลิก', btnEl);
}

// ❌ ยกเลิกใบ กำลังผลิต / รอ QC / ตรวจเสร็จรอจัดส่ง (หน้าต่างอยู่ใน cancel-in-production.js)
// 🔁 ยกให้ใบอื่น (15/12/2569) — ใบ SKU เดียวกันที่รับชิ้นได้ (ฐานข้อมูลตรวจซ้ำอีกชั้นตอนกดยืนยัน)
function transferTargetsFor(o) {
    if (!o || !o.product_code || hasCustomSize(o)) return [];
    const sets = Math.max(1, parseInt(o.quantity, 10) || 1);
    return allOrders.filter(x => x.id !== o.id && x.product_code === o.product_code
        && (x.tracking_status === STATUS_PENDING || x.tracking_status === STATUS_PRODUCING)
        && !x.cancel_requested_at && !hasCustomSize(x)
        && Math.max(1, parseInt(x.quantity, 10) || 1) <= sets);
}
// ใบที่ลูกค้ายกเลิก SKU เดียวกัน ที่กำลังผลิต/ผลิตเสร็จแล้ว (เตือนก่อนเริ่มผลิตใบใหม่ · ใบ 301/302 เคยกดเริ่มผลิตไปก่อน ต้องย้อน)
function cancelledTwinsFor(o) {
    if (!o || !o.product_code || hasCustomSize(o)) return [];
    return allOrders.filter(x => x.id !== o.id && x.product_code === o.product_code && x.cancel_requested_at
        && [STATUS_PRODUCING, STATUS_DONE, STATUS_QC_DONE].includes(x.tracking_status) && !hasCustomSize(x));
}
// ย้อนใบที่กดเริ่มผลิตแล้ว (ยังไม่จ่ายวัสดุ) กลับเป็นรอผลิต ด้วยปุ่ม ↩ ย้อนกลับตัวเดิม (คืนวัสดุ ฯลฯ) → true = อยู่ที่รอผลิตแล้ว
async function revertForTransfer(orderId) {
    const read = async () => {
        const { data, error } = await db.from(TABLE).select('tracking_status,stock_deducted').eq('id', orderId).maybeSingle();
        if (error) throw error;
        return data || null;
    };
    const now = await read();
    if (now && now.tracking_status === STATUS_PENDING && now.stock_deducted !== true) return true;   // ย้อนไว้แล้ว
    const o = allOrders.find(x => x.id === orderId);
    if (!now || now.tracking_status !== STATUS_PRODUCING || !o || o.tracking_status !== STATUS_PRODUCING) {
        alert('❌ สถานะใบนี้เปลี่ยนไปแล้ว — รีเฟรชหน้าแล้วลองใหม่');
        return false;
    }
    await updateStatus(orderId, STATUS_PENDING);
    const after = await read();
    return !!after && after.tracking_status === STATUS_PENDING && after.stock_deducted !== true;
}
function openTransferCancelled(id) { openCancelInProduction(id, 'transfer'); }
window.openTransferCancelled = openTransferCancelled;

function openCancelInProduction(id, preset) {
    if (window.auth?.hasPermission?.('action_cancel_order') !== true) {
        alert('❌ คุณไม่มีสิทธิ์ยกเลิกออเดอร์');
        return;
    }
    const order = allOrders.find(item => item.id === id);
    if (!order) {
        alert('❌ ไม่พบออเดอร์ที่ต้องการยกเลิก');
        return;
    }
    if (!window.CancelInProduction) {
        alert('หน้าโหลดไม่ครบ กรุณารีเฟรชหน้าแล้วลองใหม่');
        return;
    }
    window.CancelInProduction.open(order, {
        db,
        log,
        label: formatProductionNumberLabel(order),
        preset: preset || '',
        canRevert: window.auth?.role === 'Ceo' || window.auth?.hasPermission?.('action_revert_production_order') === true,
        revertToPending: revertForTransfer,
        onDone: () => loadData()
    });
}
window.openCancelInProduction = openCancelInProduction;

async function deleteProductionOrder(id, btnEl) {
    if (window.auth?.hasPermission?.('action_delete_order') !== true) {
        alert('❌ คุณไม่มีสิทธิ์ลบออเดอร์');
        return;
    }

    if (pendingStatusUpdates.has(id)) return;

    const order = allOrders.find(item => item.id === id);
    if (!order) {
        alert('❌ ไม่พบออเดอร์ที่ต้องการลบ');
        return;
    }

    const isDone = order.tracking_status === STATUS_DONE || order.tracking_status === STATUS_QC_DONE;

    const confirmed = confirm(
        `ยืนยันลบออเดอร์ ${order.order_number || '-'}\nSKU: ${order.product_code || '-'}\n\n` +
        (isDone
            ? `ออเดอร์สถานะ "ผลิตสำเร็จแล้ว" จะถูกลบออกจากระบบโดยไม่ต้องคืนสต็อกวัสดุ\n`
            : `ระบบจะคืนสต็อกที่เกี่ยวข้อง แล้วลบออเดอร์ รายงานวัสดุเสีย และรายการจ่ายวัสดุของออเดอร์นี้ออกจาก Supabase\n`) +
        `การดำเนินการนี้ไม่สามารถย้อนกลับได้`
    );
    if (!confirmed) return;

    pendingStatusUpdates.add(id);
    const card = document.getElementById(`card_${id}`);
    if (btnEl) {
        btnEl.disabled = true;
        btnEl.dataset.originalText = btnEl.innerHTML;
        btnEl.innerHTML = '⏳ กำลังลบ...';
    }
    if (card) card.style.opacity = '0.5';

    try {
        if (isDone) {
            // หากผลิตสำเร็จแล้ว ให้ลบออเดอร์และข้อมูลที่เกี่ยวข้องโดยตรงโดยไม่ต้องคืนสต็อกวัสดุ
            await db.from('damaged_materials').delete().eq('order_id', id);
            await db.from('production_logs').delete().eq('order_id', id);
            await db.from('order_components').delete().eq('order_id', id);
            const { error: deleteErr } = await db.from(TABLE).delete().eq('id', id);
            if (deleteErr) throw deleteErr;
        } else {
            const { data: cleanupResult, error } = await db.rpc('rpc_delete_production_order_cleanup', {
                p_order_id: id
            });
            if (error) {
                if (order.stock_deducted === true) {
                    try { await performReturn(order); } catch (e) { console.warn('fallback return error', e); }
                }
                await db.from('damaged_materials').delete().eq('order_id', id);
                await db.from('production_logs').delete().eq('order_id', id);
                await db.from('order_components').delete().eq('order_id', id);
                const { error: deleteErr } = await db.from(TABLE).delete().eq('id', id);
                if (deleteErr) throw deleteErr;
            }
        }

        const index = allOrders.findIndex(item => item.id === id);
        if (index !== -1) allOrders.splice(index, 1);
        log(
            `🗑️ ลบออเดอร์ ${order.order_number || id} ออกจากระบบเรียบร้อยแล้ว`,
            'success'
        );

        if (card) {
            card.style.transition = 'all 0.3s ease';
            card.style.transform = 'scale(0.95)';
            card.style.opacity = '0';
            setTimeout(() => applyFilters(), 320);
        } else {
            applyFilters();
        }
    } catch (err) {
        log(`❌ ลบออเดอร์ไม่สำเร็จ: ${err.message}`, 'error');
        alert(`❌ ลบออเดอร์ไม่สำเร็จ: ${err.message}`);
        if (card) card.style.opacity = '1';
        if (btnEl) btnEl.disabled = false;
    } finally {
        pendingStatusUpdates.delete(id);
        if (btnEl?.dataset.originalText) btnEl.innerHTML = btnEl.dataset.originalText;
    }
}

// ✅ ผลิตสำเร็จ จากใบกำลังผลิต (กำลังผลิต → รอ QC)
function canFinishProducing() {
    return window.auth?.role === 'Ceo' || window.auth?.hasPermission?.('action_complete_production') === true;
}

// ✂️ ฝ่ายผลิตรอการ์ดตัดสด (15/12/2569 · เจ้าของเลือกแบบ ก "คงด่าน + แจ้งคลังทันที + จดประวัติ")
//   กดผลิตสำเร็จ → ถามฐานก่อน: ยังมีการ์ดตัดสดรอ = ฐานจด + แจ้งแผนกจัดของ (การ์ดแดง + เสียง ที่หน้าจัดเตรียมวัสดุ)
//   ยังไม่รัน fresh-cut-prod-wait-20261215.sql = คืน null → ไปต่อแบบเดิม (ด่านในฐานข้อมูลยังกันเหมือนเดิม)
async function reportFreshCutBlock(orderId) {
    try {
        const { data, error } = await db.rpc('rpc_fresh_cut_block_report', { p_order_id: orderId });
        if (error) throw error;
        return data || null;
    } catch (e) {
        if (!/rpc_fresh_cut_block_report|schema cache|function/i.test(String(e?.message || ''))) console.warn('fresh cut block report:', e);
        return null;
    }
}
function freshCutBlockMessage(fc) {
    const items = String(fc.items || '').split(' · ').filter(Boolean);
    const lines = items.slice(0, 8).map(s => '• ' + s);
    if (items.length > 8) lines.push('…อีก ' + (items.length - 8) + ' ชิ้น');
    return '⏳ ยังกดผลิตสำเร็จไม่ได้ — ใบ ' + (fc.production_number || '-') + ' ยังมีการ์ดตัดสดรออยู่ ' + (fc.n || items.length) + ' ใบ\n\n'
        + lines.join('\n') + '\n\n'
        + '✅ ระบบแจ้งแผนกจัดของแล้ว (การ์ดขึ้นสีแดง + มีเสียง ที่หน้าจัดเตรียมวัสดุ)\n'
        + 'รอแผนกจัดของปิดการ์ด (✅ ตัดเสร็จ / 🧺 ใช้ชิ้นในชั้น) แล้วกดผลิตสำเร็จใหม่อีกครั้ง'
        + (Number(fc.tries) > 1 ? '\n\n(ใบนี้กดไปแล้ว ' + fc.tries + ' ครั้ง)' : '');
}

async function updateStatus(id, newStatus, btnEl) {
    getAudioContext();
    if (pendingStatusUpdates.has(id)) {
        log(`⚠️ คำสั่งอัปเดตสถานะสำหรับออเดอร์ ${id} ถูกดำเนินการอยู่แล้ว`, 'warn');
        if (btnEl) btnEl.disabled = true;
        return;
    }

    pendingStatusUpdates.add(id);
    if (btnEl) {
        btnEl.disabled = true;
        btnEl.dataset.originalText = btnEl.dataset.originalText || btnEl.innerHTML;
        btnEl.innerHTML = '⏳ กำลังอัปเดต...';
    }

    const order = allOrders.find(o => o.id === id);
    log(`กำลังอัปเดต [${order?.order_number || id}] → ${newStatus}...`);
    const card = document.getElementById(`card_${id}`);
    if (card) card.style.opacity = '0.5';
    let skipBatchToUndo = null;   // ✂️ จดข้ามตัดไว้แล้ว แต่เปลี่ยนสถานะไม่สำเร็จ → ลบทิ้ง
    let prebuiltTaken = false;    // 🧰 หยิบของประกอบรอแล้ว → โหลดยอดใหม่ให้การ์ดใบอื่น

    try {
        const isRevertingFromDone = order?.tracking_status === STATUS_DONE && newStatus !== STATUS_DONE;

        if (order?.tracking_status === STATUS_PRODUCING && newStatus === STATUS_DONE && !canFinishProducing()) {
            log('❌ คุณไม่มีสิทธิ์กดผลิตสำเร็จ', 'error');
            alert('❌ บัญชีนี้ไม่มีสิทธิ์กด "ผลิตสำเร็จ" — ผลิตเสร็จแล้วให้แจ้ง CGA กดให้');
            if (card) card.style.opacity = '1';
            if (btnEl) btnEl.disabled = false;
            pendingStatusUpdates.delete(id);
            return;
        }

        // ตรวจสอบสิทธิ์หากกดผลิตสำเร็จโดยตรงจาก รอผลิต
        // เหตุผลที่กดผลิตสำเร็จจากรอผลิต — เก็บเฉพาะรอบนี้ (เดิมเก็บใน window แล้วค้างไปติดใบถัดไปถ้ากดยกเลิกกลางทาง · 08/12)
        let pendingCompleteReason = null;
        if (order?.tracking_status === STATUS_PENDING && newStatus === STATUS_DONE) {
            const canFinishPending = window.auth?.role === 'Ceo' || window.auth?.hasPermission?.('action_complete_pending_production') === true;
            if (!canFinishPending) {
                log('❌ คุณไม่มีสิทธิ์ใช้ปุ่มผลิตสำเร็จของรอผลิต', 'error');
                alert('❌ คุณไม่มีสิทธิ์ใช้ปุ่มผลิตสำเร็จจากหน้ารอผลิต (กรุณาให้ CEO กำหนดสิทธิ์ให้)');
                if (card) card.style.opacity = '1';
                if (btnEl) btnEl.disabled = false;
                pendingStatusUpdates.delete(id);
                return;
            }

            // ถามเหตุผลก่อนผลิตสำเร็จจาก รอผลิต
            const reason = await new Promise((resolve) => {
                // สร้าง modal
                const overlay = document.createElement('div');
                overlay.style.cssText = `position:fixed;inset:0;background:rgba(0,0,0,0.65);z-index:9999;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(4px);`;

                const modal = document.createElement('div');
                modal.style.cssText = `background:#1e293b;border:1px solid rgba(99,102,241,0.4);border-radius:16px;padding:28px 32px;width:420px;max-width:90vw;box-shadow:0 20px 60px rgba(0,0,0,0.5);`;
                modal.innerHTML = `
                    <div style="display:flex;align-items:center;gap:10px;margin-bottom:16px;">
                        <span style="font-size:1.4rem;">✅</span>
                        <h3 style="margin:0;color:#f1f5f9;font-size:1.05rem;">ยืนยันผลิตสำเร็จ (รอผลิต)</h3>
                    </div>
                    <p style="color:#94a3b8;font-size:0.875rem;margin:0 0 14px;">ออเดอร์ #<strong style="color:#e2e8f0;">${order?.order_number || id}</strong></p>
                    <label style="display:block;color:#cbd5e1;font-size:0.85rem;margin-bottom:8px;">เหตุผลที่ผลิตสำเร็จโดยไม่ผ่านขั้นตอนปกติ <span style="color:#f87171;">*</span></label>
                    <textarea id="pendingCompleteReason" rows="3" placeholder="เช่น ผลิตด้วยวัสดุสำรอง, ลูกค้าต้องการด่วน, ฯลฯ"
                        style="width:100%;box-sizing:border-box;background:#0f172a;border:1px solid rgba(99,102,241,0.35);border-radius:10px;color:#f1f5f9;padding:10px 12px;font-size:0.875rem;resize:vertical;outline:none;font-family:inherit;"></textarea>
                    <div style="display:flex;gap:10px;margin-top:18px;justify-content:flex-end;">
                        <button id="pendingCompleteCancel" style="padding:9px 20px;border-radius:9px;border:1px solid rgba(148,163,184,0.3);background:transparent;color:#94a3b8;cursor:pointer;font-size:0.875rem;font-family:inherit;">ยกเลิก</button>
                        <button id="pendingCompleteConfirm" style="padding:9px 20px;border-radius:9px;border:none;background:linear-gradient(135deg,#6366f1,#4f46e5);color:#fff;cursor:pointer;font-size:0.875rem;font-weight:600;font-family:inherit;">✅ ยืนยันผลิตสำเร็จ</button>
                    </div>
                `;
                overlay.appendChild(modal);
                document.body.appendChild(overlay);

                const textarea = modal.querySelector('#pendingCompleteReason');
                const confirmBtn = modal.querySelector('#pendingCompleteConfirm');
                const cancelBtn = modal.querySelector('#pendingCompleteCancel');

                setTimeout(() => textarea.focus(), 80);

                const cleanup = () => document.body.removeChild(overlay);

                cancelBtn.onclick = () => { cleanup(); resolve(null); };
                overlay.onclick = (e) => { if (e.target === overlay) { cleanup(); resolve(null); } };
                confirmBtn.onclick = () => {
                    const val = textarea.value.trim();
                    if (!val) {
                        textarea.style.borderColor = '#f87171';
                        textarea.placeholder = '⚠️ กรุณากรอกเหตุผลก่อน';
                        textarea.focus();
                        return;
                    }
                    cleanup();
                    resolve(val);
                };
            });

            if (!reason) {
                // กดยกเลิก
                if (card) card.style.opacity = '1';
                if (btnEl) btnEl.disabled = false;
                pendingStatusUpdates.delete(id);
                return;
            }

            // เก็บเหตุผลไว้ใส่ใน updatePayload ด้านล่าง
            pendingCompleteReason = reason;
        }

        // ตรวจสอบสิทธิ์การกดปุ่มย้อนกลับ
        const isReverting = (order?.tracking_status === STATUS_PRODUCING && newStatus === STATUS_PENDING) ||
                            (order?.tracking_status === STATUS_DONE && newStatus !== STATUS_DONE);
        if (isReverting) {
            const canRevert = window.auth?.role === 'Ceo' || window.auth?.hasPermission?.('action_revert_production_order') === true;
            if (!canRevert) {
                log('❌ คุณไม่มีสิทธิ์ใช้ปุ่มย้อนกลับสถานะ', 'error');
                alert('❌ คุณไม่มีสิทธิ์ใช้ปุ่มย้อนกลับสถานะ (กรุณาให้ CEO กำหนดสิทธิ์ให้)');
                if (card) card.style.opacity = '1';
                if (btnEl) btnEl.disabled = false;
                pendingStatusUpdates.delete(id);
                return;
            }
        }

        // ย้อนจาก "ผลิตสำเร็จแล้ว" ต้องบอกเหตุผล (จดลงประวัติใบพร้อมชื่อคนกด · เจ้าของเคาะ 08/12 หลังใบ 130/8)
        let revertReason = null;
        if (isRevertingFromDone) {
            revertReason = (prompt(`เหตุผลที่ย้อนกลับใบ #${order?.order_number || id} (เลขที่ผลิต ${order?.production_number || '-'}) จาก "ผลิตสำเร็จแล้ว" — จำเป็น`) || '').trim();
            if (revertReason.length < 3) {
                alert('❌ ต้องใส่เหตุผลอย่างน้อย 3 ตัวอักษร — ยังไม่ได้ย้อนกลับ');
                if (card) card.style.opacity = '1';
                if (btnEl) btnEl.disabled = false;
                pendingStatusUpdates.delete(id);
                return;
            }
        }

        // ตรวจสอบว่ามีรายการจัดเตรียมวัสดุที่ถูกจ่ายแล้วหรือไม่ หากกดย้อนกลับไปเป็น 'รอผลิต' (ยกเว้นย้อนกลับจาก ผลิตสำเร็จแล้ว)
        if (newStatus === STATUS_PENDING && !isRevertingFromDone) {
            const { data: dispatchedLogs, error: checkError } = await db
                .from('stock_movement_log')
                .select('id')
                .eq('dispatched', true)
                .like('reason', 'ตัดสต็อกอัตโนมัติ (เริ่มผลิต%')
                .like('reason', `%ID ออเดอร์: ${id}%`);

            if (checkError) {
                console.error('Check dispatch error:', checkError);
            } else if (dispatchedLogs && dispatchedLogs.length > 0) {
                log(`❌ ไม่สามารถย้อนกลับได้ เนื่องจากวัสดุถูกจ่ายให้ฝ่ายผลิตแล้ว`, 'error');
                if (card) card.style.opacity = '1';
                if (btnEl) btnEl.disabled = false;
                pendingStatusUpdates.delete(id);
                // ผู้มีสิทธิ์ "ย้อนกลับพิเศษ" เลือกคืนวัสดุแล้วย้อนได้ · คนอื่นเห็นข้อความเดิม
                if (canForceRevertDispatched()) {
                    await forceRevertDispatched(order || { id });
                } else {
                    alert(`❌ ไม่สามารถย้อนกลับสถานะเป็น "รอผลิต" ได้\nเนื่องจากวัสดุสำหรับออเดอร์นี้ (#${order?.order_number || id}) ได้ถูกจ่ายให้ฝ่ายผลิตแล้ว\n\nถ้าจ่ายผิด ให้ผู้มีสิทธิ์ "ย้อนกลับพิเศษ (คืนวัสดุ)" เป็นคนกดย้อนกลับ`);
                }
                return;
            }

            // ยังไม่จ่ายวัสดุ = ย้อนได้ แต่ต้องถามก่อน (เดิมกดพลาดครั้งเดียวใบเด้งกลับรอผลิตทันที · ห้องทดสอบเจอ 08/12)
            if (order?.tracking_status === STATUS_PRODUCING) {
                const okRevert = confirm(
                    `↩️ ยืนยันย้อนใบ #${order?.order_number || id} (เลขที่ผลิต ${order?.production_number || '-'})\n` +
                    `จาก "กำลังผลิต" กลับเป็น "รอผลิต"?\n\n` +
                    (order?.stock_deducted === true ? '• วัสดุที่ตัดไว้ตอนเริ่มผลิต จะคืนเข้าสต็อก\n' : '') +
                    '• การ์ดตัดสดของใบนี้ที่ยังไม่ได้ตัด จะถูกยกเลิก\n' +
                    '• ถ้าจะผลิตต่อ ต้องกด 🔨 เริ่มผลิต ใหม่\n\n' +
                    'กด "ตกลง" = ย้อนกลับ · กด "ยกเลิก" = ไม่ทำอะไร'
                );
                // 🪟 ใบที่หยิบบานเก่ามาใช้ → ถามก่อนว่าบานดีหรือเสีย (เสีย = ไม่คืนเข้าสต๊อกบาน · เจ้าของสั่ง 23/12/2569)
                if (!okRevert || !(await window.PanelRevertAsk.ask(db, order))) {
                    if (card) card.style.opacity = '1';
                    if (btnEl) btnEl.disabled = false;
                    pendingStatusUpdates.delete(id);
                    return;
                }
            }
        }

        const updatePayload = { tracking_status: newStatus };
        const now = new Date().toISOString();
        if (newStatus === STATUS_PRODUCING) {
            updatePayload.production_started_at = order?.production_started_at || now;
            updatePayload.production_completed_at = null;
        } else if (newStatus === STATUS_DONE) {
            updatePayload.production_completed_at = now;
            if (!order?.production_started_at) {
                updatePayload.production_started_at = now;
            }
            // บันทึกเหตุผลที่กดผลิตสำเร็จจาก รอผลิต — ต่อท้ายหมายเหตุเดิม (เดิมเขียนทับหมายเหตุลูกค้าหาย · 08/12)
            if (pendingCompleteReason) {
                let baseNote = order?.note || '';
                try {
                    const { data: fresh } = await db.from(TABLE).select('note').eq('id', id).maybeSingle();
                    if (fresh) baseNote = fresh.note || '';
                } catch (_) { /* อ่านไม่ได้ = ใช้หมายเหตุที่มีบนจอ */ }
                const tag = `[ผลิตสำเร็จจากรอผลิต] ${pendingCompleteReason}`;
                updatePayload.note = baseNote ? `${baseNote}\n${tag}` : tag;
            }
        } else if (newStatus === STATUS_PENDING) {
            updatePayload.production_started_at = null;
            updatePayload.production_completed_at = null;
        }


        // เมื่อกดย้อนกลับจาก ผลิตสำเร็จแล้ว -> ไม่ต้องคืนสต็อกวัสดุและสต็อกสำรอง
        const isMovingToProducing = (newStatus === STATUS_PRODUCING);
        const isAlreadyProducing = (order?.tracking_status === STATUS_PRODUCING);
        const isAlreadyDeducted = (order?.stock_deducted === true);

        // ตัดสต็อกเฉพาะเมื่อย้ายเข้า กำลังผลิต จาก รอผลิต (ไม่ตัดเมื่อข้ามไป ผลิตสำเร็จ เลย หรือเมื่อย้อนกลับจาก ผลิตสำเร็จแล้ว)
        const shouldDeduct = isMovingToProducing && !isAlreadyProducing && !isAlreadyDeducted && !isRevertingFromDone;

        if (shouldDeduct) {
            // 🔁 มีใบที่ลูกค้ายกเลิก SKU เดียวกัน → ใช้แทนได้ ไม่ต้องผลิตใหม่ (15/12/2569)
            const twins = cancelledTwinsFor(order);
            if (twins.length) {
                const lines = twins.map(x => `• ${formatProductionNumberLabel(x)} — ${x.tracking_status === STATUS_PRODUCING ? 'กำลังผลิต (รอผลิตเสร็จ)' : (x.tracking_status === STATUS_DONE ? 'ผลิตเสร็จแล้ว รอ QC' : 'ตรวจเสร็จแล้ว')}`).join('\n');
                const goOn = confirm(`⚠️ มีใบที่ลูกค้ายกเลิก SKU เดียวกับใบนี้ ใช้แทนได้ ไม่ต้องผลิตใหม่\n\n${lines}\n\nวิธีใช้: ยังไม่ต้องเริ่มผลิตใบนี้ · ใบนั้นผลิตเสร็จแล้วกด 🔁 ยกให้ใบอื่น ที่การ์ดใบนั้น แล้วเลือกใบนี้ (${formatProductionNumberLabel(order)})\n\nกด "ตกลง" = เริ่มผลิตใบนี้ใหม่อยู่ดี\nกด "ยกเลิก" = ยังไม่เริ่ม`);
                if (!goOn) {
                    log(`🔁 ยังไม่เริ่มผลิต [${order?.order_number || id}] — รอใช้ใบที่ลูกค้ายกเลิก SKU เดียวกัน`, 'info');
                    if (card) card.style.opacity = '1';
                    if (btnEl) {
                        btnEl.disabled = false;
                        btnEl.innerHTML = '🔨 เริ่มผลิต';
                    }
                    return;
                }
            }
            log(`📦 ระบบกำลังตรวจสอบส่วนประกอบสำหรับ [${order?.order_number || id}]...`);
            const deductionMode = await performDeduction(order);
            if (!deductionMode) {
                log(`⚠️ การตัดสต็อกถูกยกเลิก โดยผู้ใช้ [${order?.order_number || id}]`, 'info');
                if (card) card.style.opacity = '1';
                if (btnEl) {
                    btnEl.disabled = false;
                    btnEl.innerHTML = '🔨 เริ่มผลิต';
                }
                return;
            }

            if (deductionMode?.mode === 'backup') {
                const completedAt = new Date().toISOString();
                const index = allOrders.findIndex(item => item.id === id);
                if (index !== -1) {
                    allOrders[index] = {
                        ...allOrders[index],
                        tracking_status: STATUS_DONE,
                        stock_deducted: true,
                        production_started_at: allOrders[index].production_started_at || completedAt,
                        production_completed_at: completedAt
                    };
                }
                log(`✅ ใช้สต็อกสำรองและปิดงานออเดอร์ ${order?.order_number || id} แล้ว`, 'success');
                queueSound('done');
                if (card) {
                    card.style.transition = 'all 0.35s ease';
                    card.style.transform = 'scale(0.9)';
                    card.style.opacity = '0';
                    setTimeout(() => applyFilters(), 360);
                } else {
                    applyFilters();
                }
                return;
            }
            updatePayload.stock_deducted = deductionMode?.stockDeducted === true;
            skipBatchToUndo = deductionMode?.skipBatch || null;
            prebuiltTaken = deductionMode?.prebuiltTaken === true;
        }

        // คืนสต็อกเฉพาะเมื่อย้อนกลับเป็น รอผลิต จาก กำลังผลิต ที่เคยตัดสต็อกไว้ (ไม่คืนสต็อกหากย้อนกลับจาก ผลิตสำเร็จแล้ว)
        const shouldReturn = newStatus === STATUS_PENDING && order?.stock_deducted === true && !isRevertingFromDone;
        if (shouldReturn) {
            const returnedStatus = await performReturn(order);
            if (returnedStatus) {
                updatePayload.stock_deducted = false;
                // 11/12/2569 เจ้าของ (ใบ 193/11): ป้ายเดิมไม่บอกว่าใครย้อน → ประวัติจ่ายออกอ่านเหมือนคนเริ่มผลิตเป็นคนย้อน
                //   ใส่ชื่อคนย้อน + เวลา · ต้องขึ้นต้นด้วย "คืนสต็อกแล้ว" (ด่านล็อกสต็อกยอมให้แก้เหตุผลเป็นข้อความนี้เท่านั้น)
                //   ไม่ทับแถวที่ติดป้ายไปแล้วจากการย้อนรอบก่อน (ไม่งั้นชื่อคนย้อนรอบแรกหาย)
                const who = (await currentActor()).email || 'ไม่ทราบชื่อ';
                const when = new Date().toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
                await db
                    .from('stock_movement_log')
                    .update({
                        reason: `คืนสต็อกแล้ว — ย้อนโดย ${who} ${when} (แถวนี้คือที่ตัดตอนเริ่มผลิต · ชื่อช่องผู้ผลิต = คนกดเริ่มผลิต ไม่ใช่คนย้อน) | source: production-return-marked | order_id: ${id} | order_number: ${order?.order_number || '-'} | sku: ${order?.product_code || '-'} | old_reason_contains: ID ออเดอร์: ${id}`
                    })
                    .eq('dispatched', false)
                    .like('reason', `%ID ออเดอร์: ${id}%`)
                    .not('reason', 'like', 'คืนสต็อกแล้ว%');
            }
        }

        if (newStatus === STATUS_DONE) {
            // ตรวจสอบการจ่ายวัสดุเฉพาะออเดอร์ที่เคยอยู่ในขั้นตอนกำลังผลิตและตัดสต็อกไว้
            if (order?.tracking_status === STATUS_PRODUCING && order?.stock_deducted === true) {
                const { data: undispatchedLogs, error: dispatchCheckErr } = await db
                    .from('stock_movement_log')
                    .select('id, item_id, item_name')
                    .eq('dispatched', false)
                    .like('reason', 'ตัดสต็อกอัตโนมัติ (เริ่มผลิต%')
                    .like('reason', `%ID ออเดอร์: ${id}%`);

                if (dispatchCheckErr) {
                    console.error('Dispatch check error:', dispatchCheckErr);
                } else if (undispatchedLogs && undispatchedLogs.length > 0) {
                    log(`❌ ไม่สามารถกดผลิตสำเร็จได้ เนื่องจากยังไม่ได้จ่ายวัสดุให้ฝ่ายผลิต`, 'error');
                    alert(await undispatchedMessage(undispatchedLogs));
                    if (card) card.style.opacity = '1';
                    if (btnEl) {
                        btnEl.disabled = false;
                        if (btnEl.dataset.originalText) btnEl.innerHTML = btnEl.dataset.originalText;
                    }
                    pendingStatusUpdates.delete(id);
                    return;
                }
            }

            try {
                const { data: undeliveredDamages, error: dmgErr } = await db
                    .from('damaged_materials')
                    .select('id,status')
                    .eq('order_id', id)
                    .in('status', ['pending', 'card'])
                    .limit(5);

                if (dmgErr) {
                    console.error('Damage check error:', dmgErr);
                } else if (undeliveredDamages && undeliveredDamages.length > 0) {
                    const hasCard = undeliveredDamages.some(r => r.status === 'card');
                    log(`❌ ไม่สามารถกดผลิตสำเร็จได้ เนื่องจากพบวัสดุชำรุดที่ยังไม่ได้จ่าย`, 'error');
                    alert(hasCard
                        ? `❌ ไม่สามารถกดผลิตสำเร็จได้\n\nใบนี้มีวัสดุเสียหายที่รอแผนกจัดเตรียมทำชิ้นทดแทน (การ์ด 🔁 ที่หน้าจัดเตรียมวัสดุ)\nรอให้แผนกจัดเตรียมกดปิดการ์ดก่อน`
                        : `❌ ไม่สามารถกดผลิตสำเร็จได้\n\nพบรายการวัสดุชำรุดที่ยังไม่ได้กด "จ่ายของแล้ว" ในหน้ารายงานวัสดุเสียหาย (Damage Report)\nกรุณาไปที่หน้า "รายงานวัสดุเสียหาย" และกด "จ่ายของแล้ว" สำหรับรายการที่เกี่ยวข้องก่อน\n\n🔩 ถ้าเป็นอะไหล่ในตู้ QC (ล้อ · ยางกันชน · มือจับ · จับล็อก · ชิ้นมุ้ง) ให้ QC กด "✅ จ่ายชิ้นใหม่" ที่หน้า 🔩 อะไหล่ QC`);
                    if (card) card.style.opacity = '1';
                    if (btnEl) {
                        btnEl.disabled = false;
                        if (btnEl.dataset.originalText) btnEl.innerHTML = btnEl.dataset.originalText;
                    }
                    pendingStatusUpdates.delete(id);
                    return;
                }
            } catch (err) {
                console.error('Error checking damaged_materials:', err);
            }

            // ✂️ การ์ดตัดสดยังรอ → ฐานไม่ให้กดผลิตสำเร็จ (ด่าน 08/12) · 15/12 ถามก่อน: ติด = จด + แจ้งแผนกจัดของ แล้วบอกว่ารอชิ้นอะไร
            const fcBlock = await reportFreshCutBlock(id);
            if (fcBlock && fcBlock.blocked) {
                log(`⏳ ยังกดผลิตสำเร็จไม่ได้ — การ์ดตัดสดค้าง ${fcBlock.n} ใบ (แจ้งแผนกจัดของแล้ว)`, 'warn');
                alert(freshCutBlockMessage(fcBlock));
                if (card) card.style.opacity = '1';
                if (btnEl) {
                    btnEl.disabled = false;
                    if (btnEl.dataset.originalText) btnEl.innerHTML = btnEl.dataset.originalText;
                }
                pendingStatusUpdates.delete(id);
                return;
            }
        }

        const { data: updatedOrder, error } = await db
            .from(TABLE)
            .update(updatePayload)
            .eq('id', id)
            .select('production_number,production_started_at,production_completed_at,stock_deducted')
            .single();
        if (error) throw error;

        const persistedUpdate = { ...updatePayload, ...(updatedOrder || {}) };
        if (newStatus === STATUS_PRODUCING && !persistedUpdate.production_number) {
            log('เริ่มผลิตแล้ว แต่ฐานข้อมูลยังไม่ได้สร้างเลขที่การผลิต', 'warn');
        } else if (newStatus === STATUS_PRODUCING) {
            log(`เลขที่การผลิต: ${persistedUpdate.production_number}`, 'success');
        }

        const logReason = revertReason || pendingCompleteReason;
        try {
            const actor = await currentActor();
            const { error: logErr2 } = await db.from('production_logs').insert({
                order_id: id,
                order_number: order?.order_number || '-',
                action: `เปลี่ยนสถานะเป็น ${newStatus}` + (logReason ? ` — เหตุผล: ${logReason}` : '') + (actor.email ? ` — โดย ${actor.email}` : ''),
                ...(actor.id ? { performed_by: actor.id, user_id: actor.id } : {}),   // อ่านไม่ได้ = ให้ฐานใส่เอง (auth.uid())
                meta: { by: actor.email, from: order?.tracking_status || null, to: newStatus, ...(logReason ? { reason: logReason } : {}) }
            });
            if (logErr2) console.error('Failed to save log', logErr2);
        } catch (logErr) {
            console.error('Failed to save log', logErr);
        }

        const idx = allOrders.findIndex(o => o.id === id);
        if (idx !== -1) {
            if (!PROD_STATUSES.includes(newStatus)) {
                allOrders.splice(idx, 1);
            } else {
                allOrders[idx] = { ...allOrders[idx], ...persistedUpdate };
            }
        }
        if (prebuiltTaken) {
            // ยอดของประกอบรอเปลี่ยน → การ์ดใบอื่นต้องเห็นยอดใหม่ · การ์ดใบนี้บอกว่าหยิบอะไรไป (ไม่ต้องรอรีเฟรชหน้า)
            try {
                await loadPrebuiltForHints();
                const { data: pu } = await db.from('stock_orders').select('prebuilt_used').eq('id', id).maybeSingle();
                const k = allOrders.findIndex(o => o.id === id);
                if (pu && k !== -1) allOrders[k].prebuilt_used = pu.prebuilt_used;
            } catch (e) { /* โชว์ไม่ได้ก็ไม่เป็นไร รีเฟรชแล้วเห็นเอง */ }
        }

        log(`✅ อัปเดตสำเร็จ [${order?.order_number}] → ${newStatus}`, 'success');

        if (newStatus === STATUS_PRODUCING) {
            queueSound('start');
        } else if (newStatus === STATUS_DONE) {
            queueSound('done');
        } else if (newStatus === STATUS_PENDING) {
            queueSound('revert');
        }

        if (card) {
            card.style.transition = 'all 0.35s ease';
            card.style.transform = 'scale(0.9)';
            card.style.opacity = '0';
            setTimeout(() => applyFilters(), 360);
        } else {
            applyFilters();
        }
    } catch (err) {
        log(`อัปเดตล้มเหลว: ${err.message}`, 'error');
        if (skipBatchToUndo) await cancelSkipBatch(skipBatchToUndo);
        if (card) card.style.opacity = '1';
        if (btnEl) {
            btnEl.disabled = false;
            if (btnEl.dataset.originalText) {
                btnEl.innerHTML = btnEl.dataset.originalText;
            }
        }
        // ด่านการ์ดตัดสดในฐานข้อมูลกันไว้ (ถามก่อนแล้วยังหลุดมา เช่น การ์ดเพิ่งเกิด) → จด + แจ้งแผนกจัดของ แล้วบอกเป็นภาษาคน
        const fcBlock = newStatus === STATUS_DONE && /การ์ดตัดสดรออยู่/.test(String(err?.message || '')) ? await reportFreshCutBlock(id) : null;
        alert(fcBlock && fcBlock.blocked ? freshCutBlockMessage(fcBlock) : `❌ อัปเดตสถานะล้มเหลว: ${err.message}`);
    } finally {
        pendingStatusUpdates.delete(id);
        if (btnEl && btnEl.dataset.originalText) {
            btnEl.innerHTML = btnEl.dataset.originalText;
        }
    }
}

// ─── SUMMARY MODAL ────────────────────────
function openSummaryModal() {
    const pending = getFiltered([STATUS_PENDING]);
    const producing = getFiltered([STATUS_PRODUCING]);
    const groups = buildGroups([...pending, ...producing]);
    const totalQty = groups.reduce((s, g) => s + g.totalQty, 0);
    const now = new Date().toLocaleString('th-TH');

    let text = `🏭 สรุปการผลิต — ${now}\n${'─'.repeat(40)}\n`;
    text += `📦 รอผลิต: ${pending.length} ออเดอร์ | 🔨 กำลังผลิต: ${producing.length} ออเดอร์\n`;
    text += `🔢 รวมทั้งหมด: ${totalQty} ชิ้น\n${'─'.repeat(40)}\n\n`;
    groups.forEach((g, i) => {
        const sku = g.product_code ? ` [${g.product_code}]` : '';
        const size = g.product_size ? ` ไซส์ ${g.product_size}` : '';
        const slots = g.slots != null ? ` ${g.slots}ช่อง` : '';
        const pattern = g.pattern ? ` ${g.pattern}` : '';
        const al = g.aluminum_color ? ` สีอลู:${g.aluminum_color}` : '';
        const gl = g.glass_color ? ` กระจก:${g.glass_color}` : '';
        const screen = g.screen_type ? ` [${g.screen_type}]` : '';
        text += `${i + 1}. ${g.product_name}${sku}${size}${slots}${pattern}${al}${gl}${screen}\n   ➜ ผลิต ${g.totalQty} ชิ้น (${g.orderCount} ออเดอร์)\n\n`;
    });
    text += `${'─'.repeat(40)}\n✅ ระบบบันทึกสต็อก`;

    document.getElementById('summaryText').textContent = text;
    document.getElementById('summaryModal').style.display = 'flex';
}

function closeSummaryModal() { document.getElementById('summaryModal').style.display = 'none'; }

function doCopy() {
    navigator.clipboard.writeText(document.getElementById('summaryText').textContent).then(() => {
        log('📋 คัดลอกสรุปสำเร็จ!', 'success');
        closeSummaryModal();
        alert('📋 คัดลอกแล้ว! นำไปวางใน LINE ได้เลย ✅');
    });
}

// ─── HISTORY MODAL ────────────────────────
function closeHistoryModal() { document.getElementById('historyModal').style.display = 'none'; }
async function viewHistory(id) {
    document.getElementById('historyModal').style.display = 'flex';
    const content = document.getElementById('historyContent');
    content.innerHTML = `<div class="empty-state"><div class="spinner"></div><p>กำลังโหลดประวัติ...</p></div>`;

    try {
        const { data, error } = await db.from('production_logs')
            .select('*')
            .eq('order_id', id)
            .order('created_at', { ascending: false });
        if (error) throw error;

        if (!data || data.length === 0) {
            content.innerHTML = `<div class="empty-state" style="padding:1rem;"><p>ไม่มีประวัติการอัปเดตสถานะของออเดอร์นี้</p></div>`;
            return;
        }

        content.innerHTML = data.map(lg => {
            const d = new Date(lg.created_at);
            return `<div style="padding:0.8rem; border-bottom:1px solid var(--border); display:flex; flex-direction:column; gap:4px; background: rgba(255,255,255,0.02); margin-bottom:4px; border-radius:10px;">
                <div style="font-weight:600; color:var(--primary-bright); font-size: 0.95rem;">${esc(lg.action)}</div>
                <div style="font-size:0.82rem; color:var(--muted);">📅 ${d.toLocaleDateString('th-TH')} 🕒 ${d.toLocaleTimeString('th-TH')}</div>
            </div>`;
        }).join('');
    } catch (err) {
        content.innerHTML = `<div style="color:#f87171; text-align:center; padding:1rem;">❌ โหลดประวัติล้มเหลว: ${err.message}</div>`;
    }
}

// ─── SOUND NOTIFICATION ─────────────────────
let audioCtx = null;
let soundEnabled = true;

// รวบเสียง (เจ้าของขอ 12/11/2569): หลายออเดอร์เข้ามาพร้อมกัน → ดังครั้งเดียว ไม่ซ้อนกันเป็นก้อน
// ออเดอร์ใหม่รอรวบ 2.5 วินาทีนับจากใบแรก · เริ่มผลิต/ผลิตสำเร็จ/ย้อนกลับ รอ 0.8 วินาที
// เสียงพูดจะบอกจำนวนด้วย เช่น "มีออเดอร์ใหม่ 20 ใบ"
const SOUND_BATCH_MS = { new_order: 2500, start: 800, done: 800, revert: 800 };
const soundBatches = {};
function queueSound(key) {
    if (!soundEnabled) return;
    const b = soundBatches[key] || (soundBatches[key] = { count: 0, timer: null });
    b.count++;
    if (b.timer) return;
    b.timer = setTimeout(() => {
        const n = b.count;
        b.count = 0;
        b.timer = null;
        const fn = { new_order: playNotificationSound, start: playStartProductionSound, done: playSuccessSound, revert: playRevertSound }[key];
        if (fn) fn(n);
    }, SOUND_BATCH_MS[key] || 800);
}

function getAudioContext() {
    if (!audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass) {
            audioCtx = new AudioContextClass();
        }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume();
    }
    return audioCtx;
}

function playNotificationSound(count) {
    if (!soundEnabled) return;
    if (window.SoundPrefs && SoundPrefs.play('new_order', count)) return;   // เสียงที่ผู้ใช้ตั้งเอง (sound-settings.js)
    try {
        const ctx = getAudioContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') {
            ctx.resume();
        }

        const now = ctx.currentTime;
        
        // เสียงกระดิ่งกังวานชัดเจนสำหรับแจ้งเตือนออเดอร์โรงงาน (Loud High-Visibility 4-Tone Chime)
        const notes = [
            { freq: 783.99,  start: 0.00, duration: 0.28, gain: 0.85, type: 'triangle' }, // G5 (เสียงเริ่ม)
            { freq: 1046.50, start: 0.12, duration: 0.32, gain: 0.95, type: 'triangle' }, // C6 (เสียงกลาง)
            { freq: 1318.51, start: 0.25, duration: 0.55, gain: 1.00, type: 'sine' },     // E6 (เสียงกังวาน)
            { freq: 1567.98, start: 0.40, duration: 0.70, gain: 0.90, type: 'sine' }      // G6 (เสียงปิดท้ายก้อง)
        ];

        notes.forEach(n => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            
            osc.type = n.type;
            osc.frequency.setValueAtTime(n.freq, now + n.start);
            
            gain.gain.setValueAtTime(n.gain, now + n.start);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration);
            
            osc.connect(gain);
            gain.connect(ctx.destination);
            
            osc.start(now + n.start);
            osc.stop(now + n.start + n.duration);
        });
    } catch (e) {
        console.warn('Unable to play notification sound:', e);
    }
}

function playStartProductionSound(count) {
    if (!soundEnabled) return;
    if (window.SoundPrefs && SoundPrefs.play('start', count)) return;   // เสียงที่ผู้ใช้ตั้งเอง (sound-settings.js)
    try {
        const ctx = getAudioContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') ctx.resume();

        const now = ctx.currentTime;
        // เสียงตอบรับเมื่อเริ่มผลิต (ตึ๊ด-ดึ๊ง! 🔨)
        const notes = [
            { freq: 523.25, start: 0.00, duration: 0.15, gain: 0.75, type: 'triangle' }, // C5
            { freq: 783.99, start: 0.10, duration: 0.35, gain: 0.95, type: 'triangle' }  // G5
        ];

        notes.forEach(n => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = n.type;
            osc.frequency.setValueAtTime(n.freq, now + n.start);
            gain.gain.setValueAtTime(n.gain, now + n.start);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + n.start);
            osc.stop(now + n.start + n.duration);
        });
    } catch (e) {
        console.warn('Unable to play start sound:', e);
    }
}

function playSuccessSound(count) {
    if (!soundEnabled) return;
    if (window.SoundPrefs && SoundPrefs.play('done', count)) return;   // เสียงที่ผู้ใช้ตั้งเอง (sound-settings.js)
    try {
        const ctx = getAudioContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') ctx.resume();

        const now = ctx.currentTime;
        // เสียงตอบรับผลิตสำเร็จ (ตึ๊ด-ตึ๊ด-ดึ๊ง! 🎉)
        const notes = [
            { freq: 523.25, start: 0.00, duration: 0.10, gain: 0.65, type: 'triangle' }, // C5
            { freq: 659.25, start: 0.08, duration: 0.10, gain: 0.75, type: 'triangle' }, // E5
            { freq: 783.99, start: 0.16, duration: 0.15, gain: 0.85, type: 'triangle' }, // G5
            { freq: 1046.50, start: 0.26, duration: 0.45, gain: 0.95, type: 'sine' }     // C6
        ];

        notes.forEach(n => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = n.type;
            osc.frequency.setValueAtTime(n.freq, now + n.start);
            gain.gain.setValueAtTime(n.gain, now + n.start);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + n.start);
            osc.stop(now + n.start + n.duration);
        });
    } catch (e) {
        console.warn('Unable to play success sound:', e);
    }
}

function playRevertSound() {
    if (!soundEnabled) return;
    try {
        const ctx = getAudioContext();
        if (!ctx) return;
        if (ctx.state === 'suspended') ctx.resume();

        const now = ctx.currentTime;
        // เสียงย้อนกลับ (ดึ๊ง-ตึ๊ด ระดับลดลง)
        const notes = [
            { freq: 783.99, start: 0.00, duration: 0.18, gain: 0.75, type: 'triangle' }, // G5
            { freq: 523.25, start: 0.15, duration: 0.30, gain: 0.65, type: 'triangle' }  // C5
        ];

        notes.forEach(n => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = n.type;
            osc.frequency.setValueAtTime(n.freq, now + n.start);
            gain.gain.setValueAtTime(n.gain, now + n.start);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.duration);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now + n.start);
            osc.stop(now + n.start + n.duration);
        });
    } catch (e) {
        console.warn('Unable to play revert sound:', e);
    }
}

function toggleNotificationSound() {
    soundEnabled = !soundEnabled;
    const btn = document.getElementById('soundToggleBtn');
    if (btn) {
        btn.textContent = soundEnabled ? '🔔 เสียงแจ้งเตือน: เปิด' : '🔕 เสียงแจ้งเตือน: ปิด';
        btn.style.color = soundEnabled ? '' : '#f87171';
    }
    if (soundEnabled) {
        playNotificationSound();
        showToast('🔔 เปิดเสียงแจ้งเตือนแล้ว (ทดสอบเสียงดัง 🔊)', 'info');
    } else {
        showToast('🔕 ปิดเสียงแจ้งเตือนแล้ว', 'warn');
    }
}

function unlockAudioOnInteraction() {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
        ctx.resume();
    }
}

document.addEventListener('click', unlockAudioOnInteraction);
document.addEventListener('keydown', unlockAudioOnInteraction);

// ─── REALTIME ─────────────────────────────
function setupRealtime() {
    const dot = document.getElementById('rtDot');
    const label = document.getElementById('rtLabel');
    db.channel('prod:stock_orders')
        .on('postgres_changes', { event: '*', schema: 'public', table: TABLE }, payload => {
            const { eventType, new: nw, old: ol } = payload;
            if (eventType === 'INSERT') {
                if (PROD_STATUSES.includes(nw.tracking_status) && canViewProductionStatus(nw.tracking_status) && canViewProductionSku(nw.product_code)) {
                    allOrders.push(nw);
                    log(`📥 ออเดอร์ใหม่: ${nw.order_number || '?'}`, 'success');
                    queueSound('new_order');
                }
            } else if (eventType === 'UPDATE') {
                const idx = allOrders.findIndex(o => o.id === nw.id);
                if (PROD_STATUSES.includes(nw.tracking_status) && canViewProductionStatus(nw.tracking_status) && canViewProductionSku(nw.product_code)) {
                    if (idx !== -1) {
                        const prevStatus = allOrders[idx].tracking_status;
                        allOrders[idx] = { ...allOrders[idx], ...nw };
                        if (prevStatus !== nw.tracking_status) {
                            if (nw.tracking_status === STATUS_PRODUCING) {
                                queueSound('start');
                            } else if (nw.tracking_status === STATUS_DONE) {
                                queueSound('done');
                            } else if (nw.tracking_status === STATUS_PENDING) {
                                queueSound('revert');
                            }
                        }
                    } else {
                        allOrders.push(nw);
                        queueSound('new_order');
                    }
                } else {
                    if (idx !== -1) allOrders.splice(idx, 1);
                }
                log(`🔄 อัปเดต: ${nw.order_number || '?'}`, 'info');
            }
            else if (eventType === 'DELETE') {
                allOrders = allOrders.filter(o => o.id !== ol.id);
            }
            enrichOrdersWithDispatchStatus().then(() => applyFilters());
        })
        .subscribe(status => {
            if (status === 'SUBSCRIBED') {
                dot.classList.remove('off');
                label.textContent = 'Realtime พร้อม';
            } else {
                dot.classList.add('off');
                label.textContent = 'Realtime ขาด';
            }
        });

    db.channel('prod:dispatch_watch')
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'stock_movement_log' }, () => {
            enrichOrdersWithDispatchStatus().then(() => applyFilters());
        })
        .subscribe();

    db.channel('prod:damaged_watch')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'damaged_materials' }, () => {
            enrichOrdersWithDamageStatus().then(() => applyFilters());
        })
        .subscribe();

    // ประหยัดเน็ต: หน้านี้มีสัญญาณเรียลไทม์ครบแล้ว (prod:dispatch_watch ด้านบน)
    // การดึงซ้ำทุก 10 วินาทีจึงเป็นของซ้ำซ้อน เหลือไว้เป็นตัวสำรองรอบละ 1 นาที
    // และหยุดเมื่อไม่ได้เปิดดูหน้าจอ (มือถืออยู่ในกระเป๋า)
    if (dispatchPollInterval) clearInterval(dispatchPollInterval);
    dispatchPollInterval = setInterval(() => {
        if (document.hidden) return;
        enrichOrdersWithDispatchStatus().then(() => applyFilters());
    }, 60000);

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) enrichOrdersWithDispatchStatus().then(() => applyFilters());
    });
}

// ─── UTILS ────────────────────────────────
function esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ─── DAMAGE REPORT ─────────────────────────
// 14/12/2569 เจ้าของสั่ง: ใช้หน้าต่างกลาง damage-report.js (พิมพ์ค้นหาชิ้นส่วน · อลูแตะรูปเส้นเลือกบริเวณที่เสีย
//   + ใส่ความยาวส่วนที่ยังดี) → บันทึกผ่านฐาน rpc_damage_report (ผ่านด่านล็อกสต็อก · หน้าเว็บแก้ยอดเองไม่ได้แล้ว)
//   อลูในใบงาน = ขึ้นการ์ด 🔁 ให้แผนกจัดเตรียมตัดชิ้นทดแทน (กดผลิตสำเร็จไม่ได้จนกว่าจะปิดการ์ด) · ส่วนดีขึ้นการ์ด ♻️ ตัดลงไซส์
function openDamageModal(orderId) {
    const order = allOrders.find(o => o.id === orderId);
    if (!window.DamageReport) { alert('❌ โหลดหน้าต่างรายงานวัสดุเสียหายไม่สำเร็จ — รีเฟรชหน้า'); return; }
    window.DamageReport.open({
        order: { id: orderId, order_number: order?.order_number, production_number: order?.production_number,
                 product_code: order?.product_code, product_name: order?.product_name },
        source: 'production',
        fallbackCodes: async () => (order ? await fetchComponentsForOrder(order) : [])
            .map(item => String(item.component_product_code || '').trim()).filter(Boolean),
        onDone: (r) => {
            log(`✅ บันทึกวัสดุเสียหาย ออเดอร์ ${order?.order_number || orderId}${r?.status === 'card' ? ' — รอแผนกจัดเตรียมปิดการ์ด 🔁' : ''}`, 'success');
            loadData();
        }
    });
}

// ─── INIT ─────────────────────────────────
let productionInitialized = false;
window.addEventListener('auth-ready', async () => {
    if (productionInitialized) return;
    productionInitialized = true;
    if (window.SoundPrefs) SoundPrefs.init(db);   // โหลดเสียงที่ผู้ใช้ตั้งไว้ (ไม่รอ)
    selectFirstAllowedTab();
    await loadData();
    setupRealtime();
});
