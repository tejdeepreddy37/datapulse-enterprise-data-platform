export interface RestApiIngestParams {
  endpoint_url: string;
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  params?: Record<string, any>;
  body?: Record<string, any> | null;
  data_key?: string | null;
}

export type RestIngestionPayload = RestApiIngestParams;

export interface IngestionResult {
  batch_id: string;
  source_id: number;
  source_name: string;
  source_type: string;
  status: 'success' | string;
  records_count: number;
  records_stored: number;
  records: Record<string, any>[];
  execution_duration_ms: number;
  bytes_received: number;
  extracted_at: string;
  metadata: Record<string, any>;
}
