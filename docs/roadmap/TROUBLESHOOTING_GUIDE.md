# 🩺 Troubleshooting & Diagnostics Guide

> **Document ID:** `SOFIYA-DEBUG-018`  
> **Topic:** Common Developer Errors • Port Conflicts • Docker • Networking • Database Fixes

---

## 🛑 1. Port Conflicts (EADDRINUSE)

### Symptom:
`Error: listen EADDRINUSE: address already in use :::5000`

### Cause:
A previous node process or background task is still bound to the port.

### Fix for Windows (PowerShell):
```powershell
# 1. Identify which Process ID (PID) is using port 5000
Get-NetTCPConnection -LocalPort 5000 | Select-Object OwningProcess

# 2. Kill the process forcefully (replace 1234 with actual PID)
Stop-Process -Id 1234 -Force
```

### Fix for Linux / macOS:
```bash
# Find and kill process on port 5000
sudo kill -9 $(sudo lsof -t -i:5000)
```

---

## 📱 2. Android Emulator Cannot Connect to Local API

### Symptom:
Mobile app throws `Network request failed` or `Connection refused` when calling `http://localhost:5000/api/v1/...`.

### Cause:
Inside the Android Emulator, `localhost` points to the emulator's own virtual interface, not your development PC.

### Fix:
In your mobile `.env` or API configuration, use the special Android host bridge address:
```bash
# Android Emulator host gateway IP:
API_BASE_URL=http://10.0.2.2:5000/api/v1
```
*(For physical mobile phones on the same Wi-Fi, use your computer's LAN IP, e.g. `http://192.168.1.50:5000/api/v1`).*

---

## 🐳 3. Supabase CLI Fails: Port 5432 Conflict

### Symptom:
`Error: port 5432 is already in use by another program.`

### Cause:
You have a native PostgreSQL service (like pgAdmin or Windows Postgres Service) running on host port 5432.

### Fix:
1. Stop the local PostgreSQL service in Windows Services (`services.msc`), OR
2. Change the host port in `supabase/config.toml` from `5432` to `54320`.

---

## 🚫 4. CORS Errors in Web Browser Console

### Symptom:
`Access to fetch at 'http://localhost:5000/api/v1/...' from origin 'http://localhost:3000' has been blocked by CORS policy.`

### Cause:
Express CORS middleware is either missing or does not include `http://localhost:3000` in its `origin` whitelist.

### Fix in `apps/api/src/app.ts`:
```typescript
import cors from 'cors';

app.use(cors({
  origin: [process.env.WEB_URL || 'http://localhost:3000'],
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key']
}));
```

---

## 🔄 5. Docker Compose Rebuilding Cleanly

If Docker containers act strange or serve outdated code, do a complete clean rebuild:
```bash
# Stop and remove containers, networks, and orphaned volumes
docker compose down -v

# Prune builder cache and rebuild without cache
docker compose build --no-cache
docker compose up -d
```
