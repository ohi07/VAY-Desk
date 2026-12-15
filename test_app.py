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
        os.environ["ADMIN_PASSWORD"] = "temporary-test-password"
        self.api = self.enterContext(TestClient(app))

        self.sign_in("admin")

    def sign_in(self, name):
        response = self.api.post("/api/login", json=dict(username=name, password=os.environ["ADMIN_PASSWORD"]))
        self.api.headers["Authorization"] = "Bearer " + response.json()["token"]

    def test_permissions(self):
        for name, role in [("alex", "employee"), ("sam", "employee"), ("tech", "technician")]:
            payload = dict(username=name, password=os.environ["ADMIN_PASSWORD"], role=role)
            self.assertEqual(self.api.post("/api/users", json=payload).status_code, 201)
        self.sign_in("alex")
        self.assertEqual(self.api.post("/api/assets", json=dict(tag="A", name="PC")).status_code, 403)
        ticket = self.api.post("/api/tickets", json=dict(title="Help", requester="sam")).json()
        self.assertEqual(ticket["requester"], "alex")
        self.assertEqual(len(self.api.get("/api/desk").json()["tickets"]), 1)
        self.assertEqual(self.api.put("/api/tickets/1/triage", json=dict(status="Resolved")).status_code, 403)
        self.sign_in("sam")
        self.assertEqual(self.api.get("/api/desk").json()["tickets"], [])
        self.sign_in("tech")
        self.assertEqual(self.api.post("/api/users", json=payload).status_code, 403)
        self.assertEqual(self.api.put("/api/tickets/1/triage", json=dict(status="Resolved")).status_code, 200)

    def test_logout(self):
        self.assertEqual(self.api.post("/api/logout").status_code, 200)
        self.assertEqual(self.api.get("/api/desk").status_code, 401)
        self.assertEqual(self.api.post("/api/login", json=dict(username="admin", password="bad-password")).status_code, 401)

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
