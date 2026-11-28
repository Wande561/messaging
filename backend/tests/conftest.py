from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.auth.google import GoogleIdentity
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.api.auth import get_email_sender, get_google_verifier


class FakeEmailSender:
    def __init__(self):
        self.verification_urls: list[tuple[str, str]] = []
        self.reset_urls: list[tuple[str, str]] = []

    def send_verification(self, recipient: str, url: str):
        self.verification_urls.append((recipient, url))

    def send_password_reset(self, recipient: str, url: str):
        self.reset_urls.append((recipient, url))


class FakeGoogleVerifier:
    def __init__(self):
        self.identities: dict[str, GoogleIdentity] = {}

    def verify(self, credential: str) -> GoogleIdentity:
        if credential not in self.identities:
            from fastapi import HTTPException

            raise HTTPException(status_code=401, detail="Invalid Google credential")
        return self.identities[credential]


@pytest.fixture
def session_factory(tmp_path):
    engine = create_engine(
        f"sqlite+pysqlite:///{tmp_path / 'engage-test.db'}",
        connect_args={"check_same_thread": False, "timeout": 15},
    )
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    Base.metadata.create_all(bind=engine)
    yield factory
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


@pytest.fixture
def fake_mailer():
    sender = FakeEmailSender()
    app.dependency_overrides[get_email_sender] = lambda: sender
    yield sender
    app.dependency_overrides.pop(get_email_sender, None)


@pytest.fixture
def fake_google():
    verifier = FakeGoogleVerifier()
    app.dependency_overrides[get_google_verifier] = lambda: verifier
    yield verifier
    app.dependency_overrides.pop(get_google_verifier, None)


@pytest.fixture
def client(session_factory, monkeypatch):
    monkeypatch.setattr("app.realtime.SessionLocal", session_factory)
    monkeypatch.setattr("app.api.ws.SessionLocal", session_factory)

    def override_get_db():
        with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture
def client_factory(session_factory, monkeypatch):
    """Create independent TestClients that share the test database."""
    monkeypatch.setattr("app.realtime.SessionLocal", session_factory)
    monkeypatch.setattr("app.api.ws.SessionLocal", session_factory)

    def override_get_db():
        with session_factory() as session:
            yield session

    app.dependency_overrides[get_db] = override_get_db
    clients: list[TestClient] = []

    def make_client() -> TestClient:
        test_client = TestClient(app)
        test_client.__enter__()
        clients.append(test_client)
        return test_client

    yield make_client
    for test_client in clients:
        test_client.__exit__(None, None, None)
    app.dependency_overrides.clear()


def token_from_url(url: str) -> str:
    return parse_qs(urlparse(url).query)["token"][0]



@pytest.fixture
def upload_settings(tmp_path):
    from app.core.config import get_settings
    from app.main import app

    settings = get_settings().model_copy(update={"upload_dir": str(tmp_path), "attachment_storage": "local", "r2_account_id": None, "r2_access_key_id": None, "r2_secret_access_key": None, "r2_bucket": None})
    app.dependency_overrides[get_settings] = lambda: settings
    yield settings
    app.dependency_overrides.pop(get_settings, None)
