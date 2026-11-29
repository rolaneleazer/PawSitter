export type ServiceConnectionStatus =
  | "connected"
  | "warning"
  | "disconnected"
  | "unconfigured";

export type EnvironmentFieldType =
  | "text"
  | "email"
  | "url"
  | "number"
  | "boolean"
  | "textarea"
  | "tags";

export interface EnvironmentEditableField {
  key: string;
  label: string;
  type: EnvironmentFieldType;
  value: string | number | boolean | string[];
  placeholder?: string;
  helperText?: string;
  required?: boolean;
}

export interface EnvironmentSecretStatus {
  key: string;
  label: string;
  configured: boolean;
  maskedPreview: string | null;
  source: string;
  required: boolean;
  hint: string;
  setupGuideUrl: string;
}

export interface ServiceHealthProbeResult {
  serviceId: string;
  status: ServiceConnectionStatus;
  statusLabel: string;
  message: string;
  latencyMs: number;
  checkedAt: string;
  details?: Record<string, string | number | boolean | null | string[]>;
}

export interface EnvironmentServiceCard {
  id: string;
  name: string;
  shortName: string;
  category:
    | "Global Mail"
    | "Database & Hosting"
    | "Analytics & Growth"
    | "AI & Automation"
    | "Payments & Security";
  summary: string;
  status: ServiceConnectionStatus;
  statusLabel: string;
  statusMessage: string;
  latencyMs: number;
  checkedAt: string;
  canTestLive: boolean;
  testButtonLabel: string;
  setupGuideUrl: string;
  fields: EnvironmentEditableField[];
  secrets: EnvironmentSecretStatus[];
  highlights?: Array<{ label: string; value: string }>;
}

export interface DeploymentReadinessSummary {
  runtime: string;
  isVercel: boolean;
  isDatabaseConfigured: boolean;
  databaseMode: "remote-postgres" | "local-pglite" | "unconfigured";
  activeDbEnvKey: string | null;
  usesPooler: boolean;
  supabasePackageInstalled: boolean;
  supabaseSdkReady: boolean;
  jwtSecretConfigured: boolean;
  canonicalOrigin: string | null;
}

export interface EnvironmentHubOverviewResponse {
  environment: string;
  checkedAt: string;
  summary: {
    totalServices: number;
    connectedCount: number;
    attentionCount: number;
    secretsConfiguredCount: number;
    secretsTotalCount: number;
    larkMailStatus: ServiceConnectionStatus;
    larkMailLabel: string;
  };
  deploymentReadiness: DeploymentReadinessSummary;
  services: EnvironmentServiceCard[];
}

export interface LarkMailEnvelope {
  uid: number;
  messageId: string;
  fromName: string;
  fromEmail: string;
  toEmail: string;
  subject: string;
  date: string;
  seen: boolean;
  sizeBytes: number;
}

export interface LarkMailMessageDetail extends LarkMailEnvelope {
  textBody: string;
  replyToEmail: string;
  inReplyTo?: string;
}

export interface GlobalMailLogItem {
  id: number;
  moduleSource: string;
  direction: "OUTBOUND" | "INBOUND";
  fromEmail: string;
  toEmail: string;
  subject: string;
  status: "SENT" | "FAILED";
  messageId: string | null;
  errorMessage: string | null;
  createdAt: string;
}
