// หมวดที่แยกออกจาก "อะไหล่" (เจ้าของสั่ง 23/12/2569) — กติกาชุดเดียว ใช้ร่วมกัน 2 หน้า: 📦 จัดการสต็อก · 📋 ตรวจนับสต็อก
//   วัสดุแพ็ก · สกรู/รีเวท · ซิลิโคน/กาว · ยาง/สักหลาด/อื่น ๆ
//   ในฐานข้อมูลยังเป็นหมวด general เหมือนเดิม (หน้าเบิก/ต้นทุน/มูลค่า ไม่กระทบ) — แยกเฉพาะการแสดงผล
(function () {
    'use strict';
    const GROUPS = {
        pack:   { icon: '📦', label: 'วัสดุแพ็ก' },
        screw:  { icon: '🪛', label: 'สกรู/รีเวท' },
        seal:   { icon: '🧴', label: 'ซิลิโคน/กาว' },
        rubber: { icon: '🧵', label: 'ยาง/อื่น ๆ' }
    };
    // ของที่หน้า 🔩 แท็บ 🧵 ใช้เบิกให้แผนก — รหัสขึ้นต้น CON- รู้ได้เองอยู่แล้ว อันนี้เผื่อของเดิมที่ถูกเอาไปผูก
    let linked = new Set();
    async function load(db) {
        try {
            const { data, error } = await db.from('consumable_items').select('item_id');
            if (error) throw error;
            linked = new Set((data || []).map(r => r.item_id));
        } catch (e) {
            console.warn('อ่านรายการของเบิกให้แผนกไม่ได้ — แยกหมวดจากรหัสอย่างเดียว', e);
        }
    }

    // คืน 'pack' | 'screw' | 'seal' | 'rubber' | 'general' (อะไหล่) หรือหมวดเดิมของวัสดุ (glass / aluminum / bar / steel)
    function groupOf(row) {
        const cat = row.category === 'tools' ? 'general' : row.category;
        if (cat !== 'general') return cat;
        const code = String(row.product_code || '').toUpperCase();
        if (code.startsWith('PK-')) return 'pack';
        if (!code.startsWith('CON-') && !linked.has(row.item_id || row.id)) return 'general';
        if (/^CON-(SCR|RIVET)/.test(code)) return 'screw';
        if (/^CON-(SIL|ACR|PU)/.test(code)) return 'seal';
        if (/^CON-(RUB|PILE|NET)/.test(code)) return 'rubber';
        // ของที่ฝ่ายสต็อกเพิ่มเองด้วยปุ่ม ➕ ได้รหัสสุ่ม → ดูจากชื่อ (ตัดช่องว่างก่อน เพราะบิลชอบเขียน "รี เวท")
        const name = String(row.product_name || '').replace(/\s+/g, '').toLowerCase();
        if (/สกรู|สกรุ|น็อต|น๊อต|นอต|รีเวท|รีเว็ท|ตะปู|พุก|screw|rivet/.test(name)) return 'screw';
        if (/ซิลิโคน|สิลิโคน|ซิลิโคล|อะคริลิ|อคริลิ|ซีลแลน|ซีลเลน|ซิลแลน|ยาแนว|กาว|silicon|sealant|acrylic/.test(name) && !/เทป/.test(name)) return 'seal';
        return 'rubber';
    }

    window.StockGroups = { GROUPS, load, groupOf, linkedIds: () => [...linked] };
})();
