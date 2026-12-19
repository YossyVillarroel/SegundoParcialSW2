#!/usr/bin/env bash
# =============================================================================
# Script de preparación para VM Ubuntu 24.04 en Azure (8 GB RAM)
# - Configura 4 GB de swap (clave para compilar y correr todos los servicios)
# - Instala Docker Engine + Docker Compose v2 plugin
# Uso: sudo bash deploy/setup-ubuntu.sh
# =============================================================================
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Ejecuta este script con sudo: sudo bash deploy/setup-ubuntu.sh"
  exit 1
fi

echo "==> [1/4] Configurando 4 GB de swap (si no existe)..."
if ! swapon --show | grep -q '/swapfile'; then
  fallocate -l 4G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  if ! grep -q '^/swapfile ' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
  sysctl -w vm.swappiness=10
  if ! grep -q '^vm.swappiness=' /etc/sysctl.conf; then
    echo 'vm.swappiness=10' >> /etc/sysctl.conf
  fi
  echo "Swap de 4 GB activado correctamente."
else
  echo "Swap ya estaba configurado; omitiendo."
fi

echo "==> [2/4] Instalando prerrequisitos y repositorio oficial de Docker..."
apt-get update -y
apt-get install -y ca-certificates curl gnupg openssl
install -m 0755 -d /etc/apt/keyrings
if [[ ! -f /etc/apt/keyrings/docker.asc ]]; then
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
fi

. /etc/os-release
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
  > /etc/apt/sources.list.d/docker.list

echo "==> [3/4] Instalando Docker Engine y Docker Compose plugin..."
apt-get update -y
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker

TARGET_USER="${SUDO_USER:-$USER}"
if [[ -n "${TARGET_USER}" && "${TARGET_USER}" != "root" ]]; then
  usermod -aG docker "${TARGET_USER}"
  echo "Usuario '${TARGET_USER}' agregado al grupo docker (cierra y vuelve a abrir SSH)."
fi

echo "==> [4/4] Verificación de versiones y memoria:"
docker --version
docker compose version
free -h

cat <<'EOF'

Listo. Siguientes pasos en la carpeta del repositorio:
  1. cp .env.cloud.example .env.cloud
  2. nano .env.cloud   # Completa PUBLIC_DOMAIN (<IP>.sslip.io), contraseñas y GEMINI_API_KEY
  3. docker compose --env-file .env.cloud -f docker-compose.cloud.yml config --quiet
  4. docker compose --env-file .env.cloud -f docker-compose.cloud.yml up -d --build
  5. Abre puertos 80 y 443 (TCP) en el NSG de Azure y accede a https://<PUBLIC_DOMAIN>
EOF
