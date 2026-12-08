export interface GoldWatermark {
  id: number;
  source_id: number;
  last_processed_silver_id: number;
  last_event_time?: string | null;
  records_processed_total: number;
  created_at: string;
  updated_at: string;
}

export interface GoldProcessingRun {
  id: number;
  run_id: string;
  source_id: number | null;
  batch_id: number | null;
  status: 'running' | 'succeeded' | 'failed';
  records_considered: number;
  records_inserted: number;
  records_updated: number;
  records_skipped: number;
  records_failed: number;
  watermark_before: number | null;
  watermark_after: number | null;
  started_at: string;
  completed_at: string | null;
  error_message: string | null;
}

export interface GoldInventoryItem {
  id: number;
  source_id: number;
  warehouse: string;
  sku: string;
  product_name: string | null;
  available_quantity: number;
  unit_price: number;
  total_value: number;
  last_silver_record_id: number;
  batch_id: number;
  last_updated_at: string;
}

export interface GoldSupplierPerformance {
  id: number;
  source_id: number;
  source_name: string;
  total_records: number;
  valid_records: number;
  rejected_records: number;
  quality_pass_rate: number;
  last_processed_at: string;
}

export interface GoldSalesSummary {
  id: number;
  source_id: number;
  sku: string;
  product_name: string | null;
  total_quantity: number;
  total_revenue: number;
  transaction_count: number;
  avg_unit_price: number;
  last_transaction_at: string;
}

export interface GoldInventoryResponse {
  items: GoldInventoryItem[];
  total: number;
  skip: number;
  limit: number;
}

export interface GoldRunsResponse {
  runs: GoldProcessingRun[];
  total: number;
  skip: number;
  limit: number;
}

export interface GoldSalesResponse {
  items: GoldSalesSummary[];
  total: number;
  skip: number;
  limit: number;
}

export interface GoldSupplierResponse {
  items: GoldSupplierPerformance[];
  total: number;
}
