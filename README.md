# Student Submission — Online Food Ordering System (SSED ESE Set B)

| Particular | Details |
|---|---|
| Student | Sharad Krishna Singh |
| University Roll Number | 202401100400170 |
| Forked Repository | https://github.com/Sharad64i/SSED-ESE-Set-B |
| Pull Request (to instructor repo) | https://github.com/atindeRR/SSED-ESE-Set-B/pull/64 |
| Docker Hub | https://hub.docker.com/u/sharad64e |
| Cluster used | Docker Desktop Kubernetes (kind, v1.36.1, single node) |
| Combined Q1 + Q2 PDF report | `docs/SSED-ESE-Set-B_Report_Sharad-Krishna-Singh_202401100400170.pdf` (rebuild with `node scripts/build-report.js` from `docs/report.html`) |

---

## Q1. Containerization and Kubernetes Deployment

### 1. Deliverables map

| Deliverable | Location |
|---|---|
| Backend Dockerfile (multi-stage) | `backend/Dockerfile` |
| Frontend Dockerfile (multi-stage) | `frontend/Dockerfile` |
| Kubernetes manifests | `k8s/00-namespace.yaml` … `k8s/07-ingress.yaml` |
| Q1 verification evidence (command output) | `evidence/q1-kubernetes-verification.txt`, `evidence/q1-api-tests.txt`, `evidence/q1-docker-build-push.txt` |
| Screenshots | `screenshots/q1-frontend-menu.png`, `screenshots/q1-frontend-order-placed.png` |

### 2. Container images

| Component | Image | Public registry link |
|---|---|---|
| Backend (Spring Boot 3.3.5, Java 17) | `sharad64e/food-ordering-backend:1.0` | https://hub.docker.com/r/sharad64e/food-ordering-backend |
| Frontend (Angular 18 + Nginx) | `sharad64e/food-ordering-frontend:1.0` | https://hub.docker.com/r/sharad64e/food-ordering-frontend |

Both Dockerfiles are **multi-stage**:

- `backend/Dockerfile`
  - Stage 1 (`maven:3.9-eclipse-temurin-17`): copies `settings.xml` + `pom.xml`, runs `mvn -s settings.xml dependency:go-offline`, copies `src`, runs `mvn -s settings.xml -DskipTests package`. (`backend/settings.xml` configures the Google Maven Central mirror because `repo.maven.apache.org` was rate-limiting with HTTP 429 during the build.)
  - Stage 2 (`eclipse-temurin:17-jre-alpine`): copies only the repackaged jar, creates non-root user `app` (UID 10001), exposes port 8080, runs `java -jar /app/app.jar`.
- `frontend/Dockerfile`
  - Stage 1 (`node:20-alpine`): `npm install` + `npm run build` (Angular production bundle in `dist/food-ui/browser`).
  - Stage 2 (`nginx:1.27-alpine`): copies the build output to `/usr/share/nginx/html` and the supplied `nginx.conf`, which serves the SPA and reverse-proxies `/api/` and `/actuator/` to `http://backend:8080`.

### 3. Kubernetes resources (`k8s/`)

| File | Resource(s) | Key points |
|---|---|---|
| `00-namespace.yaml` | Namespace `food-ordering` | Isolates all application resources |
| `01-configmap.yaml` | ConfigMap `food-ordering-config` | Non-sensitive config: `DB_HOST=mysql`, `DB_PORT=3306`, `DB_NAME=food`, `APP_PORT=8080`, `SPRING_DATASOURCE_URL=jdbc:mysql://mysql:3306/food` |
| `02-secret.yaml` | Secret `food-ordering-secret` | MySQL root/user/password and backend datasource credentials (`stringData`) |
| `03-database-pvc.yaml` | PVC `mysql-data` (1Gi, RWO) | Dynamically bound via default StorageClass `standard` |
| `04-database.yaml` | Deployment + ClusterIP Service `mysql` | `mysql:8.0`, `Recreate` strategy, PVC mounted at `/var/lib/mysql`, `mysqladmin ping` readiness/liveness probes, requests/limits |
| `05-backend.yaml` | Deployment + ClusterIP Service `backend` | 2 replicas, env from ConfigMap + Secret, **startup/readiness/liveness probes on `/health` (port 8080)**, requests `250m/512Mi`, limits `500m/1Gi`, non-root, Prometheus scrape annotations |
| `06-frontend.yaml` | Deployment + NodePort Service `frontend` | 2 replicas, nginx port 80, HTTP `/` probes, requests `50m/64Mi`, limits `100m/128Mi`, exposed on **NodePort 30080** |
| `07-ingress.yaml` | Ingress `food-ordering-ingress` | Host `food-ordering.local` → `frontend:80` (for clusters with an ingress controller) |

The backend reaches MySQL through Kubernetes Service DNS: `jdbc:mysql://mysql:3306/food` (Service `mysql`, port 3306, in namespace `food-ordering`).

### 4. Reproduce — commands

