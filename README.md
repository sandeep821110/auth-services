# Auth Email Service

A production-ready email-based authentication service built with Node.js, Express, MongoDB, RabbitMQ, and Redis.

## Features

- **OTP-based Authentication**: Send and verify One-Time Passwords via email
- **Message Queue**: Uses RabbitMQ for asynchronous email sending
- **Caching**: Redis for fast OTP storage and token management
- **Database**: MongoDB for persistent user data
- **Security**: Helmet.js for security headers, input validation, error handling
- **Logging**: Comprehensive logging system with file persistence
- **Scalable Architecture**: Decoupled worker process for email sending
- **Docker Support**: Production-ready Docker configuration

## Prerequisites

- Node.js >= 18.0.0
- MongoDB
- RabbitMQ
- Redis
- Gmail account (for email sending)

## Installation

1. Clone the repository:
```bash
git clone <repository-url>
cd auth-email
```

2. Install dependencies:
```bash
npm install
```

3. Configure environment variables:
```bash
cp .env.example .env
# Edit .env with your configuration
```

## Environment Configuration

Required environment variables in `.env`:

```
# Server
NODE_ENV=production
PORT=3000

# MongoDB
MONGO_URI=mongodb+srv://...

# RabbitMQ
RABBIT_URL=amqp://...

# Redis
REDIS_URL=redis://...

# Email (Gmail with App Password)
EMAIL=your-email@gmail.com
EMAIL_PASS=app-password
```

## Running the Service

### Development
```bash
npm run dev
```

### Production
```bash
npm start
```

### Email Worker (in separate terminal)
```bash
npm run worker
```

## API Endpoints

### Send OTP
```
POST /api/auth/send-otp
Content-Type: application/json

{
  "email": "user@example.com"
}

Response:
{
  "message": "OTP sent successfully"
}
```

### Verify OTP
```
POST /api/auth/verify-otp
Content-Type: application/json

{
  "email": "user@example.com",
  "otp": "123456"
}

Response:
{
  "message": "OTP verified successfully",
  "token": "Bearer <token>"
}
```

### Health Check
```
GET /health

Response:
{
  "status": "OK",
  "timestamp": "2024-03-12T..."
}
```

## Architecture

### Components

1. **API Server** (`server.js`): Express.js server handling OTP requests
2. **Email Worker** (`src/workers/email.worker.js`): Background worker consuming RabbitMQ queue
3. **Controllers**: Business logic for OTP operations
4. **Services**: 
   - Token service: JWT/token management
   - OTP service: OTP generation and verification
   - Queue service: Message queue operations
5. **Middleware**: Authentication and error handling
6. **Config**: Database and service connections
7. **Logger**: Centralized logging system

### Data Flow

1. Client sends email to `/api/auth/send-otp`
2. API validates email and generates OTP
3. Message queued to RabbitMQ
4. Email Worker picks up message
5. Email sent via Gmail SMTP
6. Client verifies OTP at `/api/auth/verify-otp`
7. Token issued for authenticated access

## Logging

Logs are stored in the `logs/` directory:
- `app.log`: Application and info logs
- `error.log`: Error logs only

## Docker Deployment

Build image:
```bash
docker build -t auth-email .
```

Run container:
```bash
docker run -p 3000:3000 \
  -e MONGO_URI=... \
  -e RABBIT_URL=... \
  -e REDIS_URL=... \
  -e EMAIL=... \
  -e EMAIL_PASS=... \
  auth-email
```

## Production Considerations

✅ Implemented:
- Error handling and validation
- Secure headers (Helmet.js)
- CORS protection
- Input sanitization
- Logging system
- Graceful shutdown
- Health checks
- Docker support
- Connection error handling
- Environment-based configuration

📋 Recommendations:
- Use environment-specific configurations
- Implement rate limiting (consider express-rate-limit)
- Add request/response compression (compression middleware)
- Use HTTPS in production
- Implement database connection pooling
- Add monitoring and alerting
- Implement request tracing/correlation IDs
- Use managed services (MongoDB Atlas, AWS SQS, etc.)
- Add comprehensive test suite
- Implement CI/CD pipeline

## Error Handling

The service includes:
- Try-catch blocks in async operations
- Proper HTTP status codes
- Detailed error logging
- User-friendly error messages
- Graceful degradation

## Security Features

- Helmet.js for HTTP headers
- CORS configuration
- Input validation and sanitization
- Error detail hiding in production
- Secure token generation
- Email format validation

## Performance

- Redis caching for fast OTP verification
- Asynchronous email processing via RabbitMQ
- Connection pooling
- Persistent message queues (no data loss)
- Durable exchanges and queues

## Contributing

1. Follow the existing code structure
2. Add error handling for new features
3. Update logging appropriately
4. Document API changes
5. Test in development mode

## License

ISC

## Support

For issues or questions, please create an issue in the repository.
