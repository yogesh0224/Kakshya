import time


def wait_for_condition(page, expression, timeout=30000):
    deadline = time.monotonic() + timeout / 1000
    while not page.evaluate(expression):
        if time.monotonic() >= deadline:
            raise AssertionError(f"Timed out waiting for {expression}")
        page.wait_for_timeout(50)
