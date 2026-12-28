"""Exercise approval handling with the existing plan activation command."""

from unittest.mock import Mock
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.database import sqlite_db
from app.main import create_app
from app.services.agent_runtime.tool_gateway import build_request_hash
from app.services.container import build_container, reset_container_for_tests
from app.services.demo_seeder import seed_demo_data


def setup_approval(tmp_path, *, file_db=False):
    settings = Settings(
        app_env="test",
        database_url=f"sqlite:///{(tmp_path / 'approval.db').as_posix()}"
        if file_db
        else "sqlite:///:memory:",
        auto_seed_demo_users=True,
        auto_import_demo=False,
        llm_provider="none",
        agent_allow_mock_providers=True,
    )
    if file_db:
        sqlite_db._db_instance = None
        container = build_container(settings)
    else:
        container = reset_container_for_tests(settings)
    seed_demo_data(container, force=True)
    client = TestClient(create_app())
    login = client.post(
        "/api/v1/auth/login",
        json={"username": "student_demo", "password": "Demo123456"},
    )
    assert login.status_code == 200, login.text
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    activate = Mock(return_value={"status": "ACTIVE"})
    container.final_review_repository.activate_campaign = activate
    return container, client, headers, activate.call_args_list


def create_activation(container, campaign_id="campaign_1", version=1):
    handler = container.agent_handler_registry.require("final_review_plan_activate")
    user = container.user_repository.get_user_by_username("student_demo")
    payload = {"campaign_id": campaign_id, "version": version}
    created = container.agent_runtime_repository.create_job_with_run_and_event(
        user_id=user.id,
        job_kind=handler.job_kind,
        input_ref=payload,
        idempotency_key=uuid4().hex,
        request_hash=build_request_hash(handler.job_kind, payload),
        handler_code=handler.code,
        handler_version=handler.version,
    )
    return created["job_id"]
