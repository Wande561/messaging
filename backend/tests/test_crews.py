from datetime import date

from tests.test_auth import register_verified_user
from tests.test_profiles import login


def test_crews_spaces_and_pass_the_aux(client_factory, fake_mailer):
    creator = client_factory()
    friend = client_factory()

    register_verified_user(creator, fake_mailer, email="alpha@example.com", username="alpha")
    login(creator, "alpha@example.com")
    register_verified_user(friend, fake_mailer, email="beta@example.com", username="beta")
    login(friend, "beta@example.com")

    creator_id = creator.get("/api/auth/me").json()["id"]
    friend_id = friend.get("/api/auth/me").json()["id"]

    created = creator.post(
        "/api/crews",
        json={
            "name": "Sunday People",
            "description": "The ones who always show up.",
            "emoji": "🌿",
            "member_ids": [friend_id],
        },
    )
    assert created.status_code == 201, created.text
    crew = created.json()
    crew_id = crew["id"]
    assert crew["member_count"] == 2
    assert crew["conversation_id"]
    assert {member["id"] for member in crew["members"]} == {creator_id, friend_id}

    assert friend.get("/api/crews").json()[0]["id"] == crew_id

    plan = creator.post(
        f"/api/crews/{crew_id}/plans",
        json={"title": "Braai at the park", "location": "Delta Park", "status": "confirmed"},
    )
    assert plan.status_code == 201, plan.text
    plan_id = plan.json()["id"]
    rsvp = friend.post(f"/api/crews/{crew_id}/plans/{plan_id}/rsvp", json={"status": "maybe"})
    assert rsvp.status_code == 200
    assert rsvp.json()["maybe_count"] == 1
    assert rsvp.json()["my_status"] == "maybe"

    pot = creator.post(
        f"/api/crews/{crew_id}/pot",
        json={"kind": "contribution", "amount_cents": 25000, "note": "Braai money"},
    )
    assert pot.status_code == 201
    assert pot.json()["balance_cents"] == 25000

    reel = friend.post(f"/api/crews/{crew_id}/reel", json={"text": "That sunset though."})
    assert reel.status_code == 201
    assert reel.json()["kind"] == "note"

    bucket = creator.post(f"/api/crews/{crew_id}/bucket", json={"title": "Weekend in the berg"})
    assert bucket.status_code == 201
    toggled = creator.patch(f"/api/crews/{crew_id}/bucket/{bucket.json()['id']}")
    assert toggled.json()["done"] is True

    poll = creator.post(
        f"/api/crews/{crew_id}/polls",
        json={"question": "Where next?", "options": ["Beach", "Berg", "City"]},
    )
    assert poll.status_code == 201
    voted = friend.post(
        f"/api/crews/{crew_id}/polls/{poll.json()['id']}/vote", json={"option_index": 1}
    )
    assert voted.status_code == 200
    assert voted.json()["counts"] == [0, 1, 0]
    assert voted.json()["my_vote"] == 1

    assert creator.post(
        f"/api/crews/{crew_id}/milestones",
        json={"title": "Five years of friendship"},
    ).status_code == 201
    assert creator.post(
        f"/api/crews/{crew_id}/traditions",
        json={"title": "Sunday lunch", "cadence": "Weekly"},
    ).status_code == 201

    today = creator.get(f"/api/crews/{crew_id}/aux").json()
    assert today["entry"] is None
    assert today["turn_user_id"] in {creator_id, friend_id}

    turn_client = creator if today["turn_user_id"] == creator_id else friend
    other_client = friend if turn_client is creator else creator

    not_turn = other_client.post(
        f"/api/crews/{crew_id}/aux",
        json={"song_title": "Ngeke", "artist": "Big Nuz", "url": "https://example.com/ngeke"},
    )
    assert not_turn.status_code == 403

    shared = turn_client.post(
        f"/api/crews/{crew_id}/aux",
        json={"song_title": "Ngeke", "artist": "Big Nuz", "url": "https://example.com/ngeke"},
    )
    assert shared.status_code == 201, shared.text
    payload = shared.json()
    assert payload["entry"]["song_title"] == "Ngeke"
    assert payload["is_my_turn"] is True
    assert len(payload["playlist"]) == 1
    assert len(payload["month_playlist"]) == 1

    entry_id = payload["entry"]["id"]
    reacted = other_client.post(
        f"/api/crews/{crew_id}/aux/{entry_id}/react", json={"emoji": "🔥"}
    )
    assert reacted.status_code == 200
    fire = next(item for item in reacted.json()["entry"]["reactions"] if item["emoji"] == "🔥")
    assert fire["count"] == 1
    assert fire["reacted_by_me"] is True

    unreacted = other_client.post(
        f"/api/crews/{crew_id}/aux/{entry_id}/react", json={"emoji": "🔥"}
    )
    fire = next(item for item in unreacted.json()["entry"]["reactions"] if item["emoji"] == "🔥")
    assert fire["count"] == 0

    recap = creator.get(f"/api/crews/{crew_id}/recap?month={date.today().strftime('%Y-%m')}")
    assert recap.status_code == 200
    body = recap.json()
    assert body["aux_songs"] == 1
    assert body["plans"] == 1
    assert body["pot_contributions_cents"] == 25000
    assert body["milestones"] == 1
    assert body["traditions"] == 1
    assert body["top_artists"] == ["Big Nuz"]

    dashboard = creator.get("/api/dashboard").json()
    assert dashboard["crews"][0]["id"] == crew_id
    assert dashboard["aux"]["entry"]["song_title"] == "Ngeke"

    assert creator.delete(f"/api/crews/{crew_id}/members/{creator_id}").status_code == 204
    assert creator.get("/api/crews").json() == []
    assert friend.get("/api/crews").json()[0]["role"] == "owner"

    assert friend.delete(f"/api/crews/{crew_id}/members/{friend_id}").status_code == 204
    assert friend.get("/api/crews").json() == []
