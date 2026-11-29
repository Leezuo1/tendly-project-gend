import { graphCredentials, graphUrl } from '@/lib/services/graph';
import type { Pool } from 'pg';
import type { MessengerMessage } from '@/lib/types/messenger';
import type { PostImageMime } from '@/lib/types/posts';
import { getMessengerPool, savePostgresMessages } from '@/lib/services/messengerPostgres';
import { assertOperationAllowed } from '@/lib/services/appSecurity';
import { readConversationSources } from '@/lib/services/conversationSources';

export class MessengerSendError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
export class AutomationStoppedError extends MessengerSendError {
  constructor() { super('Tự trả lời đã dừng do cấu hình hoặc hội thoại thay đổi.', 409); }
}
export interface SendMessengerInput {
  psid: string; text: string; requestId: string;
  /** Ảnh gửi thay cho chữ (text phải là ''); `label` là mã ảnh sản phẩm hoặc 'upload', ghi vào cột text để chống gửi trùng. */
  image?: { data: Uint8Array; mime: PostImageMime; label: string };
  automation?: { messageId: string; settingsVersion: number; conversationVersion: number; sourceFingerprint: string; /** Mẫu cố định không hứa gì nên đi được cả khi nguồn tin chưa rõ. */ fixedTemplate?: boolean };
}

