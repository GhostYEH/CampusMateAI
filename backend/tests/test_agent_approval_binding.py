"""Verify approval binding to a specific tool, arguments, user, run and call."""

from __future__ import annotations

import asyncio

import pytest

from app.core.exceptions import AgentToolRejected
from app.schemas.agent_contract_enums import RiskLevel
from app.services.agent_runtime.handlers.final_review import PLAN_ACTIVATE_TOOL
from app.services.agent_runtime.tool_gateway import (
    ToolInvocationRequest,
    build_request_hash,
)
from final_review_helpers import drain_worker
from approval_helpers import setup_approval, create_activation
from app.services.agent_runtime.handlers.final_review import ADJUST_APPLY_TOOL


def _pending_approvals(container, job_id):
    repo = container.agent_runtime_repository
    run = repo.get_run_by_job(job_id)
    return [
        item
        for item in repo.list_approvals_by_run(run["run_id"])
        if item.get("status") == "PENDING"
    ]


def _approve(container, tc, headers, approval_id):
    resp = tc.post(
        f"/api/v1/agent-approvals/{approval_id}/decision",
        headers=headers,
        json={"decision": "APPROVED"},
    )
    assert resp.status_code == 200, resp.text
    return resp


def _run_status(container, job_id):
    return container.agent_runtime_repository.get_run_by_job(job_id)["status"]


# ===== A. 批准后续跑原 Run，且不产生第二个 Job =====


def test_approval_resumes_original_run_without_creating_a_second_job(tmp_path):
    container, tc, headers, recorder = setup_approval(tmp_path)
    cid = "campaign_1"
    job_id = create_activation(container, cid)
    drain_worker(container)
    assert recorder == [], "审批前不得激活计划"
    assert _run_status(container, job_id) == "AWAITING_APPROVAL"

    approval_id = _pending_approvals(container, job_id)[-1]["approval_id"]
    _approve(container, tc, headers, approval_id)
    drain_worker(container)

    # 只提交一次，且落在**原来那个 job/run** 上
    assert len(recorder) == 1
    assert _run_status(container, job_id) == "SUCCEEDED"

    repo = container.agent_runtime_repository
    jobs = [j for j in repo.list_jobs(repo.get_job(job_id)["user_id"])]
    assert len(jobs) == 1, f"批准不应产生第二个 Job，实际 {len(jobs)} 个"


def test_duplicate_approve_and_drain_submits_once(tmp_path):
    container, tc, headers, recorder = setup_approval(tmp_path)
    cid = "campaign_1"
    job_id = create_activation(container, cid)
    drain_worker(container)
    approval_id = _pending_approvals(container, job_id)[-1]["approval_id"]

    _approve(container, tc, headers, approval_id)
    drain_worker(container)
    drain_worker(container)
    # 重复点击"批准"会被 ApprovalGate 以 409 拒绝（已处理），这里断言不产生副作用
    again = tc.post(
        f"/api/v1/agent-approvals/{approval_id}/decision",
        headers=headers,
        json={"decision": "APPROVED"},
    )
    assert again.status_code in (409, 200)
    drain_worker(container)
    assert len(recorder) == 1, "重复确认不得重复提交"


# ===== B. 客户端伪造 approval_id 必须无效 =====


def test_client_cannot_create_internal_activation_with_forged_approval(tmp_path):
    container, tc, headers, recorder = setup_approval(tmp_path)
    cid = "campaign_1"
    first = create_activation(container, cid, version=1)
    drain_worker(container)
    approval_id = _pending_approvals(container, first)[-1]["approval_id"]
    response = tc.post(
        "/api/v1/agent-jobs",
        headers=headers,
        json={
            "job_kind": "final_review_plan_activate",
            "input_ref": {"campaign_id": cid, "version": 2, "approval_id": approval_id},
        },
    )
    assert response.status_code == 422
    drain_worker(container)
    assert not recorder
    assert _run_status(container, first) == "AWAITING_APPROVAL"


# ===== C. Gateway 层：审批绑定工具 + 参数 + Run =====


def _invoke_gateway(container, *, run_id, tool_name, arguments, approval_id, user_id):
    return asyncio.run(
        container.agent_tool_gateway.invoke(
            ToolInvocationRequest(
                run_id=run_id,
                role_code="planner" if tool_name == PLAN_ACTIVATE_TOOL else "analyzer",
                tool_name=tool_name,
                arguments=arguments,
                idempotency_key=f"test:{run_id}",
                approval_id=approval_id,
            )
        )
    )


