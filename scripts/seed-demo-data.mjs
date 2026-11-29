// Demo only: tạo dữ liệu mẫu cho trang Tổng quan (biểu đồ, KPI, đơn hàng, khách hàng, sản phẩm được hỏi) và Hộp thoại (hội thoại, nhu cầu, ảnh AI gửi).
// Chạy: npm run db:seed-demo      | Xóa sạch dữ liệu demo: node scripts/seed-demo-data.mjs --remove
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { deflateSync } from 'node:zlib';
import pg from 'pg';

createRequire(import.meta.url)('@next/env').loadEnvConfig(process.cwd());
const removeOnly = process.argv.includes('--remove');
const pageId = process.env.PAGE_ID?.trim();
const dbUrl = process.env.DATABASE_URL?.trim();
if (!pageId || !dbUrl) {
  console.error('Thiếu PAGE_ID hoặc DATABASE_URL trong .env.local');
  process.exit(1);
}

/** Tạo một ảnh PNG 96x96 hợp lệ (màu san hô ấm + viền kem) làm ảnh dự phòng nếu shop chưa tải ảnh sản phẩm nào. */
function buildDemoProductPng() {
  const width = 96, height = 96;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const i = row + 1 + x * 4;
      const border = x < 6 || y < 6 || x >= width - 6 || y >= height - 6;
      const stripe = (x + y) % 24 < 4;
      raw[i] = border ? 250 : stripe ? 243 : 224;
      raw[i + 1] = border ? 245 : stripe ? 168 : 114;
      raw[i + 2] = border ? 238 : stripe ? 142 : 84;
      raw[i + 3] = 255;
    }
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const t = Buffer.from(type);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const DEMO_PSIDS = ['990000000001', '990000000002', '990000000003', '990000000004', '990000000005', '990000000006', '990000000007'];
const DAY = 86_400_000;
const HOUR = 3_600_000;
const MIN = 60_000;
const now = Date.now();
const at = (daysAgo, hoursAgo = 0, minsAgo = 0) => now - daysAgo * DAY - hoursAgo * HOUR - minsAgo * MIN;
const hashInbound = (msgs) => createHash('sha256').update(JSON.stringify(msgs.filter((m) => m.direction === 'in').map((m) => [m.id, m.text]))).digest('hex');

const pool = new pg.Pool({ connectionString: dbUrl, max: 1 });
const client = await pool.connect();

