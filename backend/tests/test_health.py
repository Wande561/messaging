from sqlalchemy.exc import OperationalError


def test_health_check_reports_database_available(client):
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_health_check_reports_database_failure(client):
    from app.main import app
    from app.db.session import get_db

    class BrokenSession:
        def execute(self, statement):
            raise OperationalError(statement, {}, Exception("database down"))

    def override_get_db():
        yield BrokenSession()

    app.dependency_overrides[get_db] = override_get_db
    response = client.get("/health")

    assert response.status_code == 503
    assert response.json() == {"detail": "Database unavailable"}
    app.dependency_overrides.pop(get_db, None)


def test_model_metadata_has_expected_tables():
    from app.db.base import Base

    assert set(Base.metadata.tables) == {
        "users",
        "conversations",
        "conversation_participants",
        "messages",
        "auth_identities",
        "auth_sessions",
        "auth_tokens",
        "auth_rate_limit_events",
        "profile_images",
        "user_blocks",
        "attachments",
        "message_reactions",
        "push_subscriptions",
        "dashboard_preferences",
        "wallet_transactions",
        "wallet_budgets",
        "wallet_goals",
        "wallet_subscriptions",
        "wallet_bills",
        "crews",
        "crew_members",
        "crew_plans",
        "crew_plan_attendees",
        "crew_pot_entries",
        "crew_reel_items",
        "crew_bucket_items",
        "crew_polls",
        "crew_poll_votes",
        "crew_milestones",
        "crew_traditions",
        "crew_aux_entries",
        "crew_aux_reactions",
        "statuses",
        "status_views",
        "status_audience_contacts",
        "contact_nicknames",
    }

