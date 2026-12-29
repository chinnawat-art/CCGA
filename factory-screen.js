// จอโรงงานสด (factory_screen.html) · ข้อมูลจริงจาก ERP ผ่าน rpc_factory_screen · ลงเวลาโอทีผ่าน rpc_ot_*
// ฉากโรงงาน/ตัวละครยกมาจากตัวอย่าง Artifact (02/12/2569) · ตัวเลขทุกตัวมาจากฐานข้อมูล ท่าทางระหว่างรอเป็นภาพประกอบ
(function () {
// ───────── มุมมองแบบมุมเฉียง (isometric) ─────────
const TW = 56, TH = 28, OX = 426, OY = 136, NS = 'http://www.w3.org/2000/svg';
const FONT = 'Kanit, Noto Sans Thai, Tahoma, sans-serif';
let NOMAP = false;
const Yf = y => NOMAP ? y + .4 : y <= 5.2 ? y : y >= 6.8 ? y + .8 : 5.2 + (y - 5.2) * 1.5;
const P = (x, y, z = 0) => { const v = Yf(y); return [(x - v) * TW / 2 + OX, (x + v) * TH / 2 + OY - z]; };
const K = (x, y) => x + Yf(y);   // ค่าลึก-ตื้นสำหรับเรียงของบนจอ
const pts = a => a.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
function shade(h, f) { const n = parseInt(h.slice(1), 16); return 'rgb(' + [n >> 16, n >> 8 & 255, n & 255].map(v => Math.round(v * f)).join(',') + ')'; }
const poly = (a, fill, extra) => '<polygon points="' + pts(a) + '" fill="' + fill + '" ' + (extra || 'stroke="rgba(0,0,0,.07)"') + '/>';
function box(x, y, w, d, h, c, z0 = 0, op = 1) {
  const t = [P(x, y, z0 + h), P(x + w, y, z0 + h), P(x + w, y + d, z0 + h), P(x, y + d, z0 + h)];
  const l = [P(x, y + d, z0), P(x + w, y + d, z0), P(x + w, y + d, z0 + h), P(x, y + d, z0 + h)];
  const r = [P(x + w, y, z0), P(x + w, y + d, z0), P(x + w, y + d, z0 + h), P(x + w, y, z0 + h)];
  return '<g opacity="' + op + '">' + poly(l, shade(c, .84)) + poly(r, shade(c, .7)) + poly(t, c) + '</g>';
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mk = tag => document.createElementNS(NS, tag);
const pick1 = a => a[Math.floor(Math.random() * a.length)];

// ───────── ผังโรงงาน (ตามภาพผังที่ส่งมา) ─────────
// x = ลึกจากหลังโรงงาน (0) ไปหน้าโรงงาน (22) · y = ข้าง (ฝั่งบนจอ 0–5.2 · ทางเดินกลาง · ฝั่งล่างจอ 6.8–12)
// แถบหลังสุด (x 0–4) = คลัง 3 ส่วน มีทางเดินหน้าชั้น (x ≈ 3.35) ต่อกับทางเดินกลางเป็นรูปตัว T
// lane = แนวเดินในห้อง · door = ช่องประตูออกทางเดินกลาง · side: back = แถบคลัง, top = ฝั่งบนจอ, bot = ฝั่งล่างจอ
const AISLE = 6, XC = 3.35, FX = 22;
const ZONES = [
  { k: 'store', n: 'คลังวัสดุ', x: 0, y: -.8, w: 2.7, h: 4.6, c: '#eadcc6', side: 'back' },
  { k: 'alu', n: 'อะลูมิเนียมเส้นยาว', x: 0, y: 3.8, w: 2.7, h: 4.4, c: '#e2e5e9', side: 'back' },
  { k: 'gst', n: 'สต็อกบานกระจก', x: 0, y: 8.2, w: 2.7, h: 4.6, c: '#d9eaee', side: 'back' },
  { k: 'stage', n: 'พักวัสดุ', x: 4, y: 0, w: 3.6, h: 5.2, c: '#e9dfcb', lane: 4.55, door: 5.8, side: 'top' },
  { k: 'door', n: 'ผลิตประตู', x: 7.6, y: 0, w: 3.6, h: 5.2, c: '#f0e3cf', lane: 4.55, door: 9.4, side: 'top' },
  { k: 'box', n: 'แพ็กกล่อง · รอส่ง', x: 11.2, y: 0, w: 3.6, h: 5.2, c: '#ece4d3', lane: 4.55, door: 13, side: 'top' },
  { k: 'parts', n: 'สต็อกอะไหล่', x: 14.8, y: 0, w: 3.6, h: 5.2, c: '#e5e1d8', lane: 4.55, door: 16.6, side: 'top' },
  { k: 'fm', n: 'ผู้จัดการฝ่ายผลิต', x: 18.4, y: 0, w: 3.6, h: 5.2, c: '#dde6ee', lane: 1.7, door: 21.45, side: 'top' },
  { k: 'net', n: 'ผลิตมุ้ง', x: 4, y: 6.8, w: 3.6, h: 5.2, c: '#efe8cc', lane: 7.45, door: 7, side: 'bot' },
  { k: 'win', n: 'ผลิตหน้าต่าง', x: 7.6, y: 6.8, w: 3.6, h: 5.2, c: '#f3e8d2', lane: 7.45, door: 10.6, side: 'bot' },
  { k: 'qc', n: 'QC และแพ็ก', x: 11.2, y: 6.8, w: 3.6, h: 5.2, c: '#e2ecd8', lane: 7.45, door: 11.85, side: 'bot' },
  { k: 'ceo', n: 'ห้อง CEO', sub: 'CEO · การตลาด · ผจก.สต๊อก', x: 14.8, y: 6.8, w: 3.6, h: 5.2, c: '#e4e0f0', lane: 7.45, door: 17.6, side: 'bot' },
  { k: 'cfo', n: 'ห้อง CFO', sub: 'CFO · บัญชี · ฝ่ายขาย', x: 18.4, y: 6.8, w: 3.6, h: 5.2, c: '#f0dde7', lane: 7.45, door: 18.9, side: 'bot' }
];
const glyphs = t => t.replace(/[ัิ-ฺ็-๎]/g, '').length;
function rectFloor(x, y, w, d, fill, extra) { return poly([P(x, y), P(x + w, y), P(x + w, y + d), P(x, y + d)], fill, extra); }
function buildStatic() {
  let s = '';
  // ลานจอดรถหน้าโรงงาน
  NOMAP = true;
  s += rectFloor(24.3, 4.3, 4.1, 4.1, '#d4ccc0');
  s += rectFloor(24.5, 4.75, 3.9, 2.5, 'none', 'stroke="#f7f2ea" stroke-width="2.5" stroke-dasharray="10 7"');
  const [bx, by] = P(26.6, 8, 0);
  s += '<text transform="matrix(0.894,0.447,-0.894,0.447,' + bx.toFixed(1) + ',' + by.toFixed(1) + ')" text-anchor="middle" font-size="15" font-weight="600" fill="#a39684" font-family="' + FONT + '">รถขนส่ง 14:30-15:00</text>';
  NOMAP = false;
  // พื้นโรงงาน: แถบคลังหลังกว้างกว่าตัวอาคาร (รูปตัว T กลับหัว แบบในภาพ)
  s += rectFloor(0, -.8, 4, 13.6, '#f7f2ea') + rectFloor(4, 0, 18, 12, '#f7f2ea');
  ZONES.forEach(z => { s += rectFloor(z.x + .08, z.y + .08, z.w - .16, z.h - .16, z.c, 'stroke="rgba(0,0,0,.12)" stroke-dasharray="6 5"'); });
  s += rectFloor(2.7, 5.2, 19.3, 1.6, '#efe6d8') + rectFloor(2.7, -.8, 1.3, 13.6, '#efe6d8');      // ทางเดินกลาง + ทางเดินหน้าชั้นคลัง
  s += rectFloor(4, 5.23, 18, .05, '#e0c98f', 'stroke="none"') + rectFloor(4, 6.72, 18, .05, '#e0c98f', 'stroke="none"') + rectFloor(2.73, -.8, .05, 13.6, '#e0c98f', 'stroke="none"');
  for (let x = 4.4; x < 21.6; x += 1.6) s += rectFloor(x, 5.97, .8, .06, '#e0c98f', 'stroke="none"');
  s += rectFloor(22, 3.6, 2.2, 4.8, '#e7dfd1') + rectFloor(22.08, 3.68, 2.04, 4.64, 'none', 'stroke="#c9b89f" stroke-width="1.5" stroke-dasharray="7 5"');   // จุดพักของรอส่งขึ้นรถ
  s += rectFloor(22.05, 5.45, .5, 1.1, '#b9875e');   // พรมเช็ดเท้า
  // ผนังสูงด้านหลัง
  const WH = 92;
  s += poly([P(0, -.8), P(0, 12.8), P(0, 12.8, WH), P(0, -.8, WH)], '#d3c6b4');
  s += poly([P(0, -.8), P(4, -.8), P(4, -.8, WH), P(0, -.8, WH)], '#e3d8c9');
  s += poly([P(4, -.8), P(4, 0), P(4, 0, WH), P(4, -.8, WH)], '#d3c6b4');
  s += poly([P(4, 0), P(FX, 0), P(FX, 0, WH), P(4, 0, WH)], '#e3d8c9');
  const [lx, ly] = P(0, 6, 76);
  s += '<text transform="matrix(0.894,-0.447,0,1,' + lx.toFixed(1) + ',' + ly.toFixed(1) + ')" text-anchor="middle" font-size="20" font-weight="600" fill="#a8977f" font-family="' + FONT + '">CGA ALUTECH</text>';
  // ป้ายแผนก: แถบคลัง = บนผนังหลัง · ฝั่งบนจอ = บนผนังหลังห้อง · ฝั่งล่างจอ = ตั้งริมขอบหน้า
  let sign = '';
  ZONES.forEach(z => {
    const cx = z.x + z.w / 2, hh = z.sub ? 15 : 10;   // 02/12 เจ้าของขอตัวหนังสือป้ายแผนกเล็กลง
    const [x, y] = z.side === 'back' ? P(.05, z.y + z.h / 2, 58) : z.side === 'top' ? P(cx, .05, 62) : P(cx, z.y + z.h - .2, 16);
    const w = Math.max(glyphs(z.n) * 7.2, z.sub ? glyphs(z.sub) * 5.8 : 0) + 18;
    sign += '<g transform="translate(' + x.toFixed(1) + ',' + y.toFixed(1) + ')"><rect x="' + (-w / 2) + '" y="' + (-hh) + '" width="' + w + '" height="' + hh * 2 + '" rx="10" fill="#fff" stroke="#d9cdbd"/>'
      + '<text y="' + (z.sub ? -2.5 : 4) + '" text-anchor="middle" font-size="10.5" fill="#5b5248" font-family="' + FONT + '">' + esc(z.n) + '</text>'
      + (z.sub ? '<text y="9.5" text-anchor="middle" font-size="9" fill="#8a7d6d" font-family="' + FONT + '">' + esc(z.sub) + '</text>' : '') + '</g>';
  });
  const [fx, fy] = P(23.1, 8.25, 16), fw = glyphs('จุดพักของรอส่งขึ้นรถ') * 7.2 + 18;
  sign += '<g transform="translate(' + fx.toFixed(1) + ',' + fy.toFixed(1) + ')"><rect x="' + (-fw / 2) + '" y="-10" width="' + fw + '" height="20" rx="10" fill="#fff7ed" stroke="#f0b37a"/><text y="4" text-anchor="middle" font-size="10.5" fill="#9a3412" font-family="' + FONT + '">จุดพักของรอส่งขึ้นรถ</text></g>';
  document.getElementById('gStatic').innerHTML = s;
  document.getElementById('gSign').innerHTML = sign;
}

// ของในฉาก: [key ลึก, svg] → สร้าง node ครั้งเดียว · ของชิ้นยาวหั่นเป็นท่อนสั้น ให้เรียงหน้า-หลังกับคนได้ถูก
const PROPS = [];
function prop(x, y, w, d, h, c, z0, op) { PROPS.push([K(x + w / 2, y + d / 2), box(x, y, w, d, h, c, z0, op)]); }
function grp(x, y, w, d, svg) { PROPS.push([K(x + w / 2, y + d / 2), svg]); }
const SOLID = '#d9ccb9', GLASS = '#cfe6f2';
const hit = (gaps, a, b) => (gaps || []).some(([g0, g1]) => b > g0 + 1e-6 && a < g1 - 1e-6);
// ผนังกั้นห้อง = ผนังเตี้ยทึบ + กระจกด้านบน (แบบในภาพ)
function seg(x, y, w, d, sh, gh) { grp(x, y, w, d, box(x, y, w, d, sh, SOLID) + (gh ? box(x, y, w, d, gh, GLASS, sh, .35) : '')); }
function wallX(x, y0, y1, sh, gh, gaps) { for (let y = y0; y < y1 - 1e-6; y += .5) { const d = Math.min(.5, y1 - y); if (!hit(gaps, y, y + d)) seg(x - .06, y, .12, d, sh, gh); } }
function wallY(y, x0, x1, sh, gh, gaps) { for (let x = x0; x < x1 - 1e-6; x += .5) { const w = Math.min(.5, x1 - x); if (!hit(gaps, x, x + w)) seg(x, y - .06, w, .12, sh, gh); } }
function monitor(x, y) { prop(x, y, .6, .15, 11, '#334155', 16); }
function laptop(x, y) { prop(x, y, .55, .35, 1.5, '#64748b', 16); prop(x, y + .33, .55, .06, 9, '#334155', 17.5); }
function plant(x, y) { grp(x, y, .45, .45, box(x, y, .45, .45, 8, '#a16207') + box(x + .05, y + .05, .35, .35, 22, '#4ade80', 8)); }
// โต๊ะหน้าคน (คนนั่ง/ยืนหลังโต๊ะ หันหน้าออกจอ)
function desk(px, py, w, c, scr) { prop(px - w / 2, py + .35, w, .6, 16, c); if (scr === 'mon') monitor(px - .3, py + .75); else laptop(px - .27, py + .42); }
// ชั้นวางชิดผนังหลัง x=0 (ยาวตามแนว y)
function shelfY(x, y, d, goods) {
  const w = .75, h = 64;
  let s = box(x, y, .1, d, h, '#a8865c') + box(x, y, w, .06, h, '#b08b5e');
  [0, 21, 42].forEach((z, L) => { s += box(x, y, w, d, 3, '#8d6e4a', z); for (let k = 0; (k + 1) * .45 <= d - .05; k++) s += box(x + .15, y + .08 + k * .45, w - .25, .36, 14, goods[(k + L) % goods.length], z + 3); });
  s += box(x, y, w, d, 3, '#8d6e4a', h - 3) + box(x, y + d - .06, w, .06, h, '#b08b5e');
  grp(x, y, w, d, s);
}
// ชั้นวางชิดผนังข้าง y=0 (ยาวตามแนว x)
function shelfX(x, y, w, goods) {
  const d = .6, h = 58;
  let s = box(x, y, w, .06, h, '#8f9aa6') + box(x, y, .06, d, h, '#9aa5b1');
  [0, 19, 38].forEach((z, L) => { s += box(x, y, w, d, 3, '#7b8794', z); for (let k = 0; (k + 1) * .42 <= w - .05; k++) s += box(x + .08 + k * .42, y + .12, .34, d - .22, 12, goods[(k + L) % goods.length], z + 3); });
  s += box(x, y, w, d, 3, '#7b8794', h - 3) + box(x + w - .06, y, .06, d, h, '#9aa5b1');
  grp(x, y, w, d, s);
}
// ชั้นอลูเส้นยาว 1 ช่อง
function rackBay(x, y, w, d) {
  let s = box(x, y, .08, .08, 58, '#475569') + box(x + w - .08, y, .08, .08, 58, '#475569');
  [8, 24, 40].forEach(z => { s += box(x, y, w, d, 2, '#64748b', z); for (let i = 0; i < 4; i++) s += box(x + .1 + i * (w - .2) / 4, y, (w - .2) / 4 - .06, d, 6, i % 2 ? '#d1d5db' : '#eef0f3', z + 2); });
  s += box(x, y + d - .08, .08, .08, 58, '#475569') + box(x + w - .08, y + d - .08, .08, .08, 58, '#475569');
  grp(x, y, w, d, s);
}
const CART = [4.35, 5.2, 6.05, 6.9];
function buildProps() {
  // ── แถบหลัง ① คลังวัสดุ: ชั้นของ 2 ตู้ + โต๊ะทำงานยาว (3 คนยืนหน้าโต๊ะ) ──
  shelfY(.1, -.6, 1.9, ['#d6a565', '#3b82f6', '#cf9a57']); shelfY(.1, 1.5, 2, ['#3b82f6', '#d6a565', '#f59e0b']);
  for (let y = -.4; y < 3.4 - 1e-6; y += .5) {
    let s = box(1.15, y, .7, .5, 16, '#c8a27a');
    if (y === -.4) s += box(1.3, y + .1, .4, .3, 6, '#64748b', 16) + box(1.42, y + .05, .06, .4, 10, '#ef4444', 20);   // เลื่อยตัดอลู
    if (y === 1.1) s += box(1.3, y + .08, .45, .34, 8, '#3b82f6', 16);
    if (y === 2.6) s += box(1.25, y + .08, .5, .34, 10, '#d6a565', 16);
    grp(1.15, y, .7, .5, s);
  }
  // ② อะลูมิเนียมเส้นยาว: ชั้นเหล็ก 2 แถว
  [4, 4.95, 6.1, 7.05].forEach(y => rackBay(.2, y, 2, .95));
  // ③ สต็อกบานกระจก: แร็คกระจกแผ่น 2 ชุด + บานสำเร็จตั้งเรียง + โต๊ะตัดกระจก
  [8.5, 10.1].forEach(y => {
    let s = box(.2, y, .9, 1.4, 5, '#b45309');
    for (let i = 0; i < 4; i++) s += box(.35 + i * .14, y + .05, .05, 1.3, 46 - i * 3, '#bae6fd', 5, .55);
    s += box(.58, y, .12, .08, 50, '#92400e') + box(.58, y + 1.32, .12, .08, 50, '#92400e');
    grp(.2, y, .9, 1.4, s);
  });
  [1.35, 1.6, 1.85].forEach(x => grp(x, 8.55, .07, .9, box(x, 8.55, .07, .9, 60, '#94a3b8') + box(x + .01, 8.65, .05, .7, 50, '#a5f3fc', 5, .65)));
  [10.4, 11.4].forEach(y => grp(1.2, y, .9, 1, box(1.2, y, .9, 1, 14, '#e2e8f0') + box(1.25, y + .05, .8, .9, 1.5, '#a5f3fc', 14, .8)));
  // กั้นส่วนในแถบคลัง (เตี้ย เว้นทางเดินหน้าชั้น)
  wallY(3.8, 0, 2.5, 26, 0); wallY(8.2, 0, 2.5, 26, 0);

  // ── ฝั่งบนจอ ──
  // พักวัสดุ: รถเข็น 4 คัน (ของบนรถเข็นขึ้นลงตามจำนวน)
  CART.forEach(x => {
    let s = '';
    [[x + .04, .6], [x + .56, .6], [x + .04, 1.3], [x + .56, 1.3]].forEach(([wx, wy]) => s += box(wx, wy, .1, .1, 4, '#1f2937'));
    s += box(x + .05, .55, .06, .06, 32, '#2f5d52') + box(x + .59, .55, .06, .06, 32, '#2f5d52') + box(x + .05, .55, .6, .06, 3, '#2f5d52', 30);
    s += box(x, .55, .7, .9, 3, '#3f7d6e', 4);
    grp(x, .55, .7, .9, s);
  });
  // ผลิตประตู: โต๊ะช่าง + วงกบพิงผนัง + ตู้เครื่องมือ
  grp(8.3, 1.2, 2.2, 1, box(8.3, 1.2, 2.2, 1, 16, '#d6b48c') + box(8.6, 1.35, .5, .3, 5, '#ef4444', 16) + box(9.6, 1.4, .7, .5, 2, '#94a3b8', 16));
  [7.9, 9.2].forEach(x => grp(x, .1, 1, .08, box(x, .1, 1, .08, 56, '#94a3b8', 0, .95) + box(x + .1, .1, .8, .06, 46, '#a5f3fc', 5, .6)));
  prop(10.65, .3, .4, .7, 30, '#dc2626');
  // แพ็กกล่อง · รอส่ง: โต๊ะแพ็ก + กล่องแบน + มุมโฟม
  grp(11.6, 1.1, 2, .9, box(11.6, 1.1, 2, .9, 16, '#d6b48c') + box(11.9, 1.25, .6, .5, 10, '#d6a565', 16) + box(12.9, 1.3, .3, .3, 4, '#a16207', 16));
  prop(11.35, .2, .7, .6, 14, '#cf9a57'); prop(12.9, .2, .5, .5, 18, '#f8fafc');
  // สต็อกอะไหล่: ชั้นมือจับ / ล้อ / น็อต ชิดผนัง
  shelfX(15, .15, 1.5, ['#9ca3af', '#475569', '#cbd5e1']); shelfX(16.75, .15, 1.5, ['#475569', '#d4d4d8', '#9ca3af']);
  prop(15.1, 2.9, .8, .6, 20, '#64748b'); prop(15.15, 2.95, .7, .5, 8, '#d1d5db', 20);
  // ห้องผู้จัดการฝ่ายผลิต: โต๊ะหน้าคน + กระดานแบบ + ตู้เอกสาร + ต้นไม้
  desk(19.8, 2.55, 1.4, '#e7d3c0');
  prop(18.9, .06, 1.5, .05, 26, '#ffffff', 24); prop(19.05, .04, 1.2, .03, 2, '#93c5fd', 36); prop(19.05, .04, 1.2, .03, 2, '#93c5fd', 30);
  prop(21, .2, .7, .5, 40, '#94a3b8'); plant(18.6, .3); plant(18.6, 4.3);

  // ── ฝั่งล่างจอ ──
  // ผลิตมุ้ง: ม้วนมุ้งพิงผนัง + โต๊ะขึงมุ้ง (ช่างยืนหลังโต๊ะ) + พาเลท
  [4.2, 4.65, 5.1].forEach(x => prop(x, 6.92, .4, .4, 36, '#6b7280'));
  grp(4.6, 9.4, 2.2, 1, box(4.6, 9.4, 2.2, 1, 16, '#d6b48c') + box(4.8, 9.55, 1.8, .7, 1.5, '#4b5563', 16, .9));
  prop(4.4, 10.9, 1.2, .8, 6, '#c8b79f');
  // ผลิตหน้าต่าง: บานพิงผนัง + โต๊ะประกอบ (มีบานหน้าต่างบนโต๊ะ)
  [8.4, 9.6].forEach(x => grp(x, 6.92, 1.1, .07, box(x, 6.92, 1.1, .07, 34, '#94a3b8', 0, .9) + box(x + .08, 6.92, .94, .05, 26, '#a5f3fc', 4, .6)));
  grp(8, 9.4, 2, 1, box(8, 9.4, 2, 1, 16, '#d6b48c') + box(8.2, 9.55, 1.6, .7, 1.5, '#cbd5e1', 16) + box(8.3, 9.65, 1.4, .5, 1, '#a5f3fc', 17.5, .85));
  prop(8.2, 10.9, 1.2, .8, 6, '#c8b79f');
  // QC และแพ็ก: โต๊ะตรวจ + โคม + ม้วนบับเบิล
  grp(11.8, 9.4, 2, 1, box(11.8, 9.4, 2, 1, 16, '#cfe5c4') + box(12.1, 9.55, 1.3, .7, 1.5, '#cbd5e1', 16) + box(12.2, 9.65, 1.1, .5, 1, '#a5f3fc', 17.5, .85) + box(13.55, 9.5, .12, .12, 36, '#64748b', 16));
  prop(14.2, 10.9, .45, .45, 26, '#f1f5f9');
  // ห้อง CEO: CEO · การตลาด · ผู้จัดการฝ่ายสต๊อก (โต๊ะอยู่หน้าคน) + ตู้เอกสาร + ต้นไม้
  desk(15.4, 10.4, 1, '#a78b6d'); desk(16.4, 9.4, .75, '#e7d3c0'); desk(17.4, 8.4, .75, '#e7d3c0');
  prop(15, 6.92, 1.1, .35, 34, '#cbd5e1'); plant(14.95, 11.4);
  // ห้อง CFO: CFO · บัญชี · ฝ่ายขาย 2 คน
  desk(18.9, 10.3, .95, '#a78b6d'); desk(19.8, 9.4, .75, '#e7d3c0'); desk(20.7, 8.5, .75, '#e7d3c0', 'mon'); desk(21.55, 7.65, .7, '#e7d3c0', 'mon');
  prop(19.6, 6.92, 1, .35, 34, '#94a3b8'); plant(21.45, 11.4);

  // ── ผนัง ──
  const gaps = side => ZONES.filter(z => z.side === side).map(z => [z.door - .25, z.door + .25]);
  wallX(4, 0, 5.2, 12, 26); wallX(4, 6.8, 12, 12, 26);
  [7.6, 11.2, 14.8, 18.4].forEach(x => { wallX(x, 0, 5.2, 12, 26); wallX(x, 6.8, 12, 12, 26); });
  wallY(5.2, 4, FX, 12, 26, gaps('top')); wallY(6.8, 4, FX, 12, 26, gaps('bot'));
  wallX(FX, 0, 5.2, 10, 0); wallX(FX, 6.8, 12, 10, 0);
  wallY(12, 4, FX, 6, 0); wallY(12.8, 0, 4, 6, 0); wallX(4, 12, 12.8, 6, 0);
  // กระถางดอกไม้หน้าโรงงาน
  [[.4, 3.4], [8.6, 11.6]].forEach(([y0, y1]) => { for (let y = y0; y < y1 - 1e-6; y += .6) grp(22.1, y, .55, .6, box(22.1, y, .55, .6, 9, '#cbd5e1') + box(22.15, y + .05, .45, .5, 8, '#4ade80', 9) + box(22.3, y + .22, .12, .12, 3, '#ffffff', 17)); });
}

// ───────── ทีมงาน 21 คน (1 ตัว = 1 คน · ช่างประตู/หน้าต่าง/มุ้ง ตำแหน่งละ 2 ตัว ใช้ slot เดียวกัน) ─────────
const SPOT = {
  aluPick: [2.45, 5], glassCut: [2.45, 11.3], stageDrop: [5.2, 2.6], stagePick: [6.5, 2.7],
  netDoor: [8.55, 3.75], netWin: [10.3, 9.45], doorDrop: [10.5, 3.6], winDrop: [8, 8.35],
  qcDrop: [11.55, 10.4], packDrop: [13.95, 8.55], boxDrop: [11.95, 4], boxOut: [13.45, 4.3], ready: [23.1, 6],
  truck: [24.1, 7.35], photo: [11.65, 8.25], parts: [16.6, 2.4], storeCheck: [3.1, 1.6], pmVisit: [20.95, 2.1]
};
const A = [
  { id: 'pr1', s: 'prep1', r: 'alu', name: 'จัดเตรียมวัสดุ 1 · ตัดอลู', home: [2.3, 0], h: 60, c: '#a16207' },
  { id: 'pr2', s: 'prep2', r: 'glass', name: 'จัดเตรียมวัสดุ 2 · ตัดกระจก', home: [2.3, 1.5], h: 62, c: '#a16207' },
  { id: 'pr3', s: 'prep3', r: 'prep', name: 'จัดเตรียมวัสดุ 3 · เตรียมของ', home: [2.3, 3], h: 60, c: '#a16207' },
  { id: 'nt', s: 'net1', r: 'net', name: 'ช่างผลิตมุ้ง', home: [5.25, 8.85], h: 64, c: '#ca8a04' },
  { id: 'nt2', slot: 'nt', s: 'net2', r: 'net', name: 'ช่างผลิตมุ้ง', home: [6.2, 8.9], h: 64, c: '#ca8a04' },
  { id: 'dr', s: 'door1', r: 'door', name: 'ช่างผลิตประตู', home: [8.95, 3], h: 66, c: '#b45309' },
  { id: 'dr2', slot: 'dr', s: 'door2', r: 'door', name: 'ช่างผลิตประตู', home: [9.9, 3.05], h: 66, c: '#b45309' },
  { id: 'wn', s: 'win1', r: 'win', name: 'ช่างผลิตหน้าต่าง', home: [8.55, 8.85], h: 64, c: '#c2410c' },
  { id: 'wn2', slot: 'wn', s: 'win2', r: 'win', name: 'ช่างผลิตหน้าต่าง', home: [9.5, 8.9], h: 64, c: '#c2410c' },
  { id: 'qc', s: 'qc1', r: 'qc', name: 'QC (พนักงานประจำ)', home: [12.3, 8.85], h: 68, c: '#15803d' },
  { id: 'pk', s: 'pack1', r: 'pack', name: 'แพ็กเกจจิ้ง (พนักงานประจำ)', home: [13.4, 8.85], h: 68, c: '#7c3aed' },
  { id: 'i1', s: 'int1', r: 'box', name: 'เด็กฝึกงาน 1 · ใส่กล่อง', home: [12.1, 2.8], h: 66, c: '#7c3aed', slow: 1.4 },
  { id: 'i2', s: 'int2', r: 'box', name: 'เด็กฝึกงาน 2 · ใส่กล่อง', home: [13.15, 2.9], h: 66, c: '#7c3aed', slow: 1.4 },
  { id: 'pm', s: 'pm', r: 'pm', name: 'ผู้จัดการฝ่ายผลิต', home: [19.8, 2.55], h: 58, c: '#0f766e' },
  { id: 'stk', s: 'stock', r: 'stockmgr', name: 'ผู้จัดการฝ่ายสต๊อก', home: [17.4, 8.4], h: 60, c: '#a16207' },
  { id: 'ceo', s: 'ceo', r: 'ceo', name: 'CEO', home: [15.4, 10.4], h: 72, c: '#1e3a8a' },
  { id: 'mkt', s: 'mkt', r: 'mkt', name: 'การตลาด', home: [16.4, 9.4], h: 60, c: '#e11d48' },
  { id: 'cfo', s: 'cfo', r: 'cfo', name: 'CFO', home: [18.9, 10.3], h: 68, c: '#166534' },
  { id: 'acc', s: 'acct', r: 'acct', name: 'บัญชี', home: [19.8, 9.4], h: 56, c: '#9333ea' },
  { id: 'sa1', s: 'sales1', r: 'sales', name: 'ฝ่ายขายและแอดมิน 1', home: [20.7, 8.5], h: 58, c: '#db2777' },
  { id: 'sa2', s: 'sales2', r: 'sales', name: 'ฝ่ายขายและแอดมิน 2', home: [21.55, 7.65], h: 58, c: '#db2777' }
];
A.forEach((a, i) => Object.assign(a, { x: a.home[0], y: a.home[1], state: 'idle', text: 'ว่าง', queue: [], path: [], flip: 1, ph: i * 1.7, slow: a.slow || 1, k: 0 }));
const DEPT = { door: { n: 'ประตู' }, win: { n: 'หน้าต่าง' }, net: { n: 'มุ้ง', usual: 25 } };
// ตามเวลางาน (08-12 · 13-17) ตอนนี้ควรเสร็จกี่ชุดแล้ว
const wm = g => Math.max(0, Math.min(g, 720) - 480) + Math.max(0, Math.min(g, 1020) - 780);
const workedMin = () => wm(S.gm);
const expected = () => Math.floor(S.target * workedMin() / 480);
const fgDone = () => R.done.D + R.done.W;
const otDone = () => R.otd.D + R.otd.W;
// นาทีทำงานจริง: เวลาปกติ + ช่วงโอทีหลัง 17:00 (ใช้คิดเวลาเฉลี่ยต่อชุด)
const wmx = g => wm(g) + Math.max(0, g - 1020);

// ───────── ตัวเลขของวัน (จำลอง) ─────────
const S = {
  gm: 8 * 60, door: { done: 0, ot: 0, mins: [] }, win: { done: 0, ot: 0, mins: [] }, net: { done: 0, ot: 0, mins: [] },
  target: 30, staged: 0, netIn: { door: 0, win: 0 }, netSent: { door: 0, win: 0 }, netUsed: { door: 0, win: 0 },
  qcList: [], packQ: 0, wrapped: 0, boxQ: 0, boxed: 0, ready: 0, ship: 0, glass: 0, alu: 0, orders: 0,
  rej: { door: 0, win: 0, net: 0 }, fix: { door: 0, win: 0 }, warn: {}
};
// ───────── ข้อมูลจริงจาก ERP (rpc_factory_screen ทุก 30 วินาที) ─────────
// back = งานค้าง (ชุด): P* รอเริ่มผลิต · R* กำลังผลิต · D* รอ QC · *D ประตู · *W หน้าต่าง · *O อื่น ๆ
const NO_TRUCK_DAYS = [0];   // วันอาทิตย์ไม่มีรถขนส่ง (ถ้าไม่ใช่ แก้ตรงนี้)
const R = {
  ok: false, today: '', dow: 1, noTruck: false, canOt: false, back: {}, staff: [], staffSig: '', otBy: {}, otNow: 0,
  done: { D: 0, W: 0, O: 0 }, otd: { D: 0, W: 0, O: 0 }, mins: { D: [], W: [] }, net: 0,
  qcPass: 0, rej: 0, rejK: { door: 0, win: 0 }, ready: 0, shipped: 0, feed: [], at: 0, atMin: 0, err: ''
};
// เหตุการณ์จริงที่เพิ่งเกิด (เทียบกับรอบก่อน) → ให้ตัวละครเล่นตาม
const EV = { done: { door: [], win: [] }, start: { door: [], win: [] }, fix: { door: [], win: [] }, qc: [] };
const waitQc = () => (R.back.DD || 0) + (R.back.DW || 0) + (R.back.DO || 0);
const wipAll = () => (R.back.RD || 0) + (R.back.RW || 0) + (R.back.RO || 0);
const waitAll = () => (R.back.PD || 0) + (R.back.PW || 0) + (R.back.PO || 0);
const prepWork = () => waitAll() + wipAll() > 0;
// กองหน้าโรงงานบนจอ = ยอดจริง − ของที่ยังอยู่ระหว่างทาง (ห่อ / ใส่กล่อง / เข็นอยู่) − ที่กำลังเข็นขึ้นรถ
const readyNow = () => (S.ready = Math.max(0, R.ready - S.pipe - S.out));
let SKEW = 0;   // นาฬิกาเครื่องทีวีอาจเพี้ยน → เทียบกับเวลาเซิร์ฟเวอร์ทุกครั้งที่ดึงข้อมูล
const clockMin = () => { const d = new Date(Date.now() + SKEW + 7 * 3600e3); return d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60; };
const hmw = m => hm(((m % 1440) + 1440) % 1440);
Object.assign(S, { pipe: 0, out: 0, closed: false, first: true });
const feed = [];
const rnd = (a, b) => a + Math.random() * (b - a);
const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.floor(m % 60)).padStart(2, '0');
function log(text, bad) { feed.unshift([S.gm, text, bad]); feed.length = Math.min(feed.length, 12); }
const bubbles = {};
function say(a, text, sec = 2.6, bad) { bubbles[a.id] = { text, until: now + sec, bad }; }

// ───────── รถขนส่ง: มารับของ 14:30 รอ 30 นาทีแล้วออก ─────────
const TRUCK = { at: 14 * 60 + 30, state: 'away', off: 12, load: 0 };
function truckItems(o) {
  NOMAP = true;
  const out = [], X = x => x + o + 1.4;
  out.push([32.2 + o, box(X(23.2), 4.9, 2.4, 2.2, 48, '#f8fafc')]);
  out.push([34 + o, box(X(25.6), 5.15, 1.2, 1.7, 34, '#ea580c')]);
  out.push([34.05 + o, poly([P(X(26.8), 5.4, 17), P(X(26.8), 6.6, 17), P(X(26.8), 6.6, 29), P(X(26.8), 5.4, 29)], '#bfdbfe', 'stroke="#93c5fd"')]);
  [[23.8, 7.1], [25.1, 7.1], [26.2, 6.85]].forEach(([x, y]) => { const [wx, wy] = P(X(x), y, 3); out.push([35 + o, '<ellipse cx="' + wx.toFixed(1) + '" cy="' + wy.toFixed(1) + '" rx="7" ry="7" fill="#334155"/>']); });
  const [tx, ty] = P(X(24.4), 7.1, 24);
  out.push([35 + o, '<text transform="matrix(0.894,0.447,0,1,' + tx.toFixed(1) + ',' + ty.toFixed(1) + ')" text-anchor="middle" font-size="13" font-weight="600" fill="#ea580c" font-family="' + FONT + '">รถขนส่ง</text>']);
  NOMAP = false;
  return out;
}
function truckStep(dt) {
  const T = TRUCK;
  // ถอยเข้าใช้เวลา ~12 นาทีในจอ → เริ่มขยับก่อน ให้จอดพอดี 14:30
  if (T.state === 'away' && S.gm >= T.at + 30) T.state = 'gone';
  else if (T.state === 'away' && S.gm >= T.at - 1 && !R.noTruck && !S.closed) {
    T.state = 'in'; T.off = 12; log('รถขนส่งกำลังเข้ามารับของ');
    A.forEach(a => { if ((a.r === 'pack' || a.r === 'box') && a.state === 'work' && a.text.startsWith('รอ')) { a.queue = []; a.until = now; } });
  }
  else if (T.state === 'in') { T.off = Math.max(0, T.off - dt * 3); if (!T.off) { T.state = 'parked'; T.load = 0; log('รถขนส่งมาถึงแล้ว รอ 30 นาที'); } }
  else if (T.state === 'parked') { if (S.gm >= T.at + 30) { T.state = 'out'; log('รถขนส่งออกแล้ว' + (T.load ? ' · ขึ้นรถ ' + T.load + ' ชุด' : '')); } }
  else if (T.state === 'out') { T.off = Math.min(12, T.off + dt * 3); if (T.off >= 12) T.state = 'gone'; }
}
function truckText(short) {
  const T = TRUCK, left = T.at - S.gm;
  if (R.noTruck) return short ? 'วันนี้ไม่มี' : 'วันนี้ไม่มีรถขนส่ง';
  if (T.state === 'away') return short ? (left >= 60 ? 'อีก ' + Math.floor(left / 60) + ':' + String(Math.floor(left % 60)).padStart(2, '0') + ' <small>ชม.</small>' : 'อีก ' + Math.max(1, Math.ceil(left)) + ' <small>นาที</small>') : 'รถขนส่งมา 14:30';
  if (T.state === 'in') return short ? 'กำลังเข้า' : 'รถขนส่งกำลังเข้ามา';
  if (T.state === 'parked') { const n = Math.max(0, Math.ceil(T.at + 30 - S.gm)); return short ? 'ออกใน ' + n + ' <small>นาที</small>' : 'รถขนส่งรอรับของ (ออก 15:00)'; }
  return short ? 'ออกแล้ว' : 'รถออกแล้ว · ที่เหลือรอรอบพรุ่งนี้';
}

// ───────── โอที (ข้อมูลจริง): เลือกคนอยู่ + ลงเวลาเข้า/ออก เก็บในฐานข้อมูล ot_attendance ─────────
// 07:30 เปิดโรงงาน · 17:00 เลิกงานปกติ คนที่ไม่อยู่โอทีเดินกลับบ้าน · 22:00 ปิดจอ (ยกเว้นคนที่ยังไม่ลงเวลาออก)
const END = 17 * 60, OPEN = 7 * 60 + 30, CLOSE = 22 * 60, OT = { started: false };
// 02/12 เจ้าของ: เอาโอทีออกจากจอก่อน → ไปรวมกับระบบลงเวลา HR (เครื่องสแกน) · false = 17:00 ทุกคนกลับบ้าน ไม่มีการ์ดโอที
const OT_ON = false;
const PROD = ['alu', 'glass', 'prep', 'net', 'door', 'win', 'qc', 'pack', 'box'];
A.forEach(a => { a.base = a.name; a.staff = []; a.ot = { sel: false, in: null, out: null, open: false, pending: false }; });
const AID = Object.fromEntries(A.map(a => [a.id, a]));
// ตำแหน่งในฐานข้อมูล (factory_staff.slot) · ช่างคู่ 2 ตัวใช้ตำแหน่งเดียวกัน เช่น dr + dr2 = 'dr'
const slotOf = a => a.slot || a.id;
const actorOf = p => A.find(a => a.staff.includes(p)) || AID[p.slot];
const heads = list => list.reduce((n, a) => n + Math.max(1, a.staff.length), 0);
const dur = m => Math.floor(m / 60) + ':' + String(Math.floor(m % 60)).padStart(2, '0') + ' ชม.';
// ใกล้ถึงเวลากลับ → เคลียร์ของในมือให้หมดก่อน
const soonOut = a => S.gm >= END && (a.leaving || !a.ot.open);
// งานออฟฟิศพักได้ทันที · งานผลิตทำชิ้นในมือให้เสร็จก่อน
const wrapUp = a => { if (a.state === 'work' && !PROD.includes(a.r)) a.until = Math.min(a.until, now + .4); };
// พนักงาน 1 คน: ยังไม่มีแถววันนี้ → ใช้ "อยู่โอทีประจำ" ที่ตั้งไว้
function personOt(p) {
  const r = R.otBy[p.id];
  return { stay: r ? r.stay : p.ot_default, in: r && r.in != null ? r.in : null, out: r && r.out != null ? r.out : null };
}
// ตัวละคร 1 ตัว (ปกติ 1 คน · ถ้ามีคนในตำแหน่งเกินจำนวนตัว คนที่เกินรวมอยู่ตัวสุดท้าย)
function actorOt(a) {
  const ps = a.staff.map(personOt);
  const ins = ps.filter(p => p.in != null).map(p => p.in), outs = ps.filter(p => p.out != null).map(p => p.out);
  const open = ps.some(p => p.in != null && p.out == null);
  return { sel: ps.some(p => p.stay || p.in != null), in: ins.length ? Math.min(...ins) : null,
    out: !open && outs.length ? Math.max(...outs) : null, open, pending: ps.some(p => p.stay && p.in == null) };
}
function goneNow(a) { Object.assign(a, { gone: true, leaving: false, state: 'gone', queue: [], path: [], text: 'กลับบ้านแล้ว 🏠' }); a.node.style.display = 'none'; }
function comeBack(a) { Object.assign(a, { gone: false, leaving: false, x: 24.6, y: 6, state: 'idle', queue: [], path: [], text: 'กลับมาทำโอที' }); a.node.style.display = ''; }
// ───────── พักเที่ยง 12:00-13:00 (02/12 เจ้าของขอ): ทุกคนเดินออกประตูหน้าโรงงาน · 13:00 เดินกลับเข้ามา ─────────
// ออกไม่พร้อมกัน (สุ่มรอ 0-12 วิ) · งานผลิตทำชิ้นในมือให้เสร็จก่อน · เปิดจอตอนพักเที่ยง = ไม่มีใครอยู่ ไม่ต้องเดินออกให้ดู
const LUNCH = 12 * 60, LUNCH_END = 13 * 60;
function lunchGone(a) { goneNow(a); a.text = 'ไปพักเที่ยง 🍚'; }
function lunchStep(t) {
  const lunch = t >= LUNCH && t < LUNCH_END;
  A.forEach(a => {
    if (lunch) {
      if (a.lunch || a.gone) return;
      if (S.first) { a.lunch = true; lunchGone(a); return; }
      if (a.lunchWait == null) a.lunchWait = now + Math.random() * 12;
      if (now < a.lunchWait) return;
      a.lunch = true; a.lunchWait = null; a.leaving = true; wrapUp(a);
    } else if (a.lunch) {
      if (a.backWait == null) a.backWait = now + Math.random() * 12;
      if (now < a.backWait) return;
      a.lunch = false; a.backWait = null;
      if (a.gone) comeBack(a);
      a.leaving = false; a.queue = [];
      plan(a, [home(a, 'กลับจากพักเที่ยง')]);
    } else a.lunchWait = null;
  });
}
function otStep() {
  const t = S.gm, closed = (t < OPEN && !(t >= 300 && attBusy())) || t >= CLOSE;
  if (!closed && S.closed) newDay();
  S.closed = closed;
  if (!R.ok) { if (closed) A.forEach(a => { if (!a.gone) goneNow(a); }); return; }
  if (R.att) return attStep(t, closed);
  if (!closed && t < END) { lunchStep(t); OT.started = false; S.first = false; return; }
  if (!OT.started && !closed) {
    OT.started = true;
    if (!S.first) { const stay = A.filter(a => a.ot.sel); log(!OT_ON ? 'เลิกงาน 17:00 · ทุกคนกลับบ้าน' : 'เลิกงานปกติ 17:00 · ' + (stay.length ? 'อยู่โอที ' + heads(stay) + ' คน' : 'วันนี้ไม่มีโอที') + ' · คนอื่นกลับบ้าน'); }
  }
  const anyOpen = A.some(b => b.id !== 'pm' && b.ot.open);
  A.forEach(a => {
    // อยู่ต่อ: ยังไม่ลงเวลาออก · หรือติ๊กไว้แต่ยังไม่กดเข้า (รอถึง 18:00) · ผจก.ฝ่ายผลิตอยู่จนคนสุดท้ายออก
    const stay = a.ot.open || (!closed && a.ot.pending && t < END + 60) || (a.id === 'pm' && anyOpen);
    if (a.gone) { if (stay && !S.first) comeBack(a); return; }
    if (stay) { a.leaving = false; return; }
    if (S.first || closed) goneNow(a);          // เปิดจอตอนค่ำ / ปิดโรงงาน → ไม่ต้องเดินออกให้ดู
    else if (!a.leaving) { a.leaving = true; wrapUp(a); }
  });
  S.first = false;
}
function leave(a) {
  const t = R.att ? (WHY[a.why] || WHY.home)[0] : a.lunch ? 'ไปพักเที่ยง 🍚' : 'กลับบ้าน 👋';
  plan(a, [{ go: SPOT.ready, text: t }, { go: [25, 6], text: t },
    // ระหว่างเดินออก ถ้ามีคนติ๊กให้อยู่โอทีต่อ → ไม่หายไป เดินกลับมาทำงาน
    { fn: () => { if (a.leaving) { if (a.lunch) lunchGone(a); else goneNow(a); } } }]);
}

// ───────── คนมา/ไม่มา ตามระบบลงเวลา (29/12 เจ้าของสั่ง) ─────────
// ฐานข้อมูลส่งมาแค่คำสถานะของแต่ละคน (rpc_factory_screen → att) ไม่มีเวลา เหตุผลลา หรือรูปหน้า
// in มาแล้ว · out ออกข้างนอก · lunch ยังไม่กลับจากพัก · home กลับแล้ว · noout เลิกงานแล้วไม่ได้ลงเวลาออก · leave ลา · wait รอ HR ตรวจ
// none ยังไม่ลงเวลา · new ยังไม่ผูกไลน์ (ยังไม่รู้ว่ามาไหม → เดินในภาพเหมือนเดิม) · free ไม่ต้องลงเวลา (อยู่ในภาพตลอดเวลางาน) · off วันหยุด · hide ไม่ขึ้นจอ
const ATT_TXT = { in: 'มาแล้ว', out: 'ออกข้างนอก', lunch: 'พักเที่ยง', home: 'กลับแล้ว', noout: 'ยังไม่ลงออก', leave: 'ลา', wait: 'รอตรวจ', none: 'ยังไม่ลงเวลา', new: 'ยังไม่ผูกไลน์', free: 'ไม่ต้องลงเวลา', off: 'วันหยุด' };
// [ตอนกำลังเดินออก, หลังออกไปแล้ว] · ที่ไม่มีในนี้ = ไม่ต้องเดินออกให้ดู
const WHY = { lunch: ['ไปพักเที่ยง 🍚', 'ไปพักเที่ยง 🍚'], out: ['ออกไปข้างนอก 🛵', 'ออกข้างนอก 🛵'], home: ['กลับบ้าน 👋', 'กลับบ้านแล้ว 🏠'], noout: ['กลับบ้าน 👋', 'ยังไม่ลงเวลาออก'] };
const attP = p => (R.att && R.att[p.id]) || 'hide';
const attIn = (st, t) => st === 'in' || ((st === 'new' || st === 'free') && t >= OPEN && t < END);
const attBusy = () => !!R.att && R.staff.some(p => attP(p) === 'in');   // มีคนลงเวลาเข้าแล้ว = เปิดจอก่อน 07:30 ได้
function attStep(t, closed) {
  const lunch = t >= LUNCH && t < LUNCH_END;
  A.forEach(a => {
    const st = a.staff.map(attP), here = !closed && st.some(x => attIn(x, t));
    // ตำแหน่งที่มีหลายคนใช้ตัวเดียวกัน → ป้ายชื่อขึ้นเฉพาะคนที่อยู่
    const tag = a.staff.filter((p, i) => attIn(st[i], t) && !SEED_NAMES.has(p.name)).map(p => p.name).join(' · ');
    if (here && tag !== a.tag) { a.tag = tag; setName(a); }
    if (here && !lunch) {
      if (!a.gone) { if (a.leaving) a.leaving = false; a.wait = null; return; }
      const from = a.why;
      // กลับจากพักไม่พร้อมกัน · หลายคนลงเวลาพร้อมกัน = ทยอยเดินเข้าทีละคน ป้ายจะได้ไม่ทับกัน
      if (a.wait == null) a.wait = now + (from === 'lunch' ? Math.random() * 12 : Math.min(15, 1.6 * A.filter(o => o !== a && (o.coming || (o.gone && o.wait != null))).length));
      if (now < a.wait) return;
      a.wait = null; a.why = ''; comeBack(a); a.coming = true;
      if (from !== 'lunch') say(a, from === 'out' ? 'กลับมาแล้ว' : 'มาแล้ว 👋', 4);
      plan(a, [home(a, from === 'lunch' ? 'กลับจากพักเที่ยง' : from === 'out' ? 'กลับเข้าโรงงาน' : 'เดินเข้างาน'), { fn: () => { a.coming = false; } }]);
      return;
    }
    const why = here ? 'lunch' : closed ? 'home' : ['out', 'lunch', 'noout', 'home'].find(k => st.includes(k)) || (t >= END && st.some(x => x === 'new' || x === 'free') ? 'home' : st[0] || 'hide');
    const txt = WHY[why] ? WHY[why][1] : ATT_TXT[why] || '';
    if (a.gone) { a.why = why; a.text = txt; return; }
    if (S.first || closed || !WHY[why]) { goneNow(a); a.why = why; a.text = txt; a.coming = false; return; }
    if (a.leaving) { a.why = why; return; }
    if (why === 'lunch') { if (a.wait == null) a.wait = now + Math.random() * 12; if (now < a.wait) return; }
    a.wait = null; a.why = why; a.coming = false; a.leaving = true;
    // คนห่อ/ใส่กล่อง/QC ทำชิ้นในมือให้เสร็จก่อน (ยอดบนจอจะได้ไม่ค้าง) · คนอื่นลุกไปได้เลย
    if (!['pack', 'box', 'qc'].includes(a.r)) { a.queue = []; if (a.state === 'work') a.until = Math.min(a.until, now + .3); }
  });
  OT.started = t >= END; S.first = false;
}
// แถบคน: 1 ช่อง = 1 คน เรียงที่เดิมทุกวัน · มา = รูปสี · ยังไม่ลงเวลา/ลา = รูปเทา
let ATTSIG = '';
function attPanel() {
  const box = $('attCard'), late = S.gm >= END;
  box.hidden = !R.att; if (!R.att) { ATTSIG = ''; return; }
  const list = R.staff.map(p => ({ p, st: attP(p), a: actorOf(p) })).filter(o => ATT_TXT[o.st] && o.a);
  const sig = JSON.stringify([list.map(o => [o.p.id, o.p.name, o.st]), R.attOff, late, sel, !!SPR]);
  if (sig === ATTSIG) return; ATTSIG = sig;
  const n = (...k) => list.filter(o => k.includes(o.st)).length;
  const came = n('in', 'out', 'lunch', 'home', 'noout'), all = came + n('none', 'leave', 'wait');
  const chip = (k, t) => { const v = n(k); return v ? '<span class="ac ' + k + '">' + (t || ATT_TXT[k]) + ' <b>' + v + '</b></span>' : ''; };
  $('attHead').innerHTML = (R.attOff ? '<span class="abig">🌴 วันนี้วันหยุด' + (came ? ' · มาทำงาน <b>' + came + '</b> <small>คน</small>' : '') + '</span>'
    : all ? '<span class="abig">มาแล้ว <b>' + came + '</b> <small>จาก ' + all + ' คน</small></span>' : '<span class="abig">👥 ใครมาบ้าง</span>')
    + ['none', 'leave', 'wait', 'out', 'lunch', 'noout', 'home', 'new', 'free'].map(k => chip(k, k === 'wait' ? 'รอ HR ตรวจ' : '')).join('');
  $('attRow').style.setProperty('--n', Math.max(list.length, 12)); $('attRow').style.setProperty('--half', Math.max(Math.ceil(list.length / 2), 6));
  $('attRow').innerHTML = list.map(o => {
    const sp = SPR && SPR[o.a.s], txt = o.st === 'in' && late ? 'ยังอยู่' : ATT_TXT[o.st];   // หลังเลิกงาน = เห็นว่าใครทำต่อ
    return '<button type="button" class="at ' + o.st + (late && (o.st === 'free' || o.st === 'new') ? ' late' : '') + (sel === o.a.id ? ' on' : '') + '" data-id="' + o.a.id + '" aria-label="' + esc(o.p.name + ' ' + txt) + '">'
      + '<span class="ap">' + (sp ? '<img src="' + sp.url + '" alt="">' : '<i style="background:' + o.a.c + '"></i>') + '</span>'
      + '<span class="an">' + esc(o.p.name) + '</span><span class="as">' + txt + '</span></button>';
  }).join('');
}

// ───────── ระบบงานของตัวละคร ─────────
let now = 0, sel = null, SPR = null;
// โซนของจุด (null = ทางเดิน · หน้าโรงงาน · ลานรถ)
function zoneAt(p) { return ZONES.find(z => p[0] >= z.x && p[0] < z.x + z.w && p[1] >= z.y && p[1] < z.y + z.h) || null; }
// ทางออกจากจุดหนึ่งสู่ทางเดิน: m=1 ทางเดินกลาง (y = AISLE) · m=0 ทางเดินหน้าชั้นคลัง (x = XC)
function exitOf(p, z) {
  if (z && z.lane != null) return { w: [[p[0], z.lane], [z.door, z.lane]], o: [z.door, AISLE], m: 1 };
  if (p[0] < 4) return { w: [], o: [XC, p[1]], m: 0 };
  return { w: [], o: [p[0], AISLE], m: 1 };
}
function route(p, q) {
  if (Math.hypot(p[0] - q[0], p[1] - q[1]) < .1) return [];
  const zp = zoneAt(p), zq = zoneAt(q); let w;
  if (zp && zp === zq) w = zp.lane != null ? [[p[0], zp.lane], [q[0], zp.lane], q] : [q];
  else {
    const a = exitOf(p, zp), b = exitOf(q, zq);
    w = [...a.w, a.o];
    if (a.m !== b.m) w.push([XC, AISLE]);   // เลี้ยวที่หัวตัว T
    w.push(b.o, ...b.w.slice().reverse(), q);
  }
  const out = []; let last = p;
  w.forEach(pt => { if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) > .05) { out.push(pt); last = pt; } });
  return out;
}
function plan(a, steps) { a.queue = steps; next(a); }
function next(a) {
  const s = a.queue.shift();
  if (!s) { a.state = 'idle'; think(a); return; }
  if (s.fn) { s.fn(); next(a); return; }
  a.text = s.text || a.text;
  if (s.go) { a.path = route([a.x, a.y], s.go); a.state = 'walk'; if (!a.path.length) next(a); }
  else if (s.work) { a.state = 'work'; a.until = now + s.work * a.slow; }
}
const home = (a, text) => ({ go: a.home, text: text || 'กลับที่ทำงาน' });
const fetchStage = a => [{ go: SPOT.stagePick, text: 'รับวัสดุที่พักวัสดุ' }, { fn: () => { S.staged = Math.max(0, S.staged - 1); } }, home(a, 'ยกวัสดุกลับโต๊ะ')];
// ช่างประตู / หน้าต่าง: เล่นตามเหตุการณ์จริง (กดเริ่มผลิต / ผลิตสำเร็จ / QC ตีกลับ) · ระหว่างนั้นทำงานตามจำนวนที่ค้างจริง
function assemble(a) {
  const k = a.r, nm = DEPT[k].n, K = k === 'door' ? 'D' : 'W';
  const ev = EV.done[k].shift();
  if (ev) {
    if (S.netIn[k] && ev.net) S.netIn[k]--;
    return plan(a, [home(a, 'กลับโต๊ะ'), { work: 1.2, text: 'เก็บงาน ' + ev.pn },
      { fn: () => say(a, (ev.ot ? '🌙 โอทีเสร็จ ' : 'เสร็จ ') + ev.qty + ' ชุด · ' + ev.pn + (ev.net ? ' (ใส่มุ้งแล้ว)' : '')) },
      { go: SPOT.qcDrop, text: 'ยก' + nm + ' ' + ev.pn + ' ไปส่ง QC' }, { fn: () => say(a, 'ส่ง QC แล้ว') }, home(a, 'กลับโต๊ะ')]);
  }
  const fx = EV.fix[k].shift();
  if (fx) return plan(a, [home(a, 'กลับโต๊ะ'), { work: rnd(5, 8), text: 'แก้งานที่ QC ตีกลับ ' + fx.pn }]);
  const st = EV.start[k].shift();
  if (st) return plan(a, [...fetchStage(a), { fn: () => say(a, 'เริ่มผลิต ' + st.pn) }, { work: rnd(4, 6), text: 'ผลิต' + nm + ' ' + st.pn }]);
  const wip = R.back['R' + K] || 0, wait = R.back['P' + K] || 0, ot = S.gm >= END ? 'โอที · ' : '';
  if (wip) return plan(a, [...(Math.random() < .25 ? fetchStage(a) : [home(a, 'กลับโต๊ะ')]),
    { fn: () => { if (S.netIn[k] && Math.random() < .4) S.netIn[k]--; } },
    { work: rnd(8, 14), text: ot + 'กำลังผลิต' + nm + ' (ค้าง ' + wip + ' ชุด)' }]);
  if (wait) return plan(a, [home(a, 'กลับโต๊ะ'), { work: rnd(6, 10), text: 'รอเริ่มงาน · ' + nm + 'รอผลิต ' + wait + ' ชุด' }]);
  return plan(a, [home(a, 'กลับโต๊ะ'), { work: rnd(6, 10), text: 'ว่าง · ไม่มีงาน' + nm + 'ค้าง' }]);
}
// ช่างมุ้ง: มีงานค้าง → ทำมุ้งส่งให้ช่างประตู/หน้าต่างประกอบ (มุ้งติดไปกับบาน ไม่นับแยก)
function makeNet(a) {
  if (!wipAll() && !waitAll()) return plan(a, [home(a, 'กลับโต๊ะ'), { work: rnd(6, 10), text: pick1(['เตรียมผ้ามุ้ง', 'ตัดยางอัดมุ้ง', 'ว่าง · รองานมุ้ง']) }]);
  const to = Math.random() < .5 ? 'door' : 'win';
  plan(a, [...fetchStage(a), { work: rnd(8, 12), text: (S.gm >= END ? 'โอที · ' : '') + 'ผลิตมุ้ง' },
    { go: to === 'door' ? SPOT.netDoor : SPOT.netWin, text: 'ส่งมุ้งให้ช่าง' + DEPT[to].n + 'ประกอบ' },
    { fn: () => { S.netIn[to] = Math.min(3, S.netIn[to] + 1); say(a, 'ส่งมุ้งให้ช่าง' + DEPT[to].n + 'แล้ว'); } }, home(a, 'กลับโต๊ะ')]);
}
function loadTruck(a) {
  const n = Math.min(6, S.ready); S.out += n; readyNow();   // กองอยู่หน้าโรงงานติดรถ เข็นทีละคันได้ 6 ชุด
  const drop = { fn: () => {
    if (TRUCK.state === 'in') { a.queue.unshift({ work: .8, text: 'รอรถจอด' }, drop); return; }
    if (TRUCK.state === 'parked') { S.ship += n; TRUCK.load += n; say(a, 'ขึ้นรถ ' + n + ' กล่อง · รวม ' + TRUCK.load); }
    else { say(a, 'รถออกไปแล้ว'); a.queue = [{ go: SPOT.ready, text: 'เอากล่องกลับไปรอรอบพรุ่งนี้' }, { fn: () => { S.out = Math.max(0, S.out - n); } }]; }
  } };
  return plan(a, [{ go: SPOT.ready, text: 'หยิบกล่องจากจุดพักของ' }, { go: SPOT.truck, text: 'เข็นกล่องขึ้นรถขนส่ง (' + n + ' กล่อง)' }, drop]);
}
const truckHere = () => TRUCK.state === 'parked' || TRUCK.state === 'in';
// ฝ่ายออฟฟิศ: สุ่มงานโต๊ะตามน้ำหนัก (ไม่ซ้ำงานเดิมติดกัน) → ขึ้นกล่องคำพูดบอกงาน · สถานะสมมติ ไม่ได้ดึงจากระบบ
// คนข้าง ๆ กำลังพูดอยู่ → รอพูดครึ่งหลังของงานแทน กล่องคำพูดไม่ซ้อนกัน
const bw = t => t.length * 7.6 + 20;   // กว้างเท่ากล่องคำพูดใน bubbleSVG
const talkNear = (a, text) => { const [ax, ay] = P(a.x, a.y); return A.some(o => { const q = bubbles[o.id]; if (o === a || !q || q.until < now) return false; const [ox, oy] = P(o.x, o.y); return Math.abs((ay - a.h) - (oy - o.h)) < 30 && Math.abs(ax - ox) < (bw(text) + bw(q.text)) / 2 + 6; }); };
function officeTask(a, back, list, chance = 1) {   // chance = โอกาสขึ้นกล่องคำพูด (หัวหน้าพูดน้อยลง ให้แอดมิน/บัญชีเด่นกว่า)
  const pool = list.length > 1 ? list.filter(x => x[1] !== a.lastTask) : list;
  let r = Math.random() * pool.reduce((s, x) => s + x[2], 0), t = pool[0];
  for (const x of pool) { r -= x[2]; if (r < 0) { t = x; break; } }
  a.lastTask = t[1];
  let shown = Math.random() >= chance;
  const talk = { fn: () => { const s = t[0] + ' ' + t[1]; if (!shown && !talkNear(a, s)) { shown = true; say(a, s, 5); } } };
  const w = rnd(9, 15);
  return plan(a, [...(back ? [home(a, back)] : []), talk, { work: w / 2, text: t[1] }, talk, { work: w / 2, text: t[1] }]);
}
const storeBusy = a => plan(a, [home(a), { work: rnd(4, 6), text: pick1(['รับของเข้าคลัง', 'จัดของเข้าชั้น', 'นับสต็อกรายวัน']) }]);
function think(a) {
  if (a.gone) { a.state = 'gone'; return; }
  if (a.leaving) return leave(a);
  if (S.gm >= 12 * 60 && S.gm < 13 * 60) { a.state = 'work'; a.until = now + 1; a.text = 'พักเที่ยง'; a.queue = []; return; }
  switch (a.r) {
    case 'door': case 'win': return assemble(a);
    case 'net': return makeNet(a);
    case 'alu':
      if (S.staged >= 6 || !prepWork()) return storeBusy(a);
      return plan(a, [
        { go: SPOT.aluPick, text: 'หยิบอลูเส้นยาวจากชั้น' }, { work: 1.5, text: 'เลือกเส้นอลูตามใบตัด' },
        home(a, 'ยกเส้นอลูไปที่เลื่อย'), { work: rnd(6, 9), text: 'ตัดอลูตามสูตร' }, { fn: () => { S.alu++; } },
        { go: SPOT.stageDrop, text: 'ส่งอลูที่ตัดแล้วไปพักวัสดุ' }, { fn: () => { S.staged++; } }, home(a, 'กลับโต๊ะเลื่อย')]);
    case 'glass':
      if (S.staged >= 6 || !prepWork()) return storeBusy(a);
      return plan(a, [
        { go: SPOT.glassCut, text: 'ไปโต๊ะตัดกระจก' }, { work: rnd(6, 9), text: 'ตัดกระจกตามใบตัด' }, { fn: () => { S.glass++; } },
        { go: SPOT.stageDrop, text: 'ส่งกระจกไปพักวัสดุ' }, { fn: () => { S.staged++; } }, home(a, 'กลับคลังวัสดุ')]);
    case 'prep':
      if (S.staged >= 6 || !prepWork()) return storeBusy(a);
      if (Math.random() < .5) return plan(a, [
        { go: SPOT.parts, text: 'เบิกอะไหล่จากสต็อกอะไหล่' }, { work: 2, text: 'หยิบมือจับ / ล้อ / น็อต' },
        { go: SPOT.stageDrop, text: 'จัดชุดอะไหล่ลงรถเข็นพักวัสดุ' }, { fn: () => { S.staged++; } }, home(a, 'กลับคลังวัสดุ')]);
      return plan(a, [{ work: rnd(5, 8), text: 'จัดเตรียมวัสดุตามใบงาน' }, { go: SPOT.stageDrop, text: 'ยกชุดวัสดุไปพักวัสดุ' }, { fn: () => { S.staged++; } }, home(a, 'กลับคลังวัสดุ')]);
    case 'stockmgr':
      // ผู้จัดการฝ่ายสต๊อก: นั่งห้อง CEO คุมยอดสต๊อก + เดินตรวจคลังวัสดุ / สต็อกอะไหล่เป็นระยะ
      if (Math.random() < .35) return plan(a, [
        { go: SPOT.storeCheck, text: 'เดินตรวจงานฝ่ายคลังวัสดุ' }, { work: 2.5, text: 'ตรวจงานจัดเตรียมวัสดุ' },
        { fn: () => say(a, 'งานรอผลิต ' + waitAll() + ' · กำลังผลิต ' + wipAll() + ' ชุด') },
        { go: SPOT.parts, text: 'ตรวจนับสต็อกอะไหล่' }, { work: 3, text: 'นับสต๊อกรายวัน' }, home(a, 'กลับห้อง CEO')]);
      return officeTask(a, 'กลับห้อง CEO', [['📦', 'ตรวจยอดสต๊อกในระบบ', 2], ['✅', 'อนุมัติจ่ายวัสดุ', 1], ['🚚', 'สั่งวัสดุเข้า', 1], ['📐', 'ดูใบงานตัดกระจก/อลู', 1]]);
    case 'qc': {
      const ev = EV.qc.shift();
      if (ev) {
        const nm = ev.k ? DEPT[ev.k].n : 'งาน';
        if (ev.bad) return plan(a, [home(a, 'กลับโต๊ะ QC'), { work: 2, text: 'ตรวจ' + nm + ' ' + ev.pn }, { fn: () => {
          say(a, 'ไม่ผ่าน: ' + (ev.why || 'ส่งกลับไปแก้'), 3.5, true);
          if (ev.k) { S.warn[ev.k] = now + 20; a.queue = [{ go: SPOT[ev.k + 'Drop'], text: 'ส่ง' + nm + ' ' + ev.pn + ' กลับไปแก้' }, { fn: () => { if (EV.fix[ev.k].length < 4) EV.fix[ev.k].push(ev); } }, home(a, 'กลับโต๊ะ QC')]; }
        } }]);
        return plan(a, [home(a, 'กลับโต๊ะ QC'), { work: 2, text: 'ตรวจ' + nm + ' ' + ev.pn }, { fn: () => {
          say(a, 'ผ่าน ✓ ' + ev.pn);
          a.queue = [{ work: .6, text: 'วาง' + nm + 'ให้แพ็ก' }, { fn: () => { if (ev.pipe) S.packQ += ev.qty; } }];
        } }]);
      }
      const w = waitQc();
      if (!w) return plan(a, [home(a, 'กลับโต๊ะ QC'), { work: 2, text: 'รอบานมาตรวจ' }]);
      return plan(a, [home(a, 'กลับโต๊ะ QC'), { work: rnd(4, 7), text: 'ตรวจงาน · รอ QC ' + w + ' ชุด' }]);
    }
    case 'pack':
      if (truckHere() && S.ready) return loadTruck(a);
      if (S.wrapped >= 4 || (S.wrapped && !S.packQ && (!S.boxQ || S.gm >= 16 * 60))) {
        const n = S.wrapped;
        return plan(a, [{ fn: () => { S.wrapped -= n; } }, { go: SPOT.boxDrop, text: 'ยกที่ห่อแล้ว ' + n + ' ชุดไปห้องแพ็กกล่อง' }, { fn: () => { S.boxQ += n; } }, home(a, 'กลับโต๊ะแพ็ก')]);
      }
      if (!S.packQ) return plan(a, [home(a, 'กลับโต๊ะแพ็ก'), { work: 1.2, text: 'รอของมาห่อ' }]);
      return plan(a, [{ fn: () => { S.packQ--; } }, home(a, 'กลับโต๊ะแพ็ก'), { work: 2, text: 'ห่อบับเบิล + ใส่มุมกันกระแทก' }, { fn: () => { S.wrapped++; } }]);
    case 'box':
      if (truckHere() && S.ready) return loadTruck(a);
      if (S.boxed >= 4 || (S.boxed && (!S.boxQ || (S.gm >= 13.75 * 60 && S.gm < 14.5 * 60) || (S.gm >= 16.5 * 60 && S.gm < END) || soonOut(a)))) {
        const n = Math.min(6, S.boxed); S.boxed -= n;
        return plan(a, [{ go: SPOT.boxOut, text: 'ยกกล่องที่ตรวจเสร็จใส่รถเข็น' }, { go: SPOT.ready, text: 'เข็น ' + n + ' กล่องไปจุดพักของรอส่งขึ้นรถ' },
          // รถจอดรออยู่ → อยู่หน้าโรงงานแล้ว ขนขึ้นรถต่อเลย
          { fn: () => { S.pipe = Math.max(0, S.pipe - n); readyNow(); say(a, 'รอส่งขึ้นรถ +' + n); if (truckHere()) a.queue = []; } }, home(a, 'กลับโต๊ะ')]);
      }
      if (!S.boxQ) return plan(a, [home(a, 'กลับโต๊ะ'), { work: 1.2, text: 'รอของมาใส่กล่อง' }]);
      return plan(a, [{ fn: () => { S.boxQ--; } }, { go: SPOT.boxDrop, text: 'รับของที่ห่อแล้ว' }, home(a, 'ยกมาที่โต๊ะ'),
        { work: 2.2, text: 'ใส่กล่อง + แปะลาเบล' }, { go: SPOT.boxOut, text: 'ตรวจเสร็จรอจัดส่ง · วางกล่องข้างประตู' },
        { fn: () => { S.boxed++; } }]);   // ไม่ต้องเดินกลับโต๊ะ มีของรอก็ไปหยิบต่อเลย
    // แอดมิน: อัปโหลดงานเข้าระบบ + ตอบแชทลูกค้า เป็นหลัก · บัญชี: บันทึกงานขายทุกออเดอร์
    case 'sales': return officeTask(a, 'กลับโต๊ะ', [['⬆️', 'อัปโหลดงานเข้าระบบ', 3], ['💬', 'ตอบแชทลูกค้า', 3], ['📋', 'เช็คออเดอร์ใหม่', 1], ['📞', 'โทรนัดส่งของ', 1]]);
    case 'acct': return officeTask(a, 'กลับโต๊ะ', [['🧾', 'บันทึกงานขาย', 4], ['💰', 'ตรวจยอดเงินเข้า', 1], ['📄', 'ออกบิล', 1]]);
    case 'mkt':
      if (Math.random() < .3) return plan(a, [{ go: SPOT.photo, text: 'ไปถ่ายรูปบานที่ผ่าน QC' }, { work: 3, text: 'ถ่ายรูปสินค้า 📸' }, { fn: () => say(a, 'ได้รูปลงเพจแล้ว 📸') }, home(a, 'กลับโต๊ะ')]);
      return officeTask(a, 'กลับโต๊ะ', [['📱', 'โพสต์ขายของ', 2], ['🎬', 'ตัดต่อคลิป', 1], ['💬', 'ตอบคอมเมนต์ลูกค้า', 1]]);
    case 'ceo': {
      const r = Math.random();
      if (r < .25) return plan(a, [{ go: [9.4, 5.9], text: 'เดินดูงานฝ่ายผลิต' }, { work: 2, text: 'ดูงานช่าง' }, { fn: () => say(a, 'สู้ ๆ นะทุกคน 💪') }, { go: [11.85, 6.2], text: 'เดินดูงาน QC และแพ็ก' }, { work: 2, text: 'ดูงาน QC' }, home(a, 'กลับห้อง')]);
      if (r < .4) return plan(a, [{ go: SPOT.pmVisit, text: 'ไปห้องผู้จัดการฝ่ายผลิต' }, { work: 3, text: 'คุยแผนผลิตกับผู้จัดการฝ่ายผลิต' }, { fn: () => say(a, 'วันนี้ได้ตามเป้าไหม?') }, home(a, 'กลับห้อง')]);
      return officeTask(a, 'กลับห้อง', [['📊', 'ดูภาพรวมโรงงาน', 1], ['👥', 'ประชุมทีม', 1], ['🗂️', 'วางแผนงาน', 1]]);
    }
    case 'cfo':
      if (Math.random() < .25) return plan(a, [{ work: rnd(8, 12), text: 'ดูยอดผลิตวันนี้' }, { fn: () => { const s = 'วันนี้ผลิตได้ ' + fgDone() + ' ชุด'; if (!talkNear(a, s)) say(a, s, 4); } }]);
      return officeTask(a, null, [['📈', 'ดูยอดขาย', 1], ['🧮', 'คุมต้นทุน', 1], ['✅', 'อนุมัติจ่ายเงิน', 1]], .35);
    case 'pm': {
      // ผู้จัดการฝ่ายผลิต: สลับกัน นั่งวางแผนในห้อง ↔ เดินตรวจหน้าห้อง มุ้ง → ประตู → หน้าต่าง → QC → แพ็กกล่อง
      if (a.k++ % 2) return plan(a, [home(a, 'กลับห้องผู้จัดการฝ่ายผลิต'), { work: rnd(8, 14), text: pick1(['วางแผนผลิตวันนี้', 'จัดคิวงานช่าง', 'ดูรายงาน QC']) }]);
      const steps = [];
      [['net', [7, 6.25]], ['door', [9.4, 5.75]], ['win', [10.6, 6.25]], ['qc', [11.85, 6.25]], ['box', [13, 5.75]]].forEach(([k, at]) => steps.push(
        { go: at, text: 'เดินตรวจงาน' }, { work: 2.2, text: 'ตรวจงาน' + (k === 'qc' ? ' QC และแพ็ก' : k === 'box' ? 'แพ็กกล่อง' : 'ฝ่ายผลิต' + DEPT[k].n) },
        { fn: () => say(a, k === 'qc' ? 'รอ QC ' + waitQc() + ' · ผ่านวันนี้ ' + R.qcPass : k === 'box' ? 'หน้าโรงงานรอส่ง ' + R.ready + ' ชุด' : k === 'net' ? 'บานใส่มุ้งวันนี้ ' + R.net + ' ชุด' : DEPT[k].n + ' ' + R.done[k === 'door' ? 'D' : 'W'] + ' · รวม ' + fgDone() + '/' + S.target + ' ชุด') }));
      steps.push(home(a, 'กลับห้องผู้จัดการฝ่ายผลิต'));
      return plan(a, steps);
    }
  }
}

