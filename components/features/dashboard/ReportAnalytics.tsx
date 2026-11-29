import type { DashboardData } from '@/lib/types/dashboardData';

function formatResponseTime(ms: number | null): string {
  if (ms === null || ms < 0) return '–';
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${Math.max(1, totalSec)}s`;
  const totalMin = Math.floor(totalSec / 60);
  const remSec = totalSec % 60;
  if (totalMin < 60) return remSec ? `${totalMin}p${remSec}s` : `${totalMin}p`;
  const hours = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  return remMin ? `${hours}g${remMin}p` : `${hours}g`;
}

export function ReportAnalytics({ data }: { data: DashboardData | null }) {
  const max = Math.max(1, ...(data?.weeklyChats.map((item) => item.count) || []));
  const topProducts = data?.topAskedProducts ?? [];
  const kpis = data?.chatKpis;
  const cards = [
    {
      label: 'Tỷ lệ phản hồi tư vấn',
      value: kpis && kpis.replyRatePct !== null ? `${kpis.replyRatePct}%` : '–',
      note: kpis?.totalThreads ? `${kpis.repliedThreads}/${kpis.totalThreads} hội thoại đã trả lời` : 'Chưa có hội thoại 7 ngày qua',
    },
    {
      label: 'Thời gian phản hồi trung bình',
      value: formatResponseTime(kpis?.avgResponseMs ?? null),
      note: kpis?.responseSamples ? `Tính trên ${kpis.responseSamples} lượt phản hồi` : 'Chưa có lượt phản hồi 7 ngày qua',
    },
    {
      label: 'Hội thoại cảm xúc âm đã xử lý',
      value: kpis ? String(kpis.negativeHandled) : '–',
      note: kpis ? (kpis.negativeTotal ? `Trong tổng ${kpis.negativeTotal} ca cảm xúc âm` : 'Không có ca cảm xúc âm') : '',
    },
    {
      label: 'Tỷ lệ nắm bắt nhu cầu',
      value: kpis && kpis.needsRatePct !== null ? `${kpis.needsRatePct}%` : '–',
      note: kpis?.totalThreads ? `${kpis.needsCaptured}/${kpis.totalThreads} khách đã ghi nhận nhu cầu` : 'Chưa có hội thoại 7 ngày qua',
    },
  ];
  return <div className="tab-panel" id="tab-report">
    <div className="kpi-grid">
      {cards.map((card) => (
        <div className="kpi-card" key={card.label}>
          <div className="label">{card.label}</div>
          <div className="value">{card.value}</div>
          {card.note && <div className="trend"><span className="trend-note">{card.note}</span></div>}
        </div>
      ))}
    </div>
    <div className="card">
      <div className="card-head"><h2>Hội thoại theo ngày</h2><span className="hint">7 ngày gần nhất · Messenger</span></div>
      <div className="bar-chart">{data?.weeklyChats.map((item) => <div className="bar-col" key={item.day}>
        <span className="bar-val">{item.count}</span>
        <div className="bar" style={{ height: (item.count / max * 140) + 'px' }} title={item.day + ': ' + item.count + ' hội thoại'} />
        <span className="bar-day">{item.day.slice(5).split('-').reverse().join('/')}</span>
      </div>)}</div>
    </div>
    <div className="card">
      <div className="card-head">
        <h2>Sản phẩm được hỏi nhiều nhất</h2>
        <span className="hint">7 ngày gần nhất · từ hội thoại Messenger</span>
      </div>
      {topProducts.length > 0 ? (
        <div className="table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>Sản phẩm</th>
                <th style={{ textAlign: 'right' }}>Lượt hỏi trong chat</th>
                <th style={{ textAlign: 'right' }}>Khách có đơn</th>
                <th style={{ textAlign: 'right' }}>Tỷ lệ chốt</th>
              </tr>
            </thead>
            <tbody>
              {topProducts.map((product) => (
                <tr key={product.id}>
                  <td>
                    <div className="table-prod-name">
                      <div className="table-prod-icon">
                        {product.imageId ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={`/api/product-images/${encodeURIComponent(product.imageId)}`} alt={product.name} />
                        ) : '👕'}
                      </div>
                      <div>
                        <div>{product.name}</div>
                        {product.sku && <div className="table-prod-sku">{product.sku}</div>}
                      </div>
                    </div>
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{product.askCount} lượt · {product.customerCount} khách</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{product.orderSignals}</td>
                  <td style={{ textAlign: 'right' }}><span className="rate-badge">{product.orderRate}%</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p style={{ color: 'var(--ink-soft)', fontSize: 13.5, margin: 0 }}>Chưa có tin nhắn hỏi tên hoặc mã SKU sản phẩm trong 7 ngày gần nhất.</p>
      )}
    </div>
  </div>;
}
