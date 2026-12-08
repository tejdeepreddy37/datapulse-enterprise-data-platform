import { Injectable, signal, computed } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { DataSource } from '../models/source.model';
import { BatchRead, BatchDetailRead, BronzeRecordRead } from '../models/batch.model';
import { QualityRunRead, SilverRecordRead, RejectedRecordRead } from '../models/quality.model';
import {
  GoldInventoryItem,
  GoldProcessingRun,
  GoldSalesSummary,
  GoldSupplierPerformance,
  GoldWatermark,
} from '../models/gold.model';

export type AppDataMode = 'live' | 'demo';

@Injectable({
  providedIn: 'root',
})
export class ModeService {
  private readonly MODE_KEY = 'datapulse_data_mode';
  private readonly initialMode = this.getInitialMode();
  private readonly modeSubject = new BehaviorSubject<AppDataMode>(this.initialMode);
  readonly mode$ = this.modeSubject.asObservable();
  readonly currentMode = signal<AppDataMode>(this.initialMode);
  readonly isDemo = computed(() => this.currentMode() === 'demo');

  // Demo Dataset: Data Sources
  readonly demoSources: DataSource[] = [
    {
      id: 101,
      name: 'SAP ERP Inventory Stream',
      source_type: 'csv',
      is_active: true,
      created_at: '2026-11-14T08:30:00Z',
      validation_config: {
        version: 1,
        fields: {
          sku: { type: 'string', required: true, trim: true },
          quantity: { type: 'integer', required: true, min: 0 },
          unit_cost: { type: 'number', required: true, min: 0.01 },
          warehouse_code: { type: 'string', required: true, allowed_values: ['WH-US-EAST', 'WH-US-WEST', 'WH-EU-CENTRAL'] },
        },
      },
    },
    {
      id: 102,
      name: 'Shopify Storefront Webhook',
      source_type: 'rest',
      is_active: true,
      created_at: '2026-11-14T09:15:00Z',
      validation_config: {
        version: 1,
        fields: {
          order_id: { type: 'string', required: true },
          customer_email: { type: 'string', required: true, trim: true },
          order_total: { type: 'number', required: true, min: 1.0 },
          currency: { type: 'string', required: true, allowed_values: ['INR', 'USD', 'EUR', 'GBP'] },
        },
      },
    },
    {
      id: 103,
      name: 'Global Freight Carrier EDI',
      source_type: 'csv',
      is_active: true,
      created_at: '2026-11-14T11:00:00Z',
      validation_config: {
        version: 1,
        fields: {
          tracking_number: { type: 'string', required: true },
          carrier_code: { type: 'string', required: true, allowed_values: ['DHL', 'FEDEX', 'UPS', 'MAERSK'] },
          gross_weight_kg: { type: 'number', required: true, min: 0.1 },
        },
      },
    },
    {
      id: 104,
      name: 'Legacy Supplier SFTP Drops',
      source_type: 'csv',
      is_active: false,
      created_at: '2026-11-10T14:00:00Z',
      validation_config: null,
    },
  ];