// ───────── วาดตัวละคร: node ถาวร ขยับด้วย transform (รูปไม่ต้องโหลดใหม่ทุกเฟรม) ─────────
function placeholder(a) {
  return '<ellipse rx="11" ry="4.5" fill="rgba(0,0,0,.18)"/><rect x="-9.5" y="-34" width="19" height="28" rx="8" fill="' + a.c + '"/>'
    + '<circle cy="-42" r="10.5" fill="#fde7cf"/><path d="M-11.5,-43 A11.5,11.5 0 0 1 11.5,-43 Z" fill="#facc15"/>';
}
function setLook(a) {
  const sp = SPR && SPR[a.s];
  if (sp) { const H = a.h, W = sp.w / sp.h * H; a.W = W; a.body.innerHTML = '<image href="' + sp.url + '" x="' + (-W / 2).toFixed(1) + '" y="' + (-H + 4) + '" width="' + W.toFixed(1) + '" height="' + H + '"/>'; }
  else { a.W = 24; a.body.innerHTML = placeholder(a); }
  const rx = Math.max(18, a.W * .45);
  a.ring.setAttribute('rx', rx.toFixed(1)); a.ring.setAttribute('ry', (rx * .42).toFixed(1));
  a.ly = -a.h - 4;   // เส้นฐานป้ายชื่อ: เหนือหัวเล็กน้อย (หัวโยกตอนเดินไม่ชนชื่อ)
}
// ป้ายชื่อเหนือหัว (02/12 เจ้าของขอ) · อยู่ชั้นบนฉาก ไม่โดนโต๊ะ/ป้ายห้องบัง · กล่องคำพูดยกขึ้นไปอยู่เหนือชื่อ
const gName = mk('g'); gName.id = 'gName';
document.getElementById('gFx').parentNode.insertBefore(gName, document.getElementById('gFx'));
function setName(a) {
  if (!a.nm) return;
  const raw = a.tag != null ? a.tag : a.name;   // a.tag = ชื่อเล่นจริง (หน้า ERP) · ว่าง = ยังไม่ได้ตั้งชื่อ ไม่ขึ้นป้าย
  const n = raw.length > 24 ? raw.slice(0, 23) + '…' : raw;
  if (a.nm.textContent !== n) a.nm.textContent = n;
  a.lw = glyphs(n) * 6.4; a._n = -1;   // ความกว้างชื่อ → ขยับจุดกำลังทำงานไปขวาของชื่อ
}
function makeActor(a) {
  const g = mk('g'); g.setAttribute('data-id', a.id); g.style.cursor = 'pointer';
  g.innerHTML = '<ellipse class="ring" fill="none" stroke="#2563eb" stroke-width="2.5" display="none"/><g class="body"></g><g class="dots"></g>';
  const lab = mk('g'); lab.setAttribute('data-id', a.id); lab.style.cursor = 'pointer';
  lab.innerHTML = '<text class="nm" text-anchor="middle" font-size="10.5" font-weight="600" fill="#3f3a33" font-family="' + FONT + '" stroke="#fffaf2" stroke-width="3" stroke-linejoin="round" paint-order="stroke"></text>';
  gName.appendChild(lab);
  a.node = g; a.lab = lab; a.body = g.querySelector('.body'); a.ring = g.querySelector('.ring'); a.dots = g.querySelector('.dots'); a.nm = lab.querySelector('.nm');
  setName(a); setLook(a);
}
function drawActor(a, t) {
  const [sx, sy] = P(a.x, a.y);
  a.node.setAttribute('transform', 'translate(' + sx.toFixed(1) + ',' + sy.toFixed(1) + ')');
  a.lab.setAttribute('transform', 'translate(' + sx.toFixed(1) + ',' + (sy + a.ly).toFixed(1) + ')');
  if (a.lab.style.display) a.lab.style.display = '';
  const walk = a.state === 'walk', work = a.state === 'work' && a.text !== 'พักเที่ยง';
  const ph = t * 9 + a.ph;
  const bob = walk ? Math.abs(Math.sin(ph)) * 3.2 : work ? (Math.sin(t * 6 + a.ph) + 1) * 1.1 : 0;
  const tilt = walk ? Math.sin(ph) * 3 : work ? Math.sin(t * 3 + a.ph) * 1.2 : 0;
  a.body.setAttribute('transform', 'translate(0,' + (-bob).toFixed(1) + ') rotate(' + tilt.toFixed(1) + ') scale(' + a.flip + ',1)');
  const on = sel === a.id;
  if (a._on !== on) { a.ring.setAttribute('display', on ? 'inline' : 'none'); a.nm.setAttribute('fill', on ? '#1d4ed8' : '#3f3a33'); a._on = on; }
  const n = work ? Math.floor(t * 2.5) % 3 + 1 : 0;
  if (a._n !== n) {
    a._n = n;
    a.dots.innerHTML = n ? '<g transform="translate(' + Math.max(a.W * .32 + 4, a.lw / 2 + 5).toFixed(1) + ',' + (-a.h - 6) + ')"><rect x="-4" y="-9" width="26" height="14" rx="7" fill="#fff" stroke="#d6cfc4"/>'
      + [0, 1, 2].map(i => '<circle cx="' + (3 + i * 7) + '" cy="-2" r="2" fill="' + (i < n ? a.c : '#e5e7eb') + '"/>').join('') + '</g>' : '';
  }
}
function bubbleSVG(a) {
  const b = bubbles[a.id]; if (!b || b.until < now) return '';
  const [sx, sy] = P(a.x, a.y), w = b.text.length * 7.6 + 20;
  return '<g transform="translate(' + sx.toFixed(1) + ',' + (sy - a.h - 36).toFixed(1) + ')"><rect x="' + (-w / 2) + '" y="-13" width="' + w + '" height="24" rx="12" fill="' + (b.bad ? '#fee2e2' : '#ffffff') + '" stroke="' + (b.bad ? '#f87171' : '#cbbfae') + '"/>'
    + '<path d="M-5,11 L0,17 L5,11 Z" fill="' + (b.bad ? '#fee2e2' : '#ffffff') + '"/><text y="4" text-anchor="middle" font-size="12.5" fill="' + (b.bad ? '#b91c1c' : '#3f3a33') + '" font-family="' + FONT + '">' + esc(b.text) + '</text></g>';
}

