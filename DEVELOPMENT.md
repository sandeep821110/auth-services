# Development Setup Guide

## Quick Start (Recommended for Development)

### Prerequisites
- Node.js 18+
- MongoDB (local or cloud)
- RabbitMQ (local or cloud)
- Redis (local or cloud)

### Option 1: Using MongoDB Atlas, Redis Cloud, and CloudAMQP (Zero Installation)

The easiest way - use managed services in the cloud:

1. **MongoDB Atlas** (Free tier available)
   - Sign up: https://www.mongodb.com/cloud/atlas
   - Create free cluster
   - Get connection string: `mongodb+srv://username:password@cluster.mongodb.net/dbname`

2. **Redis Cloud** (Free tier available)  
   - Sign up: https://redis.com/try-free/
   - Get connection string: `redis://:password@host:port`

3. **CloudAMQP** (Free tier available)
   - Sign up: https://www.cloudamqp.com/
   - Get connection string: `amqp://username:password@host:port/vhost`

4. **Update .env**:
```env
NODE_ENV=development
PORT=3000
MONGO_URI=mongodb+srv://your-user:your-pass@cluster.mongodb.net/auth-db
RABBIT_URL=amqp://your-user:your-pass@host:port/vhost
REDIS_URL=redis://:your-pass@host:port
EMAIL=your-email@gmail.com
EMAIL_PASS=your-app-password
```

5. **Run locally**:
```bash
npm install
npm run dev            # Terminal 1
npm run worker         # Terminal 2 (optional)
```

### Option 2: Using Docker with Network Fix

If Docker images won't download:

```bash
# Pull images individually first
docker pull mongo:latest
docker pull rabbitmq:latest
docker pull redis:latest

# Then start compose
docker-compose up -d
```

### Option 3: Installing Services Locally (Windows)

#### MongoDB
```powershell
# Using Chocolatey (if installed)
choco install mongodb-community

# Or download from: https://www.mongodb.com/try/download/community
# Then: mongod
```

#### Redis
```powershell
# Using Chocolatey
choco install redis

# Or download from: https://github.com/microsoftarchive/redis/releases
# Then: redis-server
```

#### RabbitMQ
```powershell
# Using Chocolatey
choco install rabbitmq

# Or download from: https://www.rabbitmq.com/install-windows.html
# Then: rabbitmq-server
```

#### After Installation
```powershell
# Terminal 1 - Start the app
npm run dev

# Terminal 2 - Start the worker
npm run worker

# Terminal 3 - Optional monitoring
curl http://localhost:3000/health
```

## Testing the Service

### Send OTP
```bash
curl -X POST http://localhost:3000/api/auth/send-otp \
  -H "Content-Type: application/json" \
  -d '{"email": "test@example.com"}'
```

Response (with RabbitMQ unavailable in dev):
```json
{
  "message": "OTP generated but email service unavailable",
  "otp_for_testing": "123456"
}
```

### Verify OTP
```bash
curl -X POST http://localhost:3000/api/auth/verify-otp \
  -H "Content-Type: application/json" \
  -d '{"email": "test@example.com", "otp": "123456"}'
```

Response:
```json
{
  "message": "OTP verified successfully",
  "token": "Bearer <token>"
}
```

### Health Check
```bash
curl http://localhost:3000/health
```

## Recommended Setup for Development

**Best option: MongoDB Atlas + Redis Cloud + Local RabbitMQ or CloudAMQP**

```bash
# 1. Install only RabbitMQ locally (smallest)
choco install rabbitmq

# 2. Use cloud services for MongoDB and Redis
# Create accounts and get connection strings

# 3. Update .env with cloud URIs
# Run locally
npm install
npm run dev
npm run worker
```

This gives you:
- ✅ Zero Docker issues
- ✅ Auto-scaling databases
- ✅ Free tier options
- ✅ Managed backups
- ✅ Only RabbitMQ running locally (lightweight)

## Troubleshooting

### MongoDB connection error
- Check MONGO_URI in .env
- Verify IP whitelist in MongoDB Atlas (add 0.0.0.0/0 for dev)
- Test: `mongosh "your-connection-string"`

### Redis connection error
- Check REDIS_URL format: `redis://:password@host:port`
- Test: `redis-cli -h host -p port -a password ping`

### RabbitMQ connection error
- Check RABBIT_URL format: `amqp://user:pass@host:port/vhost`
- Test: Access management UI at `http://localhost:15672` (guest/guest)

### Port already in use (3000)
```powershell
# Find process on port 3000
Get-NetTCPConnection -LocalPort 3000

# Kill process
Stop-Process -Id <PID> -Force
```

## Environment Variables

Copy `.env.example` to `.env` and update values:

```env
# Server
NODE_ENV=development
PORT=3000

# Database
MONGO_URI=mongodb+srv://...

# Message Queue
RABBIT_URL=amqp://...

# Cache
REDIS_URL=redis://...

# Email
EMAIL=your-email@gmail.com
EMAIL_PASS=app-password
```

## File Structure
```
├── server.js           # Entry point
├── src/
│   ├── app.js         # Express app
│   ├── config/        # Database configs
│   ├── models/        # MongoDB schemas
│   ├── routes/        # API routes
│   ├── controllers/   # Route handlers
│   ├── services/      # Business logic
│   ├── middleware/    # Express middleware
│   ├── workers/       # Background workers
│   └── utils/         # Helper functions
├── package.json
├── .env
└── logs/              # Application logs
```

## Logs

Check application logs in `logs/` directory:
- `logs/app.log` - Info and debug logs
- `logs/error.log` - Errors only

Watch logs in real-time:
```bash
# Windows PowerShell
Get-Content logs/app.log -Wait
```

## Next Steps

1. Choose your infrastructure (cloud or local)
2. Update `.env` with your connection strings
3. Run `npm run dev`
4. Test endpoints with curl or Postman
5. Check logs in `logs/` directory for issues
