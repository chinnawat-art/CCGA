// 📍 หน้าลงเวลาด้วยมือถือ (เปิดจากปุ่มในบอทไลน์) — ปักหมุด GPS + ถ่ายหน้าสด + มือถือเทียบหน้าเป็นตัวเลข 128 ตัว
// ไม่ต้องล็อกอิน: ใช้รหัสในลิงก์ (?t=) ที่บอทให้ อายุ 10 นาที ใช้ได้ครั้งเดียว · ฐานข้อมูลเป็นคนตัดสินว่านับเลย/รอ HR ตรวจ
// 30/12/2569 เจ้าของสั่ง: ต้องเปิดตำแหน่งก่อนกล้องถึงเปิด · ส่งรูปจากไฟล์ไม่ได้ ต้องถ่ายสดเท่านั้น (ฐานข้อมูลก็ไม่รับ: attendance-step12)
// รูปไม่เก็บในมือถือ · กล้องปิดทันทีหลังถ่าย · ตำแหน่งขอเฉพาะตอนเปิดหน้านี้
(() => {
    const FACE = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15/';
    const qs = new URLSearchParams(location.search);
    const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    const API = (local && qs.get('api')) || ((window.SUPABASE_CONFIG && window.SUPABASE_CONFIG.URL) || '') + '/functions/v1/line-bot/clock';
    const TOKEN = (qs.get('t') || '').toLowerCase();
    const $ = id => document.getElementById(id);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const WHY = {
        far: 'อยู่นอกพื้นที่โรงงาน', gps: 'ตำแหน่งไม่ชัด', noplace: 'ยังไม่ได้ตั้งจุดลงเวลา', ref: 'หน้าที่ลงทะเบียนยังรอ HR ยืนยัน',
        face: 'ระบบไม่แน่ใจว่าเป็นหน้าคุณ', noface: 'หาหน้าในรูปไม่เจอ', nomodel: 'มือถือเทียบหน้าไม่ได้', nophoto: 'ส่งรูปไม่สำเร็จ', pin: 'ลงด้วยหมุดอย่างเดียว (ไม่ได้สแกนหน้า)'
    };

    let me = null, stream = null, best = null, watchId = null, open = false;   // open = ได้ตำแหน่งแล้ว ปลดล็อกกล้อง
    let shot = null;          // { b64, descr, mode }
    let models = null;        // Promise ของตัวเทียบหน้า
    let fails = 0, busy = false, offset = 0, selfUrl = '';

    function fail(msg) {
        stopCam(); stopGps();
        $('main').hidden = true; $('done').hidden = true;
        $('fail').hidden = false;
        $('fail').innerHTML = '<div class="line"><span class="ic">⚠️</span><span>' + esc(msg) + '</span></div>'
            + '<p class="small mut" style="margin:10px 0 0">กลับไปที่แชทบอท พิมพ์ <b>ลงเวลา</b> เพื่อขอลิงก์ใหม่ · ถ้ายังไม่ได้ ให้บอก HR</p>';
        $('sub').textContent = '';
    }
    async function call(body) {
        const res = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.assign({ t: TOKEN }, body)) });
        let j = null;
        try { j = await res.json(); } catch (e) { /* ข้าม */ }
        if (!j) throw new Error('ติดต่อระบบไม่ได้ (' + res.status + ') เช็คอินเทอร์เน็ตแล้วลองใหม่');
        return j;
    }

    // ───── นาฬิกา (ใช้เวลาเซิร์ฟเวอร์) ─────
    function tick() {
        const d = new Date(Date.now() + offset);
        $('now').textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
        if (me && me.expires) {
            const s = Math.max(0, Math.round((new Date(me.expires) - Date.now()) / 1000));
            $('left').textContent = s ? 'ลิงก์นี้ใช้ได้อีก ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' นาที' : 'ลิงก์หมดอายุแล้ว';
        }
    }

    // ───── ตำแหน่ง ─────
    const distM = (a, b, c, d) => {
        const r = x => x * Math.PI / 180, h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
        return Math.round(2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h))));
    };
    const km = m => m >= 1000 ? (m / 1000).toFixed(1) + ' กม.' : m + ' ม.';
    function showGps() {
        if (!best) return;
        const P = (me.places || []).map(p => ({ p, d: distM(p.lat, p.lng, best.lat, best.lng) })).sort((x, y) => x.d - y.d)[0];
        let ic = '✅', tx;
        if (!P) { ic = '⚠️'; tx = 'ยังไม่ได้ตั้งจุดลงเวลา — ลงได้ แต่ต้องรอ HR ตรวจ'; }
        else if (P.d > P.p.radius + Math.min(best.acc, 50)) { ic = '⚠️'; tx = 'อยู่ห่าง ' + esc(P.p.name) + ' ' + km(P.d) + ' — ลงได้ แต่ต้องรอ HR ตรวจ'; }
        else if (best.acc > 200) { ic = '⚠️'; tx = 'ตำแหน่งยังไม่ชัด (คลาดได้ ' + km(Math.round(best.acc)) + ') — ลงได้ แต่ต้องรอ HR ตรวจ · ลองออกไปที่โล่ง หรือเปิด "ตำแหน่งแม่นยำ / Precise" ในตั้งค่ามือถือ'; }
        else tx = 'อยู่ที่ ' + esc(P.p.name) + ' (ห่าง ' + km(P.d) + ')';
        $('gpsIc').textContent = ic; $('gpsTx').innerHTML = tx;
    }
    // วิธีเปิดสิทธิ์ตำแหน่ง ตามเครื่องและแอปที่เปิดหน้านี้อยู่
    const UA = navigator.userAgent, inLine = / Line\//i.test(UA);
    const isIOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1), isAndroid = /Android/.test(UA);
    function howTo() {
        const app = inLine ? 'LINE' : /CriOS|Chrome/.test(UA) ? 'Chrome' : isIOS ? 'เว็บไซต์ Safari' : 'เบราว์เซอร์';
        const li = isIOS ? ['เปิด <b>ตั้งค่า</b> ของไอโฟน → <b>ความเป็นส่วนตัวและความปลอดภัย</b> → <b>บริการหาตำแหน่งที่ตั้ง</b> → เปิดสวิตช์',
                            'เลื่อนลงแตะ <b>' + app + '</b> → เลือก <b>ขณะใช้แอป</b> และเปิด <b>ตำแหน่งที่ตั้งแม่นยำ</b>']
            : isAndroid ? ['ปัดแถบบนสุดของจอลง → กด <b>ตำแหน่ง / Location</b> ให้ติด',
                           inLine ? 'เปิด <b>ตั้งค่า</b> มือถือ → <b>แอป</b> → <b>LINE</b> → <b>สิทธิ์</b> → <b>ตำแหน่ง</b> → <b>อนุญาต</b>'
                                  : 'แตะรูปเล็ก ๆ <b>หน้าชื่อเว็บ</b> ด้านบนจอ → <b>สิทธิ์ / Permissions</b> → <b>ตำแหน่ง</b> → <b>อนุญาต</b>']
            : ['เปิดตำแหน่ง (Location) ของเครื่อง', 'แตะรูปเล็ก ๆ หน้าชื่อเว็บ → อนุญาตตำแหน่ง'];
        return '<ol>' + li.concat('กลับมาหน้านี้ กด <b>🔄 เปิดแล้ว ลองใหม่</b> แล้วกด <b>อนุญาต</b>').map(x => '<li>' + x + '</li>').join('') + '</ol>';
    }
    // ไม่ได้ตำแหน่ง: บอกเหตุผล + วิธีแก้ · กล้องยังล็อกอยู่
    let denied = false;
    function gpsStuck(ic, tx, how) {
        if (best) return;
        denied = how;
        $('gpsIc').textContent = ic; $('gpsTx').innerHTML = tx;
        $('gpsHow').hidden = !how; if (how) $('gpsHow').innerHTML = howTo();
        $('gpsRetry').hidden = false; $('gpsRetry').textContent = how ? '🔄 เปิดแล้ว ลองใหม่' : '🔄 หาตำแหน่งใหม่';
        $('gpsExt').hidden = !inLine; $('gpsHelp').hidden = false;
    }
    // ได้ตำแหน่งครั้งแรก → ปลดล็อก แล้วเปิดกล้องให้เอง
    function unlock() {
        for (const id of ['gpsHow', 'gpsRetry', 'gpsExt', 'gpsHelp', 'lock']) $(id).hidden = true;
        if (open) return;
        open = true; $('shoot').hidden = false;
        startCam();
    }
    function startGps(rough) {
        if (!navigator.geolocation) return gpsStuck('❌', 'เปิดหาตำแหน่งในหน้านี้ไม่ได้ — ลองเปิดใน Chrome หรือ Safari', false);
        stopGps();
        if (!best) {
            for (const id of ['gpsHow', 'gpsRetry', 'gpsExt', 'gpsHelp']) $(id).hidden = true;
            $('gpsIc').textContent = '⏳'; $('gpsTx').innerHTML = rough ? 'สัญญาณในอาคารอ่อน กำลังหาตำแหน่งอีกวิธี...' : 'กำลังหาตำแหน่ง... ถ้ามือถือถาม ให้กด <b>"อนุญาต"</b>';
        }
        const started = Date.now();
        watchId = navigator.geolocation.watchPosition(p => {
            const c = { lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy || 9999) };
            if (!best || c.acc <= best.acc || Date.now() - best.at > 30000) best = Object.assign(c, { at: Date.now() });
            showGps(); unlock();
            if (best.acc <= 25 || Date.now() - started > 60000) stopGps();
        }, e => {
            if (best) return;
            if (e.code === 1) { stopGps(); return gpsStuck('❌', '<b class="bad">ยังไม่ได้เปิดสิทธิ์ตำแหน่ง</b> — ทำตามนี้ก่อน ถึงจะถ่ายรูปลงเวลาได้', true); }
            // หาด้วย GPS ไม่เจอ (อยู่ในอาคาร) → ลองหาจากไวไฟ/เสาสัญญาณอีกรอบ ก่อนบอกว่าไม่ได้
            if (!rough) return startGps(true);
            gpsStuck('⚠️', 'ยังหาตำแหน่งไม่ได้ — เช็คว่าเปิด "ตำแหน่ง / Location" ในมือถือแล้ว ลองออกไปที่โล่ง แล้วกดหาใหม่', false);
        }, rough ? { enableHighAccuracy: false, maximumAge: 60000, timeout: 20000 } : { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    }
    // เคยกดไม่อนุญาต: มือถือไม่ถามซ้ำในหน้าเดิม ต้องโหลดหน้าใหม่ (ลิงก์เดิมยังใช้ได้จนหมดเวลา)
    function retryGps() { if (denied) location.replace(selfUrl); else startGps(); }
    function stopGps() { if (watchId != null) { navigator.geolocation.clearWatch(watchId); watchId = null; } }

    // ───── ตัวเทียบหน้า (โหลดครั้งแรก ~8 MB แล้วมือถือจำไว้) ─────
    function loadModels() {
        if (models) return models;
        models = new Promise((ok, no) => {
            const s = document.createElement('script');
            s.src = FACE + 'dist/face-api.js';
            s.onload = async () => {
                try {
                    const M = FACE + 'model/';
                    await Promise.all([faceapi.nets.tinyFaceDetector.loadFromUri(M), faceapi.nets.faceLandmark68Net.loadFromUri(M), faceapi.nets.faceRecognitionNet.loadFromUri(M)]);
                    ok(faceapi);
                } catch (e) { no(e); }
            };
            s.onerror = () => no(new Error('โหลดตัวเทียบหน้าไม่ได้'));
            document.head.appendChild(s);
        });
        models.then(() => { $('modelTx').textContent = '✅ ตัวเทียบหน้าพร้อม'; },
                    () => { $('modelTx').textContent = '⚠️ มือถือนี้โหลดตัวเทียบหน้าไม่ได้ — ยังลงเวลาได้ แต่ต้องรอ HR ดูรูป'; });
        return models;
    }
    const withTimeout = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('ช้าเกินไป')), ms))]);
    // หาหน้าที่ใหญ่สุดในรูป → ตัวเลข 128 ตัว (null = หาหน้าไม่เจอ)
    async function faceOf(canvas) {
        const api = await withTimeout(loadModels(), 60000);
        const all = await withTimeout(api.detectAllFaces(canvas, new api.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.5 })).withFaceLandmarks().withFaceDescriptors(), 30000);
        if (!all.length) return null;
        all.sort((a, b) => b.detection.box.area - a.detection.box.area);
        return Array.from(all[0].descriptor, v => Math.round(v * 1e5) / 1e5);
    }

    // ───── กล้อง ─────
    async function startCam() {
        $('noCam').hidden = true;
        try {
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nocam');
            stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 960 } }, audio: false });
            $('video').srcObject = stream; await $('video').play().catch(() => {});
            $('camMsg').textContent = 'ให้หน้าอยู่ในวงรี แล้วกดถ่าย'; $('snap').disabled = false;
        } catch (e) {
            $('cam').hidden = true; $('modelTx').hidden = true; $('snap').hidden = true; $('noCam').hidden = false;
            $('noCamTx').innerHTML = (e && e.name === 'NotAllowedError' ? 'ไม่ได้อนุญาตกล้อง' : 'เปิดกล้องในหน้านี้ไม่ได้')
                + ' — อนุญาตกล้องแล้วกด <b>🔄 ลองใหม่</b> หรือกด <b>🌐 เปิดใน Chrome / Safari</b> · ยังไม่ได้ กด <b>📍 ลงเวลาด้วยหมุดอย่างเดียว</b> ด้านล่าง';
        }
    }
    function stopCam() { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } }
    function toCanvas(src, w, h, max) {
        const k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas');
        c.width = Math.round(w * k); c.height = Math.round(h * k);
        c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
        return c;
    }
    // วาดรูปลงกระดาษก่อน แล้วค่อยปิดกล้อง (ปิดก่อน = ได้รูปดำ)
    async function process(src, w, h) {
        $('snap').disabled = true; $('camMsg').textContent = 'กำลังเทียบหน้า...';
        const big = toCanvas(src, w, h, 640), small = toCanvas(src, w, h, 480);
        stopCam();
        const b64 = small.toDataURL('image/jpeg', 0.75).split(',')[1];
        $('shot').src = small.toDataURL('image/jpeg', 0.75); $('shot').hidden = false; $('video').hidden = true; $('oval').hidden = true;
        let descr = null, m = 'live';
        try { descr = await faceOf(big); if (!descr) m = 'noface'; }
        catch (e) { m = 'nomodel'; }
        shot = { b64, descr, mode: m };
        if (!descr && m === 'noface') {
            fails++;
            $('camMsg').textContent = '';
            $('after').hidden = false; $('snap').hidden = true;
            $('send').textContent = fails >= 2 ? '📨 ส่งให้ HR ตรวจแทน' : '✅ ส่งลงเวลา';
            $('send').hidden = fails < 2;
            $('modelTx').innerHTML = '<span class="bad">❌ หาหน้าในรูปไม่เจอ — ถ่ายใหม่ หน้าตรง ที่สว่าง ไม่ย้อนแสง</span><br>สแกนไม่ได้จริง ๆ กด <b>📍 ลงเวลาด้วยหมุดอย่างเดียว</b> ด้านล่าง';
            return;
        }
        $('camMsg').textContent = descr ? 'เจอหน้าแล้ว ✅' : '';
        if (!descr) $('modelTx').innerHTML = '<span class="warn">⚠️ เทียบหน้าในมือถือนี้ไม่ได้ — ส่งได้ แต่ต้องรอ HR ดูรูป</span>';
        $('after').hidden = false; $('snap').hidden = true; $('send').hidden = false; $('send').textContent = '✅ ส่งลงเวลา';
    }
    async function snap() {
        const v = $('video');
        if (!v.videoWidth || !best) return;
        await process(v, v.videoWidth, v.videoHeight);
    }
    function again() {
        shot = null; $('after').hidden = true; $('snap').hidden = false; $('shot').hidden = true; $('video').hidden = false; $('oval').hidden = false;
        $('modelTx').textContent = ''; loadModels().then(() => { $('modelTx').textContent = '✅ ตัวเทียบหน้าพร้อม'; }, () => {});
        startCam();
    }

    // ───── ส่ง ─────
    function device() {
        try { let d = localStorage.getItem('ccga_clock_dev'); if (!d) { d = Math.random().toString(36).slice(2, 12); localStorage.setItem('ccga_clock_dev', d); } return d; }
        catch (e) { return null; }
    }
    function send() {
        if (busy || !shot) return;
        if (!best) return alert('ต้องเปิดตำแหน่งก่อน ถึงจะลงเวลาได้');
        return submit({ descr: shot.descr, mode: shot.mode, photo: shot.b64 }, $('send'));
    }
    // สแกนหน้าไม่ได้ → ลงด้วยหมุดอย่างเดียว (ต้องมีตำแหน่ง · ไม่ส่งรูป/หน้า)
    function pinOnly() {
        if (busy) return;
        if (!best) return alert('ต้องเปิดตำแหน่งก่อน ถึงจะลงเวลาได้');
        if (!confirm(me.pin_ok ? 'ลงเวลาด้วยหมุดอย่างเดียว (ไม่สแกนหน้า)?\nอยู่ในพื้นที่โรงงาน = นับเลย' : 'ลงเวลาด้วยหมุดอย่างเดียว (ไม่สแกนหน้า)?\nเวลานี้ต้องรอ HR ตรวจก่อนนับ')) return;
        return submit({ descr: null, mode: 'pin', photo: null }, $('pin'));
    }
    async function submit(x, btn) {
        const label = btn.textContent;
        busy = true; btn.disabled = true; btn.textContent = 'กำลังส่ง...';
        try {
            const r = await call(Object.assign({ action: 'punch', lat: best.lat, lng: best.lng, acc: best.acc, device: device() }, x));
            if (r.error) return fail(r.error);
            stopGps(); stopCam();
            $('main').hidden = true; $('done').hidden = false;
            const why = (r.why || []).map(w => '• ' + (WHY[w] || w)).join('<br>');
            $('done').innerHTML = r.status === 'ok'
                ? '<div class="card big"><div class="ic">✅</div><b class="ok">ลงเวลา ' + esc(r.time) + ' แล้ว</b><div>' + esc(me.name) + (r.place ? ' · ' + esc(r.place) : '') + '</div>' + ((r.why || []).includes('pin') ? '<div class="small mut">📍 ลงด้วยหมุด</div>' : '') + '</div>'
                : '<div class="card big"><div class="ic">⏳</div><b class="warn">บันทึก ' + esc(r.time) + ' แล้ว — รอ HR ตรวจ</b><div class="small" style="text-align:left;margin-top:8px">' + why + '</div>'
                  + (r.first ? '<p class="small" style="text-align:left">🆕 รูปนี้เป็นหน้าที่ลงทะเบียนของคุณ เมื่อ HR กดยืนยัน เวลานี้จะนับให้เอง</p>' : '<p class="small mut">HR ' + ((r.why || []).includes('pin') ? 'ตรวจ' : 'ดูรูป') + 'แล้วกดนับให้ ไม่ต้องทำอะไรเพิ่ม</p>') + '</div>';
            $('done').innerHTML += '<p class="sub" style="text-align:center">ปิดหน้านี้ได้เลย · ลงเวลาครั้งต่อไป พิมพ์ <b>ลงเวลา</b> กับบอทใหม่</p>';
            $('sub').textContent = '';
        } catch (e) {
            btn.disabled = false; btn.textContent = btn.id === 'send' ? '🔄 ลองส่งอีกครั้ง' : label;
            alert('❌ ' + e.message);
        } finally { busy = false; }
    }

    // ───── เริ่ม ─────
    async function start() {
        if (!/^[0-9a-f]{64}$/.test(TOKEN)) return fail('เปิดหน้านี้จากปุ่มในบอทไลน์เท่านั้น');
        if (!API || API.startsWith('/')) return fail('ตั้งค่าระบบไม่ครบ');
        // เอารหัสออกจากแถบที่อยู่ กันแคปหน้าจอแล้วคนอื่นเอาไปใช้ (ยังจำไว้ในหน้านี้)
        selfUrl = location.pathname + location.search;
        try { history.replaceState(null, '', location.pathname); } catch (e) { /* ข้าม */ }
        const extUrl = location.origin + location.pathname + '?t=' + TOKEN + '&openExternalBrowser=1';
        document.querySelectorAll('.ext').forEach(x => { x.href = extUrl; });
        let r;
        try { r = await call({ action: 'begin' }); } catch (e) { return fail(e.message); }
        if (r.error) return fail(r.error);
        me = r;
        if (r.now) { const [h, m] = r.now.split(':').map(Number), d = new Date(); d.setHours(h, m, d.getSeconds(), 0); offset = d - Date.now(); if (Math.abs(offset) > 12 * 3600e3) offset = 0; }
        $('who').textContent = '📍 ลงเวลา — ' + r.name;
        $('sub').textContent = 'เวลาที่บันทึกใช้นาฬิกาของระบบ ไม่ใช่นาฬิกามือถือ';
        $('firstBox').hidden = r.ref !== 'none';
        $('pinTx').textContent = r.pin_ok ? 'ใช้เมื่อสแกนหน้าไม่ได้ · อยู่ในพื้นที่โรงงาน = นับเลย' : 'ใช้เมื่อสแกนหน้าไม่ได้ · เวลาจะรอ HR ตรวจก่อนนับ';
        $('today').innerHTML = (r.today || []).length ? 'วันนี้ลงแล้ว: ' + r.today.map(x => '<span>' + esc(x.t) + (x.status === 'wait' ? ' ⏳' : x.status === 'no' ? ' ✖' : '') + '</span>').join('') : '';
        $('main').hidden = false;
        tick(); setInterval(tick, 1000);
        startGps(); loadModels();   // กล้องเปิดเองเมื่อได้ตำแหน่งแล้ว (unlock)
        // เปิดสิทธิ์ในตั้งค่าแล้วกลับมา → หาให้เองโดยไม่ต้องกด
        try { navigator.permissions.query({ name: 'geolocation' }).then(s => { s.onchange = () => { if (!best && s.state === 'granted') startGps(); }; }, () => {}); } catch (e) { /* ข้าม */ }
    }

    $('snap').addEventListener('click', snap);
    $('again').addEventListener('click', again);
    $('send').addEventListener('click', send);
    $('pin').addEventListener('click', pinOnly);
    $('gpsRetry').addEventListener('click', retryGps);
    $('camRetry').addEventListener('click', () => location.replace(selfUrl));
    document.addEventListener('visibilitychange', () => { if (!document.hidden && me && !best && $('fail').hidden) startGps(); if (document.hidden && stream && !shot) { stopCam(); $('snap').disabled = true; $('camMsg').textContent = 'กล้องปิดแล้ว — กดถ่ายใหม่'; $('snap').hidden = true; $('after').hidden = false; $('send').hidden = true; } });
    start();
})();