  // Demo Dataset: Batches
  readonly demoBatches: BatchDetailRead[] = [
    {
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      source_id: 101,
      status: 'succeeded',
      records_received: 500,
      records_stored: 500,
      bytes_received: 148200,
      started_at: '2026-11-15T10:14:00Z',
      completed_at: '2026-11-15T10:14:02Z',
      created_at: '2026-11-15T10:14:00Z',
      error_message: null,
      metadata: {
        delimiter: ',',
        file_name: 'inventory_snapshot_nov15.csv',
        encoding: 'utf-8',
        transport: 'multipart_upload',
        checksum: 'sha256:7a9f8c12b...',
      },
    },
    {
      batch_id: '8a2d3e91-6f10-4c72-88e5-1d42b904002b',
      source_id: 102,
      status: 'succeeded',
      records_received: 1200,
      records_stored: 1200,
      bytes_received: 384500,
      started_at: '2026-11-15T11:00:00Z',
      completed_at: '2026-11-15T11:00:04Z',
      created_at: '2026-11-15T11:00:00Z',
      error_message: null,
      metadata: {
        endpoint: 'https://api.shopify-gateway.internal/orders',
        method: 'POST',
        headers_redacted: ['Authorization', 'X-Shopify-Token'],
        status_code: 200,
      },
    },
    {
      batch_id: 'c3b5a710-e92d-4183-b764-8f01c9a6003c',
      source_id: 103,
      status: 'succeeded',
      records_received: 350,
      records_stored: 350,
      bytes_received: 92400,
      started_at: '2026-11-15T12:30:00Z',
      completed_at: '2026-11-15T12:30:01Z',
      created_at: '2026-11-15T12:30:00Z',
      error_message: null,
      metadata: {
        delimiter: ';',
        file_name: 'edi_freight_manifest_daily.csv',
        transport: 'multipart_upload',
      },
    },
    {
      batch_id: 'd9e0f124-7b43-4a65-8129-3c85a718004d',
      source_id: 102,
      status: 'running',
      records_received: 840,
      records_stored: 800,
      bytes_received: 210000,
      started_at: '2026-11-15T13:45:00Z',
      completed_at: null,
      created_at: '2026-11-15T13:45:00Z',
      error_message: null,
      metadata: {
        endpoint: 'https://api.shopify-gateway.internal/webhooks/fulfillment',
        status: 'streaming_payload',
      },
    },
    {
      batch_id: 'f1a2b3c4-9d8e-4f7a-8b6c-5e4d3c2b005e',
      source_id: 104,
      status: 'failed',
      records_received: 0,
      records_stored: 0,
      bytes_received: 0,
      started_at: '2026-11-15T09:00:00Z',
      completed_at: '2026-11-15T09:00:01Z',
      created_at: '2026-11-15T09:00:00Z',
      error_message: 'SFTP connection timed out after 30000ms. Host sftp.vendor-archive.corp unreachable.',
      metadata: {
        host: 'sftp.vendor-archive.corp',
        port: 22,
        failure_type: 'network_timeout',
      },
    },
  ];

