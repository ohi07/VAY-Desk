import os
import tempfile
import unittest

from fastapi.testclient import TestClient

os.environ.pop("DATABASE_URL", None)
from app import app


class Workflow(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        os.environ["DB_FILE"] = temp.name + "/test.db"
        self.api = self.enterContext(TestClient(app))

    def test_history(self):
        a = self.api.post("/api/assets", json=dict(tag="pc1", name="Desktop")).json()
        self.assertEqual(a["tag"], "PC1")
        self.api.put("/api/assets/1/assignment", json=dict(owner="A", state="In use"))
        t = self.api.post("/api/tickets", json=dict(title="Offline", requester="A", asset_id=a["id"]))
        self.assertEqual(t.json()["status"], "Open")
        for state in ("In progress", "Resolved"):
            response = self.api.put("/api/tickets/1/triage", json=dict(agent="B", status=state))
            self.assertEqual(response.json()["status"], state)
        data = self.api.get("/api/desk").json()
        self.assertEqual(data["assets"][0]["owner"], "A")
        self.assertEqual(data["tickets"][0]["asset_id"], a["id"])

    def test_duplicate(self):
        for tag, code in [("pc1", 201), (" PC1 ", 409)]:
            self.assertEqual(self.api.post("/api/assets", json=dict(tag=tag, name="PC")).status_code, code)

    def test_invalid(self):
        for values in [dict(asset_id=99), dict(priority="X"), dict(title=" ")]:
            payload = dict(title="Offline", requester="A") | values
            self.assertEqual(self.api.post("/api/tickets", json=payload).status_code, 422)
        self.assertEqual(self.api.put("/api/tickets/8/triage", json=dict(status="Open")).status_code, 404)
