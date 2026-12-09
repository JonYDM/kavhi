#!/usr/bin/env bash
# Prepara una instancia Ubuntu 22.04/24.04 de 2 GB de RAM: swap, Docker, git y Jenkins con memoria acotada.
# Ejecutar como root: sudo ./bootstrap-ec2.sh
# Idempotente: se puede correr de nuevo sin romper nada.
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Ejecuta con sudo"; exit 1; }

export DEBIAN_FRONTEND=noninteractive

# 1) Swap de 2 GB: los builds (npm, vite) tienen picos de memoria.
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
sysctl -w vm.swappiness=20 >/dev/null
echo 'vm.swappiness=20' > /etc/sysctl.d/99-swappiness.conf

# 2) Paquetes base, git y Java ligero para Jenkins.
apt-get update -y
apt-get install -y ca-certificates curl gnupg git openjdk-21-jre-headless

# 3) Docker (repo oficial).
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh
fi
# Limita los logs de los contenedores para no llenar el disco.
cat > /etc/docker/daemon.json <<'JSON'
{ "log-driver": "json-file", "log-opts": { "max-size": "10m", "max-file": "3" } }
JSON
systemctl restart docker

# 4) Jenkins (repo oficial).
if ! dpkg -s jenkins >/dev/null 2>&1; then
  curl -fsSL https://pkg.jenkins.io/debian-stable/jenkins.io-2023.key -o /usr/share/keyrings/jenkins-keyring.asc
  echo "deb [signed-by=/usr/share/keyrings/jenkins-keyring.asc] https://pkg.jenkins.io/debian-stable binary/" \
    > /etc/apt/sources.list.d/jenkins.list
  apt-get update -y
  apt-get install -y jenkins
fi
usermod -aG docker jenkins

# 5) Limita la memoria de Jenkins (por defecto usa >600 MB).
mkdir -p /etc/systemd/system/jenkins.service.d
cat > /etc/systemd/system/jenkins.service.d/memoria.conf <<'CONF'
[Service]
Environment="JAVA_OPTS=-Xms128m -Xmx384m -XX:+UseSerialGC -XX:MaxMetaspaceSize=192m -Djava.awt.headless=true"
MemoryMax=640M
CONF
systemctl daemon-reload
systemctl enable --now jenkins
systemctl restart jenkins

# 6) Redes compartidas usadas por docker-compose.
docker network create proxy >/dev/null 2>&1 || true
docker network create kahvi_db >/dev/null 2>&1 || true

echo
echo "Listo. Contraseña inicial de Jenkins:  cat /var/lib/jenkins/secrets/initialAdminPassword"
echo "Security group: abre solo 22, 80, 443 y 8080 (Jenkins)."
echo "En Jenkins: 1 ejecutor (Manage Jenkins > Nodes > Built-In Node)."