  // Demo Dataset: Bronze Records (partitioned from batch 4f9c1b72-a1e4-4d83-9b27-5c308e17001a)
  readonly demoBronzeRecords: BronzeRecordRead[] = [
    {
      id: 1001,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      source_id: 101,
      record_index: 0,
      raw_data: { sku: 'SKU-LOG-9021', quantity: '150', unit_cost: '24.50', warehouse_code: 'WH-US-EAST' },
      ingested_at: '2026-11-15T10:14:01Z',
    },
    {
      id: 1002,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      source_id: 101,
      record_index: 1,
      raw_data: { sku: 'SKU-PWR-3310', quantity: '42', unit_cost: '115.00', warehouse_code: 'WH-EU-CENTRAL' },
      ingested_at: '2026-11-15T10:14:01Z',
    },
    {
      id: 1003,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      source_id: 101,
      record_index: 2,
      raw_data: { sku: 'SKU-SENS-004', quantity: '-5', unit_cost: '8.20', warehouse_code: 'WH-US-WEST' },
      ingested_at: '2026-11-15T10:14:01Z',
    },
    {
      id: 1004,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      source_id: 101,
      record_index: 3,
      raw_data: { sku: 'SKU-CTRL-778', quantity: '80', unit_cost: '0.00', warehouse_code: 'WH-US-EAST' },
      ingested_at: '2026-11-15T10:14:01Z',
    },
    {
      id: 1005,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      source_id: 101,
      record_index: 4,
      raw_data: { sku: 'SKU-VALV-102', quantity: '310', unit_cost: '45.80', warehouse_code: 'WH-UNKNOWN-SITE' },
      ingested_at: '2026-11-15T10:14:01Z',
    },
    {
      id: 1006,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      source_id: 101,
      record_index: 5,
      raw_data: { sku: '  SKU-PUMP-409  ', quantity: '65', unit_cost: '320.00', warehouse_code: 'WH-US-WEST' },
      ingested_at: '2026-11-15T10:14:01Z',
    },
    {
      id: 1007,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      source_id: 101,
      record_index: 6,
      raw_data: { sku: 'SKU-ROTR-812', quantity: '12', unit_cost: '89.50', warehouse_code: 'WH-US-EAST' },
      ingested_at: '2026-11-15T10:14:02Z',
    },
    {
      id: 1008,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      source_id: 101,
      record_index: 7,
      raw_data: { sku: 'SKU-BEAR-554', quantity: '500', unit_cost: '3.75', warehouse_code: 'WH-EU-CENTRAL' },
      ingested_at: '2026-11-15T10:14:02Z',
    },
    {
      id: 1009,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      source_id: 101,
      record_index: 8,
      raw_data: { sku: 'SKU-SEAL-201', quantity: '-10', unit_cost: '14.20', warehouse_code: 'WH-US-EAST' },
      ingested_at: '2026-11-15T10:14:02Z',
    },
    {
      id: 1010,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      source_id: 101,
      record_index: 9,
      raw_data: { sku: 'SKU-ACTU-990', quantity: '28', unit_cost: '450.00', warehouse_code: 'WH-US-WEST' },
      ingested_at: '2026-11-15T10:14:02Z',
    },
    {
      id: 1011,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      source_id: 101,
      record_index: 10,
      raw_data: { sku: 'SKU-CABL-104', quantity: '1200', unit_cost: '1.25', warehouse_code: 'WH-EU-CENTRAL' },
      ingested_at: '2026-11-15T10:14:02Z',
    },
    {
      id: 1012,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      source_id: 101,
      record_index: 11,
      raw_data: { sku: 'SKU-CONN-663', quantity: '350', unit_cost: '12.00', warehouse_code: 'WH-BAD-LOC' },
      ingested_at: '2026-11-15T10:14:02Z',
    },
  ];

  // Centralized Demo Platform Metrics (Single Source of Truth)
  readonly demoSummaryMetrics = {
    totalSources: 4,
    activeSources: 3,
    totalBatches: 5,
    succeededBatches: 3,
    runningBatches: 1,
    failedBatches: 1,
    recordsReceived: 2890,
    recordsStored: 2850,
    recordsExamined: 2050,
    recordsValid: 1980,
    recordsRejected: 70,
    validationYieldPct: 96.6,
    totalRecordsReceived: 2890,
    totalRecordsStored: 2850,
    totalRecordsExamined: 2050,
    totalSilverRecords: 1980,
    totalQuarantinedRecords: 70,
    overallConformanceRate: 96.6,
    reconciliationFormula: '2,050 Examined = 1,980 Valid Silver + 70 Quarantined (100% matched, 0 discrepancy)',
    violationsSummary: {
      'quantity:min_value': 16,
      'currency:allowed_values': 12,
      'warehouse_code:allowed_values': 11,
      'carrier_code:allowed_values': 10,
      'unit_cost:min_value': 8,
      'order_total:min_value': 8,
      'gross_weight_kg:min': 5,
    } as Record<string, number>,
    get ruleViolationsDistribution(): { rule: string; count: number }[] {
      return [
        { rule: 'quantity:min_value', count: 16 },
        { rule: 'currency:allowed_values', count: 12 },
        { rule: 'warehouse_code:allowed_values', count: 11 },
        { rule: 'carrier_code:allowed_values', count: 10 },
        { rule: 'unit_cost:min_value', count: 8 },
        { rule: 'order_total:min_value', count: 8 },
        { rule: 'gross_weight_kg:min', count: 5 },
      ];
    },
  };

