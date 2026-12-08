export interface HealthResponse {
  status: string;
  app_name: string;
  environment: string;
  version: string;
  timestamp: string;
}

export interface DatabaseHealthResponse {
  status: string;
  database: string;
  error?: string;
  timestamp: string;
}
