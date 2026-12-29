#!/usr/bin/env bash
# Install as the ordinary account that owns the graphical desktop.
set -euo pipefail
umask 077
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.."

[[ $# == 0 || ( $# == 1 && $1 == --autostart ) ]] || { echo '用法为 install.sh [--autostart]' >&2; exit 1; }
if [[ -f SHA256SUMS ]]; then
  sha256sum --quiet --check --strict SHA256SUMS
  [[ $(uname -m) == aarch64 ]] || { echo '该发行包需要 ARM64 Linux。' >&2; exit 1; }
fi
if (( EUID == 0 )); then
  echo '请在普通用户的桌面会话中运行，保留 Chromium 沙箱。' >&2
  exit 1
fi

conf="${XDG_CONFIG_HOME:-$HOME/.config}/river-terminal"
mkdir -p -- "$conf"
if [[ ! -e "$conf/device.env" ]]; then
  install -m 600 iot-lab/device/device.env.example "$conf/device.env"
fi
iot-lab/device/launch-terminal.sh --check

if [[ ${1:-} == --autostart ]]; then
  [[ $PWD -ef "$HOME/campusmate-device" ]] || { echo '自启需要解压到用户主目录的 campusmate-device。' >&2; exit 1; }
  iot-lab/device/launch-terminal.sh --check-browser
  base="${XDG_CONFIG_HOME:-$HOME/.config}"
  desktop="$base/autostart/river-terminal.desktop"
  unit="$base/systemd/user/river-terminal.service"
  if command -v systemctl >/dev/null && systemctl --user is-active --quiet graphical-session.target; then
    mkdir -p -- "$base/systemd/user"
    install -m 644 iot-lab/device/river-terminal.service.example "$unit"
    if [[ -f $desktop ]] && grep -q '^X-River-Terminal=true$' "$desktop"; then
      rm -- "$desktop"
    fi
    systemctl --user daemon-reload
    systemctl --user enable river-terminal.service
    systemctl --user restart river-terminal.service
    echo '已启用桌面会话中的学习终端服务。'
  else
    # Lightweight desktops often implement XDG autostart without activating
    # systemd's graphical-session.target. Do not schedule two kiosk processes.
    if [[ -L $base/systemd/user/graphical-session.target.wants/river-terminal.service ]]; then
      echo '已存在图形会话的自启服务。请在桌面登录后重新安装。' >&2
      exit 1
    fi
    mkdir -p -- "$base/autostart"
    cat > "$desktop" <<'DESKTOP'
[Desktop Entry]
Type=Application
Name=河湾学习终端
Exec=/usr/bin/env bash -c "exec ~/campusmate-device/iot-lab/device/launch-terminal.sh"
Terminal=false
X-River-Terminal=true
DESKTOP
    echo '已配置桌面自启动，下次登录桌面时进入群岛。'
  fi
else
  echo '应用文件与离线课堂校验通过。请在桌面运行 ./iot-lab/device/launch-terminal.sh 进入群岛。'
fi