  // Demo Dataset: Quality Runs
  readonly demoQualityRuns: Record<string, QualityRunRead> = {
    '4f9c1b72-a1e4-4d83-9b27-5c308e17001a': {
      id: 501,
      run_id: 'qr-77a1-419b-88cd-11223344001a',
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      status: 'succeeded',
      records_examined: 500,
      records_valid: 465,
      records_rejected: 35,
      started_at: '2026-11-15T10:16:00Z',
      completed_at: '2026-11-15T10:16:01Z',
      error_message: null,
      summary: {
        duration_ms: 380,
        pass_rate_pct: 93.0,
        reconciliation_check: 'EXAMINED_EQUALS_VALID_PLUS_REJECTED_PASSED',
        violations: {
          'quantity:min_value': 16,
          'warehouse_code:allowed_values': 11,
          'unit_cost:min_value': 8,
        },
      },
    },
    '8a2d3e91-6f10-4c72-88e5-1d42b904002b': {
      id: 502,
      run_id: 'qr-99b2-628c-77ef-55667788002b',
      batch_id: '8a2d3e91-6f10-4c72-88e5-1d42b904002b',
      status: 'succeeded',
      records_examined: 1200,
      records_valid: 1180,
      records_rejected: 20,
      started_at: '2026-11-15T11:05:00Z',
      completed_at: '2026-11-15T11:05:02Z',
      error_message: null,
      summary: {
        duration_ms: 620,
        pass_rate_pct: 98.3,
        reconciliation_check: 'EXAMINED_EQUALS_VALID_PLUS_REJECTED_PASSED',
        violations: {
          'currency:allowed_values': 12,
          'order_total:min_value': 8,
        },
      },
    },
    'c3b5a710-e92d-4183-b764-8f01c9a6003c': {
      id: 503,
      run_id: 'qr-a4c3-551d-99fa-33445566003c',
      batch_id: 'c3b5a710-e92d-4183-b764-8f01c9a6003c',
      status: 'succeeded',
      records_examined: 350,
      records_valid: 335,
      records_rejected: 15,
      started_at: '2026-11-15T12:35:00Z',
      completed_at: '2026-11-15T12:35:01Z',
      error_message: null,
      summary: {
        duration_ms: 290,
        pass_rate_pct: 95.7,
        reconciliation_check: 'EXAMINED_EQUALS_VALID_PLUS_REJECTED_PASSED',
        violations: {
          'carrier_code:allowed_values': 10,
          'gross_weight_kg:min': 5,
        },
      },
    },
  };

  // Demo Dataset: Silver Records (Valid Conformed Records)
  readonly demoSilverRecords: SilverRecordRead[] = [
    {
      id: 2001,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      bronze_record_id: 1001,
      record_index: 0,
      standardized_data: { sku: 'SKU-LOG-9021', quantity: 150, unit_cost: 24.5, warehouse_code: 'WH-US-EAST' },
      created_at: '2026-11-15T10:16:01Z',
    },
    {
      id: 2002,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      bronze_record_id: 1002,
      record_index: 1,
      standardized_data: { sku: 'SKU-PWR-3310', quantity: 42, unit_cost: 115.0, warehouse_code: 'WH-EU-CENTRAL' },
      created_at: '2026-11-15T10:16:01Z',
    },
    {
      id: 2003,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      bronze_record_id: 1006,
      record_index: 5,
      standardized_data: { sku: 'SKU-PUMP-409', quantity: 65, unit_cost: 320.0, warehouse_code: 'WH-US-WEST' },
      created_at: '2026-11-15T10:16:01Z',
    },
    {
      id: 2004,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      bronze_record_id: 1007,
      record_index: 6,
      standardized_data: { sku: 'SKU-ROTR-812', quantity: 12, unit_cost: 89.5, warehouse_code: 'WH-US-EAST' },
      created_at: '2026-11-15T10:16:01Z',
    },
    {
      id: 2005,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      bronze_record_id: 1008,
      record_index: 7,
      standardized_data: { sku: 'SKU-BEAR-554', quantity: 500, unit_cost: 3.75, warehouse_code: 'WH-EU-CENTRAL' },
      created_at: '2026-11-15T10:16:01Z',
    },
    {
      id: 2006,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      bronze_record_id: 1010,
      record_index: 9,
      standardized_data: { sku: 'SKU-ACTU-990', quantity: 28, unit_cost: 450.0, warehouse_code: 'WH-US-WEST' },
      created_at: '2026-11-15T10:16:01Z',
    },
    {
      id: 2007,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      bronze_record_id: 1011,
      record_index: 10,
      standardized_data: { sku: 'SKU-CABL-104', quantity: 1200, unit_cost: 1.25, warehouse_code: 'WH-EU-CENTRAL' },
      created_at: '2026-11-15T10:16:01Z',
    },
  ];

