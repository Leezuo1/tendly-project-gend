-- Gắn đường dẫn nội bộ /api/product-images/<id> cho các ảnh sản phẩm đã gửi trước đây nhưng lưu thiếu url.
UPDATE messenger_messages m
SET attachments_json = jsonb_build_array(jsonb_build_object('type', 'image', 'url', '/api/product-images/' || substring(r.text FROM 7)))
FROM messenger_outbound_requests r
JOIN shop_product_images i ON i.page_id = r.page_id AND i.id = substring(r.text FROM 7)
WHERE m.page_id = r.page_id
  AND m.message_id = r.message_id
  AND r.text LIKE '[ảnh] %'
  AND r.text <> '[ảnh] upload'
  AND m.attachments_json @> '[{"type":"image"}]'::jsonb
  AND NOT COALESCE(m.attachments_json->0 ? 'url', false);
