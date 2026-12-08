export type BatchStatus = 'running' | 'succeeded' | 'failed';

export interface BatchRead {
  batch_id: string;
  source_id: number;
  status: BatchStatus;
  records_received: number;
  records_stored: number;
  bytes_received: number;
  started_at: string;
  completed_at: string | null;
  created_at: string;
}

export interface BatchDetailRead extends BatchRead {
  error_message: string | null;
  metadata: Record<string, any>;
}

export interface BronzeRecordRead {
  id: number;
  batch_id: string;
  source_id: number;
  record_index: number;
  raw_data: Record<string, any>;
  ingested_at: string;
}