try {
  await client.query('BEGIN');
  const convIds = DEMO_PSIDS.map((psid) => JSON.stringify([pageId, psid]));
  await client.query('DELETE FROM messenger_ai_jobs WHERE page_id=$1 AND conversation_id=ANY($2::text[])', [pageId, convIds]);
  await client.query('DELETE FROM messenger_analysis_history WHERE page_id=$1 AND conversation_id=ANY($2::text[])', [pageId, convIds]);
  await client.query('DELETE FROM messenger_outbound_requests WHERE page_id=$1 AND psid=ANY($2::text[])', [pageId, DEMO_PSIDS]);
  await client.query('DELETE FROM messenger_messages WHERE page_id=$1 AND conversation_id=ANY($2::text[])', [pageId, convIds]);
  await client.query('DELETE FROM messenger_conversations WHERE page_id=$1 AND id=ANY($2::text[])', [pageId, convIds]);
  await client.query('DELETE FROM messenger_customers WHERE page_id=$1 AND psid=ANY($2::text[])', [pageId, DEMO_PSIDS]);
  await client.query("DELETE FROM messenger_orders WHERE page_id=$1 AND id LIKE 'DH-DEMO-%'", [pageId]);
  await client.query("DELETE FROM live_sessions WHERE page_id=$1 AND id LIKE 'demo-live-%'", [pageId]);
  await client.query("DELETE FROM shop_product_images WHERE page_id=$1 AND id='demo-product-img-1'", [pageId]);

  if (!removeOnly) {
    // Ưu tiên ảnh thật đã tải lên cho Áo Sơ Mi Dài Tay Premium Poplin (cm-sm006) hoặc sản phẩm bất kỳ; chưa có thì tạo ảnh PNG mẫu.
    const realImg = (await client.query(
      `SELECT id FROM shop_product_images WHERE page_id=$1 ORDER BY (product_id='cm-sm006') DESC, created_at LIMIT 1`,
      [pageId],
    )).rows[0];
    let chatImageId = realImg?.id;
    if (!chatImageId) {
      chatImageId = 'demo-product-img-1';
      await client.query(
        `INSERT INTO shop_product_images(id,page_id,product_id,mime,data,created_at) VALUES($1,$2,'demo-p-1','image/png',$3,$4)`,
        [chatImageId, pageId, buildDemoProductPng(), now - 10 * DAY],
      );
    }

    const threads = [
      {
        psid: '990000000001', name: 'Nguyễn Minh Anh', first: 'Minh Anh', last: 'Nguyễn',
        needs: 'Áo thun nam Cotton Compact (TSZ923) size L, Quần Jeans Nam siêu nhẹ (JEZ867) size 30', needsSource: 'ai',
        personality: 'Thân thiện, hỏi nhanh trọng tâm về size và chất liệu.',
        analysis: { sentiment: 'positive', emotion: 'happy', priority: 'normal', priorityScore: 40, needsHuman: false, canAutoReply: true,
          reason: 'Khách quen hỏi thêm size áo thun TSZ923.', reply: 'Dạ Áo thun nam Cotton Compact (TSZ923) bên shop đang còn đủ size M và L ạ. Chị lấy thêm size L nhé?' },
        messages: [
          { id: 'demo-msg-101', direction: 'in', at: at(6, 3), text: 'Shop ơi Áo thun nam Cotton Compact (TSZ923) còn size L không ạ?' },
          { id: 'demo-msg-102', direction: 'out', at: at(6, 2, 50), text: 'Dạ còn bạn nha, áo Cotton Compact co giãn thoáng mát, giá 199.000đ ạ.' },
          { id: 'demo-msg-103', direction: 'in', at: at(0, 0, 18), text: 'Cho mình đặt thêm 1 áo TSZ923 size L và xem thêm Quần Jeans Nam siêu nhẹ (JEZ867) nha' },
        ],
      },
      {
        psid: '990000000002', name: 'Trần Quốc Bảo', first: 'Quốc Bảo', last: 'Trần',
        needs: 'Khách cần kiểm tra vận đơn Áo Sơ Mi Dài Tay Premium Poplin (SM006) gấp trước 17h hôm nay', needsSource: 'staff',
        personality: 'Cẩn thận về thời gian giao hàng, cần phản hồi rõ ràng.',
        analysis: { sentiment: 'negative', emotion: 'angry', priority: 'high', priorityScore: 95, needsHuman: true, canAutoReply: false,
          reason: 'Khách phản ánh giao trễ và cần kiểm tra vận đơn trực tiếp.', reply: 'Shop xin lỗi vì sự bất tiện này. Bạn gửi mã đơn để nhân viên kiểm tra vận đơn và hỗ trợ ngay nhé.' },
        messages: [
          { id: 'demo-msg-201', direction: 'in', at: at(5, 4), text: 'Đơn Áo Sơ Mi Dài Tay Premium Poplin (SM006) hôm qua đặt giao nhanh mà nay chưa thấy shipper gọi?' },
          { id: 'demo-msg-202', direction: 'out', at: at(5, 3, 45), text: 'Dạ shop đang liên hệ đơn vị vận chuyển kiểm tra cho anh ngay ạ.' },
          { id: 'demo-msg-203', direction: 'in', at: at(0, 0, 8), text: 'Gấp lắm rồi, trước 17h hôm nay mình cần nhận áo SM006!' },
        ],
      },
      {
        psid: '990000000003', name: 'Lê Thảo Vy', first: 'Thảo Vy', last: 'Lê',
        needs: 'Xem ảnh Áo Sơ Mi Dài Tay Premium Poplin (SM006) size M, quan tâm thêm TSZ923', needsSource: 'ai',
        personality: 'Thích xem ảnh thật trước khi chốt đơn.',
        analysis: { sentiment: 'positive', emotion: 'happy', priority: 'normal', priorityScore: 40, needsHuman: false, canAutoReply: true,
          reason: 'Khách xin xem ảnh và thông tin sản phẩm.', reply: 'Dạ Áo Sơ Mi Dài Tay Premium Poplin (SM006) form regular fit dễ mặc, cao 1m60 mặc vừa đẹp size M đó chị.' },
        messages: [
          { id: 'demo-msg-301', direction: 'in', at: at(4, 2), text: 'Shop cho mình xem ảnh thật Áo Sơ Mi Dài Tay Premium Poplin mã SM006 size M nha' },
          { id: 'demo-msg-302', direction: 'out', at: at(4, 1, 55), text: 'Dạ shop gửi chị ảnh mẫu Áo Sơ Mi Dài Tay Premium Poplin (SM006) ạ. Mẫu này còn size M đó chị.' },
          { id: 'demo-msg-303', direction: 'out', at: at(4, 1, 54), text: '', attachments: [{ type: 'image', url: `/api/product-images/${chatImageId}` }] },
          { id: 'demo-msg-304', direction: 'in', at: at(0, 1, 20), text: 'Áo đẹp quá, bên mình có thêm Áo thun nam Cotton Compact (TSZ923) màu trắng không?' },
        ],
      },
      {
        psid: '990000000004', name: 'Phạm Hoàng Nam', first: 'Hoàng Nam', last: 'Phạm',
        needs: 'Áo Khoác Nam có mũ Daily Wear (JKZ933) size XL, giao Quận 7', needsSource: 'ai',
        personality: 'Trao đổi ngắn gọn, rõ nhu cầu.',
        analysis: { sentiment: 'neutral', emotion: 'neutral', priority: 'normal', priorityScore: 40, needsHuman: false, canAutoReply: true,
          reason: 'Khách hỏi phí ship nội thành.', reply: 'Dạ nội thành Quận 7 phí ship đồng giá 25.000đ, miễn ship cho đơn từ 500.000đ ạ.' },
        messages: [
          { id: 'demo-msg-401', direction: 'in', at: at(3, 5), text: 'Áo Khoác Nam có mũ Daily Wear (JKZ933) có size XL không shop? Ship Quận 7 bao nhiêu?' },
          { id: 'demo-msg-402', direction: 'out', at: at(3, 4, 50), text: 'Dạ có size XL ạ, ship Quận 7 25k nhận trong 1-2 ngày anh nhé.' },
        ],
      },
      {
        psid: '990000000005', name: 'Vũ Ngọc Hân', first: 'Ngọc Hân', last: 'Vũ',
        needs: 'Đặt 5 Áo Polo Nam Pique Cotton (PLZ958) làm đồng phục', needsSource: 'staff',
        personality: 'Khách mua lại nhiều lần, quan tâm chiết khấu số lượng.',
        analysis: { sentiment: 'positive', emotion: 'happy', priority: 'normal', priorityScore: 40, needsHuman: false, canAutoReply: true,
          reason: 'Khách cảm ơn sau khi được tư vấn.', reply: 'Dạ shop cảm ơn chị Hân nhiều ạ!' },
        messages: [
          { id: 'demo-msg-501', direction: 'in', at: at(2, 6), text: 'Mình lấy thêm 5 Áo Polo Nam Pique Cotton (PLZ958) làm đồng phục, tính giá tốt cho khách quen nhé' },
          { id: 'demo-msg-502', direction: 'out', at: at(2, 5, 45), text: 'Dạ từ 5 áo PLZ958 bên em ưu đãi còn 225.000đ/áo ạ, em lên đơn luôn cho chị nha.' },
        ],
      },
      {
        psid: '990000000006', name: 'Đỗ Gia Huy', first: 'Gia Huy', last: 'Đỗ',
        needs: 'Quần Jeans Nam siêu nhẹ (JEZ867) size 31', needsSource: 'ai',
        personality: 'Hay hỏi kỹ bảng thông số vòng eo.',
        analysis: { sentiment: 'negative', emotion: 'worried', priority: 'normal', priorityScore: 45, needsHuman: false, canAutoReply: true,
          reason: 'Khách lo lắng form quần mua online không vừa.', reply: 'Dạ Quần Jeans Nam siêu nhẹ size 31 vừa cho vòng eo 80-82cm, nặng khoảng 64-68kg anh nhé, bên em hỗ trợ đổi size miễn phí nếu chưa vừa ạ.' },
        messages: [
          { id: 'demo-msg-601', direction: 'in', at: at(1, 3), text: 'Quần Jeans Nam siêu nhẹ (JEZ867) cao 1m72 nặng 66kg mặc size 31 vừa không shop? Mình hơi ngại mua online sợ chật.' },
          { id: 'demo-msg-602', direction: 'out', at: at(1, 2, 50), text: 'Dạ vừa đẹp size 31 luôn anh nhé, form slim co giãn nhẹ mặc rất thoải mái và shop hỗ trợ đổi size ạ.' },
        ],
      },
      {
        psid: '990000000007', name: 'Bùi Khánh Linh', first: 'Khánh Linh', last: 'Bùi',
        needs: 'Tìm hiểu Áo thun nam Cotton Compact (TSZ923) và Áo Polo Nam Pique Cotton (PLZ958)', needsSource: 'ai',
        personality: 'Khách mới nhắn lần đầu, đang cân nhắc chất vải.',
        analysis: { sentiment: 'neutral', emotion: 'worried', priority: 'normal', priorityScore: 40, needsHuman: false, canAutoReply: true,
          reason: 'Khách băn khoăn chất vải có bị xù lông không.', reply: 'Dạ cả Áo thun nam Cotton Compact (TSZ923) và Áo Polo Nam Pique Cotton (PLZ958) đều dệt cotton dày dặn, giặt máy không xù lông ạ.' },
        messages: [
          { id: 'demo-msg-701', direction: 'in', at: at(0, 2, 10), text: 'Áo thun nam Cotton Compact TSZ923 và Áo Polo Nam Pique Cotton PLZ958 giặt máy có bị xù lông không shop?' },
        ],
      },
    ];

    for (const t of threads) {
      const key = JSON.stringify([pageId, t.psid]);
      const createdAt = t.messages[0].at;
      const lastIn = Math.max(...t.messages.filter((m) => m.direction === 'in').map((m) => m.at));
      const outs = t.messages.filter((m) => m.direction === 'out').map((m) => m.at);
      const lastOut = outs.length ? Math.max(...outs) : null;
      const lastMsg = Math.max(lastIn, lastOut ?? 0);

      await client.query(`INSERT INTO messenger_customers
        (id,page_id,psid,created_at,display_name,first_name,last_name,profile_status,profile_refreshed_at,needs,needs_source,needs_updated_at,needs_source_hash)
        VALUES($1,$2,$3,$4,$5,$6,$7,'ready',$8,$9,$10,$8,$11)`,
      [key, pageId, t.psid, createdAt, t.name, t.first, t.last, now, t.needs, t.needsSource, hashInbound(t.messages)]);

      await client.query(`INSERT INTO messenger_conversations
        (id,customer_id,page_id,created_at,last_message_at,last_in_at,last_out_at,personality_summary)
        VALUES($1,$1,$2,$3,$4,$5,$6,$7)`,
      [key, pageId, createdAt, lastMsg, lastIn, lastOut, t.personality]);

      for (const m of t.messages) {
        await client.query(`INSERT INTO messenger_messages
          (page_id,message_id,conversation_id,direction,sent_at,received_at,text,attachments_json)
          VALUES($1,$2,$3,$4,$5,$5,$6,$7::jsonb)`,
        [pageId, m.id, key, m.direction, m.at, m.text, JSON.stringify(m.attachments ?? [])]);
      }

      const latestIn = [...t.messages].reverse().find((m) => m.direction === 'in');
      if (latestIn) {
        await client.query(`INSERT INTO messenger_analysis_history
          (page_id,message_id,conversation_id,analysis,reply,model,source_summary,analyzed_at)
          VALUES($1,$2,$3,$4::jsonb,$5,'demo-seed','Dữ liệu mẫu',$6)`,
        [pageId, latestIn.id, key, JSON.stringify({
          sentiment: t.analysis.sentiment, emotion: t.analysis.emotion, priority: t.analysis.priority,
          priorityScore: t.analysis.priorityScore, reason: t.analysis.reason, needsHuman: t.analysis.needsHuman,
          canAutoReply: t.analysis.canAutoReply,
        }), t.analysis.reply, now]);
      }
    }

    // Đơn hàng Messenger mẫu gắn đúng tên/SKU sản phẩm của shop (is_mock=true).
    const mockOrders = [
      ['DH-DEMO-01', '990000000001', [{ name: 'Áo thun nam Cotton Compact', sku: 'TSZ923', qty: 2, price: 199000, color: 'Trắng', size: 'L' }], 398000, 'confirmed', at(24)],
      ['DH-DEMO-02', '990000000001', [{ name: 'Quần Jeans Nam siêu nhẹ', sku: 'JEZ867', qty: 1, price: 450000, color: 'Xanh đậm', size: '30' }], 450000, 'confirmed', at(5)],
      ['DH-DEMO-03', '990000000002', [{ name: 'Áo Sơ Mi Dài Tay Premium Poplin', sku: 'SM006', qty: 1, price: 320000, color: 'Trắng', size: 'L' }], 320000, 'confirmed', at(6)],
      ['DH-DEMO-04', '990000000003', [{ name: 'Áo Sơ Mi Dài Tay Premium Poplin', sku: 'SM006', qty: 1, price: 320000, color: 'Xanh nhạt', size: 'M' }], 320000, 'draft', at(1)],
      ['DH-DEMO-05', '990000000004', [{ name: 'Áo Khoác Nam có mũ Daily Wear', sku: 'JKZ933', qty: 1, price: 490000, color: 'Xám', size: 'XL' }], 490000, 'confirmed', at(3)],
      ['DH-DEMO-06', '990000000005', [{ name: 'Áo Polo Nam Pique Cotton', sku: 'PLZ958', qty: 3, price: 250000, color: 'Đen', size: 'M' }], 750000, 'confirmed', at(18)],
      ['DH-DEMO-07', '990000000005', [{ name: 'Áo Polo Nam Pique Cotton', sku: 'PLZ958', qty: 5, price: 225000, color: 'Đen', size: 'L' }], 1125000, 'confirmed', at(2)],
      ['DH-DEMO-08', '990000000006', [{ name: 'Quần Jeans Nam siêu nhẹ', sku: 'JEZ867', qty: 1, price: 450000, color: 'Đen', size: '31' }], 450000, 'confirmed', at(0, 4)],
      ['DH-DEMO-09', '990000000004', [{ name: 'Áo thun nam Premium Cotton', sku: 'CM-PREMIUM-COTTON', qty: 1, price: 249000, color: 'Đen' }], 249000, 'cancelled', at(11)],
    ];
    for (const [id, psid, items, total, status, createdAt] of mockOrders) {
      await client.query(`INSERT INTO messenger_orders(id,page_id,psid,items_json,total,status,is_mock,created_at,updated_at)
        VALUES($1,$2,$3,$4::jsonb,$5,$6,true,$7,$7)`, [id, pageId, psid, JSON.stringify(items), total, status, createdAt]);
    }

    // Phiên livestream mẫu + đơn live mẫu để tab Đơn hàng & biểu đồ kênh phong phú hơn.
    await client.query(`INSERT INTO live_sessions(id,page_id,platform,title,status,knowledge_json,started_at,ended_at)
      VALUES('demo-live-01',$1,'demo','Live xả kho cuối tuần (Mẫu)','ended','{}'::jsonb,$2,$3)`,
    [pageId, at(4, 3), at(4, 1)]);
    const liveOrders = [
      ['demo-lo-01', 'live-c-1', 'Ngọc Mai (Live)', [{ name: 'Áo Sơ Mi Dài Tay Premium Poplin', qty: 1, price: 310000, color: 'Trắng', size: 'M' }], 'confirmed', at(4, 2)],
      ['demo-lo-02', 'live-c-2', 'Thanh Tùng (Live)', [{ name: 'Áo thun nam Cotton Compact', qty: 3, price: 185000, color: 'Trắng', size: 'L' }], 'confirmed', at(4, 1, 30)],
      ['demo-lo-03', 'live-c-3', 'Hải Yến (Live)', [{ name: 'Áo Polo Nam Pique Cotton', qty: 2, price: 240000, color: 'Đen', size: 'S' }], 'awaiting_info', at(1, 5)],
    ];
    for (const [id, cid, cname, items, status, createdAt] of liveOrders) {
      await client.query(`INSERT INTO live_orders(id,session_id,customer_id,customer_name,items_json,status,created_at,updated_at)
        VALUES($1,'demo-live-01',$2,$3,$4::jsonb,$5,$6,$6)`, [id, cid, cname, JSON.stringify(items), status, createdAt]);
    }
  }

  await client.query('COMMIT');
  console.log(removeOnly
    ? 'Đã xóa toàn bộ dữ liệu demo (giữ nguyên dữ liệu khách thật).'
    : 'Đã nạp dữ liệu demo: 7 hội thoại (khớp danh mục shop, ảnh AI gửi & nhu cầu), 9 đơn Messenger mẫu, 3 đơn Livestream mẫu.');
} catch (error) {
  await client.query('ROLLBACK');
  console.error('Không nạp được dữ liệu demo:', error.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
