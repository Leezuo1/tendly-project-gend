import type { Pool } from 'pg';
import { isMissingTable } from '@/lib/http/errors';
import { getMessengerPool } from '@/lib/services/messengerPostgres';
import { mentionsProduct } from '@/lib/services/productPhotos';
import { liveKnowledge } from '@/lib/services/shopCatalog';
import type { TopAskedProduct } from '@/lib/types/dashboardData';

const json = (value: unknown) => typeof value === 'string' ? JSON.parse(value) : value;

async function readTopAskedProducts(pageId: string, db: Pick<Pool, 'query'>, now = Date.now()): Promise<TopAskedProduct[]> {
  let aiKnowledge: unknown = null;
  try {
    aiKnowledge = (await db.query('SELECT knowledge_json FROM messenger_ai_settings WHERE page_id=$1', [pageId])).rows[0]?.knowledge_json ?? null;
  } catch (error) {
    if (!isMissingTable(error)) throw error;
  }
  const knowledge = await liveKnowledge(pageId, aiKnowledge, db);
  const products = knowledge?.products ?? [];
  if (!products.length) return [];

  const [inbound, orders, images] = await Promise.all([
    db.query(`SELECT m.text, u.psid FROM messenger_messages m
      JOIN messenger_conversations c ON c.id=m.conversation_id AND c.page_id=m.page_id
      JOIN messenger_customers u ON u.id=c.customer_id
      WHERE m.page_id=$1 AND m.direction='in' AND c.hidden_at IS NULL
        AND m.sent_at > COALESCE(c.view_start_at, 0)
        AND (to_timestamp(m.sent_at / 1000.0) AT TIME ZONE 'Asia/Ho_Chi_Minh')::date >=
            (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 6`, [pageId]),
    db.query(`SELECT psid, items_json FROM messenger_orders
      WHERE page_id=$1 AND status <> 'cancelled' AND created_at >= $2`, [pageId, now - 30 * 86_400_000])
      .catch((error) => { if (isMissingTable(error)) return { rows: [] }; throw error; }),
    db.query(`SELECT DISTINCT ON (product_id) product_id, id FROM shop_product_images
      WHERE page_id=$1 ORDER BY product_id, created_at`, [pageId])
      .catch((error) => { if (isMissingTable(error)) return { rows: [] }; throw error; }),
  ]);

  const imageByProduct = new Map<string, string>(
    images.rows.map((row) => [String(row.product_id), String(row.id)]),
  );
  const orderItemsByPsid = new Map<string, string>();
  for (const row of orders.rows) {
    const list = Array.isArray(json(row.items_json)) ? json(row.items_json) as Record<string, unknown>[] : [];
    const text = list.map((item) => `${item?.name ?? ''} ${item?.sku ?? ''}`).join(' ').normalize('NFC').toLowerCase();
    const psid = String(row.psid);
    orderItemsByPsid.set(psid, `${orderItemsByPsid.get(psid) ?? ''} ${text}`.trim());
  }

  const counts = products.map((product) => ({
    product,
    askCount: 0,
    psids: new Set<string>(),
  }));
  for (const row of inbound.rows) {
    const normalized = typeof row.text === 'string' ? row.text.normalize('NFC').toLowerCase().trim() : '';
    if (!normalized) continue;
    const psid = String(row.psid);
    for (const entry of counts) {
      if (!mentionsProduct(normalized, entry.product)) continue;
      entry.askCount++;
      entry.psids.add(psid);
    }
  }

  return counts
    .filter((entry) => entry.askCount > 0)
    .map((entry) => {
      let orderSignals = 0;
      for (const psid of entry.psids) {
        const orderedText = orderItemsByPsid.get(psid);
        if (orderedText && mentionsProduct(orderedText, entry.product)) orderSignals++;
      }
      const customerCount = entry.psids.size;
      const imageId = imageByProduct.get(entry.product.id);
      return {
        id: entry.product.id,
        name: entry.product.name,
        sku: entry.product.sku,
        ...(imageId ? { imageId } : {}),
        askCount: entry.askCount,
        customerCount,
        orderSignals,
        orderRate: customerCount ? Math.round((100 * orderSignals) / customerCount) : 0,
      };
    })
    .sort((a, b) => b.askCount - a.askCount || b.orderSignals - a.orderSignals || a.name.localeCompare(b.name, 'vi'))
    .slice(0, 5);
}

export async function readDashboardData(pageId: string, db: Pick<Pool, 'query'> = getMessengerPool()) {
  const [stats, recent, weekly, topAskedProducts] = await Promise.all([
    db.query(`SELECT
      (SELECT COUNT(*) FROM messenger_conversations WHERE page_id=$1 AND hidden_at IS NULL AND last_in_at IS NOT NULL
        AND (last_out_at IS NULL OR last_in_at > last_out_at)) AS waiting,
      COUNT(*) FILTER (WHERE direction='in' AND
        (to_timestamp(sent_at / 1000.0) AT TIME ZONE 'Asia/Ho_Chi_Minh')::date =
        (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) AS incoming_today,
      COUNT(*) FILTER (WHERE direction='out' AND
        (to_timestamp(sent_at / 1000.0) AT TIME ZONE 'Asia/Ho_Chi_Minh')::date =
        (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) AS outgoing_today
      FROM messenger_messages WHERE page_id=$1`, [pageId]),
    db.query(`SELECT m.message_id, m.text, m.sent_at, u.display_name
      FROM messenger_messages m JOIN messenger_conversations c ON c.id=m.conversation_id AND c.page_id=m.page_id
      JOIN messenger_customers u ON u.id=c.customer_id
      WHERE m.page_id=$1 AND m.direction='in' AND c.hidden_at IS NULL ORDER BY m.sent_at DESC, m.message_id DESC LIMIT 10`, [pageId]),
    db.query(`SELECT
      (to_timestamp(sent_at / 1000.0) AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::text AS day,
      COUNT(DISTINCT conversation_id) AS count FROM messenger_messages WHERE page_id=$1 AND direction='in'
      AND (to_timestamp(sent_at / 1000.0) AT TIME ZONE 'Asia/Ho_Chi_Minh')::date >=
        (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - 6
      GROUP BY day ORDER BY day`, [pageId]),
    readTopAskedProducts(pageId, db),
  ]);
  return {
    waiting: Number(stats.rows[0].waiting), incomingToday: Number(stats.rows[0].incoming_today),
    outgoingToday: Number(stats.rows[0].outgoing_today),
    recentMessages: recent.rows.map((r) => ({ id: r.message_id as string, name: (r.display_name || '') as string,
      text: r.text as string, timestamp: Number(r.sent_at) })),
    weeklyChats: weekly.rows.map((r) => ({ day: r.day as string, count: Number(r.count) })),
    topAskedProducts,
  };
}
