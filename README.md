# 🐱 Kaia - Slack Real-time Translation Bot

> **Language**: [English](README.md) | [한국어](README_KO.md)

Kaia is a real-time translation bot for Slack that automatically detects and translates messages between Korean, Japanese, and English using Google's Gemini AI.

## Features

- 🌍 **Automatic Language Detection**: Detects the source language of messages using Gemini AI
- 🔄 **Smart Multi-language Translation**: Translates Korean ↔ Japanese, English → Korean
- 🎯 **Mixed Language Support**: Intelligently handles messages with mixed languages
- 🧵 **Thread Mode**: Posts translations as thread replies to minimize channel noise
- 🤖 **Bot Loop Prevention**: Smart deduplication to prevent translation loops
- 📊 **Metrics & Monitoring**: Built-in health checks and performance metrics
- ⚡ **High Performance**: Fast responses with gemini-2.0-flash-exp model (~2-4s)
- 🔒 **Security First**: Runs as non-root user with security best practices
- ☁️ **Production Ready**: Deployed on AWS EKS with LoadBalancer and HPA

## Prerequisites

- Node.js 20+
- Slack Workspace with admin access
- Google Gemini API key
- Kubernetes cluster (for production deployment)

## Quick Start

### 1. Clone the repository

```bash
git clone https://github.com/yourusername/lingo-cat.git
cd lingo-cat
```

### 2. Install dependencies

This project uses pnpm workspaces:

```bash
pnpm install
```

### 3. Configure environment variables

Copy the example environment file and update with your credentials:

```bash
cp env.sample .env
```

Edit `.env` with your actual values:

```env
# Gemini API Configuration
GEMINI_API_KEY=your_gemini_api_key_here

# Slack Configuration
SLACK_BOT_TOKEN=xoxb-your-bot-token
SLACK_SIGNING_SECRET=your_signing_secret

# Translation Configuration
TARGET_LANGS=ko,ja
THREAD_MODE=true
MODEL_NAME=gemini-2.0-flash-exp
GEN_TIMEOUT_MS=8000
RETRY_MAX=2

# Server Configuration
PORT=8000
LOG_LEVEL=info
MASK_TEXT_IN_LOGS=false
```

### 4. Set up Slack App