// ───────── ของที่ขยับตามตัวเลข: พักวัสดุ · มุ้งรอประกอบ · รอ QC · รอห่อ · รอใส่กล่อง · พร้อมส่ง · รถขนส่ง ─────────
function dynProps() {
  const out = [], tag = (x, y, z, t) => { const [tx, ty] = P(x, y, z); return '<g transform="translate(' + tx.toFixed(1) + ',' + ty.toFixed(1) + ')"><rect x="' + (-(t.length * 3.4 + 9)).toFixed(1) + '" y="-11" width="' + (t.length * 6.8 + 18).toFixed(1) + '" height="20" rx="10" fill="#1f2937" opacity=".82"/><text y="4" text-anchor="middle" font-size="11.5" fill="#fff" font-family="' + FONT + '">' + t + '</text></g>'; };
  const LOAD = [
    x => box(x + .08, .67, .54, .66, 8, '#d1d5db', 7) + box(x + .08, .67, .54, .66, 7, '#eef0f3', 15),
    x => box(x + .22, .7, .26, .6, 24, '#a5f3fc', 7, .75),
    x => box(x + .1, .67, .5, .66, 13, '#d6a565', 7)
  ];
  for (let i = 0; i < Math.min(S.staged, 4); i++) out.push([CART[i] + .35 + 1 + .001, LOAD[i % 3](CART[i])]);
  for (let i = 0; i < Math.min(S.netIn.door, 4); i++) out.push([7.85 + i * .12 + .035 + 2.9, box(7.85 + i * .12, 2.4, .07, 1, 34, '#6b7280', 0, .9)]);
  for (let i = 0; i < Math.min(S.netIn.win, 4); i++) out.push([K(10.5 + i * .12 + .035, 8.6), box(10.5 + i * .12, 8.1, .07, 1, 34, '#6b7280', 0, .9)]);
  const q = Math.min(waitQc(), 5);
  for (let i = 0; i < q; i++) out.push([K(11.85, 10.835 + i * .15), box(11.35, 10.8 + i * .15, 1, .07, 30, '#9fb6cc', 0, .95)]);
  if (q) out.push([50, tag(11.85, 11.1, 48, 'รอ QC ' + waitQc())]);
  for (let i = 0; i < Math.min(S.packQ, 4); i++) out.push([K(14.1 + i * .13 + .035, 9.45), box(14.1 + i * .13, 9, .07, .9, 28, '#9fb6cc', 0, .95)]);
  if (S.packQ) out.push([50, tag(14.35, 9.45, 44, 'รอห่อ ' + S.packQ)]);
  for (let i = 0; i < Math.min(S.boxQ, 4); i++) out.push([11.3 + i * .12 + .035 + 3.1, box(11.3 + i * .12, 2.6, .07, 1, 26, '#e2e8f0', 0, .95)]);
  if (S.boxQ) out.push([50, tag(11.5, 3.1, 40, 'รอใส่กล่อง ' + S.boxQ)]);
  if (S.closed) out.push([60, tag(12, 6, 120, '🌙 ปิดโรงงาน · เปิด 07:30')]);
  else if (R.att && R.attOff) out.push([60, tag(12, 6, 120, '🌴 วันหยุดโรงงาน')]);
  else if (S.gm >= LUNCH && S.gm < LUNCH_END) out.push([60, tag(12, 6, 120, '🍚 พักเที่ยง · กลับมาทำงาน 13:00')]);
  else if (S.gm >= END) out.push([60, tag(12, 6, 120, OT_ON ? '🌙 ช่วงโอที · อยู่ ' + R.otNow + ' คน · ผลิตเพิ่ม +' + otDone() + ' ชุด' : '🌙 หลังเลิกงาน' + (otDone() ? ' · ผลิตเพิ่ม +' + otDone() + ' ชุด' : ''))]);
  const bd = Math.min(S.boxed, 8);
  for (let i = 0; i < bd; i++) {
    const c = i % 2, w = Math.floor(i / 2) % 2, l = Math.floor(i / 4), x = 13.65 + c * .48, y = 3.2 + w * .48;
    out.push([x + y + .44 + l * .01, box(x, y, .44, .44, 12, '#d6a565', l * 12)]);
  }
  if (bd) out.push([50, tag(14.1, 3.65, 18 + Math.ceil(bd / 4) * 12, 'รอยกออกหน้า ' + S.boxed)]);
  const r = Math.min(S.ready, 36);
  for (let i = 0; i < r; i++) {
    const side = i % 2, j = Math.floor(i / 2), c = j % 3, w = Math.floor(j / 3) % 2, l = Math.floor(j / 6);
    const x = 22.35 + c * .5, y = (side ? 7.05 : 3.85) + w * .5;
    out.push([K(x + .22, y + .22) + l * .01, box(x, y, .44, .44, 12, '#d6a565', l * 12)]);
  }
  if (r) out.push([50, tag(23.1, 6, 44, 'รอส่งขึ้นรถ ' + S.ready + ' ชุด')]);
  if (TRUCK.state !== 'away' && TRUCK.state !== 'gone') out.push(...truckItems(TRUCK.off));
  if (TRUCK.state === 'parked') out.push([50, tag(26.6, 6, 70, 'รอรับของ · ออกใน ' + Math.max(0, Math.ceil(TRUCK.at + 30 - S.gm)) + ' นาที')]);
  return out;
}
const pool = [];
function dynNodes(items) {
  const res = items.map((it, i) => { let g = pool[i]; if (!g) g = pool[i] = mk('g'); if (g.__h !== it[1]) { g.innerHTML = it[1]; g.__h = it[1]; } return [it[0], g]; });
  for (let i = items.length; i < pool.length; i++) if (pool[i].parentNode) pool[i].remove();
  return res;
}

