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

export interface DashboardData {
  waiting: number;
  incomingToday: number;
  outgoingToday: number;
  recentMessages: { id: string; name: string; text: string; timestamp: number }[];
  weeklyChats: { day: string; count: number }[];
  topAskedProducts: TopAskedProduct[];
}
