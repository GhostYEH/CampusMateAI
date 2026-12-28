import { http } from '@kit.NetworkKit';
import { util } from '@kit.ArkTS';
import { ApiClient, SseEvent } from '../data/ApiClient';
import {
  AgentJob, AgentRun, AgentEvent, AgentApproval, AgentArtifact,
  AgentErrorEnvelope, AgentDtoParser, AgentEnumParser,
  FinalReviewCampaign, FinalReviewPlanVersion, FinalReviewDailyAgenda,
  FinalReviewDailyItem, FinalReviewAdjustmentProposal, FinalReviewCheckIn,
  FinalReviewPlanGenerateResult, FinalReviewActivateResult, FinalReviewAdjustmentAnalyzeResult,
  FinalReviewAdjustmentDecisionResult,
  CourseResearchRun, CourseResearchSource,
  NoticeSource, NoticeWorkflow, NoticeWorkflowAction,
  RunStatus, StudentGoal, LearningPlanSummary,
  LearnerStateSnapshot, ForecastSummary, DataSourceControl,
  ModelTransparency, AdaptiveInterventionOutcome
} from '../data/AgentRuntimeModels';
import { IdempotencyKey } from '../service/AgentEventReducer';

interface DataSourceStatusBody {
  status: string;
  idempotency_key: string;
}

interface JobCreateBody {
  job_kind: string;
  input_ref: Record<string, Object>;
}

interface StudentGoalCreateBody {
  name: string;
  category: string;
  target_date?: string;
  milestone_count?: number;
}

interface RunControlBody {
  reason?: string;
}

interface LearningPlanDecisionBody {
  decision: string;
}

interface LearningGoalJobInput {
  goal_id: string;
  available_minutes: number;
}

interface SourcePolicyBody {
  course_material_priority: boolean;
  allow_web: boolean;
  allow_user_upload: boolean;
}

interface CampaignCreateRequest {
  exam_ids: string[];
  daily_capacity_minutes: number;
}

interface PlanGenerateRequest {
  user_edits?: Record<string, Object>;
}

interface ActivateRequest {
  version: number;
}

interface CheckInRequest {
  report_date: string;
  completed_item_ids: string[];
  insufficient_time: boolean;
  difficulty_notes?: string;
}

interface AdjustmentDecisionRequest {
  decision: string;
  reason?: string;
}

interface ResearchRunRequest {
  course_id: string;
  question: string;
  assistance_mode: string;
  academic_policy: string;
  source_policy: SourcePolicyBody;
  user_upload_refs: string[];
}

interface ResearchArtifactsResponse {
  run_id: string;
  artifacts: Record<string, Object>[];
  sources: Record<string, Object>[];
}

interface ActionDecisionRequest {
  decision: string;
}

interface ApprovalDecisionRequest {
  decision: string;
  reason?: string;
}

interface EmptyBody {}

interface NoticeSourcePatchBody {
  automation_enabled: boolean;
}

interface ManualNoticeBody {
  title: string;
  content: string;
  source_name: string;
}


// Agent Runtime 仓库：客户端只发起请求与展示，不做领域决策。
// 写操作携带稳定 Idempotency-Key，页面重建不重复提交。
export class AgentRuntimeRepository {
  private readonly client: ApiClient;

  constructor(client: ApiClient) {
    this.client = client;
  }

  // ===== Runtime 公共 =====

  async capabilities(): Promise<Record<string, Object>> {
    return this.client.request<Record<string, Object>>(
      http.RequestMethod.GET, 'agent-runtime/capabilities');
  }

