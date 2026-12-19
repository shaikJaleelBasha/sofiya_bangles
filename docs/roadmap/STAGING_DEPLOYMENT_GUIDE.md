# 🧪 Staging Infrastructure & Deployment Guide

> **Document ID:** `SOFIYA-STAGE-013`  
> **Topic:** Staging Server Provisioning • DNS • TLS Certificates • Automated Deployments • Rollbacks  
> **Target Environment:** `staging.sofiya.app` & `api-staging.sofiya.app`

---

## 🧭 1. Staging Purpose & Environment Parity

The **Staging Environment** is a production clone where features are validated under realistic network, security, and data conditions.

| Attribute | Local Development | Staging Environment | Production Environment |
| :--- | :--- | :--- | :--- |
| **Domain** | `localhost:3000 / 5000` | `staging.sofiya.app` | `sofiya.app` |
| **Networking** | Internal Loopback | Public Internet + Cloud Firewall | Public Internet + CDN + WAF |
| **SSL / TLS** | Plain HTTP | HTTPS (Let's Encrypt TLS) | HTTPS (Strict HSTS + TLS 1.3) |
| **Database** | Local Supabase Docker | Staging Supabase Project | Production Multi-AZ Supabase |
| **Data Policy** | Synthetic Seed Data | Anonymized / Synthetic Data | Live Customer Records |

---

## 🖥️ 2. Staging Server Provisioning (Ubuntu 24.04 LTS)

### Step 1: Firewall Configuration (UFW)
```bash
# Allow SSH, HTTP, and HTTPS only
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow ssh
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

### Step 2: Install Docker & Docker Compose on Ubuntu
```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
sudo chmod a+r /etc/apt/keyrings/docker.gpg

echo \
  "deb [arch="$(dpkg --print-architecture)" signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  "$(. /etc/os-release && echo "$VERSION_CODENAME")" stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo usermod -aG docker $USER
```

---

## 🔒 3. Automated TLS/SSL with Let's Encrypt (Certbot)

```bash
# 1. Install Certbot and Nginx plugin
sudo apt-get install -y certbot python3-certbot-nginx

# 2. Automatically obtain and configure SSL certificate
sudo certbot --nginx -d staging.sofiya.app -d api-staging.sofiya.app

# 3. Verify automatic renewal cronjob
sudo certbot renew --dry-run
```

---

## 🔄 4. Zero-Downtime Deployment & Rollback Script

```bash
#!/bin/bash
# scripts/deploy-staging.sh
set -e

echo "🚀 Deploying latest release to Staging..."
git pull origin main

# Rebuild container with new code
docker compose -f docker-compose.prod.yml build api

# Start new container without dropping traffic
docker compose -f docker-compose.prod.yml up -d --no-deps api

# Run database migrations
pnpm exec supabase db push --db-url $DATABASE_URL

echo "✅ Staging Deployment Successful!"
```

### Instant Rollback Command:
If staging reports errors post-deployment, immediately roll back to the previous stable Git commit:
```bash
# Roll back git and restart containers
git reset --hard HEAD~1
docker compose -f docker-compose.prod.yml up -d --build api
```