  // Demo Dataset: Rejected Records (Quarantine Partition)
  readonly demoRejectedRecords: RejectedRecordRead[] = [
    {
      id: 3001,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      bronze_record_id: 1003,
      record_index: 2,
      rejection_reasons: [
        {
          field: 'quantity',
          error_code: 'min_value',
          message: 'Value -5 is less than minimum constraint 0',
          original_value: -5,
        },
      ],
      rejected_at: '2026-11-15T10:16:01Z',
    },
    {
      id: 3002,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      bronze_record_id: 1004,
      record_index: 3,
      rejection_reasons: [
        {
          field: 'unit_cost',
          error_code: 'min_value',
          message: 'Unit cost 0.00 is below the threshold of 0.01',
          original_value: 0.0,
        },
      ],
      rejected_at: '2026-11-15T10:16:01Z',
    },
    {
      id: 3003,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      bronze_record_id: 1005,
      record_index: 4,
      rejection_reasons: [
        {
          field: 'warehouse_code',
          error_code: 'allowed_values',
          message: 'Value "WH-UNKNOWN-SITE" is not in allowed list [WH-US-EAST, WH-US-WEST, WH-EU-CENTRAL]',
          original_value: 'WH-UNKNOWN-SITE',
        },
      ],
      rejected_at: '2026-11-15T10:16:01Z',
    },
    {
      id: 3004,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      bronze_record_id: 1009,
      record_index: 8,
      rejection_reasons: [
        {
          field: 'quantity',
          error_code: 'min_value',
          message: 'Value -10 is less than minimum constraint 0',
          original_value: -10,
        },
      ],
      rejected_at: '2026-11-15T10:16:01Z',
    },
    {
      id: 3005,
      batch_id: '4f9c1b72-a1e4-4d83-9b27-5c308e17001a',
      bronze_record_id: 1012,
      record_index: 11,
      rejection_reasons: [
        {
          field: 'warehouse_code',
          error_code: 'allowed_values',
          message: 'Value "WH-BAD-LOC" is not in allowed list [WH-US-EAST, WH-US-WEST, WH-EU-CENTRAL]',
          original_value: 'WH-BAD-LOC',
        },
      ],
      rejected_at: '2026-11-15T10:16:01Z',
    },
  ];