  async createJob(jobKind: string, idempotencyKey: string, payload?: object): Promise<AgentJob> {
    const body: JobCreateBody = {
      job_kind: jobKind,
      input_ref: payload === undefined ? {} : payload as Record<string, Object>
    };
    const headers: Record<string, string> = { 'Idempotency-Key': idempotencyKey };
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, 'agent-jobs', headers, body);
    return AgentDtoParser.job(raw);
  }

  async listJobs(): Promise<AgentJob[]> {
    const raw: Record<string, Object>[] = await this.client.request<Record<string, Object>[]>(
      http.RequestMethod.GET, 'agent-jobs');
    return raw.map((item: Record<string, Object>) => AgentDtoParser.job(item));
  }

  async listLearningGoals(): Promise<StudentGoal[]> {
    const raw: Record<string, Object> = await this.client.request<Record<string, Object>>(
      http.RequestMethod.GET, 'student-goals?status=active');
    const items: Object = raw.items ?? [];
    return Array.isArray(items)
      ? (items as Record<string, Object>[]).map((item: Record<string, Object>) => AgentDtoParser.studentGoal(item))
      : [];
  }

  async createLearningGoal(name: string, targetDate?: string): Promise<StudentGoal> {
    const body: StudentGoalCreateBody = { name: name.trim(), category: 'ACADEMIC' };
    if (targetDate !== undefined && targetDate.length > 0) body.target_date = targetDate;
    const headers: Record<string, string> = { 'Idempotency-Key': `goal:harmony:${this.contentHash(name)}` };
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, 'student-goals', headers, body);
    return AgentDtoParser.studentGoal((raw.goal ?? raw) as Record<string, Object>);
  }

  async createLearningGoalJob(goalId: string, availableMinutes: number): Promise<AgentJob> {
    const input: LearningGoalJobInput = { goal_id: goalId, available_minutes: availableMinutes };
    return this.createJob(
      'learning_goal', `learning-goal:harmony:${goalId}:${availableMinutes}`,
      input
    );
  }

  async pauseRun(runId: string, reason: string = ''): Promise<AgentRun> {
    const headers: Record<string, string> = { 'Idempotency-Key': `goal:pause:${runId}` };
    const body: RunControlBody = reason.length > 0 ? { reason: reason } : {};
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `agent-runs/${encodeURIComponent(runId)}/pause`, headers, body);
    return AgentDtoParser.run(raw);
  }

  async resumeRun(runId: string): Promise<AgentRun> {
    const headers: Record<string, string> = { 'Idempotency-Key': `goal:resume:${runId}` };
    const empty: EmptyBody = {};
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `agent-runs/${encodeURIComponent(runId)}/resume`, headers, empty);
    return AgentDtoParser.run(raw);
  }

  async retryRun(runId: string): Promise<AgentRun> {
    const headers: Record<string, string> = { 'Idempotency-Key': `goal:retry:${runId}` };
    const empty: EmptyBody = {};
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `agent-runs/${encodeURIComponent(runId)}/retry`, headers, empty);
    return AgentDtoParser.run(raw);
  }

  async getPlanSummary(planId: string): Promise<LearningPlanSummary> {
    const raw: Record<string, Object> = await this.client.request<Record<string, Object>>(
      http.RequestMethod.GET, `learning-plans/${encodeURIComponent(planId)}/summary`);
    return AgentDtoParser.learningPlanSummary(raw);
  }

  async decidePlan(planId: string, decision: string): Promise<void> {
    const body: LearningPlanDecisionBody = { decision: decision.toUpperCase() };
    const headers: Record<string, string> = { 'Idempotency-Key': `goal:decision:${planId}:${decision.toUpperCase()}` };
    await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `learning-plans/${encodeURIComponent(planId)}/decision`, headers, body);
  }

  async executePlan(planId: string): Promise<void> {
    const empty: EmptyBody = {};
    const headers: Record<string, string> = { 'Idempotency-Key': `goal:execute:${planId}` };
    await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `learning-plans/${encodeURIComponent(planId)}/execute`, headers, empty);
  }

  async replan(planId: string): Promise<string> {
    const headers: Record<string, string> = { 'Idempotency-Key': `goal:replan:${planId}:${Date.now()}` };
    const empty: EmptyBody = {};
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `learning-plans/${encodeURIComponent(planId)}/replan`, headers, empty);
    return (raw.plan_id ?? planId) as string;
  }

  // ===== 学生世界模型（只读消费 + 数据源控制）=====
  //
  // 只读或只改"数据源开关"：干预记录的创建与自动重规划只发生在后端后台闭环里，
  // 客户端无法触发，也不会因为读页面而改变任何学习状态。

  async listLearnerStateSnapshots(projectionKind: string, pageSize: number = 20): Promise<LearnerStateSnapshot[]> {
    const raw: Record<string, Object> = await this.client.request<Record<string, Object>>(
      http.RequestMethod.GET,
      `learner-state/snapshots?projection_kind=${encodeURIComponent(projectionKind)}&page=1&page_size=${pageSize}`);
    return AgentDtoParser.learnerStateSnapshotPage(raw).items;
  }

  async listForecasts(pageSize: number = 10): Promise<ForecastSummary[]> {
    const raw: Record<string, Object> = await this.client.request<Record<string, Object>>(
      http.RequestMethod.GET, `learner-state/forecasts?page=1&page_size=${pageSize}`);
    const items: Object = raw.items ?? [];
    return Array.isArray(items)
      ? (items as Record<string, Object>[]).map((item: Record<string, Object>) => AgentDtoParser.forecastSummary(item))
      : [];
  }

  async listDataSourceControls(): Promise<DataSourceControl[]> {
    const raw: Record<string, Object> = await this.client.request<Record<string, Object>>(
      http.RequestMethod.GET, 'learner-state/data-controls');
    const items: Object = raw.items ?? [];
    return Array.isArray(items)
      ? (items as Record<string, Object>[]).map((item: Record<string, Object>) => AgentDtoParser.dataSourceControl(item))
      : [];
  }

  async setDataSourceStatus(sourceKey: string, status: string): Promise<DataSourceControl[]> {
    const body: DataSourceStatusBody = {
      status: status,
      idempotency_key: `data-source:harmony:${sourceKey}:${status}`
    };
    await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.PUT, `learner-state/data-controls/${encodeURIComponent(sourceKey)}`, {}, body);
    return this.listDataSourceControls();
  }

  async getModelTransparency(): Promise<ModelTransparency> {
    const raw: Record<string, Object> = await this.client.request<Record<string, Object>>(
      http.RequestMethod.GET, 'learner-state/model-transparency');
    return AgentDtoParser.modelTransparency(raw);
  }

  async getInterventionOutcome(): Promise<AdaptiveInterventionOutcome | null> {
    const page: Record<string, Object> = await this.client.request<Record<string, Object>>(
      http.RequestMethod.GET, 'adaptive-interventions?page=1&page_size=5');
    const items: Object = page.items ?? [];
    if (!Array.isArray(items)) return null;
    const current: Record<string, Object> | undefined = (items as Record<string, Object>[])
      .find((item: Record<string, Object>) => item.status !== 'SUPERSEDED');
    if (current === undefined) return null;
    const raw: Record<string, Object> = await this.client.request<Record<string, Object>>(
      http.RequestMethod.GET,
      `adaptive-interventions/${encodeURIComponent((current.intervention_id ?? '') as string)}/outcome`);
    return AgentDtoParser.adaptiveInterventionOutcome(raw);
  }

  async getJob(jobId: string): Promise<AgentJob> {
    const raw: Record<string, Object> = await this.client.request<Record<string, Object>>(
      http.RequestMethod.GET, `agent-jobs/${encodeURIComponent(jobId)}`);
    return AgentDtoParser.job(raw);
  }

  async getRun(runId: string): Promise<AgentRun> {
    const raw: Record<string, Object> = await this.client.request<Record<string, Object>>(
      http.RequestMethod.GET, `agent-runs/${encodeURIComponent(runId)}`);
    return AgentDtoParser.run(raw);
  }

  async getApproval(approvalId: string): Promise<AgentApproval> {
    const raw: Record<string, Object> = await this.client.request<Record<string, Object>>(
      http.RequestMethod.GET, `agent-approvals/${encodeURIComponent(approvalId)}`);
    return AgentDtoParser.approval(raw);
  }

  async cancelRun(runId: string, idempotencyKey: string): Promise<AgentRun> {
    const headers: Record<string, string> = { 'Idempotency-Key': idempotencyKey };
    const body: EmptyBody = {};
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `agent-runs/${encodeURIComponent(runId)}/cancel`,
      headers, body);
    return AgentDtoParser.run(raw);
  }

  async listEvents(runId: string): Promise<AgentEvent[]> {
    const raw: Record<string, Object>[] = await this.client.request<Record<string, Object>[]>(
      http.RequestMethod.GET, `agent-runs/${encodeURIComponent(runId)}/events`);
    return raw.map((item: Record<string, Object>) => AgentDtoParser.event(item));
  }

  // SSE 订阅：Bearer + Last-Event-ID 由 ApiClient 注入；回调按 sequence 去重。
  async streamEvents(
    runId: string,
    lastEventId: string,
    onEvent: (event: SseEvent) => void
  ): Promise<void> {
    await this.client.streamAgentEvents(
      `agent-runs/${encodeURIComponent(runId)}/events/stream`,
      lastEventId,
      onEvent
    );
  }

  async resolveApproval(
    approvalId: string,
    decision: string,
    reason: string,
    idempotencyKey: string
  ): Promise<AgentApproval> {
    const body: ApprovalDecisionRequest = { decision: decision.toUpperCase(), reason: reason };
    const headers: Record<string, string> = { 'Idempotency-Key': idempotencyKey };
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `agent-approvals/${encodeURIComponent(approvalId)}/decision`,
      headers, body);
    return AgentDtoParser.approval(raw);
  }

  async getArtifact(artifactId: string): Promise<AgentArtifact> {
    const raw: Record<string, Object> = await this.client.request<Record<string, Object>>(
      http.RequestMethod.GET, `agent-artifacts/${encodeURIComponent(artifactId)}`);
    return AgentDtoParser.artifact(raw);
  }

  async readArtifactContent(artifactId: string): Promise<string> {
    const content: ArrayBuffer = await this.client.requestBinary(
      `agent-artifacts/${encodeURIComponent(artifactId)}/content`);
    return new util.TextDecoder().decode(new Uint8Array(content));
  }

  // ===== 期末复习 =====

  async listCampaigns(): Promise<FinalReviewCampaign[]> {
    const raw: Record<string, Object>[] = await this.client.request<Record<string, Object>[]>(
      http.RequestMethod.GET, 'final-review/campaigns');
    return raw.map((item: Record<string, Object>) => AgentDtoParser.finalReviewCampaign(item));
  }

  async createCampaign(
    examIds: string[],
    dailyCapacityMinutes: number
  ): Promise<FinalReviewCampaign> {
    const body: CampaignCreateRequest = { exam_ids: examIds, daily_capacity_minutes: dailyCapacityMinutes };
    const headers: Record<string, string> = { 'Idempotency-Key': IdempotencyKey.forCampaignCreate(examIds) };
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, 'final-review/campaigns',
      headers, body);
    return AgentDtoParser.finalReviewCampaign(raw);
  }

  async getCampaign(campaignId: string): Promise<FinalReviewCampaign> {
    const raw: Record<string, Object> = await this.client.request<Record<string, Object>>(
      http.RequestMethod.GET, `final-review/campaigns/${encodeURIComponent(campaignId)}`);
    return AgentDtoParser.finalReviewCampaign(raw);
  }

  async generatePlan(campaignId: string, userEdits?: Record<string, Object>): Promise<FinalReviewPlanGenerateResult> {
    const body: PlanGenerateRequest = { user_edits: userEdits };
    const headers: Record<string, string> = { 'Idempotency-Key': IdempotencyKey.forPlanGenerate(campaignId) };
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `final-review/campaigns/${encodeURIComponent(campaignId)}/plans/generate`,
      headers, body);
    return {
      run_id: (raw.run_id ?? '') as string,
      version: (raw.version ?? 0) as number,
      plan: (raw.plan ?? {}) as Record<string, Object>,
      risk_level: AgentEnumParser.riskLevel((raw.risk_level ?? '') as string),
      requires_approval: (raw.requires_approval ?? false) as boolean,
      approval_id: raw.approval_id === null || raw.approval_id === undefined ? null : raw.approval_id as string
    };
  }

  async listPlanVersions(campaignId: string): Promise<FinalReviewPlanVersion[]> {
    const raw: Record<string, Object>[] = await this.client.request<Record<string, Object>[]>(
      http.RequestMethod.GET, `final-review/campaigns/${encodeURIComponent(campaignId)}/plan-versions`);
    return raw.map((item: Record<string, Object>) => AgentDtoParser.finalReviewPlanVersion(item));
  }

  async getPlanVersion(campaignId: string, version: number): Promise<FinalReviewPlanVersion> {
    const raw: Record<string, Object> = await this.client.request<Record<string, Object>>(
      http.RequestMethod.GET, `final-review/campaigns/${encodeURIComponent(campaignId)}/plan-versions/${version}`);
    return AgentDtoParser.finalReviewPlanVersion(raw);
  }

  async activateCampaign(campaignId: string, version: number): Promise<FinalReviewActivateResult> {
    const body: ActivateRequest = { version: version };
    const headers: Record<string, string> = { 'Idempotency-Key': IdempotencyKey.forCampaignActivate(campaignId, version) };
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `final-review/campaigns/${encodeURIComponent(campaignId)}/activate`,
      headers, body);
    return {
      campaign_id: (raw.campaign_id ?? '') as string,
      active_version: (raw.active_version ?? 0) as number,
      activated: (raw.activated ?? false) as boolean
    };
  }

  async getTodayAgenda(campaignId: string): Promise<FinalReviewDailyAgenda> {
    const raw: Record<string, Object> = await this.client.request<Record<string, Object>>(
      http.RequestMethod.GET, `final-review/campaigns/${encodeURIComponent(campaignId)}/agendas/today`);
    const itemsRaw: Object = raw.items ?? [];
    const itemsArr: Record<string, Object>[] = Array.isArray(itemsRaw) ? itemsRaw as Record<string, Object>[] : [];
    return {
      agenda_id: (raw.agenda_id ?? '') as string,
      campaign_id: (raw.campaign_id ?? '') as string,
      plan_version: (raw.plan_version ?? 0) as number,
      agenda_date: (raw.agenda_date ?? '') as string,
      total_minutes: (raw.total_minutes ?? 0) as number,
      items: itemsArr.map((item: Record<string, Object>) => AgentDtoParser.finalReviewDailyItem(item))
    };
  }

  async completeDailyItem(itemId: string): Promise<FinalReviewDailyItem> {
    const headers: Record<string, string> = { 'Idempotency-Key': IdempotencyKey.forDailyItemComplete(itemId) };
    const body: EmptyBody = {};
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `final-review/daily-items/${encodeURIComponent(itemId)}/complete`,
      headers, body);
    return AgentDtoParser.finalReviewDailyItem(raw);
  }

  async dailyCheckIn(
    campaignId: string,
    date: string,
    completedItemIds: string[],
    difficulty: string,
    feedback: string
  ): Promise<FinalReviewCheckIn> {
    const body: CheckInRequest = {
      report_date: date,
      completed_item_ids: completedItemIds,
      insufficient_time: difficulty === '紧张',
      difficulty_notes: feedback
    };
    const headers: Record<string, string> = { 'Idempotency-Key': IdempotencyKey.forDailyCheckIn(campaignId, date) };
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `final-review/campaigns/${encodeURIComponent(campaignId)}/daily-checkins`,
      headers, body);
    return {
      recorded: (raw.recorded ?? false) as boolean,
      evidence_count: (raw.evidence_count ?? 0) as number
    };
  }

  async analyzeAdjustment(campaignId: string): Promise<FinalReviewAdjustmentAnalyzeResult> {
    const headers: Record<string, string> = { 'Idempotency-Key': IdempotencyKey.forAdjustmentAnalyze(campaignId) };
    const body: EmptyBody = {};
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `final-review/campaigns/${encodeURIComponent(campaignId)}/adjustments/analyze`,
      headers, body);
    return {
      run_id: (raw.run_id ?? '') as string,
      proposal_id: (raw.proposal_id ?? '') as string,
      risk_level: AgentEnumParser.riskLevel((raw.risk_level ?? '') as string),
      requires_approval: (raw.requires_approval ?? false) as boolean,
      approval_id: raw.approval_id === null || raw.approval_id === undefined ? null : raw.approval_id as string
    };
  }

  async listAdjustmentProposals(campaignId: string): Promise<FinalReviewAdjustmentProposal[]> {
    const raw: Record<string, Object>[] = await this.client.request<Record<string, Object>[]>(
      http.RequestMethod.GET, `final-review/campaigns/${encodeURIComponent(campaignId)}/adjustment-proposals`);
    return raw.map((item: Record<string, Object>) => AgentDtoParser.finalReviewAdjustmentProposal(item));
  }

  async resolveAdjustment(
    proposalId: string,
    decision: string,
    reason: string
  ): Promise<FinalReviewAdjustmentDecisionResult> {
    const body: AdjustmentDecisionRequest = { decision: decision.toUpperCase(), reason: reason };
    const headers: Record<string, string> = { 'Idempotency-Key': IdempotencyKey.forAdjustmentDecision(proposalId, decision) };
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `final-review/adjustment-proposals/${encodeURIComponent(proposalId)}/decision`,
      headers, body);
    return {
      proposal_id: (raw.proposal_id ?? '') as string,
      status: AgentEnumParser.adjustmentProposalStatus((raw.status ?? '') as string),
      new_version: raw.new_version === null || raw.new_version === undefined ? null : raw.new_version as number,
      active_version: raw.active_version === null || raw.active_version === undefined ? null : raw.active_version as number
    };
  }

  // ===== 课程研究 =====

  async listResearchRuns(): Promise<CourseResearchRun[]> {
    const raw: Record<string, Object>[] = await this.client.request<Record<string, Object>[]>(
      http.RequestMethod.GET, 'course-research/runs');
    return raw.map((item: Record<string, Object>) => AgentDtoParser.courseResearchRun(item));
  }

  async createResearchRun(
    courseId: string,
    question: string,
    assistanceMode: string,
    questionHash: string
  ): Promise<CourseResearchRun> {
    const sourcePolicy: SourcePolicyBody = {
      course_material_priority: true,
      allow_web: true,
      allow_user_upload: true
    };
    const body: ResearchRunRequest = {
      course_id: courseId,
      question: question,
      assistance_mode: assistanceMode,
      academic_policy: 'UNKNOWN',
      source_policy: sourcePolicy,
      user_upload_refs: []
    };
    const headers: Record<string, string> = { 'Idempotency-Key': IdempotencyKey.forResearchRun(courseId, questionHash) };
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, 'course-research/runs',
      headers, body);
    return AgentDtoParser.courseResearchRun(raw);
  }

  async getResearchRun(runId: string): Promise<CourseResearchRun> {
    const raw: Record<string, Object> = await this.client.request<Record<string, Object>>(
      http.RequestMethod.GET, `course-research/runs/${encodeURIComponent(runId)}`);
    return AgentDtoParser.courseResearchRun(raw);
  }

  async cancelResearchRun(runId: string): Promise<CourseResearchRun> {
    const headers: Record<string, string> = { 'Idempotency-Key': `cr:cancel:${runId}` };
    const body: EmptyBody = {};
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `course-research/runs/${encodeURIComponent(runId)}/cancel`,
      headers, body);
    return AgentDtoParser.courseResearchRun(raw);
  }

  async listResearchArtifacts(runId: string): Promise<AgentArtifact[]> {
    const raw: ResearchArtifactsResponse = await this.client.request<ResearchArtifactsResponse>(
      http.RequestMethod.GET, `course-research/runs/${encodeURIComponent(runId)}/artifacts`);
    return raw.artifacts.map((item: Record<string, Object>) => AgentDtoParser.artifact(item));
  }

  async listResearchSources(runId: string): Promise<CourseResearchSource[]> {
    const raw: ResearchArtifactsResponse = await this.client.request<ResearchArtifactsResponse>(
      http.RequestMethod.GET, `course-research/runs/${encodeURIComponent(runId)}/artifacts`);
    return raw.sources.map((item: Record<string, Object>) => AgentDtoParser.courseResearchSource(item));
  }

  // ===== 通知事务 =====

  async listNoticeSources(): Promise<NoticeSource[]> {
    const raw: Record<string, Object>[] = await this.client.request<Record<string, Object>[]>(
      http.RequestMethod.GET, 'notification-sources');
    return raw.map((item: Record<string, Object>) => AgentDtoParser.noticeSource(item));
  }

  async updateNoticeSource(sourceId: string, enabled: boolean): Promise<NoticeSource> {
    const headers: Record<string, string> = { 'Idempotency-Key': `nw:source:${sourceId}:${enabled}` };
    const body: NoticeSourcePatchBody = { automation_enabled: enabled };
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      'PATCH' as http.RequestMethod, `notification-sources/${encodeURIComponent(sourceId)}`,
      headers, body);
    return AgentDtoParser.noticeSource(raw);
  }

  async createManualNotice(content: string): Promise<string> {
    const firstLine: string = content.split('\n')[0].trim();
    const title: string = firstLine.length > 0 ? firstLine.substring(0, 256) : '手动通知';
    const headers: Record<string, string> = { 'Idempotency-Key': `nw:manual:${this.contentHash(content)}` };
    const body: ManualNoticeBody = { title: title, content: content, source_name: 'manual_input' };
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, 'notices/manual',
      headers, body);
    return (raw.notice_id ?? raw.id ?? '') as string;
  }

  async createNoticeWorkflow(noticeId: string, _content: string, _sourceCode: string): Promise<NoticeWorkflow> {
    const headers: Record<string, string> = { 'Idempotency-Key': IdempotencyKey.forNoticeWorkflow(noticeId) };
    const body: EmptyBody = {};
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `notices/${encodeURIComponent(noticeId)}/workflow`,
      headers, body);
    return AgentDtoParser.noticeWorkflow(raw);
  }

  async getNoticeWorkflow(workflowId: string): Promise<NoticeWorkflow> {
    const raw: Record<string, Object> = await this.client.request<Record<string, Object>>(
      http.RequestMethod.GET, `notice-workflows/${encodeURIComponent(workflowId)}`);
    return AgentDtoParser.noticeWorkflow(raw);
  }

  async reanalyzeNoticeWorkflow(workflowId: string): Promise<NoticeWorkflow> {
    const headers: Record<string, string> = { 'Idempotency-Key': `nw:reanalyze:${workflowId}` };
    const body: EmptyBody = {};
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `notice-workflows/${encodeURIComponent(workflowId)}/reanalyze`,
      headers, body);
    return AgentDtoParser.noticeWorkflow(raw);
  }

  async resolveNoticeAction(actionId: string, decision: string): Promise<NoticeWorkflowAction> {
    const body: ActionDecisionRequest = { decision: decision.toUpperCase() };
    const headers: Record<string, string> = { 'Idempotency-Key': IdempotencyKey.forNoticeActionDecision(actionId, decision) };
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `notice-workflow-actions/${encodeURIComponent(actionId)}/decision`,
      headers, body);
    return AgentDtoParser.noticeWorkflowAction(raw);
  }

  async executeNoticeAction(actionId: string): Promise<NoticeWorkflowAction> {
    const headers: Record<string, string> = { 'Idempotency-Key': IdempotencyKey.forNoticeActionExecute(actionId) };
    const body: EmptyBody = {};
    const raw: Record<string, Object> = await this.client.requestWithHeaders<Record<string, Object>>(
      http.RequestMethod.POST, `notice-workflow-actions/${encodeURIComponent(actionId)}/execute`,
      headers, body);
    return AgentDtoParser.noticeWorkflowAction(raw);
  }

  private contentHash(content: string): string {
    let hash: number = 0;
    for (let i: number = 0; i < content.length; i++) {
      hash = (hash * 31 + content.charCodeAt(i)) & 0x7fffffff;
    }
    return hash.toString(36);
  }
}