// ───────── วนรอบ ─────────
let last = performance.now(), PROPN = [];
const SPEED = 2.4;
const gScene = document.getElementById('gScene');
function step(ms) {
  const dt = Math.max(0, Math.min(.05, (ms - last) / 1000)); last = ms; now += dt;
  S.gm = clockMin(); readyNow();
  otStep();
  truckStep(dt);
  A.forEach(a => {
    if (a.gone) { if (a.lab.style.display !== 'none') a.lab.style.display = 'none'; return; }
    if (a.state === 'walk') {
      let mv = SPEED * dt * (a.leaving ? 3 : a.coming ? 2.4 : 1);   // ลงเวลาออกแล้ว รีบเดินกลับบ้าน · เพิ่งมาถึง เดินเข้าที่ไวหน่อย
      while (mv > 0 && a.path.length) {
        const [tx, ty] = a.path[0], dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy);
        const sdx = dx - dy; if (sdx < -.01) a.flip = -1; else if (sdx > .01) a.flip = 1;
        if (d <= mv) { a.x = tx; a.y = ty; a.path.shift(); mv -= d; } else { a.x += dx / d * mv; a.y += dy / d * mv; mv = 0; }
      }
      if (!a.path.length) next(a);
    } else if (a.state === 'work' && now >= a.until) next(a);
    else if (a.state === 'idle') think(a);
    drawActor(a, now);
  });
  // เรียงลึก-ตื้น แล้วย้ายเฉพาะ node ที่ลำดับเปลี่ยน
  const order = PROPN.concat(dynNodes(dynProps()), A.map(a => [K(a.x, a.y) + .01, a.node]));
  order.sort((p, q) => p[0] - q[0]);
  order.forEach(([, n], i) => { if (gScene.childNodes[i] !== n) gScene.insertBefore(n, gScene.childNodes[i] || null); });
  document.getElementById('gFx').innerHTML = A.map(bubbleSVG).join('');
  requestAnimationFrame(step);
}
function newDay() {
  OT.started = false; feed.length = 0;
  Object.assign(S, { pipe: 0, out: 0, packQ: 0, wrapped: 0, boxQ: 0, boxed: 0, staged: 2, netIn: { door: 0, win: 0 }, warn: {} });
  ['door', 'win'].forEach(k => { EV.done[k].length = 0; EV.start[k].length = 0; EV.fix[k].length = 0; }); EV.qc.length = 0;
  A.forEach(a => { Object.assign(a, { gone: false, leaving: false, lunch: false, lunchWait: null, backWait: null, why: '', wait: null, coming: false, x: a.home[0], y: a.home[1], state: 'idle', queue: [], path: [], hold: 0, text: 'เข้างาน' }); a.node.style.display = ''; });
  Object.assign(TRUCK, { state: 'away', off: 12, load: 0 });
  log('เปิดโรงงาน 07:30');
}
const avg = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null;
const $ = id => document.getElementById(id);
const stageEl = document.querySelector('.stage');
function panel() {
  $('clock').textContent = hm(S.gm);
  const isOt = S.gm >= END && !S.closed;
  $('otBadge').textContent = S.closed ? '· ปิดโรงงาน' : isOt ? (OT_ON ? '· 🌙 ช่วงโอที' : '· 🌙 หลังเลิกงาน') : '';
  stageEl.classList.toggle('ot', isOt || S.closed);
  // สถานะการเชื่อมต่อ: เกิน 90 วินาทีไม่ได้ข้อมูลใหม่ = จุดแดง
  const age = R.at ? (Date.now() - R.at) / 1000 : 1e9;
  $('liveDot').classList.toggle('off', age > 90);
  $('liveTxt').textContent = !R.ok ? (R.err ? 'โหลดข้อมูลไม่สำเร็จ · ' + R.err : 'กำลังโหลดข้อมูล…')
    : age > 90 ? 'ขาดการเชื่อมต่อ · ข้อมูลเมื่อ ' + hmw(R.atMin) : 'ข้อมูลจริงจาก ERP';
  $('kOt').textContent = otDone() ? '🌙 โอที +' + otDone() + ' ชุด (ยอดเพิ่ม)' : '';
  $('kDone').textContent = fgDone(); $('kTarget').textContent = S.target;
  $('kWip').textContent = wipAll();
  $('kQc').textContent = waitQc();
  $('kPass').innerHTML = R.qcPass + (R.rej ? ' <small>ตีกลับ ' + R.rej + '</small>' : '');
  $('kReady').textContent = R.ready;
  $('kTruck').innerHTML = truckText(true);
  $('kAvg').textContent = avg(R.mins.D.concat(R.mins.W)) ?? '-';
  const row = (n, done, t, sub, warn) => {
    const p = t ? Math.min(100, Math.round(done / t * 100)) : 0;
    return '<div class="dept"><span>' + (warn ? '🟠 ' : '') + n + '</span><b>' + done + (t ? ' / ' + t : '') + '</b><span class="bar"><i style="width:' + p + '%;' + (warn ? 'background:var(--warn)' : '') + '"></i></span><span style="grid-column:1/-1;font-size:.78rem;color:var(--mute)">' + sub + '</span></div>';
  };
  const b = R.back, exp = expected(), fg = fgDone(), other = R.done.O + R.otd.O;
  const fgRow = row('ประตู + หน้าต่าง (เป้ารวม)', fg, S.target, (S.gm >= END ? 'เวลาปกติ 8:00-17:00 ควรได้ ' : 'ตามเวลาตอนนี้ควรได้ ') + exp + ' ชุด · ' + (fg >= exp ? '✓ ทันเป้า' : 'ช้ากว่าเป้า ' + (exp - fg) + ' ชุด')
    + (otDone() ? ' · 🌙 โอทีเพิ่ม +' + otDone() + ' ชุด (ไม่นับในเป้า)' : '') + (other ? ' · งานอื่น ๆ ' + other + ' ชุด (ไม่นับ)' : ''), fg < exp - 1);
  const mk1 = (k, K) => row('ผลิต' + DEPT[k].n, R.done[K] + (R.otd[K] ? ' <small>+โอที ' + R.otd[K] + '</small>' : ''), 0,
    'เฉลี่ย ' + (avg(R.mins[K]) ?? '-') + ' นาที/ชุด · กำลังผลิต ' + (b['R' + K] || 0) + ' · รอเริ่ม ' + (b['P' + K] || 0) + ' · รอ QC ' + (b['D' + K] || 0)
    + (R.rejK[k] ? ' · QC ตีกลับวันนี้ ' + R.rejK[k] : ''), S.warn[k] > now);
  $('depts').innerHTML =
    row('งานรอเริ่มผลิต', waitAll(), 0, 'ประตู ' + (b.PD || 0) + ' · หน้าต่าง ' + (b.PW || 0) + (b.PO ? ' · อื่น ๆ ' + b.PO : '') + ' ชุด · กำลังผลิตอยู่ ' + wipAll() + ' ชุด') +
    fgRow + mk1('door', 'D') + mk1('win', 'W') +
    row('มุ้ง (ติดไปกับบาน ไม่นับแยก)', R.net, 0, 'บานที่ผลิตเสร็จวันนี้มีมุ้ง ' + R.net + ' ชุด') +
    row('QC', R.qcPass, 0, 'ผ่านวันนี้ ' + R.qcPass + ' · ตีกลับ ' + R.rej + ' · รอ QC ' + waitQc() + ' ชุด') +
    row('ส่งออกวันนี้', R.shipped, 0, 'รอส่งหน้าโรงงาน ' + R.ready + ' ชุด · ' + truckText(false));
  if (R.staff.length) $('crewN').textContent = R.staff.length;
  $('crew').innerHTML = A.filter(a => !R.att || a.staff.length).map(a => {
    const sp = SPR && SPR[a.s];
    const pic = sp ? '<img src="' + sp.url + '" alt="">' : '<span class="dot" style="background:' + a.c + '"></span>';
    return '<button type="button" class="who' + (sel === a.id ? ' on' : '') + '" data-id="' + a.id + '" aria-pressed="' + (sel === a.id) + '"><span class="pic">' + pic + '</span><div style="min-width:0"><div>' + esc(a.name) + (a.name !== a.base ? ' <small style="color:var(--mute)">· ' + esc(a.base) + '</small>' : '') + '</div><div class="st">' + esc(a.gone && R.att ? a.text : a.gone ? (a.lunch ? 'ไปพักเที่ยง 🍚' : 'กลับบ้านแล้ว 🏠') : a.state === 'walk' ? '🚶 ' + a.text : a.text) + '</div></div></button>';
  }).join('');
  attPanel();
  otPanel();
  const fl = R.feed.concat(feed).sort((x, y) => y[0] - x[0]).slice(0, 10);
  $('feed').innerHTML = fl.map(f => '<div' + (f[2] ? ' class="bad"' : '') + '><span class="t">' + hmw(f[0]) + '</span>' + esc(f[1]) + '</div>').join('') || '<div style="color:var(--mute)">วันนี้ยังไม่มีรายการ</div>';
}

