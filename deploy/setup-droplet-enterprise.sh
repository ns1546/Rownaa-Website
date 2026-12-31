#!/usr/bin/env bash
# ==============================================================================
# Rownaa Enterprise Setup Script for $6/month DigitalOcean Ubuntu Droplet
# Installs & configures:
#   1. 2 GB Swap Memory (prevents crashes on 1 GB RAM Droplet)
#   2. Primary Database:
#        - Default (--sqlite): Proven SQLite3-WAL (fastest & safest on $6 / 1 GB RAM)
#        - Optional (--postgres): Free Self-Hosted PostgreSQL (locked to 127.0.0.1 only)
#   3. Private Admin Login Door (ADMIN_LOGIN_SLUG) + 8-hour Admin sessions + 2FA ready
#   4. 3-Place Automated Encrypted Backups:
#        - Primary Local Folder:   ./backups
#        - Secondary Safe Folder:  /var/backups/rownaa (chmod 700)
#        - Off-site Cloud Vaults:  Free Cloudflare R2 / Backblaze B2 (placeholders in .env)
#   5. Fresh Cryptographic Secrets (.env with chmod 600)
#   6. UFW Firewall + PM2 24/7 Process Manager
#
# Usage (run from your project folder on Ubuntu):
#   chmod +x deploy/setup-droplet-enterprise.sh
#   sudo bash deploy/setup-droplet-enterprise.sh            # Recommended: SQLite3-WAL
#   sudo bash deploy/setup-droplet-enterprise.sh --postgres # Optional: Free PostgreSQL
# ==============================================================================

set -euo pipefail

DB_MODE="sqlite"
if [[ "${1:-}" == "--postgres" ]]; then
  DB_MODE="postgres"
fi

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_USER="${SUDO_USER:-$(whoami)}"
DB_NAME="rownaa_db"
DB_USER="rownaa_user"
SEC_BACKUP_DIR="/var/backups/rownaa"
ENV_FILE="${APP_DIR}/.env"

echo "================================================================"
echo "  Rownaa Enterprise Setup — DigitalOcean Droplet"
echo "  Project Folder : ${APP_DIR}"
echo "  App User       : ${APP_USER}"
echo "  Database Mode  : ${DB_MODE}"
echo "================================================================"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Please run this script with sudo: sudo bash deploy/setup-droplet-enterprise.sh"
  exit 1
fi

# 1. Add 2 GB Swap Memory (protects 1 GB RAM Droplet from OOM crashes)
echo "[1/7] Checking 2 GB swap memory..."
if ! swapon --show | grep -q '/swapfile'; then
  if [[ ! -f /swapfile ]]; then
    fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
    chmod 600 /swapfile
    mkswap /swapfile
  fi
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  sysctl -w vm.swappiness=10 >/dev/null
  grep -q '^vm.swappiness=' /etc/sysctl.conf || echo 'vm.swappiness=10' >> /etc/sysctl.conf
  echo "  -> 2 GB swap enabled."
else
  echo "  -> Swap already active."
fi

# 2. Install system safety tools (+ PostgreSQL only when --postgres is passed)
echo "[2/7] Installing system safety tools..."
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y openssl ufw curl ca-certificates
DB_PASS=""

if [[ "${DB_MODE}" == "postgres" ]]; then
  echo "  -> Installing PostgreSQL (free enterprise database)..."
  apt-get install -y postgresql postgresql-contrib
  systemctl enable postgresql
  systemctl start postgresql

  echo "[3/7] Setting up primary PostgreSQL database (${DB_NAME})..."
  DB_PASS="$(openssl rand -hex 24)"

  sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${DB_USER}') THEN
    CREATE ROLE ${DB_USER} WITH LOGIN PASSWORD '${DB_PASS}';
  END IF;
