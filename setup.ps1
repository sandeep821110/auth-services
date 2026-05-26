#!/usr/bin/env pwsh

# Auth Email Service - Quick Setup Script for Windows

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Auth Email Service - Setup Script" -ForegroundColor Cyan  
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Check Node.js
Write-Host "Checking Node.js..." -ForegroundColor Yellow
$nodeVersion = node --version
if ($LASTEXITCODE -eq 0) {
    Write-Host "✓ Node.js $nodeVersion installed" -ForegroundColor Green
} else {
    Write-Host "✗ Node.js not found. Install from https://nodejs.org/" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Choose Setup Option:" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "1. Cloud Services (Recommended)" -ForegroundColor Green
Write-Host "   - MongoDB Atlas (free tier)" -ForegroundColor Green
Write-Host "   - Redis Cloud (free tier)" -ForegroundColor Green
Write-Host "   - CloudAMQP (free tier)" -ForegroundColor Green
Write-Host ""
Write-Host "2. Local Services" -ForegroundColor Yellow
Write-Host "   - Install MongoDB, Redis, RabbitMQ locally" -ForegroundColor Yellow
Write-Host ""
Write-Host "3. Minimal Setup (Testing Only)" -ForegroundColor Blue
Write-Host "   - Use mock services, test endpoints" -ForegroundColor Blue
Write-Host ""

$choice = Read-Host "Enter your choice (1-3)"

Write-Host ""

switch ($choice) {
    "1" {
        Write-Host "========================================" -ForegroundColor Cyan
        Write-Host "Cloud Services Setup" -ForegroundColor Cyan
        Write-Host "========================================" -ForegroundColor Cyan
        Write-Host ""
        Write-Host "Follow these steps:" -ForegroundColor Yellow
        Write-Host ""
        Write-Host "1. MongoDB Atlas Setup:" -ForegroundColor Cyan
        Write-Host "   URL: https://www.mongodb.com/cloud/atlas" -ForegroundColor Gray
        Write-Host "   a. Sign up free account" -ForegroundColor Gray
        Write-Host "   b. Create a free cluster" -ForegroundColor Gray
        Write-Host "   c. Get connection string (Start by clicking CONNECT)" -ForegroundColor Gray
        Write-Host ""
        Write-Host "2. Redis Cloud Setup:" -ForegroundColor Cyan
        Write-Host "   URL: https://redis.com/try-free/" -ForegroundColor Gray
        Write-Host "   a. Sign up free account" -ForegroundColor Gray
        Write-Host "   b. Create free database" -ForegroundColor Gray
        Write-Host "   c. Get connection string" -ForegroundColor Gray
        Write-Host ""
        Write-Host "3. CloudAMQP Setup:" -ForegroundColor Cyan
        Write-Host "   URL: https://www.cloudamqp.com/" -ForegroundColor Gray
        Write-Host "   a. Sign up free account (select Lemur plan)" -ForegroundColor Gray
        Write-Host "   b. Get AMQP URL" -ForegroundColor Gray
        Write-Host ""
        Write-Host "4. Update .env file:" -ForegroundColor Cyan
        Write-Host "   notepad .env" -ForegroundColor Gray
        Write-Host ""
        Write-Host "   Paste these and update with your values:" -ForegroundColor Yellow
        Write-Host "   NODE_ENV=development" -ForegroundColor Gray
        Write-Host "   PORT=3000" -ForegroundColor Gray
        Write-Host "   MONGO_URI=mongodb+srv://user:pass@cluster.mongodb.net/auth-db" -ForegroundColor Gray
        Write-Host "   RABBIT_URL=amqp://user:pass@host/vhost" -ForegroundColor Gray
        Write-Host "   REDIS_URL=redis://:password@host:port" -ForegroundColor Gray
        Write-Host "   EMAIL=your-email@gmail.com" -ForegroundColor Gray
        Write-Host "   EMAIL_PASS=your-app-password" -ForegroundColor Gray
        Write-Host ""
        Write-Host "5. Run the service:" -ForegroundColor Cyan
        Write-Host "   npm install" -ForegroundColor Gray
        Write-Host "   npm run dev" -ForegroundColor Gray
        Write-Host ""
    }
    "2" {
        Write-Host "========================================" -ForegroundColor Cyan
        Write-Host "Local Services Setup" -ForegroundColor Cyan
        Write-Host "========================================" -ForegroundColor Cyan
        Write-Host ""
        Write-Host "Install services using Chocolatey:" -ForegroundColor Yellow
        Write-Host ""
        Write-Host "1. MongoDB:" -ForegroundColor Cyan
        Write-Host "   choco install mongodb-community" -ForegroundColor Gray
        Write-Host ""
        Write-Host "2. Redis:" -ForegroundColor Cyan
        Write-Host "   choco install redis" -ForegroundColor Gray
        Write-Host ""
        Write-Host "3. RabbitMQ:" -ForegroundColor Cyan
        Write-Host "   choco install rabbitmq" -ForegroundColor Gray
        Write-Host ""
        Write-Host "4. Update .env:" -ForegroundColor Cyan
        Write-Host "   NODE_ENV=development" -ForegroundColor Gray
        Write-Host "   PORT=3000" -ForegroundColor Gray
        Write-Host "   MONGO_URI=mongodb://root:password@localhost:27017/auth-db?authSource=admin" -ForegroundColor Gray
        Write-Host "   RABBIT_URL=amqp://guest:guest@localhost:5672" -ForegroundColor Gray
        Write-Host "   REDIS_URL=redis://localhost:6379" -ForegroundColor Gray
        Write-Host "   EMAIL=your-email@gmail.com" -ForegroundColor Gray
        Write-Host "   EMAIL_PASS=your-app-password" -ForegroundColor Gray
        Write-Host ""
        Write-Host "5. Start services in separate terminals:" -ForegroundColor Cyan
        Write-Host "   Terminal 1: mongod" -ForegroundColor Gray
        Write-Host "   Terminal 2: rabbitmq-server" -ForegroundColor Gray
        Write-Host "   Terminal 3: redis-server" -ForegroundColor Gray
        Write-Host ""
        Write-Host "6. In another terminal, run the app:" -ForegroundColor Cyan
        Write-Host "   npm install" -ForegroundColor Gray
        Write-Host "   npm run dev" -ForegroundColor Gray
        Write-Host ""
    }
    "3" {
        Write-Host "========================================" -ForegroundColor Cyan
        Write-Host "Minimal Setup (Testing Only)" -ForegroundColor Cyan
        Write-Host "========================================" -ForegroundColor Cyan
        Write-Host ""
        Write-Host "This mode allows testing without external services." -ForegroundColor Yellow
        Write-Host ""
        Write-Host "1. Update .env for testing:" -ForegroundColor Cyan
        Write-Host "   NODE_ENV=development" -ForegroundColor Gray
        Write-Host "   PORT=3000" -ForegroundColor Gray
        Write-Host "   MONGO_URI=mongodb://fake-uri" -ForegroundColor Gray
        Write-Host "   RABBIT_URL=amqp://localhost:5672" -ForegroundColor Gray
        Write-Host "   REDIS_URL=redis://localhost:6379" -ForegroundColor Gray
        Write-Host ""
        Write-Host "2. Update app for testing:" -ForegroundColor Cyan
        Write-Host "   Edit src/config/mongodb.js and make connection optional" -ForegroundColor Gray
        Write-Host ""
        Write-Host "3. Run:" -ForegroundColor Cyan
        Write-Host "   npm install" -ForegroundColor Gray
        Write-Host "   npm run dev" -ForegroundColor Gray
        Write-Host ""
        Write-Host "4. Test endpoints:" -ForegroundColor Cyan
        Write-Host "   GET  http://localhost:3000/health" -ForegroundColor Gray
        Write-Host "   POST http://localhost:3000/api/auth/send-otp" -ForegroundColor Gray
        Write-Host ""
    }
    default {
        Write-Host "Invalid choice" -ForegroundColor Red
        exit 1
    }
}

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "Next Steps:" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "1. Review DEVELOPMENT.md for detailed instructions" -ForegroundColor Yellow
Write-Host "2. Update .env with your configuration" -ForegroundColor Yellow
Write-Host "3. Run: npm install" -ForegroundColor Yellow
Write-Host "4. Run: npm run dev" -ForegroundColor Yellow
Write-Host ""
Write-Host "Documentation: See DEVELOPMENT.md for troubleshooting" -ForegroundColor Cyan
Write-Host ""
