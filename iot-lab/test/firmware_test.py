from pathlib import Path
import json
import runpy
import unittest

folder = Path(__file__).resolve().parents[1] / "firmware"
device = runpy.run_path(str(folder / "main.py"))


class FirmwareTests(unittest.TestCase):
    def test_standalone(self):
        game = device["Search"]()
        self.assertEqual(game.advance("P"), "Try again")
        for pos, moves in [(8, "RP"), (12, "P"), (14, "RP"), (13, "RP")]:
            self.assertEqual(game.lights().index("2") + 1, pos)
            for key in moves:
                game.advance(key)
        self.assertTrue(game.finished)
        self.assertEqual(game.lights(), "3" * 16)
        game.advance("P")
        self.assertFalse(game.finished)

    def test_frames(self):
        decode = device["frame"]
        self.assertEqual(decode("D 1000000200000010 4"), ("1000000200000010", 4))
        for line in ["D 1 2", "D 0000000000000000 0", "D 000000000000000x 1", ""]:
            self.assertIsNone(decode(line))

    def test_connections_match_firmware(self):
        drawing = json.loads((folder / "diagram.json").read_text(encoding="utf8"))
        pins = {end: start for start, end, _, _ in drawing["connections"]}
        for label in ["CLK", "DT", "SW"]:
            self.assertEqual(pins["dial:" + label], "esp:" + str(device[label]))
        self.assertEqual(pins["ring:DIN"], "esp:" + str(device["DIN"]))
        self.assertEqual(pins["light:AO"], "esp:" + str(device["LIGHT"]))


if __name__ == "__main__":
    unittest.main()