END
\$\$;
SQL

  if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='${DB_NAME}'" | grep -q 1; then
    sudo -u postgres createdb -O "${DB_USER}" "${DB_NAME}"
    echo "  -> Created database ${DB_NAME} owned by ${DB_USER}."
  else
    echo "  -> Database ${DB_NAME} already exists (leaving existing data untouched)."
    if [[ ! -f "${ENV_FILE}" ]]; then
      sudo -u postgres psql -v ON_ERROR_STOP=1 -c "ALTER USER ${DB_USER} WITH PASSWORD '${DB_PASS}';"
    fi
  fi

  PG_CONF="$(sudo -u postgres psql -tAc 'SHOW config_file;' | xargs)"
  if [[ -f "${PG_CONF}" ]]; then
    sed -i "s/^#\?listen_addresses\s*=.*/listen_addresses = '127.0.0.1'/" "${PG_CONF}"
    systemctl reload postgresql
  fi
  echo "  -> PostgreSQL locked strictly to 127.0.0.1 (private to this server)."
else
  echo "[3/7] Using proven SQLite3-WAL database (permanent 25 GB SSD, fastest for 1 GB RAM)."
fi

# 4. Create Protected Primary & Secondary Backup Directories
echo "[4/7] Creating protected backup vaults..."
mkdir -p "${APP_DIR}/backups"
mkdir -p "${SEC_BACKUP_DIR}"
chown -R "${APP_USER}:${APP_USER}" "${APP_DIR}/backups" "${SEC_BACKUP_DIR}"
chmod 700 "${APP_DIR}/backups" "${SEC_BACKUP_DIR}"
echo "  -> Primary backup folder   : ${APP_DIR}/backups"
echo "  -> Secondary safe folder   : ${SEC_BACKUP_DIR} (chmod 700)"

# 5. Generate Secure .env File (preserves existing .env if already present)
echo "[5/7] Configuring .env with fresh secret keys..."
if [[ -f "${ENV_FILE}" ]]; then
  cp "${ENV_FILE}" "${ENV_FILE}.bak.$(date +%Y%m%d%H%M%S)"
  chmod 600 "${ENV_FILE}.bak."* 2>/dev/null || true
  echo "  -> Existing .env found and backed up (not overwritten)."
else
  JWT_SECRET_VAL="$(openssl rand -hex 48)"
  COOKIE_SECRET_VAL="$(openssl rand -hex 48)"
  KYC_KEY_VAL="$(openssl rand -hex 48)"
  ADMIN_SLUG_VAL="hq-$(openssl rand -hex 6)"
  SERVER_IP="$(curl -fsS --max-time 4 https://checkip.amazonaws.com 2>/dev/null || hostname -I | awk '{print $1}')"
  SERVER_IP="$(echo "${SERVER_IP}" | tr -d '[:space:]')"

  if [[ "${DB_MODE}" == "postgres" ]]; then
    DB_BLOCK="DB_ENGINE=postgres
DATABASE_URL=postgres://${DB_USER}:${DB_PASS}@127.0.0.1:5432/${DB_NAME}
PG_SSL=false"
  else
    DB_BLOCK="DB_ENGINE=sqlite
# DATABASE_URL=postgres://user:pass@127.0.0.1:5432/${DB_NAME}"
  fi

  cat > "${ENV_FILE}" <<EOF
# ==============================================================================
# Rownaa Production Environment (Auto-generated by setup-droplet-enterprise.sh)
# Keep this file private (chmod 600) and save a copy of your keys in a password manager!
# ==============================================================================
NODE_ENV=production
PORT=3000
TRUST_PROXY=1

# Update to https://your-domain.com after connecting your domain
APP_URL=http://${SERVER_IP}:3000
ALLOWED_ORIGINS=http://${SERVER_IP}:3000

# Strong Auto-Generated Security Keys (SAVE THESE SAFELY!)
JWT_SECRET=${JWT_SECRET_VAL}
COOKIE_SECRET=${COOKIE_SECRET_VAL}
KYC_ENCRYPTION_KEY=${KYC_KEY_VAL}
JWT_EXPIRES_IN=7d

# Private Admin Login Door (bookmark this secret link — public login blocks Admin!)
ADMIN_LOGIN_SLUG=${ADMIN_SLUG_VAL}
ADMIN_JWT_EXPIRES_IN=8h

