# Rownaa Real Server Firewall Setup Guide (Plain English)

Your Rownaa website now has **two layers of firewall protection**:

1. **Inner Application Firewall (Already Running Inside Your Website):**
   Located in `src/middlewares/wafShield.js`. It automatically inspects incoming requests for SQL injection, XSS scripts, path traversal, scanner traps (`/.env`, `/wp-admin`, `/phpmyadmin`), prototype pollution, and cloud metadata tricks, and automatically bans repeat offenders for 30 minutes.
   - Admins can check live blocked attacks and active bans via `GET /api/settings/security/waf` and unban an IP via `POST /api/settings/security/waf/unban`.

2. **Outer Server Firewall (For When You Put Your Website Live Online):**
   Located in `deploy/firewall/docker-compose.firewall.yml`. It uses the top defensive tools from your security collection:
   - **BunkerWeb + ModSecurity v3 + OWASP Core Rule Set:** Sits in front of your website, turns on free automatic HTTPS, blocks bots/scanners, and filters bad traffic before it even reaches Node.js.
   - **CrowdSec:** Blocks globally known hacker IPs and automatically bans anyone attacking your server.
   - **Uptime Kuma:** Watches `/api/health` 24/7 and sends you an alert (Email/Telegram/WhatsApp webhook) if your site ever slows down or stops.

---

## How to Turn On the Outer Firewall on Your Live Server (5 Steps)

1. **Install Docker** on your Linux server (Ubuntu/Debian VPS).
2. **Close all ports except 80, 443, and SSH** using the server's built-in firewall:
   ```bash
   sudo ufw default deny incoming
   sudo ufw default allow outgoing
   sudo ufw allow 22/tcp
   sudo ufw allow 80/tcp
   sudo ufw allow 443/tcp
   sudo ufw enable
   ```
3. **Edit `deploy/firewall/docker-compose.firewall.yml`:**
   - Change `your-domain.com` to your real website domain.
   - Change `admin@your-domain.com` to your real email address (for automatic free HTTPS certificates).
4. **Create a CrowdSec bouncer key** after first start:
   ```bash
   docker compose -f deploy/firewall/docker-compose.firewall.yml up -d crowdsec
   docker exec rownaa-crowdsec-ips cscli bouncers add bunkerweb
   ```
   Copy the key it prints into your `.env` file as `CROWDSEC_BOUNCER_KEY=...`.
5. **Start the full protected stack:**
   ```bash
   docker compose -f deploy/firewall/docker-compose.firewall.yml up -d
   ```

## Bonus Step: Off-Site Daily Cloud Backup (Zero Data Loss)
Your website automatically saves encrypted `.bak.enc` backups inside the `backups/` folder. On your live server, schedule a daily `rclone sync ./backups remote:rownaa-backups` job (to Google Drive, Backblaze B2, or Cloudflare R2) so your data survives even if the server hard drive fails completely.
