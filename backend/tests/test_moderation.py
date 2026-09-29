import config
import ratelimit
from conftest import answers_for, login, make_quiz

ADMIN_TG = 900  # in ADMIN_TELEGRAM_IDS (conftest)


def test_invalid_question_is_rejected(client):
    bad = {"title": "Bad", "questions": [{"text": "?", "options": ["a", "b"], "correct_index": 5}]}
    assert client.post("/api/quizzes", json=bad, headers=login(client, 1)).status_code == 422


def test_only_owner_or_admin_can_delete(client):
    owner = login(client, 1, "Owner")
    quiz = make_quiz(client, owner)
    assert client.delete(f"/api/quizzes/{quiz['id']}", headers=login(client, 2)).status_code == 403
    assert client.delete(f"/api/quizzes/{quiz['id']}", headers=login(client, ADMIN_TG)).status_code == 204
    assert client.get("/quizzes").json() == []


def test_deleting_a_played_and_reported_quiz_works(client):
    owner = login(client, 1)
    quiz = make_quiz(client, owner)
    player = login(client, 2)
    client.post(f"/quizzes/{quiz['id']}/attempts", json={"answers": answers_for(client, quiz["id"], 2)}, headers=player)
    client.post(f"/api/quizzes/{quiz['id']}/report", json={"reason": "Spam"}, headers=player)
    client.put("/api/users/me", json={"role": "teacher"}, headers=owner)
    assert client.post("/api/live-games", json={"quiz_id": quiz["id"]}, headers=owner).status_code == 201

    assert client.delete(f"/api/quizzes/{quiz['id']}", headers=owner).status_code == 204
    assert client.get("/api/admin/reports", headers=login(client, ADMIN_TG)).json() == []
    # XP already earned stays.
    assert client.get("/api/users/me", headers=player).json()["xp"] == 20


def test_report_flow(client):
    quiz = make_quiz(client, login(client, 1), title="Suspicious")
    aru, bek = login(client, 2), login(client, 3)
    assert client.post(f"/api/quizzes/{quiz['id']}/report", json={"reason": "Spam"}, headers=aru).status_code == 204
    # Reporting twice counts once.
    client.post(f"/api/quizzes/{quiz['id']}/report", json={"reason": "Spam"}, headers=aru)
    client.post(f"/api/quizzes/{quiz['id']}/report", json={"reason": "Offensive"}, headers=bek)

    assert client.get("/api/admin/reports", headers=aru).status_code == 403
    admin = login(client, ADMIN_TG, "Admin")
    reports = client.get("/api/admin/reports", headers=admin).json()
    assert len(reports) == 1
    assert reports[0]["quiz"]["title"] == "Suspicious"
    assert reports[0]["reports"] == 2
    assert reports[0]["reasons"] == ["Offensive", "Spam"]

    assert client.delete(f"/api/admin/reports/{quiz['id']}", headers=admin).status_code == 204
    assert client.get("/api/admin/reports", headers=admin).json() == []
    assert len(client.get("/quizzes").json()) == 1  # dismissing keeps the quiz


def test_teacher_mode_can_require_an_admin(client, monkeypatch):
    monkeypatch.setattr(config, "TEACHER_MODE_OPEN", False)
    student = login(client, 2, "Aru")
    me = client.get("/api/users/me", headers=student).json()
    assert me["can_enable_teacher"] is False
    assert client.put("/api/users/me", json={"role": "teacher"}, headers=student).status_code == 403

    admin = login(client, ADMIN_TG, "Admin")
    found = client.get("/api/admin/users", params={"q": "ar"}, headers=admin).json()
    assert [u["first_name"] for u in found] == ["Aru"]
    r = client.put(f"/api/admin/users/{found[0]['id']}", json={"role": "teacher"}, headers=admin)
    assert r.json()["role"] == "teacher"
    teachers = client.get("/api/admin/users", headers=admin).json()
    assert [u["first_name"] for u in teachers] == ["Aru"]
    # Turning it off yourself is always allowed.
    assert client.put("/api/users/me", json={"role": "student"}, headers=student).status_code == 200


def test_rate_limit_returns_429(client, monkeypatch):
    monkeypatch.setattr(config, "RATE_LIMITS", True)
    ratelimit.reset()
    statuses = [client.get("/api/live-games/ZZZZZ").status_code for _ in range(121)]
    assert statuses[:120] == [404] * 120
    assert statuses[120] == 429