```bash
# 1. Clone the fork
git clone https://github.com/Sharad64i/SSED-ESE-Set-B.git
cd SSED-ESE-Set-B

# 2. Build the images (multi-stage)
docker build -t sharad64e/food-ordering-backend:1.0 ./backend
docker build -t sharad64e/food-ordering-frontend:1.0 ./frontend

# 3. Push to Docker Hub
docker login
docker push sharad64e/food-ordering-backend:1.0
docker push sharad64e/food-ordering-frontend:1.0

# 4. Create a Kubernetes cluster (choose ONE option)
# Option A (used on this machine): Docker Desktop -> Settings -> Kubernetes -> Enable Kubernetes
# Option B: standalone Kind cluster
kind create cluster --name food-ordering
kubectl config use-context kind-food-ordering
# Load the locally built images into the Kind cluster (optional if the cluster pulls them from Docker Hub;
# Docker Hub images are public: docker pull sharad64e/food-ordering-backend:1.0, docker pull sharad64e/food-ordering-frontend:1.0)
kind load docker-image sharad64e/food-ordering-backend:1.0 sharad64e/food-ordering-frontend:1.0 --name food-ordering
kubectl cluster-info
kubectl get nodes -o wide

# 5. Deploy everything (namespace, ConfigMap, Secret, PVC, MySQL, backend, frontend, Ingress)
kubectl apply -f k8s/

# 6. Wait for rollouts
kubectl rollout status deployment/mysql    -n food-ordering
kubectl rollout status deployment/backend  -n food-ordering
kubectl rollout status deployment/frontend -n food-ordering
kubectl get pods,svc,pvc -n food-ordering

# 7. Access the frontend
# The frontend Service is NodePort 30080. On Docker Desktop Kind (and standalone Kind on Windows/Mac)
# the node port is not on localhost, so forward it:
kubectl port-forward -n food-ordering svc/frontend 30080:80
# Open http://localhost:30080
# (On Minikube: minikube service frontend -n food-ordering --url ; on Linux Kind: http://<kind-node-ip>:30080)

# 8. API checks through the frontend proxy (Nginx -> backend Service)
curl http://localhost:30080/api/menu
curl -X POST http://localhost:30080/api/orders \
  -H "Content-Type: application/json" \
  -d '{"items":[{"id":1,"name":"Margherita Pizza","price":249}]}'

# 9. Direct backend checks (port-forward the backend Service)
#    (host port 18080 is used below because 8080 was already occupied on the author's machine;
#     any free local port works)
kubectl port-forward -n food-ordering svc/backend 18080:8080
curl http://localhost:18080/health
curl http://localhost:18080/api/menu
```

### 5. URLs

| Endpoint | URL |
|---|---|
| Frontend UI | http://localhost:30080 (via `kubectl port-forward -n food-ordering svc/frontend 30080:80`) |
| Menu API (via frontend proxy) | http://localhost:30080/api/menu |
| Orders API (via frontend proxy) | POST http://localhost:30080/api/orders |
| Backend health | http://localhost:18080/health (via `kubectl port-forward -n food-ordering svc/backend 18080:8080`) |
| Prometheus metrics | http://localhost:18080/actuator/prometheus (also proxied at http://localhost:30080/actuator/prometheus) |
| Ingress (with an ingress controller) | http://food-ordering.local (host header) |

> On the Docker Desktop kind cluster, `kubectl port-forward` is used to reach the NodePort Service from Windows. On Minikube, `minikube service frontend -n food-ordering --url` exposes the same NodePort directly.

### 6. Verification

```text
$ kubectl get pods -n food-ordering
NAME                        READY   STATUS    RESTARTS   AGE
backend-554d9844d7-2cfr9    1/1     Running   0          3m
backend-554d9844d7-pmmzf    1/1     Running   0          3m
frontend-796f65867b-6kxcj   1/1     Running   0          3m
frontend-796f65867b-t2q48   1/1     Running   0          3m
mysql-c678cbf94-dkx2f       1/1     Running   0          3m

$ kubectl get svc -n food-ordering
NAME       TYPE        CLUSTER-IP      EXTERNAL-IP   PORT(S)        AGE
backend    ClusterIP   10.96.106.124   <none>        8080/TCP       3m
frontend   NodePort    10.96.191.216   <none>        80:30080/TCP   3m
mysql      ClusterIP   10.96.66.220    <none>        3306/TCP       3m

$ kubectl get pvc -n food-ordering
NAME         STATUS   VOLUME                                     CAPACITY   ACCESS MODES   STORAGECLASS   AGE
mysql-data   Bound    pvc-a777b7ac-eee8-4841-a5bb-8941e346039e   1Gi        RWO            standard       3m

$ curl http://localhost:30080/api/menu
[{"id":1,"price":249,"name":"Margherita Pizza"},{"id":2,"price":129,"name":"Veg Burger"},{"id":3,"price":199,"name":"Pasta Alfredo"}]

$ curl -X POST http://localhost:30080/api/orders -H "Content-Type: application/json" -d '{"items":[{"id":1,"name":"Margherita Pizza","price":249}]}'
{"message":"Demo order received","orderId":"FOOD-1797585531966","items":[{"id":1,"name":"Margherita Pizza","price":249}]}
```

UI screenshots: `screenshots/q1-frontend-menu.png` (menu loaded) and `screenshots/q1-frontend-order-placed.png` (demo order confirmation). Full command output is saved in `evidence/`.

### 7. Cleanup

```bash
kubectl delete namespace food-ordering
```

