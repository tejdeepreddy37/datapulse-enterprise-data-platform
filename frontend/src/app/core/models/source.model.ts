export type SupportedFieldType =
  | 'string'
  | 'integer'
  | 'number'
  | 'boolean'
  | 'date'
  | 'datetime';

export interface FieldRuleConfig {
  type: SupportedFieldType;
  required?: boolean;
  nullable?: boolean;
  min?: number | null;
  max?: number | null;
  min_length?: number | null;
  max_length?: number | null;
  allowed_values?: any[] | null;
  trim?: boolean;
}

export interface ValidationConfig {
  version: number;
  fields: Record<string, FieldRuleConfig>;
}

export interface DataSource {
  id: number;
  name: string;
  source_type: string;
  is_active: boolean;
  validation_config: ValidationConfig | null;
  created_at: string;
}

export interface DataSourceCreate {
  name: string;
  source_type: string;
  validation_config?: ValidationConfig | null;
}

export interface DataSourceUpdate {
  name?: string | null;
  source_type?: string | null;
  validation_config?: ValidationConfig | null;
}

// Convenient type aliases
export type SourceCreate = DataSourceCreate;
export type SourceUpdate = DataSourceUpdate;
export type SourceType = 'csv' | 'rest' | string;