def _activate_args(cid, user_id, version=1):
    return {"campaign_id": cid, "user_id": user_id, "version": version}


def test_gateway_rejects_approval_for_different_arguments(tmp_path):
    container, tc, headers, recorder = setup_approval(tmp_path)
    cid = "campaign_1"
    user_id = container.user_repository.get_user_by_username("student_demo").id
    job_id = create_activation(container, cid, version=1)
    drain_worker(container)
    run = container.agent_runtime_repository.get_run_by_job(job_id)
    approval_id = _pending_approvals(container, job_id)[-1]["approval_id"]

    # 用同一张（仍是 PENDING 的）审批，但版本号改变 → 必须被拒
    with pytest.raises((AgentToolRejected, Exception)) as excinfo:
        _invoke_gateway(
            container,
            run_id=run["run_id"],
            tool_name=PLAN_ACTIVATE_TOOL,
            arguments=_activate_args(cid, user_id, version=2),
            approval_id=approval_id,
            user_id=user_id,
        )
    assert "参数" in str(excinfo.value) or "审批" in str(excinfo.value)
    assert recorder == []


def test_gateway_rejects_approval_for_other_tool(tmp_path):
    container, tc, headers, recorder = setup_approval(tmp_path)
    cid = "campaign_1"
    user_id = container.user_repository.get_user_by_username("student_demo").id
    job_id = create_activation(container, cid)
    drain_worker(container)
    run = container.agent_runtime_repository.get_run_by_job(job_id)
    approval_id = _pending_approvals(container, job_id)[-1]["approval_id"]

    # 计划激活审批不能授权计划调整工具
    with pytest.raises(Exception) as excinfo:
        _invoke_gateway(
            container,
            run_id=run["run_id"],
            tool_name=ADJUST_APPLY_TOOL,
            arguments={"proposal_id": "p1", "approved": True, "user_id": user_id},
            approval_id=approval_id,
            user_id=user_id,
        )
    assert "审批" in str(excinfo.value) or "工具" in str(excinfo.value)
    assert recorder == []


def test_gateway_rejects_approval_from_another_run(tmp_path):
    container, tc, headers, recorder = setup_approval(tmp_path)
    cid = "campaign_1"
    user_id = container.user_repository.get_user_by_username("student_demo").id
    first = create_activation(container, cid, version=1)
    drain_worker(container)
    approval_id = _pending_approvals(container, first)[-1]["approval_id"]
    # 先批准并让它正常执行完，得到一张"已批准且已被用过"的审批
    _approve(container, tc, headers, approval_id)
    drain_worker(container)
    baseline = len(recorder)
    assert baseline == 1, "第一次激活应当恰好提交一次"

    second = create_activation(container, cid, version=2)
    drain_worker(container)
    run2 = container.agent_runtime_repository.get_run_by_job(second)

    with pytest.raises(Exception) as excinfo:
        _invoke_gateway(
            container,
            run_id=run2["run_id"],
            tool_name=PLAN_ACTIVATE_TOOL,
            arguments=_activate_args(cid, user_id, version=2),
            approval_id=approval_id,
            user_id=user_id,
        )
    assert "审批" in str(excinfo.value)
    assert len(recorder) == baseline, "跨 Run 复用已批准的审批不得激活计划"


def test_gateway_rejects_approval_of_another_user(tmp_path):
    container, tc, headers, recorder = setup_approval(tmp_path)
    cid = "campaign_1"
    job_id = create_activation(container, cid)
    drain_worker(container)
    run = container.agent_runtime_repository.get_run_by_job(job_id)
    approval_id = _pending_approvals(container, job_id)[-1]["approval_id"]

    with pytest.raises(Exception):
        _invoke_gateway(
            container,
            run_id=run["run_id"],
            tool_name=PLAN_ACTIVATE_TOOL,
            arguments=_activate_args(cid, "someone_else"),
            approval_id=approval_id,
            user_id="someone_else",
        )
    assert recorder == []