---

## Q2. Performance Monitoring, Dashboarding and Alerting

### 1. Deliverables map

| Deliverable | Location |
|---|---|
| Prometheus scrape configuration | `prometheus/prometheus.yml`, `monitoring/01-prometheus-config.yaml` |
| Prometheus deployment (with RBAC for Pod discovery) | `monitoring/02-prometheus.yaml` |
| kube-state-metrics (for Backend Pod Availability panel) | `monitoring/07-kube-state-metrics.yaml` |
| Grafana datasource + dashboard provider + deployment | `monitoring/03-grafana-datasources.yaml`, `monitoring/04-grafana-dashboard-provider.yaml`, `monitoring/06-grafana.yaml` |
| Grafana dashboard JSON (source + live export) | `grafana/food-ordering-dashboard.json`, `grafana/food-ordering-dashboard-export.json` |
| Alert rule payload + export | `grafana/alert-rule-payload.json`, `grafana/alert-rule-export.json` |
| Controlled load / latency test script | `scripts/load-test.js` |
| Metrics endpoint evidence, target status, PromQL outputs, alert status | `evidence/q2-monitoring-verification.txt`, `evidence/q2-promql-queries.txt`, `evidence/q2-alert-rule.txt`, `evidence/q2-final-verification.txt` |
| Screenshots (targets, PromQL, dashboard, alert states Normal/Pending/Firing) | `screenshots/q2-prometheus-targets.png`, `screenshots/q2-promql-query1.png` … `query3.png`, `screenshots/q2-grafana-dashboard.png`, `screenshots/q2-grafana-alert-normal.png`, `screenshots/q2-grafana-alert-pending.png`, `screenshots/q2-grafana-alert-firing.png` (+ earlier run `q2-grafana-alert-rule.png`) |

### 2. Application metrics (Part A — Spring Boot Actuator + Micrometer)

The supplied backend already had Spring Boot Actuator and the Micrometer Prometheus registry enabled (`backend/pom.xml`, `management.endpoints.web.exposure.include=health,info,prometheus`, `management.prometheus.metrics.export.enabled=true`). Two additions were made:

- `management.metrics.distribution.percentiles-histogram.http.server.requests=true` in `backend/src/main/resources/application.properties` — makes Micrometer export `http_server_requests_seconds_bucket{le=...}` histogram buckets, which are required for `histogram_quantile()` (p95) and therefore for the latency panel and alert rule. The updated backend image was rebuilt, pushed and rolled out.
- Two controlled demonstration endpoints in `backend/src/main/java/edu/lab/food/MenuController.java` (allowed by the exam instructions: "You may modify the supplied source code and configuration to complete the tasks"):
  - `GET /api/slow?ms=1500` — sleeps for the given milliseconds (default 1500 ms, max 10000 ms) and returns a JSON response. Used to generate real latency above the 1 s alert threshold.
  - `GET /api/fail` — returns HTTP 500. Used to generate real 5xx responses for the error-rate panel.
  - Existing `/api/menu`, `/api/orders`, `/health` are unchanged.

Metrics endpoint verified on a running backend Pod:

```bash
curl http://localhost:18080/actuator/prometheus     # kubectl port-forward -n food-ordering svc/backend 18080:8080
# also reachable through the frontend Nginx proxy:
curl http://localhost:30080/actuator/prometheus
```

Sample output is recorded in `evidence/q2-monitoring-verification.txt` (`http_server_requests_seconds_count`, `_sum`, `_bucket` with labels `uri`, `method`, `status`, `outcome`, plus JVM/process metrics).

### 3. Prometheus (scrape configuration and target verification)

`monitoring/` deploys Prometheus (`prom/prometheus:v2.55.1`), Grafana (`grafana/grafana:11.3.1`) and kube-state-metrics (`v2.13.0`) into a dedicated `monitoring` Namespace, with readiness/liveness probes and resource requests/limits.

Scrape jobs in `prometheus/prometheus.yml` (= ConfigMap `prometheus-config`):

| Job | Target | Purpose |
|---|---|---|
| `food-ordering-service` | Static Service target **`backend.food-ordering.svc.cluster.local:8080`**, path `/actuator/prometheus` (labels `namespace=food-ordering`, `app=food-ordering-backend`, `scrape_source=service`) | **Explicitly scrapes the backend ClusterIP Service** in the `food-ordering` namespace (assignment requirement); shows a Service-level target UP |
| `food-ordering-spring` | Kubernetes **Pod** service discovery (`role: pod`, namespace `food-ordering`, label `app=backend`, port 8080), path `/actuator/prometheus` | Scrapes **every** backend replica individually and attaches `pod`, `namespace`, `app` labels; used by dashboard/alert queries (job filter) |
| `kube-state-metrics` | `kube-state-metrics.monitoring.svc.cluster.local:8080` | `kube_pod_status_ready` for the Backend Pod Availability panel |
| `prometheus` | `localhost:9090` | Prometheus self-monitoring |

