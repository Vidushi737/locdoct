#!/usr/bin/env bash
# One-time OS setup for the LOCDOCT backend on an Ubuntu VM (Oracle Cloud Always Free).
# Run this on the VM as the default sudo-capable user (for Ubuntu images: `ubuntu`).
#
# It installs Docker, enables the firewall ports Caddy needs, adds swap, and prepares
# /opt/locdoct. It does NOT clone the repo or start the app — see docs/08-deployment.md.

set -euo pipefail

if [[ "$(id -u)" -eq 0 ]]; then
  echo "Run this as your normal user with sudo available, not as root." >&2
  exit 1
fi

if ! command -v apt-get >/dev/null 2>&1; then
  echo "This script supports Ubuntu/Debian only." >&2
  exit 1
fi

echo "==> Installing base packages"
sudo apt-get update -y
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y \
  ca-certificates \
  curl \
  git \
  gnupg \
  iptables-persistent \
  unattended-upgrades

echo "==> Installing Docker Engine + Compose plugin"
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo systemctl enable --now docker
sudo usermod -aG docker "$USER"

echo "==> Adding swap (2 GB) if none exists"
if ! swapon --show | grep -q .; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo "==> Opening ports 80/443 in the VM firewall"
# Oracle's Ubuntu images ship with an iptables REJECT rule near the end of INPUT.
# The Oracle VCN security list must also allow these ports (done in the console).
for port in 80 443; do
  if ! sudo iptables -C INPUT -p tcp --dport "$port" -j ACCEPT 2>/dev/null; then
    sudo iptables -I INPUT -p tcp --dport "$port" -j ACCEPT
  fi
done
sudo netfilter-persistent save || true

echo "==> Enabling unattended security upgrades"
sudo dpkg-reconfigure -f noninteractive unattended-upgrades || true
sudo systemctl enable --now unattended-upgrades || true

echo "==> Preparing /opt/locdoct"
sudo mkdir -p /opt/locdoct/backups
sudo chown -R "$USER":"$USER" /opt/locdoct

cat <<'EOF'

Done.

Next steps:
  1. Add ingress rules for TCP 80 and 443 (source 0.0.0.0/0) in the Oracle VCN
     security list. Optionally restrict SSH (22) to your own IP.
  2. Log out and back in so the docker group applies, then verify:
       docker run --rm hello-world
  3. Create a free DuckDNS subdomain (or use sslip.io) pointing at this VM's
     public IPv4 address. See docs/08-deployment.md, section 6.
  4. Clone the repo:
       git clone <your-repo-url> /opt/locdoct/app
  5. Create /opt/locdoct/app/.env.production from .env.production.example,
     fill in the secrets, then run:
       chmod 600 .env.production
       ./deploy/update.sh
EOF
