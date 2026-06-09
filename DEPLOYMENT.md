# Production Deployment & Setup Guide

## Quick Start (Development)

### With Docker Compose (Recommended)
```bash
# Set environment variables
export EMAIL=your-email@gmail.com
export EMAIL_PASS=your-app-password

# Start all services (MongoDB, RabbitMQ, Redis, auth-service, email-worker)
docker-compose up -d

# View logs
docker-compose logs -f auth-service

# Stop services
docker-compose down
```

### Local Setup
```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env with your values

# 3. Start MongoDB, RabbitMQ, Redis locally
# (use Docker Compose for these separately if needed)

# 4. Run application (Terminal 1)
npm run dev

# 5. Run email worker (Terminal 2)
npm run worker
```

## Production Deployment

### Environment Setup
```bash
# Create production .env
NODE_ENV=production
PORT=5000
MONGO_URI=<your-mongodb-uri>
RABBIT_URL=<your-rabbitmq-uri>
REDIS_URL=<your-redis-uri>
EMAIL=<your-email>
EMAIL_PASS=<your-app-password>
```

### Docker Deployment
```bash
# Build production image
docker build -t auth-email:latest .

# Run with environment file
docker run -d \
  --env-file .env \
  --publish 5000:5000 \
  --name auth-email \
  auth-email:latest
```

### Kubernetes Deployment
```bash
# Apply all manifests
kubectl apply -f k8s/ -n choosemood

# Check status
kubectl get pods -n choosemood
kubectl logs deployment/auth-email -n choosemood

# Scale
kubectl scale deployment/auth-email --replicas=3 -n choosemood
```

### AWS ECS Deployment
```bash
# Build and push image
docker build -t auth-email:latest .
aws ecr get-login-password | docker login --username AWS --password-stdin <account>.dkr.ecr.<region>.amazonaws.com
docker tag auth-email:latest <account>.dkr.ecr.<region>.amazonaws.com/auth-email:latest
docker push <account>.dkr.ecr.<region>.amazonaws.com/auth-email:latest

# Create ECS task definition
aws ecs register-task-definition --cli-input-json file://task-definition.json

# Create and run service
aws ecs create-service --cluster production --service-name auth-email --task-definition auth-email --desired-count 2 --launch-type FARGATE
```

## Health Checks

```bash
# Check API health
curl http://localhost:5000/health

# Check MongoDB
curl -X POST http://localhost:5000/api/auth/send-otp \
  -H "Content-Type: application/json" \
  -d '{"email": "test@example.com"}'
```

## Monitoring & Logs

### Local Logs
```bash
# View application logs
tail -f logs/app.log

# View error logs
tail -f logs/error.log

# Real-time monitoring
docker-compose logs -f
```

### Production Monitoring
- Use CloudWatch for AWS
- Use Stackdriver for GCP
- Use Azure Monitor for Azure
- Use ELK Stack or Datadog for self-hosted

## Scaling

### Horizontal Scaling
```bash
# Increase replicas in Kubernetes
kubectl scale deployment auth-email --replicas=3

# In ECS
aws ecs update-service --cluster production --service auth-email --desired-count 3
```

### API Server
- Stateless service - can scale horizontally
- Use load balancer (ALB/NLB) to distribute traffic
- Place behind reverse proxy (Nginx/Caddy)

### Email Worker
- Can run multiple instances for increased throughput
- RabbitMQ handles message distribution
- Implement worker pool for concurrent processing

## Backup & Recovery

### MongoDB
```bash
# Backup
mongodump --uri "mongodb+srv://..." --out ./backup

# Restore
mongorestore --uri "mongodb+srv://..." ./backup
```

### Configuration Backup
```bash
# Backup .env
cp .env .env.backup
```

## Security Checklist

- [ ] Use HTTPS in production
- [ ] Rotate credentials regularly
- [ ] Use managed databases (MongoDB Atlas, etc.)
- [ ] Enable database encryption
- [ ] Use environment variables for secrets
- [ ] Implement rate limiting
- [ ] Add Web Application Firewall (WAF)
- [ ] Enable CORS only for trusted domains
- [ ] Use API Gateway with authentication
- [ ] Monitor for suspicious activities
- [ ] Keep dependencies updated
- [ ] Run regular security scans

## Performance Optimization

1. **Database Indexing** ✅ (Already configured)
2. **Caching** ✅ (Redis configured)
3. **Message Queue** ✅ (RabbitMQ configured)
4. **Load Balancing** - Add reverse proxy
5. **CDN** - For static assets
6. **Compression** - Add compression middleware
7. **Connection Pooling** - Configure per service

## Troubleshooting

### Service Won't Start
```bash
# Check logs
docker logs auth-email-service

# Check environment variables
env | grep -E "MONGO|RABBIT|REDIS|EMAIL"

# Test connections
curl http://localhost:3000/health
```

### High Memory Usage
```bash
# Check Node.js heap
node --max-old-space-size=2048 server.js

# Monitor with
npm install -g clinic
clinic doctor -- npm start
```

### Slow Email Sending
- Check RabbitMQ queue size
- Increase worker instances
- Check Gmail rate limits
- Enable parallel email processing

## Maintenance

### Regular Tasks
- Monitor disk space
- Check error logs daily
- Update dependencies monthly
- Review security advisories
- Backup database weekly
- Test disaster recovery

### Update Strategy
```bash
# Security patches
npm audit fix

# Minor updates
npm update

# Major version upgrades (test in staging first)
npm install express@next
```

## Support & Help

- Check README.md for API documentation
- Review logs in `logs/` directory
- Check GitHub Issues for known issues
- Monitor service health endpoint

---

**Last Updated**: March 12, 2024
**Version**: 1.0.0
**Status**: Production Ready
