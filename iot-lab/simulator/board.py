"""Drive the real firmware's main loop with simulated GPIO, ADC, time, pixels and console.
No hardware access. USB tests use a simulated console. MQTT uses a loopback TCP socket.
"""
from collections import deque
from contextlib import redirect_stdout
from io import StringIO
import json
from pathlib import Path
import runpy
import sys
from types import SimpleNamespace

firmware = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'firmware' / 'main.py'))
console_in, console_out = sys.stdin, sys.stdout
uart = deque()
tx = StringIO()
pin_values = {4: 1, 5: 1, 6: 1}
analog = 16000
pixels = ['0'] * 16
frames = []
ticks = 0
steps = deque()
pending = False
link = None


class FakePin:
    IN, OUT, PULL_UP = 0, 1, 2

    def __init__(self, number, *_):
        self.number = number

    def value(self):
        return pin_values[self.number]


class FakeADC:
    ATTN_11DB = 11

    def __init__(self, pin):
        assert pin.number == 1

    def atten(self, attenuation):
        assert attenuation == 11

    def read_u16(self):
        return analog


class Ring:
    def __init__(self, pin, count):
        assert count == 16 and pin.number == 7

    def __setitem__(self, index, rgb):
        pixels[index] = str(firmware['COLORS'].index(rgb))

    def write(self):
        frames.append(''.join(pixels))


class Poll:
    def register(self, stream, event):
        pass

    def poll(self, _):
        return bool(uart)


def sleep_ms(duration):
    global ticks, pending, analog
    ticks += duration
    if not steps:
        if pending:
            reply = {'lines': tx.getvalue().splitlines(), 'frames': frames, 'ticks': ticks}
            if link:
                reply.update(online=bool(link.client), linked=bool(link.ticket),
                             ticket=link.ticket, power=link.wlan.active)
            print(json.dumps(reply), file=console_out, flush=True)
        frames.clear()
        tx.seek(0)
        tx.truncate()
        data = console_in.readline()
        if not data:
            raise SystemExit
        command = json.loads(data)
        pending = True
        if link and 'power' in command:
            link.wlan.active = bool(command['power'])
        uart.extend(command.get('send', ''))
        if 'adc' in command:
            analog = command['adc']
        # A step holds the requested voltage levels for a number of virtual milliseconds.
        for count, changes in command.get('steps', [[4, {}]]):
            steps.append(changes)
            steps.extend([{}] * (count-1))
    pin_values.update({int(k): v for k, v in steps.popleft().items()})


if '--mqtt' in sys.argv:
    # The Windows embeddable runtime isolates imports from the script directory.
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from compat import start
sys.modules['time'] = SimpleNamespace(ticks_ms=lambda: ticks, ticks_diff=lambda end, start: end-start, sleep_ms=sleep_ms)
if '--mqtt' in sys.argv:
    link = start(sys.modules['time'], firmware['USE_LIGHT'])
else:
    sys.modules['select'] = SimpleNamespace(poll=Poll, POLLIN=1)
sys.modules['machine'] = SimpleNamespace(Pin=FakePin, ADC=FakeADC)
sys.modules['neopixel'] = SimpleNamespace(NeoPixel=Ring)
sys.stdin = SimpleNamespace(read=lambda n: uart.popleft())
with redirect_stdout(tx):
    firmware['main'](radio=link)