  // Demo Dataset: Gold Curated Inventory
  readonly demoGoldInventory: GoldInventoryItem[] = [
    {
      id: 501,
      source_id: 101,
      warehouse: 'WH-US-EAST',
      sku: 'SKU-100',
      product_name: 'Industrial Widget Alpha',
      available_quantity: 450,
      unit_price: 24.5,
      total_value: 11025.0,
      last_silver_record_id: 2001,
      batch_id: 1,
      last_updated_at: '2026-11-15T11:00:00Z',
    },
    {
      id: 502,
      source_id: 101,
      warehouse: 'WH-US-WEST',
      sku: 'SKU-200',
      product_name: 'Precision Sensor Beta',
      available_quantity: 320,
      unit_price: 48.0,
      total_value: 15360.0,
      last_silver_record_id: 2002,
      batch_id: 1,
      last_updated_at: '2026-11-15T11:00:00Z',
    },
    {
      id: 503,
      source_id: 102,
      warehouse: 'WH-US-EAST',
      sku: 'SKU-300',
      product_name: 'Heavy Fastener Gamma',
      available_quantity: 1200,
      unit_price: 3.25,
      total_value: 3900.0,
      last_silver_record_id: 2003,
      batch_id: 2,
      last_updated_at: '2026-11-15T11:15:00Z',
    },
    {
      id: 504,
      source_id: 103,
      warehouse: 'WH-EU-CENTRAL',
      sku: 'SKU-400',
      product_name: 'Hydraulic Valve Delta',
      available_quantity: 180,
      unit_price: 85.0,
      total_value: 15300.0,
      last_silver_record_id: 2004,
      batch_id: 3,
      last_updated_at: '2026-11-15T11:30:00Z',
    },
    {
      id: 505,
      source_id: 104,
      warehouse: 'WH-US-WEST',
      sku: 'SKU-500',
      product_name: 'Pneumatic Actuator Epsilon',
      available_quantity: 95,
      unit_price: 142.5,
      total_value: 13537.5,
      last_silver_record_id: 2005,
      batch_id: 4,
      last_updated_at: '2026-11-15T11:45:00Z',
    },
  ];

  // Demo Dataset: Gold Supplier Performance
  readonly demoGoldSupplierPerformance: GoldSupplierPerformance[] = [
    {
      id: 1,
      source_id: 101,
      source_name: 'SAP ERP Inventory Stream',
      total_records: 1250,
      valid_records: 1210,
      rejected_records: 40,
      quality_pass_rate: 96.8,
      last_processed_at: '2026-11-15T11:00:00Z',
    },
    {
      id: 2,
      source_id: 102,
      source_name: 'Shopify Storefront Webhook',
      total_records: 640,
      valid_records: 628,
      rejected_records: 12,
      quality_pass_rate: 98.1,
      last_processed_at: '2026-11-15T11:15:00Z',
    },
    {
      id: 3,
      source_id: 103,
      source_name: 'Global Freight Carrier EDI',
      total_records: 520,
      valid_records: 489,
      rejected_records: 31,
      quality_pass_rate: 94.0,
      last_processed_at: '2026-11-15T11:30:00Z',
    },
    {
      id: 4,
      source_id: 104,
      source_name: 'Third-Party Logistics API',
      total_records: 480,
      valid_records: 440,
      rejected_records: 40,
      quality_pass_rate: 91.7,
      last_processed_at: '2026-11-15T11:45:00Z',
    },
  ];

  // Demo Dataset: Gold Sales Analytics
  readonly demoGoldSalesSummary: GoldSalesSummary[] = [
    {
      id: 1,
      source_id: 101,
      sku: 'SKU-100',
      product_name: 'Industrial Widget Alpha',
      total_quantity: 860,
      total_revenue: 21070.0,
      transaction_count: 32,
      avg_unit_price: 24.5,
      last_transaction_at: '2026-11-15T11:00:00Z',
    },
    {
      id: 2,
      source_id: 101,
      sku: 'SKU-200',
      product_name: 'Precision Sensor Beta',
      total_quantity: 580,
      total_revenue: 27840.0,
      transaction_count: 24,
      avg_unit_price: 48.0,
      last_transaction_at: '2026-11-15T11:00:00Z',
    },
    {
      id: 3,
      source_id: 102,
      sku: 'SKU-300',
      product_name: 'Heavy Fastener Gamma',
      total_quantity: 2400,
      total_revenue: 8400.0,
      transaction_count: 52,
      avg_unit_price: 3.5,
      last_transaction_at: '2026-11-15T11:15:00Z',
    },
    {
      id: 4,
      source_id: 103,
      sku: 'SKU-400',
      product_name: 'Hydraulic Valve Delta',
      total_quantity: 350,
      total_revenue: 25200.0,
      transaction_count: 18,
      avg_unit_price: 72.0,
      last_transaction_at: '2026-11-15T11:30:00Z',
    },
    {
      id: 5,
      source_id: 104,
      sku: 'SKU-500',
      product_name: 'Pneumatic Actuator Epsilon',
      total_quantity: 120,
      total_revenue: 13895.0,
      transaction_count: 11,
      avg_unit_price: 115.79,
      last_transaction_at: '2026-11-15T11:45:00Z',
    },
  ];

