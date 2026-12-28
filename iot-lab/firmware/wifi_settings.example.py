# Save as wifi_settings.py on the ESP32-S3 only. Never commit credentials.
# Use a trusted, isolated WPA2/WPA3 hotspot. This MQTT link has no TLS.
ENABLED = False
SSID = ''
PASSWORD = ''
SERVER = ''       # IPv4 address selected when starting the lab with --device
PORT = 18884
PAIR_KEY = ''     # one-time 32-character code printed by the lab

