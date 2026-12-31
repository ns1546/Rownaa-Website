#!/usr/bin/env bash
# ==============================================================================
# Rownaa Linux Server Hardening & Off-Site Encrypted Backup Script (Ubuntu/Debian)
# Applies Suricata/Wazuh/CrowdSec host-level defense-in-depth practices.
# Run as root (sudo bash deploy/firewall/harden-linux-server.sh) on a fresh VPS.
# ==============================================================================
set -euo pipefail

echo "[1/5] Enabling UFW firewall (allow only SSH 22, HTTP 80, HTTPS 443)..."
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp comment 'SSH'
ufw allow 80/tcp comment 'HTTP (redirected to HTTPS by BunkerWeb)'
ufw allow 443/tcp comment 'HTTPS'
ufw --force enable

echo "[2/5] Enabling Fail2Ban for SSH brute-force protection..."
apt-get update -qq
apt-get install -y -qq fail2ban unattended-upgrades
systemctl enable --now fail2ban

echo "[3/5] Enabling automatic OS security updates..."
dpkg-reconfigure -f noninteractive unattended-upgrades || true

echo "[4/5] Applying safe Linux kernel network hardening (SYN flood & spoofing defense)..."
cat >/etc/sysctl.d/99-rownaa-security.conf <<'EOF'
net.ipv4.tcp_syncookies = 1
net.ipv4.conf.all.rp_filter = 1
net.ipv4.conf.default.rp_filter = 1
net.ipv4.conf.all.accept_redirects = 0
net.ipv4.conf.default.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.icmp_echo_ignore_broadcasts = 1
EOF
sysctl --system >/dev/null

echo "[5/5] Server firewall & kernel hardening complete!"
echo "Next: Configure daily off-site cloud backup of ./backups/*.bak.enc using rclone:"
echo "  Example cron: 0 3 * * * rclone sync /path/to/rownaa/backups remote:rownaa-backups"