> **Why both a Service target and Pod discovery?** The assignment asks Prometheus to scrape the backend Service in `food-ordering`, so the `food-ordering-service` job targets the Service DNS name `backend.food-ordering.svc.cluster.local:8080` directly. Because the application runs 2 backend replicas, a single Service-level scrape is pinned to one random Pod per connection and would miss the other replica's counters, so the `food-ordering-spring` job additionally uses Kubernetes Pod service discovery (`kubernetes_sd_configs`, with a ServiceAccount + ClusterRole/Binding in `monitoring/02-prometheus.yaml`) to scrape both backend Pods every 15 s. Dashboard panels, the alert rule and the documented PromQL queries select `job="food-ordering-spring"` so the two jobs are never double-counted.

Target verification (`evidence/q2-monitoring-verification.txt`, `screenshots/q2-prometheus-targets.png`):

```text
$ kubectl get pods -n monitoring
grafana-...              1/1 Running
kube-state-metrics-...   1/1 Running
prometheus-...           1/1 Running

# Prometheus UI -> Status -> Targets (http://localhost:19090/targets)
food-ordering-service (1/1 up)
  http://backend.food-ordering.svc.cluster.local:8080/actuator/prometheus  UP
food-ordering-spring (2/2 up)
  http://10.244.0.19:8080/actuator/prometheus  UP  pod=backend-96bd7c989-4hlbf
  http://10.244.0.18:8080/actuator/prometheus  UP  pod=backend-96bd7c989-7dcqw
kube-state-metrics (1/1 up)   UP
prometheus (1/1 up)           UP
```

### 4. PromQL queries, outputs and interpretation (Part A)

The assignment's three queries are shown below with an explicit `job="food-ordering-spring"` selector — needed here only because the deployment also keeps the supplementary Service-level scrape job (`food-ordering-service`) active; without the job selector the same counters would be summed twice. The metric names, aggregation and semantics are exactly the assignment's queries.

Run against the live Prometheus (`http://localhost:19090/graph`) while `scripts/load-test.js` was sending controlled traffic (9 minutes). Full outputs: `evidence/q2-promql-queries.txt`; screenshots: `screenshots/q2-promql-query1.png` … `q2-promql-query3.png`.

| # | Query | Output during test | Interpretation |
|---|---|---|---|
| 1 | `sum(rate(http_server_requests_seconds_count{job="food-ordering-spring"}[5m]))` | **11.81 req/s** at steady load (idle ≈ 0.15 req/s) | Total HTTP request rate handled by the backend Pods, averaged over 5 minutes. |
| 2 | `histogram_quantile(0.95, sum by (le) (rate(http_server_requests_seconds_bucket{job="food-ordering-spring"}[5m])))` | **1.757 s** at steady load (idle ≈ 0.005 s) | 95% of HTTP requests completed within this time. The controlled test calls `/api/slow?ms=1500`, pushing p95 above the 1 s alert threshold. |
| 3 | `sum(rate(http_server_requests_seconds_count{job="food-ordering-spring", status=~"5.."}[5m]))` | **1.660 req/s** at steady load (idle = 0) | Rate of HTTP 5xx server errors. `/api/fail` returns HTTP 500 to demonstrate error-rate monitoring. |

### 5. Grafana dashboard (Part B)

Grafana is provisioned with a Prometheus data source (`http://prometheus.monitoring.svc.cluster.local:9090`, default, uid `prometheus`) and the dashboard **Food Ordering Application Performance** (uid `food-ordering-performance`, folder *Food Ordering*), auto-loaded from ConfigMap `grafana-dashboard-food-ordering` which is generated from `grafana/food-ordering-dashboard.json`.

| Panel | Visualization | Query | Screenshot value (during test; screenshot captured ~2.5 min after load start while rate was still ramping; steady-state values are higher — see `evidence/q2-final-verification.txt`) |
|---|---|---|---|
| HTTP Request Rate | Time series (req/s) | `sum(rate(http_server_requests_seconds_count{job="food-ordering-spring", uri!~"/actuator/.*"}[5m]))` | mean 2.84, max 6.11 req/s |
| 95th Percentile HTTP Response Latency | Time series (s) with 1 s red threshold line | `histogram_quantile(0.95, sum by (le) (rate(http_server_requests_seconds_bucket{job="food-ordering-spring", uri!~"/actuator/.*"}[5m])))` | mean 1.46, max 1.76 s |
| HTTP 5xx Response Rate | Time series (req/s) | `sum(rate(http_server_requests_seconds_count{job="food-ordering-spring", status=~"5.."}[5m]))` | mean 0.401, max 0.864 req/s |
| Backend Pod Availability (Ready) | Stat (green/orange/red thresholds) | `sum(kube_pod_status_ready{namespace="food-ordering", condition="true", pod=~"backend-.*"})` | **2** ready pods |

Dashboard screenshot: `screenshots/q2-grafana-dashboard.png`. Live export: `grafana/food-ordering-dashboard-export.json`.

### 6. Alert rule (Part C)

Rule **“Food Ordering API p95 latency > 1s for 2 minutes”** (uid `food-ordering-p95-latency-rule`, folder *Food Ordering*, group `food-ordering-latency`) — committed in `grafana/alert-rule-payload.json`, exported live in `grafana/alert-rule-export.json`, status evidence in `evidence/q2-alert-rule.txt`, state screenshots `screenshots/q2-grafana-alert-normal.png`, `screenshots/q2-grafana-alert-pending.png`, `screenshots/q2-grafana-alert-firing.png` (and an earlier-run capture `screenshots/q2-grafana-alert-rule.png`):