  // Demo Dataset: Gold Processing Runs
  readonly demoGoldRuns: GoldProcessingRun[] = [
    {
      id: 601,
      run_id: 'a8e41c90-7d32-4e9a-8b14-9988ff776601',
      source_id: 101,
      batch_id: null,
      status: 'succeeded',
      records_considered: 1210,
      records_inserted: 1200,
      records_updated: 10,
      records_skipped: 0,
      records_failed: 0,
      watermark_before: 0,
      watermark_after: 1210,
      started_at: '2026-11-15T10:59:00Z',
      completed_at: '2026-11-15T11:00:00Z',
      error_message: null,
    },
    {
      id: 602,
      run_id: 'b7d32a81-6c21-4f8e-9a03-8877ee665502',
      source_id: 102,
      batch_id: null,
      status: 'succeeded',
      records_considered: 628,
      records_inserted: 625,
      records_updated: 3,
      records_skipped: 0,
      records_failed: 0,
      watermark_before: 0,
      watermark_after: 628,
      started_at: '2026-11-15T11:14:00Z',
      completed_at: '2026-11-15T11:15:00Z',
      error_message: null,
    },
    {
      id: 603,
      run_id: 'c6c21b70-5b10-4e7d-89f2-7766dd554403',
      source_id: 103,
      batch_id: null,
      status: 'succeeded',
      records_considered: 489,
      records_inserted: 480,
      records_updated: 9,
      records_skipped: 0,
      records_failed: 0,
      watermark_before: 0,
      watermark_after: 489,
      started_at: '2026-11-15T11:29:00Z',
      completed_at: '2026-11-15T11:30:00Z',
      error_message: null,
    },
  ];

  // Demo Dataset: Gold Watermarks
  readonly demoGoldWatermarks: GoldWatermark[] = [
    {
      id: 1,
      source_id: 101,
      last_processed_silver_id: 1210,
      records_processed_total: 1210,
      created_at: '2026-11-15T10:00:00Z',
      updated_at: '2026-11-15T11:00:00Z',
    },
    {
      id: 2,
      source_id: 102,
      last_processed_silver_id: 628,
      records_processed_total: 628,
      created_at: '2026-11-15T10:00:00Z',
      updated_at: '2026-11-15T11:15:00Z',
    },
    {
      id: 3,
      source_id: 103,
      last_processed_silver_id: 489,
      records_processed_total: 489,
      created_at: '2026-11-15T10:00:00Z',
      updated_at: '2026-11-15T11:30:00Z',
    },
    {
      id: 4,
      source_id: 104,
      last_processed_silver_id: 440,
      records_processed_total: 440,
      created_at: '2026-11-15T10:00:00Z',
      updated_at: '2026-11-15T11:45:00Z',
    },
  ];

  toggleMode(): void {
    const next: AppDataMode = this.currentMode() === 'live' ? 'demo' : 'live';
    this.setMode(next);
  }

  setMode(mode: AppDataMode): void {
    this.currentMode.set(mode);
    try {
      localStorage.setItem(this.MODE_KEY, mode);
    } catch {}
    this.modeSubject.next(mode);
  }

  private getInitialMode(): AppDataMode {
    try {
      const saved = localStorage.getItem(this.MODE_KEY) as AppDataMode | null;
      if (saved === 'live' || saved === 'demo') {
        return saved;
      }
    } catch {}
    return 'demo';
  }
}
