"""Adapt a CPython TCP socket to MicroPython streams. Only loopback is used."""
import os
import select
import socket
import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'firmware'))
import radio
from umqtt import simple


class Socket:
    def __init__(self):
        self.transport = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self.transport.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)

    def connect(self, address):
        if address[0] != '127.0.0.1':
            raise ValueError('Loopback only')
        self.transport.connect(address)

    def read(self, count):
        data = bytearray()
        while len(data) < count:
            chunk = self.transport.recv(count - len(data))
            if not chunk:
                break
            data.extend(chunk)
        return bytes(data)

    def write(self, data, length=None):
        self.transport.sendall(data[:length])

    def settimeout(self, seconds):
        self.transport.settimeout(seconds)

    def close(self):
        self.transport.close()


class Poll:
    def register(self, sock, _event):
        self.transport = sock.transport

    def poll(self, timeout):
        readable, _, _ = select.select([self.transport], [], [], timeout / 1000)
        return readable


class WLAN:
    active = True

    def isconnected(self):
        return self.active

    def connect(self, *_args):
        pass


def start(clock, use_light):
    simple.socket = SimpleNamespace(socket=Socket, getaddrinfo=lambda host, port:
                                  socket.getaddrinfo(host, port, socket.AF_INET, socket.SOCK_STREAM))
    radio.time = clock
    radio.select = SimpleNamespace(poll=Poll, POLLIN=1)
    cfg = SimpleNamespace(SERVER='127.0.0.1', PORT=int(os.environ['HEWAN_SIM_PORT']),
                          PAIR_KEY=os.environ['HEWAN_SIM_CODE'], SSID='', PASSWORD='')
    return radio.WiFiLink(cfg, use_light, WLAN())
