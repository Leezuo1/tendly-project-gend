import type { Pool } from 'pg';
import { getDefaultAutoSelectFamilyAttemptTimeout, setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { createPool } from '@/lib/db/pool';
import type { MessengerMessage } from '@/lib/types/messenger';

let pool: Pool | undefined;

export function getMessengerPool(): Pool {
  if (!process.env.DATABASE_URL?.trim()) throw new Error('Missing DATABASE_URL');
  if (!pool) {
    if (!process.env.VERCEL) {
      setDefaultAutoSelectFamilyAttemptTimeout(Math.max(getDefaultAutoSelectFamilyAttemptTimeout(), 2000));
    }
    pool = createPool({ label: 'Messenger', connectionTimeoutMillis: process.env.VERCEL ? 5000 : 15000 });
  }
  return pool;
}

export async function savePostgresMessages(messages: MessengerMessage[], database: Pick<Pool, 'connect'> = getMessengerPool()) {
  const client = await database.connect();
  let inserted = 0;
  try {
    await client.query('BEGIN');
    // Consistent customer lock order reduces deadlocks between overlapping batches.
    const ordered = [...messages].sort((a, b) =>
      JSON.stringify([a.pageId, a.psid]).localeCompare(JSON.stringify([b.pageId, b.psid])));
    for (const message of ordered) {
      const existing = await client.query('SELECT attachments_json FROM messenger_messages WHERE page_id=$1 AND message_id=$2',
        [message.pageId, message.messageId]);
      if (existing.rows.length) {
        // Webhook echo từ Meta mang URL ảnh thật cho tin shop đã gửi trước đó chưa có URL (vd: ảnh upload từ máy).
        const oldAttachments = Array.isArray(existing.rows[0].attachments_json) ? existing.rows[0].attachments_json : [];
        const hasUrl = (list: unknown[]) => list.some((a) => typeof (a as { url?: unknown })?.url === 'string' && !!(a as { url?: string }).url);
        if (!hasUrl(oldAttachments) && hasUrl(message.attachments)) {
          await client.query('UPDATE messenger_messages SET attachments_json=$3::jsonb WHERE page_id=$1 AND message_id=$2',
            [message.pageId, message.messageId, JSON.stringify(message.attachments)]);
        }
        continue;
      }
      const key = JSON.stringify([message.pageId, message.psid]);
      const receivedAt = Date.now();
      await client.query(`INSERT INTO messenger_customers(id,page_id,psid,created_at)
        VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`, [key, message.pageId, message.psid, receivedAt]);
      await client.query(`INSERT INTO messenger_conversations(id,customer_id,page_id,created_at)
        VALUES($1,$1,$2,$3) ON CONFLICT DO NOTHING`, [key, message.pageId, receivedAt]);
      const result = await client.query(`INSERT INTO messenger_messages
        (page_id,message_id,conversation_id,direction,sent_at,received_at,text,attachments_json,reply_to_mid)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)
        ON CONFLICT(page_id,message_id) DO NOTHING RETURNING message_id`,
      [message.pageId, message.messageId, key, message.direction, message.timestamp, receivedAt,
        message.text, JSON.stringify(message.attachments), message.replyToMessageId ?? null]);
      if (!result.rowCount) continue;
      inserted++;
      await client.query(`UPDATE messenger_conversations SET
        hidden_at=CASE WHEN $2::text='in' AND (hidden_at IS NULL OR $1::bigint > hidden_at) THEN NULL ELSE hidden_at END,
        last_message_at=GREATEST(COALESCE(last_message_at,0),$1::bigint),
        last_in_at=CASE WHEN $2::text='in' THEN GREATEST(COALESCE(last_in_at,0),$1::bigint) ELSE last_in_at END,
        last_out_at=CASE WHEN $2::text='out' THEN GREATEST(COALESCE(last_out_at,0),$1::bigint) ELSE last_out_at END
        WHERE id=$3`, [message.timestamp, message.direction, key]);
    }
    await client.query('COMMIT');
    return { inserted, duplicates: messages.length - inserted };
  } catch (error) {
    // Preserve the original failure if the connection itself broke during rollback.
    try { await client.query('ROLLBACK'); } catch { /* connection unavailable */ }
    throw error;
  } finally { client.release(); }
}
