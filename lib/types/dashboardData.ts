export interface TopAskedProduct {
  id: string;
  name: string;
  sku: string;
  imageId?: string;
  askCount: number;
  customerCount: number;
  orderSignals: number;
  orderRate: number;
}

export interface ChatReportKpis {
  replyRatePct: number | null;
  repliedThreads: number;
  totalThreads: number;
  avgResponseMs: number | null;
  responseSamples: number;
  negativeHandled: number;
  negativeTotal: number;
  needsRatePct: number | null;
  needsCaptured: number;
}

export interface DashboardData {
  waiting: number;
  incomingToday: number;
  outgoingToday: number;
  recentMessages: { id: string; name: string; text: string; timestamp: number }[];
  weeklyChats: { day: string; count: number }[];
  topAskedProducts: TopAskedProduct[];
  chatKpis: ChatReportKpis;
}
