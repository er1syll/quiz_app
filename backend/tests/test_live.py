import json

import live
from conftest import answers_for, login, make_quiz


def _connect(client, code, headers):
    ws = client.websocket_connect(f"/ws/live-games/{code}")
    sock = ws.__enter__()
    sock.send_json({"type": "auth", "token": headers["Authorization"].split()[1]})
    return ws, sock


def _until(sock, predicate, limit=50):
    """Read snapshots until one matches (every change broadcasts one)."""
    for _ in range(limit):
        msg = sock.receive_json()
        if msg.get("type") == "error" or predicate(msg):
            return msg
    raise AssertionError("expected state never arrived")


def _host_game(client, n_questions=2):
    teacher = login(client, 1, "Teacher")
    quiz = make_quiz(client, teacher, n_questions=n_questions)
    assert client.post("/api/live-games", json={"quiz_id": quiz["id"]}, headers=teacher).status_code == 403
    client.put("/api/users/me", json={"role": "teacher"}, headers=teacher)
    r = client.post("/api/live-games", json={"quiz_id": quiz["id"]}, headers=teacher)
    assert r.status_code == 201
    return teacher, quiz, r.json()["code"]


def test_full_live_game(client):
    teacher, quiz, code = _host_game(client)
    assert client.get(f"/api/live-games/{code.lower()}").json()["status"] == "lobby"
    aru_h, bek_h = login(client, 2, "Aru"), login(client, 3, "Bek")

    h_ctx, host = _connect(client, code, teacher)
    a_ctx, aru = _connect(client, code, aru_h)
    b_ctx, bek = _connect(client, code, bek_h)
    try:
        lobby = _until(host, lambda s: len(s["players"]) == 2)
        assert lobby["is_host"] and lobby["status"] == "lobby"

        aru.send_json({"type": "start"})  # players can't start
        host.send_json({"type": "start"})
        q1 = _until(aru, lambda s: s["status"] == "question")
        assert "reveal" not in q1 and "correct" not in json.dumps(q1["question"])
        assert 0 < q1["time_left_ms"] <= live.QUESTION_SECONDS * 1000

        aru.send_json({"type": "answer", "option": 1})  # right
        aru.send_json({"type": "answer", "option": 0})  # second answer ignored
        bek.send_json({"type": "answer", "option": 0})  # wrong -> everyone answered
        reveal = _until(host, lambda s: s["status"] == "reveal")
        assert reveal["reveal"]["correct"] == 1
        assert reveal["reveal"]["counts"] == [1, 1, 0]
        assert [p["name"] for p in reveal["players"]] == ["Aru", "Bek"]
        assert reveal["players"][0]["points"] > 500 and reveal["players"][1]["points"] == 0

        host.send_json({"type": "next"})
        _until(aru, lambda s: s["status"] == "question" and s["question_index"] == 1)
        aru.send_json({"type": "answer", "option": 1})
        bek.send_json({"type": "answer", "option": 1})
        _until(host, lambda s: s["status"] == "reveal")
        host.send_json({"type": "next"})  # last question -> finished

        done = _until(aru, lambda s: s["status"] == "finished" and s["you"]["xp"] is not None)
        assert done["you"]["correct"] == 2 and done["you"]["xp"] == 20 and done["you"]["rank"] == 1
        bek_done = _until(bek, lambda s: s["status"] == "finished" and s["you"]["xp"] is not None)
        assert bek_done["you"]["xp"] == 10
    finally:
        for ctx in (b_ctx, a_ctx, h_ctx):
            ctx.__exit__(None, None, None)

    # Saved: standings for the host, attempts/stats, XP.
    hosted = client.get("/api/users/me/live-games", headers=teacher).json()
    assert hosted[0]["status"] == "finished"
    assert [(p["name"], p["correct"]) for p in hosted[0]["players"]] == [("Aru", 2), ("Bek", 1)]
    assert client.get("/api/users/me", headers=aru_h).json()["xp"] == 20
    stats = client.get(f"/api/quizzes/{quiz['id']}/stats", headers=teacher).json()
    assert stats["attempts"] == 2
    assert client.get("/api/users/me/stats", headers=aru_h).json()["live_played"] == 1


def test_live_xp_follows_the_best_score_rule(client):
    teacher, quiz, code = _host_game(client, n_questions=2)
    aru_h = login(client, 2, "Aru")
    # Aru already got 2/2 solo, so a perfect live game earns no new XP.
    client.post(f"/quizzes/{quiz['id']}/attempts", json={"answers": answers_for(client, quiz["id"], 2)}, headers=aru_h)

    h_ctx, host = _connect(client, code, teacher)
    a_ctx, aru = _connect(client, code, aru_h)
    try:
        _until(host, lambda s: len(s["players"]) == 1)
        host.send_json({"type": "start"})
        _until(aru, lambda s: s["status"] == "question")
        aru.send_json({"type": "answer", "option": 1})
        _until(host, lambda s: s["status"] == "reveal")
        host.send_json({"type": "end"})  # host ends early
        done = _until(aru, lambda s: s["status"] == "finished" and s["you"]["xp"] is not None)
        assert done["you"]["xp"] == 0
    finally:
        a_ctx.__exit__(None, None, None)
        h_ctx.__exit__(None, None, None)
    hosted = client.get("/api/users/me/live-games", headers=teacher).json()
    assert hosted[0]["question_count"] == 1  # only one question was played


def test_question_times_out(client, monkeypatch):
    monkeypatch.setattr(live, "QUESTION_SECONDS", 1)
    teacher, _, code = _host_game(client, n_questions=1)
    h_ctx, host = _connect(client, code, teacher)
    a_ctx, aru = _connect(client, code, login(client, 2, "Aru"))
    try:
        _until(host, lambda s: len(s["players"]) == 1)
        host.send_json({"type": "start"})
        revealed = _until(aru, lambda s: s["status"] == "reveal")  # nobody answered
        assert revealed["you"]["answer"] is None
    finally:
        a_ctx.__exit__(None, None, None)
        h_ctx.__exit__(None, None, None)


def test_join_errors(client):
    teacher, _, code = _host_game(client)
    ctx, sock = _connect(client, "ZZZZZ", teacher)
    try:
        err = sock.receive_json()
        assert err["type"] == "error" and err["fatal"] and "code" in err["message"]
    finally:
        ctx.__exit__(None, None, None)

    ctx = client.websocket_connect(f"/ws/live-games/{code}")
    sock = ctx.__enter__()
    try:
        sock.send_json({"type": "auth", "token": "not-a-token"})
        assert sock.receive_json()["message"] == "Please sign in again."
    finally:
        ctx.__exit__(None, None, None)
