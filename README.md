# Student Submission — Online Food Ordering System (SSED ESE Set B)

| Particular | Details |
|---|---|
| Student | Sharad Krishna Singh |
| University Roll Number | 202401100400170 |
| Forked Repository | https://github.com/Sharad64i/SSED-ESE-Set-B |
| Pull Request (to instructor repo) | https://github.com/atindeRR/SSED-ESE-Set-B/pull/64 |
| Docker Hub | https://hub.docker.com/u/sharad64e |
| Cluster used | Docker Desktop Kubernetes (kind, v1.36.1, single node) |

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
  - Stage 1 (`maven:3.9-eclipse-temurin-17`): copies `pom.xml`, runs `mvn dependency:go-offline`, copies `src`, runs `mvn -DskipTests package`.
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

# 4. Use any Kubernetes cluster. On this machine: Docker Desktop -> Settings -> Kubernetes -> Enable Kubernetes
kubectl cluster-info

# 5. Deploy everything
kubectl apply -f k8s/

# 6. Wait for rollouts
kubectl rollout status deployment/mysql    -n food-ordering
kubectl rollout status deployment/backend  -n food-ordering
kubectl rollout status deployment/frontend -n food-ordering

# 7. Access the frontend (NodePort 30080 is forwarded to localhost)
kubectl port-forward -n food-ordering svc/frontend 30080:80
# Open http://localhost:30080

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
