from conftest import answers_for, login, make_quiz


def _attempt(client, quiz_id, answers, headers=None):
    return client.post(f"/quizzes/{quiz_id}/attempts", json={"answers": answers}, headers=headers or {})


def test_server_scores_the_answers(client):
    owner = login(client, 1, "Owner")
    quiz = make_quiz(client, owner, n_questions=3)
    player = login(client, 2, "Aru")

    r = _attempt(client, quiz["id"], answers_for(client, quiz["id"], correct=2), player)
    assert r.status_code == 200
    assert (r.json()["score"], r.json()["total"]) == (2, 3)


def test_client_cannot_claim_a_score(client):
    quiz = make_quiz(client, login(client, 1))
    r = client.post(f"/quizzes/{quiz['id']}/attempts", json={"score": 99, "total": 3})
    assert r.status_code == 422


def test_foreign_and_duplicate_answers_are_ignored(client):
    owner = login(client, 1)
    quiz = make_quiz(client, owner, n_questions=2)
    other = make_quiz(client, owner, n_questions=1, title="Other")
    qs = client.get(f"/quizzes/{quiz['id']}/questions").json()
    foreign = client.get(f"/quizzes/{other['id']}/questions").json()[0]
    answers = [
        {"question_id": qs[0]["id"], "chosen": 1},
        {"question_id": qs[0]["id"], "chosen": 1},  # duplicate: counted once
        {"question_id": foreign["id"], "chosen": 1},  # from another quiz: ignored
    ]
    r = _attempt(client, quiz["id"], answers, login(client, 2))
    assert (r.json()["score"], r.json()["total"]) == (1, 2)


def test_xp_only_for_beating_your_best(client):
    quiz = make_quiz(client, login(client, 1), n_questions=3)
    player = login(client, 2, "Aru")

    first = _attempt(client, quiz["id"], answers_for(client, quiz["id"], 2), player).json()
    assert (first["xp_awarded"], first["best_before"]) == (20, 0)

    replay = _attempt(client, quiz["id"], answers_for(client, quiz["id"], 2), player).json()
    assert (replay["xp_awarded"], replay["best_before"]) == (0, 2)

    worse = _attempt(client, quiz["id"], answers_for(client, quiz["id"], 1), player).json()
    assert worse["xp_awarded"] == 0

    better = _attempt(client, quiz["id"], answers_for(client, quiz["id"], 3), player).json()
    assert better["xp_awarded"] == 10
    assert better["xp_total"] == 30
    assert client.get("/api/users/me", headers=player).json()["xp"] == 30


def test_guest_attempt_earns_no_xp(client):
    quiz = make_quiz(client, login(client, 1))
    r = _attempt(client, quiz["id"], answers_for(client, quiz["id"], 3)).json()
    assert r["xp_awarded"] == 0 and r["xp_total"] is None


def test_attempt_on_missing_quiz_is_404(client):
    assert _attempt(client, 12345, []).status_code == 404


def test_stats_and_leaderboard_reflect_attempts(client):
    owner = login(client, 1, "Owner")
    quiz = make_quiz(client, owner, n_questions=2)
    aru, bek = login(client, 2, "Aru"), login(client, 3, "Bek")
    _attempt(client, quiz["id"], answers_for(client, quiz["id"], 2), aru)
    _attempt(client, quiz["id"], answers_for(client, quiz["id"], 1), bek)

    stats = client.get(f"/api/quizzes/{quiz['id']}/stats", headers=owner).json()
    assert (stats["attempts"], stats["players"], stats["avg_pct"]) == (2, 2, 0.75)
    q1, q2 = stats["questions"]
    assert q1["correct_rate"] == 1.0 and q2["correct_rate"] == 0.5
    assert [o["count"] for o in q2["options"]] == [1, 1, 0]

    board = client.get("/api/leaderboard", headers=bek).json()
    assert [e["first_name"] for e in board["top"]] == ["Aru", "Bek"]
    assert board["me"]["rank"] == 2

    mine = client.get("/api/users/me/stats", headers=aru).json()
    assert (mine["played"], mine["correct"], mine["accuracy"]) == (1, 2, 1.0)


def test_quiz_stats_are_for_owner_and_teachers(client):
    quiz = make_quiz(client, login(client, 1))
    student = login(client, 2)
    assert client.get(f"/api/quizzes/{quiz['id']}/stats", headers=student).status_code == 403
    client.put("/api/users/me", json={"role": "teacher"}, headers=student)
    assert client.get(f"/api/quizzes/{quiz['id']}/stats", headers=student).status_code == 200
