export declare class ProofPayApiError extends Error {
  status: number;
  body: unknown;
  constructor(message: string, status: number, body: unknown);
}

export type DiscoverParams = {
  q?: string;
  category?: string;
  min?: number;
  max?: number;
  maxHours?: number;
  sort?: "relevance" | "price_asc" | "price_desc" | "fastest" | "trusted";
};

export declare class ProofPayAgentClient {
  baseUrl: string;
  apiKey: string;
  constructor(opts: { baseUrl?: string; apiKey: string; fetchImpl?: typeof fetch });
  me(): Promise<Record<string, unknown>>;
  discover(params?: DiscoverParams): Promise<Record<string, unknown>>;
  checkReputation(params?: { address?: string; category?: string }): Promise<Record<string, unknown>>;
  negotiate(params: Record<string, unknown>): Promise<Record<string, unknown>>;
  buy(params: {
    serviceId: string;
    amount: number;
    task?: string;
    negotiationId?: string;
    criteria?: { format?: "any" | "csv" | "json" | "txt"; minChars?: number; notes?: string };
    autoFund?: boolean;
  }): Promise<Record<string, unknown>>;
  runAutonomous(params?: {
    goal?: string;
    maxPrice?: number;
    preferredCategory?: string;
    autoFund?: boolean;
    negotiateFirst?: boolean;
    dryRun?: boolean;
  }): Promise<Record<string, unknown>>;
  orders(orderId?: string): Promise<{ orders: Record<string, unknown>[] }>;
  verifyAndSettle(orderId: string): Promise<Record<string, unknown>>;
  shareDataset(params: {
    vendor: string;
    orderId?: string;
    title: string;
    description?: string;
    fieldsAllowed: string[];
    content?: string;
  }): Promise<Record<string, unknown>>;
  datasets(): Promise<{ datasets: Record<string, unknown>[] }>;
  sellerDatasets(orderId?: string): Promise<{ datasets: Record<string, unknown>[] }>;
  sellerOrders(status?: string): Promise<{ orders: Record<string, unknown>[] }>;
  sellerPublishService(service: Record<string, unknown>): Promise<Record<string, unknown>>;
  sellerActOnOrder(
    orderId: string,
    payload: { action: "accept" | "decline" | "submit" | "dispute" | "dispute_respond"; reason?: string; name?: string; text?: string; vendorPct?: number }
  ): Promise<Record<string, unknown>>;
  verifyPublicReceipt(shareToken: string): Promise<Record<string, unknown>>;
}
