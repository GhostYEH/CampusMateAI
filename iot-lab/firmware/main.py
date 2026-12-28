"""Hewan Lab | ESP32-S3 MicroPython. USB console at 115200 baud.
Standalone: turn and press to locate 13 in 1..15. Connected: send inputs
to the host and display its 16-pixel feedback for any supported lesson.
"""
CLK, DT, SW, DIN, LIGHT = 4, 5, 6, 7, 1
# False for a build without an analog light sensor.
USE_LIGHT = True
COLORS = ((0, 0, 0), (0, 10, 6), (20, 8, 0), (0, 15, 1), (18, 1, 0))


def frame(line):
    fields = line.split()
    if len(fields) != 3 or fields[0] != 'D' or len(fields[1]) != 16:
        return None
    if not all(c in '01234' for c in fields[1]):
        return None
    if not fields[2].isdigit() or len(fields[2]) > 2 or not 1 <= int(fields[2]) <= 16:
        return None
    return fields[1], int(fields[2])


class Search:
    def __init__(self):
        self.low, self.high, self.choice = 1, 15, 1
        self.finished = False

    def advance(self, key):
        if self.finished:
            if key == 'P':
                self.__init__()
        elif key in ('R', 'L'):
            self.choice = (self.choice + (1 if key == 'R' else -1)) % 3
        elif key == 'P':
            mid = (self.low + self.high) // 2
            if self.choice == 2 and mid < 13:
                self.low = mid + 1
            elif self.choice == 0 and mid > 13:
                self.high = mid - 1
            elif self.choice == 1 and mid == 13:
                self.finished = True
            else:
                return 'Try again'
        return 'Found 13! Press to reset' if self.finished else 'Find 13'

    def lights(self):
        if self.finished:
            return '3' * 16
        mid = (self.low + self.high) // 2
        return ''.join('2' if j == mid else '1' if self.low <= j <= self.high
                       else '0' for j in range(1, 17))


def main(radio=None):
    import time
    import sys
    import select
    from machine import Pin, ADC
    from neopixel import NeoPixel

    clk, dt, sw = [Pin(p, Pin.IN, Pin.PULL_UP) for p in (CLK, DT, SW)]
    ring = NeoPixel(Pin(DIN, Pin.OUT), 16)
    if USE_LIGHT:
        adc = ADC(Pin(LIGHT))
        adc.atten(ADC.ATTN_11DB)
    if radio is None:
        try:
            import wifi_settings as cfg
        except ImportError:
            cfg = None
        if cfg and cfg.ENABLED:
            from radio import WiFiLink
            radio = WiFiLink(cfg, USE_LIGHT)
    if radio is None:
        poll = select.poll()
        poll.register(sys.stdin, select.POLLIN)
    game = Search()

    def draw(pattern):
        for i, color in enumerate(pattern):
            ring[i] = COLORS[int(color)]
        ring.write()

    def demo(key):
        msg = game.advance(key)
        draw(game.lights())
        print(msg, '[', game.low, game.high, '] mid', (game.low + game.high) // 2,
              'choice:', ('LEFT', 'FOUND', 'RIGHT')[game.choice])

    def idle():
        if radio is None:
            demo('')
        else:
            draw('2' + '0' * 15)

    idle()
    online = False
    buf = ''
    prev = clk.value()
    raw = debounced = sw.value()
    turn = changed = sampled = time.ticks_ms()
    last_light = -100
    last_host = sampled
    held_at = None
    while True:
        now = time.ticks_ms()
        if radio is not None:
            down = radio.poll()
            if down == 'BYE':
                online = False
                idle()
            elif down:
                state = frame(down)
                if state:
                    if not online:
                        last_light = -100
                    online = True
                    last_host = now
                    draw(state[0])
        # Bounded draining keeps the input loop responsive on partial frames.
        for _ in range(40 if radio is None else 0):
            if not poll.poll(0):
                break
            ch = sys.stdin.read(1)
            if not ch:
                break
            if ch not in '\n\r':
                buf = (buf + ch)[-48:]
                continue
            line, buf = buf.strip(), ''
            if line == 'HW1?':
                online = True
                last_light = -100
                last_host = now
                print('HW1 READY L T' if USE_LIGHT else 'HW1 READY N T')
            elif line == 'PING':
                if online:
                    last_host = now
                    print('PONG')
                else:
                    # The board rebooted while the same USB bridge stayed open.
                    online = True
                    last_host = now
                    last_light = -100
                    print('HW1 READY L T' if USE_LIGHT else 'HW1 READY N T')
            elif line == 'BYE':
                online = False
                demo('')
            elif online:
                state = frame(line)
                if state:
                    last_host = now
                    draw(state[0])

        if online and time.ticks_diff(now, last_host) > 15000:
            online = False
            idle()
        key = ''
        if not online:
            held_at = None
        level = clk.value()
        if prev and not level and time.ticks_diff(now, turn) > 4:
            key = 'R' if dt.value() else 'L'
            turn = now
        prev = level
        if raw != sw.value():
            raw, changed = sw.value(), now
        if raw != debounced and time.ticks_diff(now, changed) >= 28:
            debounced = raw
            if not raw:
                held_at = now if online else None
                key = 'P'
            elif online and held_at is not None:
                # Use both debounced edges on the same board clock. No host timestamps.
                duration = time.ticks_diff(now, held_at)
                held_at = None
                key = 'T ' + str(min(60000, max(0, duration)))
        if key:
            if radio is not None:
                if online:
                    radio.send(key)
            elif online:
                print(key)
            else:
                demo(key)
        if USE_LIGHT and time.ticks_diff(now, sampled) >= 400:
            sampled = now
            value = 100 - adc.read_u16() * 100 // 65535
            if abs(value - last_light) >= 3:
                last_light = value
                if radio is None:
                    print('S', value)
                elif online:
                    radio.send('S ' + str(value))
        time.sleep_ms(1)


if __name__ == '__main__':
    main()
