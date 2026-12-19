# 🌐 Networking Fundamentals for Software & Infrastructure Engineers

> **Document ID:** `SOFIYA-NET-008`  
> **Topic:** Computer Networking from First Principles to Local & Cloud Production  
> **Target:** Software Engineers, Backend Architects & DevOps Practitioners

---

## 🧭 1. Core Networking Mental Model

In modern fullstack applications, understanding networking is essential for debugging connection timeouts, CORS errors, mobile emulator dropouts, and container communication.

```mermaid
flowchart LR
    Client["Client Device<br/>(Browser / Mobile Phone)<br/>IP: 192.168.1.50"] 
    -->|"DNS Lookup<br/>'api.sofiya.app' -> 104.21.5.12"| DNS["DNS Server<br/>(Port 53)"]
    Client -->|"HTTPS (Port 443)<br/>TLS Encrypted TCP Packet"| Firewall["Cloud Firewall<br/>(UFW / Security Group)"]
    Firewall -->|"Forward Port 443"| Proxy["Reverse Proxy<br/>(Nginx :443)"]
    Proxy -->|"HTTP Forward<br/>http://api:5000"| API["Express Backend<br/>(Node.js :5000)"]
    API -->|"TCP Socket<br/>pg://postgres:5432"| DB["PostgreSQL<br/>(:5432)"]
```

---

## 📡 2. IP Addresses, Subnets & Localhost

### 2.1 Public vs. Private IP Addresses
- **Public IPs:** Globally routable on the public Internet (assigned by ISPs and cloud providers).
- **Private IPs (RFC 1918):** Unroutable on the public internet; reserved for local area networks (LANs) and container bridge networks:
  - `10.0.0.0/8` (Large enterprises / Cloud VPCs)
  - `172.16.0.0/12` (Commonly used by Docker default bridge networks: `172.17.0.0/16`)
  - `192.168.0.0/16` (Home Wi-Fi routers and local LANs)

### 2.2 What is `localhost` and `127.0.0.1`?
- **`127.0.0.1` (IPv4 Loopback):** A virtual network interface implemented directly in the operating system kernel. Packets sent to `127.0.0.1` never touch a physical network card or Wi-Fi chip; the kernel immediately routes them back to listening sockets on the same machine.
- **`localhost`:** The default hostname that resolves to `127.0.0.1` (or `::1` in IPv6) via your operating system's `hosts` file.

> [!WARNING]
> **Mobile Emulator Pitfall:**  
> When running the mobile app in an Android Emulator, `localhost` refers to the **emulator itself**, NOT your development computer! To connect the Android emulator to your local Express API running on your machine, use **`10.0.2.2:5000`** (the Android emulator's special gateway IP to host loopback).

---

## 🚪 3. Ports & Socket Multiplexing

A single machine with a single IP address can run hundreds of different services simultaneously. **Ports** (ranging from `0` to `65535`) act as unique apartment numbers inside the IP address building:

| Port | Protocol | Common Service in Sofiya Bangles |
| :---: | :---: | :--- |
| **80** | HTTP | Plain web traffic (redirected to 443 by Nginx) |
| **443** | HTTPS | TLS/SSL encrypted web and API traffic |
| **3000** | TCP | Next.js Web Development Server |
| **5000** | TCP | Express.js API Backend Server |
| **5432** | TCP | PostgreSQL Direct Database Engine |
| **6543** | TCP | PgBouncer Connection Pooler |
| **6379** | TCP | Redis In-Memory Cache |
| **8081** | TCP | React Native Metro Bundler |

---

## 🔒 4. HTTP, HTTPS & The TLS Handshake

### The 3-Way TCP Handshake
Before any HTTP data can be sent, client and server establish a reliable connection:
1. **SYN:** Client sends Synchronize packet (`"Can you hear me?"`).
2. **SYN-ACK:** Server responds with Synchronize-Acknowledge (`"Yes, I hear you. Can you hear me?"`).
3. **ACK:** Client acknowledges (`"Yes, let's talk."`).

### The TLS Encryption Layer (HTTPS)
HTTPS wraps plain HTTP inside a **Transport Layer Security (TLS)** cryptographic tunnel. Even if someone intercepts Wi-Fi packets at a coffee shop, all URLs, headers, cookies, passwords, and JSON payloads appear as scrambled ciphertext.

---

## 🛡️ 5. CORS (Cross-Origin Resource Sharing)

### Why does CORS exist?
CORS is a **browser security mechanism** (it does not exist on mobile apps or curl). The **Same-Origin Policy (SOP)** prevents malicious websites from reading data from another site using your logged-in cookies.

An "Origin" is defined by: `Protocol + Domain + Port`.  
- `http://localhost:3000` (Next.js web) and `http://localhost:5000` (Express API) have **different ports**, so the browser treats them as **cross-origin**!

```mermaid
sequenceDiagram
    autonumber
    Browser->>API: 1. OPTIONS /api/v1/seller/sales (Preflight Request)
    Note over API: Checks origin allowlist
    API-->>Browser: 2. Access-Control-Allow-Origin: http://localhost:3000<br/>Access-Control-Allow-Methods: POST, GET, OPTIONS
    Browser->>API: 3. Actual POST /api/v1/seller/sales + Bearer Token
    API-->>Browser: 4. 201 Created JSON Response
```

---

## 🛠️ 6. Hands-On Diagnostic Commands

Master these essential networking commands in your terminal:

```bash
# 1. Test basic network connectivity to a host
ping 8.8.8.8

# 2. Check which process is listening on Port 5000 (Windows PowerShell)
Get-NetTCPConnection -LocalPort 5000 | Select-Object OwningProcess, State

# 3. Check listening ports on Linux / macOS
sudo lsof -i :5000
# or
netstat -tuln | grep 5000

# 4. Perform an HTTP GET request and inspect headers
curl -v http://localhost:5000/api/v1/health

# 5. Simulate a CORS Preflight OPTIONS request
curl -X OPTIONS http://localhost:5000/api/v1/products \
  -H "Origin: http://localhost:3000" \
  -H "Access-Control-Request-Method: GET" -v
```
