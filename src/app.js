import { JsonStore } from "./store.js";
import { EventBus } from "./bus.js";
import { SourceRegistry } from "./sources.js";
import { MetricsEngine } from "./metrics.js";
import { AlertEngine } from "./alerts.js";
import { DashboardBuilder } from "./dashboards.js";
import { ReportEngine, EmailDispatcher } from "./reports.js";
import { EmbedService } from "./embed.js";
import { ApiKeyService } from "./apikeys.js";
import { seed } from "./seed.js";

export function createApp({ dataDir } = {}) {
  const store = new JsonStore({ dir: dataDir });
  const bus = new EventBus();
  const sources = new SourceRegistry(store);
  const metrics = new MetricsEngine(store, sources);
  const alerts = new AlertEngine(store, metrics, bus);
  const dashboards = new DashboardBuilder(store, metrics);
  const email = new EmailDispatcher();
  const reports = new ReportEngine(store, metrics, dashboards, email);
  const embed = new EmbedService();
  const apiKeys = new ApiKeyService(store);

  seed(store, sources, metrics, dashboards);

  return { store, bus, sources, metrics, alerts, dashboards, reports, email, embed, apiKeys };
}