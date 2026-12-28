"""Optional MQTT 3.1.1 link for the Hewan dial on an isolated classroom Wi-Fi."""
import os
import time
import select
import binascii
from umqtt.simple import MQTTClient, MQTTException

UP = b'hewan/hw/up'
DOWN = b'hewan/hw/down'


class _BoundedIO:
    """Keep a timeout even when umqtt switches to blocking reads within a packet."""
    def __init__(self, sock):
        self.sock = sock

    def setblocking(self, flag):
        self.sock.settimeout(2 if flag else 0)

    def read(self, size):
        return self.sock.read(size)

    def write(self, *args):
        return self.sock.write(*args)

    def close(self):
        self.sock.close()


class WiFiLink:
    def __init__(self, cfg, has_light, wlan=None):
        if wlan is None:
            import network
            wlan = network.WLAN(network.STA_IF)
            wlan.active(True)
        self.wlan = wlan
        self.cfg = cfg
        self.cap = 'L' if has_light else 'N'
        self.client = None
        self.boot = ''
        self.ticket = ''
        self.seq = 0
        self.pending = None
        self.last_try = None
        self.last_hello = None
        self.last_host = None
        self.check = None
        self.last_wifi = None

    def _connect(self):
        self.boot = binascii.hexlify(os.urandom(4)).decode()
        self.seq = 0
        self.last_hello = None
        self.client = MQTTClient(b'hewan-station', self.cfg.SERVER, self.cfg.PORT,
                                 b'station', self.cfg.PAIR_KEY.encode(), keepalive=12)
        self.client.set_callback(self._on_message)
        self.client.connect(timeout=2)
        self.check = select.poll()
        self.check.register(self.client.sock, select.POLLIN)
        self.client.sock = _BoundedIO(self.client.sock)
        self.client.subscribe(DOWN, qos=1)

    def _detach(self):
        if self.ticket:
            self.pending = 'BYE'
        self.ticket = ''
        self.last_host = None

    def _disconnect(self):
        self._detach()
        if self.client and self.client.sock:
            try:
                self.client.sock.close()
            except OSError:
                pass
        self.client = None
        self.check = None
        self.last_try = time.ticks_ms()

    def _on_message(self, topic, data):
        if topic != DOWN or len(data) > 72:
            return
        try:
            fields = data.decode().split()
        except UnicodeError:
            return
        if len(fields) < 3 or fields[1] != self.boot:
            return
        if fields[0] == 'X' and fields[2] == self.ticket:
            self._detach()
            return
        if len(fields) != 5 or fields[0] != 'D':
            return
        token, pattern, cursor = fields[2:]
        if len(token) != 12 or not all(x in '0123456789abcdef' for x in token):
            return
        if len(pattern) != 16 or not all(c in '01234' for c in pattern):
            return
        if not cursor.isdigit() or len(cursor) > 2 or not 1 <= int(cursor) <= 16:
            return
        self.ticket = token
        self.pending = 'D ' + pattern + ' ' + cursor
        self.last_host = time.ticks_ms()

    def poll(self):
        now = time.ticks_ms()
        try:
            if not self.wlan.isconnected():
                if self.client:
                    self._disconnect()
                if self.last_wifi is None or time.ticks_diff(now, self.last_wifi) > 10000:
                    self.last_wifi = now
                    self.wlan.connect(self.cfg.SSID, self.cfg.PASSWORD)
            else:
                if self.client is None and (self.last_try is None or time.ticks_diff(now, self.last_try) >= 2500):
                    self.last_try = now
                    self._connect()
                if self.client:
                    # At most two frames per pass to keep knob sampling responsive.
                    for _ in range(2):
                        if not self.check.poll(0):
                            break
                        self.client.wait_msg()
                    if self.last_hello is None or time.ticks_diff(now, self.last_hello) >= 2000:
                        self.last_hello = now
                        self.client.publish(UP, ('H ' + self.boot + ' ' + self.cap + ' T').encode())
                    if self.last_host is not None and time.ticks_diff(now, self.last_host) > 7000:
                        self._detach()
        except (OSError, MQTTException, IndexError, TypeError, AssertionError, ValueError):
            self._disconnect()
        line, self.pending = self.pending, None
        return line

    def send(self, key):
        if not self.ticket or not self.client:
            return
        self.seq += 1
        msg = 'E %s %s %d %s' % (self.boot, self.ticket, self.seq, key)
        try:
            if self.client.pid >= 65535:
                self.client.pid = 0
            self.client.publish(UP, msg.encode(), qos=1 if key == 'P' or key.startswith('T ') else 0)
        except (OSError, MQTTException, IndexError, TypeError, AssertionError, ValueError):
            self._disconnect()