- **Evaluation interval:** every 30 s.
- **Pending period (`for`):** 2 minutes.
- **Queries:** `A` = p95 latency (`histogram_quantile(0.95, sum by (le) (rate(http_server_requests_seconds_bucket{job="food-ordering-spring", uri!~"/actuator/.*"}[5m])))`), `B` = total request rate (`sum(rate(http_server_requests_seconds_count{job="food-ordering-spring", uri!~"/actuator/.*"}[5m]))`).
- **Alert condition (`C`, Math):** `$A > 1 && $B > 0.1`.
- **No-data handling:** `noDataState: OK`, `execErrState: Error`.
- **Labels:** `severity=warning`, `service=food-ordering-backend`, `namespace=food-ordering`. **Summary:** “Food Ordering backend p95 HTTP latency is above 1 second”.

**Avoiding false alerts when idle:** a pure `p95 > 1s` rule can misfire with little traffic (one slow probe skews the percentile) or when there is no data. The math condition requires **both** `p95 > 1 s` **and** request rate `> 0.1 req/s`; `noDataState: OK` keeps the rule inactive when no series are returned. During normal idle operation the rule stays **Normal/inactive**; it only entered **Pending** once real load with high latency (> 0.1 req/s and p95 > 1 s) was sent.

**Controlled demonstration (`node scripts/load-test.js 480`):** sends `GET /api/slow?ms=1500` every 150 ms, `GET /api/fail` every 600 ms and `GET /api/menu` every 300 ms through `http://127.0.0.1:30080` (frontend Nginx → backend Service → both backend Pods).

| Time (UTC) | Event |
|---|---|
| before 10:42:56 | Idle traffic: rule **Normal** (inactive). Rule view shows Query A p95 ≈ 0.0028 s (< 1 s) and Query B ≈ 0.33 req/s → math condition false (`0`). Screenshot: `screenshots/q2-grafana-alert-normal.png` |
| 10:42:56 | Controlled load test starts; p95 rises to ~1.75 s while request rate climbs. |
| 10:43:10 | Condition becomes true → alert instance enters **Pending** (`activeAt=2026-12-18T10:43:10Z`), 2-minute `for` timer starts. Screenshot: `screenshots/q2-grafana-alert-pending.png` (badge **Pending**, A = 1.7551 s, B = 1.31833 req/s, math condition true). |
| 10:45:10 | 2-minute pending period elapses → rule **Firing** (`state=firing`, alert instance `Alerting`, value `1`). Screenshot: `screenshots/q2-grafana-alert-firing.png` (badge **Firing**, A = 1.75692 s, B = 5.79355 req/s, math condition true → Series 1 value `1`). |
| 10:50:56 | Controlled load test completes (3066 × `/api/slow`, 789 × `/api/fail`, 1545 × `/api/menu`, 0 errors). |
| 10:56:17 | After the 5-minute rate window drains: p95 = 0.01353 s, rate = 0.33333 req/s → condition false → rule returns to **Normal/inactive** (`state=inactive`, `health=ok`). All four dashboard panels still return data (rate 0.333 req/s, p95 0.00143 s, 5xx 0, ready pods 2). |

The rule-view screenshots show the state badges (**Normal → Pending → Firing**), evaluation interval (Every 30s), labels, queries A/B with live values and the math condition `$A > 1 && $B > 0.1`. External email delivery is not required by the exam; the alert state is visible in Grafana's Alerting UI and API. After the load test stops and the 5-minute rate window drains, the metric conditions become false again and the alert automatically resolves back to **Normal** — confirming the rule triggers only when p95 latency exceeds 1 second **with sufficient traffic**.

### 7. Reproduce — commands

```bash
# 1. Deploy monitoring stack (Prometheus, Grafana, kube-state-metrics, RBAC, ConfigMaps)
kubectl apply -f monitoring/

kubectl rollout status deployment/prometheus       -n monitoring
kubectl rollout status deployment/kube-state-metrics -n monitoring
kubectl rollout status deployment/grafana          -n monitoring
kubectl get pods,svc -n monitoring

# 2. Port-forward Prometheus and Grafana
kubectl port-forward -n monitoring svc/prometheus 19090:9090
kubectl port-forward -n monitoring svc/grafana    13000:3000

# 3. Open:
#    Prometheus targets : http://localhost:19090/targets   (food-ordering-service 1/1 UP + food-ordering-spring 2/2 UP)
#    Prometheus graph   : http://localhost:19090/graph
#    Grafana            : http://localhost:13000  (admin / admin)
#        Dashboard: Dashboards -> Food Ordering -> Food Ordering Application Performance
#        Alerting : Alerting -> Alert rules -> Food Ordering -> Food Ordering API p95 latency > 1s for 2 minutes

# 4. Generate controlled traffic (optional; default target http://127.0.0.1:30080, override with LOAD_BASE)
node scripts/load-test.js 480
#    Alert goes Normal (idle) -> Pending (~within 1 min of load) -> Firing (after the 2-minute pending period)

# 5. Check targets, PromQL and alert state from the command line
curl "http://localhost:19090/api/v1/targets"
curl --get "http://localhost:19090/api/v1/query" --data-urlencode 'query=sum(rate(http_server_requests_seconds_count{job="food-ordering-spring"}[5m]))'
curl --get "http://localhost:19090/api/v1/query" --data-urlencode 'query=histogram_quantile(0.95, sum by (le) (rate(http_server_requests_seconds_bucket{job="food-ordering-spring"}[5m])))'
curl --get "http://localhost:19090/api/v1/query" --data-urlencode 'query=sum(rate(http_server_requests_seconds_count{job="food-ordering-spring", status=~"5.."}[5m]))'
curl -u admin:admin http://localhost:13000/api/prometheus/grafana/api/v1/rules
```

