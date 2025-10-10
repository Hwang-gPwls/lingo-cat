# 🐱 Kaia - Slack 실시간 번역 봇

> **언어**: [English](README.md) | [한국어](README_KO.md)

Kaia는 Google의 Gemini AI를 사용하여 한국어, 일본어, 영어 간 메시지를 자동으로 감지하고 번역하는 Slack 실시간 번역 봇입니다.

## 주요 기능

- 🌍 **자동 언어 감지**: Gemini AI를 사용하여 메시지의 원본 언어를 자동으로 감지
- 🔄 **스마트 다국어 번역**: 한국어 ↔ 일본어, 영어 → 한국어 번역 지원
- 🎯 **혼합 언어 지원**: 여러 언어가 섞인 메시지를 지능적으로 처리
- 🧵 **스레드 모드**: 채널 노이즈를 최소화하기 위해 스레드에 번역 결과 게시
- 🤖 **봇 루프 방지**: 번역 루프를 방지하는 스마트 중복 제거
- 📊 **메트릭 및 모니터링**: 내장된 헬스 체크 및 성능 메트릭
- ⚡ **고성능**: gemini-2.0-flash-exp 모델로 빠른 응답 속도 (~2-4초)
- 🔒 **보안 우선**: 비루트 사용자로 실행되는 보안 모범 사례 적용
- ☁️ **프로덕션 준비 완료**: AWS EKS에 LoadBalancer 및 HPA와 함께 배포

## 사전 요구사항

- Node.js 20+
- 관리자 권한이 있는 Slack 워크스페이스
- Google Gemini API 키
- Kubernetes 클러스터 (프로덕션 배포용)

## 빠른 시작

### 1. 저장소 클론

```bash
git clone https://github.com/yourusername/lingo-cat.git
cd lingo-cat
```

### 2. 의존성 설치

이 프로젝트는 pnpm 워크스페이스를 사용합니다:

```bash
pnpm install
```

### 3. 환경 변수 설정

예제 환경 파일을 복사하고 실제 값으로 업데이트하세요:

```bash
cp env.sample .env
```

`.env` 파일을 실제 값으로 편집:

```env
# Gemini API 설정
GEMINI_API_KEY=your_gemini_api_key_here

# Slack 설정
SLACK_BOT_TOKEN=xoxb-your-bot-token
SLACK_SIGNING_SECRET=your_signing_secret

# 번역 설정
TARGET_LANGS=ko,ja
THREAD_MODE=true
MODEL_NAME=gemini-2.0-flash-exp
GEN_TIMEOUT_MS=8000
RETRY_MAX=2

# 서버 설정
PORT=8000
LOG_LEVEL=info
MASK_TEXT_IN_LOGS=false
```

### 4. Slack 앱 설정

