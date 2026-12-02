// ตัดตัวละครจากภาพรวม chars.png (1448x1086) ทีละตำแหน่ง → รูปพื้นโปร่งใส (ทำในเบราว์เซอร์ตอนเปิดหน้า)
window.SHEET_BOX = {
  ceo: [55, 4, 436, 520], cfo: [55, 568, 412, 1012],
  door: [480, 4, 716, 204], win: [758, 4, 1028, 204], net: [1062, 4, 1352, 204],
  prep1: [470, 228, 603, 412], prep2: [601, 228, 729, 412], prep3: [727, 228, 872, 412],
  stock: [902, 230, 1088, 412], mkt: [1142, 230, 1310, 412],
  sales1: [524, 436, 652, 600], sales2: [652, 436, 774, 600],
  acct: [862, 440, 1005, 600], pm: [1122, 440, 1284, 600],
  qc1: [498, 636, 742, 952], pack1: [738, 636, 992, 952], int1: [994, 632, 1152, 952], int2: [1150, 632, 1328, 952]
};
// จุดพื้นหลังที่ถูกตัวละครล้อมไว้ (ไม่ต่อถึงขอบ เลยลบเองไม่ได้) · พิกัดในภาพรวม
window.SHEET_HOLES = {
  ceo: [[211, 362], [151, 247]]   // วงกลมเขียวอ่อนที่โผล่ระหว่างขา + ข้างสะโพก
};
window.loadSprites = function (src) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      const out = {};
      const jobs = Object.entries(window.SHEET_BOX).map(([k, b]) => {
        const [x0, y0, x1, y1] = b, w = x1 - x0, h = y1 - y0;
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, x0, y0, w, h, 0, 0, w, h);
        const d = ctx.getImageData(0, 0, w, h), p = d.data;
        // พื้นหลัง = สีอ่อนและซีด (ครีม · วงกลมเขียว/ส้มอ่อน · เงาใต้เท้า) ที่ต่อถึงขอบภาพ
        const bg = q => { const i = q * 4, r = p[i], g = p[i + 1], bl = p[i + 2], mn = Math.min(r, g, bl), mx = Math.max(r, g, bl); return mn > 186 && mx - mn < 64; };
        const seen = new Uint8Array(w * h), st = [];
        for (let x = 0; x < w; x++) st.push(x, (h - 1) * w + x);
        for (let y = 0; y < h; y++) st.push(y * w, y * w + w - 1);
        (window.SHEET_HOLES && window.SHEET_HOLES[k] || []).forEach(([hx, hy]) => { if (hx >= x0 && hx < x1 && hy >= y0 && hy < y1) st.push((hy - y0) * w + (hx - x0)); });
        while (st.length) {
          const q = st.pop(); if (seen[q]) continue; seen[q] = 1;
          if (!bg(q)) continue;
          p[q * 4 + 3] = 0;
          const x = q % w, y = (q / w) | 0;
          if (x > 0) st.push(q - 1); if (x < w - 1) st.push(q + 1); if (y > 0) st.push(q - w); if (y < h - 1) st.push(q + w);
        }
        // ขอบสีอ่อนที่ติดพื้นหลัง → โปร่งครึ่งหนึ่ง กันขอบขาว
        for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
          const q = y * w + x, i = q * 4; if (!p[i + 3]) continue;
          if (Math.min(p[i], p[i + 1], p[i + 2]) > 170 && (!p[i - 1] || !p[i + 7] || !p[i - w * 4 + 3] || !p[i + w * 4 + 3])) p[i + 3] = 110;
        }
        // ตัดขอบว่างทิ้ง
        let mnx = w, mny = h, mxx = -1, mxy = -1;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (p[(y * w + x) * 4 + 3] > 0) { if (x < mnx) mnx = x; if (x > mxx) mxx = x; if (y < mny) mny = y; if (y > mxy) mxy = y; }
        const tw = mxx - mnx + 1, th = mxy - mny + 1;
        const t = document.createElement('canvas'); t.width = tw; t.height = th;
        t.getContext('2d').putImageData(d, -mnx, -mny, mnx, mny, tw, th);
        return new Promise(r => t.toBlob(bl => { out[k] = { url: URL.createObjectURL(bl), w: tw, h: th }; r(); }));
      });
      Promise.all(jobs).then(() => resolve(out), () => resolve(null));
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
};