> The alerts and dashboard queries use `job="food-ordering-spring"` (the Pod-discovery job). If you prefer to run the assignment's bare queries without the job selector, temporarily remove the supplementary `food-ordering-service` job so counters are not summed twice.

Re-creating the provisioned alert rule on a fresh cluster (it was created through Grafana's provisioning API; the folder UID is instance-specific):

```bash
FOLDER_UID=$(curl -s -u admin:admin http://localhost:13000/api/folders | python -c "import sys,json; print([f['uid'] for f in json.load(sys.stdin) if f['title']=='Food Ordering'][0])")
sed "s/ag7mufreq6hhcc/$FOLDER_UID/" grafana/alert-rule-payload.json > /tmp/alert-rule.json
curl -s -u admin:admin -H "Content-Type: application/json" -X POST \
  --data @/tmp/alert-rule.json http://localhost:13000/api/v1/provisioning/alert-rules
```

### 8. URLs (monitoring)

| Endpoint | URL |
|---|---|
| Prometheus UI | http://localhost:19090 (via `kubectl port-forward -n monitoring svc/prometheus 19090:9090`) |
| Prometheus targets | http://localhost:19090/targets |
| Prometheus graph / PromQL | http://localhost:19090/graph |
| Grafana UI (admin / admin) | http://localhost:13000 (via `kubectl port-forward -n monitoring svc/grafana 13000:3000`) |
| Grafana dashboard | http://localhost:13000/d/food-ordering-performance/food-ordering-application-performance |
| Grafana alert rules | http://localhost:13000/alerting/grafana/food-ordering-p95-latency-rule/view |
| Backend metrics (in-cluster) | http://backend.food-ordering.svc.cluster.local:8080/actuator/prometheus |
| Backend metrics (host) | http://localhost:18080/actuator/prometheus or http://localhost:30080/actuator/prometheus |

### 9. Verification and evidence (Part D)

- **Prometheus target status:** `screenshots/q2-prometheus-targets.png`, `evidence/q2-monitoring-verification.txt` (backend Service target `backend.food-ordering.svc.cluster.local:8080` UP, both backend Pods UP, kube-state-metrics UP, prometheus UP).
- **Metrics endpoint:** `evidence/q2-monitoring-verification.txt` (sample `/actuator/prometheus` output, 260+ metric lines, histogram buckets present).
- **PromQL queries and outputs:** `screenshots/q2-promql-query1.png`, `screenshots/q2-promql-query2.png`, `screenshots/q2-promql-query3.png`; `evidence/q2-promql-queries.txt`.
- **Dashboard with collected data:** `screenshots/q2-grafana-dashboard.png` (all four panels populated during the load test); JSON `grafana/food-ordering-dashboard.json` + `grafana/food-ordering-dashboard-export.json`. All four panel queries were also executed directly against the Grafana-provisioned Prometheus data source and returned non-empty results (`evidence/q2-final-verification.txt`).
- **Alert rule and evaluation status:** `screenshots/q2-grafana-alert-normal.png`, `screenshots/q2-grafana-alert-pending.png`, `screenshots/q2-grafana-alert-firing.png` (and earlier-run `screenshots/q2-grafana-alert-rule.png`); `evidence/q2-alert-rule.txt` (rule JSON, status API, timeline, load-test log); `evidence/q2-final-verification.txt`; `grafana/alert-rule-payload.json`, `grafana/alert-rule-export.json`.

### 9.1 Final verification checklist

| Item | Result | Evidence |
|---|---|---|
| Backend Service scrape target `backend.food-ordering.svc.cluster.local:8080` | **UP** (`food-ordering-service 1/1 up`); Pod-discovery job also UP (`2/2`) | `screenshots/q2-prometheus-targets.png`, `evidence/q2-final-verification.txt` |
| Panel 1 — HTTP Request Rate | Returns live series; 11.61 req/s at steady load during test (screenshot shows the ramp-up: mean 2.84, max 6.11 req/s) | `screenshots/q2-grafana-dashboard.png`, `evidence/q2-final-verification.txt` |
| Panel 2 — 95th Percentile HTTP Response Latency | Returns live series; ~0.003 s idle → 1.757 s under latency load (above 1 s line) | `screenshots/q2-grafana-dashboard.png`, `evidence/q2-final-verification.txt` |
| Panel 3 — HTTP 5xx Response Rate | Returns live series; 0 idle → 1.660 req/s during `/api/fail` test | `screenshots/q2-grafana-dashboard.png`, `evidence/q2-final-verification.txt` |
| Panel 4 — Backend Pod Availability (Ready) | Returns **2** ready backend Pods from kube-state-metrics | `screenshots/q2-grafana-dashboard.png`, `evidence/q2-final-verification.txt` |
| Alert triggers only when p95 > 1 s **and** traffic > 0.1 req/s | Idle: p95 0.00283 s → **Normal**; under load: p95 1.755 s and rate > 0.1 req/s → **Pending** at 10:43:10 UTC → **Firing** at 10:45:10 UTC; after load stops, p95 0.0135 s → returns to **Normal/inactive** at 10:56:17 UTC | Normal/Pending/Firing screenshots, `evidence/q2-alert-rule.txt`, `evidence/q2-final-verification.txt` |

### 10. Cleanup

```bash
kubectl delete -f monitoring/
```

---

# SET B — ESE Question Paper SSED (AI316B)

## Task: Deployment of Fullstack Applications in Kubernetes

| Particular | Details |
|---|---|
| Task | Deployment and Monitoring of an Online Food Ordering System |
| Duration | 3 Hours |
| Maximum Marks | 100 |
| Questions | 2 (50 marks each) |

## General Instructions

1. Attempt both questions. Both questions are based on the **same Online Food Ordering application** supplied in the Set B starter project.
2. Use Minikube, Kind, or any available Kubernetes cluster.
3. Build and push application images to Docker Hub or another accessible container registry.
4. Use standard Kubernetes resources and YAML manifests. Do not use cloud-provider-specific services.
5. Use Ingress where available; otherwise use NodePort or `kubectl port-forward`.
6. Use the supplied Angular frontend, Java Spring Boot backend, and MySQL database as the application baseline.
7. You may modify the supplied source code and configuration to complete the tasks.
8. Submit source code, Dockerfiles, Kubernetes manifests, Prometheus configuration, Grafana dashboard export, screenshots, and a README containing commands and URLs.
9. **Fork the Repository:** Before cloning the starter project, students must fork the official Set A repository into their own GitHub account.

10. **Clone Your Fork:** Clone the forked repository to your local system. Do not directly clone the instructor's original repository.

11. **Work on Your Fork:** Complete all tasks, including Dockerfiles, Kubernetes manifests, Prometheus configuration, Grafana dashboard exports, and documentation, within your forked repository.

12. **Commit and Push:** Commit your changes regularly with meaningful commit messages and push them to your forked GitHub repository.

13. **Create a Pull Request:** Once all tasks are completed, create a Pull Request (PR) from your forked repository to the original instructor repository.

14. **PR Documentation:** Include your name, university roll number, deployment details, application URL, and a summary of completed tasks in the Pull Request description.

15. **Final Submission:** Submit the following on Moodle:
    - GitHub repository URL (forked repository).
    - Pull Request URL.
    - Completed project source code and configuration files.
    - Screenshots and evidence of successful deployment and monitoring.
    - README.md containing setup instructions, application URLs, and verification steps.

**Important:** Submission through a GitHub Pull Request is mandatory. Submissions without a valid Pull Request will be considered incomplete.

---

# Q1. Containerization and Kubernetes Deployment of the Online Food Ordering System (50 Marks)

## Scenario

A food delivery company wants to deploy an Online Food Ordering System. Customers can browse a sample menu, select food items, and place demo orders.

The supplied starter application contains:

- **Frontend:** Angular application.
- **Backend:** Java Spring Boot REST API.
- **Database:** MySQL configuration and service.
- **API endpoints:** `/api/menu`, `/api/orders`, `/health`, and `/actuator/prometheus`.

Your task is to containerize the application and deploy it on Kubernetes.

### Part A — Docker Containerization (10 Marks)

1. Review the supplied Angular and Spring Boot source code.
2. Create or optimize Dockerfiles for the Angular frontend and Spring Boot backend.
3. Use multi-stage builds to separate build-time and runtime environments.
4. Build and tag both images.
5. Push both images to Docker Hub or another accessible registry.
6. Configure the backend's MySQL connection using environment variables.

### Part B — Kubernetes Deployment (30 Marks)

Create and apply Kubernetes manifests to deploy the application.

1. Create a Namespace named `food-ordering`.
2. Create Deployments for frontend, backend, and MySQL.
3. Create ClusterIP Services for backend and MySQL.
4. Expose the frontend using Ingress or NodePort.
5. Create a ConfigMap for non-sensitive configuration such as database host, database name, and application port.
6. Create a Secret for MySQL credentials.
7. Create a PVC for MySQL data persistence.
8. Configure CPU and memory requests and limits for frontend and backend.
9. Configure liveness and readiness probes for the Spring Boot backend using `/health`.
10. Configure the backend to use Kubernetes Service DNS to connect to MySQL.
11. Verify that the frontend can retrieve the menu and submit a demo order through the backend.

### Verification

- `kubectl get pods -n food-ordering` shows the application Pods Running/Ready.
- `kubectl get svc -n food-ordering` shows the expected Services.
- `kubectl get pvc -n food-ordering` shows the database PVC Bound, where dynamic provisioning is available.
- The frontend is accessible through the configured URL or port-forward.
- The menu loads and a demo order request returns a successful response.

### Q1 Deliverables

- Angular and Spring Boot Dockerfiles.
- Docker image names and registry links.
- Namespace, Deployment, Service, ConfigMap, Secret, PVC, and Ingress/NodePort manifests.
- Screenshots or command output showing successful deployment.
- Application URL and test evidence for menu retrieval and demo order submission.

**Expected Outcome:** The Online Food Ordering frontend, backend, and MySQL database are containerized and deployed on Kubernetes, with working service connectivity, configuration, health probes, and persistent database storage.

### Q1 Marking Scheme

| Component | Marks |
|---|---:|
| Frontend and backend Dockerfiles/builds | 6 |
| Image tagging and registry push | 4 |
| Namespace, Deployments and Services | 10 |
| ConfigMap and Secret | 4 |
| MySQL PVC and persistence configuration | 4 |
| Ingress/NodePort and application connectivity | 4 |
| Resource requests/limits and health probes | 4 |
| Demonstration and deployment evidence | 4 |
| Documentation and submission quality | 4 |
| **Total** | **50** |

---

# Q2. Performance Monitoring, Dashboarding and Alerting for the Online Food Ordering System (50 Marks)

## Scenario

The Online Food Ordering System has been deployed successfully. The company wants to monitor API traffic, response latency, and server errors to ensure a responsive customer experience.

Continue working with the **same Online Food Ordering deployment from Q1**. Do not create a different application.

### Part A — Application Metrics and Prometheus (20 Marks)

1. Verify that the Spring Boot application exposes Prometheus-compatible metrics at `/actuator/prometheus`.
2. Ensure Spring Boot Actuator and the Micrometer Prometheus registry are enabled.
3. Configure Prometheus to scrape the backend Service in the `food-ordering` Namespace.
4. Verify that the backend scrape target is `UP`.
5. Execute and explain these PromQL queries. The metric names below are standard Micrometer HTTP server metric names; adapt them only if the deployed instrumentation differs.

**Query 1 — HTTP request rate**
```promql
sum(rate(http_server_requests_seconds_count[5m]))
```

**Query 2 — 95th percentile HTTP response latency**
```promql
histogram_quantile(
  0.95,
  sum by (le) (
    rate(http_server_requests_seconds_bucket[5m])
  )
)
```

**Query 3 — HTTP 5xx response rate**
```promql
sum(rate(http_server_requests_seconds_count{status=~"5.."}[5m]))
```

### Part B — Grafana Dashboard (15 Marks)

Connect Grafana to Prometheus and create a dashboard named **Food Ordering Application Performance**.

Include the following panels:

1. HTTP request rate over time.
2. 95th percentile HTTP response latency.
3. HTTP 5xx response rate.
4. Backend Pod availability or readiness, if kube-state-metrics is available.

For each panel, provide a meaningful title, correct query, and suitable visualization.

### Part C — Alerting (10 Marks)

Create one Grafana alert rule:

- Alert condition: 95th percentile HTTP response latency exceeds 1 second for 2 consecutive minutes.
- Use a minimum-traffic condition or explain how you avoid false alerts when there are no requests.
- Configure an alert evaluation interval and a meaningful rule name.
- Demonstrate the alert rule using a controlled test condition or simulated metric if necessary. External email delivery is not required.

### Part D — Verification and Documentation (5 Marks)

1. Demonstrate the Prometheus target status.
2. Demonstrate all dashboard panels with collected data.
3. Show the configured alert rule and its evaluation status.
4. Submit the Prometheus configuration, Grafana dashboard JSON export, screenshots, and PromQL queries.

### Q2 Deliverables

- Spring Boot metrics endpoint evidence.
- Prometheus scrape configuration.
- Three PromQL queries and their output screenshots.
- Grafana dashboard JSON export.
- Dashboard screenshots showing the required panels.
- Alert rule configuration and screenshot.
- Short README explaining how to reproduce the monitoring setup.

**Expected Outcome:** The deployed Online Food Ordering application is monitored through Prometheus, visualized in Grafana, and protected by a latency alert rule.

### Q2 Marking Scheme

| Component | Marks |
|---|---:|
| Spring Boot Actuator and Prometheus metrics | 6 |
| Prometheus scrape configuration and target verification | 6 |
| Three PromQL queries and interpretation | 8 |
| Grafana data source and dashboard panels | 15 |
| Alert rule configuration and demonstration | 10 |
| Documentation and evidence | 5 |
| **Total** | **50** |

---

## Examiner Notes

1. Students may use `kube-prometheus-stack` or manually deployed Prometheus and Grafana.
2. Prometheus must be able to reach the Spring Boot metrics endpoint through a Kubernetes Service or another documented in-cluster target.
3. Micrometer metric names and labels may vary with application versions and configuration. Accept equivalent working PromQL queries when students document the metrics exposed by their application.
4. Pod readiness metrics may require kube-state-metrics. If it is not available in the examination cluster, assess the application metrics panels and allow students to document the missing cluster-level exporter.
5. HPA is not required in this Set B paper.
6. Use the cluster's default StorageClass for PVC provisioning where available. If dynamic provisioning is unavailable, assess the PVC manifest and documented storage limitation fairly.
7. Award marks for working, verifiable configurations rather than the mere presence of YAML files.
