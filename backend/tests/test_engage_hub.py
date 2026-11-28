from datetime import date

from tests.test_auth import register_verified_user
from tests.test_profiles import login


def test_discover_dashboard_and_saved_items(client, fake_mailer):
    register_verified_user(client, fake_mailer)
    login(client)

    discovery = client.get("/api/discover")
    assert discovery.status_code == 200
    body = discovery.json()
    assert len(body["items"]) == 24
    assert body["categories"][0]["id"] == "places"
    assert body["cities"]

    saved = client.post(
        "/api/saved-items", json={"item_id": "table-mountain", "kind": "discovery"}
    )
    assert saved.status_code == 200
    assert saved.json()["saved"] is True

    dashboard = client.get("/api/dashboard")
    assert dashboard.status_code == 200
    payload = dashboard.json()
    assert payload["sections"] == [
        "day",
        "discover",
        "opportunities",
        "entertainment",
        "progress",
        "explore",
    ]
    assert len(payload["discover"]) == 3
    assert len(payload["opportunities"]) == 3
    assert payload["progress"]["saved_count"] == 1
    assert payload["quiz"]["options"]
    assert payload["day"]["events"]

    preferences = client.patch(
        "/api/dashboard/preferences",
        json={"sections": ["day", "discover", "progress"]},
    )
    assert preferences.status_code == 200
    assert preferences.json()["sections"] == ["day", "discover", "progress"]

    assert client.get("/api/opportunities").status_code == 200
    assert client.post(
        "/api/saved-items", json={"item_id": "not-real", "kind": "discovery"}
    ).status_code == 404
    assert client.delete("/api/saved-items/discovery/table-mountain").status_code == 200


def test_wallet_crud_and_summary(client, fake_mailer):
    register_verified_user(client, fake_mailer)
    login(client)
    today = date.today().isoformat()

    transaction = client.post(
        "/api/wallet/transactions",
        json={
            "kind": "expense",
            "amount_cents": 24900,
            "category": "Food",
            "description": "Lunch",
            "occurred_on": today,
        },
    )
    assert transaction.status_code == 201
    assert transaction.json()["amount_cents"] == 24900

    assert client.post(
        "/api/wallet/transactions",
        json={
            "kind": "income",
            "amount_cents": 1_850_000,
            "category": "Other",
            "description": "Salary",
            "occurred_on": today,
        },
    ).status_code == 201

    budget = client.post(
        "/api/wallet/budgets", json={"category": "Food", "limit_cents": 250_000}
    )
    assert budget.status_code == 201

    goal = client.post(
        "/api/wallet/goals",
        json={"name": "Karoo weekend", "target_cents": 450_000, "target_date": "2027-03-01"},
    )
    assert goal.status_code == 201
    goal_id = goal.json()["id"]
    contributed = client.post(
        f"/api/wallet/goals/{goal_id}/contribute", json={"amount_cents": 125_000}
    )
    assert contributed.status_code == 200
    assert contributed.json()["saved_cents"] == 125_000

    assert client.post(
        "/api/wallet/subscriptions",
        json={
            "name": "Spotify",
            "amount_cents": 5_999,
            "cycle": "monthly",
            "next_charge_on": "2026-12-03",
        },
    ).status_code == 201

    bill = client.post(
        "/api/wallet/bills",
        json={
            "name": "Electricity",
            "amount_cents": 85_000,
            "due_on": "2026-12-01",
            "repeat_rule": "monthly",
        },
    )
    assert bill.status_code == 201
    bill_id = bill.json()["id"]
    updated = client.patch(f"/api/wallet/bills/{bill_id}", json={"paid": True})
    assert updated.status_code == 200
    assert updated.json()["paid"] is True

    summary = client.get("/api/wallet/summary")
    assert summary.status_code == 200
    data = summary.json()
    assert data["expense_cents"] == 24_900
    assert data["income_cents"] == 1_850_000
    assert data["budget_total_cents"] == 250_000
    assert data["budget_left_cents"] == 225_100
    assert data["saved_cents"] == 125_000
    assert data["categories"] == [
        {"category": "Food", "spent_cents": 24_900, "budget_cents": 250_000}
    ]

    dashboard = client.get("/api/dashboard")
    assert dashboard.status_code == 200
    assert dashboard.json()["wallet"]["expense_cents"] == 24_900
    assert dashboard.json()["progress"]["achievements"]
