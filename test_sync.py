import json
import unittest
from sync import validate_request, checked_csv, EMPTY


class BridgeTests(unittest.TestCase):
    def test_account(self):
        body = json.dumps({"user": "sample", "since": 1500000000})
        self.assertEqual(validate_request(body, "Sample"), ("sample", 1500000000))
        with self.assertRaises(ValueError):
            validate_request(body, "unrelated")

    def test_timestamp(self):
        for value in (False, 0, 9999999999999, "default"):
            with self.assertRaises(ValueError):
                validate_request(json.dumps({"user": "x", "since": value}), "x")

    def test_interval(self):
        data = EMPTY + b'130,"a,b",c,d\r\n'
        self.assertEqual(checked_csv(data, 125), data)
        self.assertEqual(checked_csv(EMPTY, 125), EMPTY)
        with self.assertRaises(ValueError):
            checked_csv(data, 150)
        with self.assertRaises(ValueError):
            checked_csv(b'Unexpected response', 125)


if __name__ == "__main__":
    unittest.main()
