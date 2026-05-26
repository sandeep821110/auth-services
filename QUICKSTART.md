# Quick Start Guide

## Issue Fixed ✅

- **Error**: `ReferenceError: require is not defined in ES module scope`
- **Root Cause**: `logger.js` was using CommonJS `require()` syntax but project uses ES modules
- **Solution**: Converted to ES6 `import` statements

All files now pass syntax validation.

## Docker Setup

### Option 1: Using Docker Compose (Recommended)

**Prerequisites:**
- Docker Desktop must be running (for Windows: Start Docker Desktop application)

**Steps:**
```bash
# Verify Docker is running
docker --version

# Start services
docker-compose up -d

# View logs
docker-compose logs -f auth-service

# Stop services
docker-compose down
```

### Option 2: Local Node.js Development

**Prerequisites:**
- Node.js 18+ installed
- MongoDB running locally or remotely
- RabbitMQ running locally or remotely
- Redis running locally or remotely

**Steps:**
```bash
# 1. Install dependencies
npm install

# 2. Configure .env (already created)
# Edit .env with your actual values:
# - MONGO_URI (local or cloud)
# - RABBIT_URL (local or cloud)
# - REDIS_URL (local or cloud)
# - EMAIL and EMAIL_PASS (Gmail settings)

# 3. Start API server (Terminal 1)
npm run dev

# 4. Start email worker (Terminal 2)
npm run worker

# 5. Test health endpoint
curl http://localhost:3000/health
```

### Option 3: Start Docker Desktop

If Docker is installed but not running:

**Windows:**
1. Press `Win + R`
2. Type `Docker Desktop`
3. Click "Docker Desktop" to launch
4. Wait for it to start (tray icon shows blue whale)
5. Then run `docker-compose up -d`

**Or via PowerShell (as Administrator):**
```powershell
# If using WSL2 backend
wsl --list --verbose

# If using Hyper-V
net start hyperv  # May require admin and restart
```

## Testing the Service

### Send OTP
```bash
curl -X POST http://localhost:3000/api/auth/send-otp \
  -H "Content-Type: application/json" \
  -d '{"email": "test@example.com"}'
```

### Verify OTP (with 6-digit code)
```bash
curl -X POST http://localhost:3000/api/auth/verify-otp \
  -H "Content-Type: application/json" \
  -d '{"email": "test@example.com", "otp": "123456"}'
```

### Health Check
```bash
curl http://localhost:3000/health
```

## Troubleshooting

### Docker won't start
- Check if Docker Desktop is installed
- Verify Windows Hyper-V is enabled
- Restart Docker Desktop
- Check Event Viewer for errors

### Port already in use
```bash
# Kill process on port 3000 (PowerShell as Admin)
Get-Process -Id (Get-NetTCPConnection -LocalPort 3000).OwningProcess | Stop-Process -Force
```

### Need local services
Install and run locally:
- MongoDB: `mongod`
- RabbitMQ: `rabbitmq-server`
- Redis: `redis-server`

## All Files Ready ✅

- Server: ✅ Syntax valid
- Logger: ✅ ES6 imports fixed
- All services: ✅ Syntax valid
- Configuration: ✅ Ready
- Docker Compose: ✅ Updated

Proceed with either Docker or local Node.js setup.