// ───────── การ์ดโอที: รายชื่อจริง (factory_staff) · ปุ่มกดได้เฉพาะคนที่ได้สิทธิ์ ⏱ ─────────
const OTL = $('otList');
const setp = (el, k, v) => { if (el && el[k] !== v) el[k] = v; };
let BUSY = false;
function buildOtList() {
  OTL.innerHTML = R.staff.map(p => '<div class="otrow" data-sid="' + p.id + '"><input type="checkbox" id="ot-' + p.id + '"><label for="ot-' + p.id + '"><span class="otn">' + esc(p.name) + (p.slot === 'pm' ? ' <small>· ต้องอยู่</small>' : '') + '</span>'
    + '<small class="otst"></small></label><span class="otb"><button type="button" data-act="in" aria-label="ลงเวลาเข้าโอที ' + esc(p.name) + '">เข้า</button><button type="button" data-act="out" aria-label="ลงเวลาออกโอที ' + esc(p.name) + '">ออก</button>'
    + '<button type="button" data-act="more" aria-label="ใส่เวลาย้อนหลัง หรือยกเลิกเวลา ' + esc(p.name) + '">⋯</button></span></div>').join('')
    || '<div class="otnote">ยังไม่มีรายชื่อพนักงาน</div>';
}
function otPanel() {
  setp($('crewTools'), 'hidden', !R.canOt);
  if (!OT_ON) return;
  const can = R.canOt, early = S.gm >= END - 30;   // กดเข้าได้ตั้งแต่ 16:30
  R.staff.forEach(p => {
    const r = OTL.querySelector('[data-sid="' + p.id + '"]'); if (!r) return;
    const o = personOt(p), cb = r.querySelector('input');
    setp(cb, 'checked', !!(o.stay || o.in != null));
    setp(cb, 'disabled', !can || BUSY || o.in != null);
    const st = o.in == null ? (o.stay ? (S.gm < END ? 'อยู่โอที · เริ่มหลัง 17:00' : 'รอกดลงเวลาเข้า') : (S.gm < END ? 'กลับ 17:00' : 'ไม่อยู่โอที'))
      : o.out == null ? 'เข้า ' + hmw(o.in) + ' · ทำมาแล้ว ' + dur(Math.max(0, S.gm - o.in))
      : 'เข้า ' + hmw(o.in) + ' · ออก ' + hmw(o.out) + ' · รวม ' + dur(o.out - o.in);
    setp(r.querySelector('.otst'), 'textContent', st);
    setp(r.querySelector('.otb'), 'hidden', !can);
    setp(r.querySelector('[data-act="in"]'), 'disabled', BUSY || !early || o.in != null);
    setp(r.querySelector('[data-act="out"]'), 'disabled', BUSY || o.in == null || o.out != null);
    setp(r.querySelector('[data-act="more"]'), 'disabled', BUSY);
  });
  const ps = R.staff.map(personOt);
  const nSel = ps.filter(o => o.stay || o.in != null).length, nIn = ps.filter(o => o.in != null && o.out == null).length, nOut = ps.filter(o => o.out != null).length;
  setp($('otSum'), 'textContent', S.gm < END ? '· เลือกไว้ ' + nSel + ' คน' : '· อยู่ ' + nIn + ' คน · ออกแล้ว ' + nOut + ' คน');
  setp($('otTools'), 'hidden', !can);
  setp($('otNoteCan'), 'hidden', !can); setp($('otNoteView'), 'hidden', can);
}
// กดแล้วรอฐานข้อมูลตอบก่อน (กันกดซ้ำ) → ดึงข้อมูลใหม่ทันที
async function act(fn, okText, who) {
  if (BUSY) return; BUSY = true; otPanel();
  try { await fn(); if (okText) { log(okText); if (who) say(who, okText.replace(/^.*? (ลงเวลา|แก้เวลา|ยกเลิก)/, '$1') + ' ✓'); } }
  catch (err) { alert('ทำไม่สำเร็จ: ' + (err && err.message || err)); }
  BUSY = false;
  await refresh(); otPanel();
}
const staffOf = el => R.staff.find(x => x.id === +el.closest('.otrow').dataset.sid);
OTL.addEventListener('change', e => {
  if (!e.target.matches('input[type=checkbox]')) return;
  const p = staffOf(e.target), on = e.target.checked;
  if (!p || !R.canOt) return;
  act(() => callRpc('rpc_ot_set_stay', { p_staff_id: p.id, p_stay: on }), p.name + (on ? ' อยู่โอทีวันนี้' : ' ไม่อยู่โอทีวันนี้'));
});
OTL.addEventListener('click', e => {
  const b = e.target.closest('button[data-act]'); if (!b || b.disabled || !R.canOt) return;
  const p = staffOf(b); if (!p) return;
  if (b.dataset.act === 'more') return openFix(p);
  const inn = b.dataset.act === 'in';
  act(() => callRpc('rpc_ot_clock', { p_staff_id: p.id, p_action: b.dataset.act }), p.name + (inn ? ' ลงเวลาเข้าโอที ' : ' ลงเวลาออกโอที ') + hm(S.gm), actorOf(p));
});
// ⋯ ใส่เวลาย้อนหลัง (ลืมกด) / ยกเลิกเวลาล่าสุด
const FIX = $('otDlg'); let fixP = null;
const openDlg = d => { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); };
const closeDlg = d => { if (d.close) d.close(); else d.removeAttribute('open'); };
function openFix(p) {
  fixP = p; const o = personOt(p);
  $('otDlgName').textContent = p.name;
  $('otDlgNow').textContent = o.in == null ? 'ยังไม่ได้ลงเวลาเข้า · ใส่เวลาแล้วกด "ใช้เป็นเวลาเข้า"' : 'ตอนนี้: เข้า ' + hmw(o.in) + (o.out != null ? ' · ออก ' + hmw(o.out) + ' (จะแก้เวลาเข้า ต้องยกเลิกเวลาออกก่อน)' : ' · ยังไม่ลงเวลาออก');
  $('otDlgTime').value = hm(Math.floor(S.gm));
  openDlg(FIX);
}
FIX.addEventListener('click', e => {
  const b = e.target.closest('button[data-d]'); if (!b) return;
  const d = b.dataset.d, p = fixP;
  if (d === 'close' || !p) return closeDlg(FIX);
  const t = $('otDlgTime').value;
  if (d !== 'undo' && !/^\d{2}:\d{2}$/.test(t)) return alert('ใส่เวลาก่อน เช่น 18:30');
  if (d === 'undo' && !confirm('ยกเลิกเวลาล่าสุดของ ' + p.name + ' ?')) return;
  closeDlg(FIX);
  act(() => callRpc('rpc_ot_clock', { p_staff_id: p.id, p_action: d, p_time: d === 'undo' ? null : t }),
    p.name + (d === 'in' ? ' แก้เวลาเข้าเป็น ' + t : d === 'out' ? ' แก้เวลาออกเป็น ' + t : ' ยกเลิกเวลาล่าสุด'));
});
// ✏️ แก้ชื่อจริง + อยู่โอทีประจำ
const SD = $('staffDlg');
$('otEdit').addEventListener('click', () => {
  $('staffRows').innerHTML = R.staff.map(p => '<div class="strow" data-sid="' + p.id + '"><small>' + esc((AID[p.slot] || {}).base || p.slot) + '</small><div><input type="text" maxlength="60" value="' + esc(p.name) + '" aria-label="ชื่อ ' + esc(p.name) + '">'
    + (OT_ON ? '<label><input type="checkbox"' + (p.ot_default ? ' checked' : '') + '> ประจำ</label>' : '') + '</div></div>').join('');
  openDlg(SD);
});
$('staffEdit').addEventListener('click', () => $('otEdit').click());
SD.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.hasAttribute('data-close')) return closeDlg(SD);
  if (b.id !== 'staffSave') return;
  const rows = [...SD.querySelectorAll('.strow')].map(r => {
    const p = R.staff.find(x => x.id === +r.dataset.sid); if (!p) return null;
    const name = r.querySelector('input[type=text]').value.trim(), cb = r.querySelector('input[type=checkbox]'), def = cb ? cb.checked : p.ot_default;
    return name !== p.name || def !== p.ot_default ? { id: p.id, name, ot_default: def } : null;
  }).filter(Boolean);
  if (!rows.length) return closeDlg(SD);
  if (rows.some(r => !r.name)) return alert('ชื่อห้ามว่าง');
  closeDlg(SD);
  act(() => callRpc('rpc_factory_staff_save', { p_rows: rows }), 'แก้รายชื่อพนักงาน ' + rows.length + ' คน');
});
// 📄 สรุปโอทีรายเดือน → ไฟล์ CSV เปิดด้วย Excel ได้ (ส่ง HR / คิดเงิน)
async function otCsv(back) {
  const d = new Date(Date.now() + SKEW + 7 * 3600e3); d.setUTCDate(1); if (back) d.setUTCMonth(d.getUTCMonth() - 1);
  const month = d.toISOString().slice(0, 10), ym = month.slice(0, 7);
  try {
    const r = await callRpc('rpc_ot_month', { p_month: month });
    const tm = iso => { if (!iso) return ''; const x = new Date(Date.parse(iso) + 7 * 3600e3); return String(x.getUTCHours()).padStart(2, '0') + ':' + String(x.getUTCMinutes()).padStart(2, '0'); };
    const cell = v => { let s = v == null ? '' : String(v); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const lines = [['วันที่', 'ชื่อ', 'ตำแหน่งบนจอ', 'เวลาเข้า', 'เวลาออก', 'รวม (นาที)', 'รวม (ชั่วโมง)', 'กดเข้าโดย', 'กดออกโดย']];
    const rows = (r && r.rows) || [];
    rows.forEach(x => lines.push([x.date, x.name, (AID[x.slot] || {}).base || x.slot, tm(x.in), tm(x.out), x.minutes ?? 'ยังไม่ลงเวลาออก',
      x.minutes != null ? (x.minutes / 60).toFixed(2) : '', x.in_by || '', x.out_by || '']));
    const blob = new Blob(['﻿' + lines.map(l => l.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'โอที-' + ym + '.csv';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    if (!rows.length) alert('เดือน ' + ym + ' ยังไม่มีเวลาโอที (ไฟล์มีแต่หัวตาราง)');
  } catch (err) { alert('ดึงสรุปโอทีไม่สำเร็จ: ' + (err && err.message || err)); }
}
$('otMonth').addEventListener('click', () => otCsv(false));
$('otPrev').addEventListener('click', () => otCsv(true));
function choose(id) { sel = sel === id ? null : id; panel(); }
$('svg').addEventListener('click', e => { const g = e.target.closest('[data-id]'); if (g) choose(g.dataset.id); });
$('attRow').addEventListener('click', e => { const g = e.target.closest('[data-id]'); if (g) choose(g.dataset.id); });
$('crew').addEventListener('click', e => { const g = e.target.closest('[data-id]'); if (g) choose(g.dataset.id); });

// ───────── ดึงข้อมูลจริง: rpc_factory_screen ทุก 30 วินาที (เฉพาะตอนจอเปิดอยู่) ─────────
let DB = null, PREV = null, TIMER = 0, STARTED = false;
async function callRpc(name, args) {
  if (window.FACTORY_MOCK) return window.FACTORY_MOCK(name, args || {});   // ใช้ตอนทดสอบในเครื่องเท่านั้น
  if (!DB) throw new Error('ยังไม่ได้เข้าสู่ระบบ');
  const { data, error } = await DB.rpc(name, args || {});
  if (error) throw new Error(error.message || 'เรียกฐานข้อมูลไม่สำเร็จ');
  return data;
}
// แยกประตู/หน้าต่างจากรหัสสินค้า (กติกาเดียวกับฐานข้อมูล fs_kind)
const kindOf = c => { c = String(c || '').trim().toUpperCase(); return /^(SLWD|CMWD|ANWD|FXWD|SAWD|LVWD|FDWD)/.test(c) ? 'W' : /^(SLD|CMD|SWD|FDD|D)/.test(c) ? 'D' : 'O'; };
const KN = { D: 'ประตู', W: 'หน้าต่าง', O: 'งานอื่น' }, KD = { D: 'door', W: 'win', O: null };
const hasNet = c => { try { const p = window.SKU_REFERENCE && window.SKU_REFERENCE.parseProductCode(c); return !!(p && p.net === 'N'); } catch (e) { return false; } };
// นาทีทำงานระหว่างเริ่ม-เสร็จ: วันเดียวกันนับรวมโอที · ข้ามวันนับเฉพาะเวลางานปกติ
const dayOf = m => Math.floor(m / 1440);
function workMins(s, c) {
  const ds = dayOf(s), dc = dayOf(c);
  if (ds === dc) return wmx(c - dc * 1440) - wmx(s - ds * 1440);
  return (dc - ds) * 480 + wm(c - dc * 1440) - wm(s - ds * 1440);
}
// วันที่มีรถย้อนหลังนับจากวันนี้ (0 = วันนี้ · -1 = เมื่อวาน) ข้ามวันที่ไม่มีรถ
function truckDayBack(from) { for (let o = from; o > from - 8; o--) if (!NO_TRUCK_DAYS.includes(((R.dow + o) % 7 + 7) % 7)) return o; return from; }
// ตำแหน่งนี้มีคนอยู่ในโรงงานไหม (ช่างคู่: อยู่คนเดียวก็นับว่าอยู่)
const here = id => A.some(a => slotOf(a) === id && !a.gone && !a.leaving);
const push = (q, x) => { if (q.length < 4) { q.push(x); return true; } return false; };
// ชื่อเริ่มต้นตอนสร้างตาราง (ชื่อตำแหน่ง) → ยังไม่ขึ้นป้ายเหนือหัว รอใส่ชื่อจริง
const SEED_NAMES = new Set(['ผู้จัดการฝ่ายผลิต', 'จัดเตรียมวัสดุ 1 · ตัดอลู', 'จัดเตรียมวัสดุ 2 · ตัดกระจก', 'จัดเตรียมวัสดุ 3 · เตรียมของ',
  'ช่างผลิตมุ้ง 1', 'ช่างผลิตมุ้ง 2', 'ช่างผลิตประตู 1', 'ช่างผลิตประตู 2', 'ช่างผลิตหน้าต่าง 1', 'ช่างผลิตหน้าต่าง 2',
  'QC (พนักงานประจำ)', 'แพ็กเกจจิ้ง (พนักงานประจำ)', 'เด็กฝึกงาน 1 · ใส่กล่อง', 'เด็กฝึกงาน 2 · ใส่กล่อง',
  'ฝ่ายขายและแอดมิน 1', 'ฝ่ายขายและแอดมิน 2', 'ผู้จัดการฝ่ายสต๊อก', 'CEO', 'การตลาด', 'CFO', 'บัญชี']);
function setStaff(list) {
  const sig = JSON.stringify(list);
  if (sig === R.staffSig) return;
  R.staffSig = sig;
  R.staff = list.map(x => ({ id: x[0], slot: x[1], name: x[2], ot_default: !!x[3] }));
  A.forEach(a => {
    // ช่างคู่แยกเป็นทีละคน: คนที่ 1 ของตำแหน่ง (ตามลำดับ) → ตัวที่ 1 · คนที่ 2 → ตัวที่ 2 · ถ้ามีเกินจำนวนตัว รวมไว้ตัวสุดท้าย
    const all = R.staff.filter(p => p.slot === slotOf(a)), mates = A.filter(b => slotOf(b) === slotOf(a)), i = mates.indexOf(a);
    a.staff = i === mates.length - 1 ? all.slice(i) : all.slice(i, i + 1);
    a.name = a.staff.length ? a.staff.map(p => p.name).join(' · ') : a.base;
    a.tag = a.staff.filter(p => !SEED_NAMES.has(p.name)).map(p => p.name).join(' · ');   // ป้ายเหนือหัว = เฉพาะชื่อที่ตั้งแล้ว
    setName(a);
  });
  buildOtList();
}
function applyData(d) {
  if (!d || !d.today) throw new Error('ข้อมูลไม่ครบ');
  const t0 = Date.parse(d.now); if (t0) SKEW = t0 - Date.now();
  const newDate = !!R.today && R.today !== d.today;
  R.today = d.today; R.dow = new Date(d.today + 'T00:00:00Z').getUTCDay(); R.noTruck = NO_TRUCK_DAYS.includes(R.dow);
  R.canOt = !!d.can_ot; R.back = d.backlog || {};
  setStaff(d.staff || []);
  R.att = (d.att && d.att.st) || null; R.attOff = !!(d.att && d.att.off);   // ฐานยังไม่ส่งมา = จอทำงานแบบเดิม
  R.otBy = {}; (d.ot || []).forEach(x => { R.otBy[x[0]] = { stay: !!x[1], in: x[2], out: x[3] }; });
  A.forEach(a => Object.assign(a.ot, OT_ON ? actorOt(a) : { sel: false, in: null, out: null, open: false, pending: false }));
  R.otNow = R.staff.filter(p => { const o = personOt(p); return o.in != null && o.out == null; }).length;

  // รถ 14:30: ของที่ QC ผ่านก่อน 14:00 ขึ้นรถรอบนั้น · หลัง 15:00 ถือว่ารถรอบวันนี้ออกไปแล้ว
  const nowM = clockMin(), passed = !R.noTruck && nowM >= 15 * 60;
  const prevCut = 840 + 1440 * truckDayBack(-1), lastCut = passed ? 840 : prevCut;
  const rows = (d.rows || []).map(x => ({ key: x[0], pn: x[1] || '-', code: x[2] || '', qty: Math.max(1, +x[3] || 1), st: x[4],
    s: x[5], c: x[6], q: x[7], r: x[8], sh: x[9], why: x[10] || '', K: kindOf(x[2]) }));
  const c = { done: { D: 0, W: 0, O: 0 }, otd: { D: 0, W: 0, O: 0 }, mins: { D: [], W: [] }, net: 0, qcPass: 0, rej: 0, rejK: { door: 0, win: 0 }, ready: 0, shipped: 0 };
  const fd = [], isT = m => m != null && m >= 0;
  rows.forEach(o => {
    o.net = hasNet(o.code);
    const tag = KN[o.K] + ' ' + o.pn + (o.qty > 1 ? ' ×' + o.qty : '');
    if (isT(o.s)) fd.push([o.s, '🔨 เริ่มผลิต' + tag]);
    if (isT(o.c)) {
      (o.c >= END ? c.otd : c.done)[o.K] += o.qty;
      if (o.net && o.K !== 'O') c.net += o.qty;
      if (o.s != null && o.K !== 'O') { const m = workMins(o.s, o.c) / o.qty; if (m > 0 && m <= 600) c.mins[o.K].push(m); }
      fd.push([o.c, '✅ ผลิตเสร็จ' + tag + (o.net ? ' (มีมุ้ง)' : '') + (o.c >= END ? ' · 🌙 โอที' : '')]);
    }
    if (isT(o.q)) { c.qcPass += o.qty; fd.push([o.q, '✔️ QC ผ่าน ' + tag]); }
    if (isT(o.r)) { c.rej += o.qty; if (KD[o.K]) c.rejK[KD[o.K]] += o.qty; fd.push([o.r, '↩️ QC ตีกลับ ' + tag + (o.why ? ' · ' + o.why : ''), true]); }
    if (isT(o.sh)) { c.shipped += o.qty; fd.push([o.sh, '🚚 ส่งแล้ว ' + tag]); }
    else if (o.st === 'Q' && o.q != null) {
      if (o.q > lastCut) c.ready += o.qty;
      else if (passed && o.q > prevCut && o.q <= 840) c.shipped += o.qty;   // ตรวจเสร็จก่อน 14:00 = ขึ้นรถรอบวันนี้
    }
  });
  // เหตุการณ์ใหม่ตั้งแต่รอบก่อน → คิวให้ตัวละครเล่น (คิวละไม่เกิน 4 · เกินนั้นขึ้นแค่ในรายการล่าสุด)
  if (PREV && !newDate) {
    const pipeOk = here('qc') && here('pk') && (here('i1') || here('i2'));
    rows.forEach(o => {
      const p = PREV.get(o.key) || {}, dep = KD[o.K];
      if (dep && isT(o.s) && o.s !== p.s) push(EV.start[dep], { pn: o.pn });
      if (dep && isT(o.c) && o.c !== p.c) push(EV.done[dep], { pn: o.pn, qty: o.qty, net: o.net, ot: o.c >= END });
      if (isT(o.r) && o.r !== p.r) push(EV.qc, { pn: o.pn, k: dep, bad: true, why: o.why });
      if (isT(o.q) && o.q !== p.q) {
        const ev = { pn: o.pn, k: dep, qty: o.qty, pipe: pipeOk && o.st === 'Q' && o.q > lastCut };
        if (push(EV.qc, ev) && ev.pipe) S.pipe += o.qty;
      }
    });
  }
  PREV = new Map(rows.map(o => [o.key, o]));
  Object.assign(R, c, { feed: fd, ok: true, at: Date.now(), atMin: nowM, err: '' });
  // คนที่ต้องเล่นต่อกลับบ้านแล้ว → ล้างคิว ไม่ให้ภาพค้าง
  ['door', 'win'].forEach(k => { if (!here(k === 'door' ? 'dr' : 'wn')) { EV.done[k].length = 0; EV.start[k].length = 0; EV.fix[k].length = 0; } });
  if (!here('qc')) { EV.qc.forEach(e => { if (e.pipe) S.pipe -= e.qty; }); EV.qc.length = 0; }
  if (!(here('pk') && (here('i1') || here('i2')))) { Object.assign(S, { pipe: 0, packQ: 0, wrapped: 0, boxQ: 0, boxed: 0 }); EV.qc.forEach(e => { e.pipe = false; }); }
  S.pipe = Math.max(0, Math.min(S.pipe, R.ready));
  if (TRUCK.state === 'out' || TRUCK.state === 'gone') S.out = 0;
  readyNow();
}
async function refresh() {
  try { applyData(await callRpc('rpc_factory_screen')); }
  catch (err) { R.err = String(err && err.message || err).slice(0, 80); console.warn('จอโรงงาน:', err); }
}
function schedule() {
  clearTimeout(TIMER);
  if (document.visibilityState === 'hidden') return;
  TIMER = setTimeout(() => refresh().finally(schedule), 30000);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (STARTED) refresh().finally(schedule); } else clearTimeout(TIMER); });
function start() { if (STARTED) return; STARTED = true; DB = window.auth && window.auth.supabase; refresh().finally(schedule); }
window.addEventListener('auth-ready', start);

// ───────── โหมดทีวี: พอดีจอเดียว · เปิดด้วยปุ่ม หรือ ?tv=1 (จำไว้ในเครื่อง เปิดครั้งต่อไปเป็นโหมดทีวีเลย) ─────────
const ROOT = document.documentElement;
const tvGet = () => { try { return localStorage.getItem('factory_tv') === '1'; } catch (e) { return false; } };
const tvSet = on => { try { if (on) localStorage.setItem('factory_tv', '1'); else localStorage.removeItem('factory_tv'); } catch (e) {} };
if (/[?&]tv=1\b/.test(location.search)) tvSet(true);
function setTv(on) {
  ROOT.classList.toggle('tv', !!on);
  $('fs').textContent = on ? '✕ ออกจากโหมดทีวี' : '📺 โหมดทีวี (เต็มจอ)';
}
$('fs').addEventListener('click', () => {
  const on = !ROOT.classList.contains('tv'); setTv(on); tvSet(on);
  // บางเครื่องไม่ยอมให้เต็มจอ → ยังได้หน้าแบบทีวีอยู่ดี
  try { const p = on ? (ROOT.requestFullscreen && ROOT.requestFullscreen()) : (document.fullscreenElement && document.exitFullscreen()); if (p && p.catch) p.catch(() => {}); } catch (e) {}
});
setTv(tvGet());
// ทีวีเปิดค้างทั้งวัน: ขอไม่ให้จอดับ (ถ้าเครื่องไม่ยอมก็ข้าม)
async function keepAwake() { try { if (navigator.wakeLock && document.visibilityState === 'visible') await navigator.wakeLock.request('screen'); } catch (e) {} }
document.addEventListener('visibilitychange', keepAwake); keepAwake();

buildStatic(); buildProps();
PROPN = PROPS.map(([k, h]) => { const g = mk('g'); g.innerHTML = h; return [k, g]; });
A.forEach(a => { a.tag = ''; });   // ยังไม่ได้ข้อมูล = ยังไม่ขึ้นป้ายชื่อ
A.forEach(makeActor);
S.gm = clockMin(); S.staged = 2;
setInterval(panel, 500); panel();
requestAnimationFrame(step);
// ตัดตัวละครจากภาพรวม แล้วเปลี่ยนจากตัวชั่วคราวเป็นรูปจริง
if (window.loadSprites) loadSprites('factory-chars.png?v=20261202-4').then(sp => { if (sp) { SPR = sp; A.forEach(setLook); panel(); } });
if (window.FACTORY_MOCK) { window.__fs = { refresh, R, S, A, TRUCK, EV }; start(); }   // ทดสอบในเครื่องเท่านั้น

})();