1. [api.slack.com](https://api.slack.com/apps)에서 새 Slack 앱 생성
2. 앱 설정에서 **Event Subscriptions** 활성화
3. Request URL을 서버 엔드포인트로 설정: `https://your-server.com/slack/events`
4. 봇 이벤트 구독:
   - `message.channels` - 공개 채널의 메시지 수신
   - `app_mention` - @멘션 수신
5. **OAuth & Permissions**에서 다음 OAuth 스코프 추가:
   - `app_mentions:read`
   - `channels:history`
   - `channels:read`
   - `chat:write`
6. 워크스페이스에 앱 설치
7. **Bot Token**과 **Signing Secret**을 `.env` 파일에 복사

### 5. 봇 실행

#### Docker Compose로 로컬 개발

```bash
# Docker Compose로 빌드 및 실행
docker compose up -d

# 로그 보기
docker compose logs -f kaia-bot

# 중지
docker compose down
```

#### Node.js로 로컬 개발

```bash
cd apps/bot

# 빌드
pnpm build

# 실행
node dist/index.js
```

## 사용 방법

### 자동 번역

Kaia를 채널에 추가하면 자동으로:
1. 새 메시지의 언어를 감지
2. 원본 언어에 따라 번역:
   - **한국어** → 일본어
   - **일본어** → 한국어
   - **영어** → 한국어
3. 스레드에 번역 결과 게시 (THREAD_MODE=true일 때)

### 혼합 언어 지원

Kaia는 여러 언어가 섞인 메시지를 지능적으로 처리합니다:

```
메시지를 작성하면 한국어/일본어로 번역됩니다。
メッセージを作成すると、韓国語/日本語に翻訳されます。
```

Kaia는 **주요 언어**(첫 번째 또는 가장 많이 사용된 언어)를 감지하여 적절히 번역합니다.

### 앱 멘션 모드

봇을 직접 멘션할 수도 있습니다:

```
@Kaia 이것은 테스트 메시지입니다
```

봇이 메시지를 번역하고 스레드에 답장합니다.

## 아키텍처

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   Slack     │────▶│    Kaia     │────▶│  Gemini AI  │
│  Workspace  │◀────│  (Express)  │◀────│  (2.0-flash)│
└─────────────┘     └─────────────┘     └─────────────┘
       │                   │
       │                   ▼
       │            ┌─────────────┐
       │            │   Metrics   │
       │            │   & Health  │
       │            └─────────────┘
       │
       ▼
┌──────────────────────────────────────┐
│         AWS EKS 배포                  │
│  ┌────────────────────────────────┐  │
│  │     LoadBalancer Service       │  │
│  │  (k8s-kaia-kaiaserv-...elb)   │  │
│  └────────────────────────────────┘  │
│              │                        │
│              ▼                        │
│  ┌────────────────────────────────┐  │
│  │      Kaia Server Pods          │  │
│  │    (HPA: 1-10 replicas)        │  │
│  └────────────────────────────────┘  │
└──────────────────────────────────────┘
```

## 배포

### Docker

Docker로 빌드 및 실행:

```bash
# 이미지 빌드 (EKS용 멀티플랫폼)
docker buildx build --platform linux/amd64,linux/arm64 \
  -t 992382778968.dkr.ecr.ap-northeast-2.amazonaws.com/kaia-server:latest \
  -f apps/bot/Dockerfile . \
  --push

# 로컬에서 컨테이너 실행
docker compose up -d
```

### Kubernetes (EKS)

#### 사전 요구사항

1. SSO 프로필로 구성된 AWS CLI
2. 생성된 ECR 리포지토리
3. kubectl 접근 권한이 있는 EKS 클러스터

#### EKS에 배포

```bash
# 1. AWS SSO 로그인
aws sso login --profile pivo-local

# 2. ECR 로그인
aws ecr get-login-password --region ap-northeast-2 --profile pivo-local | \
  docker login --username AWS --password-stdin 992382778968.dkr.ecr.ap-northeast-2.amazonaws.com

# 3. Docker 이미지 빌드 및 푸시
docker buildx build --platform linux/amd64,linux/arm64 \
  -t 992382778968.dkr.ecr.ap-northeast-2.amazonaws.com/kaia-server:latest \
  -f apps/bot/Dockerfile . --push

# 4. 네임스페이스 생성
kubectl create namespace kaia

# 5. Secret 생성 (.env에서 로드)
source .env && kubectl create secret generic kaia-server-env -n kaia \
  --from-literal=GEMINI_API_KEY="$GEMINI_API_KEY" \
  --from-literal=SLACK_BOT_TOKEN="$SLACK_BOT_TOKEN" \
  --from-literal=SLACK_SIGNING_SECRET="$SLACK_SIGNING_SECRET" \
  --from-literal=TARGET_LANGS="ko,ja" \
  --from-literal=THREAD_MODE="true" \
  --from-literal=MODEL_NAME="gemini-2.0-flash-exp" \
  --from-literal=GEN_TIMEOUT_MS="8000" \
  --from-literal=RETRY_MAX="2" \
  --from-literal=PORT="8000" \
  --from-literal=LOG_LEVEL="info" \
  --from-literal=MASK_TEXT_IN_LOGS="false"

# 6. Kubernetes에 배포
kubectl apply -f k8s/deployment.yaml -n kaia
kubectl apply -f k8s/service-loadbalancer.yaml -n kaia
kubectl apply -f k8s/hpa.yaml -n kaia

# 7. 배포 상태 확인
kubectl get pods -n kaia
kubectl get svc -n kaia

# 8. LoadBalancer URL 가져오기
kubectl get svc kaia-server-loadbalancer -n kaia
# 이 URL을 Slack Event Subscriptions에 사용: http://<EXTERNAL-IP>/slack/events
```

#### 배포 업데이트

```bash
# 최신 이미지를 가져오도록 배포 재시작
kubectl rollout restart deployment/kaia-server -n kaia

# 롤아웃 상태 확인
kubectl rollout status deployment/kaia-server -n kaia
```

## 설정

| 환경 변수 | 설명 | 기본값 |
|---------|------|-------|
| `GEMINI_API_KEY` | Google Gemini API 키 | 필수 |
| `SLACK_BOT_TOKEN` | Slack Bot User OAuth Token (xoxb-...) | 필수 |
| `SLACK_SIGNING_SECRET` | 요청 검증을 위한 Slack Signing Secret | 필수 |
| `TARGET_LANGS` | 쉼표로 구분된 언어 코드 | `ko,ja` |
| `THREAD_MODE` | 스레드에 번역 게시 | `true` |
| `MODEL_NAME` | 사용할 Gemini 모델 | `gemini-2.0-flash-exp` |
| `GEN_TIMEOUT_MS` | 번역 타임아웃 (ms) | `8000` |
| `RETRY_MAX` | 최대 재시도 횟수 | `2` |
| `PORT` | HTTP 서버 포트 | `8000` |
| `LOG_LEVEL` | 로깅 레벨 | `info` |
| `MASK_TEXT_IN_LOGS` | 로그에서 민감한 텍스트 마스킹 | `false` |

## 헬스 체크 및 모니터링

Kaia는 모니터링을 위한 다음 엔드포인트를 제공합니다:

- `GET /healthz` - 일반 헬스 상태
- `GET /readiness` - Kubernetes readiness probe
- `GET /liveness` - Kubernetes liveness probe
- `GET /metrics` - 기본 메트릭 및 통계
- `POST /slack/events` - Slack Event Subscriptions 엔드포인트

### 헬스 체크 예제

```bash
curl http://localhost:8000/healthz
# {"status":"healthy","timestamp":"2025-10-10T02:00:00.000Z","version":"1.0.0"}
```

## 개발

```bash
# 의존성 설치
pnpm install

# TypeScript 빌드
cd apps/bot
pnpm build

# 로컬 실행
node dist/index.js

# 또는 Docker Compose 사용
docker compose up -d
docker compose logs -f kaia-bot

# 로그 보기
./view-kaia-logs.sh

# Pod 스케일링 (프로덕션)
./scale-kaia.sh 3
```

## 프로젝트 구조

```
lingo-cat/
├── apps/
│   └── bot/                      # 메인 봇 애플리케이션
│       ├── src/
│       │   ├── index.ts          # 메인 진입점
│       │   ├── server.ts         # Express 서버
│       │   ├── app-express.ts    # Express 앱 구성
│       │   ├── config/
│       │   │   └── env.ts        # 환경 설정
│       │   ├── handlers/
│       │   │   └── slack-events.ts # Slack 이벤트 핸들러
│       │   ├── translator/
│       │   │   ├── langchain-service.ts # LangChain 번역
│       │   │   └── translate.ts  # 번역 포맷팅
│       │   ├── middlewares/
│       │   │   ├── deduplication.ts # 메시지 중복 제거
│       │   │   └── slack-verification.ts # Slack 서명 검증
│       │   ├── infra/
│       │   │   ├── http.ts       # HTTP 유틸리티
│       │   │   └── metrics.ts    # 메트릭 및 로깅
│       │   └── utils/
│       │       └── text.ts       # 텍스트 유틸리티
│       ├── Dockerfile            # Bot Docker 설정
│       └── package.json
├── packages/
│   ├── core/                     # 공유 핵심 유틸리티
│   ├── storage-adapter/          # 스토리지 어댑터
│   └── types/                    # 공유 TypeScript 타입
├── k8s/                          # Kubernetes 매니페스트
│   ├── deployment.yaml           # 메인 배포
│   ├── service-loadbalancer.yaml # LoadBalancer 서비스
│   ├── hpa.yaml                  # Horizontal Pod Autoscaler
│   └── secret.yaml               # Secret 템플릿
├── helm-chart/                   # Helm 차트 (선택사항)
│   ├── Chart.yaml
│   ├── values.yaml
│   └── templates/
├── docker-compose.yml            # 로컬 개발
├── env.sample                    # 환경 변수 템플릿
├── scale-kaia.sh                 # 배포 스케일링 스크립트
├── view-kaia-logs.sh            # 로그 보기 스크립트
└── pnpm-workspace.yaml          # pnpm 워크스페이스 설정
```

## 성능

- **평균 응답 시간**: 2-4초 (gemini-2.0-flash-exp 사용 시)
- **번역 성공률**: > 99%
- **언어 감지 정확도**: > 98%
- **지원 언어**: 한국어 ↔ 일본어, 영어 → 한국어
- **동시 처리**: HPA를 통한 자동 스케일링 (1-10 pods)
- **배포**: AWS EKS with LoadBalancer

## 문제 해결

### 봇이 응답하지 않음

1. **Slack Event Subscriptions 확인**:
   - Request URL이 올바르게 설정되었고 "Verified" ✅ 표시가 있는지 확인
   - URL 형식: `http://your-loadbalancer-url/slack/events`
   
2. **자격 증명 확인**:
   - `SLACK_BOT_TOKEN` 확인 (`xoxb-`로 시작)
   - `SLACK_SIGNING_SECRET` 확인 (Basic Information 페이지에서)

3. **봇 권한 확인**:
   - 봇이 채널에 추가되어 있어야 함
   - 필수 스코프: `channels:history`, `chat:write`, `app_mentions:read`

4. **로그 확인**:
   ```bash
   # Kubernetes
   kubectl logs -n kaia deployment/kaia-server --tail=50 -f
   
   # Docker Compose
   docker compose logs -f kaia-bot
   ```

### 번역 실패

1. **Gemini API 확인**:
   - `GEMINI_API_KEY`가 유효한지 확인
   - Google Cloud Console에서 할당량 및 청구 확인
   - API 접근을 직접 테스트

2. **모델 문제**:
   - `MODEL_NAME=gemini-2.0-flash-exp`가 사용 가능한지 확인
   - 대체 모델: `gemini-1.5-flash-001`, `gemini-2.5-pro`

3. **오류 로그 확인**:
   ```bash
   kubectl logs -n kaia deployment/kaia-server | grep -i error
   ```

### 높은 지연 시간

1. **더 빠른 모델로 전환**:
   - `gemini-2.5-pro` (15-20초) 대신 `gemini-2.0-flash-exp` (2-4초) 사용
   
2. **배포 스케일링**:
   ```bash
   ./scale-kaia.sh 3  # 3개 레플리카로 스케일링
   ```

3. **HPA 상태 확인**:
   ```bash
   kubectl get hpa -n kaia
   ```

### 배포 문제

1. **ImagePullBackOff 오류**:
   - ECR 로그인이 유효한지 확인
   - ECR에 이미지가 존재하는지 확인
   - 멀티플랫폼 빌드 확인 (amd64/arm64)

2. **Secret을 찾을 수 없음**:
   - Secret이 존재하는지 확인: `kubectl get secret -n kaia`
   - 필요시 Secret 재생성 (배포 섹션 참조)

3. **Pod가 시작되지 않음**:
   ```bash
   kubectl describe pod -n kaia <pod-name>
   kubectl logs -n kaia <pod-name>
   ```

## 기여

기여를 환영합니다! Pull Request를 자유롭게 제출해주세요.

## 라이선스

MIT License - 자세한 내용은 [LICENSE](LICENSE) 파일을 참조하세요.

## 지원

문제 및 질문:
- GitHub에서 이슈 열기
- 관리자에게 문의