def test_approval_binding_columns_are_populated(tmp_path):
    """审批记录必须真的带上工具名与参数指纹，否则绑定校验形同虚设。"""
    container, tc, headers, _ = setup_approval(tmp_path)
    cid = "campaign_1"
    user_id = container.user_repository.get_user_by_username("student_demo").id
    job_id = create_activation(container, cid)
    drain_worker(container)
    approval = container.agent_runtime_repository.get_approval(
        _pending_approvals(container, job_id)[-1]["approval_id"]
    )
    assert approval.tool_name == PLAN_ACTIVATE_TOOL
    assert approval.call_id, "Gateway 创建的审批必须绑定到具体工具调用"
    assert approval.request_hash == build_request_hash(
        PLAN_ACTIVATE_TOOL, _activate_args(cid, user_id, version=1)
    )


# ===== D. 拒绝 / 过期绝不执行 =====


def test_rejected_approval_never_executes(tmp_path):
    container, tc, headers, recorder = setup_approval(tmp_path)
    cid = "campaign_1"
    job_id = create_activation(container, cid)
    drain_worker(container)
    approval_id = _pending_approvals(container, job_id)[-1]["approval_id"]

    resp = tc.post(
        f"/api/v1/agent-approvals/{approval_id}/decision",
        headers=headers,
        json={"decision": "REJECTED", "reason": "不想要这个"},
    )
    assert resp.status_code == 200
    drain_worker(container)
    drain_worker(container)
    assert recorder == [], "拒绝后绝不得激活计划"
    assert _run_status(container, job_id) in {"CANCELLED", "FAILED"}


def test_expired_approval_never_executes(tmp_path):
    container, tc, headers, recorder = setup_approval(tmp_path)
    cid = "campaign_1"
    job_id = create_activation(container, cid)
    drain_worker(container)
    approval_id = _pending_approvals(container, job_id)[-1]["approval_id"]

    # 手工把审批置为 EXPIRED（模拟超时）
    container.agent_runtime_repository.resolve_approval(approval_id, status="EXPIRED")
    # 让原 Run 重新可领取，验证"过期绝不等于批准"
    run = container.agent_runtime_repository.get_run_by_job(job_id)
    container.agent_run_manager.transition(run["run_id"], "QUEUED", phase="QUEUED")
    drain_worker(container)
    drain_worker(container)
    assert recorder == [], "过期审批绝不得激活计划"
    assert _run_status(container, job_id) == "FAILED"


# ===== E. 审批前 / 崩溃恢复的恰好一次 =====


def test_no_upstream_submit_before_approval(tmp_path):
    container, tc, headers, recorder = setup_approval(tmp_path)
    cid = "campaign_1"
    create_activation(container, cid)
    drain_worker(container)
    drain_worker(container)
    assert recorder == []


def test_crash_recovery_after_approval_submits_once(tmp_path):
    """批准后即使 Worker 重排多次，也只能执行激活一次。"""
    container, tc, headers, recorder = setup_approval(tmp_path)
    cid = "campaign_1"
    job_id = create_activation(container, cid)
    drain_worker(container)
    approval_id = _pending_approvals(container, job_id)[-1]["approval_id"]
    _approve(container, tc, headers, approval_id)

    # 连续多轮：模拟 Worker 重试 / 重复领取
    for _ in range(4):
        drain_worker(container)
    assert len(recorder) == 1
    assert _run_status(container, job_id) == "SUCCEEDED"


# ===== F. 其他工具不能被计划激活审批授权（反向） =====


def test_other_tool_approval_cannot_authorize_plan_activation(tmp_path):
    container, tc, headers, recorder = setup_approval(tmp_path)
    cid = "campaign_1"
    user_id = container.user_repository.get_user_by_username("student_demo").id
    job_id = create_activation(container, cid)
    drain_worker(container)
    run = container.agent_runtime_repository.get_run_by_job(job_id)

    # 手工造一张绑定到"别的工具"的审批
    other_approval = container.agent_approval_gate.require(
        run_id=run["run_id"],
        user_id=user_id,
        risk_level=RiskLevel.CONFIRM_REQUIRED,
        action_summary="别的工具",
        tool_name=ADJUST_APPLY_TOOL,
        request_hash="deadbeef",
    )
    with pytest.raises(Exception):
        _invoke_gateway(
            container,
            run_id=run["run_id"],
            tool_name=PLAN_ACTIVATE_TOOL,
            arguments=_activate_args(cid, user_id),
            approval_id=other_approval,
            user_id=user_id,
        )
    assert recorder == []