export async function sendMessengerMessage(input: SendMessengerInput,
  db: Pool = getMessengerPool(), transport: typeof fetch = fetch) {
  await assertOperationAllowed(db);
  const pageId = process.env.PAGE_ID;
  const credentials = graphCredentials();
  if (!pageId || !credentials) {
    throw new MessengerSendError('Cần cấu hình PAGE_ID, PAGE_ACCESS_TOKEN và META_GRAPH_VERSION.', 503);
  }
  const { token, version } = credentials;
  const thread = await db.query(`SELECT last_in_at FROM messenger_conversations WHERE page_id=$1 AND id=$2`,
    [pageId, JSON.stringify([pageId, input.psid])]);
  const lastIn = Number(thread.rows[0]?.last_in_at);
  if (!lastIn || Date.now() - lastIn > 24 * 60 * 60 * 1000) {
    throw new MessengerSendError('Chỉ gửi phản hồi tiêu chuẩn trong 24 giờ từ tin khách gần nhất. Hãy chờ khách nhắn lại.', 409);
  }
  const createdAt = Date.now();
  const storedText = input.image ? `[ảnh] ${input.image.label}` : input.text;
  const imageUrl = input.image && input.image.label !== 'upload' ? `/api/product-images/${encodeURIComponent(input.image.label)}` : undefined;
  const attachments = input.image ? [{ type: 'image', ...(imageUrl ? { url: imageUrl } : {}) }] : [];
  const reservation = await db.query(`INSERT INTO messenger_outbound_requests
    (page_id,request_id,psid,text,status,created_at) VALUES($1,$2,$3,$4,'sending',$5)
    ON CONFLICT(page_id,request_id) DO NOTHING RETURNING request_id`,
  [pageId, input.requestId, input.psid, storedText, createdAt]);
  if (!reservation.rowCount) {
    const existing = (await db.query(`SELECT * FROM messenger_outbound_requests WHERE page_id=$1 AND request_id=$2`,
      [pageId, input.requestId])).rows[0];
    if (!existing || existing.psid !== input.psid || existing.text !== storedText) {
      throw new MessengerSendError('Mã yêu cầu đã được dùng cho tin khác.', 409);
    }
    if (existing.status === 'sent' && existing.message_id) {
      const message: MessengerMessage = { pageId, psid: input.psid, messageId: existing.message_id, direction: 'out',
        timestamp: Number(existing.created_at), text: input.text, attachments };
      try { await savePostgresMessages([message], db); return { message, persisted: true }; }
      catch { return { message, persisted: false }; }
    }
    throw new MessengerSendError(existing.status === 'failed'
      ? 'Meta đã từ chối yêu cầu này. Hãy kiểm tra lỗi và gửi lại bằng yêu cầu mới.'
      : 'Chưa xác định được kết quả gửi. Kiểm tra Messenger trước khi gửi lại để tránh trùng.', 409);
  }
  let response: Response;
  try {
    await assertOperationAllowed(db);
    if (input.automation) {
      const { messageId, settingsVersion, conversationVersion } = input.automation;
      const allowed = await db.query(`SELECT j.message_id FROM messenger_ai_jobs j
        JOIN messenger_conversations c ON c.id=j.conversation_id JOIN messenger_ai_settings s ON s.page_id=j.page_id
        WHERE j.page_id=$1 AND c.id=$2 AND j.message_id=$3 AND j.status='sending'
        AND s.auto_reply AND s.profile_json IS NOT NULL AND s.updated_at=$4
        AND c.ai_auto_reply AND c.ai_updated_at=$5 AND c.hidden_at IS NULL
        AND j.sent_at>s.enabled_at AND j.sent_at>c.ai_enabled_at AND j.sent_at>COALESCE(c.last_out_at,0)
        AND $6::bigint-j.sent_at<86400000
        AND j.message_id=(SELECT message_id FROM messenger_messages WHERE conversation_id=c.id ORDER BY sent_at DESC,message_id DESC LIMIT 1)
        AND NOT EXISTS(SELECT 1 FROM messenger_ai_jobs other WHERE other.conversation_id=c.id
          AND other.message_id<>j.message_id AND other.sent_at>COALESCE(c.last_out_at,0)
          AND (other.status IN ('review','sending','unknown') OR (other.status='processing' AND other.updated_at>=$6::bigint-120000)))`,
      [pageId, JSON.stringify([pageId, input.psid]), messageId, settingsVersion, conversationVersion, Date.now()]);
      if (!allowed.rows.length) throw new AutomationStoppedError();
      if (!input.automation.fixedTemplate) {
        const sources = await readConversationSources(pageId, input.psid, messageId, db);
        if (!sources || sources.blocked || sources.fingerprint !== input.automation.sourceFingerprint) throw new AutomationStoppedError();
      }
    }
  }
  catch (error) {
    await db.query(`UPDATE messenger_outbound_requests SET status='failed' WHERE page_id=$1 AND request_id=$2`, [pageId, input.requestId]);
    throw error;
  }
  try {
    // Ảnh: một lệnh multipart (tải và gửi cùng lúc), không dùng is_reusable; fetch tự đặt Content-Type kèm boundary.
    const form = new FormData();
    if (input.image) {
      form.append('recipient', JSON.stringify({ id: input.psid }));
      form.append('messaging_type', 'RESPONSE');
      form.append('message', JSON.stringify({ attachment: { type: 'image', payload: {} } }));
      form.append('filedata', new Blob([input.image.data as BlobPart], { type: input.image.mime }), 'image');
    }
    response = await transport(graphUrl(version, `${encodeURIComponent(pageId)}/messages`), {
      method: 'POST', headers: input.image ? { Authorization: `Bearer ${token}` } : { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(input.image ? 15_000 : 12_000),
      body: input.image ? form : JSON.stringify({ recipient: { id: input.psid }, messaging_type: 'RESPONSE', message: { text: input.text } }),
    });
  } catch {
    await db.query(`UPDATE messenger_outbound_requests SET status='unknown' WHERE page_id=$1 AND request_id=$2`, [pageId, input.requestId]);
    throw new MessengerSendError('Kết nối Meta bị gián đoạn; chưa xác định tin đã gửi hay chưa. Kiểm tra Messenger trước khi gửi lại.', 409);
  }
  if (!response.ok) {
    const unknown = response.status >= 500;
    await db.query(`UPDATE messenger_outbound_requests SET status=$3 WHERE page_id=$1 AND request_id=$2`,
      [pageId, input.requestId, unknown ? 'unknown' : 'failed']);
    throw new MessengerSendError(unknown ? 'Meta chưa xác nhận kết quả. Kiểm tra Messenger trước khi gửi lại.'
      : 'Meta từ chối gửi tin. Kiểm tra token, quyền nhắn tin và thời hạn phản hồi.', unknown ? 409 : 400);
  }
  let result;
  try { result = await response.json(); } catch { /* ambiguous success, do not resend */ }
  if (typeof result?.message_id !== 'string' || !result.message_id) {
    await db.query(`UPDATE messenger_outbound_requests SET status='unknown' WHERE page_id=$1 AND request_id=$2`, [pageId, input.requestId]);
    throw new MessengerSendError('Meta chưa trả mã tin nhắn. Kiểm tra Messenger trước khi gửi lại.', 409);
  }
  const message: MessengerMessage = { pageId, psid: input.psid, messageId: result.message_id,
    direction: 'out', timestamp: createdAt, text: input.text, attachments };
  try {
    await db.query(`UPDATE messenger_outbound_requests SET status='sent',message_id=$3 WHERE page_id=$1 AND request_id=$2`,
      [pageId, input.requestId, message.messageId]);
    await savePostgresMessages([message], db);
    return { message, persisted: true };
  } catch {
    // Meta already accepted it. Never label this as a failed send or send again automatically.
    return { message, persisted: false };
  }
}
