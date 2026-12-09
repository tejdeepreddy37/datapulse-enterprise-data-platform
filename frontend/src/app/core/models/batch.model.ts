import { DataSource } from './source.model';
import { QualityRunRead, RejectionReason } from './quality.model';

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

export interface RecordLineageItem {
  bronze_record_id: number;
  record_index: number;
  raw_data: Record<string, any>;
  ingested_at: string;
  outcome: 'promoted' | 'quarantined' | 'pending';
  silver_record_id: number | null;
  standardized_data: Record<string, any> | null;
  rejected_record_id: number | null;
  rejection_reasons: RejectionReason[];
  gold_inventory_item_id: number | null;
  gold_sales_contribution_id: number | null;
  promoted_to_gold: boolean;
}

export interface BatchLineageResponse {
  batch: BatchDetailRead;
  source: DataSource;
  quality_run: QualityRunRead | null;
  total_records: number;
  skip: number;
  limit: number;
  records: RecordLineageItem[];
}
