# 🚀 Production Infrastructure, Hardening & Deployment Handbook

> **Document ID:** `SOFIYA-PROD-014`  
> **Topic:** Production Server Hardening • SSL Termination • Rate Limiting • Logging & Uptime  
> **Target:** Live Multi-Tenant Commercial Operations (`sofiya.app` & `api.sofiya.app`)

---

## 🏛️ 1. Production Architecture Overview

The production architecture isolates the database, terminates SSL at the edge, and runs stateless containerized application instances:

```mermaid
flowchart TD
    Users["🌍 Live Shoppers & Sellers"] --> Cloudflare["🛡️ Cloudflare CDN / WAF<br/>DDoS Mitigation, Edge Caching, TLS 1.3"]
    Cloudflare --> Nginx["🌐 Hardened Nginx Reverse Proxy<br/>Port 443 -> Port 5000"]
    
    subgraph AppCluster["Stateless Node.js Instances"]
        API1["⚡ Express API Instance 1<br/>Port 5001"]
        API2["⚡ Express API Instance 2<br/>Port 5002"]
    end

    subgraph DataCluster["Managed Cloud Tier (Supabase)"]
        Pooler["🔄 PgBouncer Connection Pooler<br/>Port 6543 (Transaction Mode)"]
        ProdDB["🐘 PostgreSQL 15+<br/>Multi-AZ, Daily Backups, PITR"]
    end

    Nginx -->|Round Robin Load Balancing| AppCluster
    AppCluster --> Pooler
    Pooler --> ProdDB
```

---

## 🔒 2. Hardened Nginx Production Configuration (`/etc/nginx/sites-available/sofiya.conf`)

```nginx
# Upstream load-balanced API cluster
upstream api_cluster {
    server 127.0.0.1:5001;
    server 127.0.0.1:5002;
    keepalive 32;
}

# Rate Limiting Zone: 30 requests per minute per IP for public endpoints
limit_req_zone $binary_remote_addr zone=api_limit:10m rate=30r/m;

server {
    listen 80;
    server_name sofiya.app api.sofiya.app;
    # Redirect all HTTP to HTTPS
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name api.sofiya.app;

    # SSL Certificates (managed by Certbot)
    ssl_certificate /etc/letsencrypt/live/api.sofiya.app/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.sofiya.app/privkey.pem;

    # Modern TLS Security Ciphers
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers on;
    ssl_ciphers ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384;

    # Enterprise Security Headers
    add_header X-Frame-Options "DENY" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Strict-Transport-Security "max-age=63072000; includeSubDomains; preload" always;

    # API Proxy Location
    location /api/ {
        limit_req zone=api_limit burst=10 nodelay;

        proxy_pass http://api_cluster;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;

        # Timeouts
        proxy_connect_timeout 5s;
        proxy_read_timeout 30s;
    }
}
```

---

## 📈 3. Centralized Logging & Error Tracking

1. **Sentry Error Tracking:**  
   Every unhandled error in the Express server is captured with request IDs and stack traces, while automatically redacting sensitive credentials and customer phone numbers.
2. **Uptime Monitoring:**  
   External monitoring (BetterUptime or UptimeRobot) probes `https://api.sofiya.app/api/v1/health` every 60 seconds. If two consecutive pings fail, it triggers immediate SMS/WhatsApp alerts to the engineering on-call rotation.
3. **Database Health Dashboard:**  
   Track CPU, connection count, and slow queries (> 200ms) in Supabase Dashboard.
