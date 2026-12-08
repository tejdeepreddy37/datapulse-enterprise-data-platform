export interface RejectionReason {
  field: string;
  error_code: string;
  message: string;
  original_value: any;
}

export interface QualityRunRead {
  id: number;
  run_id: string;
  batch_id: string;
  status: 'running' | 'succeeded' | 'failed' | string;
  records_examined: number;
  records_valid: number;
  records_rejected: number;
  started_at: string;
  completed_at: string | null;
  error_message: string | null;
  summary: Record<string, any>;
}

export interface SilverRecordRead {
  id: number;
  batch_id: string;
  bronze_record_id: number;
  record_index: number;
  standardized_data: Record<string, any>;
  created_at: string;
}

export interface RejectedRecordRead {
  id: number;
  batch_id: string;
  bronze_record_id: number;
  record_index: number;
  rejection_reasons: RejectionReason[];
  rejected_at: string;
}
