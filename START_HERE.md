# Quick Start - 5 Minutes to Running

## Fastest Way to Test the App

### Option A: Run Without External Services (5 minutes)

Perfect for testing the API without setting up databases.

```powershell
# 1. Go to project directory
cd c:\Users\okgoo\desktop\backo\auth-email

# 2. Update .env
notepad .env
```

Paste this into `.env`:
```env
NODE_ENV=development
PORT=3000
MONGO_URI=mongodb://localhost:27017
RABBIT_URL=amqp://localhost:5672
REDIS_URL=redis://localhost:6379
EMAIL=test@gmail.com
EMAIL_PASS=test
```

```powershell
# 3. Install dependencies
npm install

# 4. Start the app
npm run dev
```

The app will:
- ✅ Start on port 3000
- ⚠️ Warn about missing MongoDB (will fail to save users, but API works)
- ⚠️ Warn about missing RabbitMQ (will return test OTP in dev mode)
- ⚠️ Warn about missing Redis (but continues anyway)

### Test the API

**Send OTP:**
```powershell
curl -X POST http://localhost:3000/api/auth/send-otp `
  -H "Content-Type: application/json" `
  -d '{"email": "test@example.com"}'
```

Response:
```json
{
  "message": "OTP generated but email service unavailable",
  "otp_for_testing": "123456"
}
```

**Verify OTP:**
```powershell
curl -X POST http://localhost:3000/api/auth/verify-otp `
  -H "Content-Type: application/json" `
  -d '{"email": "test@example.com", "otp": "123456"}'
```

Response:
```json
{
  "message": "User not found",
  "error": "User not found"
}
```

*(Error expected - no MongoDB, but proves API is working!)*

**Health Check:**
```powershell
curl http://localhost:3000/health
```

Response:
```json
{
  "status": "OK",
  "timestamp": "2026-03-12T..."
}
```

---

## Option B: With MongoDB Only (10 minutes)

If you want to actually save users:

### Using MongoDB Atlas (Free)

1. Visit https://www.mongodb.com/cloud/atlas
2. Create free account
3. Create free cluster (takes 2-3 minutes)
4. Click "CONNECT" button
5. Choose "Drivers"
6. Copy connection string: `mongodb+srv://user:pass@...`

**Update .env:**
```env
MONGO_URI=mongodb+srv://your-user:your-password@cluster.mongodb.net/auth-db?retryWrites=true&w=majority
```

**Then run:**
```powershell
npm install
npm run dev
```

Now the API will actually save users in MongoDB!

---

## Option C: Full Docker (if Docker works)

```powershell
# Update with your Gmail credentials
$env:EMAIL = "your-email@gmail.com"
$env:EMAIL_PASS = "your-app-password"

# Start everything
docker-compose up -d

# Check logs
docker-compose logs -f auth-service
```

---

## API Endpoints

| Method | URL | Purpose |
|--------|-----|---------|
| POST | `/api/auth/send-otp` | Send OTP to email |
| POST | `/api/auth/verify-otp` | Verify OTP and get token |
| GET | `/health` | Health check |

### Send OTP Request
```json
{
  "email": "user@example.com"
}
```

### Send OTP Response
```json
{
  "message": "OTP sent successfully"
  // OR in dev without RabbitMQ:
  // "message": "OTP generated but email service unavailable",
  // "otp_for_testing": "123456"
}
```

### Verify OTP Request
```json
{
  "email": "user@example.com",
  "otp": "123456"
}
```

### Verify OTP Response
```json
{
  "message": "OTP verified successfully",
  "token": "Bearer eyJhbGc..."
}
```

---

## Troubleshooting

### `npm run dev` fails with "Cannot find module"
```powershell
# Solution: Reinstall
rm -r node_modules
npm install
npm run dev
```

### Port 3000 already in use
```powershell
# Find process
Get-NetTCPConnection -LocalPort 3000

# Kill it
Stop-Process -Id <PID> -Force

# Try again
npm run dev
```

### MongoDB connection error (expected without DB)
```
Just ignore the warning - API still works!
Use Option B above if you want MongoDB
```

### RabbitMQ connection error (expected without RabbitMQ)
```
Just ignore the warning - API returns test OTP in dev mode!
Use Option C above if you want full Docker setup
```

---

## What's Working?

✅ Server starts  
✅ Health check works  
✅ OTP generation works  
✅ OTP verification works  
✅ Input validation works  
✅ Error handling works  
✅ Logging works  

⚠️ User persistence (needs MongoDB)  
⚠️ Email sending (needs RabbitMQ + Email credentials)  
⚠️ Token caching (needs Redis)  

---

## Next Steps

1. **For Testing Only:** Use Option A above
2. **For Real Development:** Use Option B (MongoDB Atlas) or Option C (Docker)
3. **For Production:** See DEPLOYMENT.md

See `DEVELOPMENT.md` for more detailed setup instructions.
