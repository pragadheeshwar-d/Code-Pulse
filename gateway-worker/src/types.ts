export type ServerId = 'A' | 'B';

export type ServerStatus =
  | 'UNKNOWN'
  | 'OFFLINE'
  | 'STARTING'
  | 'WARMING'
  | 'WARMING_UP'
  | 'READY'
  | 'ACTIVE'
  | 'DRAINING'
  | 'STANDBY'
  | 'COOLDOWN'
  | 'UNHEALTHY';

export type TransitionStage =
  | 'IDLE'
  | 'CHECKING_ELIGIBILITY'
  | 'STARTING_STANDBY'
  | 'VERIFYING_READINESS'
  | 'QUIESCING_WORKER'
  | 'SWITCHING_ROUTING'
  | 'DRAINING_OLD'
  | 'STOPPING_OLD'
  | 'COMPLETED'
  | 'FAILED';

export interface ActiveTransitionState {
  transitionId: string;
  stage: TransitionStage;
  fromServer: ServerId | null;
  toServer: ServerId | null;
  trigger: TransitionRecord['trigger'];
  startedAt: number;
  updatedAt: number;
  error?: string | null;
}

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export type QuotaModel = 'DAILY_QUOTA' | 'ROLLING_COOLDOWN' | 'MANUAL_RESET' | 'UNKNOWN';

export type RotationMode = 'hybrid' | 'scheduled' | 'failover_only';

export interface ServerState {
  id: ServerId;
  nodeId: 'codepulse' | 'codepulse1';
  status: ServerStatus;
  circuitState: CircuitState;
  runtimeConsumedMs: number;
  runtimeBudgetMs: number;
  runtimeWindowStartedAt: number | null;
  activeSince: number | null;
  cooldownUntil: number | null;
  circuitOpenedUntil: number | null;
  lastHealthCheckAt: number | null;
  lastSuccessfulRequestAt: number | null;
  consecutiveFailures: number;
  lastFailureReason: string | null;
  quotaResetAt: number | null;
}

export interface TransitionRecord {
  epoch: number;
  timestamp: number;
  fromServer: ServerId | null;
  toServer: ServerId | null;
  reason: string;
  trigger: 'scheduled' | 'failover' | 'quota' | 'manual' | 'recovery' | 'init';
}

export interface GatewayMetricsSnapshot {
  totalRequests: number;
  successfulRequests: number;
  failedRequests: number;
  failoverCount: number;
  rotationCount: number;
  deduplicatedFailovers: number;
}

export interface GatewayState {
  schemaVersion: number;
  routingEpoch: number;
  activeServer: ServerId | null;
  servers: Record<ServerId, ServerState>;
  lastRotationAt: number | null;
  nextRotationAt: number | null;
  maintenanceMode: boolean;
  rotationPaused?: boolean;
  sharedDbDegraded?: boolean;
  activeTransition?: ActiveTransitionState | null;
  transitionHistory: TransitionRecord[];
  metrics: GatewayMetricsSnapshot;
  updatedAt: number;
}

export interface GatewayConfig {
  serverAOrigin: string;
  serverBOrigin: string;
  rotationMode: RotationMode;
  rotationIntervalMs: number;
  serverRuntimeBudgetMs: number;
  runtimeReserveMs: number;
  quotaModel: QuotaModel;
  cooldownTtlMs: number;
  healthCheckTimeoutMs: number;
  healthCheckIntervalMs: number;
  failureThreshold: number;
  requestTimeoutMs: number;
  maxFailoverAttempts: number;
  drainTimeoutMs: number;
  allowedOrigins: string[];
  gatewayOriginSecret: string;
  opsAuthSecret: string;
  rotationEnabled?: boolean;
  failoverEnabled?: boolean;
  serverLifecycleMode?: 'manual' | 'http_adapter';
  lifecycleApiUrl?: string;
  lifecycleApiToken?: string;
}

export interface GatewayEnv {
  BACKEND_A_ORIGIN?: string;
  BACKEND_B_ORIGIN?: string;
  BACKEND_ORIGINS?: string;
  ALLOWED_ORIGINS?: string;
  ROTATION_MODE?: string;
  ROTATION_ENABLED?: string;
  FAILOVER_ENABLED?: string;
  SERVER_LIFECYCLE_MODE?: string;
  LIFECYCLE_API_URL?: string;
  LIFECYCLE_API_TOKEN?: string;
  ROTATION_INTERVAL_SECONDS?: string;
  SERVER_RUNTIME_BUDGET_SECONDS?: string;
  RUNTIME_RESERVE_SECONDS?: string;
  QUOTA_MODEL?: string;
  COOLDOWN_TTL_SECONDS?: string;
  HEALTH_CHECK_TIMEOUT_MS?: string;
  HEALTH_CHECK_INTERVAL_SECONDS?: string;
  FAILURE_THRESHOLD?: string;
  REQUEST_TIMEOUT_MS?: string;
  MAX_FAILOVER_ATTEMPTS?: string;
  DRAIN_TIMEOUT_SECONDS?: string;
  GATEWAY_ORIGIN_SECRET?: string;
  OPS_AUTH_SECRET?: string;
  ROUTING_COORDINATOR?: DurableObjectNamespace;
}