1. Create a new Slack App at [api.slack.com](https://api.slack.com/apps)
2. Enable **Event Subscriptions** in the app settings
3. Set Request URL to your server endpoint: `https://your-server.com/slack/events`
4. Subscribe to bot events:
   - `message.channels` - Listen to messages in public channels
   - `app_mention` - Listen to @mentions
5. Add the following OAuth scopes under **OAuth & Permissions**:
   - `app_mentions:read`
   - `channels:history`
   - `channels:read`
   - `chat:write`
6. Install the app to your workspace
7. Copy the **Bot Token** and **Signing Secret** to your `.env` file

### 5. Run the bot

#### Local Development with Docker Compose

```bash
# Build and run with Docker Compose
docker compose up -d

# View logs
docker compose logs -f kaia-bot

# Stop
docker compose down
```

#### Local Development (Node.js)

```bash
cd apps/bot

# Build
pnpm build

# Run
node dist/index.js
```

## Usage

### Automatic Translation

Once Kaia is added to a channel, it will automatically:
1. Detect the language of new messages
2. Translate based on the source language:
   - **Korean** → Japanese
   - **Japanese** → Korean
   - **English** → Korean
3. Post translations as thread replies (when THREAD_MODE=true)

### Mixed Language Support

Kaia intelligently handles messages with mixed languages:

```
메시지를 작성하면 한국어/일본어로 번역됩니다。
メッセージを作成すると、韓国語/日本語に翻訳されます。
```

Kaia will detect the **primary language** (first or most dominant) and translate accordingly.

### App Mention Mode

You can also mention the bot directly:

```
@Kaia 이것은 테스트 메시지입니다
```

The bot will translate the message and reply in the thread.

## Architecture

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
│         AWS EKS Deployment           │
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

## Deployment

### Docker

Build and run with Docker:

```bash
# Build image (multi-platform for EKS)
docker buildx build --platform linux/amd64,linux/arm64 \
  -t 992382778968.dkr.ecr.ap-northeast-2.amazonaws.com/kaia-server:latest \
  -f apps/bot/Dockerfile . \
  --push

# Run container locally
docker compose up -d
```

### Kubernetes (EKS)

#### Prerequisites

1. AWS CLI configured with SSO profile
2. ECR repository created
3. EKS cluster with kubectl access

#### Deploy to EKS

```bash
# 1. Login to AWS SSO
aws sso login --profile pivo-local

# 2. Login to ECR
aws ecr get-login-password --region ap-northeast-2 --profile pivo-local | \
  docker login --username AWS --password-stdin 992382778968.dkr.ecr.ap-northeast-2.amazonaws.com

# 3. Build and push Docker image
docker buildx build --platform linux/amd64,linux/arm64 \
  -t 992382778968.dkr.ecr.ap-northeast-2.amazonaws.com/kaia-server:latest \
  -f apps/bot/Dockerfile . --push

# 4. Create namespace
kubectl create namespace kaia

# 5. Create secret (load from .env)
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

# 6. Deploy to Kubernetes
kubectl apply -f k8s/deployment.yaml -n kaia
kubectl apply -f k8s/service-loadbalancer.yaml -n kaia
kubectl apply -f k8s/hpa.yaml -n kaia

# 7. Check deployment status
kubectl get pods -n kaia
kubectl get svc -n kaia

# 8. Get LoadBalancer URL
kubectl get svc kaia-server-loadbalancer -n kaia
# Use this URL for Slack Event Subscriptions: http://<EXTERNAL-IP>/slack/events
```

#### Update Deployment

```bash
# Restart deployment to pull latest image
kubectl rollout restart deployment/kaia-server -n kaia

# Check rollout status
kubectl rollout status deployment/kaia-server -n kaia
```

## Configuration

| Environment Variable | Description | Default |
|---------------------|-------------|---------|
| `GEMINI_API_KEY` | Google Gemini API key | Required |
| `SLACK_BOT_TOKEN` | Slack Bot User OAuth Token (xoxb-...) | Required |
| `SLACK_SIGNING_SECRET` | Slack Signing Secret for request verification | Required |
| `TARGET_LANGS` | Comma-separated language codes | `ko,ja` |
| `THREAD_MODE` | Post translations in threads | `true` |
| `MODEL_NAME` | Gemini model to use | `gemini-2.0-flash-exp` |
| `GEN_TIMEOUT_MS` | Translation timeout in ms | `8000` |
| `RETRY_MAX` | Maximum retry attempts | `2` |
| `PORT` | HTTP server port | `8000` |
| `LOG_LEVEL` | Logging level | `info` |
| `MASK_TEXT_IN_LOGS` | Mask sensitive text in logs | `false` |

## Health Checks & Monitoring

Kaia exposes the following endpoints for monitoring:

- `GET /healthz` - General health status
- `GET /readiness` - Readiness probe for Kubernetes
- `GET /liveness` - Liveness probe for Kubernetes
- `GET /metrics` - Basic metrics and statistics
- `POST /slack/events` - Slack Event Subscriptions endpoint

### Example Health Check

```bash
curl http://localhost:8000/healthz
# {"status":"healthy","timestamp":"2025-10-10T02:00:00.000Z","version":"1.0.0"}
```

## Development

```bash
# Install dependencies
pnpm install

# Build TypeScript
cd apps/bot
pnpm build

# Run locally
node dist/index.js

# Or use Docker Compose
docker compose up -d
docker compose logs -f kaia-bot

# Watch logs
./view-kaia-logs.sh

# Scale pods (production)
./scale-kaia.sh 3
```

## Project Structure

```
lingo-cat/
├── apps/
│   └── bot/                      # Main bot application
│       ├── src/
│       │   ├── index.ts          # Main entry point
│       │   ├── server.ts         # Express server
│       │   ├── app-express.ts    # Express app configuration
│       │   ├── config/
│       │   │   └── env.ts        # Environment configuration
│       │   ├── handlers/
│       │   │   └── slack-events.ts # Slack event handlers
│       │   ├── translator/
│       │   │   ├── langchain-service.ts # LangChain translation
│       │   │   └── translate.ts  # Translation formatting
│       │   ├── middlewares/
│       │   │   ├── deduplication.ts # Message deduplication
│       │   │   └── slack-verification.ts # Slack signature verification
│       │   ├── infra/
│       │   │   ├── http.ts       # HTTP utilities
│       │   │   └── metrics.ts    # Metrics & logging
│       │   └── utils/
│       │       └── text.ts       # Text utilities
│       ├── Dockerfile            # Bot Docker configuration
│       └── package.json
├── packages/
│   ├── core/                     # Core shared utilities
│   ├── storage-adapter/          # Storage adapters
│   └── types/                    # Shared TypeScript types
├── k8s/                          # Kubernetes manifests
│   ├── deployment.yaml           # Main deployment
│   ├── service-loadbalancer.yaml # LoadBalancer service
│   ├── hpa.yaml                  # Horizontal Pod Autoscaler
│   └── secret.yaml               # Secret template
├── helm-chart/                   # Helm chart (optional)
│   ├── Chart.yaml
│   ├── values.yaml
│   └── templates/
├── docker-compose.yml            # Local development
├── env.sample                    # Environment template
├── scale-kaia.sh                 # Scale deployment script
├── view-kaia-logs.sh            # View logs script
└── pnpm-workspace.yaml          # pnpm workspace config
```

## Performance

- **Average Response Time**: 2-4 seconds (with gemini-2.0-flash-exp)
- **Translation Success Rate**: > 99%
- **Language Detection Accuracy**: > 98%
- **Supported Languages**: Korean ↔ Japanese, English → Korean
- **Concurrent Processing**: Auto-scaling with HPA (1-10 pods)
- **Deployment**: AWS EKS with LoadBalancer

## Troubleshooting

### Bot not responding

1. **Check Slack Event Subscriptions**:
   - Verify Request URL is set correctly and shows "Verified" ✅
   - URL format: `http://your-loadbalancer-url/slack/events`
   
2. **Verify Credentials**:
   - Check `SLACK_BOT_TOKEN` (starts with `xoxb-`)
   - Check `SLACK_SIGNING_SECRET` (from Basic Information page)

3. **Check Bot Permissions**:
   - Bot must be added to the channel
   - Required scopes: `channels:history`, `chat:write`, `app_mentions:read`

4. **Review Logs**:
   ```bash
   # Kubernetes
   kubectl logs -n kaia deployment/kaia-server --tail=50 -f
   
   # Docker Compose
   docker compose logs -f kaia-bot
   ```

### Translation failures

1. **Verify Gemini API**:
   - Check `GEMINI_API_KEY` is valid
   - Verify quota and billing in Google Cloud Console
   - Test API access directly

2. **Model Issues**:
   - Ensure `MODEL_NAME=gemini-2.0-flash-exp` is available
   - Alternative models: `gemini-1.5-flash-001`, `gemini-2.5-pro`

3. **Check Logs for Errors**:
   ```bash
   kubectl logs -n kaia deployment/kaia-server | grep -i error
   ```

### High latency

1. **Switch to faster model**:
   - Use `gemini-2.0-flash-exp` (2-4s) instead of `gemini-2.5-pro` (15-20s)
   
2. **Scale deployment**:
   ```bash
   ./scale-kaia.sh 3  # Scale to 3 replicas
   ```

3. **Check HPA status**:
   ```bash
   kubectl get hpa -n kaia
   ```

### Deployment Issues

1. **ImagePullBackOff Error**:
   - Verify ECR login is valid
   - Check image exists in ECR
   - Ensure multi-platform build (amd64/arm64)

2. **Secret not found**:
   - Verify secret exists: `kubectl get secret -n kaia`
   - Recreate secret if needed (see deployment section)

3. **Pod not starting**:
   ```bash
   kubectl describe pod -n kaia <pod-name>
   kubectl logs -n kaia <pod-name>
   ```

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

MIT License - see [LICENSE](LICENSE) file for details

## Support

For issues and questions:
- Open an issue on GitHub
- Contact the maintainers