# Primary Database (permanent 25 GB SSD on this Droplet)
${DB_BLOCK}

# Automated Hourly 3-Place Encrypted Backups
BACKUP_DIR=${APP_DIR}/backups
BACKUP_SECONDARY_DIR=${SEC_BACKUP_DIR}
BACKUP_INTERVAL_MINUTES=60
BACKUP_RETENTION_COUNT=72

# Optional Cloud Vault #1 — Free Cloudflare R2 (10 GB free/month) or DO Spaces
BACKUP_S3_ENDPOINT=
BACKUP_S3_BUCKET=
BACKUP_S3_REGION=auto
BACKUP_S3_ACCESS_KEY_ID=
BACKUP_S3_SECRET_ACCESS_KEY=
BACKUP_S3_PREFIX=rownaa-backups

# Optional Cloud Vault #2 — Independent Disaster Backup (e.g., Backblaze B2, 10 GB free)
BACKUP_S3_DR_ENDPOINT=
BACKUP_S3_DR_BUCKET=
BACKUP_S3_DR_REGION=auto
BACKUP_S3_DR_ACCESS_KEY_ID=
BACKUP_S3_DR_SECRET_ACCESS_KEY=
BACKUP_S3_DR_PREFIX=rownaa-backups-dr

# Optional Webhook Alert if any backup copy fails
BACKUP_WEBHOOK_URL=

# Built-In Web Application Firewall (WAF)
WAF_STRIKE_THRESHOLD=5
WAF_BAN_MINUTES=30
WAF_AUTH_PROBE_THRESHOLD=8
EOF

  chown "${APP_USER}:${APP_USER}" "${ENV_FILE}"
  chmod 600 "${ENV_FILE}"
  echo "  -> Created fresh ${ENV_FILE} with chmod 600."
fi

# 6. Install Production Packages, Seed Schema & Start with PM2
echo "[6/7] Installing dependencies, preparing database tables, and starting PM2..."
if ! command -v node >/dev/null 2>&1; then
  echo "  -> Node.js not found. Installing Node.js 20 LTS..."
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi

if ! command -v pm2 >/dev/null 2>&1; then
  npm install -g pm2
fi

sudo -u "${APP_USER}" bash -c "cd '${APP_DIR}' && npm ci --omit=dev && node seed.js"
sudo -u "${APP_USER}" bash -c "cd '${APP_DIR}' && (pm2 describe rownaa >/dev/null 2>&1 && pm2 restart rownaa --update-env || pm2 start server.js --name rownaa) && pm2 save"
pm2 startup systemd -u "${APP_USER}" --hp "$(eval echo "~${APP_USER}")" >/dev/null 2>&1 || true

# 7. Configure UFW Firewall (blocks all unused ports including PostgreSQL 5432)
echo "[7/7] Configuring UFW Firewall..."
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw allow 3000/tcp >/dev/null   # Remove once Nginx + HTTPS domain is active
ufw --force enable >/dev/null

echo "================================================================"
echo "  SETUP COMPLETE!"
echo "  Primary DB      : ${DB_MODE} (permanent 25 GB SSD on this Droplet)"
echo "  Private Admin   : check ADMIN_LOGIN_SLUG in ${ENV_FILE}"
echo "                    (bookmark http://YOUR_DOMAIN/<ADMIN_LOGIN_SLUG>)"
echo "  Backup Place #1 : ${APP_DIR}/backups (hourly encrypted)"
echo "  Backup Place #2 : ${SEC_BACKUP_DIR} (hourly encrypted mirror)"
echo "  Backup Place #3 : Add free Cloudflare R2 keys to ${ENV_FILE}"
echo "  Backup Place #4 : Add free Backblaze B2 keys to ${ENV_FILE} (optional)"
echo ""
echo "  IMPORTANT: Save KYC_ENCRYPTION_KEY & ADMIN_LOGIN_SLUG from ${ENV_FILE}"
echo "  in a safe password manager!"
echo "  Check live status: pm2 status && pm2 logs rownaa --lines 30"
echo "================================================================"
